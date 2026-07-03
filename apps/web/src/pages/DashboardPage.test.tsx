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

function createAssistantMetricsResponse(overrides?: Partial<{
  conversationsStarted: number;
  bookingRequestsCreated: number;
  appointmentsConfirmed: number;
  handoffsRequested: number;
  noAvailabilityCount: number;
  botResolvedCount: number;
  lastActivityAt: string | null;
}>) {
  return {
    range: 'today',
    conversationsStarted: 0,
    bookingRequestsCreated: 0,
    appointmentsConfirmed: 0,
    handoffsRequested: 0,
    noAvailabilityCount: 0,
    botResolvedCount: 0,
    lastActivityAt: null,
    dailySeries: [{
      date: '2026-07-03',
      conversationsStarted: 0,
      bookingRequestsCreated: 0,
      appointmentsConfirmed: 0,
      handoffsRequested: 0,
      noAvailabilityCount: 0,
    }],
    ...overrides,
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
        case '/landing/assistant/metrics':
          return Promise.resolve({ data: createAssistantMetricsResponse() });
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

  it('renderiza el resumen compacto del asistente cuando hay actividad', async () => {
    apiGetMock.mockImplementation((url: string) => {
      if (url === '/dashboard') {
        return Promise.resolve({ data: createDashboardResponse() });
      }

      if (url === '/landing/assistant/metrics') {
        return Promise.resolve({ data: createAssistantMetricsResponse({
          conversationsStarted: 3,
          bookingRequestsCreated: 1,
          appointmentsConfirmed: 1,
          handoffsRequested: 1,
          lastActivityAt: '2026-07-03T10:42:00.000Z',
        }) });
      }

      return Promise.resolve({ data: {} });
    });

    render(
      <MemoryRouter>
        <DashboardPage />
      </MemoryRouter>,
    );

    await waitFor(() => expect(screen.getByText('Asistente de landing')).toBeTruthy());
    expect(screen.getByText('3 conversaciones · 1 solicitud · 1 turno')).toBeTruthy();
    expect(screen.getByText('1 requiere atención')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Ver conversaciones' }).getAttribute('href')).toContain('/app/conversaciones?channel=LANDING_ASSISTANT&tab=ATENCION');
    expect(screen.getByRole('link', { name: 'Ver reportes' }).getAttribute('href')).toContain('/app/reportes?module=assistant');
  });

  it('renderiza estado vacío del asistente cuando no hubo actividad hoy', async () => {
    render(
      <MemoryRouter>
        <DashboardPage />
      </MemoryRouter>,
    );

    await waitFor(() => expect(screen.getByText('Asistente de landing')).toBeTruthy());
    expect(screen.getByText('Sin actividad del asistente hoy.')).toBeTruthy();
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