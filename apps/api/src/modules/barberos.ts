import { randomUUID } from 'node:crypto';
import { writeFile } from 'node:fs/promises';
import path from 'node:path';
import bcrypt from 'bcryptjs';
import { FastifyInstance } from 'fastify';
import { Prisma } from '@prisma/client';
import { barberoSchema, type AccountPlan } from '@barberos/shared';
import { z } from 'zod';
import { prisma } from '../lib/prisma';
import { resolveAccountPlanLimit, resolveTenantAccount } from '../lib/account';
import { findBarberoUserIdByEmail } from '../lib/barbero-user-link';
import { DEFAULT_PUBLIC_BOOKING_AVAILABILITY, resolveProfessionalServiceIds } from '../lib/public-booking';
import { issueUserAccessSetupEmail } from '../lib/user-access-setup';
import { requireAuth } from '../middlewares/auth';
import { requireAnyPermission, requirePermission } from '../middlewares/permissions';
import { requireTenant } from '../middlewares/tenant';
import { barberUploadsRoot, publicUploadPath, removeUpload } from '../lib/uploads';

const allowedImageTypes = new Set(['image/jpeg', 'image/png', 'image/webp']);
const createBarberoAccessSchema = z.object({
  sendActivationEmail: z.boolean().optional().default(true),
}).strict();

function getImageExtension(mimeType: string) {
  switch (mimeType) {
    case 'image/jpeg':
      return 'jpg';
    case 'image/png':
      return 'png';
    case 'image/webp':
      return 'webp';
    default:
      return null;
  }
}

function parsePublicOpeningHours(publicOpeningHours: unknown) {
  if (!publicOpeningHours || typeof publicOpeningHours !== 'object' || Array.isArray(publicOpeningHours)) {
    return null;
  }

  const schedule = Object.entries(publicOpeningHours as Record<string, unknown>).flatMap(([dayOfWeek, entries]) => {
    if (!Array.isArray(entries)) {
      return [];
    }

    return entries.flatMap((entry) => {
      if (!entry || typeof entry !== 'object') {
        return [];
      }

      const candidate = entry as Record<string, unknown>;
      if (typeof candidate.start !== 'string' || typeof candidate.end !== 'string') {
        return [];
      }

      return [{
        dayOfWeek: Number(dayOfWeek),
        startTime: candidate.start,
        endTime: candidate.end,
      }];
    });
  });

  return schedule.length > 0 ? schedule : null;
}

