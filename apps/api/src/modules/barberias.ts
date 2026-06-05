import { FastifyInstance } from 'fastify';
import { createBarberiaSchema, updateBarberiaSchema, createSucursalSchema, updateSucursalSchema } from '@barberos/shared';
import { prisma } from '../lib/prisma';
import { resolveAccountEntitlements, sendPlanFeatureRequired, sendPlanLimitReached } from '../lib/account';
import { requireAuth } from '../middlewares/auth';

function hasPlatformSuperadminAccess(platformRole?: string | null) {
  return platformRole === 'SUPERADMIN';
}

async function getAccountForUser(userId: string) {
  return prisma.cuenta.findUnique({
    where: { ownerId: userId },
    select: { id: true, plan: true },
  });
}

async function getMembershipForUser(userId: string, barberiaId: string) {
  return prisma.usuarioBarberia.findFirst({
    where: {
      usuarioId: userId,
      barberiaId,
    },
    include: {
      barberia: {
        select: {
          id: true,
          cuentaId: true,
          activa: true,
        },
      },
    },
  });
}

function canManageBarberia(role: string | null | undefined) {
  return role === 'OWNER' || role === 'ADMIN';
}

function canDeactivateBarberia(role: string | null | undefined) {
  return role === 'OWNER';
}

function canSelectAllSucursales(input: { platformRole?: string | null; role?: string | null }) {
  return input.platformRole === 'SUPERADMIN' || input.role === 'OWNER';
}

async function getActiveBarberiaAccess(request: { authUser?: { id?: string; barberiaId?: string; platformRole?: string | null } }) {
  const activeBarberiaId = request.authUser?.barberiaId;
  const isPlatformSuperadmin = hasPlatformSuperadminAccess(request.authUser?.platformRole);

  if (!activeBarberiaId) {
    return { activeBarberiaId: null, isPlatformSuperadmin, membership: null };
  }

  const membership = isPlatformSuperadmin
    ? null
    : await getMembershipForUser(request.authUser!.id!, activeBarberiaId);

  return {
    activeBarberiaId,
    isPlatformSuperadmin,
    membership,
  };
}

