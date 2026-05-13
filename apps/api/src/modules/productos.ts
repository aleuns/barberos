import { FastifyInstance } from 'fastify';
import { productoSchema } from '@barberia/shared';
import { prisma } from '../lib/prisma';
import { requireAuth } from '../middlewares/auth';
import { requireTenant } from '../middlewares/tenant';

export async function registerProductoRoutes(app: FastifyInstance) {
  app.get('/productos', { preHandler: [requireAuth, requireTenant] }, async (request) =>
    prisma.producto.findMany({
      where: { barberiaId: request.tenant!.barberiaId, activo: true },
      orderBy: [{ categoria: 'asc' }, { nombre: 'asc' }],
    }),
  );

  app.post('/productos', { preHandler: [requireAuth, requireTenant] }, async (request, reply) => {
    const input = productoSchema.parse(request.body);
    const producto = await prisma.producto.create({
      data: {
        barberiaId: request.tenant!.barberiaId,
        nombre: input.nombre,
        categoria: input.categoria,
        precioVenta: input.precioVenta,
        costo: input.costo,
        stockActual: input.stockActual,
        stockMinimo: input.stockMinimo,
        observaciones: input.observaciones || null,
      },
    });
    return reply.code(201).send(producto);
  });

  app.get('/productos/:id', { preHandler: [requireAuth, requireTenant] }, async (request, reply) => {
    const params = request.params as { id: string };
    const producto = await prisma.producto.findFirst({
      where: { id: params.id, barberiaId: request.tenant!.barberiaId },
    });
    if (!producto) return reply.notFound('Producto no encontrado');
    return producto;
  });

  app.put('/productos/:id', { preHandler: [requireAuth, requireTenant] }, async (request, reply) => {
    const params = request.params as { id: string };
    const input = productoSchema.parse(request.body);
    const result = await prisma.producto.updateMany({
      where: { id: params.id, barberiaId: request.tenant!.barberiaId },
      data: {
        nombre: input.nombre,
        categoria: input.categoria,
        precioVenta: input.precioVenta,
        costo: input.costo,
        stockActual: input.stockActual,
        stockMinimo: input.stockMinimo,
        observaciones: input.observaciones || null,
      },
    });
    if (!result.count) return reply.notFound('Producto no encontrado');
    return { ok: true };
  });

  app.delete('/productos/:id', { preHandler: [requireAuth, requireTenant] }, async (request, reply) => {
    const params = request.params as { id: string };
    const result = await prisma.producto.updateMany({
      where: { id: params.id, barberiaId: request.tenant!.barberiaId },
      data: { activo: false },
    });
    if (!result.count) return reply.notFound('Producto no encontrado');
    return { ok: true };
  });
}
