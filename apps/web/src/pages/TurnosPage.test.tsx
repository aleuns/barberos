// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TurnosPage } from './TurnosPage';
import { buildTurnosCreateResourceUrl } from '../lib/turnosReturn';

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

const { agendaState, navigateMock } = vi.hoisted(() => ({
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
  navigateMock: vi.fn(),
}));

const { mobileChromeState } = vi.hoisted(() => ({
  mobileChromeState: {
    latest: null as null | {
      actions?: unknown;
      filtersSheet?: {
        open?: boolean;
        activeCount?: number;
        onClear?: () => void;
      };
    },
  },
}));

vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual<typeof import('react-router-dom')>('react-router-dom');
  return {
    ...actual,
    useNavigate: () => navigateMock,
  };
});

vi.mock('../features/appointments/hooks/useAppointmentsBoard', () => ({
  useAppointmentsBoard: () => agendaState,
}));

vi.mock('../lib/auth', () => ({
  useAuth: () => ({
    sucursales: [{ id: 'sucursal_1', nombre: 'Sucursal Principal', activa: true }],
    activeSucursalId: 'sucursal_1',
    allSucursales: false,
    effectiveRole: 'OWNER',
  }),
}));

vi.mock('../shared/i18n/i18n', () => ({
  useI18n: () => ({
    t: (value: string) => value,
  }),
}));

vi.mock('../shared/mobile/MobileOperationalChromeContext', () => ({
  useMobileOperationalChrome: (config: unknown) => {
    mobileChromeState.latest = config as typeof mobileChromeState.latest;
  },
}));

vi.mock('../features/appointments/components/DayNavigator', () => ({
  DayNavigator: ({ date, onToday, onPrevDay, onNextDay }: { date: string; onToday: () => void; onPrevDay: () => void; onNextDay: () => void }) => (
    <div data-testid="day-navigator">
      <div>fecha:{date}</div>
      <button type="button" onClick={onPrevDay}>Día anterior</button>
      <button type="button" onClick={onToday}>Hoy</button>
      <button type="button" onClick={onNextDay}>Día siguiente</button>
    </div>
  ),
}));

vi.mock('../features/appointments/components/AppointmentsBoard', () => ({
  AppointmentsBoard: () => <div data-testid="appointments-board" />,
}));

vi.mock('../features/appointments/components/AppointmentDialog', () => ({
  AppointmentDialog: ({
    open,
    preset,
    initialClienteId,
    initialServicioId,
    onCreateCliente,
    onCreateServicio,
  }: {
    open: boolean;
    preset?: { fecha: string; horaInicio: string; horaFin: string; barberoId: string } | null;
    initialClienteId?: string | null;
    initialServicioId?: string | null;
    onCreateCliente?: (context: { fecha: string; horaInicio: string; horaFin: string; barberoId: string; servicioId: string }) => void;
    onCreateServicio?: (context: { fecha: string; horaInicio: string; horaFin: string; barberoId: string; clienteId: string }) => void;
  }) => open ? (
    <div data-testid="appointment-dialog">
      <div>inicio:{preset?.horaInicio ?? 'none'}</div>
      <div>cliente:{initialClienteId ?? 'none'}</div>
      <div>servicio:{initialServicioId ?? 'none'}</div>
      <button
        type="button"
        onClick={() => onCreateCliente?.({
          fecha: preset?.fecha ?? '',
          horaInicio: preset?.horaInicio ?? '',
          horaFin: preset?.horaFin ?? '',
          barberoId: preset?.barberoId ?? '',
          servicioId: initialServicioId ?? '',
        })}
      >
        nuevo cliente desde turno
      </button>
      <button
        type="button"
        onClick={() => onCreateServicio?.({
          fecha: preset?.fecha ?? '',
          horaInicio: preset?.horaInicio ?? '',
          horaFin: preset?.horaFin ?? '',
          barberoId: preset?.barberoId ?? '',
          clienteId: initialClienteId ?? '',
        })}
      >
        nuevo servicio desde turno
      </button>
    </div>
  ) : null,
}));

vi.mock('../features/appointments/components/AppointmentColorLegendDialog', () => ({
  AppointmentColorLegendDialog: () => null,
}));

function LocationProbe() {
  const location = useLocation();
  return <div data-testid="location-search">{location.search || 'empty'}</div>;
}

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

