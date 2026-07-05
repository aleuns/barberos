// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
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
    status: 'APPROVED',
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
    customerActions: {
      confirmedAt: '2026-05-20T12:00:00.000Z',
      changeRequestedAt: '2026-05-20T12:05:00.000Z',
      changeRequestMessage: 'Si puede ser más tarde, mejor.',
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
    canConfirm: false,
    canRequestChange: true,
    canCancel: true,
    confirmLabel: 'Confirmar que me sirve',
    cancelLabel: 'Cancelar turno',
    changeMode: 'REQUEST_CHANGE',
    rebookLabel: 'Reservar nuevo turno',
    rebookPath: '/turnos/barberia-norte',
    portalActionUnavailableReason: null,
  },
};

function setViewportWidth(width: number) {
  Object.defineProperty(window, 'innerWidth', {
    configurable: true,
    writable: true,
    value: width,
  });
}

function renderPortal(response = basePortalResponse) {
  apiGetMock.mockResolvedValue({ data: response });

  render(
    <MemoryRouter initialEntries={['/booking/token-demo-12345678901234567890']}>
      <Routes>
        <Route path="/booking/:token" element={<PublicBookingCustomerPortalPage />} />
        <Route path="/turnos/:accountSlug" element={<div>Reserva pública</div>} />
      </Routes>
    </MemoryRouter>,
  );
}

