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
          cuenta: {
            select: {
              id: true,
              plan: true,
            },
          },
          sucursales: {
            where: { activa: true, deleted: false },
            orderBy: { createdAt: 'asc' },
          },
        },
      },
    },
  });

  if (!membership || membership.barberia.sucursales.length === 0) {
    return reply.forbidden('No tienes acceso a la barbería activa');
  }

  const requestedSucursalId = request.authUser.sucursalId;
  const activeSucursal = membership.barberia.sucursales.find((sucursal) => sucursal.id === requestedSucursalId)
    ?? membership.barberia.sucursales[0];

  const resolvedBarbero = membership.rol === 'BARBERO'
    ? await prisma.barbero.findFirst({
        where: {
          barberiaId,
          sucursalId: activeSucursal.id,
          activo: true,
          email: {
            equals: request.authUser.email,
            mode: 'insensitive',
          },
        },
        select: { id: true },
      })
    : null;

  request.tenant = {
    userId: request.authUser.id,
    accountId: membership.barberia.cuenta?.id ?? null,
    accountPlan: membership.barberia.cuenta?.plan ?? null,
    barberiaId,
    sucursalId: activeSucursal.id,
    barberoId: resolvedBarbero?.id ?? null,
    role: membership.rol,
  };
}
