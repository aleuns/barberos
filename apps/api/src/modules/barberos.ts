import { FastifyInstance } from 'fastify';
import { barberoSchema } from '@barberia/shared';
import { prisma } from '../lib/prisma';
import { requireAuth } from '../middlewares/auth';
import { requireTenant } from '../middlewares/tenant';

export async function registerBarberoRoutes(app: FastifyInstance) {
  app.get('/barberos', { preHandler: [requireAuth, requireTenant] }, async (request) =>
    prisma.barbero.findMany({
      where: { barberiaId: request.tenant!.barberiaId, activo: true },
      orderBy: [{ nombre: 'asc' }, { apellido: 'asc' }],
    }),
  );

  app.post('/barberos', { preHandler: [requireAuth, requireTenant] }, async (request, reply) => {
    const input = barberoSchema.parse(request.body);
    const barbero = await prisma.barbero.create({
      data: {
        barberiaId: request.tenant!.barberiaId,
        sucursalId: request.tenant!.sucursalId,
        nombre: input.nombre,
        apellido: input.apellido,
        telefono: input.telefono,
        email: input.email || null,
        colorCalendario: input.colorCalendario,
        porcentajeComision: input.porcentajeComision,
        observaciones: input.observaciones || null,
      },
    });
    return reply.code(201).send(barbero);
  });

  app.get('/barberos/:id', { preHandler: [requireAuth, requireTenant] }, async (request, reply) => {
    const params = request.params as { id: string };
    const barbero = await prisma.barbero.findFirst({
      where: { id: params.id, barberiaId: request.tenant!.barberiaId },
      include: { turnos: true, ventas: true },
    });
    if (!barbero) return reply.notFound('Barbero no encontrado');
    return barbero;
  });

  app.put('/barberos/:id', { preHandler: [requireAuth, requireTenant] }, async (request, reply) => {
    const params = request.params as { id: string };
    const input = barberoSchema.parse(request.body);
    const result = await prisma.barbero.updateMany({
      where: { id: params.id, barberiaId: request.tenant!.barberiaId },
      data: {
        nombre: input.nombre,
        apellido: input.apellido,
        telefono: input.telefono,
        email: input.email || null,
        colorCalendario: input.colorCalendario,
        porcentajeComision: input.porcentajeComision,
        observaciones: input.observaciones || null,
      },
    });
    if (!result.count) return reply.notFound('Barbero no encontrado');
    return { ok: true };
  });

  app.delete('/barberos/:id', { preHandler: [requireAuth, requireTenant] }, async (request, reply) => {
    const params = request.params as { id: string };
    const result = await prisma.barbero.updateMany({
      where: { id: params.id, barberiaId: request.tenant!.barberiaId },
      data: { activo: false },
    });
    if (!result.count) return reply.notFound('Barbero no encontrado');
    return { ok: true };
  });
}
