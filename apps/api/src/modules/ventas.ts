import { FastifyInstance } from 'fastify';
import { cobroClienteSchema, ventaManualSchema, ventaPatchSchema } from '@barberos/shared';
import { Prisma } from '@prisma/client';
import { prisma } from '../lib/prisma';
import { requireAuth } from '../middlewares/auth';
import { requirePermission } from '../middlewares/permissions';
import { requireTenant } from '../middlewares/tenant';
import { changeProductStock, createCashMovement, createClienteCuentaMovimiento } from '../services/commerce';

type Tx = Prisma.TransactionClient;

function getScopedBarberoId(request: { tenant?: { role: string; barberoId: string | null } }) {
  return request.tenant?.role === 'BARBERO' ? request.tenant.barberoId : null;
}

function buildVentaAccessWhere(barberiaId: string, sucursalIds?: string[] | null, scopedBarberoId?: string | null): Prisma.VentaWhereInput {
  const baseWhere: Prisma.VentaWhereInput = sucursalIds?.length
    ? { barberiaId, sucursalId: { in: sucursalIds } }
    : { barberiaId };

  if (!scopedBarberoId) {
    return baseWhere;
  }

  return {
    ...baseWhere,
    OR: [
      { barberoId: scopedBarberoId },
      { turno: { is: { barberoId: scopedBarberoId } } },
      { items: { some: { barberoId: scopedBarberoId } } },
    ],
  };
}

async function resolveVentaListScope(input: {
  barberiaId: string;
  activeSucursalId: string | null;
  role: string;
  platformRole?: string | null;
  requestedScope?: string;
}) {
  const canUseAccountScope = input.role === 'OWNER' || input.platformRole === 'SUPERADMIN';
  const scope = input.requestedScope === 'account' && canUseAccountScope
    ? 'account'
    : input.activeSucursalId
      ? 'active'
      : 'account';

  if (scope === 'active') {
    return { scope, sucursalIds: input.activeSucursalId ? [input.activeSucursalId] : [] };
  }

  const sucursales = await prisma.sucursal.findMany({
    where: { barberiaId: input.barberiaId, activa: true, deleted: false },
    select: { id: true },
    orderBy: { createdAt: 'asc' },
  });

  return { scope, sucursalIds: sucursales.map((item) => item.id) };
}

function normalizeVentaItemsForBarbero<T extends { tipoItem: string; barberoId?: string | null }>(items: T[], scopedBarberoId?: string | null) {
  if (!scopedBarberoId) {
    return items;
  }

  return items.map((item) => {
    if (item.barberoId && item.barberoId !== scopedBarberoId) {
      throw new Error('Solo puedes operar ventas asociadas a tu propio perfil de barbero');
    }

    if (item.tipoItem !== 'SERVICIO') {
      return item;
    }

    return {
      ...item,
      barberoId: item.barberoId || scopedBarberoId,
    };
  });
}

function isManualSaleWithoutCustomer(input: { clienteId?: string | null; turnoId?: string | null }) {
  return !input.turnoId && !input.clienteId;
}

