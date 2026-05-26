import type { AppNotificationDto, NotificationSeverity } from '@barberos/shared';

export type NotificationToastItem = {
  id: string;
  kind: 'notification' | 'summary';
  severity: NotificationSeverity;
  title: string;
  message: string;
  createdAt: string;
  targetUrl?: string | null;
  notification?: AppNotificationDto;
  hiddenCount?: number;
};

const SUMMARY_TOAST_ID = '__notification_summary__';

const severityPriority: Record<NotificationSeverity, number> = {
  critical: 6,
  error: 5,
  action_required: 4,
  warning: 3,
  success: 2,
  info: 1,
};

function compareByPriority(left: { severity: NotificationSeverity; createdAt: string }, right: { severity: NotificationSeverity; createdAt: string }) {
  return severityPriority[right.severity] - severityPriority[left.severity]
    || Date.parse(right.createdAt) - Date.parse(left.createdAt);
}

function toNotificationToast(notification: AppNotificationDto): NotificationToastItem {
  return {
    id: notification.id,
    kind: 'notification',
    severity: notification.severity,
    title: notification.title,
    message: notification.message,
    createdAt: notification.createdAt,
    targetUrl: notification.targetUrl ?? null,
    notification,
  };
}

function resolveSummarySeverity(items: Array<{ severity: NotificationSeverity }>): NotificationSeverity {
  return [...items].sort((left, right) => severityPriority[right.severity] - severityPriority[left.severity])[0]?.severity ?? 'info';
}

function buildSummaryToast(hidden: NotificationToastItem[]): NotificationToastItem {
  const hiddenCount = hidden.length;
  const severity = resolveSummarySeverity(hidden);

  return {
    id: SUMMARY_TOAST_ID,
    kind: 'summary',
    severity,
    title: hiddenCount === 1 ? 'Hay otra notificación nueva' : 'Hay más notificaciones nuevas',
    message: hiddenCount === 1
      ? 'Tenés 1 notificación adicional sin mostrar en pantalla.'
      : `Tenés ${hiddenCount} notificaciones adicionales sin mostrar en pantalla.`,
    createdAt: new Date().toISOString(),
    hiddenCount,
  };
}

export function buildToastStack(
  current: NotificationToastItem[],
  incoming: AppNotificationDto[],
  maxVisibleToasts: number,
): NotificationToastItem[] {
  const safeLimit = Math.max(1, maxVisibleToasts);
  const currentNotifications = current.filter((item) => item.kind === 'notification' && item.notification);
  const currentIds = new Set(currentNotifications.map((item) => item.notification!.id));
  const dedupedIncoming = incoming.filter((notification) => !currentIds.has(notification.id));

  const combined = [...dedupedIncoming.map(toNotificationToast), ...currentNotifications]
    .sort(compareByPriority);

  if (combined.length <= safeLimit) {
    return combined;
  }

  if (safeLimit === 1) {
    return combined.slice(0, 1);
  }

  const visible = combined.slice(0, safeLimit - 1);
  const hidden = combined.slice(safeLimit - 1);

  return [...visible, buildSummaryToast(hidden)];
}

export function isNotificationToast(item: NotificationToastItem): item is NotificationToastItem & { notification: AppNotificationDto } {
  return item.kind === 'notification' && Boolean(item.notification);
}
