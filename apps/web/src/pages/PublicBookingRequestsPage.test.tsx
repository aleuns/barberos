// @vitest-environment jsdom

declare const process: {
  env: Record<string, string | undefined>;
};

import React from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PublicBookingRequestsPage, formatLocalDateInput, formatLocalTimeInput } from './PublicBookingRequestsPage';

const mobileState = vi.hoisted(() => ({ isMobileLayout: false }));

vi.mock('../shared/hooks/useIsMobileLayout', () => ({
  useIsMobileLayout: () => mobileState.isMobileLayout,
}));

vi.mock('../shared/mobile/MobileOperationalChromeContext', () => ({
  useMobileOperationalChrome: vi.fn(),
}));

const { getMock, postMock, patchMock, setSelectedDateSpy, refreshAgendaSpy, authState, agendaStore } = vi.hoisted(() => ({
  getMock: vi.fn(),
  postMock: vi.fn(),
  patchMock: vi.fn(),
  setSelectedDateSpy: vi.fn(),
  refreshAgendaSpy: vi.fn(),
  agendaStore: {
    turnosByKey: {} as Record<string, Array<Record<string, unknown>>>,
  },
  authState: {
    loading: false,
    activeBarberiaId: 'barberia-1',
    activeSucursalId: 'sucursal-1' as string | null,
    allSucursales: false,
  },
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
    activeBarberiaId: authState.activeBarberiaId,
    activeSucursalId: authState.activeSucursalId,
    allSucursales: authState.allSucursales,
    loading: authState.loading,
    impersonation: null,
    sucursales: [
      { id: 'sucursal-1', nombre: 'Casa Matriz Recoleta', activa: true },
      { id: 'sucursal-2', nombre: 'Sucursal Caballito', activa: true },
    ],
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
  AppointmentsBoard: ({ date, turnos, loading }: { date: string; turnos: Array<{ customerDisplayName?: string; cliente?: { nombre?: string; apellido?: string } }>; loading: boolean }) => (
    <div data-testid="appointments-board">
      agenda:{date}|loading:{String(loading)}|clientes:{turnos.map((turno) => turno.customerDisplayName ?? `${turno.cliente?.nombre ?? ''} ${turno.cliente?.apellido ?? ''}`.trim()).join(',')}
    </div>
  ),
}));

