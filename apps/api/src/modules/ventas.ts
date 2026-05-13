import { FastifyInstance } from 'fastify';
import { ventaSchema } from '@barberia/shared';
import { prisma } from '../lib/prisma';
import { requireAuth } from '../middlewares/auth';
import { requireTenant } from '../middlewares/tenant';

export async function registerVentaRoutes(app: FastifyInstance) {
  app.get('/ventas', { preHandler: [requireAuth, requireTenant] }, async (request) =>
    prisma.venta.findMany({
      where: { barberiaId: request.tenant!.barberiaId },
      include: { items: true, cliente: true, barbero: true },
      orderBy: [{ fecha: 'desc' }, { createdAt: 'desc' }],
    }),
  );

  app.post('/ventas', { preHandler: [requireAuth, requireTenant] }, async (request, reply) => {
    const input = ventaSchema.parse(request.body);
    const { barberiaId, sucursalId } = request.tenant!;

    const venta = await prisma.$transaction(async (tx: any) => {
      for (const item of input.items) {
        if (item.tipoItem === 'PRODUCTO' && item.productoId) {
          const producto = await tx.producto.findFirst({ where: { id: item.productoId, barberiaId, activo: true } });
          if (!producto || producto.stockActual < item.cantidad) {
            throw new Error(`Stock insuficiente para ${item.descripcion}`);
          }
          await tx.producto.update({
            where: { id: producto.id },
            data: { stockActual: { decrement: item.cantidad } },
          });
        }
      }

      const createdVenta = await tx.venta.create({
        data: {
          barberiaId,
          sucursalId,
          clienteId: input.clienteId || null,
          barberoId: input.barberoId || null,
          fecha: new Date(input.fecha),
          total: input.total,
          medioPago: input.medioPago,
          estado: input.estado,
          observaciones: input.observaciones || null,
          items: {
            create: input.items.map((item) => ({
              tipoItem: item.tipoItem,
              servicioId: item.servicioId || null,
              productoId: item.productoId || null,
              barberoId: item.barberoId || null,
              descripcion: item.descripcion,
              cantidad: item.cantidad,
              precioUnitario: item.precioUnitario,
              subtotal: item.subtotal,
            })),
          },
        },
        include: { items: true },
      });

      if (input.estado === 'CONFIRMADA') {
        const movimiento = await tx.movimientoCaja.create({
          data: {
            barberiaId,
            sucursalId,
            fecha: new Date(input.fecha),
            tipo: 'INGRESO',
            categoria: input.items.some((item) => item.tipoItem === 'PRODUCTO') ? 'PRODUCTO' : 'SERVICIO',
            descripcion: 'Venta registrada',
            clienteId: input.clienteId || null,
            barberoId: input.barberoId || null,
            importe: input.total,
            medioPago: input.medioPago,
            estado: 'CONFIRMADO',
          },
        });

        await tx.venta.update({
          where: { id: createdVenta.id },
          data: { movimientoCajaId: movimiento.id },
        });
      }

      return createdVenta;
    });

    return reply.code(201).send(venta);
  });

  app.get('/ventas/:id', { preHandler: [requireAuth, requireTenant] }, async (request, reply) => {
    const params = request.params as { id: string };
    const venta = await prisma.venta.findFirst({
      where: { id: params.id, barberiaId: request.tenant!.barberiaId },
      include: { items: true, cliente: true, barbero: true, movimientoCaja: true },
    });
    if (!venta) return reply.notFound('Venta no encontrada');
    return venta;
  });

  app.put('/ventas/:id/anular', { preHandler: [requireAuth, requireTenant] }, async (request, reply) => {
    const params = request.params as { id: string };
    const { barberiaId } = request.tenant!;
    const venta = await prisma.venta.findFirst({
      where: { id: params.id, barberiaId },
      include: { items: true, movimientoCaja: true },
    });
    if (!venta) return reply.notFound('Venta no encontrada');

    await prisma.$transaction(async (tx: any) => {
      await tx.venta.update({ where: { id: venta.id }, data: { estado: 'ANULADA' } });

      for (const item of venta.items) {
        if (item.tipoItem === 'PRODUCTO' && item.productoId) {
          await tx.producto.update({
            where: { id: item.productoId },
            data: { stockActual: { increment: item.cantidad } },
          });
        }
      }

      if (venta.movimientoCajaId) {
        await tx.movimientoCaja.update({
          where: { id: venta.movimientoCajaId },
          data: { estado: 'ANULADO' },
        });
      }
    });

    return { ok: true };
  });
}