async function validateVentaReferences(tx: Tx, barberiaId: string, input: { clienteId?: string | null; barberoId?: string | null; turnoId?: string | null; items: Array<{ servicioId?: string | null; productoId?: string | null; tipoItem: string; barberoId?: string | null }> }, scopedBarberoId?: string | null) {
  const [cliente, barbero, turno] = await Promise.all([
    input.clienteId ? tx.cliente.findFirst({ where: { id: input.clienteId, barberiaId, activo: true } }) : null,
    input.barberoId ? tx.barbero.findFirst({ where: { id: input.barberoId, barberiaId, activo: true } }) : null,
    input.turnoId ? tx.turno.findFirst({ where: { id: input.turnoId, barberiaId } }) : null,
  ]);

  if (input.clienteId && !cliente) throw new Error('Cliente inválido');
  if (input.barberoId && !barbero) throw new Error('Barbero inválido');
  if (input.turnoId && !turno) throw new Error('Turno inválido');
  if (scopedBarberoId && input.barberoId && input.barberoId !== scopedBarberoId) throw new Error('Solo puedes operar ventas asociadas a tu propio perfil de barbero');
  if (scopedBarberoId && turno && turno.barberoId !== scopedBarberoId) throw new Error('El turno no pertenece a tu agenda');
  if (scopedBarberoId && input.items.some((item) => item.barberoId && item.barberoId !== scopedBarberoId)) {
    throw new Error('Solo puedes operar ventas asociadas a tu propio perfil de barbero');
  }

  const servicioIds = input.items.filter((item) => item.tipoItem === 'SERVICIO' && item.servicioId).map((item) => item.servicioId as string);
  const productoIds = input.items.filter((item) => item.tipoItem === 'PRODUCTO' && item.productoId).map((item) => item.productoId as string);

  if (servicioIds.length) {
    const servicios = await tx.servicio.findMany({ where: { barberiaId, id: { in: servicioIds }, activo: true } });
    if (servicios.length !== servicioIds.length) throw new Error('Servicio inválido en la venta');
  }

  if (productoIds.length) {
    const productos = await tx.producto.findMany({ where: { barberiaId, id: { in: productoIds }, activo: true } });
    if (productos.length !== productoIds.length) throw new Error('Producto inválido en la venta');
    if (productos.some((producto) => !producto.permiteVenta)) throw new Error('Hay productos que no permiten venta');
  }
}

async function ensureVentaCargo(tx: Tx, ventaId: string) {
  const venta = await tx.venta.findUniqueOrThrow({
    where: { id: ventaId },
    include: { cliente: true, movimientosCuenta: true },
  });

  if (!venta.clienteId) {
    return venta;
  }

  const alreadyCreated = venta.movimientosCuenta.some((movement) => movement.tipo === 'VENTA_A_CREDITO');
  if (!alreadyCreated) {
    await createClienteCuentaMovimiento(tx, {
      barberiaId: venta.barberiaId,
      clienteId: venta.clienteId,
      tipo: 'VENTA_A_CREDITO',
      fecha: venta.fecha,
      debe: venta.total,
      haber: 0,
      referenciaTipo: 'VENTA',
      referenciaId: venta.id,
      observacion: `Venta ${venta.id}`,
      ventaId: venta.id,
    });
  }

  return venta;
}

async function confirmVenta(tx: Tx, ventaId: string) {
  const venta = await tx.venta.findUniqueOrThrow({
    where: { id: ventaId },
    include: { items: true, movimientosCuenta: true },
  });

  if (venta.estado === 'ANULADA') {
    throw new Error('La venta está anulada');
  }

  if (!venta.items.length) {
    throw new Error('La venta debe tener al menos un item');
  }

  if (venta.estado === 'BORRADOR') {
    await tx.venta.update({
      where: { id: venta.id },
      data: { estado: 'CONFIRMADA', saldoPendiente: venta.total },
    });
  }

  await ensureVentaCargo(tx, venta.id);

  return tx.venta.findUniqueOrThrow({
    where: { id: venta.id },
    include: { items: true, cliente: true, barbero: true, cobros: true, turno: true },
  });
}

async function discountSaleStock(tx: Tx, ventaId: string, barberiaId: string, userId?: string) {
  const venta = await tx.venta.findUniqueOrThrow({
    where: { id: ventaId },
    include: { items: true },
  });

  if (venta.stockDescontado) {
    return venta;
  }

  for (const item of venta.items) {
    if (item.tipoItem !== 'PRODUCTO' || !item.productoId) {
      continue;
    }

    await changeProductStock(tx, {
      barberiaId,
      productoId: item.productoId,
      delta: -item.cantidad,
      tipoMovimiento: 'SALIDA',
      origen: 'VENTA',
      observacion: `Venta ${venta.id}`,
      referenciaTipo: 'VENTA',
      referenciaId: venta.id,
      precioUnitario: item.precioUnitario,
      usuarioId: userId ?? null,
    });
  }

  return tx.venta.update({
    where: { id: venta.id },
    data: { stockDescontado: true },
    include: { items: true },
  });
}

