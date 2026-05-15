import { FastifyInstance } from 'fastify';
import { getAccountPlanLimit, hasAccountFeature, type AccountPlan, createBarberiaSchema } from '@barberia/shared';
import { prisma } from '../lib/prisma';
import { requireAuth } from '../middlewares/auth';

export async function registerBarberiaRoutes(app: FastifyInstance) {
  app.get('/barberias', { preHandler: [requireAuth] }, async (request) => {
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
      ciudad: item.barberia.ciudad,
      pais: item.barberia.pais,
    }));
  });

  app.post('/barberias', { preHandler: [requireAuth] }, async (request, reply) => {
    const input = createBarberiaSchema.parse(request.body);

    const account = await prisma.cuenta.findUnique({
      where: { ownerId: request.authUser!.id },
      select: { id: true, plan: true },
    });

    if (account?.plan) {
      const count = await prisma.barberia.count({
        where: {
          cuentaId: account.id,
          activa: true,
        },
      });

      const branchLimit = getAccountPlanLimit(account.plan as AccountPlan, 'branches');
      if (branchLimit !== null && count >= branchLimit) {
        return reply.forbidden('Tu plan actual no permite crear más sucursales.');
      }

      if (count >= 1 && !hasAccountFeature(account.plan as AccountPlan, 'MULTI_BRANCH')) {
        return reply.forbidden('Tu plan actual no habilita múltiples sucursales.');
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
    });

    return reply.code(201).send({ barberia, token, activeBarberiaId: barberia.id });
  });

  app.get('/barberias/actual', { preHandler: [requireAuth] }, async (request, reply) => {
    if (!request.authUser?.barberiaId) {
      return reply.send({ barberia: null });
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

    const membership = await prisma.usuarioBarberia.findFirst({
      where: {
        usuarioId: request.authUser!.id,
        barberiaId: body.barberiaId,
      },
      include: { barberia: true },
    });

    if (!membership || !membership.barberia.activa) {
      return reply.forbidden('No puedes seleccionar esa barbería');
    }

    const token = app.jwt.sign({
      sub: request.authUser!.id,
      email: request.authUser!.email,
      barberiaId: membership.barberiaId,
    });

    return { token, activeBarberiaId: membership.barberiaId };
  });
}
