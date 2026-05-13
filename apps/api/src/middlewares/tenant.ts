import { FastifyReply, FastifyRequest } from 'fastify';
import { prisma } from '../lib/prisma';

export async function requireTenant(request: FastifyRequest, reply: FastifyReply) {
  if (!request.authUser?.id) {
    return reply.unauthorized('Debes iniciar sesión');
  }

  const barberiaId = request.authUser.barberiaId;
  if (!barberiaId) {
    return reply.badRequest('Debes seleccionar una barbería activa');
  }

  const membership = await prisma.usuarioBarberia.findFirst({
    where: {
      usuarioId: request.authUser.id,
      barberiaId,
      barberia: { activa: true },
    },
    include: {
      barberia: {
        include: {
          sucursales: {
            where: { activa: true },
            orderBy: { createdAt: 'asc' },
            take: 1,
          },
        },
      },
    },
  });

  if (!membership || membership.barberia.sucursales.length === 0) {
    return reply.forbidden('No tienes acceso a la barbería activa');
  }

  request.tenant = {
    userId: request.authUser.id,
    barberiaId,
    sucursalId: membership.barberia.sucursales[0].id,
    role: membership.rol,
  };
}
