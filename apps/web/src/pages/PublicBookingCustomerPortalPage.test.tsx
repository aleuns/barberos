// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PublicBookingCustomerPortalPage } from './PublicBookingCustomerPortalPage';

const { apiGetMock, apiPostMock } = vi.hoisted(() => ({
  apiGetMock: vi.fn(),
  apiPostMock: vi.fn(),
}));

vi.mock('../lib/api', () => ({
  api: {
    get: apiGetMock,
    post: apiPostMock,
  },
  resolveAssetUrl: (value: string) => value,
}));

const basePortalResponse = {
  brand: {
    businessName: 'Barbería Norte',
    logoUrl: 'https://cdn.barberianorte.test/logo.png',
    primaryColor: '#9a5a2b',
    subtitle: 'Turnos y cuidado personal',
    publicSlug: 'barberia-norte',
    publicAddress: 'Av. Siempreviva 742, Bahía Blanca',
  },
  booking: {
    requestId: 'req_1',
    status: 'PENDING',
    customer: {
      name: 'Valentina Rojas',
      phone: '5491166667777',
      email: 'valentina@example.com',
    },
    branch: {
      id: 'sucursal_1',
      name: 'Sucursal Centro',
    },
    service: {
      id: 'servicio_1',
      name: 'Corte clásico',
      durationMinutes: 30,
      price: 12000,
    },
    professional: {
      id: 'barbero_1',
      displayName: 'Lucia Perez',
    },
    requestedSlot: {
      startsAt: '2026-05-21T10:00:00.000Z',
      endsAt: '2026-05-21T10:30:00.000Z',
      formatted: '21/05/2026, 10:00',
    },
    approvedTurno: null,
    customerActions: {
      confirmedAt: null,
      changeRequestedAt: null,
      changeRequestMessage: null,
      changeRequestedDatePreference: null,
      changeRequestedTimePreference: null,
      cancelledAt: null,
    },
  },
  contact: {
    businessName: 'Barbería Norte',
    replyToEmail: 'turnos@barberianorte.test',
    publicPhone: '+54 9 291 555 4444',
    publicAddress: 'Av. Siempreviva 742, Bahía Blanca',
    replyToLabel: 'Barbería Norte <turnos@barberianorte.test>',
    whatsappPhone: '5491155554444',
    whatsappUrl: 'https://wa.me/5491155554444',
    emailUrl: 'mailto:turnos@barberianorte.test',
  },
  actions: {
    canConfirm: true,
    canRequestChange: true,
    canCancel: true,
    confirmLabel: 'Confirmar que me sirve',
    cancelLabel: 'Cancelar solicitud',
    changeMode: 'REQUEST_CHANGE',
    rebookLabel: 'Reservar nuevo turno',
    rebookPath: '/turnos/barberia-norte',
    portalActionUnavailableReason: null,
  },
} as const;