describe('PublicBookingCustomerPortalPage', () => {
  beforeEach(() => {
    apiGetMock.mockReset();
    apiPostMock.mockReset();
    setViewportWidth(390);
  });

  afterEach(() => {
    cleanup();
  });

  it('renderiza una sola tarjeta principal compacta con estado, fecha, hora, servicio, profesional y sucursal', async () => {
    renderPortal();

    const summaryCard = await screen.findByTestId('portal-summary-card');
    expect(screen.getAllByTestId('portal-summary-card')).toHaveLength(1);
    expect(within(summaryCard).getByText('Turno confirmado')).toBeTruthy();
    expect(within(summaryCard).getByText('21/05/2026')).toBeTruthy();
    expect(within(summaryCard).getByText('10:00')).toBeTruthy();
    expect(within(summaryCard).getByText('Corte clásico')).toBeTruthy();
    expect(within(summaryCard).getByText('Lucia Perez')).toBeTruthy();
    expect(within(summaryCard).getByText('Sucursal Centro')).toBeTruthy();
    expect(within(summaryCard).getByText('Te esperamos en el horario indicado.')).toBeTruthy();

    const primaryActions = within(summaryCard).getByTestId('portal-primary-actions');
    const visibleActionLabels = [
      'Necesito cambiar el turno',
      'Escribir por WhatsApp',
      'Cancelar turno',
      'Confirmar que me sirve',
      'Reservar nuevo turno',
    ].filter((label) => within(primaryActions).queryByRole('button', { name: label }) || within(primaryActions).queryByRole('link', { name: label }));

    expect(visibleActionLabels.length).toBeLessThanOrEqual(3);
    expect(screen.queryByText('Acciones realizadas')).toBeNull();
    expect(screen.queryByText('Valentina Rojas')).toBeNull();
    expect(screen.queryByText('Gestión online facilitada por Barberos.Fashion')).toBeTruthy();
    expect(screen.queryByRole('navigation')).toBeNull();
  });

  it('mantiene los detalles colapsados y los revela bajo demanda', async () => {
    renderPortal();

    expect(await screen.findByTestId('portal-summary-card')).toBeTruthy();
    expect(screen.queryByText('Valentina Rojas')).toBeNull();
    expect(screen.queryByText('Si puede ser más tarde, mejor.')).toBeNull();
    expect(screen.queryByText('Acciones realizadas')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: /ver detalles de la reserva/i }));

    expect(await screen.findByText('Valentina Rojas')).toBeTruthy();
    expect(screen.getByText('5491166667777')).toBeTruthy();
    expect(screen.getByText('valentina@example.com')).toBeTruthy();
    expect(screen.getByText('Si puede ser más tarde, mejor.')).toBeTruthy();
    expect(screen.getByText('Acciones realizadas')).toBeTruthy();
    expect(screen.getByText('Confirmaste que el horario te sirve.')).toBeTruthy();
    expect(screen.getByText('Ya registramos un pedido de cambio desde este portal.')).toBeTruthy();
  });

  it('abre la confirmación de cancelación bajo demanda y no la muestra de entrada', async () => {
    apiPostMock.mockResolvedValue({
      data: {
        ...basePortalResponse,
        booking: {
          ...basePortalResponse.booking,
          status: 'CANCELLED',
          customerActions: {
            ...basePortalResponse.booking.customerActions,
            cancelledAt: '2026-05-20T12:10:00.000Z',
          },
        },
        actions: {
          ...basePortalResponse.actions,
          canCancel: false,
          canRequestChange: false,
        },
      },
    });

    renderPortal();

    expect(await screen.findByTestId('portal-summary-card')).toBeTruthy();
    expect(screen.queryByText('Confirmo que quiero cancelar este turno.')).toBeNull();
    expect(screen.queryByRole('dialog')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Cancelar turno' }));

    const dialog = await screen.findByRole('dialog');
    expect(dialog).toBeTruthy();
    expect(within(dialog).getByText('Esta acción avisará al salón y dejará registrado tu pedido.')).toBeTruthy();
    expect(within(dialog).getByText('Confirmo que quiero cancelar este turno.')).toBeTruthy();

    const confirmButton = within(dialog).getByRole('button', { name: 'Confirmar cancelación' }) as HTMLButtonElement;
    expect(confirmButton.disabled).toBe(true);

    fireEvent.click(within(dialog).getByRole('checkbox'));
    expect(confirmButton.disabled).toBe(false);
    fireEvent.click(confirmButton);

    await waitFor(() => {
      expect(apiPostMock).toHaveBeenCalledWith('/public/booking-access/token-demo-12345678901234567890/cancel');
    });

    expect(screen.getByText('La solicitud quedó cancelada.')).toBeTruthy();
  });

  it('mantiene la tarjeta compacta en 360, 390 y 430 px', async () => {
    for (const width of [360, 390, 430]) {
      cleanup();
      setViewportWidth(width);
      renderPortal();

      expect(await screen.findByTestId('portal-summary-card')).toBeTruthy();
      expect(screen.getByRole('button', { name: 'Necesito cambiar el turno' })).toBeTruthy();
      expect(screen.getByRole('link', { name: 'Escribir por WhatsApp' })).toBeTruthy();
      expect(screen.getByRole('button', { name: 'Cancelar turno' })).toBeTruthy();
      expect(screen.queryAllByTestId('portal-summary-card')).toHaveLength(1);
    }
  });

  it('presenta cambios aprobados como flujo de cancelar y reservar otro dentro de una hoja', async () => {
    apiPostMock.mockResolvedValue({
      data: {
        ...basePortalResponse,
        booking: {
          ...basePortalResponse.booking,
          status: 'CANCELLED',
          approvedTurno: {
            ...basePortalResponse.booking.approvedTurno,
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
        },
      },
    });

    renderPortal({
      ...basePortalResponse,
      actions: {
        ...basePortalResponse.actions,
        changeMode: 'CANCEL_AND_REBOOK',
      },
    });

    expect(await screen.findByTestId('portal-summary-card')).toBeTruthy();
    expect(screen.queryByText('Confirmo que quiero cancelar este turno para reservar uno nuevo.')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Necesito cambiar el turno' }));

    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText('Para elegir otro horario, primero se cancelará este turno y después podrás hacer una nueva reserva.')).toBeTruthy();

    const actionButton = within(dialog).getByRole('button', { name: 'Cancelar turno y seguir con una nueva reserva' }) as HTMLButtonElement;
    expect(actionButton.disabled).toBe(true);

    fireEvent.click(within(dialog).getByRole('checkbox'));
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

    expect(screen.getByText('Tu turno fue cancelado. Para elegir un nuevo horario, hacé una nueva reserva desde la página del salón.')).toBeTruthy();
  });
});
