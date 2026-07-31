// @vitest-environment jsdom

import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ReportesPage } from './ReportesPage';

const { apiGetMock, authState } = vi.hoisted(() => ({
  apiGetMock: vi.fn(),
  authState: {
    barberias: [{ id: 'barberia_1', rol: 'OWNER', activa: true }],
    activeBarberiaId: 'barberia_1',
    sucursales: [{ id: 'sucursal_1', nombre: 'Sucursal Principal', activa: true }],
    activeSucursalId: 'sucursal_1',
    allSucursales: false,
    user: { platformRole: 'USER' },
    isPlatformSuperadmin: false,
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

function createReportsPreview() {
  return {
    ingresosPorDia: [],
    ingresosPorBarbero: [],
    serviciosMasVendidos: [],
    productosMasVendidos: [],
    stockBajo: [],
    ticketPromedio: { promedio: 0, cantidadVentas: 0, totalVentas: 0 },
    mediosPago: [],
    cuentaCorriente: { ventasPendientes: 0, montoPendiente: 0, clientesConSaldo: 0, saldoClientes: 0 },
    caja: { ingresosDia: 0, egresosDia: 0, cajaDelDia: 0, ingresosMes: 0, egresosMes: 0, saldoMensual: 0 },
    egresosPorCategoria: [],
    turnosAtendidosPorBarbero: [],
    clientesNuevosPorDia: [],
    clientesFrecuentes: [],
    movimientosInventario: [],
    comprasPendientes: [],
    proveedores: [],
    cierresOperativos: [],
    diferenciasOperativas: [],
    sucursalesComparativo: [],
  };
}

function createAssistantMetrics(overrides?: Partial<{
  conversationsStarted: number;
  bookingRequestsCreated: number;
  appointmentsConfirmed: number;
  handoffsRequested: number;
  noAvailabilityCount: number;
  botResolvedCount: number;
  lastActivityAt: string | null;
}>) {
  return {
    range: '30d',
    conversationsStarted: 4,
    bookingRequestsCreated: 2,
    appointmentsConfirmed: 1,
    handoffsRequested: 1,
    noAvailabilityCount: 1,
    botResolvedCount: 2,
    lastActivityAt: '2026-07-03T10:42:00.000Z',
    dailySeries: [],
    ...overrides,
  };
}

describe('ReportesPage', () => {
  beforeEach(() => {
    apiGetMock.mockReset();
    apiGetMock.mockImplementation((url: string, options?: { params?: Record<string, unknown> }) => {
      if (url === '/reportes/resumen') {
        return Promise.resolve({ data: createReportsPreview() });
      }

      if (url === '/landing/assistant/metrics') {
        return Promise.resolve({ data: { ...createAssistantMetrics(), range: options?.params?.range ?? '30d' } });
      }

      return Promise.resolve({ data: {} });
    });
  });

  it('muestra el tab Asistente con cards compactas y copy no técnico', async () => {
    render(
      <MemoryRouter initialEntries={['/app/reportes?module=assistant']}>
        <ReportesPage />
      </MemoryRouter>,
    );

    expect(await screen.findByRole('button', { name: 'Asistente' })).toBeTruthy();
    expect(screen.getAllByText('Conversaciones').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Solicitudes').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Turnos').length).toBeGreaterThan(0);
    expect(screen.getByText('Derivadas al negocio')).toBeTruthy();
    expect(screen.getAllByText('Sin disponibilidad').length).toBeGreaterThan(0);
    expect(screen.getByText('Conversión')).toBeTruthy();
    expect(screen.queryByText(/metadataJson/i)).toBeNull();
  });

  it('convierte el filtro de período en range del endpoint del asistente', async () => {
    render(
      <MemoryRouter initialEntries={['/app/reportes?module=assistant']}>
        <ReportesPage />
      </MemoryRouter>,
    );

    await waitFor(() => expect(apiGetMock).toHaveBeenCalledWith('/landing/assistant/metrics', { params: { range: '30d' } }));
    fireEvent.change(screen.getAllByRole('combobox')[0], { target: { value: 'week' } });
    await waitFor(() => expect(apiGetMock).toHaveBeenCalledWith('/landing/assistant/metrics', { params: { range: '7d' } }));
  });

  it('muestra Sin datos cuando no hay actividad del asistente', async () => {
    apiGetMock.mockImplementation((url: string, options?: { params?: Record<string, unknown> }) => {
      if (url === '/reportes/resumen') {
        return Promise.resolve({ data: createReportsPreview() });
      }

      if (url === '/landing/assistant/metrics') {
        return Promise.resolve({ data: { ...createAssistantMetrics({
          conversationsStarted: 0,
          bookingRequestsCreated: 0,
          appointmentsConfirmed: 0,
          handoffsRequested: 0,
          noAvailabilityCount: 0,
          lastActivityAt: null,
        }), range: options?.params?.range ?? '30d' } });
      }

      return Promise.resolve({ data: {} });
    });

    render(
      <MemoryRouter initialEntries={['/app/reportes?module=assistant']}>
        <ReportesPage />
      </MemoryRouter>,
    );

    expect(await screen.findByText('Sin datos del asistente para el período seleccionado.')).toBeTruthy();
    expect(screen.getAllByText('Sin datos').length).toBeGreaterThan(0);
  });
});