// @vitest-environment jsdom

import React from 'react';
import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AppSidebar } from './AppSidebar';

const { roleState } = vi.hoisted(() => ({
  roleState: { current: 'OWNER' as 'OWNER' | 'ADMIN' | 'BARBERO' | 'CAJERO' | 'STOCK' },
}));

const { notificationsState, i18nState } = vi.hoisted(() => ({
  notificationsState: {
    unreadByArea: { appointmentRequests: 0 },
    unreadCount: 0,
  },
  i18nState: {
    t: (key: string) => key,
  },
}));

vi.mock('../lib/auth', () => ({
  useAuth: () => ({
    account: { plan: 'PROFESSIONAL' },
    barberias: [{ id: 'barberia-1', nombre: 'Barberia Uno', rol: roleState.current, activa: true }],
    activeBarberiaId: 'barberia-1',
    user: { platformRole: 'USER' },
    effectiveRole: roleState.current,
    canAccessSystem: false,
  }),
}));

vi.mock('../lib/notifications', () => ({
  useNotifications: () => notificationsState,
}));

vi.mock('../shared/i18n/i18n', () => ({
  useI18n: () => i18nState,
}));

describe('AppSidebar account users item', () => {
  afterEach(() => {
    cleanup();
  });

  it('muestra Usuarios para OWNER y ADMIN', () => {
    for (const role of ['OWNER', 'ADMIN'] as const) {
      roleState.current = role;

      const { unmount } = render(
        <MemoryRouter initialEntries={['/app/dashboard']}>
          <AppSidebar collapsed={false} mobileOpen={false} onToggleCollapse={() => {}} onCloseMobile={() => {}} />
        </MemoryRouter>,
      );

      expect(screen.queryByText('Usuarios')).not.toBeNull();
      unmount();
    }
  });

  it('no muestra Usuarios para BARBERO, CAJERO y STOCK', () => {
    for (const role of ['BARBERO', 'CAJERO', 'STOCK'] as const) {
      roleState.current = role;

      const { unmount } = render(
        <MemoryRouter initialEntries={['/app/dashboard']}>
          <AppSidebar collapsed={false} mobileOpen={false} onToggleCollapse={() => {}} onCloseMobile={() => {}} />
        </MemoryRouter>,
      );

      expect(screen.queryByText('Usuarios')).toBeNull();
      unmount();
    }
  });
});