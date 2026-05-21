import { randomUUID } from 'node:crypto';
import { writeFile } from 'node:fs/promises';
import path from 'node:path';
import { FastifyInstance } from 'fastify';
import { barberoSchema, getAccountPlanLimit, type AccountPlan } from '@barberia/shared';
import { prisma } from '../lib/prisma';
import { resolveTenantAccount } from '../lib/account';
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

export async function registerBarberoRoutes(app: FastifyInstance) {
  const barberAccess = [requireAuth, requireTenant, requirePermission('barbers')];
  const barberLookupAccess = [requireAuth, requireTenant, requireAnyPermission(['barbers', 'appointments', 'sales'])];

  app.get('/barberos', { preHandler: barberLookupAccess }, async (request) =>
    prisma.barbero.findMany({
      where: {
        barberiaId: request.tenant!.barberiaId,
        sucursalId: request.tenant!.sucursalId,
        activo: true,
        id: request.tenant!.role === 'BARBERO' ? request.tenant!.barberoId ?? '__missing_barbero__' : undefined,
      },
      orderBy: [{ nombre: 'asc' }, { apellido: 'asc' }],
    }),
  );

  app.post('/barberos', { preHandler: barberAccess }, async (request, reply) => {
    const input = barberoSchema.parse(request.body);
    const account = await resolveTenantAccount(request);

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
        sucursalId: request.tenant!.sucursalId,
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
        sucursalId: request.tenant!.sucursalId,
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
    const result = await prisma.barbero.updateMany({
      where: { id: params.id, barberiaId: request.tenant!.barberiaId, sucursalId: request.tenant!.sucursalId },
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
    const barbero = await prisma.barbero.findFirst({
      where: { id: params.id, barberiaId: request.tenant!.barberiaId, sucursalId: request.tenant!.sucursalId, activo: true },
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
    const barbero = await prisma.barbero.findFirst({
      where: { id: params.id, barberiaId: request.tenant!.barberiaId, sucursalId: request.tenant!.sucursalId },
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
    const existing = await prisma.barbero.findFirst({
      where: { id: params.id, barberiaId: request.tenant!.barberiaId, sucursalId: request.tenant!.sucursalId },
      select: { fotoUrl: true },
    });
    const result = await prisma.barbero.updateMany({
      where: { id: params.id, barberiaId: request.tenant!.barberiaId, sucursalId: request.tenant!.sucursalId },
      data: { activo: false },
    });
    if (!result.count) return reply.notFound('Barbero no encontrado');
    await removeUpload(existing?.fotoUrl);
    return { ok: true };
  });
}
