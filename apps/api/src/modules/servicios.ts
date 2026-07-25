import { FastifyInstance } from 'fastify';
import { applyServicePresetInputSchema, servicioSchema } from '@barberos/shared';
import { prisma } from '../lib/prisma';
import { requireAuth } from '../middlewares/auth';
import { requireAnyPermission, requirePermission } from '../middlewares/permissions';
import { requireTenant } from '../middlewares/tenant';
import {
  applyServicePreset,
  ServicePresetApplicationError,
} from '../services/service-preset-application.service';

export async function registerServicioRoutes(app: FastifyInstance) {
  const serviceAccess = [requireAuth, requireTenant, requirePermission('services')];
  const serviceLookupAccess = [requireAuth, requireTenant, requireAnyPermission(['services', 'appointments', 'sales'])];

  app.get('/servicios', { preHandler: serviceLookupAccess }, async (request) =>
    prisma.servicio.findMany({
      where: { barberiaId: request.tenant!.barberiaId, activo: true },
      orderBy: [{ categoria: 'asc' }, { nombre: 'asc' }],
    }),
  );

  app.post('/servicios', { preHandler: serviceAccess }, async (request, reply) => {
    const input = servicioSchema.parse(request.body);
    const servicio = await prisma.servicio.create({
      data: {
        barberiaId: request.tenant!.barberiaId,
        nombre: input.nombre,
        categoria: input.categoria,
        duracionMinutos: input.duracionMinutos,
        precio: input.precio,
        descripcion: input.descripcion || null,
      },
    });
    return reply.code(201).send(servicio);
  });

  app.post('/servicios/presets/aplicar', { preHandler: serviceAccess }, async (request, reply) => {
    const input = applyServicePresetInputSchema.parse(request.body);

    try {
      const result = await applyServicePreset({
        barberiaId: request.tenant!.barberiaId,
        accountId: request.tenant!.accountId,
        confirmedByUserId: request.tenant!.userId,
        request: input,
      });
      return reply.code(201).send(result);
    } catch (error) {
      if (error instanceof ServicePresetApplicationError) {
        return reply.code(409).send({
          code: error.code,
          message: error.message,
        });
      }
      throw error;
    }
  });

  app.get('/servicios/:id', { preHandler: serviceLookupAccess }, async (request, reply) => {
    const params = request.params as { id: string };
    const servicio = await prisma.servicio.findFirst({
      where: { id: params.id, barberiaId: request.tenant!.barberiaId },
    });
    if (!servicio) return reply.notFound('Servicio no encontrado');
    return servicio;
  });

  app.put('/servicios/:id', { preHandler: serviceAccess }, async (request, reply) => {
    const params = request.params as { id: string };
    const input = servicioSchema.parse(request.body);
    const result = await prisma.servicio.updateMany({
      where: { id: params.id, barberiaId: request.tenant!.barberiaId },
      data: {
        nombre: input.nombre,
        categoria: input.categoria,
        duracionMinutos: input.duracionMinutos,
        precio: input.precio,
        descripcion: input.descripcion || null,
      },
    });
    if (!result.count) return reply.notFound('Servicio no encontrado');
    return { ok: true };
  });

  app.delete('/servicios/:id', { preHandler: serviceAccess }, async (request, reply) => {
    const params = request.params as { id: string };
    const result = await prisma.servicio.updateMany({
      where: { id: params.id, barberiaId: request.tenant!.barberiaId },
      data: { activo: false },
    });
    if (!result.count) return reply.notFound('Servicio no encontrado');
    return { ok: true };
  });
}
