// @vitest-environment jsdom

import React from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AppNotificationDto, NotificationUnreadCountDto } from '@barberos/shared';
import { NotificationsProvider, useNotifications } from './notifications';

const { getMock, postMock } = vi.hoisted(() => ({
  getMock: vi.fn(),
  postMock: vi.fn(),
}));

const authState = vi.hoisted(() => ({
  token: 'token',
  activeBarberiaId: 'cm1234567890123456789012' as string | null,
  sessionMode: 'OPERATIONAL' as 'OPERATIONAL' | 'PLATFORM_SUPERADMIN' | 'SUPERADMIN_IMPERSONATION',
}));

vi.mock('./api', () => ({
  api: {
    get: (...args: unknown[]) => getMock(...args),
    post: (...args: unknown[]) => postMock(...args),
  },
}));

vi.mock('./auth', () => ({
  useAuth: () => authState,
}));

const emptyCounts: NotificationUnreadCountDto['byArea'] = {
  appointmentRequests: 0,
  payments: 0,
  subscriptions: 0,
  referrals: 0,
  security: 0,
  inventory: 0,
  sales: 0,
  system: 0,
  general: 0,
};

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
    createdAt: '2026-05-25T12:00:00.000Z',
    readAt: null,
    ...input,
  };
}

function Harness() {
  const { refreshNotifications, unreadCount, updatePreferences, pushToast } = useNotifications();
  const location = useLocation();

  return (
    <div>
      <button type="button" onClick={() => void refreshNotifications()}>refresh</button>
      <button type="button" onClick={() => updatePreferences({ soundEnabled: false })}>mute</button>
      <button type="button" onClick={() => pushToast({ severity: 'success', title: 'Guardado local', message: 'La acción se completó.' })}>local-toast</button>
      <div data-testid="unread-count">{unreadCount}</div>
      <div data-testid="location">{location.pathname}{location.search}</div>
    </div>
  );
}

function renderProvider() {
  return render(
    <MemoryRouter initialEntries={['/app/dashboard']}>
      <NotificationsProvider>
        <Harness />
      </NotificationsProvider>
    </MemoryRouter>,
  );
}

function queueNotificationCycle(count: number, notifications: AppNotificationDto[]) {
  getMock.mockImplementationOnce(async () => ({
    data: {
      total: count,
      byArea: {
        ...emptyCounts,
        ...notifications.reduce((accumulator, item) => {
          accumulator[item.area] = (accumulator[item.area] ?? 0) + 1;
          return accumulator;
        }, { ...emptyCounts }),
      },
    },
  }));
  getMock.mockImplementationOnce(async () => ({ data: notifications }));
}

