// @vitest-environment jsdom

import React from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AppLayout } from './AppLayout';

const { authState } = vi.hoisted(() => ({
  authState: {
    user: {
      id: 'superadmin-1',
      nombre: 'Administrador',
      apellido: 'Sistema',
      email: 'admin@barberos.fashion',
      platformRole: 'SUPERADMIN' as 'USER' | 'SUPERADMIN',
    },
    barberias: [{ id: 'barberia-1', nombre: 'Barberia Uno', rol: 'OWNER', activa: true }],
    activeBarberiaId: null as string | null,
    sucursales: [] as Array<{ id: string; nombre: string; activa: boolean }>,
    activeSucursalId: null as string | null,
    allSucursales: false,
    impersonation: null as {
      active: boolean;
      targetAccountId: string;
      targetBarberiaId: string;
      targetOwnerUserId: string;
      targetBusinessName?: string | null;
    } | null,
    canAccessSystem: true,
    canUseAllSucursales: false,
    showOperationalContextSelectors: false,
    localSuperadminTwoFactorBypassEnabled: true,
    logout: vi.fn(),
    selectBarberia: vi.fn(),
    selectSucursal: vi.fn(),
    stopOwnerImpersonation: vi.fn(),
  },
}));

vi.mock('./AppSidebar', () => ({
  AppSidebar: () => <aside>Sidebar mock</aside>,
}));

vi.mock('../lib/auth', () => ({
  useAuth: () => authState,
}));

vi.mock('../shared/i18n/i18n', () => ({
  useI18n: () => ({
    t: (key: string) => ({
      'common.guest': 'Invitado',
      'common.aria.openNavigation': 'Abrir navegación',
      'layout.adminPanel': 'Panel administrativo',
      'layout.operationsSummary': 'Resumen operativo',
      'common.actions.logout': 'Cerrar sesión',
    }[key] ?? key),
  }),
}));

describe('AppLayout Superadmin global', () => {
  afterEach(() => {
    authState.user = {
      id: 'superadmin-1',
      nombre: 'Administrador',
      apellido: 'Sistema',
      email: 'admin@barberos.fashion',
      platformRole: 'SUPERADMIN',
    };
    authState.barberias = [{ id: 'barberia-1', nombre: 'Barberia Uno', rol: 'OWNER', activa: true }];
    authState.activeBarberiaId = null;
    authState.sucursales = [];
    authState.activeSucursalId = null;
    authState.canAccessSystem = true;
    authState.canUseAllSucursales = false;
    authState.showOperationalContextSelectors = false;
    authState.localSuperadminTwoFactorBypassEnabled = true;
    authState.impersonation = null;
    authState.logout.mockClear();
    authState.selectBarberia.mockClear();
    authState.selectSucursal.mockClear();
    authState.stopOwnerImpersonation.mockClear();
    cleanup();
  });

  it('mantiene el banner fino de 2FA y elimina el bloque grande del header global', () => {
    render(
      <MemoryRouter initialEntries={['/app/sistema/referidos']}>
        <Routes>
          <Route element={<AppLayout />}>
            <Route path="/app/sistema/referidos" element={<div>Contenido sistema</div>} />
          </Route>
        </Routes>
      </MemoryRouter>,
    );

    expect(screen.getByText(/Bypass local de 2FA activo/i)).not.toBeNull();
    expect(screen.queryByText('Modo Superadmin global')).toBeNull();
    expect(screen.queryByText('Panel administrativo')).toBeNull();
    expect(screen.queryByRole('heading', { name: 'Administrador Sistema' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Cerrar sesión' })).toBeNull();
    expect(screen.getByText('Contenido sistema')).not.toBeNull();
  });

  it('al salir de impersonación vuelve a una ruta de sistema', async () => {
    authState.impersonation = {
      active: true,
      targetAccountId: 'account-1',
      targetBarberiaId: 'barberia-1',
      targetOwnerUserId: 'owner-1',
      targetBusinessName: 'Barberia Uno',
    };
    authState.showOperationalContextSelectors = true;
    authState.stopOwnerImpersonation.mockResolvedValue(undefined);

    render(
      <MemoryRouter initialEntries={['/app/onboarding']}>
        <Routes>
          <Route element={<AppLayout />}>
            <Route path="/app/onboarding" element={<div>Onboarding pendiente</div>} />
            <Route path="/app/sistema/dashboard/resumen-ejecutivo" element={<div>Dashboard sistema</div>} />
          </Route>
        </Routes>
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Volver a Superadmin' }));

    await waitFor(() => expect(authState.stopOwnerImpersonation).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(screen.getByText('Dashboard sistema')).not.toBeNull());
  });

  it('permite cambiar la barbería activa cuando el usuario operativo tiene más de una', () => {
    authState.canAccessSystem = false;
    authState.showOperationalContextSelectors = true;
    authState.localSuperadminTwoFactorBypassEnabled = false;
    authState.activeBarberiaId = 'barberia-1';
    authState.barberias = [
      { id: 'barberia-1', nombre: 'Barberia Uno', rol: 'BARBERO', activa: true },
      { id: 'barberia-2', nombre: 'Barberia Dos', rol: 'BARBERO', activa: true },
    ];
    authState.sucursales = [{ id: 'sucursal-1', nombre: 'Sucursal Uno', activa: true }];
    authState.user = {
      id: 'barber-1',
      nombre: 'Bruno',
      apellido: 'Barbero',
      email: 'bruno@example.com',
      platformRole: 'USER',
    };

    render(
      <MemoryRouter initialEntries={['/app/dashboard']}>
        <Routes>
          <Route element={<AppLayout />}>
            <Route path="/app/dashboard" element={<div>Dashboard</div>} />
          </Route>
        </Routes>
      </MemoryRouter>,
    );

    fireEvent.change(screen.getByDisplayValue('Barberia Uno'), { target: { value: 'barberia-2' } });

    expect(authState.selectBarberia).toHaveBeenCalledWith('barberia-2');
  });
});