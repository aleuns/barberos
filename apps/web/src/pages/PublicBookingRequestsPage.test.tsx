// @vitest-environment jsdom

declare const process: {
  env: Record<string, string | undefined>;
};

import React from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PublicBookingRequestsPage, formatLocalDateInput, formatLocalTimeInput } from './PublicBookingRequestsPage';

const { getMock, postMock, patchMock, setSelectedDateSpy, refreshAgendaSpy } = vi.hoisted(() => ({
  getMock: vi.fn(),
  postMock: vi.fn(),
  patchMock: vi.fn(),
  setSelectedDateSpy: vi.fn(),
  refreshAgendaSpy: vi.fn(),
}));

vi.mock('../lib/api', () => ({
  api: {
    get: (...args: unknown[]) => getMock(...args),
    post: (...args: unknown[]) => postMock(...args),
    patch: (...args: unknown[]) => patchMock(...args),
  },
}));

vi.mock('../lib/auth', () => ({
  useAuth: () => ({
    account: { businessName: 'BarberOS' },
    activeSucursalId: 'sucursal-1',
    allSucursales: false,
    impersonation: null,
    sucursales: [{ id: 'sucursal-1', nombre: 'Casa Matriz Recoleta', activa: true }],
    effectiveRole: 'OWNER',
  }),
}));

vi.mock('../lib/notifications', () => ({
  useNotifications: () => ({
    markEntityAsRead: vi.fn(),
  }),
}));

vi.mock('../lib/permissions', () => ({
  canAccessPermission: () => true,
}));

vi.mock('../features/appointments/components/AppointmentsBoard', () => ({
  AppointmentsBoard: ({ date }: { date: string }) => <div data-testid="appointments-board">agenda:{date}</div>,
}));

vi.mock('../features/appointments/hooks/useAppointmentsBoard', async () => {
  const ReactModule = await import('react');

  return {
    useAppointmentsBoard: () => {
      const [selectedDate, setSelectedDate] = ReactModule.useState('2026-05-20');

      return {
        activeBarberiaId: 'barberia-1',
        activeSucursalId: 'sucursal-1',
        selectedDate,
        setSelectedDate: (value: string) => {
          setSelectedDateSpy(value);
          setSelectedDate(value);
        },
        turnos: [],
        barberos: [{
          id: 'barbero-1',
          nombre: 'Luciano',
          apellido: 'Mena',
          telefono: '5493333333301',
          email: 'luciano@example.com',
          fotoUrl: null,
          colorCalendario: '#000000',
          porcentajeComision: 0,
          serviceIds: ['service-1'],
          availability: [],
        }],
        clientes: [],
        servicios: [{
          id: 'service-1',
          nombre: 'Corte clásico',
          precio: 12000,
          duracionMinutos: 30,
        }],
        loading: false,
        error: null,
        refresh: refreshAgendaSpy,
        saveTurno: vi.fn(),
        changeTurnoEstado: vi.fn(),
        markAtendido: vi.fn(),
        generateMovimiento: vi.fn(),
      };
    },
  };
});

const timezoneRequest = {
  id: 'request-1',
  customerName: 'Juan',
  customerPhone: '4534534',
  customerEmail: 'juan@example.com',
  requestedStartsAt: '2026-05-26T02:15:00.000Z',
  requestedEndsAt: '2026-05-26T02:45:00.000Z',
  message: 'Solicitud desde la landing',
  status: 'PENDING',
  barber: { id: 'barbero-1', nombre: 'Luciano', apellido: 'Mena' },
  service: { id: 'service-1', nombre: 'Corte clásico', duracionMinutos: 30, precio: 12000 },
  sucursal: { id: 'sucursal-1', nombre: 'Casa Matriz Recoleta' },
  customer: { id: 'cliente-1', nombre: 'Juan', apellido: 'Perez', telefono: '4534534', email: 'juan@example.com' },
  notification: null,
} as const;

describe('PublicBookingRequestsPage timezone handling', () => {
  const originalTimezone = process.env.TZ;

  beforeEach(() => {
    process.env.TZ = 'America/Argentina/Buenos_Aires';
    getMock.mockReset();
    postMock.mockReset();
    patchMock.mockReset();
    setSelectedDateSpy.mockReset();
    refreshAgendaSpy.mockReset();

    getMock.mockImplementation(async (url: string) => {
      if (url === '/public-booking-requests') {
        return { data: [timezoneRequest] };
      }

      if (url === `/public-booking-requests/${timezoneRequest.id}`) {
        return { data: timezoneRequest };
      }

      throw new Error(`Unexpected GET ${url}`);
    });

    postMock.mockResolvedValue({ data: { ok: true } });
    patchMock.mockResolvedValue({ data: timezoneRequest });
  });

  afterEach(() => {
    cleanup();
    process.env.TZ = originalTimezone;
  });

  it('keeps stored request date and time aligned across list, edit form and side agenda sync', async () => {
    const expectedListDate = '26/05/2026';
    const expectedListTime = '02:15';

    expect(formatLocalDateInput(timezoneRequest.requestedStartsAt)).toBe('2026-05-26');
    expect(formatLocalTimeInput(timezoneRequest.requestedStartsAt)).toBe('02:15');
    expect(formatLocalTimeInput(timezoneRequest.requestedEndsAt)).toBe('02:45');

    render(
      <MemoryRouter initialEntries={['/app/solicitudes']}>
        <PublicBookingRequestsPage />
      </MemoryRouter>,
    );

    await waitFor(() => expect(screen.queryByText('Juan')).not.toBeNull());
    const requestRow = screen.getByText('Juan').closest('button') as HTMLButtonElement;

    expect(screen.queryByText(expectedListDate)).not.toBeNull();
    expect(requestRow.textContent).toContain(expectedListTime);

    fireEvent.click(requestRow);

    await waitFor(() => expect(screen.queryByDisplayValue('2026-05-26')).not.toBeNull());
    expect(screen.queryByDisplayValue('02:15')).not.toBeNull();
    expect(screen.queryByDisplayValue('02:45')).not.toBeNull();
    expect(screen.queryByText(/Fecha sincronizada:/)).not.toBeNull();
    expect(screen.queryByText('2026-05-26')).not.toBeNull();
    await waitFor(() => expect(setSelectedDateSpy).toHaveBeenCalledWith('2026-05-26'));
    await waitFor(() => expect(screen.getByTestId('appointments-board').textContent).toContain('agenda:2026-05-26'));
  });

  it('keeps the approved request visible and refreshes the side agenda after creating the appointment', async () => {
    postMock.mockResolvedValue({ data: { ok: true, turnoId: 'turno-1' } });

    render(
      <MemoryRouter initialEntries={['/app/solicitudes']}>
        <PublicBookingRequestsPage />
      </MemoryRouter>,
    );

    await waitFor(() => expect(screen.queryByText('Juan')).not.toBeNull());
    fireEvent.click(screen.getByText('Juan').closest('button') as HTMLButtonElement);

    await waitFor(() => expect(screen.queryByRole('button', { name: 'Aprobar y crear turno' })).not.toBeNull());
    fireEvent.click(screen.getByRole('button', { name: 'Aprobar y crear turno' }));

    await waitFor(() => expect(postMock).toHaveBeenCalledWith(`/public-booking-requests/${timezoneRequest.id}/approve`, {}));
    await waitFor(() => expect(refreshAgendaSpy).toHaveBeenCalled());
    expect(screen.queryByText('Solicitud seleccionada')).not.toBeNull();
    expect(screen.queryByText('Aprobada')).not.toBeNull();
    expect(screen.queryByTestId('appointments-board')).not.toBeNull();
  });
});
