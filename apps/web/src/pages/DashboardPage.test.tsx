// @vitest-environment jsdom

import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DashboardPage } from './DashboardPage';
import { isLandingConfigured, isPublicBookingConfigured } from '../components/GettingStartedChecklist';

const { apiGetMock, authState, onboardingState } = vi.hoisted(() => ({
  apiGetMock: vi.fn(),
  authState: {
    account: { subscription: { status: 'ACTIVE' } },
    barberias: [{ id: 'barberia_1', rol: 'OWNER', activa: true }],
    activeBarberiaId: 'barberia_1',
    sucursales: [{ id: 'sucursal_1', nombre: 'Sucursal Principal', activa: true }],
    activeSucursalId: 'sucursal_1',
    allSucursales: false,
    user: { platformRole: 'USER' },
    isPlatformSuperadmin: false,
    effectiveRole: 'OWNER',
  },
  onboardingState: {
    completed: true,
    skipped: false,
    checklistHidden: false,
    manualCompletedChecklistIds: [] as string[],
    setChecklistHidden: vi.fn(),
    toggleChecklistItemCompleted: vi.fn(),
  },
}));

vi.mock('../lib/api', () => ({
  api: {
    get: (...args: unknown[]) => apiGetMock(...args),
  },
}));

vi.mock('../lib/auth', () => ({
  useAuth: () => authState,
}));

vi.mock('../lib/onboarding', () => ({
  useOnboarding: () => ({
    currentStep: 4,
    loading: false,
    hasBarberias: true,
    activeBarberiaId: 'barberia_1',
    createdBarberiaName: 'Moreno\'s',
    createdBarberoName: 'Josefina Moreno',
    createdServicioName: 'Corte clásico',
    openingBalance: null,
    markCompleted: vi.fn(),
    markSkipped: vi.fn(),
    setCurrentStep: vi.fn(),
    updateDraft: vi.fn(),
    resetOnboarding: vi.fn(),
    ...onboardingState,
  }),
}));

function createDashboardResponse() {
  return {
    ingresosDia: 0,
    egresosDia: 0,
    ventasHoy: 0,
    cajaDelDia: 0,
    ventasMes: 0,
    ingresosMes: 0,
    egresosMes: 0,
    saldoMensual: 0,
    turnosHoy: 0,
    turnosPendientes: 0,
    turnosAtendidosHoy: 0,
    turnosAtendidosMes: 0,
    turnosSinFacturarHoy: 0,
    ventasPendientesCobro: 0,
    ticketPromedio: 0,
    clientesNuevosMes: 0,
    barberosActivos: 1,
    serviciosMasVendidos: [],
    productosMasVendidos: [],
    productosStockBajo: [],
    productosSinStock: 0,
    rankingBarberos: [],
    barberoMayorFacturacion: null,
    movimientosInventarioRecientes: [],
    comprasPendientes: [],
    mediosPago: [],
    clientesFrecuentes: [],
    proximoTurno: null,
    comisionEstimada: null,
    proveedoresConSaldo: [],
  };
}

describe('DashboardPage checklist', () => {
  beforeEach(() => {
    apiGetMock.mockReset();
    onboardingState.setChecklistHidden.mockReset();
    onboardingState.toggleChecklistItemCompleted.mockReset();
    onboardingState.checklistHidden = false;
    onboardingState.manualCompletedChecklistIds = [];
    authState.effectiveRole = 'OWNER';
    authState.barberias = [{ id: 'barberia_1', rol: 'OWNER', activa: true }];

    apiGetMock.mockImplementation((url: string) => {
      switch (url) {
        case '/dashboard':
          return Promise.resolve({ data: createDashboardResponse() });
        case '/productos':
          return Promise.resolve({ data: [] });
        case '/landing-config':
          return Promise.resolve({ data: { config: { landingEnabled: false, bookingEnabled: false } } });
        case '/public-booking-settings':
          return Promise.resolve({ data: {} });
        case '/account/users':
          return Promise.resolve({ data: { items: [{ id: 'membership_1' }] } });
        default:
          return Promise.resolve({ data: {} });
      }
    });
  });

  afterEach(() => {
    cleanup();
  });

  it('muestra el checklist post-onboarding para Owner con accesos directos a Turnos y Ventas', async () => {
    render(
      <MemoryRouter>
        <DashboardPage />
      </MemoryRouter>,
    );

    await waitFor(() => expect(screen.getByText('Siguientes pasos')).toBeTruthy());

    expect(screen.getByText('Tu cuenta ya está lista para operar')).toBeTruthy();
    const checklistLinks = screen.getAllByRole('link', { name: 'Ir al módulo' }).map((link) => link.getAttribute('href'));
    expect(checklistLinks).toContain('/app/turnos');
    expect(checklistLinks).toContain('/app/ventas');
    expect(screen.getByText('Configurar caja inicial')).toBeTruthy();
    expect(screen.getByText('No bloquea la operación.', { exact: false })).toBeTruthy();
  });

  it('no muestra el checklist para roles sin permiso', async () => {
    authState.effectiveRole = 'BARBERO';
    authState.barberias = [{ id: 'barberia_1', rol: 'BARBERO', activa: true }];

    render(
      <MemoryRouter>
        <DashboardPage />
      </MemoryRouter>,
    );

    await waitFor(() => expect(apiGetMock).toHaveBeenCalledWith('/dashboard'));
    expect(screen.queryByText('Siguientes pasos')).toBeNull();
  });

  it('no muestra el checklist en dashboard cuando está oculto para la cuenta', async () => {
    onboardingState.checklistHidden = true;

    render(
      <MemoryRouter>
        <DashboardPage />
      </MemoryRouter>,
    );

    await waitFor(() => expect(apiGetMock).toHaveBeenCalledWith('/dashboard'));
    expect(screen.queryByText('Siguientes pasos')).toBeNull();
  });

  it('mantiene disponible el completado manual del checklist', async () => {
    render(
      <MemoryRouter>
        <DashboardPage />
      </MemoryRouter>,
    );

    await waitFor(() => expect(screen.getByText('Invitar usuarios')).toBeTruthy());
    screen.getAllByRole('button', { name: 'Marcar como completado' })[0].click();
    expect(onboardingState.toggleChecklistItemCompleted).toHaveBeenCalled();
  });
});

describe('GettingStartedChecklist signal helpers', () => {
  it('no marca landing como completada con datos incompletos', () => {
    expect(isLandingConfigured({
      config: {
        landingEnabled: true,
        landingSlug: 'moreno',
        landingTitle: '',
      },
      branches: [],
    })).toBe(false);
  });

  it('no marca reservas públicas como completadas si no están activas', () => {
    expect(isPublicBookingConfigured({
      landingPayload: {
        config: {
          landingEnabled: true,
          bookingEnabled: false,
          bookingMode: 'CALENDAR_REQUEST',
        },
        branches: [{ acceptsPublicBookings: true }],
      },
      publicBookingPayload: {
        publicBookingAllowChooseBranch: true,
      },
    })).toBe(false);
  });
});