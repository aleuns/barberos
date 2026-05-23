import { FastifyInstance } from 'fastify';
import { movimientoCajaSchema } from '@barberos/shared';
import { prisma } from '../lib/prisma';
import { requireAuth } from '../middlewares/auth';
import { requirePermission } from '../middlewares/permissions';
import { requireTenant } from '../middlewares/tenant';

export async function registerMovimientoRoutes(app: FastifyInstance) {
  const cashAccess = [requireAuth, requireTenant, requirePermission('cash')];

  function requireConcreteSucursal(reply: any, sucursalId: string | null) {
    if (sucursalId) {
      return sucursalId;
    }

    reply.badRequest('Debes seleccionar una sucursal concreta para registrar movimientos de caja.');
    return null;
  }

  app.get('/movimientos-caja', { preHandler: cashAccess }, async (request) => {
    const query = request.query as { fecha?: string };
    return prisma.movimientoCaja.findMany({
      where: {
        barberiaId: request.tenant!.barberiaId,
        fecha: query.fecha ? { gte: new Date(query.fecha), lt: new Date(`${query.fecha}T23:59:59.999Z`) } : undefined,
      },
      include: { cliente: true, barbero: true, servicio: true, producto: true },
      orderBy: [{ fecha: 'desc' }, { createdAt: 'desc' }],
    });
  });

  app.post('/movimientos-caja', { preHandler: cashAccess }, async (request, reply) => {
    const input = movimientoCajaSchema.parse(request.body);
    const activeSucursalId = requireConcreteSucursal(reply, request.tenant!.sucursalId);

    if (!activeSucursalId) {
      return;
    }
    const movimiento = await prisma.movimientoCaja.create({
      data: {
        barberiaId: request.tenant!.barberiaId,
        sucursalId: activeSucursalId,
        fecha: new Date(input.fecha),
        tipo: input.tipo,
        categoria: input.categoria,
        descripcion: input.descripcion,
        clienteId: input.clienteId || null,
        barberoId: input.barberoId || null,
        servicioId: input.servicioId || null,
        productoId: input.productoId || null,
        importe: input.importe,
        medioPago: input.medioPago,
        estado: input.estado,
        observaciones: input.observaciones || null,
      },
    });
    return reply.code(201).send(movimiento);
  });

  app.get('/movimientos-caja/:id', { preHandler: cashAccess }, async (request, reply) => {
    const params = request.params as { id: string };
    const movimiento = await prisma.movimientoCaja.findFirst({
      where: { id: params.id, barberiaId: request.tenant!.barberiaId },
    });
    if (!movimiento) return reply.notFound('Movimiento no encontrado');
    return movimiento;
  });

  app.put('/movimientos-caja/:id', { preHandler: cashAccess }, async (request, reply) => {
    const params = request.params as { id: string };
    const input = movimientoCajaSchema.partial().parse(request.body);
    const result = await prisma.movimientoCaja.updateMany({
      where: { id: params.id, barberiaId: request.tenant!.barberiaId },
      data: {
        fecha: input.fecha ? new Date(input.fecha) : undefined,
        tipo: input.tipo,
        categoria: input.categoria,
        descripcion: input.descripcion,
        clienteId: input.clienteId,
        barberoId: input.barberoId,
        servicioId: input.servicioId,
        productoId: input.productoId,
        importe: input.importe,
        medioPago: input.medioPago,
        estado: input.estado,
        observaciones: input.observaciones,
      },
    });
    if (!result.count) return reply.notFound('Movimiento no encontrado');
    return { ok: true };
  });

  app.delete('/movimientos-caja/:id', { preHandler: cashAccess }, async (request, reply) => {
    const params = request.params as { id: string };
    const result = await prisma.movimientoCaja.deleteMany({
      where: { id: params.id, barberiaId: request.tenant!.barberiaId },
    });
    if (!result.count) return reply.notFound('Movimiento no encontrado');
    return { ok: true };
  });
}