vi.mock('../features/appointments/hooks/useAppointmentsBoard', async () => {
  const ReactModule = await import('react');

  return {
    useAppointmentsBoard: (options?: { sucursalIdOverride?: string | null }) => {
      const [selectedDate, setSelectedDate] = ReactModule.useState('2026-05-20');
      const [, setRevision] = ReactModule.useState(0);
      const scopedSucursalId = options?.sucursalIdOverride ?? 'sucursal-1';
      const scopedBarberos = scopedSucursalId === 'sucursal-2'
        ? [{
            id: 'barbero-2',
            nombre: 'Mateo',
            apellido: 'Suarez',
            telefono: '5493333333302',
            email: 'mateo@example.com',
            fotoUrl: null,
            colorCalendario: '#000000',
            porcentajeComision: 0,
            serviceIds: ['service-1'],
            availability: [],
          }]
        : [{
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
          }];
      const turnos = agendaStore.turnosByKey[`${scopedSucursalId}:${selectedDate}`] ?? [];

      return {
        activeBarberiaId: 'barberia-1',
        activeSucursalId: scopedSucursalId,
        selectedDate,
        setSelectedDate: (value: string) => {
          setSelectedDateSpy(value);
          setSelectedDate(value);
        },
        turnos,
        barberos: scopedBarberos,
        clientes: [],
        servicios: [{
          id: 'service-1',
          nombre: 'Corte clásico',
          precio: 12000,
          duracionMinutos: 30,
        }],
        loading: false,
        error: null,
        refresh: async () => {
          refreshAgendaSpy();
          setRevision((value) => value + 1);
        },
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

const waitingWhatsappRequest = {
  id: 'request-waiting',
  publicRef: 'BF-WAIT-001',
  customerName: 'Camila',
  customerPhone: '+54 9 291 123 4567',
  customerEmail: 'camila@example.com',
  requestedStartsAt: '2026-05-27T14:00:00.000Z',
  requestedEndsAt: '2026-05-27T14:30:00.000Z',
  message: 'Solicitud desde la landing',
  status: 'WAITING_WHATSAPP_CONFIRMATION',
  barber: { id: 'barbero-2', nombre: 'Mateo', apellido: 'Suarez' },
  service: { id: 'service-1', nombre: 'Corte clásico', duracionMinutos: 30, precio: 12000 },
  sucursal: { id: 'sucursal-2', nombre: 'Sucursal Caballito' },
  customer: { id: 'cliente-2', nombre: 'Camila', apellido: 'Torres', telefono: '+54 9 291 123 4567', email: 'camila@example.com' },
  whatsappHandoffStatus: 'EXPIRED',
  notification: {
    whatsappUrl: 'https://wa.me/5492911234567?text=hola',
    emailUrl: null,
    subject: 'Solicitud de turno',
    messageText: 'Hola, te escribo por la solicitud BF-WAIT-001',
    portalUrl: null,
    replyToEmail: null,
    replyToConfigured: false,
  },
} as const;

const approvedRequest = {
  ...timezoneRequest,
  id: 'request-approved',
  customerName: 'Lucia',
  status: 'APPROVED',
} as const;

const approvedCustomerCancellationRequest = {
  ...approvedRequest,
  id: 'request-approved-customer-cancel',
  customerName: 'Josefina',
  customerCancelledAt: '2026-05-28T13:45:00.000Z',
} as const;

const reprogramPendingRequest = {
  ...approvedRequest,
  id: 'request-approved-change-pending',
  customerName: 'Ramon Gimenez',
  status: 'PENDING',
  approvedTurnoId: 'turno-ramon',
  customerChangeRequestedAt: '2026-05-29T16:30:00.000Z',
  customerChangeRequestMessage: 'Necesito correrlo para más tarde.',
} as const;

const linkedCustomerDifferentNameRequest = {
  ...approvedRequest,
  id: 'request-linked-customer-different-name',
  customerName: 'Ale',
  customer: {
    id: 'cliente-linked-1',
    nombre: 'Rodolfo',
    apellido: 'Moreno',
    telefono: '+54 9 291 123 4567',
    email: 'josefinamorenobolo@gmail.com',
  },
} as const;

const expiredRequest = {
  ...waitingWhatsappRequest,
  id: 'request-expired',
  customerName: 'Marta',
  status: 'EXPIRED',
} as const;

const activeLocalWhatsappRequest = {
  ...waitingWhatsappRequest,
  id: 'request-ruben-active-local',
  customerName: 'Ruben',
  requestedStartsAt: '2026-06-08T13:45:00.000Z',
  requestedEndsAt: '2026-06-08T14:15:00.000Z',
  sucursal: { id: 'sucursal-1', nombre: 'Casa Matriz Recoleta' },
  barber: { id: 'barbero-1', nombre: 'Luciano', apellido: 'Mena' },
} as const;

const expiredLocalWhatsappRequest = {
  ...waitingWhatsappRequest,
  id: 'request-ruben-expired-local',
  customerName: 'Ruben vencido',
  requestedStartsAt: '2026-06-08T12:30:00.000Z',
  requestedEndsAt: '2026-06-08T13:00:00.000Z',
  status: 'EXPIRED',
  sucursal: { id: 'sucursal-1', nombre: 'Casa Matriz Recoleta' },
  barber: { id: 'barbero-1', nombre: 'Luciano', apellido: 'Mena' },
} as const;

const rejectedRequest = {
  ...timezoneRequest,
  id: 'request-rejected',
  customerName: 'Rocio',
  status: 'REJECTED',
} as const;

const cancelledRequest = {
  ...waitingWhatsappRequest,
  id: 'request-cancelled',
  customerName: 'Carla',
  status: 'CANCELLED',
} as const;

let currentTimezoneRequestDetail: Record<string, unknown> = timezoneRequest;
let currentWaitingRequestDetail: Record<string, unknown> = waitingWhatsappRequest;

function createAgendaTurnoFixture(partial?: Partial<Record<string, unknown>>) {
  return {
    id: 'turno-1',
    fecha: '2026-06-08T00:00:00.000Z',
    horaInicio: '13:45',
    horaFin: '14:15',
    estado: 'CONFIRMADO',
    estadoAtencion: 'PENDIENTE',
    estadoCobro: 'PENDIENTE',
    precioEstimado: 12000,
    precioFinal: null,
    observaciones: null,
    movimientoCajaId: null,
    customerDisplayName: 'Ruben',
    linkedCustomerName: 'Ruben Landing',
    publicBookingRequest: { id: 'request-ruben-approved', customerName: 'Ruben' },
    cliente: {
      id: 'cliente-1',
      nombre: 'Ruben',
      apellido: 'Landing',
      telefono: '4534534',
      email: 'ruben@example.com',
    },
    barbero: {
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
    },
    servicio: { id: 'service-1', nombre: 'Corte clásico', precio: 12000, duracionMinutos: 30 },
    movimientoCaja: null,
    ...partial,
  };
}

describe('PublicBookingRequestsPage timezone handling', () => {
  const originalTimezone = process.env.TZ;

  beforeEach(() => {
    process.env.TZ = 'America/Argentina/Buenos_Aires';
    getMock.mockReset();
    postMock.mockReset();
    patchMock.mockReset();
    setSelectedDateSpy.mockReset();
    refreshAgendaSpy.mockReset();
    agendaStore.turnosByKey = {};
    currentTimezoneRequestDetail = timezoneRequest;
    authState.loading = false;
    authState.activeBarberiaId = 'barberia-1';
    authState.activeSucursalId = 'sucursal-1';
    authState.allSucursales = false;

    getMock.mockImplementation(async (url: string) => {
      if (url === '/public-booking-requests') {
        return { data: [timezoneRequest] };
      }

      if (url === `/public-booking-requests/${timezoneRequest.id}`) {
        return { data: currentTimezoneRequestDetail };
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

    await waitFor(() => expect(screen.queryByRole('heading', { name: 'Solicitud de Juan' })).not.toBeNull());
    expect(screen.queryByText('Agenda de Luciano Mena')).not.toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Editar solicitud' }));

    await waitFor(() => expect(screen.queryByDisplayValue('2026-05-26')).not.toBeNull());
    expect(screen.queryByDisplayValue('02:15')).not.toBeNull();
    expect(screen.queryByDisplayValue('02:45')).not.toBeNull();
    expect(screen.queryByText('2026-05-26')).not.toBeNull();
    await waitFor(() => expect(setSelectedDateSpy).toHaveBeenCalledWith('2026-05-26'));
    await waitFor(() => expect(screen.getByTestId('appointments-board').textContent).toContain('agenda:2026-05-26'));
  });

  it('usa intervalos de 15 minutos por defecto en la edición de solicitudes públicas', async () => {
    render(
      <MemoryRouter initialEntries={['/app/solicitudes']}>
        <PublicBookingRequestsPage />
      </MemoryRouter>,
    );

    await waitFor(() => expect(screen.queryByText('Juan')).not.toBeNull());
    fireEvent.click(screen.getByText('Juan').closest('button') as HTMLButtonElement);
    await waitFor(() => expect(screen.getByRole('button', { name: 'Editar solicitud' })).toBeTruthy());
    fireEvent.click(screen.getByRole('button', { name: 'Editar solicitud' }));

    const startSelect = await screen.findByLabelText('Desde');
    const optionValues = Array.from((startSelect as HTMLSelectElement).options).map((option) => option.value);

    expect(optionValues).toContain('02:15');
    expect(optionValues).toContain('02:30');
    expect(optionValues).not.toContain('02:16');
  });

  it('usa la grilla configurada del salón cuando la solicitud la expone', async () => {
    currentTimezoneRequestDetail = {
      ...timezoneRequest,
      appointmentGridIntervalMinutes: 30,
      requestedStartTimeLocal: '02:30',
      requestedEndTimeLocal: '03:00',
      requestedStartsAt: '2026-05-26T02:30:00.000Z',
      requestedEndsAt: '2026-05-26T03:00:00.000Z',
    };

    render(
      <MemoryRouter initialEntries={['/app/solicitudes']}>
        <PublicBookingRequestsPage />
      </MemoryRouter>,
    );

    await waitFor(() => expect(screen.queryByText('Juan')).not.toBeNull());
    fireEvent.click(screen.getByText('Juan').closest('button') as HTMLButtonElement);
    await waitFor(() => expect(screen.getByRole('button', { name: 'Editar solicitud' })).toBeTruthy());
    fireEvent.click(screen.getByRole('button', { name: 'Editar solicitud' }));

    const startSelect = await screen.findByLabelText('Desde');
    const optionValues = Array.from((startSelect as HTMLSelectElement).options).map((option) => option.value);

    expect(optionValues).toContain('02:30');
    expect(optionValues).not.toContain('02:15');
  });

  it('keeps the approved request visible and refreshes the side agenda after creating the appointment', async () => {
    agendaStore.turnosByKey['sucursal-1:2026-05-26'] = [];
    postMock.mockImplementation(async () => {
      currentTimezoneRequestDetail = {
        ...timezoneRequest,
        status: 'APPROVED',
      };
      agendaStore.turnosByKey['sucursal-1:2026-05-26'] = [createAgendaTurnoFixture({ id: 'turno-1', fecha: '2026-05-26T00:00:00.000Z', horaInicio: '02:15', horaFin: '02:45', customerDisplayName: 'Juan' })];
      return { data: { ok: true, turnoId: 'turno-1' } };
    });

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
    await waitFor(() => expect(screen.getByTestId('appointments-board').textContent).toContain('clientes:Juan'));
    expect(screen.queryByRole('heading', { name: 'Solicitud de Juan' })).not.toBeNull();
    expect(screen.queryByText('Aprobada')).not.toBeNull();
    expect(screen.queryByTestId('appointments-board')).not.toBeNull();
  });

  it('refreshes the embedded agenda after saving the request', async () => {
    agendaStore.turnosByKey['sucursal-1:2026-05-26'] = [createAgendaTurnoFixture({ id: 'turno-antes', fecha: '2026-05-26T00:00:00.000Z', horaInicio: '02:15', horaFin: '02:45', customerDisplayName: 'Juan' })];

    render(
      <MemoryRouter initialEntries={['/app/solicitudes']}>
        <PublicBookingRequestsPage />
      </MemoryRouter>,
    );

    await waitFor(() => expect(screen.queryByText('Juan')).not.toBeNull());
    fireEvent.click(screen.getByText('Juan').closest('button') as HTMLButtonElement);

    await waitFor(() => expect(screen.getByRole('button', { name: 'Editar solicitud' })).toBeTruthy());
    fireEvent.click(screen.getByRole('button', { name: 'Editar solicitud' }));

    await waitFor(() => expect(screen.queryByRole('button', { name: 'Guardar cambios' })).not.toBeNull());
    fireEvent.click(screen.getByRole('button', { name: 'Guardar cambios' }));

    await waitFor(() => expect(patchMock).toHaveBeenCalled());
    await waitFor(() => expect(refreshAgendaSpy).toHaveBeenCalled());
  });

  it('shows only the synchronized branch/day appointments and drops stale names from previous agenda state', async () => {
    agendaStore.turnosByKey['sucursal-1:2026-05-20'] = [createAgendaTurnoFixture({ id: 'turno-julian', customerDisplayName: 'Julian', cliente: { id: 'cliente-julian', nombre: 'Julian', apellido: 'Viejo' } })];
    agendaStore.turnosByKey['sucursal-1:2026-06-08'] = [createAgendaTurnoFixture({ id: 'turno-ruben', customerDisplayName: 'Ruben', cliente: { id: 'cliente-ruben', nombre: 'Ruben', apellido: 'Landing' } })];

    getMock.mockImplementation(async (url: string) => {
      if (url === '/public-booking-requests') {
        return { data: [activeLocalWhatsappRequest] };
      }

      if (url === `/public-booking-requests/${activeLocalWhatsappRequest.id}`) {
        return {
          data: {
            ...activeLocalWhatsappRequest,
            status: 'APPROVED',
            barber: { id: 'barbero-1', nombre: 'Luciano', apellido: 'Mena' },
          },
        };
      }

      throw new Error(`Unexpected GET ${url}`);
    });

    render(
      <MemoryRouter initialEntries={['/app/solicitudes']}>
        <PublicBookingRequestsPage />
      </MemoryRouter>,
    );

    await waitFor(() => expect(screen.queryByText('Ruben')).not.toBeNull());
    fireEvent.click(screen.getByText('Ruben').closest('button') as HTMLButtonElement);

    await waitFor(() => expect(setSelectedDateSpy).toHaveBeenCalledWith('2026-06-08'));
    await waitFor(() => expect(screen.getByTestId('appointments-board').textContent).toContain('clientes:Ruben'));
    expect(screen.getByTestId('appointments-board').textContent).not.toContain('Julian');
    expect(screen.getByTestId('appointments-board').textContent).not.toContain('Ale');
  });

  it('abre el detalle desde requestId aunque la solicitud aprobada no esté en la lista del filtro actual', async () => {
    getMock.mockImplementation(async (url: string) => {
      if (url === '/public-booking-requests') {
        return { data: [] };
      }

      if (url === `/public-booking-requests/${approvedRequest.id}`) {
        return { data: approvedRequest };
      }

      throw new Error(`Unexpected GET ${url}`);
    });

    render(
      <MemoryRouter initialEntries={[`/app/solicitudes?requestId=${approvedRequest.id}`]}>
        <PublicBookingRequestsPage />
      </MemoryRouter>,
    );

    await waitFor(() => expect(screen.queryByRole('heading', { name: 'Solicitud de Lucia' })).not.toBeNull());
    expect(screen.queryByText('Lucia')).not.toBeNull();
    expect(screen.queryByText('Aprobada')).not.toBeNull();
  });
});

describe('PublicBookingRequestsPage waiting WhatsApp workflow', () => {
  beforeEach(() => {
    cleanup();
    getMock.mockReset();
    postMock.mockReset();
    patchMock.mockReset();
    setSelectedDateSpy.mockReset();
    refreshAgendaSpy.mockReset();
    agendaStore.turnosByKey = {};
    authState.loading = false;
    authState.activeBarberiaId = 'barberia-1';
    authState.activeSucursalId = 'sucursal-1';
    authState.allSucursales = false;
    currentWaitingRequestDetail = waitingWhatsappRequest;

    getMock.mockImplementation(async (url: string, config?: { params?: { status?: string; sucursalId?: string } }) => {
      if (url === '/public-booking-requests') {
        const status = config?.params?.status;
        const sucursalId = config?.params?.sucursalId;

        if (status === 'ACTIVE') {
          if (sucursalId === 'sucursal-2') {
            return { data: [waitingWhatsappRequest] };
          }

          if (typeof sucursalId === 'undefined') {
            return { data: [timezoneRequest, waitingWhatsappRequest] };
          }

          return { data: [timezoneRequest] };
        }

        if (status === 'ALL' || typeof status === 'undefined') {
          if (sucursalId === 'sucursal-2') {
            return { data: [waitingWhatsappRequest, expiredRequest, cancelledRequest] };
          }

          if (typeof sucursalId === 'undefined') {
            return { data: [timezoneRequest, waitingWhatsappRequest, approvedRequest, expiredRequest, rejectedRequest, cancelledRequest] };
          }

          return { data: [timezoneRequest, approvedRequest, rejectedRequest] };
        }

        if (status === 'APPROVED') {
          return { data: sucursalId === 'sucursal-2' ? [] : [approvedRequest] };
        }

        if (status === 'EXPIRED') {
          return { data: sucursalId === 'sucursal-1' ? [] : [expiredRequest] };
        }

        if (status === 'REJECTED') {
          return { data: sucursalId === 'sucursal-2' ? [] : [rejectedRequest] };
        }

        if (status === 'CANCELLED') {
          return { data: sucursalId === 'sucursal-2' ? [cancelledRequest] : [] };
        }

        return { data: [] };
      }

      if (url === `/public-booking-requests/${waitingWhatsappRequest.id}`) {
        return { data: currentWaitingRequestDetail };
      }

      if (url === `/public-booking-requests/${timezoneRequest.id}`) {
        return { data: timezoneRequest };
      }

      if (url === `/public-booking-requests/${approvedRequest.id}`) {
        return { data: approvedRequest };
      }

      throw new Error(`Unexpected GET ${url}`);
    });

    postMock.mockResolvedValue({ data: { ok: true } });
    patchMock.mockResolvedValue({ data: waitingWhatsappRequest });
  });

  afterEach(() => {
    cleanup();
  });

  it('espera a resolver la sucursal activa y en la primera carga no mezcla solicitudes de otra sucursal', async () => {
    authState.loading = true;
    authState.activeSucursalId = null;

    const view = render(
      <MemoryRouter initialEntries={['/app/solicitudes']}>
        <PublicBookingRequestsPage />
      </MemoryRouter>,
    );

    await waitFor(() => expect(screen.queryByText('Cargando solicitudes...')).not.toBeNull());
    expect(getMock).not.toHaveBeenCalledWith('/public-booking-requests', expect.anything());

    authState.loading = false;
    authState.activeSucursalId = 'sucursal-2';
    view.rerender(
      <MemoryRouter initialEntries={['/app/solicitudes']}>
        <PublicBookingRequestsPage />
      </MemoryRouter>,
    );

    await waitFor(() => expect(getMock).toHaveBeenCalledWith('/public-booking-requests', { params: { status: 'ACTIVE', date: undefined, sucursalId: 'sucursal-2' } }));
    expect(screen.queryByText('Camila')).not.toBeNull();
    expect(screen.queryByText('Juan')).toBeNull();
  });

  it('muestra pendientes operativos sin separar Esperando WhatsApp como estado principal', async () => {
    authState.allSucursales = true;
    authState.activeSucursalId = null;

    render(
      <MemoryRouter initialEntries={['/app/solicitudes']}>
        <PublicBookingRequestsPage />
      </MemoryRouter>,
    );

    await waitFor(() => expect(getMock).toHaveBeenCalledWith('/public-booking-requests', { params: { status: 'ACTIVE', date: undefined, sucursalId: undefined } }));
    expect(screen.getAllByText('Pendiente').length).toBeGreaterThan(0);
    expect(screen.queryByText('Esperando WhatsApp')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Esperando WhatsApp' })).toBeNull();
    expect(screen.queryByText('WAITING_WHATSAPP_CONFIRMATION')).toBeNull();
    expect(screen.queryByText('Expirada')).toBeNull();
    expect(screen.queryByText('Marta')).toBeNull();
    expect(screen.queryByText('Carla')).toBeNull();
    expect(screen.queryByText('Lucia')).toBeNull();
    expect(screen.queryByText('Rocio')).toBeNull();
  });

  it('muestra una solicitud Esperando WhatsApp futura local en Pendientes y la deja fuera de Expiradas', async () => {
    getMock.mockImplementation(async (url: string, config?: { params?: { status?: string; sucursalId?: string } }) => {
      if (url !== '/public-booking-requests') {
        throw new Error(`Unexpected GET ${url}`);
      }

      if (config?.params?.status === 'ACTIVE') {
        return { data: [activeLocalWhatsappRequest] };
      }

      if (config?.params?.status === 'EXPIRED') {
        return { data: [] };
      }

      if (typeof config?.params?.status === 'undefined') {
        return { data: [activeLocalWhatsappRequest] };
      }

      return { data: [] };
    });

    authState.activeSucursalId = 'sucursal-1';
    authState.allSucursales = false;

    render(
      <MemoryRouter initialEntries={['/app/solicitudes']}>
        <PublicBookingRequestsPage />
      </MemoryRouter>,
    );

    await waitFor(() => expect(screen.queryByText('Ruben')).not.toBeNull());
    expect(screen.getAllByText('Pendiente').length).toBeGreaterThan(0);

    fireEvent.click(screen.getByRole('button', { name: 'Expiradas' }));
    await waitFor(() => expect(getMock).toHaveBeenCalledWith('/public-booking-requests', { params: { status: 'EXPIRED', date: undefined, sucursalId: 'sucursal-1' } }));
    expect(screen.queryByText('Ruben')).toBeNull();
  });

  it('muestra una solicitud vencida local en Expiradas y la excluye de Pendientes, mientras Todas mantiene ambas', async () => {
    getMock.mockImplementation(async (url: string, config?: { params?: { status?: string; sucursalId?: string } }) => {
      if (url !== '/public-booking-requests') {
        throw new Error(`Unexpected GET ${url}`);
      }

      if (config?.params?.status === 'ACTIVE') {
        return { data: [activeLocalWhatsappRequest] };
      }

      if (config?.params?.status === 'EXPIRED') {
        return { data: [expiredLocalWhatsappRequest] };
      }

      if (typeof config?.params?.status === 'undefined') {
        return { data: [activeLocalWhatsappRequest, expiredLocalWhatsappRequest] };
      }

      return { data: [] };
    });

    authState.activeSucursalId = 'sucursal-1';
    authState.allSucursales = false;

    render(
      <MemoryRouter initialEntries={['/app/solicitudes']}>
        <PublicBookingRequestsPage />
      </MemoryRouter>,
    );

    await waitFor(() => expect(screen.queryByText('Ruben')).not.toBeNull());
    expect(screen.queryByText('Ruben vencido')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Expiradas' }));
    await waitFor(() => expect(screen.queryByText('Ruben vencido')).not.toBeNull());
    expect(screen.queryByText('Ruben')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Todas' }));
    await waitFor(() => expect(getMock).toHaveBeenCalledWith('/public-booking-requests', { params: { status: undefined, date: undefined, sucursalId: 'sucursal-1' } }));
    expect(screen.queryByText('Ruben')).not.toBeNull();
    expect(screen.queryByText('Ruben vencido')).not.toBeNull();
  });

  it('todas respeta la sucursal activa y sólo mezcla sucursales cuando arriba está seleccionado Todas', async () => {
    authState.activeSucursalId = 'sucursal-2';

    const view = render(
      <MemoryRouter initialEntries={['/app/solicitudes']}>
        <PublicBookingRequestsPage />
      </MemoryRouter>,
    );

    await waitFor(() => expect(screen.queryByText('Camila')).not.toBeNull());
    fireEvent.click(screen.getByRole('button', { name: 'Todas' }));
    await waitFor(() => expect(getMock).toHaveBeenCalledWith('/public-booking-requests', { params: { status: undefined, date: undefined, sucursalId: 'sucursal-2' } }));
    expect(screen.queryByText('Camila')).not.toBeNull();
    expect(screen.queryByText('Marta')).not.toBeNull();
    expect(screen.queryByText('Juan')).toBeNull();

    authState.allSucursales = true;
    authState.activeSucursalId = null;
    view.rerender(
      <MemoryRouter initialEntries={['/app/solicitudes']}>
        <PublicBookingRequestsPage />
      </MemoryRouter>,
    );

    await waitFor(() => expect(getMock).toHaveBeenCalledWith('/public-booking-requests', { params: { status: undefined, date: undefined, sucursalId: undefined } }));
    await waitFor(() => expect(screen.queryByText('Camila')).not.toBeNull());
    expect(screen.queryByText('Juan')).not.toBeNull();
  });

  it('al abrir una solicitud desde Todas mantiene la sucursal propia del detalle y no pierde profesional al cambiar el contexto superior', async () => {
    authState.allSucursales = true;
    authState.activeSucursalId = null;

    const view = render(
      <MemoryRouter initialEntries={['/app/solicitudes']}>
        <PublicBookingRequestsPage />
      </MemoryRouter>,
    );

    await waitFor(() => expect(getMock).toHaveBeenCalledWith('/public-booking-requests', { params: { status: 'ACTIVE', date: undefined, sucursalId: undefined } }));
    fireEvent.click(screen.getByText('Camila').closest('button') as HTMLButtonElement);

    await waitFor(() => expect(screen.queryByRole('heading', { name: 'Solicitud de Camila' })).not.toBeNull());
    expect(screen.queryAllByText('Pendiente').length).toBeGreaterThan(0);
    expect(screen.queryAllByText('Sucursal Caballito').length).toBeGreaterThan(0);
    expect(screen.queryByText('Comunicación')).not.toBeNull();
    expect(screen.queryByText('WhatsApp:')).not.toBeNull();
    expect(screen.queryByText('Reservas públicas')).toBeNull();
    expect(screen.queryByText('Solicitudes publicas')).toBeNull();
    expect(screen.queryByText('Sucursal activa')).toBeNull();
    expect((screen.getByRole('button', { name: 'Aprobar y crear turno' }) as HTMLButtonElement).disabled).toBe(false);
    expect(screen.queryByRole('button', { name: 'Copiar resumen' })).not.toBeNull();
    expect(screen.queryByText('WAITING_WHATSAPP_CONFIRMATION')).toBeNull();

    authState.allSucursales = false;
    authState.activeSucursalId = 'sucursal-1';
    view.rerender(
      <MemoryRouter initialEntries={['/app/solicitudes?requestId=request-waiting']}>
        <PublicBookingRequestsPage />
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Editar solicitud' }));
    await waitFor(() => expect((screen.getByLabelText('Profesional') as HTMLSelectElement).value).toBe('barbero-2'));
    expect(screen.queryAllByText('Sucursal Caballito').length).toBeGreaterThan(0);
  });

  it('muestra una solicitud con pedido de reprogramación como pendiente y la deja en pendientes', async () => {
    getMock.mockImplementation(async (url: string, config?: { params?: { status?: string; sucursalId?: string } }) => {
      if (url === '/public-booking-requests') {
        if (config?.params?.status === 'ACTIVE') {
          return { data: [reprogramPendingRequest] };
        }

        return { data: [] };
      }

      if (url === `/public-booking-requests/${reprogramPendingRequest.id}`) {
        return { data: reprogramPendingRequest };
      }

      throw new Error(`Unexpected GET ${url}`);
    });

    render(
      <MemoryRouter initialEntries={['/app/solicitudes']}>
        <PublicBookingRequestsPage />
      </MemoryRouter>,
    );

    await waitFor(() => expect(screen.queryByText('Ramon Gimenez')).not.toBeNull());
    expect(screen.getByRole('heading', { name: 'Solicitudes pendientes' })).toBeTruthy();
    expect(screen.getAllByText('Pendiente').length).toBeGreaterThan(0);
    expect(screen.getByText('Pidió reprogramar')).toBeTruthy();

    fireEvent.click(screen.getByText('Ramon Gimenez').closest('button') as HTMLButtonElement);

    await waitFor(() => expect(screen.queryByText('El cliente pidió reprogramar desde el portal.')).not.toBeNull());
    expect(screen.queryByText('Registrado el 29/05/2026 16:30.')).not.toBeNull();
    expect(screen.getByRole('button', { name: 'Editar solicitud' })).toBeTruthy();
  });

  it('al seleccionar una solicitud de otra sucursal y profesional sincroniza la agenda derecha a ese contexto', async () => {
    agendaStore.turnosByKey['sucursal-1:2026-05-20'] = [createAgendaTurnoFixture({ id: 'turno-anterior', customerDisplayName: 'Julian', cliente: { id: 'cliente-julian', nombre: 'Julian', apellido: 'Anterior' } })];
    agendaStore.turnosByKey['sucursal-2:2026-05-27'] = [createAgendaTurnoFixture({
      id: 'turno-camila',
      fecha: '2026-05-27T00:00:00.000Z',
      horaInicio: '14:00',
      horaFin: '14:30',
      customerDisplayName: 'Camila',
      cliente: { id: 'cliente-camila', nombre: 'Camila', apellido: 'Torres' },
      barbero: {
        id: 'barbero-2',
        nombre: 'Mateo',
        apellido: 'Suarez',
        telefono: '5493333333302',
        email: 'mateo@example.com',
        fotoUrl: null,
        colorCalendario: '#000000',
        porcentajeComision: 0,
        serviceIds: ['service-1'],
        availability: [],
      },
    })];

    authState.allSucursales = true;
    authState.activeSucursalId = null;

    render(
      <MemoryRouter initialEntries={['/app/solicitudes']}>
        <PublicBookingRequestsPage />
      </MemoryRouter>,
    );

    await waitFor(() => expect(screen.queryByText('Camila')).not.toBeNull());
    fireEvent.click(screen.getByText('Camila').closest('button') as HTMLButtonElement);

    await waitFor(() => expect(setSelectedDateSpy).toHaveBeenCalledWith('2026-05-27'));
    await waitFor(() => expect(refreshAgendaSpy).toHaveBeenCalled());
    await waitFor(() => expect(screen.getByTestId('appointments-board').textContent).toContain('agenda:2026-05-27'));
    expect(screen.getByTestId('appointments-board').textContent).toContain('clientes:Camila');
    expect(screen.getByTestId('appointments-board').textContent).not.toContain('Julian');
  });

  it('permite aprobar una solicitud waiting WhatsApp con handoff WAITING y muestra el turno real en la agenda derecha', async () => {
    const waitingPendingRequest = {
      ...waitingWhatsappRequest,
      whatsappHandoffStatus: 'WAITING',
      requestedStartsAt: '2026-06-09T10:30:00.000Z',
      requestedEndsAt: '2026-06-09T11:00:00.000Z',
      customerName: 'Esteban',
    } as const;

    currentWaitingRequestDetail = waitingPendingRequest;
    agendaStore.turnosByKey['sucursal-2:2026-06-09'] = [];

    getMock.mockImplementation(async (url: string, config?: { params?: { status?: string; sucursalId?: string } }) => {
      if (url === '/public-booking-requests') {
        if (config?.params?.status === 'ACTIVE') {
          return { data: [waitingPendingRequest] };
        }

        return { data: [] };
      }

      if (url === `/public-booking-requests/${waitingWhatsappRequest.id}`) {
        return { data: currentWaitingRequestDetail };
      }

      throw new Error(`Unexpected GET ${url}`);
    });

    postMock.mockImplementation(async (url: string) => {
      if (url === `/public-booking-requests/${waitingWhatsappRequest.id}/approve`) {
        currentWaitingRequestDetail = {
          ...waitingPendingRequest,
          status: 'APPROVED',
          approvedTurnoId: 'turno-esteban',
        };
        agendaStore.turnosByKey['sucursal-2:2026-06-09'] = [createAgendaTurnoFixture({
          id: 'turno-esteban',
          fecha: '2026-06-09T00:00:00.000Z',
          horaInicio: '10:30',
          horaFin: '11:00',
          customerDisplayName: 'Esteban',
          cliente: { id: 'cliente-esteban', nombre: 'Esteban', apellido: 'Landing' },
          publicBookingRequest: { id: waitingPendingRequest.id, customerName: 'Esteban' },
          barbero: {
            id: 'barbero-2',
            nombre: 'Mateo',
            apellido: 'Suarez',
            telefono: '5493333333302',
            email: 'mateo@example.com',
            fotoUrl: null,
            colorCalendario: '#000000',
            porcentajeComision: 0,
            serviceIds: ['service-1'],
            availability: [],
          },
        })];

        return {
          data: {
            ok: true,
            turnoId: 'turno-esteban',
            turnSave: {
              success: true,
              message: 'La solicitud fue aprobada y el turno se guardó correctamente.',
            },
          },
        };
      }

      return { data: { ok: true } };
    });

    authState.activeSucursalId = 'sucursal-2';
    authState.allSucursales = false;

    render(
      <MemoryRouter initialEntries={['/app/solicitudes']}>
        <PublicBookingRequestsPage />
      </MemoryRouter>,
    );

    await waitFor(() => expect(screen.queryByText('Esteban')).not.toBeNull());
    fireEvent.click(screen.getByText('Esteban').closest('button') as HTMLButtonElement);

    await waitFor(() => expect(screen.queryByRole('button', { name: 'Aprobar y crear turno' })).not.toBeNull());
    fireEvent.click(screen.getByRole('button', { name: 'Aprobar y crear turno' }));

    await waitFor(() => expect(postMock).toHaveBeenCalledWith(`/public-booking-requests/${waitingWhatsappRequest.id}/approve`, {}));
    await waitFor(() => expect(refreshAgendaSpy).toHaveBeenCalled());
    await waitFor(() => expect(screen.getByTestId('appointments-board').textContent).toContain('agenda:2026-06-09'));
    expect(screen.getByTestId('appointments-board').textContent).toContain('clientes:Esteban');
    expect(screen.queryByText('Aprobada')).not.toBeNull();
  });

  it('muestra cuando el cliente pidió cancelar una solicitud que sigue aprobada', async () => {
    getMock.mockImplementation(async (url: string, config?: { params?: { status?: string; sucursalId?: string } }) => {
      if (url === '/public-booking-requests') {
        if (config?.params?.status === 'APPROVED') {
          return { data: [approvedCustomerCancellationRequest] };
        }

        return { data: [] };
      }

      if (url === `/public-booking-requests/${approvedCustomerCancellationRequest.id}`) {
        return { data: approvedCustomerCancellationRequest };
      }

      throw new Error(`Unexpected GET ${url}`);
    });

    render(
      <MemoryRouter initialEntries={['/app/solicitudes']}>
        <PublicBookingRequestsPage />
      </MemoryRouter>,
    );

    fireEvent.click(await screen.findByRole('button', { name: 'Aprobadas' }));
    expect(screen.getByRole('heading', { name: 'Solicitudes aprobadas' })).toBeTruthy();

    await waitFor(() => expect(screen.queryByText('Josefina')).not.toBeNull());
    expect(screen.getAllByText('Cliente pidió cancelación').length).toBeGreaterThan(0);

    fireEvent.click(screen.getByText('Josefina').closest('button') as HTMLButtonElement);

    await waitFor(() => expect(screen.queryByText('El cliente pidió cancelar desde el portal.')).not.toBeNull());
    expect(screen.queryByText('Registrado el 28/05/2026 13:45.')).not.toBeNull();
  });

  it('muestra customerName como principal y el cliente vinculado como dato secundario cuando difieren', async () => {
    getMock.mockImplementation(async (url: string, config?: { params?: { status?: string; sucursalId?: string } }) => {
      if (url === '/public-booking-requests') {
        if (config?.params?.status === 'APPROVED') {
          return { data: [linkedCustomerDifferentNameRequest] };
        }

        return { data: [] };
      }

      if (url === `/public-booking-requests/${linkedCustomerDifferentNameRequest.id}`) {
        return { data: linkedCustomerDifferentNameRequest };
      }

      throw new Error(`Unexpected GET ${url}`);
    });

    render(
      <MemoryRouter initialEntries={['/app/solicitudes']}>
        <PublicBookingRequestsPage />
      </MemoryRouter>,
    );

    fireEvent.click(await screen.findByRole('button', { name: 'Aprobadas' }));

    await waitFor(() => expect(screen.queryByText('Ale')).not.toBeNull());
    expect(screen.queryByText('Rodolfo Moreno')).toBeNull();

    fireEvent.click(screen.getByText('Ale').closest('button') as HTMLButtonElement);
    fireEvent.click(await screen.findByRole('button', { name: 'Editar solicitud' }));

    await waitFor(() => expect(screen.queryByDisplayValue('Ale')).not.toBeNull());
    expect(screen.queryByText(/Cliente vinculado/)).not.toBeNull();
    expect(screen.queryByText(/Rodolfo Moreno/)).not.toBeNull();
  });
});

describe('PublicBookingRequestsPage mobile layout', () => {
  beforeEach(() => {
    mobileState.isMobileLayout = true;
    getMock.mockReset();
    postMock.mockReset();
    patchMock.mockReset();
    authState.loading = false;
    authState.activeBarberiaId = 'barberia-1';
    authState.activeSucursalId = 'sucursal-1';
    authState.allSucursales = false;
    agendaStore.turnosByKey = {};

    getMock.mockImplementation(async (url: string) => {
      if (url === '/public-booking-requests') {
        return { data: [timezoneRequest] };
      }
      if (url === `/public-booking-requests/${timezoneRequest.id}`) {
        return { data: timezoneRequest };
      }
      throw new Error(`Unexpected GET ${url}`);
    });
    postMock.mockResolvedValue({ data: { ok: true, turnoId: 'turno-mobile-1' } });
    patchMock.mockResolvedValue({ data: timezoneRequest });
  });

  afterEach(() => {
    mobileState.isMobileLayout = false;
    cleanup();
  });

  it('muestra MobileEditActionBar con botones Editar y Aprobar al seleccionar una solicitud pendiente', async () => {
    render(
      <MemoryRouter initialEntries={['/app/solicitudes']}>
        <PublicBookingRequestsPage />
      </MemoryRouter>,
    );

    await waitFor(() => expect(screen.queryByText('Juan')).not.toBeNull());
    fireEvent.click(screen.getByText('Juan').closest('button') as HTMLButtonElement);

    await waitFor(() => expect(screen.queryByRole('heading', { name: 'Solicitud de Juan' })).not.toBeNull());
    expect(screen.getByRole('button', { name: 'Editar' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Aprobar' })).toBeTruthy();
  });

  it('el botón secundario Editar activa el modo edición y cambia las etiquetas del MobileEditActionBar', async () => {
    render(
      <MemoryRouter initialEntries={['/app/solicitudes']}>
        <PublicBookingRequestsPage />
      </MemoryRouter>,
    );

    await waitFor(() => expect(screen.queryByText('Juan')).not.toBeNull());
    fireEvent.click(screen.getByText('Juan').closest('button') as HTMLButtonElement);

    await waitFor(() => expect(screen.getByRole('button', { name: 'Editar' })).toBeTruthy());
    fireEvent.click(screen.getByRole('button', { name: 'Editar' }));

    await waitFor(() => expect(screen.getByRole('button', { name: 'Guardar' })).toBeTruthy());
    expect(screen.getByRole('button', { name: 'Cerrar' })).toBeTruthy();
  });

  it('el botón primario Aprobar dispara el flujo de aprobación', async () => {
    render(
      <MemoryRouter initialEntries={['/app/solicitudes']}>
        <PublicBookingRequestsPage />
      </MemoryRouter>,
    );

    await waitFor(() => expect(screen.queryByText('Juan')).not.toBeNull());
    fireEvent.click(screen.getByText('Juan').closest('button') as HTMLButtonElement);

    await waitFor(() => expect(screen.getByRole('button', { name: 'Aprobar' })).toBeTruthy());
    fireEvent.click(screen.getByRole('button', { name: 'Aprobar' }));

    await waitFor(() => expect(postMock).toHaveBeenCalledWith(`/public-booking-requests/${timezoneRequest.id}/approve`, {}));
  });
});