describe('PublicBookingCustomerPortalPage', () => {
  beforeEach(() => {
    apiGetMock.mockReset();
    apiPostMock.mockReset();
  });

  afterEach(() => {
    cleanup();
  });

  it('carga el portal por token y confirma el horario desde la vista pública', async () => {
    apiGetMock.mockResolvedValue({ data: basePortalResponse });
    apiPostMock.mockResolvedValue({
      data: {
        ...basePortalResponse,
        booking: {
          ...basePortalResponse.booking,
          customerActions: {
            ...basePortalResponse.booking.customerActions,
            confirmedAt: '2026-05-20T12:00:00.000Z',
          },
        },
        actions: {
          ...basePortalResponse.actions,
          canConfirm: false,
        },
      },
    });

    render(
      <MemoryRouter initialEntries={['/booking/token-demo-12345678901234567890']}>
        <Routes>
          <Route path="/booking/:token" element={<PublicBookingCustomerPortalPage />} />
        </Routes>
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getAllByText('Barbería Norte').length).toBeGreaterThan(0);
    });

    expect(screen.getByText('21/05/2026, 10:00')).not.toBeNull();
    expect(screen.getByText('turnos@barberianorte.test')).not.toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Confirmar que me sirve' }));

    await waitFor(() => {
      expect(apiPostMock).toHaveBeenCalledWith('/public/booking-access/token-demo-12345678901234567890/confirm');
    });

    expect(screen.getByText('Avisamos al salón que este horario te sirve.')).not.toBeNull();
    expect(screen.getByText('Confirmaste que el horario te sirve.')).not.toBeNull();
  });

  it('presenta cambios de turno aprobados como cancelar y reservar otro con confirmación explícita', async () => {
    apiGetMock.mockResolvedValue({
      data: {
        ...basePortalResponse,
        booking: {
          ...basePortalResponse.booking,
          status: 'APPROVED',
          approvedTurno: {
            id: 'turno_1',
            date: '2026-05-21T00:00:00.000Z',
            dateLabel: '21/05/2026',
            horaInicio: '10:00',
            horaFin: '10:30',
            estado: 'CONFIRMADO',
            estadoAtencion: 'PENDIENTE',
            estadoCobro: 'PENDIENTE',
          },
        },
        actions: {
          ...basePortalResponse.actions,
          changeMode: 'CANCEL_AND_REBOOK',
          cancelLabel: 'Cancelar turno',
          rebookLabel: 'Reservar nuevo turno',
          rebookPath: '/turnos/barberia-norte',
        },
      },
    });

    apiPostMock.mockResolvedValue({
      data: {
        ...basePortalResponse,
        booking: {
          ...basePortalResponse.booking,
          status: 'CANCELLED',
          approvedTurno: {
            id: 'turno_1',
            date: '2026-05-21T00:00:00.000Z',
            dateLabel: '21/05/2026',
            horaInicio: '10:00',
            horaFin: '10:30',
            estado: 'CANCELADO',
            estadoAtencion: 'CANCELADO',
            estadoCobro: 'NO_APLICA',
          },
          customerActions: {
            ...basePortalResponse.booking.customerActions,
            cancelledAt: '2026-05-20T12:00:00.000Z',
          },
        },
        actions: {
          ...basePortalResponse.actions,
          canRequestChange: false,
          canCancel: false,
          changeMode: 'CANCEL_AND_REBOOK',
          cancelLabel: 'Cancelar turno',
          rebookLabel: 'Reservar nuevo turno',
          rebookPath: '/turnos/barberia-norte',
        },
      },
    });

    render(
      <MemoryRouter initialEntries={['/booking/token-demo-12345678901234567890']}>
        <Routes>
          <Route path="/booking/:token" element={<PublicBookingCustomerPortalPage />} />
          <Route path="/turnos/:accountSlug" element={<div>Reserva pública</div>} />
        </Routes>
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getAllByText('Barbería Norte').length).toBeGreaterThan(0);
    });

    expect(screen.getByText('Para elegir otro horario, primero se cancelará este turno y después podrás hacer una nueva reserva desde la página del salón.')).not.toBeNull();

    const actionButton = screen.getByRole('button', { name: 'Cancelar turno y seguir con una nueva reserva' }) as HTMLButtonElement;
    expect(actionButton.disabled).toBe(true);

    fireEvent.click(screen.getByRole('checkbox'));
    expect(actionButton.disabled).toBe(false);

    fireEvent.click(actionButton);

    await waitFor(() => {
      expect(apiPostMock).toHaveBeenCalledWith('/public/booking-access/token-demo-12345678901234567890/request-change', {
        message: '',
        requestedDate: '',
        requestedTime: '',
        confirmCancellation: true,
      });
    });

    expect(screen.getByText('Tu turno fue cancelado. Para elegir un nuevo horario, hacé una nueva reserva desde la página del salón.')).not.toBeNull();
    expect(screen.getByRole('link', { name: 'Reservar nuevo turno' }).getAttribute('href')).toBe('/turnos/barberia-norte');
  });
});