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

  const requestedSucursalId = request.authUser.sucursalId;
  const requestedAllSucursales = request.authUser.allSucursales === true;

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
              ownerId: true,
              businessName: true,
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

  const impersonation = request.authUser.impersonation;
  const isSuperadminImpersonatingOwner = request.authUser.platformRole === 'SUPERADMIN'
    && impersonation?.active
    && impersonation.targetBarberiaId === barberiaId;

  const barberia = membership?.barberia ?? (isSuperadminImpersonatingOwner
    ? await prisma.barberia.findFirst({
        where: {
          id: barberiaId,
          activa: true,
          cuentaId: impersonation.targetAccountId,
          cuenta: { ownerId: impersonation.targetOwnerUserId },
        },
        include: {
          cuenta: {
            select: {
              id: true,
              plan: true,
              ownerId: true,
              businessName: true,
            },
          },
          sucursales: {
            where: { activa: true, deleted: false },
            orderBy: { createdAt: 'asc' },
          },
        },
      })
    : null);

  if (!barberia || barberia.sucursales.length === 0) {
    return reply.forbidden('No tienes acceso a la barbería activa');
  }

  const effectiveRole = isSuperadminImpersonatingOwner ? 'OWNER' : membership?.rol;
  if (!effectiveRole) {
    return reply.forbidden('No tienes acceso a la barbería activa');
  }

  const allowAllSucursales = requestedAllSucursales && (request.authUser.platformRole === 'SUPERADMIN' || effectiveRole === 'OWNER');
  const activeSucursal = allowAllSucursales
    ? null
    : barberia.sucursales.find((sucursal) => sucursal.id === requestedSucursalId) ?? barberia.sucursales[0];

  const resolvedBarbero = effectiveRole === 'BARBERO' && activeSucursal
    ? await (async () => {
        const linkedBarbero = await prisma.barbero.findFirst({
          where: {
            usuarioId: request.authUser!.id,
            barberiaId,
            sucursalId: activeSucursal.id,
            activo: true,
          },
          select: { id: true },
        });

        if (linkedBarbero) {
          return linkedBarbero;
        }

        const fallbackBarbero = await prisma.barbero.findFirst({
          where: {
            barberiaId,
            sucursalId: activeSucursal.id,
            activo: true,
            email: {
              equals: request.authUser!.email,
              mode: 'insensitive',
            },
          },
          select: { id: true },
        });

        if (fallbackBarbero) {
          await prisma.barbero.updateMany({
            where: {
              id: fallbackBarbero.id,
              usuarioId: null,
            },
            data: {
              usuarioId: request.authUser!.id,
            },
          });
        }

        return fallbackBarbero;
      })()
    : null;

  request.tenant = {
    userId: request.authUser.id,
    accountId: barberia.cuenta?.id ?? null,
    accountPlan: barberia.cuenta?.plan ?? null,
    barberiaId,
    sucursalId: activeSucursal?.id ?? null,
    allSucursales: allowAllSucursales,
    barberoId: resolvedBarbero?.id ?? null,
    role: effectiveRole,
  };
}