export async function registerBarberiaRoutes(app: FastifyInstance) {
  app.get('/barberias', { preHandler: [requireAuth] }, async (request) => {
    const isPlatformSuperadmin = hasPlatformSuperadminAccess(request.authUser?.platformRole);

    if (isPlatformSuperadmin) {
      const barberias = await prisma.barberia.findMany({
        where: { activa: true },
        orderBy: { createdAt: 'asc' },
      });

      return barberias.map((item) => ({
        id: item.id,
        nombre: item.nombre,
        rol: 'ADMINISTRATOR',
        activa: item.activa,
        telefono: item.telefono,
        email: item.email,
        direccion: item.direccion,
        ciudad: item.ciudad,
        pais: item.pais,
      }));
    }

    const barberias = await prisma.usuarioBarberia.findMany({
      where: { usuarioId: request.authUser!.id },
      include: { barberia: true },
      orderBy: { createdAt: 'asc' },
    });

    return barberias.map((item: any) => ({
      id: item.barberia.id,
      nombre: item.barberia.nombre,
      rol: item.rol,
      activa: item.barberia.activa,
      telefono: item.barberia.telefono,
      email: item.barberia.email,
      direccion: item.barberia.direccion,
      ciudad: item.barberia.ciudad,
      pais: item.barberia.pais,
    }));
  });

  app.post('/barberias', { preHandler: [requireAuth] }, async (request, reply) => {
    const input = createBarberiaSchema.parse(request.body);
    const isPlatformSuperadmin = hasPlatformSuperadminAccess(request.authUser?.platformRole);

    const account = await getAccountForUser(request.authUser!.id);

    if (!account && !isPlatformSuperadmin) {
      return reply.forbidden('Solo el Owner de la cuenta puede crear barberías.');
    }

    if (account?.plan) {
      const count = await prisma.barberia.count({
        where: {
          cuentaId: account.id,
          activa: true,
        },
      });

      const entitlements = await resolveAccountEntitlements(account.id);
      const branchLimit = entitlements?.limits.branches ?? null;
      const canUseMultipleBranches = entitlements?.features.includes('MULTI_BRANCH') ?? false;

      if (entitlements && branchLimit !== null && count >= branchLimit) {
        return sendPlanLimitReached(reply, {
          entitlements,
          limitKey: 'branches',
          currentUsage: count,
          limit: branchLimit,
          message: 'Llegaste al límite de sucursales de tu plan. Mejorá a Multi para operar varias sucursales.',
        });
      }

      if (entitlements && count >= 1 && !canUseMultipleBranches) {
        return sendPlanFeatureRequired(reply, entitlements, 'MULTI_BRANCH', 'Llegaste al límite de sucursales de tu plan. Mejorá a Multi para operar varias sucursales.');
      }
    }

    const { barberia, sucursal } = await prisma.$transaction(async (tx: any) => {
      const created = await tx.barberia.create({
        data: {
          cuentaId: account?.id ?? null,
          nombre: input.nombre,
          razonSocial: input.razonSocial || null,
          cuit: input.cuit || null,
          telefono: input.telefono || null,
          email: input.email || null,
          direccion: input.direccion || null,
          ciudad: input.ciudad || null,
          provincia: input.provincia || null,
          pais: input.pais,
        },
      });

      const createdSucursal = await tx.sucursal.create({
        data: {
          barberiaId: created.id,
          nombre: 'Sucursal Principal',
          direccion: input.direccion || null,
          telefono: input.telefono || null,
        },
      });

      await tx.usuarioBarberia.create({
        data: {
          usuarioId: request.authUser!.id,
          barberiaId: created.id,
          rol: 'OWNER',
        },
      });

      return {
        barberia: created,
        sucursal: createdSucursal,
      };
    });

    const token = app.jwt.sign({
      sub: request.authUser!.id,
      email: request.authUser!.email,
      barberiaId: barberia.id,
      sucursalId: sucursal.id,
      allSucursales: false,
      platformRole: request.authUser?.platformRole,
    });

    return reply.code(201).send({ barberia, token, activeBarberiaId: barberia.id, activeSucursalId: sucursal.id });
  });

  app.patch('/barberias/:id', { preHandler: [requireAuth] }, async (request, reply) => {
    const params = request.params as { id: string };
    const input = updateBarberiaSchema.parse(request.body);
    const membership = await getMembershipForUser(request.authUser!.id, params.id);
    const isPlatformSuperadmin = hasPlatformSuperadminAccess(request.authUser?.platformRole);

    if (!membership && !isPlatformSuperadmin) {
      return reply.forbidden('No puedes editar esta barbería.');
    }

    if (!isPlatformSuperadmin && !canManageBarberia(membership?.rol)) {
      return reply.forbidden('No tienes permisos para editar esta barbería.');
    }

    const barberia = await prisma.barberia.update({
      where: { id: params.id },
      data: {
        nombre: input.nombre,
        telefono: input.telefono || null,
        email: input.email || null,
        pais: input.pais,
        ciudad: input.ciudad || null,
        direccion: input.direccion || null,
      },
    });

    return barberia;
  });

  app.post('/barberias/:id/desactivar', { preHandler: [requireAuth] }, async (request, reply) => {
    const params = request.params as { id: string };
    const membership = await getMembershipForUser(request.authUser!.id, params.id);
    const isPlatformSuperadmin = hasPlatformSuperadminAccess(request.authUser?.platformRole);

    if (!membership && !isPlatformSuperadmin) {
      return reply.forbidden('No puedes desactivar esta barbería.');
    }

    if (!isPlatformSuperadmin && !canDeactivateBarberia(membership?.rol)) {
      return reply.forbidden('Solo el Owner puede desactivar esta barbería.');
    }

    if (!isPlatformSuperadmin && request.authUser?.barberiaId === params.id) {
      return reply.badRequest('Selecciona otra barbería activa antes de desactivar la actual.');
    }

    const cuentaId = membership?.barberia.cuentaId ?? null;

    if (!isPlatformSuperadmin && cuentaId) {
      const activeCount = await prisma.barberia.count({
        where: {
          cuentaId,
          activa: true,
        },
      });

      if (activeCount <= 1) {
        return reply.badRequest('No puedes desactivar la única barbería activa de la cuenta.');
      }
    }

    await prisma.$transaction(async (tx) => {
      await tx.barberia.update({
        where: { id: params.id },
        data: { activa: false },
      });

      await tx.sucursal.updateMany({
        where: { barberiaId: params.id },
        data: { activa: false },
      });
    });

    return { ok: true };
  });

  app.get('/barberias/actual', { preHandler: [requireAuth] }, async (request, reply) => {
    if (!request.authUser?.barberiaId) {
      return reply.send({ barberia: null });
    }

    const isPlatformSuperadmin = hasPlatformSuperadminAccess(request.authUser?.platformRole);

    if (isPlatformSuperadmin) {
      const barberia = await prisma.barberia.findUnique({
        where: { id: request.authUser.barberiaId },
        include: { sucursales: true },
      });

      return { barberia, rol: 'ADMINISTRATOR' };
    }

    const membership = await prisma.usuarioBarberia.findFirst({
      where: {
        usuarioId: request.authUser.id,
        barberiaId: request.authUser.barberiaId,
      },
      include: { barberia: { include: { sucursales: true } } },
    });

    if (!membership) {
      return reply.send({ barberia: null });
    }

    return { barberia: membership.barberia, rol: membership.rol };
  });

  app.post('/barberias/seleccionar', { preHandler: [requireAuth] }, async (request, reply) => {
    const body = request.body as { barberiaId?: string };
    if (!body.barberiaId) {
      return reply.badRequest('Debes indicar la barbería a seleccionar');
    }

    const isPlatformSuperadmin = hasPlatformSuperadminAccess(request.authUser?.platformRole);

    const membership = isPlatformSuperadmin
      ? null
      : await prisma.usuarioBarberia.findFirst({
          where: {
            usuarioId: request.authUser!.id,
            barberiaId: body.barberiaId,
            barberia: { activa: true },
          },
          select: { id: true },
        });

    if (!isPlatformSuperadmin && !membership) {
      return reply.forbidden('No puedes seleccionar esa barbería');
    }

    const barberia = await prisma.barberia.findUnique({
      where: { id: body.barberiaId },
      include: {
        sucursales: {
          where: { activa: true, deleted: false },
          orderBy: { createdAt: 'asc' },
          take: 1,
          select: { id: true },
        },
      },
    });

    if (!barberia?.activa || barberia.sucursales.length === 0) {
      return reply.forbidden('No puedes seleccionar esa barbería');
    }

    const defaultSucursalId = barberia.sucursales[0].id;

    const token = app.jwt.sign({
      sub: request.authUser!.id,
      email: request.authUser!.email,
      barberiaId: barberia.id,
      sucursalId: defaultSucursalId,
      allSucursales: false,
      platformRole: request.authUser?.platformRole,
    });

    return { token, activeBarberiaId: barberia.id, activeSucursalId: defaultSucursalId };
  });

  app.post('/sucursales/seleccionar', { preHandler: [requireAuth] }, async (request, reply) => {
    const body = request.body as { sucursalId?: string | null };
    const activeBarberiaId = request.authUser?.barberiaId;
    if (!activeBarberiaId) {
      return reply.badRequest('Debes seleccionar una cuenta activa antes de cambiar de sucursal');
    }

    const isPlatformSuperadmin = hasPlatformSuperadminAccess(request.authUser?.platformRole);
    const membership = isPlatformSuperadmin
      ? null
      : await prisma.usuarioBarberia.findFirst({
          where: {
            usuarioId: request.authUser!.id,
            barberiaId: activeBarberiaId,
            barberia: { activa: true },
          },
          select: { id: true, rol: true },
        });

    if (!isPlatformSuperadmin && !membership) {
      return reply.forbidden('No puedes cambiar de sucursal en esta cuenta');
    }

    const allowAllSucursales = canSelectAllSucursales({
      platformRole: request.authUser?.platformRole,
      role: membership?.rol ?? null,
    });

    if (body.sucursalId == null) {
      if (!allowAllSucursales) {
        return reply.forbidden('Tu perfil actual no puede operar sobre todas las sucursales.');
      }

      const token = app.jwt.sign({
        sub: request.authUser!.id,
        email: request.authUser!.email,
        barberiaId: activeBarberiaId,
        sucursalId: null,
        allSucursales: true,
        impersonation: request.authUser?.impersonation ?? null,
        platformRole: request.authUser?.platformRole,
      });

      return { token, activeBarberiaId, activeSucursalId: null, allSucursales: true };
    }

    if (!body.sucursalId) {
      return reply.badRequest('Debes indicar la sucursal a seleccionar');
    }

    const sucursal = await prisma.sucursal.findFirst({
      where: {
        id: body.sucursalId,
        barberiaId: activeBarberiaId,
        activa: true,
        deleted: false,
        barberia: { activa: true },
      },
      select: { id: true },
    });

    if (!sucursal) {
      return reply.forbidden('No puedes seleccionar esa sucursal');
    }

    const token = app.jwt.sign({
      sub: request.authUser!.id,
      email: request.authUser!.email,
      barberiaId: activeBarberiaId,
      sucursalId: sucursal.id,
      allSucursales: false,
      impersonation: request.authUser?.impersonation ?? null,
      platformRole: request.authUser?.platformRole,
    });

    return { token, activeBarberiaId: activeBarberiaId, activeSucursalId: sucursal.id, allSucursales: false };
  });

  app.post('/sucursales', { preHandler: [requireAuth] }, async (request, reply) => {
    const input = createSucursalSchema.parse(request.body);
    const { activeBarberiaId, isPlatformSuperadmin, membership } = await getActiveBarberiaAccess(request);

    if (!activeBarberiaId) {
      return reply.badRequest('Debes seleccionar una cuenta activa antes de crear sucursales.');
    }

    if (!isPlatformSuperadmin && !canManageBarberia(membership?.rol)) {
      return reply.forbidden('No tienes permisos para crear sucursales en esta cuenta.');
    }

    const sucursal = await prisma.sucursal.create({
      data: {
        barberiaId: activeBarberiaId,
        nombre: input.nombre,
        telefono: input.telefono || null,
        direccion: input.direccion || null,
      },
    });

    return reply.code(201).send(sucursal);
  });

  app.patch('/sucursales/:id', { preHandler: [requireAuth] }, async (request, reply) => {
    const params = request.params as { id: string };
    const input = updateSucursalSchema.parse(request.body);
    const { activeBarberiaId, isPlatformSuperadmin, membership } = await getActiveBarberiaAccess(request);

    if (!activeBarberiaId) {
      return reply.badRequest('Debes seleccionar una cuenta activa antes de editar sucursales.');
    }

    if (!isPlatformSuperadmin && !canManageBarberia(membership?.rol)) {
      return reply.forbidden('No tienes permisos para editar sucursales en esta cuenta.');
    }

    const sucursal = await prisma.sucursal.findFirst({
      where: { id: params.id, barberiaId: activeBarberiaId },
      select: { id: true },
    });

    if (!sucursal) {
      return reply.notFound('Sucursal no encontrada');
    }

    const updated = await prisma.sucursal.update({
      where: { id: params.id },
      data: {
        nombre: input.nombre,
        telefono: input.telefono || null,
        direccion: input.direccion || null,
      },
    });

    return updated;
  });

  app.post('/sucursales/:id/eliminar', { preHandler: [requireAuth] }, async (request, reply) => {
    const params = request.params as { id: string };
    const { activeBarberiaId, isPlatformSuperadmin, membership } = await getActiveBarberiaAccess(request);

    if (!activeBarberiaId) {
      return reply.badRequest('Debes seleccionar una cuenta activa antes de administrar sucursales.');
    }

    if (!isPlatformSuperadmin && !canDeactivateBarberia(membership?.rol)) {
      return reply.forbidden('Solo el Owner puede ocultar sucursales.');
    }

    const sucursal = await prisma.sucursal.findFirst({
      where: { id: params.id, barberiaId: activeBarberiaId },
      select: { id: true, deleted: true },
    });

    if (!sucursal) {
      return reply.notFound('Sucursal no encontrada');
    }

    if (sucursal.deleted) {
      return { ok: true };
    }

    await prisma.sucursal.update({
      where: { id: params.id },
      data: {
        deleted: true,
        deletedAt: new Date(),
      },
    });

    return { ok: true };
  });

  app.post('/sucursales/:id/restaurar', { preHandler: [requireAuth] }, async (request, reply) => {
    const params = request.params as { id: string };
    const { activeBarberiaId, isPlatformSuperadmin, membership } = await getActiveBarberiaAccess(request);

    if (!activeBarberiaId) {
      return reply.badRequest('Debes seleccionar una cuenta activa antes de administrar sucursales.');
    }

    if (!isPlatformSuperadmin && !canDeactivateBarberia(membership?.rol)) {
      return reply.forbidden('Solo el Owner puede restaurar sucursales.');
    }

    const sucursal = await prisma.sucursal.findFirst({
      where: { id: params.id, barberiaId: activeBarberiaId },
      select: { id: true },
    });

    if (!sucursal) {
      return reply.notFound('Sucursal no encontrada');
    }

    await prisma.sucursal.update({
      where: { id: params.id },
      data: {
        deleted: false,
        deletedAt: null,
      },
    });

    return { ok: true };
  });
}
