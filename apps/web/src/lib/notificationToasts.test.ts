import { describe, expect, it } from 'vitest';
import type { AppNotificationDto } from '@barberos/shared';
import { buildToastStack } from './notificationToasts';

function createNotification(id: string, input?: Partial<AppNotificationDto>): AppNotificationDto {
  return {
    id,
    barberiaId: 'cm1234567890123456789012',
    cuentaId: 'cm1234567890123456789013',
    userId: 'cm1234567890123456789014',
    type: 'APPOINTMENT_REQUEST_CREATED',
    severity: 'info',
    area: 'appointmentRequests',
    title: `Notification ${id}`,
    message: `Message ${id}`,
    status: 'unread',
    targetUrl: null,
    entityType: null,
    entityId: null,
    createdAt: new Date('2026-05-25T12:00:00.000Z').toISOString(),
    readAt: null,
    ...input,
  };
}

describe('buildToastStack', () => {
  it('groups overflow when more than three notifications arrive', () => {
    const stack = buildToastStack([], [
      createNotification('1', { severity: 'success', createdAt: '2026-05-25T12:00:00.000Z' }),
      createNotification('2', { severity: 'info', createdAt: '2026-05-25T12:01:00.000Z' }),
      createNotification('3', { severity: 'warning', createdAt: '2026-05-25T12:02:00.000Z' }),
      createNotification('4', { severity: 'critical', createdAt: '2026-05-25T12:03:00.000Z' }),
    ], 3);

    expect(stack).toHaveLength(3);
    expect(stack[0].severity).toBe('critical');
    expect(stack[2].kind).toBe('summary');
    expect(stack[2].hiddenCount).toBe(2);
  });

  it('does not duplicate an already visible notification toast', () => {
    const existing = buildToastStack([], [createNotification('1')], 3);
    const stack = buildToastStack(existing, [createNotification('1')], 3);

    expect(stack.filter((item) => item.id === '1')).toHaveLength(1);
  });
});
