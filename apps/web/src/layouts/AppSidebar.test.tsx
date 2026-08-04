// @vitest-environment jsdom

import React from 'react';
import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AppSidebar } from './AppSidebar';

const { roleState } = vi.hoisted(() => ({
  roleState: { current: 'OWNER' as 'OWNER' | 'ADMIN' | 'BARBERO' | 'CAJERO' | 'STOCK' },
}));

const { authState } = vi.hoisted(() => ({
  authState: {
    canAccessSystem: false,
    platformRole: 'USER' as 'USER' | 'SUPERADMIN',
    activeBarberiaId: 'barberia-1' as string | null,
    logout: vi.fn(),
  },
}));

const { notificationsState, i18nState } = vi.hoisted(() => ({
  notificationsState: {
    unreadByArea: { appointmentRequests: 0 },
    unreadCount: 0,
    unreadAppointmentTurnos: { pending: 0, confirmed: 0 },
  },
  i18nState: {
    t: (key: string) => key,
  },
}));

vi.mock('../lib/auth', () => ({
  useAuth: () => ({
    account: { plan: 'PROFESSIONAL' },
    barberias: [{ id: 'barberia-1', nombre: 'Barberia Uno', rol: roleState.current, activa: true }],
    activeBarberiaId: authState.activeBarberiaId,
    user: { nombre: 'Administrador', apellido: 'Sistema', platformRole: authState.canAccessSystem ? authState.platformRole : 'USER' },
    effectiveRole: roleState.current,
    canAccessSystem: authState.canAccessSystem,
    logout: authState.logout,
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
    authState.canAccessSystem = false;
    authState.platformRole = 'USER';
    authState.activeBarberiaId = 'barberia-1';
    authState.logout.mockClear();
    roleState.current = 'OWNER';
    notificationsState.unreadCount = 0;
    notificationsState.unreadAppointmentTurnos = { pending: 0, confirmed: 0 };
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

  it('muestra el contador de novedades no leídas en Notificaciones', () => {
    notificationsState.unreadCount = 3;

    render(
      <MemoryRouter initialEntries={['/app/dashboard']}>
        <AppSidebar collapsed={false} mobileOpen={false} onToggleCollapse={() => {}} onCloseMobile={() => {}} />
      </MemoryRouter>,
    );

    const notificationsLink = screen.getAllByRole('link').find((link) => link.getAttribute('href') === '/app/notificaciones');
    expect(notificationsLink?.textContent).toContain('3');
  });

  it('muestra sólo el contador rojo para turnos pendientes', () => {
    notificationsState.unreadAppointmentTurnos = { pending: 3, confirmed: 0 };

    render(
      <MemoryRouter initialEntries={['/app/dashboard']}>
        <AppSidebar collapsed={false} mobileOpen={false} onToggleCollapse={() => {}} onCloseMobile={() => {}} />
      </MemoryRouter>,
    );

    const turnosLink = screen.getByRole('link', { name: 'sidebar.appointments' });
    expect(turnosLink.textContent).toBe('sidebar.appointments3');
    expect(screen.getByLabelText('3 turnos pendientes').className).toContain('text-red-500');
    expect(screen.queryByText('/')).toBeNull();
    expect(screen.queryByText(/rojo|verde|pendientes|confirmados/i)).toBeNull();
  });

  it('muestra sólo el contador verde para turnos confirmados nuevos', () => {
    notificationsState.unreadAppointmentTurnos = { pending: 0, confirmed: 2 };

    render(
      <MemoryRouter initialEntries={['/app/dashboard']}>
        <AppSidebar collapsed={false} mobileOpen={false} onToggleCollapse={() => {}} onCloseMobile={() => {}} />
      </MemoryRouter>,
    );

    const turnosLink = screen.getByRole('link', { name: 'sidebar.appointments' });
    expect(turnosLink.textContent).toBe('sidebar.appointments2');
    expect(screen.getByLabelText('2 turnos confirmados nuevos').className).toContain('text-emerald-500');
    expect(screen.queryByText('/')).toBeNull();
  });

  it('muestra ambos contadores con separador neutro', () => {
    notificationsState.unreadAppointmentTurnos = { pending: 1, confirmed: 2 };

    render(
      <MemoryRouter initialEntries={['/app/dashboard']}>
        <AppSidebar collapsed={false} mobileOpen={false} onToggleCollapse={() => {}} onCloseMobile={() => {}} />
      </MemoryRouter>,
    );

    const turnosLink = screen.getByRole('link', { name: 'sidebar.appointments' });
    expect(turnosLink.textContent).toBe('sidebar.appointments1/2');
    expect(screen.getByLabelText('1 turno pendiente').className).toContain('text-red-500');
    expect(screen.getByLabelText('2 turnos confirmados nuevos').className).toContain('text-emerald-500');
    expect(screen.getByText('/').className).toContain('text-stone-400');
  });

  it('muestra la navegación Superadmin limpia y mantiene Planes bajo Configuraciones', () => {
    authState.canAccessSystem = true;
    authState.platformRole = 'SUPERADMIN';
    authState.activeBarberiaId = null;

    render(
      <MemoryRouter initialEntries={['/app/sistema/configuraciones/planes']}>
        <AppSidebar collapsed={false} mobileOpen={false} onToggleCollapse={() => {}} onCloseMobile={() => {}} />
      </MemoryRouter>,
    );

    expect(screen.queryByText('Dashboard')).not.toBeNull();
    expect(screen.queryByText('Cuentas')).not.toBeNull();
    expect(screen.queryByRole('link', { name: 'Usuarios' })?.getAttribute('href')).toBe('/app/sistema/usuarios');
    expect(screen.queryByRole('link', { name: 'Beneficios' })?.getAttribute('href')).toBe('/app/sistema/beneficios');
    expect(screen.queryByText('Referentes')).not.toBeNull();
    expect(screen.queryByText('Notificaciones')).not.toBeNull();
    expect(screen.queryByText('Configuraciones')).not.toBeNull();
    expect(screen.queryByText('Planes')).not.toBeNull();
    expect(screen.queryByText('Mensajería')).not.toBeNull();
    expect(screen.queryByText('Asistente de landing')).not.toBeNull();
    expect(screen.queryByText('Motor de Mensajería')).toBeNull();
    expect(screen.queryByText('Superadmin · Administrador Sistema')).not.toBeNull();
    expect(screen.queryByText('Sin cuenta activa')).not.toBeNull();
    expect(screen.queryByRole('link', { name: 'Cuenta' })?.getAttribute('href')).toBe('/app/configuracion/seguridad');
    expect(screen.queryByRole('button', { name: 'Salir' })).not.toBeNull();
    expect(screen.queryByText('Sistema')).toBeNull();
    expect(screen.queryByText('Mercado Pago')).toBeNull();
    expect(screen.queryByText('Pagos')).toBeNull();
  });

  it('mantiene visible y funcional el boton Salir en la card compacta de Superadmin', () => {
    authState.canAccessSystem = true;
    authState.platformRole = 'SUPERADMIN';
    authState.activeBarberiaId = null;

    render(
      <MemoryRouter initialEntries={['/app/sistema/referidos']}>
        <AppSidebar collapsed={false} mobileOpen={false} onToggleCollapse={() => {}} onCloseMobile={() => {}} />
      </MemoryRouter>,
    );

    screen.getByRole('button', { name: 'Salir' }).click();

    expect(authState.logout).toHaveBeenCalledTimes(1);
  });

  it('no muestra el acceso global de usuarios para Owner, Admin y Barbero', () => {
    authState.canAccessSystem = false;

    for (const role of ['OWNER', 'ADMIN', 'BARBERO'] as const) {
      roleState.current = role;

      const { unmount } = render(
        <MemoryRouter initialEntries={['/app/dashboard']}>
          <AppSidebar collapsed={false} mobileOpen={false} onToggleCollapse={() => {}} onCloseMobile={() => {}} />
        </MemoryRouter>,
      );

      expect(screen.queryByRole('link', { name: 'Usuarios' })?.getAttribute('href')).not.toBe('/app/sistema/usuarios');
      expect(screen.queryByRole('link', { name: 'Beneficios' })?.getAttribute('href')).not.toBe('/app/sistema/beneficios');
      unmount();
    }
  });

  it('marca Dashboard > Referentes sin activar Referentes operativo', () => {
    authState.canAccessSystem = true;
    authState.platformRole = 'SUPERADMIN';

    render(
      <MemoryRouter initialEntries={['/app/sistema/dashboard/referidos']}>
        <AppSidebar collapsed={false} mobileOpen={false} onToggleCollapse={() => {}} onCloseMobile={() => {}} />
      </MemoryRouter>,
    );

    const dashboardButton = screen.getByRole('button', { name: 'Dashboard' });
    const referralLinks = screen.getAllByRole('link', { name: 'Referentes' });
    const dashboardReferralLink = referralLinks.find((link) => link.getAttribute('href') === '/app/sistema/dashboard/referidos');
    const operationalReferralLink = referralLinks.find((link) => link.getAttribute('href') === '/app/sistema/referidos');

    expect(dashboardButton.className.includes('sidebar-group-button-active')).toBe(true);
    expect(dashboardReferralLink?.className.includes('sidebar-link-active')).toBe(true);
    expect(operationalReferralLink?.className.includes('sidebar-link-active')).toBe(false);
  });

  it('marca Referentes operativo sin activar Dashboard > Referentes', () => {
    authState.canAccessSystem = true;
    authState.platformRole = 'SUPERADMIN';

    render(
      <MemoryRouter initialEntries={['/app/sistema/referidos']}>
        <AppSidebar collapsed={false} mobileOpen={false} onToggleCollapse={() => {}} onCloseMobile={() => {}} />
      </MemoryRouter>,
    );

    const dashboardButton = screen.getByRole('button', { name: 'Dashboard' });
    const referralLinks = screen.getAllByRole('link', { name: 'Referentes' });
    const operationalReferralLink = referralLinks.find((link) => link.getAttribute('href') === '/app/sistema/referidos');

    expect(dashboardButton.className.includes('sidebar-group-button-active')).toBe(false);
    expect(referralLinks.some((link) => link.getAttribute('href') === '/app/sistema/dashboard/referidos')).toBe(false);
    expect(operationalReferralLink?.className.includes('sidebar-link-active')).toBe(true);
  });

  it('marca Cuentas dashboard u operativo segun la ruta real', () => {
    authState.canAccessSystem = true;
    authState.platformRole = 'SUPERADMIN';

    const firstRender = render(
      <MemoryRouter initialEntries={['/app/sistema/dashboard/cuentas']}>
        <AppSidebar collapsed={false} mobileOpen={false} onToggleCollapse={() => {}} onCloseMobile={() => {}} />
      </MemoryRouter>,
    );

    let accountLinks = screen.getAllByRole('link', { name: 'Cuentas' });
    let dashboardAccountLink = accountLinks.find((link) => link.getAttribute('href') === '/app/sistema/dashboard/cuentas');
    let operationalAccountLink = accountLinks.find((link) => link.getAttribute('href') === '/app/sistema/cuentas');
    expect(dashboardAccountLink?.className.includes('sidebar-link-active')).toBe(true);
    expect(operationalAccountLink?.className.includes('sidebar-link-active')).toBe(false);

    firstRender.unmount();

    render(
      <MemoryRouter initialEntries={['/app/sistema/cuentas']}>
        <AppSidebar collapsed={false} mobileOpen={false} onToggleCollapse={() => {}} onCloseMobile={() => {}} />
      </MemoryRouter>,
    );

    accountLinks = screen.getAllByRole('link', { name: 'Cuentas' });
    dashboardAccountLink = accountLinks.find((link) => link.getAttribute('href') === '/app/sistema/dashboard/cuentas');
    operationalAccountLink = accountLinks.find((link) => link.getAttribute('href') === '/app/sistema/cuentas');
    expect(Boolean(dashboardAccountLink)).toBe(false);
    expect(operationalAccountLink?.className.includes('sidebar-link-active')).toBe(true);
  });

  it('muestra Mis referidos para Owner y lo oculta para ADMIN', () => {
    roleState.current = 'OWNER';

    const firstRender = render(
      <MemoryRouter initialEntries={['/app/dashboard']}>
        <AppSidebar collapsed={false} mobileOpen={false} onToggleCollapse={() => {}} onCloseMobile={() => {}} />
      </MemoryRouter>,
    );

    expect(screen.queryByRole('link', { name: 'Mis referidos' })?.getAttribute('href')).toBe('/app/referidos');

    firstRender.unmount();
    roleState.current = 'ADMIN';

    render(
      <MemoryRouter initialEntries={['/app/dashboard']}>
        <AppSidebar collapsed={false} mobileOpen={false} onToggleCollapse={() => {}} onCloseMobile={() => {}} />
      </MemoryRouter>,
    );

    expect(screen.queryByRole('link', { name: 'Mis referidos' })).toBeNull();
  });

  it('muestra navegación profesional limpia para BARBERO', () => {
    roleState.current = 'BARBERO';

    render(
      <MemoryRouter initialEntries={['/app/dashboard']}>
        <AppSidebar collapsed={false} mobileOpen={false} onToggleCollapse={() => {}} onCloseMobile={() => {}} />
      </MemoryRouter>,
    );

    expect(screen.queryByRole('link', { name: 'Mi dashboard' })?.getAttribute('href')).toBe('/app/dashboard');
    expect(screen.queryByRole('link', { name: 'Mis turnos' })?.getAttribute('href')).toBe('/app/turnos');
    expect(screen.queryByRole('link', { name: 'Mis ventas' })?.getAttribute('href')).toBe('/app/ventas');
    expect(screen.queryByRole('link', { name: 'Mi perfil' })?.getAttribute('href')).toBe('/app/mi-perfil');
    expect(screen.queryByRole('link', { name: 'Mis referidos' })).toBeNull();
    expect(screen.queryByText('Usuarios')).toBeNull();
    expect(screen.queryByText('Notificaciones')).toBeNull();
    expect(screen.queryByText('Compras')).toBeNull();
  });

  it('renderiza el drawer mobile como capa global por portal y bloquea scroll del body', () => {
    render(
      <MemoryRouter initialEntries={['/app/turnos']}>
        <AppSidebar collapsed={false} mobileOpen onToggleCollapse={() => {}} onCloseMobile={() => {}} />
      </MemoryRouter>,
    );

    expect(document.body.style.overflow).toBe('hidden');

    const closeButtons = screen.getAllByRole('button', { name: 'common.aria.closeNavigation' });
    const mobileCloseButton = closeButtons.find((button) => button.closest('aside')?.className.includes('app-sidebar-mobile'));
    const mobileAside = mobileCloseButton?.closest('aside');
    const backdrop = document.body.querySelector('.sidebar-backdrop');

    expect(mobileAside).not.toBeNull();
    expect(mobileAside?.parentElement).toBe(document.body);
    expect(mobileAside?.className.includes('app-sidebar-mobile')).toBe(true);
    expect(mobileAside?.className.includes('app-sidebar-open')).toBe(true);
    expect(backdrop?.parentElement).toBe(document.body);
    expect(backdrop?.className.includes('sidebar-backdrop-open')).toBe(true);
  });
});