describe('NotificationsProvider', () => {
  beforeEach(() => {
    authState.token = 'token';
    authState.activeBarberiaId = 'cm1234567890123456789012';
    authState.sessionMode = 'OPERATIONAL';
    getMock.mockReset();
    postMock.mockReset();
    getMock.mockImplementation(async (url: string) => {
      if (url.includes('/notifications/unread-count')) {
        return { data: { total: 0, byArea: emptyCounts } };
      }

      return { data: [] };
    });
    postMock.mockResolvedValue({ data: { ok: true, updated: 1 } });
    window.localStorage.clear();
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('does not show toasts for notifications loaded during the first fetch', async () => {
    queueNotificationCycle(1, [createNotification('bootstrap-1', { title: 'Solicitud existente' })]);

    renderProvider();

    await waitFor(() => expect(getMock).toHaveBeenCalledTimes(2));
    expect(screen.queryByText('Solicitud existente')).toBeNull();
  });

  it('actualiza el contador cuando llega una nueva notificación', async () => {
    queueNotificationCycle(0, []);
    queueNotificationCycle(1, [createNotification('turno-confirmado', { title: 'Nuevo turno confirmado' })]);

    renderProvider();

    await waitFor(() => expect(screen.getByTestId('unread-count').textContent).toBe('0'));
    fireEvent.click(screen.getByRole('button', { name: 'refresh' }));
    await waitFor(() => expect(screen.getByTestId('unread-count').textContent).toBe('1'));
  });

  it('shows a new success toast after bootstrap and navigates with Ver', async () => {
    queueNotificationCycle(0, []);
    queueNotificationCycle(1, [
      createNotification('success-1', {
        severity: 'success',
        area: 'subscriptions',
        title: 'Plan activado',
        message: 'La suscripcion quedo activa.',
        targetUrl: '/app/configuracion/plan/estado',
        type: 'SUBSCRIPTION_PAST_DUE',
      }),
    ]);

    renderProvider();

    await waitFor(() => expect(getMock).toHaveBeenCalledTimes(2));
    fireEvent.click(screen.getByRole('button', { name: 'refresh' }));

    await waitFor(() => expect(screen.queryByText('Plan activado')).not.toBeNull());
    expect(screen.getByText('Plan activado').closest('div[class*="border-emerald-200"]')).not.toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Ver' }));

    await waitFor(() => expect(postMock).toHaveBeenCalledWith('/notifications/success-1/read'));
    await waitFor(() => expect(screen.getByTestId('location').textContent).toBe('/app/configuracion/plan/estado'));
  });

  it('groups overflow when more notifications arrive than the visible stacking limit', async () => {
    queueNotificationCycle(0, []);
    queueNotificationCycle(4, [
      createNotification('n1', { severity: 'info', title: 'Info' }),
      createNotification('n2', { severity: 'success', title: 'Exito' }),
      createNotification('n3', { severity: 'warning', title: 'Advertencia' }),
      createNotification('n4', { severity: 'critical', title: 'Critica' }),
    ]);

    renderProvider();

    await waitFor(() => expect(getMock).toHaveBeenCalledTimes(2));
    fireEvent.click(screen.getByRole('button', { name: 'refresh' }));

    await waitFor(() => expect(screen.queryByText('Hay más notificaciones nuevas')).not.toBeNull());
    expect(screen.getAllByLabelText('Cerrar notificacion')).toHaveLength(3);
    expect(screen.queryByText(/2 notificaciones adicionales/i)).not.toBeNull();
  });

  it('does not initialize audio playback when sound is disabled', async () => {
    queueNotificationCycle(0, []);
    queueNotificationCycle(1, [createNotification('sound-off', { title: 'Silenciosa' })]);

    const audioContextSpy = vi.fn().mockImplementation(() => ({
      state: 'running',
      currentTime: 0,
      destination: {},
      createGain: () => ({
        connect: vi.fn(),
        gain: {
          setValueAtTime: vi.fn(),
          exponentialRampToValueAtTime: vi.fn(),
        },
      }),
      createOscillator: () => ({
        type: 'triangle',
        frequency: {
          setValueAtTime: vi.fn(),
          exponentialRampToValueAtTime: vi.fn(),
        },
        connect: vi.fn(),
        start: vi.fn(),
        stop: vi.fn(),
      }),
      resume: vi.fn(),
      close: vi.fn(),
    }));

    Object.defineProperty(window, 'AudioContext', {
      configurable: true,
      value: audioContextSpy,
    });

    renderProvider();

    await waitFor(() => expect(getMock).toHaveBeenCalledTimes(2));
    fireEvent.click(screen.getByRole('button', { name: 'mute' }));
    fireEvent.pointerDown(window);
    fireEvent.click(screen.getByRole('button', { name: 'refresh' }));

    await waitFor(() => expect(screen.queryByText('Silenciosa')).not.toBeNull());
    expect(audioContextSpy).not.toHaveBeenCalled();
  });

  it('polls notifications in PLATFORM_SUPERADMIN mode even without activeBarberiaId', async () => {
    authState.activeBarberiaId = null;
    authState.sessionMode = 'PLATFORM_SUPERADMIN';

    queueNotificationCycle(1, [createNotification('platform-referral', {
      barberiaId: null,
      type: 'REFERRAL_ACCOUNT_CONVERTED',
      area: 'referrals',
      title: 'Nueva cuenta convertida por referido',
      message: 'Referred SA convirtió a Plan Professional.',
      targetUrl: '/app/sistema/referidos?tab=referrals&referralId=cmreferral123',
    })]);

    renderProvider();

    await waitFor(() => expect(getMock).toHaveBeenCalledTimes(2));
    expect(getMock).toHaveBeenNthCalledWith(1, '/notifications/unread-count');
    expect(getMock).toHaveBeenNthCalledWith(2, '/notifications', {
      params: { limit: 12, status: 'unread' },
    });
  });

  it('shows local action toasts without duplicating the notifications system', async () => {
    queueNotificationCycle(0, []);

    renderProvider();

    await waitFor(() => expect(getMock).toHaveBeenCalledTimes(2));
    fireEvent.click(screen.getByRole('button', { name: 'local-toast' }));

    await waitFor(() => expect(screen.queryByText('Guardado local')).not.toBeNull());
    expect(screen.getByText('La acción se completó.')).toBeTruthy();
  });
});