function buildTurnoDraftInclude() {
  return {
    items: true,
    cliente: true,
    barbero: true,
    cobros: true,
    turno: { include: { servicio: true, cliente: true, barbero: true } },
  } satisfies Prisma.VentaInclude;
}

async function findExistingTurnoDraft(
  client: Pick<Prisma.TransactionClient, 'venta'> | typeof prisma,
  barberiaId: string,
  sucursalId: string,
  turnoId: string,
  scopedBarberoId?: string | null,
) {
  return client.venta.findFirst({
    where: {
      turnoId,
      ...buildVentaAccessWhere(barberiaId, [sucursalId], scopedBarberoId),
    },
    include: buildTurnoDraftInclude(),
  });
}

async function buildTurnoDraft(tx: Tx, barberiaId: string, sucursalId: string, turnoId: string, scopedBarberoId?: string | null) {
  const existing = await findExistingTurnoDraft(tx, barberiaId, sucursalId, turnoId, scopedBarberoId);

  if (existing) {
    return existing;
  }

  const turno = await tx.turno.findFirst({
    where: { id: turnoId, barberiaId, barberoId: scopedBarberoId ?? undefined },
    include: { cliente: true, barbero: true, servicio: true },
  });

  if (!turno) {
    throw new Error('Turno no encontrado');
  }

  const precioServicio = turno.precioFinal ?? turno.precioEstimado ?? turno.servicio.precio;

  const venta = await tx.venta.create({
    data: {
      barberiaId,
      sucursalId,
      clienteId: turno.clienteId,
      turnoId: turno.id,
      barberoId: turno.barberoId,
      fecha: turno.fecha,
      estado: 'BORRADOR',
      subtotal: precioServicio,
      descuentoTotal: 0,
      total: precioServicio,
      saldoPendiente: precioServicio,
      observacion: `Venta preparada desde turno ${turno.id}`,
      items: {
        create: [
          {
            tipoItem: 'SERVICIO',
            servicioId: turno.servicioId,
            barberoId: turno.barberoId,
            descripcion: turno.servicio.nombre,
            cantidad: 1,
            precioUnitario: precioServicio,
            descuento: 0,
            subtotal: precioServicio,
          },
        ],
      },
    },
    include: buildTurnoDraftInclude(),
  });

  return venta;
}

