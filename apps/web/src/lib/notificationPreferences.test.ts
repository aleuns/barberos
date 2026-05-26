import { describe, expect, it } from 'vitest';
import { defaultNotificationPreferences } from '@barberos/shared';
import { mergeNotificationPreferences, resolveNotificationToastDuration } from './notificationPreferences';

describe('notificationPreferences', () => {
  it('uses the short default duration for success notifications', () => {
    expect(resolveNotificationToastDuration('success', defaultNotificationPreferences)).toBe(5000);
  });

  it('uses the longer default duration for warning notifications', () => {
    expect(resolveNotificationToastDuration('warning', defaultNotificationPreferences)).toBe(9000);
  });

  it('keeps critical notifications open by default and falls back to 20 seconds when manual hold is disabled', () => {
    expect(resolveNotificationToastDuration('critical', defaultNotificationPreferences)).toBeNull();

    const relaxed = mergeNotificationPreferences(defaultNotificationPreferences, {
      keepCriticalUntilManualClose: false,
      severityDurationsMs: { critical: null },
    });

    expect(resolveNotificationToastDuration('critical', relaxed)).toBe(20000);
  });
});
