import { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { requireAuth } from '../middlewares/auth';
import { requireTenant } from '../middlewares/tenant';
import { getNotificationUnreadCount, listUserNotifications, markNotificationAsRead, markNotificationsByEntityAsRead } from '../services/notifications';

const notificationAccess = [requireAuth, requireTenant];
const notificationListQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(50).optional().default(12),
  status: z.enum(['unread', 'read', 'archived', 'resolved']).optional(),
});
const notificationMarkEntityReadSchema = z.object({
  entityType: z.string().trim().min(1).max(80),
  entityId: z.string().trim().min(1).max(80),
});

export async function registerNotificationRoutes(app: FastifyInstance) {
  app.get('/notifications/unread-count', { preHandler: notificationAccess }, async (request) => {
    return getNotificationUnreadCount({
      userId: request.authUser!.id,
      barberiaId: request.tenant!.barberiaId,
    });
  });

  app.get('/notifications', { preHandler: notificationAccess }, async (request) => {
    const query = notificationListQuerySchema.parse(request.query ?? {});

    return listUserNotifications({
      userId: request.authUser!.id,
      barberiaId: request.tenant!.barberiaId,
      limit: query.limit,
      status: query.status,
    });
  });

  app.post('/notifications/:id/read', { preHandler: notificationAccess }, async (request) => {
    const params = z.object({ id: z.string().cuid() }).parse(request.params ?? {});
    const updated = await markNotificationAsRead({
      userId: request.authUser!.id,
      barberiaId: request.tenant!.barberiaId,
      notificationId: params.id,
    });

    return { ok: true, updated };
  });

  app.post('/notifications/read-entity', { preHandler: notificationAccess }, async (request) => {
    const input = notificationMarkEntityReadSchema.parse(request.body ?? {});
    const updated = await markNotificationsByEntityAsRead({
      userId: request.authUser!.id,
      barberiaId: request.tenant!.barberiaId,
      entityType: input.entityType,
      entityId: input.entityId,
    });

    return { ok: true, updated };
  });
}