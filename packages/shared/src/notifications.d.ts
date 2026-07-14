import { z } from 'zod';
export declare const notificationTypes: readonly ["APPOINTMENT_REQUEST_CREATED", "APPOINTMENT_REQUEST_UPDATED", "PAYMENT_APPROVED", "PAYMENT_PENDING", "PAYMENT_FAILED", "SUBSCRIPTION_PAST_DUE", "PUBLIC_CONTACT_RECEIVED", "SYSTEM_ALERT_CREATED", "REFERRAL_ACCOUNT_CONVERTED"];
export type NotificationType = typeof notificationTypes[number];
export declare const notificationSeverities: readonly ["success", "info", "warning", "error", "critical", "action_required"];
export type NotificationSeverity = typeof notificationSeverities[number];
export declare const notificationStatuses: readonly ["unread", "read", "archived", "resolved"];
export type NotificationStatus = typeof notificationStatuses[number];
export declare const notificationChannels: readonly ["in_app", "email", "sms", "whatsapp", "web_push"];
export type NotificationChannel = typeof notificationChannels[number];
export declare const notificationAreas: readonly ["appointmentRequests", "payments", "subscriptions", "referrals", "security", "inventory", "sales", "system", "general"];
export type NotificationArea = typeof notificationAreas[number];
export declare const notificationTypeAreaMap: Record<NotificationType, NotificationArea>;
export declare const notificationSeverityLabels: Record<NotificationSeverity, string>;
export declare const notificationSeverityTones: readonly ["success", "info", "warning", "danger", "critical", "accent"];
export type NotificationSeverityTone = typeof notificationSeverityTones[number];
export declare const notificationSeverityToneMap: Record<NotificationSeverity, NotificationSeverityTone>;
export declare const notificationAreaLabels: Record<NotificationArea, string>;
export declare const defaultNotificationToastDurationsMs: Record<NotificationSeverity, number | null>;
export declare function getNotificationSeverityLabel(severity: NotificationSeverity): string;
export declare function getNotificationSeverityTone(severity: NotificationSeverity): "success" | "info" | "warning" | "critical" | "danger" | "accent";
export declare function isNotificationPersistentByDefault(severity: NotificationSeverity): boolean;
export declare function getNotificationAreaLabel(area: NotificationArea): string;
export declare const appNotificationSchema: z.ZodObject<{
    id: z.ZodString;
    barberiaId: z.ZodOptional<z.ZodNullable<z.ZodString>>;
    cuentaId: z.ZodOptional<z.ZodNullable<z.ZodString>>;
    userId: z.ZodOptional<z.ZodNullable<z.ZodString>>;
    type: z.ZodEnum<["APPOINTMENT_REQUEST_CREATED", "APPOINTMENT_REQUEST_UPDATED", "PAYMENT_APPROVED", "PAYMENT_PENDING", "PAYMENT_FAILED", "SUBSCRIPTION_PAST_DUE", "PUBLIC_CONTACT_RECEIVED", "SYSTEM_ALERT_CREATED", "REFERRAL_ACCOUNT_CONVERTED"]>;
    severity: z.ZodEnum<["success", "info", "warning", "error", "critical", "action_required"]>;
    area: z.ZodEnum<["appointmentRequests", "payments", "subscriptions", "referrals", "security", "inventory", "sales", "system", "general"]>;
    title: z.ZodString;
    message: z.ZodString;
    status: z.ZodEnum<["unread", "read", "archived", "resolved"]>;
    targetUrl: z.ZodOptional<z.ZodNullable<z.ZodString>>;
    entityType: z.ZodOptional<z.ZodNullable<z.ZodString>>;
    entityId: z.ZodOptional<z.ZodNullable<z.ZodString>>;
    createdAt: z.ZodString;
    readAt: z.ZodOptional<z.ZodNullable<z.ZodString>>;
}, "strip", z.ZodTypeAny, {
    id: string;
    type: "APPOINTMENT_REQUEST_CREATED" | "APPOINTMENT_REQUEST_UPDATED" | "PAYMENT_APPROVED" | "PAYMENT_PENDING" | "PAYMENT_FAILED" | "SUBSCRIPTION_PAST_DUE" | "PUBLIC_CONTACT_RECEIVED" | "SYSTEM_ALERT_CREATED" | "REFERRAL_ACCOUNT_CONVERTED";
    status: "unread" | "read" | "archived" | "resolved";
    message: string;
    severity: "success" | "info" | "warning" | "error" | "critical" | "action_required";
    area: "appointmentRequests" | "payments" | "subscriptions" | "referrals" | "security" | "inventory" | "sales" | "system" | "general";
    title: string;
    createdAt: string;
    barberiaId?: string | null | undefined;
    cuentaId?: string | null | undefined;
    userId?: string | null | undefined;
    targetUrl?: string | null | undefined;
    entityType?: string | null | undefined;
    entityId?: string | null | undefined;
    readAt?: string | null | undefined;
}, {
    id: string;
    type: "APPOINTMENT_REQUEST_CREATED" | "APPOINTMENT_REQUEST_UPDATED" | "PAYMENT_APPROVED" | "PAYMENT_PENDING" | "PAYMENT_FAILED" | "SUBSCRIPTION_PAST_DUE" | "PUBLIC_CONTACT_RECEIVED" | "SYSTEM_ALERT_CREATED" | "REFERRAL_ACCOUNT_CONVERTED";
    status: "unread" | "read" | "archived" | "resolved";
    message: string;
    severity: "success" | "info" | "warning" | "error" | "critical" | "action_required";
    area: "appointmentRequests" | "payments" | "subscriptions" | "referrals" | "security" | "inventory" | "sales" | "system" | "general";
    title: string;
    createdAt: string;
    barberiaId?: string | null | undefined;
    cuentaId?: string | null | undefined;
    userId?: string | null | undefined;
    targetUrl?: string | null | undefined;
    entityType?: string | null | undefined;
    entityId?: string | null | undefined;
    readAt?: string | null | undefined;
}>;
export type AppNotificationDto = z.infer<typeof appNotificationSchema>;
export declare const notificationUnreadCountSchema: z.ZodObject<{
    total: z.ZodNumber;
    byArea: z.ZodObject<{
        appointmentRequests: z.ZodNumber;
        payments: z.ZodNumber;
        subscriptions: z.ZodNumber;
        referrals: z.ZodNumber;
        security: z.ZodNumber;
        inventory: z.ZodNumber;
        sales: z.ZodNumber;
        system: z.ZodNumber;
        general: z.ZodNumber;
    }, "strip", z.ZodTypeAny, {
        appointmentRequests: number;
        payments: number;
        subscriptions: number;
        referrals: number;
        security: number;
        inventory: number;
        sales: number;
        system: number;
        general: number;
    }, {
        appointmentRequests: number;
        payments: number;
        subscriptions: number;
        referrals: number;
        security: number;
        inventory: number;
        sales: number;
        system: number;
        general: number;
    }>;
}, "strip", z.ZodTypeAny, {
    total: number;
    byArea: {
        appointmentRequests: number;
        payments: number;
        subscriptions: number;
        referrals: number;
        security: number;
        inventory: number;
        sales: number;
        system: number;
        general: number;
    };
}, {
    total: number;
    byArea: {
        appointmentRequests: number;
        payments: number;
        subscriptions: number;
        referrals: number;
        security: number;
        inventory: number;
        sales: number;
        system: number;
        general: number;
    };
}>;
export type NotificationUnreadCountDto = z.infer<typeof notificationUnreadCountSchema>;
export declare const notificationListQuerySchema: z.ZodObject<{
    limit: z.ZodDefault<z.ZodOptional<z.ZodNumber>>;
    status: z.ZodOptional<z.ZodEnum<["unread", "read", "archived", "resolved"]>>;
}, "strip", z.ZodTypeAny, {
    limit: number;
    status?: "unread" | "read" | "archived" | "resolved" | undefined;
}, {
    status?: "unread" | "read" | "archived" | "resolved" | undefined;
    limit?: number | undefined;
}>;
export declare const notificationMarkEntityReadSchema: z.ZodObject<{
    entityType: z.ZodString;
    entityId: z.ZodString;
}, "strip", z.ZodTypeAny, {
    entityType: string;
    entityId: string;
}, {
    entityType: string;
    entityId: string;
}>;
export declare const notificationPreferenceAreaKeys: readonly ["appointments", "payments", "subscriptions", "referrals", "system", "security", "inventory", "sales", "general"];
export type NotificationPreferenceAreaKey = typeof notificationPreferenceAreaKeys[number];
export declare const notificationPreferencesSchema: z.ZodObject<{
    soundEnabled: z.ZodDefault<z.ZodBoolean>;
    autoDismissEnabled: z.ZodDefault<z.ZodBoolean>;
    defaultToastDurationMs: z.ZodDefault<z.ZodNumber>;
    keepCriticalUntilManualClose: z.ZodDefault<z.ZodBoolean>;
    maxVisibleToasts: z.ZodDefault<z.ZodNumber>;
    severityDurationsMs: z.ZodDefault<z.ZodObject<{
        success: z.ZodDefault<z.ZodNullable<z.ZodNumber>>;
        info: z.ZodDefault<z.ZodNullable<z.ZodNumber>>;
        warning: z.ZodDefault<z.ZodNullable<z.ZodNumber>>;
        error: z.ZodDefault<z.ZodNullable<z.ZodNumber>>;
        critical: z.ZodDefault<z.ZodNullable<z.ZodNumber>>;
        action_required: z.ZodDefault<z.ZodNullable<z.ZodNumber>>;
    }, "strip", z.ZodTypeAny, {
        success: number | null;
        info: number | null;
        warning: number | null;
        error: number | null;
        critical: number | null;
        action_required: number | null;
    }, {
        success?: number | null | undefined;
        info?: number | null | undefined;
        warning?: number | null | undefined;
        error?: number | null | undefined;
        critical?: number | null | undefined;
        action_required?: number | null | undefined;
    }>>;
    enabledAreas: z.ZodDefault<z.ZodObject<{
        appointments: z.ZodDefault<z.ZodBoolean>;
        payments: z.ZodDefault<z.ZodBoolean>;
        subscriptions: z.ZodDefault<z.ZodBoolean>;
        referrals: z.ZodDefault<z.ZodBoolean>;
        system: z.ZodDefault<z.ZodBoolean>;
        security: z.ZodDefault<z.ZodBoolean>;
        inventory: z.ZodDefault<z.ZodBoolean>;
        sales: z.ZodDefault<z.ZodBoolean>;
        general: z.ZodDefault<z.ZodBoolean>;
    }, "strip", z.ZodTypeAny, {
        payments: boolean;
        subscriptions: boolean;
        referrals: boolean;
        security: boolean;
        inventory: boolean;
        sales: boolean;
        system: boolean;
        general: boolean;
        appointments: boolean;
    }, {
        payments?: boolean | undefined;
        subscriptions?: boolean | undefined;
        referrals?: boolean | undefined;
        security?: boolean | undefined;
        inventory?: boolean | undefined;
        sales?: boolean | undefined;
        system?: boolean | undefined;
        general?: boolean | undefined;
        appointments?: boolean | undefined;
    }>>;
}, "strip", z.ZodTypeAny, {
    soundEnabled: boolean;
    autoDismissEnabled: boolean;
    defaultToastDurationMs: number;
    keepCriticalUntilManualClose: boolean;
    maxVisibleToasts: number;
    severityDurationsMs: {
        success: number | null;
        info: number | null;
        warning: number | null;
        error: number | null;
        critical: number | null;
        action_required: number | null;
    };
    enabledAreas: {
        payments: boolean;
        subscriptions: boolean;
        referrals: boolean;
        security: boolean;
        inventory: boolean;
        sales: boolean;
        system: boolean;
        general: boolean;
        appointments: boolean;
    };
}, {
    soundEnabled?: boolean | undefined;
    autoDismissEnabled?: boolean | undefined;
    defaultToastDurationMs?: number | undefined;
    keepCriticalUntilManualClose?: boolean | undefined;
    maxVisibleToasts?: number | undefined;
    severityDurationsMs?: {
        success?: number | null | undefined;
        info?: number | null | undefined;
        warning?: number | null | undefined;
        error?: number | null | undefined;
        critical?: number | null | undefined;
        action_required?: number | null | undefined;
    } | undefined;
    enabledAreas?: {
        payments?: boolean | undefined;
        subscriptions?: boolean | undefined;
        referrals?: boolean | undefined;
        security?: boolean | undefined;
        inventory?: boolean | undefined;
        sales?: boolean | undefined;
        system?: boolean | undefined;
        general?: boolean | undefined;
        appointments?: boolean | undefined;
    } | undefined;
}>;
export type NotificationPreferences = z.infer<typeof notificationPreferencesSchema>;
export declare const defaultNotificationPreferences: NotificationPreferences;
export declare function getDefaultToastDurationMs(severity: NotificationSeverity, preferences?: Pick<NotificationPreferences, 'autoDismissEnabled' | 'defaultToastDurationMs' | 'keepCriticalUntilManualClose' | 'severityDurationsMs'>): number | null;
export declare function getNotificationPreferenceAreaKey(area: NotificationArea): NotificationPreferenceAreaKey;
export type NotificationListQuery = z.infer<typeof notificationListQuerySchema>;
export type NotificationMarkEntityReadInput = z.infer<typeof notificationMarkEntityReadSchema>;
