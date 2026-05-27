"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.defaultNotificationPreferences = exports.notificationPreferencesSchema = exports.notificationPreferenceAreaKeys = exports.notificationMarkEntityReadSchema = exports.notificationListQuerySchema = exports.notificationUnreadCountSchema = exports.appNotificationSchema = exports.defaultNotificationToastDurationsMs = exports.notificationAreaLabels = exports.notificationSeverityToneMap = exports.notificationSeverityTones = exports.notificationSeverityLabels = exports.notificationTypeAreaMap = exports.notificationAreas = exports.notificationChannels = exports.notificationStatuses = exports.notificationSeverities = exports.notificationTypes = void 0;
exports.getNotificationSeverityLabel = getNotificationSeverityLabel;
exports.getNotificationSeverityTone = getNotificationSeverityTone;
exports.isNotificationPersistentByDefault = isNotificationPersistentByDefault;
exports.getNotificationAreaLabel = getNotificationAreaLabel;
exports.getDefaultToastDurationMs = getDefaultToastDurationMs;
exports.getNotificationPreferenceAreaKey = getNotificationPreferenceAreaKey;
const zod_1 = require("zod");
exports.notificationTypes = [
    'APPOINTMENT_REQUEST_CREATED',
    'APPOINTMENT_REQUEST_UPDATED',
    'PAYMENT_APPROVED',
    'PAYMENT_PENDING',
    'PAYMENT_FAILED',
    'SUBSCRIPTION_PAST_DUE',
    'PUBLIC_CONTACT_RECEIVED',
    'SYSTEM_ALERT_CREATED',
];
exports.notificationSeverities = [
    'success',
    'info',
    'warning',
    'error',
    'critical',
    'action_required',
];
exports.notificationStatuses = [
    'unread',
    'read',
    'archived',
    'resolved',
];
exports.notificationChannels = [
    'in_app',
    'email',
    'sms',
    'whatsapp',
    'web_push',
];
exports.notificationAreas = [
    'appointmentRequests',
    'payments',
    'subscriptions',
    'security',
    'inventory',
    'sales',
    'system',
    'general',
];
exports.notificationTypeAreaMap = {
    APPOINTMENT_REQUEST_CREATED: 'appointmentRequests',
    APPOINTMENT_REQUEST_UPDATED: 'appointmentRequests',
    PAYMENT_APPROVED: 'payments',
    PAYMENT_PENDING: 'payments',
    PAYMENT_FAILED: 'payments',
    SUBSCRIPTION_PAST_DUE: 'subscriptions',
    PUBLIC_CONTACT_RECEIVED: 'general',
    SYSTEM_ALERT_CREATED: 'system',
};
exports.notificationSeverityLabels = {
    success: 'Success',
    info: 'Information',
    warning: 'Warning',
    error: 'Error',
    critical: 'Critical',
    action_required: 'Action Required',
};
exports.notificationSeverityTones = [
    'success',
    'info',
    'warning',
    'danger',
    'critical',
    'accent',
];
exports.notificationSeverityToneMap = {
    success: 'success',
    info: 'info',
    warning: 'warning',
    error: 'danger',
    critical: 'critical',
    action_required: 'accent',
};
exports.notificationAreaLabels = {
    appointmentRequests: 'Solicitudes de turno',
    payments: 'Pagos',
    subscriptions: 'Suscripciones',
    security: 'Seguridad',
    inventory: 'Inventario',
    sales: 'Ventas',
    system: 'Sistema',
    general: 'General',
};
exports.defaultNotificationToastDurationsMs = {
    success: 5000,
    info: 6000,
    warning: 9000,
    error: 12000,
    critical: null,
    action_required: 12000,
};
function getNotificationSeverityLabel(severity) {
    return exports.notificationSeverityLabels[severity];
}
function getNotificationSeverityTone(severity) {
    return exports.notificationSeverityToneMap[severity];
}
function isNotificationPersistentByDefault(severity) {
    return exports.defaultNotificationToastDurationsMs[severity] == null;
}
function getNotificationAreaLabel(area) {
    return exports.notificationAreaLabels[area];
}
exports.appNotificationSchema = zod_1.z.object({
    id: zod_1.z.string().cuid(),
    barberiaId: zod_1.z.string().cuid().nullable().optional(),
    cuentaId: zod_1.z.string().cuid().nullable().optional(),
    userId: zod_1.z.string().cuid().nullable().optional(),
    type: zod_1.z.enum(exports.notificationTypes),
    severity: zod_1.z.enum(exports.notificationSeverities),
    area: zod_1.z.enum(exports.notificationAreas),
    title: zod_1.z.string().min(1),
    message: zod_1.z.string().min(1),
    status: zod_1.z.enum(exports.notificationStatuses),
    targetUrl: zod_1.z.string().min(1).nullable().optional(),
    entityType: zod_1.z.string().min(1).nullable().optional(),
    entityId: zod_1.z.string().min(1).nullable().optional(),
    createdAt: zod_1.z.string().datetime(),
    readAt: zod_1.z.string().datetime().nullable().optional(),
});
exports.notificationUnreadCountSchema = zod_1.z.object({
    total: zod_1.z.number().int().nonnegative(),
    byArea: zod_1.z.object({
        appointmentRequests: zod_1.z.number().int().nonnegative(),
        payments: zod_1.z.number().int().nonnegative(),
        subscriptions: zod_1.z.number().int().nonnegative(),
        security: zod_1.z.number().int().nonnegative(),
        inventory: zod_1.z.number().int().nonnegative(),
        sales: zod_1.z.number().int().nonnegative(),
        system: zod_1.z.number().int().nonnegative(),
        general: zod_1.z.number().int().nonnegative(),
    }),
});
exports.notificationListQuerySchema = zod_1.z.object({
    limit: zod_1.z.coerce.number().int().min(1).max(50).optional().default(12),
    status: zod_1.z.enum(exports.notificationStatuses).optional(),
});
exports.notificationMarkEntityReadSchema = zod_1.z.object({
    entityType: zod_1.z.string().trim().min(1).max(80),
    entityId: zod_1.z.string().trim().min(1).max(80),
});
exports.notificationPreferenceAreaKeys = [
    'appointments',
    'payments',
    'subscriptions',
    'system',
    'security',
    'inventory',
    'sales',
    'general',
];
exports.notificationPreferencesSchema = zod_1.z.object({
    soundEnabled: zod_1.z.boolean().default(true),
    autoDismissEnabled: zod_1.z.boolean().default(true),
    defaultToastDurationMs: zod_1.z.number().int().min(1000).max(60000).default(6000),
    keepCriticalUntilManualClose: zod_1.z.boolean().default(true),
    maxVisibleToasts: zod_1.z.number().int().min(1).max(10).default(3),
    severityDurationsMs: zod_1.z.object({
        success: zod_1.z.number().int().min(1000).max(60000).nullable().default(exports.defaultNotificationToastDurationsMs.success),
        info: zod_1.z.number().int().min(1000).max(60000).nullable().default(exports.defaultNotificationToastDurationsMs.info),
        warning: zod_1.z.number().int().min(1000).max(60000).nullable().default(exports.defaultNotificationToastDurationsMs.warning),
        error: zod_1.z.number().int().min(1000).max(60000).nullable().default(exports.defaultNotificationToastDurationsMs.error),
        critical: zod_1.z.number().int().min(1000).max(60000).nullable().default(exports.defaultNotificationToastDurationsMs.critical),
        action_required: zod_1.z.number().int().min(1000).max(60000).nullable().default(exports.defaultNotificationToastDurationsMs.action_required),
    }).default(exports.defaultNotificationToastDurationsMs),
    enabledAreas: zod_1.z.object({
        appointments: zod_1.z.boolean().default(true),
        payments: zod_1.z.boolean().default(true),
        subscriptions: zod_1.z.boolean().default(true),
        system: zod_1.z.boolean().default(true),
        security: zod_1.z.boolean().default(true),
        inventory: zod_1.z.boolean().default(true),
        sales: zod_1.z.boolean().default(true),
        general: zod_1.z.boolean().default(true),
    }).default({
        appointments: true,
        payments: true,
        subscriptions: true,
        system: true,
        security: true,
        inventory: true,
        sales: true,
        general: true,
    }),
});
exports.defaultNotificationPreferences = exports.notificationPreferencesSchema.parse({
    soundEnabled: true,
    autoDismissEnabled: true,
    defaultToastDurationMs: 6000,
    keepCriticalUntilManualClose: true,
    maxVisibleToasts: 3,
    severityDurationsMs: exports.defaultNotificationToastDurationsMs,
    enabledAreas: {
        appointments: true,
        payments: true,
        subscriptions: true,
        system: true,
        security: true,
        inventory: true,
        sales: true,
        general: true,
    },
});
function getDefaultToastDurationMs(severity, preferences = exports.defaultNotificationPreferences) {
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
function getNotificationPreferenceAreaKey(area) {
    switch (area) {
        case 'appointmentRequests':
            return 'appointments';
        case 'payments':
            return 'payments';
        case 'subscriptions':
            return 'subscriptions';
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
