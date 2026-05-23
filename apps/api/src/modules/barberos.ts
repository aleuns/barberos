import { randomUUID } from 'node:crypto';
import { writeFile } from 'node:fs/promises';
import path from 'node:path';
import { FastifyInstance } from 'fastify';
import { barberoSchema, getAccountPlanLimit, type AccountPlan } from '@barberos/shared';
import { prisma } from '../lib/prisma';
import { resolveTenantAccount } from '../lib/account';
import { DEFAULT_PUBLIC_BOOKING_AVAILABILITY, resolveProfessionalServiceIds } from '../lib/public-booking';
import { requireAuth } from '../middlewares/auth';
import { requireAnyPermission, requirePermission } from '../middlewares/permissions';
import { requireTenant } from '../middlewares/tenant';
import { barberUploadsRoot, publicUploadPath, removeUpload } from '../lib/uploads';

const allowedImageTypes = new Set(['image/jpeg', 'image/png', 'image/webp']);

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

      const limit = getAccountPlanLimit(account.plan as AccountPlan, 'barbers');
      if (limit !== null && count >= limit) {
        return reply.forbidden('Tu plan actual alcanzó el límite de barberos habilitados.');
      }
    }

    const barbero = await prisma.barbero.create({
      data: {
        cuentaId: account?.id ?? null,
        barberiaId: request.tenant!.barberiaId,
        sucursalId: activeSucursalId,
        nombre: input.nombre,
        apellido: input.apellido,
        telefono: input.telefono,
        email: input.email || null,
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
    return reply.code(201).send(barbero);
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
    const result = await prisma.barbero.updateMany({
      where: { id: params.id, barberiaId: request.tenant!.barberiaId, sucursalId: activeSucursalId },
      data: {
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
    if (!result.count) return reply.notFound('Barbero no encontrado');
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
