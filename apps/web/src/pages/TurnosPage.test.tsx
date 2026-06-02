// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TurnosPage } from './TurnosPage';

const realDate = Date;

function createBarberoFixture() {
  return {
    id: 'barbero_1',
    nombre: 'Josefina',
    apellido: 'Moreno',
    telefono: '2914239603',
    email: null,
    fotoUrl: null,
    colorCalendario: '#000000',
    porcentajeComision: 50,
    serviceIds: ['servicio_1'],
    availability: [{ dayOfWeek: 1, startTime: '08:00', endTime: '20:00' }],
  };
}

function createDailyAvailabilityBarberoFixture() {
  return {
    ...createBarberoFixture(),
    availability: Array.from({ length: 7 }, (_, dayOfWeek) => ({ dayOfWeek, startTime: '08:00', endTime: '20:00' })),
  };
}

const { agendaState } = vi.hoisted(() => ({
  agendaState: {
    activeBarberiaId: 'barberia_1',
    selectedDate: '2026-06-01',
    setSelectedDate: vi.fn(),
    turnos: [] as Array<unknown>,
    barberos: [createBarberoFixture()],
    clientes: [],
    servicios: [],
    loading: false,
    error: null,
    saveTurno: vi.fn(),
    markAtendido: vi.fn(),
    changeTurnoEstado: vi.fn(),
  },
}));

vi.mock('../features/appointments/hooks/useAppointmentsBoard', () => ({
  useAppointmentsBoard: () => agendaState,
}));

vi.mock('../lib/auth', () => ({
  useAuth: () => ({
    sucursales: [{ id: 'sucursal_1', nombre: 'Sucursal Principal', activa: true }],
    activeSucursalId: 'sucursal_1',
    allSucursales: false,
  }),
}));

vi.mock('../shared/i18n/i18n', () => ({
  useI18n: () => ({
    t: (value: string) => value,
  }),
}));

vi.mock('../features/appointments/components/DayNavigator', () => ({
  DayNavigator: () => <div data-testid="day-navigator" />,
}));

vi.mock('../features/appointments/components/AppointmentsBoard', () => ({
  AppointmentsBoard: () => <div data-testid="appointments-board" />,
}));

vi.mock('../features/appointments/components/AppointmentDialog', () => ({
  AppointmentDialog: ({ open, preset }: { open: boolean; preset?: { horaInicio: string } | null }) => open ? <div data-testid="appointment-dialog">dialog:{preset?.horaInicio ?? 'none'}</div> : null,
}));

vi.mock('../features/appointments/components/AppointmentColorLegendDialog', () => ({
  AppointmentColorLegendDialog: () => null,
}));

describe('TurnosPage', () => {
  const mockedNow = new realDate('2026-06-02T10:00:00.000Z');

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(mockedNow);
    agendaState.selectedDate = '2026-06-01';
    agendaState.barberos = [createBarberoFixture()];
  });

  afterEach(() => {
    cleanup();
    agendaState.setSelectedDate.mockReset();
    vi.useRealTimers();
  });

  it('muestra la leyenda y redirige al próximo día disponible cuando la fecha quedó en el pasado', () => {
    render(
      <MemoryRouter>
        <TurnosPage />
      </MemoryRouter>,
    );

    expect(screen.getByText('Disponible')).toBeTruthy();
    expect(screen.getByText('Ocupado')).toBeTruthy();
    expect(screen.getByText('Pendiente')).toBeTruthy();
    expect(screen.getByText('No disponible')).toBeTruthy();
    expect(screen.getByText('Estás viendo un día pasado. Te llevamos al próximo día disponible para crear tu primer turno.')).toBeTruthy();
    expect(agendaState.setSelectedDate).toHaveBeenCalledWith('2026-06-08');
  });

  it('redirecciona desde el CTA al próximo día disponible', () => {
    render(
      <MemoryRouter>
        <TurnosPage />
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Ir al próximo disponible' }));
    expect(agendaState.setSelectedDate).toHaveBeenCalledWith('2026-06-08');
  });

  it('salta al próximo día disponible cuando hoy ya no tiene horarios futuros', () => {
    const lateNight = new realDate('2026-06-01T23:32:00.000Z');
    vi.setSystemTime(lateNight);
    agendaState.selectedDate = '2026-06-01';
    agendaState.barberos = [createDailyAvailabilityBarberoFixture()];

    render(
      <MemoryRouter>
        <TurnosPage />
      </MemoryRouter>,
    );

    expect(screen.getByText('La agenda de hoy ya cerró. Te mostramos el próximo día disponible para crear tu primer turno.')).toBeTruthy();
    expect(agendaState.setSelectedDate).toHaveBeenCalledWith('2026-06-02');
  });
});