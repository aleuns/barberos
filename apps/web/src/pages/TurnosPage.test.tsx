// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TurnosPage } from './TurnosPage';

const realDate = Date;

const { agendaState } = vi.hoisted(() => ({
  agendaState: {
    activeBarberiaId: 'barberia_1',
    selectedDate: '2026-06-01',
    setSelectedDate: vi.fn(),
    turnos: [] as Array<unknown>,
    barberos: [{ id: 'barbero_1', nombre: 'Josefina', apellido: 'Moreno' }],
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
  });

  afterEach(() => {
    cleanup();
    agendaState.setSelectedDate.mockReset();
    vi.useRealTimers();
  });

  it('muestra la leyenda y el banner de primer uso cuando no hay turnos', () => {
    render(
      <MemoryRouter>
        <TurnosPage />
      </MemoryRouter>,
    );

    expect(screen.getByText('Disponible')).toBeTruthy();
    expect(screen.getByText('Ocupado')).toBeTruthy();
    expect(screen.getByText('Pendiente')).toBeTruthy();
    expect(screen.getByText('No disponible')).toBeTruthy();
    expect(screen.getByText('Estás viendo un día pasado. Te llevamos a hoy para crear tu primer turno.')).toBeTruthy();
    expect(agendaState.setSelectedDate).toHaveBeenCalledWith('2026-06-02');
  });

  it('abre la creación sugerida desde el CTA del banner', () => {
    render(
      <MemoryRouter>
        <TurnosPage />
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Ir a hoy' }));
    expect(agendaState.setSelectedDate).toHaveBeenCalledWith('2026-06-02');
  });
});