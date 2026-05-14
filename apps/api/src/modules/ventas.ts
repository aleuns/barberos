import { FastifyInstance } from 'fastify';
import { cobroClienteSchema, ventaPatchSchema, ventaSchema } from '@barberia/shared';
import { Prisma } from '@prisma/client';
import { prisma } from '../lib/prisma';
import { requireAuth } from '../middlewares/auth';
import { requireTenant } from '../middlewares/tenant';
import { changeProductStock, createCashMovement, createClienteCuentaMovimiento } from '../services/commerce';

type Tx = Prisma.TransactionClient;

async function validateVentaReferences(tx: Tx, barberiaId: string, input: { clienteId?: string | null; barberoId?: string | null; turnoId?: string | null; items: Array<{ servicioId?: string | null; productoId?: string | null; tipoItem: string }> }) {
  const [cliente, barbero, turno] = await Promise.all([
    input.clienteId ? tx.cliente.findFirst({ where: { id: input.clienteId, barberiaId, activo: true } }) : null,
    input.barberoId ? tx.barbero.findFirst({ where: { id: input.barberoId, barberiaId, activo: true } }) : null,
    input.turnoId ? tx.turno.findFirst({ where: { id: input.turnoId, barberiaId } }) : null,
  ]);

  if (input.clienteId && !cliente) throw new Error('Cliente inválido');
  if (input.barberoId && !barbero) throw new Error('Barbero inválido');
  if (input.turnoId && !turno) throw new Error('Turno inválido');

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

async function buildTurnoDraft(tx: Tx, barberiaId: string, sucursalId: string, turnoId: string) {
  const existing = await tx.venta.findFirst({
    where: { barberiaId, turnoId },
    include: { items: true, cliente: true, barbero: true, cobros: true, turno: { include: { servicio: true, cliente: true, barbero: true } } },
  });

  if (existing) {
    return existing;
  }

  const turno = await tx.turno.findFirst({
    where: { id: turnoId, barberiaId },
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
    include: { items: true, cliente: true, barbero: true, cobros: true, turno: { include: { servicio: true, cliente: true, barbero: true } } },
  });

  return venta;
}

export async function registerVentaRoutes(app: FastifyInstance) {
  app.get('/ventas', { preHandler: [requireAuth, requireTenant] }, async (request) =>
    prisma.venta.findMany({
      where: { barberiaId: request.tenant!.barberiaId },
      include: { items: true, cliente: true, barbero: true, cobros: true, turno: true },
      orderBy: [{ fecha: 'desc' }, { createdAt: 'desc' }],
    }),
  );

  app.post('/ventas', { preHandler: [requireAuth, requireTenant] }, async (request, reply) => {
    const input = ventaSchema.parse(request.body);
    const { barberiaId, sucursalId } = request.tenant!;

    try {
      const venta = await prisma.$transaction(async (tx) => {
        await validateVentaReferences(tx, barberiaId, input);

        const createdVenta = await tx.venta.create({
          data: {
            barberiaId,
            sucursalId,
            clienteId: input.clienteId || null,
            turnoId: input.turnoId || null,
            barberoId: input.barberoId || null,
            fecha: new Date(input.fecha),
            estado: input.estado,
            subtotal: input.subtotal,
            descuentoTotal: input.descuentoTotal,
            total: input.total,
            saldoPendiente: input.total,
            observacion: input.observacion || null,
            items: {
              create: input.items.map((item) => ({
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

        if (input.estado === 'CONFIRMADA') {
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

  app.post('/ventas/desde-turno/:turnoId', { preHandler: [requireAuth, requireTenant] }, async (request, reply) => {
    const params = request.params as { turnoId: string };
    const { barberiaId, sucursalId } = request.tenant!;

    try {
      const venta = await prisma.$transaction((tx) => buildTurnoDraft(tx, barberiaId, sucursalId, params.turnoId));
      return reply.code(201).send(venta);
    } catch (error) {
      return reply.badRequest(error instanceof Error ? error.message : 'No se pudo preparar el facturador');
    }
  });

  app.get('/ventas/:id', { preHandler: [requireAuth, requireTenant] }, async (request, reply) => {
    const params = request.params as { id: string };
    const venta = await prisma.venta.findFirst({
      where: { id: params.id, barberiaId: request.tenant!.barberiaId },
      include: { items: true, cliente: true, barbero: true, cobros: true, turno: { include: { cliente: true, barbero: true, servicio: true } } },
    });

    if (!venta) {
      return reply.notFound('Venta no encontrada');
    }

    return venta;
  });

  app.patch('/ventas/:id', { preHandler: [requireAuth, requireTenant] }, async (request, reply) => {
    const params = request.params as { id: string };
    const input = ventaPatchSchema.parse(request.body);
    const { barberiaId } = request.tenant!;
    const current = await prisma.venta.findFirst({
      where: { id: params.id, barberiaId },
      include: { cobros: true },
    });

    if (!current) {
      return reply.notFound('Venta no encontrada');
    }

    if (current.estado !== 'BORRADOR' || current.cobros.length) {
      return reply.badRequest('Solo se pueden editar ventas en borrador sin cobros');
    }

    if (input.items || input.clienteId || input.barberoId || input.turnoId) {
      await prisma.$transaction(async (tx) => {
        await validateVentaReferences(tx, barberiaId, {
          clienteId: input.clienteId ?? current.clienteId,
          barberoId: input.barberoId ?? current.barberoId,
          turnoId: input.turnoId ?? current.turnoId,
          items: (input.items as any) ?? (await tx.ventaItem.findMany({ where: { ventaId: current.id } })),
        });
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
          barberoId: input.barberoId === undefined ? undefined : input.barberoId || null,
          fecha: input.fecha ? new Date(input.fecha) : undefined,
          subtotal: input.subtotal ?? undefined,
          descuentoTotal: input.descuentoTotal ?? undefined,
          total: input.total ?? undefined,
          saldoPendiente: input.total ?? undefined,
          observacion: input.observacion === undefined ? undefined : input.observacion || null,
          items: input.items
            ? {
                create: input.items.map((item: typeof input.items[number]) => ({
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

  app.post('/ventas/:id/confirmar', { preHandler: [requireAuth, requireTenant] }, async (request, reply) => {
    const params = request.params as { id: string };
    const venta = await prisma.venta.findFirst({
      where: { id: params.id, barberiaId: request.tenant!.barberiaId },
    });

    if (!venta) {
      return reply.notFound('Venta no encontrada');
    }

    try {
      const result = await prisma.$transaction((tx) => confirmVenta(tx, venta.id));
      return result;
    } catch (error) {
      return reply.badRequest(error instanceof Error ? error.message : 'No se pudo confirmar la venta');
    }
  });

  app.post('/ventas/:id/cobros', { preHandler: [requireAuth, requireTenant] }, async (request, reply) => {
    const params = request.params as { id: string };
    const input = cobroClienteSchema.parse(request.body);
    const { barberiaId, sucursalId } = request.tenant!;

    try {
      const venta = await prisma.$transaction(async (tx) => {
        const current = await tx.venta.findFirst({
          where: { id: params.id, barberiaId },
          include: { items: true, cobros: true, cliente: true, turno: true },
        });

        if (!current) {
          throw new Error('Venta no encontrada');
        }

        if (current.estado === 'ANULADA') {
          throw new Error('La venta está anulada');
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
          sucursalId,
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

  app.post('/ventas/:id/anular', { preHandler: [requireAuth, requireTenant] }, async (request, reply) => {
    const params = request.params as { id: string };
    const { barberiaId } = request.tenant!;

    try {
      await prisma.$transaction(async (tx) => {
        const venta = await tx.venta.findFirst({
          where: { id: params.id, barberiaId },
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
