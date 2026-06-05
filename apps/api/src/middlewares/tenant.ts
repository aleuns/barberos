import { FastifyReply, FastifyRequest } from 'fastify';
import { resolveAuthenticatedBarber } from '../lib/authenticated-barber';
import { resolveAccountEntitlements } from '../lib/account';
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

  const resolvedBarbero = effectiveRole === 'BARBERO'
    ? await resolveAuthenticatedBarber({
        barberiaId,
        userId: request.authUser.id,
      })
    : null;

  const accountEntitlements = barberia.cuenta?.id
    ? await resolveAccountEntitlements(barberia.cuenta.id)
    : null;

  request.tenant = {
    userId: request.authUser.id,
    accountId: barberia.cuenta?.id ?? null,
    accountPlan: accountEntitlements?.realPlan ?? barberia.cuenta?.plan ?? null,
    effectiveAccountPlan: accountEntitlements?.effectivePlan ?? barberia.cuenta?.plan ?? null,
    effectiveAccountFeatures: accountEntitlements?.features ?? [],
    effectiveAccountLimits: accountEntitlements?.limits ?? {
      branches: null,
      barbers: null,
      users: null,
      clients: null,
    },
    accountAccessReason: accountEntitlements?.accessReason ?? null,
    barberiaId,
    sucursalId: activeSucursal?.id ?? null,
    allSucursales: allowAllSucursales,
    barberoId: resolvedBarbero?.id ?? null,
    role: effectiveRole,
  };
}
