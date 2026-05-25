import { z } from 'zod';

export const notificationTypes = [
  'APPOINTMENT_REQUEST_CREATED',
  'APPOINTMENT_REQUEST_UPDATED',
  'PAYMENT_PENDING',
  'PAYMENT_FAILED',
  'SUBSCRIPTION_PAST_DUE',
  'PUBLIC_CONTACT_RECEIVED',
  'SYSTEM_ALERT_CREATED',
] as const;

export type NotificationType = typeof notificationTypes[number];

export const notificationSeverities = [
  'info',
  'success',
  'warning',
  'critical',
] as const;

export type NotificationSeverity = typeof notificationSeverities[number];

export const notificationStatuses = [
  'unread',
  'read',
  'archived',
  'resolved',
] as const;

export type NotificationStatus = typeof notificationStatuses[number];

export const notificationChannels = [
  'in_app',
  'email',
  'sms',
  'whatsapp',
  'web_push',
] as const;

export type NotificationChannel = typeof notificationChannels[number];

export const notificationAreas = [
  'appointmentRequests',
  'payments',
  'system',
  'general',
] as const;

export type NotificationArea = typeof notificationAreas[number];

export const notificationTypeAreaMap: Record<NotificationType, NotificationArea> = {
  APPOINTMENT_REQUEST_CREATED: 'appointmentRequests',
  APPOINTMENT_REQUEST_UPDATED: 'appointmentRequests',
  PAYMENT_PENDING: 'payments',
  PAYMENT_FAILED: 'payments',
  SUBSCRIPTION_PAST_DUE: 'payments',
  PUBLIC_CONTACT_RECEIVED: 'general',
  SYSTEM_ALERT_CREATED: 'system',
};

export const appNotificationSchema = z.object({
  id: z.string().cuid(),
  barberiaId: z.string().cuid().nullable().optional(),
  cuentaId: z.string().cuid().nullable().optional(),
  userId: z.string().cuid().nullable().optional(),
  type: z.enum(notificationTypes),
  severity: z.enum(notificationSeverities),
  title: z.string().min(1),
  message: z.string().min(1),
  status: z.enum(notificationStatuses),
  targetUrl: z.string().min(1).nullable().optional(),
  entityType: z.string().min(1).nullable().optional(),
  entityId: z.string().min(1).nullable().optional(),
  createdAt: z.string().datetime(),
  readAt: z.string().datetime().nullable().optional(),
});

export type AppNotificationDto = z.infer<typeof appNotificationSchema>;

export const notificationUnreadCountSchema = z.object({
  total: z.number().int().nonnegative(),
  byArea: z.object({
    appointmentRequests: z.number().int().nonnegative(),
    payments: z.number().int().nonnegative(),
    system: z.number().int().nonnegative(),
    general: z.number().int().nonnegative(),
  }),
});

export type NotificationUnreadCountDto = z.infer<typeof notificationUnreadCountSchema>;

export const notificationListQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(50).optional().default(12),
  status: z.enum(notificationStatuses).optional(),
});

export const notificationMarkEntityReadSchema = z.object({
  entityType: z.string().trim().min(1).max(80),
  entityId: z.string().trim().min(1).max(80),
});

export type NotificationListQuery = z.infer<typeof notificationListQuerySchema>;
export type NotificationMarkEntityReadInput = z.infer<typeof notificationMarkEntityReadSchema>;