export async function registerBarberoRoutes(app: FastifyInstance) {
  const barberAccess = [requireAuth, requireTenant, requirePermission('barbers')];
  const barberLookupAccess = [requireAuth, requireTenant, requireAnyPermission(['barbers', 'appointments', 'sales'])];

  async function ensureBarberoAccessUser(db: Prisma.TransactionClient | typeof prisma, input: {
    barberiaId: string;
    email: string;
    nombre: string;
    apellido: string;
    currentUserId?: string | null;
  }) {
    const normalizedEmail = input.email.trim().toLowerCase();
    const existingUser = input.currentUserId
      ? await db.usuario.findUnique({
          where: { id: input.currentUserId },
          select: {
            id: true,
            email: true,
            nombre: true,
            platformRole: true,
          },
        })
      : await db.usuario.findFirst({
          where: {
            email: {
              equals: normalizedEmail,
              mode: 'insensitive',
            },
          },
          select: {
            id: true,
            email: true,
            nombre: true,
            platformRole: true,
          },
        });

    if (existingUser?.platformRole === 'SUPERADMIN') {
      throw app.httpErrors.forbidden('Los roles de plataforma sólo pueden ser gestionados por Superadmin.');
    }

    const currentUser = existingUser ?? await db.usuario.create({
      data: {
        nombre: input.nombre,
        apellido: input.apellido,
        email: normalizedEmail,
        passwordHash: await bcrypt.hash(randomUUID(), 10),
        platformRole: 'USER',
      },
      select: {
        id: true,
        email: true,
        nombre: true,
        platformRole: true,
      },
    });

    const existingMembership = await db.usuarioBarberia.findUnique({
      where: {
        usuarioId_barberiaId: {
          usuarioId: currentUser.id,
          barberiaId: input.barberiaId,
        },
      },
      select: {
        id: true,
        rol: true,
        activo: true,
      },
    });

    if (existingMembership && existingMembership.rol !== 'BARBERO') {
      throw app.httpErrors.conflict('El usuario ya pertenece a la barbería activa con otro rol. Corrígelo desde Usuarios.');
    }

    if (!existingMembership) {
      await db.usuarioBarberia.create({
        data: {
          usuarioId: currentUser.id,
          barberiaId: input.barberiaId,
          rol: 'BARBERO',
          activo: true,
        },
      });
    } else if (!existingMembership.activo) {
      await db.usuarioBarberia.update({
        where: { id: existingMembership.id },
        data: { activo: true },
      });
    }

    return currentUser;
  }

  function requireConcreteSucursal(reply: any, sucursalId: string | null) {
    if (sucursalId) {
      return sucursalId;
    }

    reply.badRequest('Debes seleccionar una sucursal concreta para gestionar barberos.');
    return null;
  }

  app.get('/barberos', { preHandler: barberLookupAccess }, async (request) => {
    const [barberos, activeServices] = await Promise.all([
      prisma.barbero.findMany({
        where: {
          barberiaId: request.tenant!.barberiaId,
          ...(request.tenant!.sucursalId ? { sucursalId: request.tenant!.sucursalId } : {}),
          activo: true,
          id: request.tenant!.role === 'BARBERO' ? request.tenant!.barberoId ?? '__missing_barbero__' : undefined,
        },
        orderBy: [{ nombre: 'asc' }, { apellido: 'asc' }],
        include: {
          professionalServices: {
            select: { serviceId: true },
          },
          publicAvailability: {
            select: {
              dayOfWeek: true,
              startTime: true,
              endTime: true,
            },
            orderBy: [{ dayOfWeek: 'asc' }, { startTime: 'asc' }],
          },
          sucursal: {
            select: {
              publicOpeningHours: true,
            },
          },
        },
      }),
      prisma.servicio.findMany({
        where: {
          barberiaId: request.tenant!.barberiaId,
          activo: true,
        },
        select: { id: true },
      }),
    ]);

    const activeServiceIds = activeServices.map((service) => service.id);

    return barberos.map(({ professionalServices, publicAvailability, sucursal, ...barbero }) => ({
      ...barbero,
      serviceIds: resolveProfessionalServiceIds(
        professionalServices.map((assignment) => assignment.serviceId),
        activeServiceIds,
      ),
      availability: publicAvailability.length > 0
        ? publicAvailability
        : parsePublicOpeningHours(sucursal.publicOpeningHours) ?? Object.entries(DEFAULT_PUBLIC_BOOKING_AVAILABILITY).flatMap(([dayOfWeek, ranges]) =>
            ranges.map((range) => ({
              dayOfWeek: Number(dayOfWeek),
              startTime: range.start,
              endTime: range.end,
            }))),
    }));
  });

  app.post('/barberos', { preHandler: barberAccess }, async (request, reply) => {
    const input = barberoSchema.parse(request.body);
    const account = await resolveTenantAccount(request);
    const activeSucursalId = requireConcreteSucursal(reply, request.tenant!.sucursalId);

    if (!activeSucursalId) {
      return;
    }

    if (account?.plan) {
      const count = await prisma.barbero.count({
        where: account.id ? { cuentaId: account.id, activo: true } : { barberiaId: request.tenant!.barberiaId, activo: true },
      });

      const limit = await resolveAccountPlanLimit(account.plan as AccountPlan, 'barbers', account.id);
      if (limit !== null && count >= limit) {
        return reply.forbidden('Tu plan actual alcanzó el límite de barberos habilitados.');
      }
    }

    const normalizedEmail = input.email?.trim().toLowerCase() || null;

    if (input.createUserAccess && !normalizedEmail) {
      return reply.code(422).send({
        error: 'REQUEST_ERROR',
        message: 'Debes indicar un email para crear acceso al barbero.',
      });
    }

    const result = await prisma.$transaction(async (tx) => {
      let linkedUserId = await findBarberoUserIdByEmail(tx, {
        barberiaId: request.tenant!.barberiaId,
        email: normalizedEmail,
      });

      let accessUser: { id: string; email: string; nombre: string } | null = null;

      if (input.createUserAccess && normalizedEmail) {
        const currentUser = await ensureBarberoAccessUser(tx, {
          barberiaId: request.tenant!.barberiaId,
          email: normalizedEmail,
          nombre: input.nombre,
          apellido: input.apellido,
        });

        linkedUserId = currentUser.id;
        accessUser = currentUser;
      }

      const barbero = await tx.barbero.create({
        data: {
          usuarioId: linkedUserId,
          cuentaId: account?.id ?? null,
          barberiaId: request.tenant!.barberiaId,
          sucursalId: activeSucursalId,
          nombre: input.nombre,
          apellido: input.apellido,
          telefono: input.telefono,
          email: normalizedEmail,
          fotoUrl: input.fotoUrl || null,
          fotoMimeType: input.fotoMimeType || null,
          fotoUpdatedAt: input.fotoUrl ? new Date() : null,
          colorCalendario: input.colorCalendario,
          porcentajeComision: input.porcentajeComision,
          publicRole: input.publicRole || null,
          bioShort: input.bioShort || null,
          observaciones: input.observaciones || null,
        },
      });

      return {
        barbero,
        accessUser,
      };
    });

    if (input.createUserAccess && input.sendActivationEmail && result.accessUser) {
      await issueUserAccessSetupEmail({
        userId: result.accessUser.id,
        email: result.accessUser.email,
        nombre: result.accessUser.nombre,
        reason: 'activation',
      });
    }

    return reply.code(201).send({
      ...result.barbero,
      accessCreated: Boolean(result.accessUser),
      activationEmailSent: Boolean(input.createUserAccess && input.sendActivationEmail && result.accessUser),
    });
  });

  app.post('/barberos/:id/access', { preHandler: barberAccess }, async (request, reply) => {
    const params = request.params as { id: string };
    const input = createBarberoAccessSchema.parse(request.body);
    const activeSucursalId = requireConcreteSucursal(reply, request.tenant!.sucursalId);

    if (!activeSucursalId) {
      return;
    }

    const barbero = await prisma.barbero.findFirst({
      where: {
        id: params.id,
        barberiaId: request.tenant!.barberiaId,
        sucursalId: activeSucursalId,
        activo: true,
      },
      select: {
        id: true,
        usuarioId: true,
        nombre: true,
        apellido: true,
        email: true,
      },
    });

    if (!barbero) {
      return reply.notFound('Barbero no encontrado');
    }

    if (!barbero.email?.trim()) {
      return reply.code(422).send({
        error: 'REQUEST_ERROR',
        message: 'Debes indicar un email para crear acceso al barbero.',
      });
    }

    const result = await prisma.$transaction(async (tx) => {
      const accessUser = await ensureBarberoAccessUser(tx, {
        barberiaId: request.tenant!.barberiaId,
        email: barbero.email!,
        nombre: barbero.nombre,
        apellido: barbero.apellido,
        currentUserId: barbero.usuarioId,
      });

      if (barbero.usuarioId !== accessUser.id) {
        await tx.barbero.update({
          where: { id: barbero.id },
          data: { usuarioId: accessUser.id },
        });
      }

      return {
        accessUser,
        accessCreated: barbero.usuarioId !== accessUser.id,
      };
    });

    if (input.sendActivationEmail) {
      await issueUserAccessSetupEmail({
        userId: result.accessUser.id,
        email: result.accessUser.email,
        nombre: result.accessUser.nombre,
        reason: 'activation',
      });
    }

    return {
      ok: true,
      userId: result.accessUser.id,
      accessCreated: result.accessCreated,
      activationEmailSent: input.sendActivationEmail,
    };
  });

  app.get('/barberos/:id', { preHandler: barberLookupAccess }, async (request, reply) => {
    const params = request.params as { id: string };
    const barbero = await prisma.barbero.findFirst({
      where: {
        id: params.id,
        barberiaId: request.tenant!.barberiaId,
        ...(request.tenant!.sucursalId ? { sucursalId: request.tenant!.sucursalId } : {}),
        ...(request.tenant!.role === 'BARBERO' ? { id: request.tenant!.barberoId ?? '__missing_barbero__' } : {}),
      },
      include: { turnos: true, ventas: true },
    });
    if (!barbero) return reply.notFound('Barbero no encontrado');
    return barbero;
  });

  app.put('/barberos/:id', { preHandler: barberAccess }, async (request, reply) => {
    const params = request.params as { id: string };
    const input = barberoSchema.parse(request.body);
    const activeSucursalId = requireConcreteSucursal(reply, request.tenant!.sucursalId);

    if (!activeSucursalId) {
      return;
    }
    const existing = await prisma.barbero.findFirst({
      where: { id: params.id, barberiaId: request.tenant!.barberiaId, sucursalId: activeSucursalId },
      select: { id: true, usuarioId: true },
    });

    if (!existing) {
      return reply.notFound('Barbero no encontrado');
    }

    const linkedUserId = existing.usuarioId ?? await findBarberoUserIdByEmail(prisma, {
      barberiaId: request.tenant!.barberiaId,
      email: input.email || null,
    });

    await prisma.barbero.update({
      where: { id: existing.id },
      data: {
        usuarioId: linkedUserId,
        nombre: input.nombre,
        apellido: input.apellido,
        telefono: input.telefono,
        email: input.email || null,
        colorCalendario: input.colorCalendario,
        porcentajeComision: input.porcentajeComision,
        publicRole: input.publicRole || null,
        bioShort: input.bioShort || null,
        observaciones: input.observaciones || null,
      },
    });

    return { ok: true };
  });

  app.post('/barberos/:id/foto', { preHandler: barberAccess }, async (request, reply) => {
    const params = request.params as { id: string };
    const activeSucursalId = requireConcreteSucursal(reply, request.tenant!.sucursalId);

    if (!activeSucursalId) {
      return;
    }
    const barbero = await prisma.barbero.findFirst({
      where: { id: params.id, barberiaId: request.tenant!.barberiaId, sucursalId: activeSucursalId, activo: true },
    });

    if (!barbero) {
      return reply.notFound('Barbero no encontrado');
    }

    const file = await request.file();
    if (!file) {
      return reply.badRequest('Debes enviar una imagen');
    }

    if (!allowedImageTypes.has(file.mimetype)) {
      return reply.badRequest('Formato de imagen no soportado');
    }

    const extension = getImageExtension(file.mimetype);
    if (!extension) {
      return reply.badRequest('Formato de imagen no soportado');
    }

    const buffer = await file.toBuffer();
    const fileName = `${params.id}-${Date.now()}-${randomUUID()}.${extension}`;
    const absolutePath = path.join(barberUploadsRoot, fileName);
    const uploadPath = publicUploadPath('barberos', fileName);

    await writeFile(absolutePath, buffer);
    await removeUpload(barbero.fotoUrl);

    const updated = await prisma.barbero.update({
      where: { id: barbero.id },
      data: {
        fotoUrl: uploadPath,
        fotoMimeType: file.mimetype,
        fotoUpdatedAt: new Date(),
      },
    });

    return reply.code(201).send(updated);
  });

  app.delete('/barberos/:id/foto', { preHandler: barberAccess }, async (request, reply) => {
    const params = request.params as { id: string };
    const activeSucursalId = requireConcreteSucursal(reply, request.tenant!.sucursalId);

    if (!activeSucursalId) {
      return;
    }
    const barbero = await prisma.barbero.findFirst({
      where: { id: params.id, barberiaId: request.tenant!.barberiaId, sucursalId: activeSucursalId },
    });

    if (!barbero) {
      return reply.notFound('Barbero no encontrado');
    }

    await removeUpload(barbero.fotoUrl);

    const updated = await prisma.barbero.update({
      where: { id: barbero.id },
      data: {
        fotoUrl: null,
        fotoMimeType: null,
        fotoUpdatedAt: new Date(),
      },
    });

    return updated;
  });

  app.delete('/barberos/:id', { preHandler: barberAccess }, async (request, reply) => {
    const params = request.params as { id: string };
    const activeSucursalId = requireConcreteSucursal(reply, request.tenant!.sucursalId);

    if (!activeSucursalId) {
      return;
    }
    const existing = await prisma.barbero.findFirst({
      where: { id: params.id, barberiaId: request.tenant!.barberiaId, sucursalId: activeSucursalId },
      select: { fotoUrl: true },
    });
    const result = await prisma.barbero.updateMany({
      where: { id: params.id, barberiaId: request.tenant!.barberiaId, sucursalId: activeSucursalId },
      data: { activo: false },
    });
    if (!result.count) return reply.notFound('Barbero no encontrado');
    await removeUpload(existing?.fotoUrl);
    return { ok: true };
  });
}
