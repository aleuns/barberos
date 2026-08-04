import { z } from 'zod';

export const notificationTypes = [
  'APPOINTMENT_REQUEST_CREATED',
  'APPOINTMENT_REQUEST_UPDATED',
  'PAYMENT_APPROVED',
  'PAYMENT_PENDING',
  'PAYMENT_FAILED',
  'SUBSCRIPTION_PAST_DUE',
  'PUBLIC_CONTACT_RECEIVED',
  'SYSTEM_ALERT_CREATED',
  'REFERRAL_ACCOUNT_CONVERTED',
] as const;

export type NotificationType = typeof notificationTypes[number];

export const notificationSeverities = [
  'success',
  'info',
  'warning',
  'error',
  'critical',
  'action_required',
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
  'subscriptions',
  'referrals',
  'security',
  'inventory',
  'sales',
  'system',
  'general',
] as const;

export type NotificationArea = typeof notificationAreas[number];

export const notificationTypeAreaMap: Record<NotificationType, NotificationArea> = {
  APPOINTMENT_REQUEST_CREATED: 'appointmentRequests',
  APPOINTMENT_REQUEST_UPDATED: 'appointmentRequests',
  PAYMENT_APPROVED: 'payments',
  PAYMENT_PENDING: 'payments',
  PAYMENT_FAILED: 'payments',
  SUBSCRIPTION_PAST_DUE: 'subscriptions',
  PUBLIC_CONTACT_RECEIVED: 'general',
  SYSTEM_ALERT_CREATED: 'system',
  REFERRAL_ACCOUNT_CONVERTED: 'referrals',
};

export const notificationSeverityLabels: Record<NotificationSeverity, string> = {
  success: 'Success',
  info: 'Information',
  warning: 'Warning',
  error: 'Error',
  critical: 'Critical',
  action_required: 'Action Required',
};

export const notificationSeverityTones = [
  'success',
  'info',
  'warning',
  'danger',
  'critical',
  'accent',
] as const;

export type NotificationSeverityTone = typeof notificationSeverityTones[number];

export const notificationSeverityToneMap: Record<NotificationSeverity, NotificationSeverityTone> = {
  success: 'success',
  info: 'info',
  warning: 'warning',
  error: 'danger',
  critical: 'critical',
  action_required: 'accent',
};

export const notificationAreaLabels: Record<NotificationArea, string> = {
  appointmentRequests: 'Solicitudes de turno',
  payments: 'Pagos',
  subscriptions: 'Suscripciones',
  referrals: 'Referidos',
  security: 'Seguridad',
  inventory: 'Inventario',
  sales: 'Ventas',
  system: 'Sistema',
  general: 'General',
};

export const defaultNotificationToastDurationsMs: Record<NotificationSeverity, number | null> = {
  success: 5000,
  info: 6000,
  warning: 9000,
  error: 12000,
  critical: null,
  action_required: 12000,
};

export function getNotificationSeverityLabel(severity: NotificationSeverity) {
  return notificationSeverityLabels[severity];
}

export function getNotificationSeverityTone(severity: NotificationSeverity) {
  return notificationSeverityToneMap[severity];
}

export function isNotificationPersistentByDefault(severity: NotificationSeverity) {
  return defaultNotificationToastDurationsMs[severity] == null;
}

export function getNotificationAreaLabel(area: NotificationArea) {
  return notificationAreaLabels[area];
}

