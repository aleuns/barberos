import { FastifyInstance } from 'fastify';
import { getAccountPlanLimit, hasAccountFeature, type AccountPlan, createBarberiaSchema, updateBarberiaSchema } from '@barberia/shared';
import { prisma } from '../lib/prisma';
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

      const branchLimit = getAccountPlanLimit(account.plan as AccountPlan, 'branches');
      if (branchLimit !== null && count >= branchLimit) {
        return reply.forbidden('Tu plan actual no permite crear más barberías.');
      }

      if (count >= 1 && !hasAccountFeature(account.plan as AccountPlan, 'MULTI_BRANCH')) {
        return reply.forbidden('Tu plan actual no habilita múltiples barberías.');
      }
    }

    const barberia = await prisma.$transaction(async (tx: any) => {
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

      await tx.sucursal.create({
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

      return created;
    });

    const token = app.jwt.sign({
      sub: request.authUser!.id,
      email: request.authUser!.email,
      barberiaId: barberia.id,
      platformRole: request.authUser?.platformRole,
    });

    return reply.code(201).send({ barberia, token, activeBarberiaId: barberia.id });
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

    if (!isPlatformSuperadmin) {
      return reply.forbidden('Solo un Administrator puede cambiar de cuenta activa.');
    }

    const barberia = await prisma.barberia.findUnique({
      where: { id: body.barberiaId },
      select: { id: true, activa: true },
    });

    if (!barberia?.activa) {
      return reply.forbidden('No puedes seleccionar esa barbería');
    }

    const token = app.jwt.sign({
      sub: request.authUser!.id,
      email: request.authUser!.email,
      barberiaId: barberia.id,
      platformRole: request.authUser?.platformRole,
    });

    return { token, activeBarberiaId: barberia.id };
  });
}
