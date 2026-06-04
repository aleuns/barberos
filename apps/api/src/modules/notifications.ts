import { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { requireAuth } from '../middlewares/auth';
import { requireTenant } from '../middlewares/tenant';
import { getNotificationUnreadCount, listUserNotifications, markNotificationAsRead, markNotificationsByEntityAsRead } from '../services/notifications';

async function notificationAccess(request: FastifyRequest, reply: Parameters<typeof requireTenant>[1]) {
  const authResult = await requireAuth(request, reply);
  if (authResult) {
    return authResult;
  }

  if (request.authUser?.platformRole === 'SUPERADMIN' && !request.authUser.impersonation?.active) {
    return undefined;
  }

  return requireTenant(request, reply);
}

const notificationListQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(50).optional().default(12),
  status: z.enum(['unread', 'read', 'archived', 'resolved']).optional(),
});
const notificationMarkEntityReadSchema = z.object({
  entityType: z.string().trim().min(1).max(80),
  entityId: z.string().trim().min(1).max(80),
});

function resolveNotificationUserId(request: FastifyRequest) {
  const impersonation = request.authUser?.impersonation;
  const isSuperadminOwnerImpersonation = request.authUser?.platformRole === 'SUPERADMIN'
    && impersonation?.active
    && typeof impersonation.targetOwnerUserId === 'string'
    && impersonation.targetOwnerUserId.length > 0;

  return isSuperadminOwnerImpersonation
    ? impersonation.targetOwnerUserId
    : request.authUser!.id;
}

function isSuperadminOwnerImpersonation(request: FastifyRequest) {
  const impersonation = request.authUser?.impersonation;

  return request.authUser?.platformRole === 'SUPERADMIN'
    && impersonation?.active
    && typeof impersonation.targetOwnerUserId === 'string'
    && impersonation.targetOwnerUserId.length > 0;
}

function resolveNotificationBarberiaId(request: FastifyRequest) {
  if (request.authUser?.platformRole === 'SUPERADMIN' && !request.authUser.impersonation?.active) {
    return null;
  }

  return request.tenant!.barberiaId;
}

export async function registerNotificationRoutes(app: FastifyInstance) {
  app.get('/notifications/unread-count', { preHandler: [notificationAccess] }, async (request) => {
    const notificationUserId = resolveNotificationUserId(request);

    return getNotificationUnreadCount({
      userId: notificationUserId,
      barberiaId: resolveNotificationBarberiaId(request),
    });
  });

  app.get('/notifications', { preHandler: [notificationAccess] }, async (request) => {
    const query = notificationListQuerySchema.parse(request.query ?? {});
    const notificationUserId = resolveNotificationUserId(request);

    return listUserNotifications({
      userId: notificationUserId,
      barberiaId: resolveNotificationBarberiaId(request),
      limit: query.limit,
      status: query.status,
    });
  });

  app.post('/notifications/:id/read', { preHandler: [notificationAccess] }, async (request) => {
    if (isSuperadminOwnerImpersonation(request)) {
      return { ok: true, updated: 0, skippedImpersonation: true };
    }

    const params = z.object({ id: z.string().cuid() }).parse(request.params ?? {});
    const notificationUserId = resolveNotificationUserId(request);
    const updated = await markNotificationAsRead({
      userId: notificationUserId,
      barberiaId: resolveNotificationBarberiaId(request),
      notificationId: params.id,
    });

    return { ok: true, updated };
  });

  app.post('/notifications/read-entity', { preHandler: [notificationAccess] }, async (request) => {
    if (isSuperadminOwnerImpersonation(request)) {
      return { ok: true, updated: 0, skippedImpersonation: true };
    }

    const input = notificationMarkEntityReadSchema.parse(request.body ?? {});
    const notificationUserId = resolveNotificationUserId(request);
    const updated = await markNotificationsByEntityAsRead({
      userId: notificationUserId,
      barberiaId: resolveNotificationBarberiaId(request),
      entityType: input.entityType,
      entityId: input.entityId,
    });

    return { ok: true, updated };
  });
}