export async function registerVentaRoutes(app: FastifyInstance) {
  const saleAccess = [requireAuth, requireTenant, requirePermission('sales')];

  function requireConcreteSucursal(reply: any, sucursalId: string | null) {
    if (sucursalId) {
      return sucursalId;
    }

    reply.badRequest('Debes seleccionar una sucursal concreta para registrar o modificar ventas.');
    return null;
  }

  app.get('/ventas', { preHandler: saleAccess }, async (request) => {
    const query = request.query as { scope?: string };
    const scopedBarberoId = getScopedBarberoId(request);
    if (request.tenant!.role === 'BARBERO' && !scopedBarberoId) {
      throw app.httpErrors.forbidden('No pudimos vincular tu usuario con un barbero activo en esta barbería.');
    }

    const scope = await resolveVentaListScope({
      barberiaId: request.tenant!.barberiaId,
      activeSucursalId: request.tenant!.sucursalId,
      role: request.tenant!.role,
      platformRole: request.authUser?.platformRole,
      requestedScope: query.scope,
    });

    return prisma.venta.findMany({
      where: buildVentaAccessWhere(request.tenant!.barberiaId, scope.sucursalIds, scopedBarberoId),
      include: { items: true, cliente: true, barbero: true, cobros: true, turno: true },
      orderBy: [{ fecha: 'desc' }, { createdAt: 'desc' }],
    });
  });

  app.post('/ventas', { preHandler: saleAccess }, async (request, reply) => {
    const input = ventaManualSchema.parse(request.body);
    const { barberiaId, sucursalId } = request.tenant!;
    const scopedBarberoId = getScopedBarberoId(request);
    const activeSucursalId = requireConcreteSucursal(reply, sucursalId);

    if (!activeSucursalId) {
      return;
    }

    if (request.tenant!.role === 'BARBERO' && !scopedBarberoId) {
      return reply.forbidden('No pudimos vincular tu usuario con un barbero activo en esta barbería.');
    }

    const scopedItems = normalizeVentaItemsForBarbero(input.items, scopedBarberoId);
    const scopedInput = {
      ...input,
      barberoId: scopedBarberoId ?? (input.barberoId || null),
      items: scopedItems,
    };

    try {
      const venta = await prisma.$transaction(async (tx) => {
        await validateVentaReferences(tx, barberiaId, scopedInput, scopedBarberoId);

        const createdVenta = await tx.venta.create({
          data: {
            barberiaId,
            sucursalId: activeSucursalId,
            clienteId: scopedInput.clienteId,
            turnoId: scopedInput.turnoId || null,
            barberoId: scopedInput.barberoId || null,
            fecha: new Date(scopedInput.fecha),
            estado: scopedInput.estado,
            subtotal: scopedInput.subtotal,
            descuentoTotal: scopedInput.descuentoTotal,
            total: scopedInput.total,
            saldoPendiente: scopedInput.total,
            observacion: scopedInput.observacion || null,
            items: {
              create: scopedInput.items.map((item) => ({
                tipoItem: item.tipoItem,
                servicioId: item.servicioId || null,
                productoId: item.productoId || null,
                barberoId: item.barberoId || null,
                descripcion: item.descripcion,
                cantidad: item.cantidad,
                precioUnitario: item.precioUnitario,
                descuento: item.descuento,
                subtotal: item.subtotal,
              })),
            },
          },
        });

        if (scopedInput.estado === 'CONFIRMADA') {
          await confirmVenta(tx, createdVenta.id);
        }

        return tx.venta.findUniqueOrThrow({
          where: { id: createdVenta.id },
          include: { items: true, cliente: true, barbero: true, cobros: true, turno: true },
        });
      });

      return reply.code(201).send(venta);
    } catch (error) {
      return reply.badRequest(error instanceof Error ? error.message : 'No se pudo crear la venta');
    }
  });

  app.post('/ventas/desde-turno/:turnoId', { preHandler: saleAccess }, async (request, reply) => {
    const params = request.params as { turnoId: string };
    const { barberiaId, sucursalId } = request.tenant!;
    const scopedBarberoId = getScopedBarberoId(request);
    const activeSucursalId = requireConcreteSucursal(reply, sucursalId);

    if (!activeSucursalId) {
      return;
    }

    if (request.tenant!.role === 'BARBERO' && !scopedBarberoId) {
      return reply.forbidden('No pudimos vincular tu usuario con un barbero activo en esta barbería.');
    }

    try {
      const venta = await prisma.$transaction((tx) => buildTurnoDraft(tx, barberiaId, activeSucursalId, params.turnoId, scopedBarberoId));
      return reply.code(201).send(venta);
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        const duplicated = await findExistingTurnoDraft(prisma, barberiaId, activeSucursalId, params.turnoId, scopedBarberoId);

        if (duplicated) {
          return reply.code(200).send(duplicated);
        }
      }

      return reply.badRequest(error instanceof Error ? error.message : 'No se pudo preparar el facturador');
    }
  });

  app.get('/ventas/:id', { preHandler: saleAccess }, async (request, reply) => {
    const params = request.params as { id: string };
    const scopedBarberoId = getScopedBarberoId(request);
    const venta = await prisma.venta.findFirst({
      where: { id: params.id, ...buildVentaAccessWhere(request.tenant!.barberiaId, request.tenant!.sucursalId ? [request.tenant!.sucursalId] : null, scopedBarberoId) },
      include: { items: true, cliente: true, barbero: true, cobros: true, turno: { include: { cliente: true, barbero: true, servicio: true } } },
    });

    if (!venta) {
      return reply.notFound('Venta no encontrada');
    }

    return venta;
  });

  app.patch('/ventas/:id', { preHandler: saleAccess }, async (request, reply) => {
    const params = request.params as { id: string };
    const input = ventaPatchSchema.parse(request.body);
    const { barberiaId, sucursalId } = request.tenant!;
    const scopedBarberoId = getScopedBarberoId(request);
    const current = await prisma.venta.findFirst({
      where: { id: params.id, ...buildVentaAccessWhere(barberiaId, sucursalId ? [sucursalId] : null, scopedBarberoId) },
      include: { cobros: true },
    });

    if (!current) {
      return reply.notFound('Venta no encontrada');
    }

    if (current.estado !== 'BORRADOR' || current.cobros.length) {
      return reply.badRequest('Solo se pueden editar ventas en borrador sin cobros');
    }

    const scopedItems = input.items ? normalizeVentaItemsForBarbero(input.items, scopedBarberoId) : undefined;
    const scopedInput = {
      ...input,
      barberoId: scopedBarberoId ?? input.barberoId,
      items: scopedItems,
    };

    const nextClienteId = input.clienteId === undefined ? current.clienteId : input.clienteId;
    const nextTurnoId = input.turnoId === undefined ? current.turnoId : input.turnoId;

    if (isManualSaleWithoutCustomer({ clienteId: nextClienteId, turnoId: nextTurnoId })) {
      return reply.badRequest('Seleccioná un cliente para continuar con la venta.');
    }

    if (scopedInput.items || input.clienteId || scopedInput.barberoId || input.turnoId) {
      await prisma.$transaction(async (tx) => {
        await validateVentaReferences(
          tx,
          barberiaId,
          {
            clienteId: input.clienteId ?? current.clienteId,
            barberoId: scopedBarberoId ?? scopedInput.barberoId ?? current.barberoId,
            turnoId: input.turnoId ?? current.turnoId,
            items: (scopedInput.items as any) ?? (await tx.ventaItem.findMany({ where: { ventaId: current.id } })),
          },
          scopedBarberoId,
        );
      });
    }

    const venta = await prisma.$transaction(async (tx) => {
      if (input.items) {
        await tx.ventaItem.deleteMany({ where: { ventaId: current.id } });
      }

      await tx.venta.update({
        where: { id: current.id },
        data: {
          clienteId: input.clienteId === undefined ? undefined : input.clienteId || null,
          turnoId: input.turnoId === undefined ? undefined : input.turnoId || null,
          barberoId: scopedBarberoId ?? (scopedInput.barberoId === undefined ? undefined : scopedInput.barberoId || null),
          fecha: input.fecha ? new Date(input.fecha) : undefined,
          subtotal: input.subtotal ?? undefined,
          descuentoTotal: input.descuentoTotal ?? undefined,
          total: input.total ?? undefined,
          saldoPendiente: input.total ?? undefined,
          observacion: input.observacion === undefined ? undefined : input.observacion || null,
          items: scopedInput.items
            ? {
                create: scopedInput.items.map((item: typeof scopedInput.items[number]) => ({
                  tipoItem: item.tipoItem,
                  servicioId: item.servicioId || null,
                  productoId: item.productoId || null,
                  barberoId: item.barberoId || null,
                  descripcion: item.descripcion,
                  cantidad: item.cantidad,
                  precioUnitario: item.precioUnitario,
                  descuento: item.descuento,
                  subtotal: item.subtotal,
                })),
              }
            : undefined,
        },
      });

      return tx.venta.findUniqueOrThrow({
        where: { id: current.id },
        include: { items: true, cliente: true, barbero: true, cobros: true, turno: true },
      });
    });

    return venta;
  });

  app.post('/ventas/:id/confirmar', { preHandler: saleAccess }, async (request, reply) => {
    const params = request.params as { id: string };
    const scopedBarberoId = getScopedBarberoId(request);
    const venta = await prisma.venta.findFirst({
      where: { id: params.id, ...buildVentaAccessWhere(request.tenant!.barberiaId, request.tenant!.sucursalId ? [request.tenant!.sucursalId] : null, scopedBarberoId) },
    });

    if (!venta) {
      return reply.notFound('Venta no encontrada');
    }

    if (isManualSaleWithoutCustomer(venta)) {
      return reply.badRequest('Seleccioná un cliente para confirmar la venta.');
    }

    try {
      const result = await prisma.$transaction((tx) => confirmVenta(tx, venta.id));
      return result;
    } catch (error) {
      return reply.badRequest(error instanceof Error ? error.message : 'No se pudo confirmar la venta');
    }
  });

  app.post('/ventas/:id/cobros', { preHandler: saleAccess }, async (request, reply) => {
    const params = request.params as { id: string };
    const input = cobroClienteSchema.parse(request.body);
    const { barberiaId, sucursalId } = request.tenant!;
    const scopedBarberoId = getScopedBarberoId(request);
    const activeSucursalId = requireConcreteSucursal(reply, sucursalId);

    if (!activeSucursalId) {
      return;
    }

    try {
      const venta = await prisma.$transaction(async (tx) => {
        const current = await tx.venta.findFirst({
          where: { id: params.id, ...buildVentaAccessWhere(barberiaId, [activeSucursalId], scopedBarberoId) },
          include: { items: true, cobros: true, cliente: true, turno: true },
        });

        if (!current) {
          throw new Error('Venta no encontrada');
        }

        if (current.estado === 'ANULADA') {
          throw new Error('La venta está anulada');
        }

        if (isManualSaleWithoutCustomer(current)) {
          throw new Error('Seleccioná un cliente para cobrar la venta.');
        }

        if (!current.clienteId && (input.medioPago === 'CUENTA_CORRIENTE' || input.monto < current.total)) {
          throw new Error('Se necesita un cliente para usar cuenta corriente o dejar saldo pendiente');
        }

        if (current.estado === 'BORRADOR') {
          await confirmVenta(tx, current.id);
        }

        const cobradoPrevio = current.cobros.reduce((acc, item) => acc + item.monto, 0);
        if (cobradoPrevio + input.monto > current.total) {
          throw new Error('El cobro supera el total de la venta');
        }

        await discountSaleStock(tx, current.id, barberiaId, request.authUser?.id);

        const movimientoCaja = await createCashMovement(tx, {
          barberiaId,
          sucursalId: activeSucursalId,
          fecha: new Date(input.fecha),
          tipo: 'INGRESO',
          categoria: 'COBRO_CLIENTE',
          descripcion: `Cobro venta ${current.id}`,
          medioPago: input.medioPago,
          importe: input.monto,
          clienteId: current.clienteId,
          barberoId: current.barberoId,
          turnoId: current.turnoId,
          ventaId: current.id,
          observaciones: input.observacion || null,
        });

        const cobro = await tx.cobroCliente.create({
          data: {
            barberiaId,
            clienteId: current.clienteId,
            ventaId: current.id,
            fecha: new Date(input.fecha),
            medioPago: input.medioPago,
            monto: input.monto,
            observacion: input.observacion || null,
            movimientoCajaId: movimientoCaja?.id ?? null,
          },
        });

        if (current.clienteId) {
          await createClienteCuentaMovimiento(tx, {
            barberiaId,
            clienteId: current.clienteId,
            tipo: 'COBRO',
            fecha: new Date(input.fecha),
            debe: 0,
            haber: input.monto,
            referenciaTipo: 'COBRO',
            referenciaId: cobro.id,
            observacion: input.observacion || `Cobro de venta ${current.id}`,
            ventaId: current.id,
            cobroId: cobro.id,
          });
        }

        const nuevoSaldoPendiente = current.total - cobradoPrevio - input.monto;
        const estado = nuevoSaldoPendiente === 0 ? 'COBRADA' : 'COBRADA_PARCIAL';

        await tx.venta.update({
          where: { id: current.id },
          data: {
            estado,
            saldoPendiente: nuevoSaldoPendiente,
            medioPago: current.medioPago ?? input.medioPago,
          },
        });

        if (current.turnoId) {
          await tx.turno.update({
            where: { id: current.turnoId },
            data: { estadoCobro: nuevoSaldoPendiente === 0 ? 'COBRADO' : 'PENDIENTE' },
          });
        }

        return tx.venta.findUniqueOrThrow({
          where: { id: current.id },
          include: { items: true, cliente: true, barbero: true, cobros: true, turno: { include: { cliente: true, barbero: true, servicio: true } } },
        });
      });

      return reply.code(201).send(venta);
    } catch (error) {
      return reply.badRequest(error instanceof Error ? error.message : 'No se pudo registrar el cobro');
    }
  });

  app.post('/ventas/:id/anular', { preHandler: saleAccess }, async (request, reply) => {
    const params = request.params as { id: string };
    const { barberiaId, sucursalId } = request.tenant!;
    const scopedBarberoId = getScopedBarberoId(request);
    const activeSucursalId = requireConcreteSucursal(reply, sucursalId);

    if (!activeSucursalId) {
      return;
    }

    try {
      await prisma.$transaction(async (tx) => {
        const venta = await tx.venta.findFirst({
          where: { id: params.id, ...buildVentaAccessWhere(barberiaId, [activeSucursalId], scopedBarberoId) },
          include: { items: true, cobros: true, movimientosCuenta: true },
        });

        if (!venta) {
          throw new Error('Venta no encontrada');
        }

        if (venta.cobros.length) {
          throw new Error('No se puede anular una venta con cobros registrados');
        }

        if (venta.stockDescontado) {
          for (const item of venta.items) {
            if (item.tipoItem !== 'PRODUCTO' || !item.productoId) continue;
            await changeProductStock(tx, {
              barberiaId,
              productoId: item.productoId,
              delta: item.cantidad,
              tipoMovimiento: 'ENTRADA',
              origen: 'DEVOLUCION',
              observacion: `Anulación de venta ${venta.id}`,
              referenciaTipo: 'VENTA',
              referenciaId: venta.id,
              precioUnitario: item.precioUnitario,
              usuarioId: request.authUser?.id,
            });
          }
        }

        if (venta.clienteId && venta.movimientosCuenta.some((movement) => movement.tipo === 'VENTA_A_CREDITO')) {
          await createClienteCuentaMovimiento(tx, {
            barberiaId,
            clienteId: venta.clienteId,
            tipo: 'ANULACION',
            fecha: new Date(),
            debe: 0,
            haber: venta.total,
            referenciaTipo: 'VENTA',
            referenciaId: venta.id,
            observacion: `Anulación de venta ${venta.id}`,
            ventaId: venta.id,
          });
        }

        await tx.venta.update({
          where: { id: venta.id },
          data: { estado: 'ANULADA', saldoPendiente: 0 },
        });

        if (venta.turnoId) {
          await tx.turno.update({
            where: { id: venta.turnoId },
            data: { estadoCobro: 'PENDIENTE' },
          });
        }
      });

      return { ok: true };
    } catch (error) {
      return reply.badRequest(error instanceof Error ? error.message : 'No se pudo anular la venta');
    }
  });
}
