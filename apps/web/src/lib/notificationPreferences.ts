import {
  defaultNotificationPreferences,
  getDefaultToastDurationMs,
  getNotificationPreferenceAreaKey,
  notificationPreferencesSchema,
  type NotificationArea,
  type NotificationPreferences,
  type NotificationSeverity,
} from '@barberos/shared';

export const NOTIFICATION_PREFERENCES_STORAGE_KEY = 'barberManager.notifications.preferences';

export type NotificationPreferencesPatch = Partial<Omit<NotificationPreferences, 'severityDurationsMs' | 'enabledAreas'>> & {
  severityDurationsMs?: Partial<NotificationPreferences['severityDurationsMs']>;
  enabledAreas?: Partial<NotificationPreferences['enabledAreas']>;
};

function normalizeNotificationPreferences(input: unknown): NotificationPreferences {
  const candidate = typeof input === 'object' && input !== null ? input as NotificationPreferencesPatch : {};

  return notificationPreferencesSchema.parse({
    ...defaultNotificationPreferences,
    ...candidate,
    severityDurationsMs: {
      ...defaultNotificationPreferences.severityDurationsMs,
      ...candidate.severityDurationsMs,
    },
    enabledAreas: {
      ...defaultNotificationPreferences.enabledAreas,
      ...candidate.enabledAreas,
    },
  });
}

export function loadNotificationPreferences(): NotificationPreferences {
  if (typeof window === 'undefined') {
    return defaultNotificationPreferences;
  }

  try {
    const raw = window.localStorage.getItem(NOTIFICATION_PREFERENCES_STORAGE_KEY);
    if (!raw) {
      return defaultNotificationPreferences;
    }

    return normalizeNotificationPreferences(JSON.parse(raw));
  } catch {
    return defaultNotificationPreferences;
  }
}

export function saveNotificationPreferences(preferences: NotificationPreferences) {
  if (typeof window === 'undefined') {
    return;
  }

  window.localStorage.setItem(NOTIFICATION_PREFERENCES_STORAGE_KEY, JSON.stringify(preferences));
}

export function mergeNotificationPreferences(
  current: NotificationPreferences,
  patch: NotificationPreferencesPatch,
): NotificationPreferences {
  return normalizeNotificationPreferences({
    ...current,
    ...patch,
    severityDurationsMs: {
      ...current.severityDurationsMs,
      ...patch.severityDurationsMs,
    },
    enabledAreas: {
      ...current.enabledAreas,
      ...patch.enabledAreas,
    },
  });
}

export function isNotificationAreaEnabled(area: NotificationArea, preferences: NotificationPreferences) {
  const key = getNotificationPreferenceAreaKey(area);
  return preferences.enabledAreas[key];
}

export function resolveNotificationToastDuration(
  severity: NotificationSeverity,
  preferences: NotificationPreferences,
) {
  return getDefaultToastDurationMs(severity, preferences);
}
