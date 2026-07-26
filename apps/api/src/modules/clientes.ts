import { FastifyInstance } from 'fastify';
import { clienteSchema, cobroClienteSchema } from '@barberos/shared';
import { prisma } from '../lib/prisma';
import { resolveAccountEntitlements, resolveTenantAccount, sendPlanLimitReached } from '../lib/account';
import { requireAuth } from '../middlewares/auth';
import { requireAnyPermission, requirePermission } from '../middlewares/permissions';
import { requireTenant } from '../middlewares/tenant';
import { createCashMovement, createClienteCuentaMovimiento } from '../services/commerce';

export async function registerClienteRoutes(app: FastifyInstance) {
  const customerManagementAccess = [requireAuth, requireTenant, requirePermission('customers')];
  const customerLookupAccess = [requireAuth, requireTenant, requireAnyPermission(['customers', 'appointments', 'sales', 'cash'])];
  const customerCollectionAccess = [requireAuth, requireTenant, requireAnyPermission(['customers', 'cash'])];

  function requireConcreteSucursal(reply: any, sucursalId: string | null) {
    if (sucursalId) {
      return sucursalId;
    }

    reply.badRequest('Debes seleccionar una sucursal concreta para registrar o editar clientes.');
    return null;
  }

  app.get('/clientes', { preHandler: customerLookupAccess }, async (request) => {
    const query = request.query as { search?: string };
    return prisma.cliente.findMany({
      where: {
        barberiaId: request.tenant!.barberiaId,
        activo: true,
        OR: query.search
          ? [
              { nombre: { contains: query.search, mode: 'insensitive' } },
              { apellido: { contains: query.search, mode: 'insensitive' } },
              { telefono: { contains: query.search, mode: 'insensitive' } },
              { email: { contains: query.search, mode: 'insensitive' } },
            ]
          : undefined,
      },
      include: {
        sucursal: {
          select: { nombre: true },
        },
      },
      orderBy: [{ nombre: 'asc' }, { apellido: 'asc' }],
    });
  });

  app.get('/clientes/resumen-comercial', { preHandler: customerLookupAccess }, async (request) => {
    const query = request.query as { search?: string };
    const barberiaId = request.tenant!.barberiaId;
    const clientes = await prisma.cliente.findMany({
      where: {
        barberiaId,
        activo: true,
        OR: query.search
          ? [
              { nombre: { contains: query.search, mode: 'insensitive' } },
              { apellido: { contains: query.search, mode: 'insensitive' } },
              { telefono: { contains: query.search, mode: 'insensitive' } },
              { email: { contains: query.search, mode: 'insensitive' } },
            ]
          : undefined,
      },
      orderBy: [{ saldoCuentaCorriente: 'desc' }, { nombre: 'asc' }, { apellido: 'asc' }],
    });

    if (!clientes.length) {
      return [];
    }

    const clienteIds = clientes.map((cliente) => cliente.id);
    const [ventasPendientes, turnosAtendidosSinFacturar] = await Promise.all([
      prisma.venta.findMany({
        where: {
          barberiaId,
          clienteId: { in: clienteIds },
          OR: [
            { saldoPendiente: { gt: 0 } },
            { estado: { in: ['BORRADOR', 'CONFIRMADA', 'COBRADA_PARCIAL'] } },
          ],
        },
        orderBy: [{ fecha: 'desc' }, { createdAt: 'desc' }],
        select: {
          id: true,
          clienteId: true,
          fecha: true,
          estado: true,
          total: true,
          saldoPendiente: true,
          observacion: true,
          sucursal: { select: { nombre: true } },
        },
      }),
      prisma.turno.findMany({
        where: {
          barberiaId,
          clienteId: { in: clienteIds },
          estadoAtencion: 'ATENDIDO',
          venta: { is: null },
        },
        orderBy: [{ fecha: 'desc' }, { horaInicio: 'desc' }],
        select: {
          id: true,
          clienteId: true,
          fecha: true,
          horaInicio: true,
          estadoCobro: true,
          servicio: { select: { nombre: true } },
          barbero: { select: { nombre: true, apellido: true } },
          sucursal: { select: { nombre: true } },
        },
      }),
    ]);

    const salesByClient = ventasPendientes.reduce<Record<string, typeof ventasPendientes>>((accumulator, venta) => {
      if (!venta.clienteId) {
        return accumulator;
      }

      accumulator[venta.clienteId] = accumulator[venta.clienteId] ?? [];
      accumulator[venta.clienteId].push(venta);
      return accumulator;
    }, {});

    const appointmentsByClient = turnosAtendidosSinFacturar.reduce<Record<string, typeof turnosAtendidosSinFacturar>>((accumulator, turno) => {
      accumulator[turno.clienteId] = accumulator[turno.clienteId] ?? [];
      accumulator[turno.clienteId].push(turno);
      return accumulator;
    }, {});

    return clientes
      .map((cliente) => {
        const ventas = salesByClient[cliente.id] ?? [];
        const turnos = appointmentsByClient[cliente.id] ?? [];
        const totalPendiente = ventas.reduce((total, venta) => total + Math.max(venta.saldoPendiente, 0), 0);

        return {
          cliente,
          totalPendiente,
          ventasPendientes: ventas.length,
          turnosAtendidosSinFacturar: turnos.length,
          ventas: ventas.map((venta) => ({
            id: venta.id,
            fecha: venta.fecha,
            estado: venta.estado,
            total: venta.total,
            saldoPendiente: venta.saldoPendiente,
            observacion: venta.observacion,
            sucursalNombre: venta.sucursal?.nombre ?? null,
          })),
          turnos: turnos.map((turno) => ({
            id: turno.id,
            fecha: turno.fecha,
            horaInicio: turno.horaInicio,
            estadoCobro: turno.estadoCobro,
            servicioNombre: turno.servicio?.nombre ?? 'Servicio',
            barberoNombre: turno.barbero ? `${turno.barbero.nombre} ${turno.barbero.apellido}` : 'Barbero',
            sucursalNombre: turno.sucursal?.nombre ?? null,
          })),
        };
      })
      .filter((item) => item.totalPendiente > 0 || item.turnosAtendidosSinFacturar > 0 || item.cliente.saldoCuentaCorriente > 0);
  });

  app.post('/clientes', { preHandler: customerManagementAccess }, async (request, reply) => {
    const input = clienteSchema.parse(request.body);
    const account = await resolveTenantAccount(request);
    const activeSucursalId = requireConcreteSucursal(reply, request.tenant!.sucursalId);

    if (!activeSucursalId) {
      return;
    }

    if (account?.plan) {
      const count = await prisma.cliente.count({
        where: account.id ? { cuentaId: account.id, activo: true } : { barberiaId: request.tenant!.barberiaId, activo: true },
      });

      const entitlements = account.id ? await resolveAccountEntitlements(account.id) : null;
      const limit = entitlements?.limits.clients ?? null;
      if (entitlements && limit !== null && count >= limit) {
        return sendPlanLimitReached(reply, {
          entitlements,
          limitKey: 'clients',
          currentUsage: count,
          limit,
          message: 'Tu plan actual alcanzó el límite de clientes disponibles.',
        });
      }
    }

    const cliente = await prisma.cliente.create({
      data: {
        cuentaId: account?.id ?? null,
        barberiaId: request.tenant!.barberiaId,
        sucursalId: activeSucursalId,
        nombre: input.nombre,
        apellido: input.apellido,
        telefono: input.telefono,
        email: input.email,
        fechaNacimiento: input.fechaNacimiento || null,
        observaciones: input.observaciones || null,
        acceptsTransactionalNotifications: input.acceptsTransactionalNotifications,
        acceptsMarketingNotifications: input.acceptsMarketingNotifications,
        preferredChannel: input.preferredChannel,
      },
    });
    return reply.code(201).send(cliente);
  });

  app.get('/clientes/:id/cuenta-corriente', { preHandler: customerCollectionAccess }, async (request, reply) => {
    const params = request.params as { id: string };
    const query = request.query as { desde?: string; hasta?: string };
    const cliente = await prisma.cliente.findFirst({
      where: { id: params.id, barberiaId: request.tenant!.barberiaId },
    });

    if (!cliente) {
      return reply.notFound('Cliente no encontrado');
    }

    const movimientos = await prisma.movimientoCuentaCliente.findMany({
      where: {
        barberiaId: request.tenant!.barberiaId,
        clienteId: cliente.id,
        fecha: query.desde || query.hasta
          ? {
              gte: query.desde ? new Date(`${query.desde}T00:00:00`) : undefined,
              lte: query.hasta ? new Date(`${query.hasta}T23:59:59.999`) : undefined,
            }
          : undefined,
      },
      include: {
        venta: true,
        cobro: true,
      },
      orderBy: [{ fecha: 'asc' }, { createdAt: 'asc' }],
    });

    return {
      cliente,
      saldoActual: cliente.saldoCuentaCorriente,
      movimientos,
    };
  });

  app.post('/clientes/:id/cobros', { preHandler: customerCollectionAccess }, async (request, reply) => {
    const params = request.params as { id: string };
    const body = request.body as Record<string, unknown>;
    const input = cobroClienteSchema.extend({ ventaId: clienteSchema.shape.nombre.transform(() => undefined).optional() }).safeParse(body);
    const parsed = input.success
      ? input.data
      : cobroClienteSchema.extend({ ventaId: clienteSchema.shape.nombre.optional() }).parse(body as never);
    const ventaId = typeof body.ventaId === 'string' ? body.ventaId : null;
    const { barberiaId, sucursalId } = request.tenant!;
    const activeSucursalId = requireConcreteSucursal(reply, sucursalId);

    if (!activeSucursalId) {
      return;
    }

    try {
      const result = await prisma.$transaction(async (tx) => {
        const cliente = await tx.cliente.findFirst({ where: { id: params.id, barberiaId } });
        if (!cliente) {
          throw new Error('Cliente no encontrado');
        }

        let venta = null;
        if (ventaId) {
          venta = await tx.venta.findFirst({ where: { id: ventaId, barberiaId, sucursalId: activeSucursalId, clienteId: cliente.id } });
          if (!venta) {
            throw new Error('La venta indicada no pertenece al cliente');
          }
        }

        const movimientoCaja = await createCashMovement(tx, {
          barberiaId,
          sucursalId: activeSucursalId,
          fecha: new Date(parsed.fecha),
          tipo: 'INGRESO',
          categoria: 'COBRO_CLIENTE',
          descripcion: venta ? `Cobro cuenta corriente venta ${venta.id}` : `Cobro cuenta corriente cliente ${cliente.id}`,
          medioPago: parsed.medioPago,
          importe: parsed.monto,
          clienteId: cliente.id,
          ventaId: venta?.id ?? null,
          observaciones: parsed.observacion || null,
        });

        const cobro = await tx.cobroCliente.create({
          data: {
            barberiaId,
            clienteId: cliente.id,
            ventaId: venta?.id ?? null,
            fecha: new Date(parsed.fecha),
            medioPago: parsed.medioPago,
            monto: parsed.monto,
            observacion: parsed.observacion || null,
            movimientoCajaId: movimientoCaja?.id ?? null,
          },
        });

        await createClienteCuentaMovimiento(tx, {
          barberiaId,
          clienteId: cliente.id,
          tipo: 'COBRO',
          fecha: new Date(parsed.fecha),
          debe: 0,
          haber: parsed.monto,
          referenciaTipo: 'COBRO',
          referenciaId: cobro.id,
          observacion: parsed.observacion || 'Cobro de cuenta corriente',
          ventaId: venta?.id ?? null,
          cobroId: cobro.id,
        });

        if (venta) {
          const cobros = await tx.cobroCliente.findMany({ where: { ventaId: venta.id } });
          const saldoPendiente = Math.max(venta.total - cobros.reduce((acc, item) => acc + item.monto, 0), 0);
          await tx.venta.update({
            where: { id: venta.id },
            data: {
              saldoPendiente,
              estado: saldoPendiente === 0 ? 'COBRADA' : 'COBRADA_PARCIAL',
            },
          });
        }

        return cobro;
      });

      return reply.code(201).send(result);
    } catch (error) {
      return reply.badRequest(error instanceof Error ? error.message : 'No se pudo registrar el cobro');
    }
  });

  app.get('/clientes/:id', { preHandler: customerLookupAccess }, async (request, reply) => {
    const params = request.params as { id: string };
    const cliente = await prisma.cliente.findFirst({
      where: { id: params.id, barberiaId: request.tenant!.barberiaId },
      include: { turnos: true, ventas: true },
    });
    if (!cliente) return reply.notFound('Cliente no encontrado');
    return cliente;
  });

  app.put('/clientes/:id', { preHandler: customerManagementAccess }, async (request, reply) => {
    const params = request.params as { id: string };
    const input = clienteSchema.parse(request.body);
    const activeSucursalId = requireConcreteSucursal(reply, request.tenant!.sucursalId);
    if (!activeSucursalId) {
      return;
    }
    const cliente = await prisma.cliente.updateMany({
      where: { id: params.id, barberiaId: request.tenant!.barberiaId },
      data: {
        nombre: input.nombre,
        apellido: input.apellido,
        telefono: input.telefono,
        email: input.email,
        fechaNacimiento: input.fechaNacimiento || null,
        observaciones: input.observaciones || null,
        acceptsTransactionalNotifications: input.acceptsTransactionalNotifications,
        acceptsMarketingNotifications: input.acceptsMarketingNotifications,
        preferredChannel: input.preferredChannel,
      },
    });
    if (!cliente.count) return reply.notFound('Cliente no encontrado');
    return { ok: true };
  });

  app.delete('/clientes/:id', { preHandler: customerManagementAccess }, async (request, reply) => {
    const params = request.params as { id: string };
    const result = await prisma.cliente.updateMany({
      where: { id: params.id, barberiaId: request.tenant!.barberiaId },
      data: { activo: false },
    });
    if (!result.count) return reply.notFound('Cliente no encontrado');
    return { ok: true };
  });
}