describe('TurnosPage', () => {
  const mockedNow = new realDate('2026-06-02T10:00:00.000Z');

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(mockedNow);
    stubMatchMedia(false);
    agendaState.selectedDate = '2026-06-01';
    agendaState.barberos = [createBarberoFixture()];
    agendaState.setSelectedDate.mockReset();
    navigateMock.mockReset();
    mobileChromeState.latest = null;
  });

  afterEach(() => {
    cleanup();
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

    expect(screen.getByText('Hoy no quedan horarios futuros disponibles, pero el día actual sigue visible para revisión.')).toBeTruthy();
    expect(agendaState.setSelectedDate).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Ir al próximo disponible' }));
    expect(agendaState.setSelectedDate).toHaveBeenCalledWith('2026-06-02');
  });

  it('el botón Hoy vuelve al día local actual y no a mañana', () => {
    const argentinaNow = new realDate('2026-06-08T15:57:00.000Z');
    vi.setSystemTime(argentinaNow);
    agendaState.selectedDate = '2026-06-09';
    agendaState.barberos = [createDailyAvailabilityBarberoFixture()];

    render(
      <MemoryRouter>
        <TurnosPage />
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Hoy' }));

    expect(agendaState.setSelectedDate).toHaveBeenCalledWith('2026-06-08');
  });

  it('permite volver al día actual desde mañana con Día anterior', () => {
    const argentinaNow = new realDate('2026-06-08T15:57:00.000Z');
    vi.setSystemTime(argentinaNow);
    agendaState.selectedDate = '2026-06-09';
    agendaState.barberos = [createDailyAvailabilityBarberoFixture()];

    render(
      <MemoryRouter>
        <TurnosPage />
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Día anterior' }));

    expect(agendaState.setSelectedDate).toHaveBeenCalledWith('2026-06-08');
  });

  it('mantiene visible el día actual aunque ya no queden slots futuros', () => {
    const argentinaNow = new realDate('2026-06-08T23:32:00.000Z');
    vi.setSystemTime(argentinaNow);
    agendaState.selectedDate = '2026-06-08';
    agendaState.barberos = [createDailyAvailabilityBarberoFixture()];

    render(
      <MemoryRouter>
        <TurnosPage />
      </MemoryRouter>,
    );

    expect(screen.getByText('fecha:2026-06-08')).toBeTruthy();
    expect(agendaState.setSelectedDate).not.toHaveBeenCalled();
  });

  it('en mobile no rompe el slice piloto y mantiene la agenda accesible', () => {
    stubMatchMedia(true);
    agendaState.selectedDate = '2026-06-08';
    agendaState.barberos = [createDailyAvailabilityBarberoFixture()];

    render(
      <MemoryRouter>
        <TurnosPage />
      </MemoryRouter>,
    );

    expect(screen.getByTestId('appointments-board')).toBeTruthy();
    expect(screen.getByText('Disponible')).toBeTruthy();
    expect(screen.queryByText('Estás viendo un día pasado. Te llevamos al próximo día disponible para crear tu primer turno.')).toBeNull();
    expect(mobileChromeState.latest?.filtersSheet?.activeCount).toBe(1);
    mobileChromeState.latest?.filtersSheet?.onClear?.();
    expect(agendaState.setSelectedDate).not.toHaveBeenCalled();
  });

  it('oculta la barra mobile de agenda mientras el dialogo de turno esta abierto', async () => {
    vi.useRealTimers();
    stubMatchMedia(true);
    agendaState.selectedDate = '2026-06-04';

    render(
      <MemoryRouter initialEntries={['/app/turnos?openNewAppointment=1&appointmentDate=2026-06-04&appointmentStart=10:00&appointmentEnd=10:30&appointmentBarberId=barbero_1']}>
        <TurnosPage />
      </MemoryRouter>,
    );

    expect(await screen.findByTestId('appointment-dialog')).toBeTruthy();
    expect(mobileChromeState.latest?.actions).toBeUndefined();
    expect(mobileChromeState.latest?.filtersSheet?.open).toBe(false);
  });

  it('reabre el modal desde query params, preselecciona entidades y limpia la URL', async () => {
    vi.useRealTimers();
    agendaState.selectedDate = '2026-06-03';

    render(
      <MemoryRouter initialEntries={['/app/turnos?openNewAppointment=1&createdClientId=cliente_9&createdServiceId=servicio_9&appointmentDate=2026-06-04&appointmentStart=10:00&appointmentEnd=11:00&appointmentBarberId=barbero_1']}>
        <TurnosPage />
        <LocationProbe />
      </MemoryRouter>,
    );

    expect(await screen.findByTestId('appointment-dialog')).toBeTruthy();
    expect(screen.getByText('inicio:10:00')).toBeTruthy();
    expect(screen.getByText('cliente:cliente_9')).toBeTruthy();
    expect(screen.getByText('servicio:servicio_9')).toBeTruthy();
    expect(agendaState.setSelectedDate).toHaveBeenCalledWith('2026-06-04');
    await waitFor(() => expect(screen.getByTestId('location-search').textContent).toBe('empty'));
  });

  it('navega a Clientes preservando el contexto minimo del turno', async () => {
    vi.useRealTimers();
    agendaState.selectedDate = '2026-06-04';

    render(
      <MemoryRouter initialEntries={['/app/turnos?openNewAppointment=1&appointmentDate=2026-06-04&appointmentStart=10:00&appointmentEnd=10:30&appointmentBarberId=barbero_1&selectedServiceId=servicio_1']}>
        <TurnosPage />
      </MemoryRouter>,
    );

    await screen.findByTestId('appointment-dialog');
    fireEvent.click(screen.getByRole('button', { name: 'nuevo cliente desde turno' }));

    expect(navigateMock).toHaveBeenCalledWith(buildTurnosCreateResourceUrl('/app/clientes', {
      fecha: '2026-06-04',
      horaInicio: '10:00',
      horaFin: '10:30',
      barberoId: 'barbero_1',
      selectedServiceId: 'servicio_1',
    }));
  });

  it('navega a Servicios preservando el cliente ya elegido', async () => {
    vi.useRealTimers();
    agendaState.selectedDate = '2026-06-04';

    render(
      <MemoryRouter initialEntries={['/app/turnos?openNewAppointment=1&appointmentDate=2026-06-04&appointmentStart=12:00&appointmentEnd=12:30&appointmentBarberId=barbero_1&selectedClientId=cliente_1']}>
        <TurnosPage />
      </MemoryRouter>,
    );

    await screen.findByTestId('appointment-dialog');
    fireEvent.click(screen.getByRole('button', { name: 'nuevo servicio desde turno' }));

    expect(navigateMock).toHaveBeenCalledWith(buildTurnosCreateResourceUrl('/app/servicios', {
      fecha: '2026-06-04',
      horaInicio: '12:00',
      horaFin: '12:30',
      barberoId: 'barbero_1',
      selectedClientId: 'cliente_1',
    }));
  });
});