export const appNotificationSchema = z.object({
  id: z.string().cuid(),
  barberiaId: z.string().cuid().nullable().optional(),
  cuentaId: z.string().cuid().nullable().optional(),
  userId: z.string().cuid().nullable().optional(),
  type: z.enum(notificationTypes),
  severity: z.enum(notificationSeverities),
  area: z.enum(notificationAreas),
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
  appointmentTurnos: z.object({
    pending: z.number().int().nonnegative(),
    confirmed: z.number().int().nonnegative(),
  }),
  byArea: z.object({
    appointmentRequests: z.number().int().nonnegative(),
    payments: z.number().int().nonnegative(),
    subscriptions: z.number().int().nonnegative(),
    referrals: z.number().int().nonnegative(),
    security: z.number().int().nonnegative(),
    inventory: z.number().int().nonnegative(),
    sales: z.number().int().nonnegative(),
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

export const notificationPreferenceAreaKeys = [
  'appointments',
  'payments',
  'subscriptions',
  'referrals',
  'system',
  'security',
  'inventory',
  'sales',
  'general',
] as const;

export type NotificationPreferenceAreaKey = typeof notificationPreferenceAreaKeys[number];

export const notificationPreferencesSchema = z.object({
  soundEnabled: z.boolean().default(true),
  autoDismissEnabled: z.boolean().default(true),
  defaultToastDurationMs: z.number().int().min(1000).max(60000).default(6000),
  keepCriticalUntilManualClose: z.boolean().default(true),
  maxVisibleToasts: z.number().int().min(1).max(10).default(3),
  severityDurationsMs: z.object({
    success: z.number().int().min(1000).max(60000).nullable().default(defaultNotificationToastDurationsMs.success),
    info: z.number().int().min(1000).max(60000).nullable().default(defaultNotificationToastDurationsMs.info),
    warning: z.number().int().min(1000).max(60000).nullable().default(defaultNotificationToastDurationsMs.warning),
    error: z.number().int().min(1000).max(60000).nullable().default(defaultNotificationToastDurationsMs.error),
    critical: z.number().int().min(1000).max(60000).nullable().default(defaultNotificationToastDurationsMs.critical),
    action_required: z.number().int().min(1000).max(60000).nullable().default(defaultNotificationToastDurationsMs.action_required),
  }).default(defaultNotificationToastDurationsMs),
  enabledAreas: z.object({
    appointments: z.boolean().default(true),
    payments: z.boolean().default(true),
    subscriptions: z.boolean().default(true),
    referrals: z.boolean().default(true),
    system: z.boolean().default(true),
    security: z.boolean().default(true),
    inventory: z.boolean().default(true),
    sales: z.boolean().default(true),
    general: z.boolean().default(true),
  }).default({
    appointments: true,
    payments: true,
    subscriptions: true,
    referrals: true,
    system: true,
    security: true,
    inventory: true,
    sales: true,
    general: true,
  }),
});

export type NotificationPreferences = z.infer<typeof notificationPreferencesSchema>;

export const defaultNotificationPreferences: NotificationPreferences = notificationPreferencesSchema.parse({
  soundEnabled: true,
  autoDismissEnabled: true,
  defaultToastDurationMs: 6000,
  keepCriticalUntilManualClose: true,
  maxVisibleToasts: 3,
  severityDurationsMs: defaultNotificationToastDurationsMs,
  enabledAreas: {
    appointments: true,
    payments: true,
    subscriptions: true,
    referrals: true,
    system: true,
    security: true,
    inventory: true,
    sales: true,
    general: true,
  },
});

export function getDefaultToastDurationMs(
  severity: NotificationSeverity,
  preferences: Pick<NotificationPreferences, 'autoDismissEnabled' | 'defaultToastDurationMs' | 'keepCriticalUntilManualClose' | 'severityDurationsMs'> = defaultNotificationPreferences,
) {
  if (!preferences.autoDismissEnabled) {
    return null;
  }

  if (severity === 'critical' && preferences.keepCriticalUntilManualClose) {
    return null;
  }

  const configured = preferences.severityDurationsMs[severity];
  if (configured != null) {
    return configured;
  }

  if (severity === 'critical') {
    return 20000;
  }

  if (severity === 'action_required') {
    return null;
  }

  return preferences.defaultToastDurationMs;
}

export function getNotificationPreferenceAreaKey(area: NotificationArea): NotificationPreferenceAreaKey {
  switch (area) {
    case 'appointmentRequests':
      return 'appointments';
    case 'payments':
      return 'payments';
    case 'subscriptions':
      return 'subscriptions';
    case 'referrals':
      return 'referrals';
    case 'system':
      return 'system';
    case 'security':
      return 'security';
    case 'inventory':
      return 'inventory';
    case 'sales':
      return 'sales';
    case 'general':
    default:
      return 'general';
  }
}

export type NotificationListQuery = z.infer<typeof notificationListQuerySchema>;
export type NotificationMarkEntityReadInput = z.infer<typeof notificationMarkEntityReadSchema>;