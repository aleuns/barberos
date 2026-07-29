// @vitest-environment jsdom

import React from 'react';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AppLayout } from './AppLayout';
import { useMobileOperationalChrome } from '../shared/mobile/MobileOperationalChromeContext';

const { authState } = vi.hoisted(() => ({
  authState: {
    account: null as any,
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

function stubMatchMedia(matches: boolean) {
  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    writable: true,
    value: vi.fn().mockImplementation(() => ({
      matches,
      media: '(max-width: 1023px)',
      onchange: null,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })),
  });
}

function MobileOperationalTestPage() {
  const [filtersOpen, setFiltersOpen] = React.useState(false);
  const [draftValue, setDraftValue] = React.useState('2026-06-01');
  const [appliedValue, setAppliedValue] = React.useState('2026-06-01');
  const mobileChrome = React.useMemo(() => ({
    title: 'Turnos',
    actions: <button type="button" onClick={() => { setDraftValue(appliedValue); setFiltersOpen(true); }}>Filtros{appliedValue !== '2026-06-01' ? ' (1)' : ''}</button>,
    filtersSheet: {
      open: filtersOpen,
      title: 'Filtros de agenda',
      description: 'Controles mobile de agenda',
      content: (
        <label>
          Fecha
          <input aria-label="Fecha" type="date" value={draftValue} onChange={(event) => setDraftValue(event.target.value)} />
        </label>
      ),
      activeCount: appliedValue !== '2026-06-01' ? 1 : 0,
      onApply: () => {
        setAppliedValue(draftValue);
        setFiltersOpen(false);
      },
      onClear: () => setDraftValue('2026-06-01'),
      onClose: () => {
        setDraftValue(appliedValue);
        setFiltersOpen(false);
      },
      clearDisabled: draftValue === '2026-06-01',
    },
  }), [appliedValue, draftValue, filtersOpen]);

  useMobileOperationalChrome(mobileChrome);

  return <div>Aplicada:{appliedValue}</div>;
}

describe('AppLayout Superadmin global', () => {
  afterEach(() => {
    authState.account = null;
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
    stubMatchMedia(false);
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

  it('muestra la especialidad configurada antes de crear el primer negocio', () => {
    authState.canAccessSystem = false;
    authState.showOperationalContextSelectors = true;
    authState.localSuperadminTwoFactorBypassEnabled = false;
    authState.barberias = [];
    authState.sucursales = [];
    authState.account = {
      productProfile: {
        specialty: {
          name: 'Depilación con cera',
        },
      },
    };

    render(
      <MemoryRouter initialEntries={['/app/onboarding']}>
        <Routes>
          <Route element={<AppLayout />}>
            <Route path="/app/onboarding" element={<div>Onboarding pendiente</div>} />
          </Route>
        </Routes>
      </MemoryRouter>,
    );

    expect(screen.getByText('Especialidad configurada')).not.toBeNull();
    expect(screen.getByText('Depilación con cera')).not.toBeNull();
    expect(screen.queryByText('Barbería no disponible')).toBeNull();
  });

  it('renderiza el header mobile operativo sticky con contexto y acciones de pantalla', async () => {
    stubMatchMedia(true);
    authState.canAccessSystem = false;
    authState.showOperationalContextSelectors = true;
    authState.localSuperadminTwoFactorBypassEnabled = false;
    authState.activeBarberiaId = 'barberia-1';
    authState.activeSucursalId = 'sucursal-1';
    authState.barberias = [
      { id: 'barberia-1', nombre: 'Moreno\'s', rol: 'OWNER', activa: true },
      { id: 'barberia-2', nombre: 'Noble Fade', rol: 'OWNER', activa: true },
    ];
    authState.sucursales = [
      { id: 'sucursal-1', nombre: 'Caballito', activa: true },
      { id: 'sucursal-2', nombre: 'Flores', activa: true },
    ];
    authState.user = {
      id: 'owner-1',
      nombre: 'Josefina',
      apellido: 'Moreno',
      email: 'owner@example.com',
      platformRole: 'USER',
    };

    render(
      <MemoryRouter initialEntries={['/app/turnos']}>
        <Routes>
          <Route element={<AppLayout />}>
            <Route path="/app/turnos" element={<MobileOperationalTestPage />} />
          </Route>
        </Routes>
      </MemoryRouter>,
    );

    expect(screen.getAllByRole('button', { name: 'Abrir navegación' }).length).toBeGreaterThan(0);
    expect(screen.getByText('Turnos')).not.toBeNull();
    expect(screen.getByText("Moreno's / Caballito")).not.toBeNull();
    expect(screen.getByRole('button', { name: /Moreno's · Caballito/i })).not.toBeNull();
    expect(screen.getByRole('button', { name: 'Filtros' })).not.toBeNull();

    fireEvent.click(screen.getByRole('button', { name: /Moreno's · Caballito/i }));
    const contextDialog = await screen.findByRole('dialog', { name: 'Cambiar contexto operativo' });
    expect(contextDialog).not.toBeNull();
    fireEvent.change(within(contextDialog).getAllByDisplayValue("Moreno's")[0], { target: { value: 'barberia-2' } });
    expect(authState.selectBarberia).toHaveBeenCalledWith('barberia-2');

    fireEvent.click(screen.getByRole('button', { name: 'Filtros' }));
    expect(await screen.findByRole('dialog', { name: 'Filtros de agenda' })).not.toBeNull();
    expect(screen.getByRole('button', { name: 'Limpiar' })).not.toBeNull();
    expect(screen.getByRole('button', { name: 'Cancelar' })).not.toBeNull();
    expect(screen.getByRole('button', { name: 'Aplicar' })).not.toBeNull();

    fireEvent.change(screen.getByLabelText('Fecha'), { target: { value: '2026-06-02' } });
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }));
    expect(screen.queryByRole('dialog', { name: 'Filtros de agenda' })).toBeNull();
    expect(screen.getByText('Aplicada:2026-06-01')).not.toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Filtros' }));
    fireEvent.change(screen.getByLabelText('Fecha'), { target: { value: '2026-06-02' } });
    fireEvent.click(screen.getByRole('button', { name: 'Aplicar' }));
    expect(screen.getByText('Aplicada:2026-06-02')).not.toBeNull();
    expect(screen.getByRole('button', { name: 'Filtros (1)' })).not.toBeNull();
  });
});