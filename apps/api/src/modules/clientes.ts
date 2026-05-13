import { FastifyInstance } from 'fastify';
import { clienteSchema } from '@barberia/shared';
import { prisma } from '../lib/prisma';
import { requireAuth } from '../middlewares/auth';
import { requireTenant } from '../middlewares/tenant';

export async function registerClienteRoutes(app: FastifyInstance) {
  app.get('/clientes', { preHandler: [requireAuth, requireTenant] }, async (request) => {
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
            ]
          : undefined,
      },
      orderBy: [{ nombre: 'asc' }, { apellido: 'asc' }],
    });
  });

  app.post('/clientes', { preHandler: [requireAuth, requireTenant] }, async (request, reply) => {
    const input = clienteSchema.parse(request.body);
    const cliente = await prisma.cliente.create({
      data: {
        barberiaId: request.tenant!.barberiaId,
        sucursalId: request.tenant!.sucursalId,
        nombre: input.nombre,
        apellido: input.apellido,
        telefono: input.telefono,
        email: input.email || null,
        fechaNacimiento: input.fechaNacimiento || null,
        observaciones: input.observaciones || null,
      },
    });
    return reply.code(201).send(cliente);
  });

  app.get('/clientes/:id', { preHandler: [requireAuth, requireTenant] }, async (request, reply) => {
    const params = request.params as { id: string };
    const cliente = await prisma.cliente.findFirst({
      where: { id: params.id, barberiaId: request.tenant!.barberiaId },
      include: { turnos: true, ventas: true },
    });
    if (!cliente) return reply.notFound('Cliente no encontrado');
    return cliente;
  });

  app.put('/clientes/:id', { preHandler: [requireAuth, requireTenant] }, async (request, reply) => {
    const params = request.params as { id: string };
    const input = clienteSchema.parse(request.body);
    const cliente = await prisma.cliente.updateMany({
      where: { id: params.id, barberiaId: request.tenant!.barberiaId },
      data: {
        nombre: input.nombre,
        apellido: input.apellido,
        telefono: input.telefono,
        email: input.email || null,
        fechaNacimiento: input.fechaNacimiento || null,
        observaciones: input.observaciones || null,
      },
    });
    if (!cliente.count) return reply.notFound('Cliente no encontrado');
    return { ok: true };
  });

  app.delete('/clientes/:id', { preHandler: [requireAuth, requireTenant] }, async (request, reply) => {
    const params = request.params as { id: string };
    const result = await prisma.cliente.updateMany({
      where: { id: params.id, barberiaId: request.tenant!.barberiaId },
      data: { activo: false },
    });
    if (!result.count) return reply.notFound('Cliente no encontrado');
    return { ok: true };
  });
}
