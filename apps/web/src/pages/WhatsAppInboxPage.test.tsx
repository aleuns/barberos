// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { WhatsAppInboxPage } from './WhatsAppInboxPage';

const { getMock, postMock, pushToastMock } = vi.hoisted(() => ({
  getMock: vi.fn(),
  postMock: vi.fn(),
  pushToastMock: vi.fn(),
}));

vi.mock('../lib/api', () => ({
  api: {
    get: (...args: unknown[]) => getMock(...args),
    post: (...args: unknown[]) => postMock(...args),
  },
}));

vi.mock('../lib/notifications', () => ({
  useNotifications: () => ({
    pushToast: (...args: unknown[]) => pushToastMock(...args),
  }),
}));

function mockInboxData(options?: {
  withContext?: boolean;
  withTurno?: boolean;
  withPayloadFallback?: boolean;
}) {
  const withContext = options?.withContext ?? true;
  const withTurno = options?.withTurno ?? true;
  const withPayloadFallback = options?.withPayloadFallback ?? false;

  getMock.mockImplementation((url: string) => {
    if (url === '/me/communications/whatsapp/inbox/threads') {
      return Promise.resolve({
        data: {
          items: [
            {
              id: 'thread-1',
              displayName: 'Gregorio Moreno',
              participantPhone: '+5491199990001',
              participantNormalizedPhone: '5491199990001',
              resolutionStatus: 'RESOLVED',
              clienteId: 'cliente-1',
              sucursalId: null,
              lastMessageAt: '2026-07-03T11:00:00.000Z',
              messageCount: 4,
              pendingHuman: true,
              unreadCount: 1,
              lastMessage: {
                id: 'msg-1',
                direction: 'INBOUND',
                kind: 'TEXT',
                textBody: 'Necesito hablar con el salón',
                payloadJson: null,
                externalStatus: null,
                createdAt: '2026-07-03T11:00:00.000Z',
              },
            },
          ],
          pagination: { page: 1, pageSize: 20, total: 1, totalPages: 1 },
        },
      });
    }

    if (url === '/me/communications/whatsapp/inbox/threads/thread-1') {
      return Promise.resolve({
        data: {
          thread: {
            id: 'thread-1',
            displayName: 'Gregorio Moreno',
            participantPhone: '+5491199990001',
            participantNormalizedPhone: '5491199990001',
            resolutionStatus: 'RESOLVED',
            clienteId: 'cliente-1',
            sucursalId: null,
            lastMessageAt: '2026-07-03T11:00:00.000Z',
            messageCount: 4,
            pendingHuman: true,
            unreadCount: 1,
            externalContactId: '5491199990001',
            participantUserId: null,
            barberoId: null,
            cuentaId: 'cuenta-1',
            barberiaId: 'barberia-1',
            lastMessage: null,
          },
          context: withContext
            ? {
                channel: {
                  id: 'channel-1',
                  ownerType: 'ACCOUNT',
                  useCase: 'TENANT_BOOKING',
                  status: 'CONECTADO',
                  phoneNumberId: 'phone-1',
                  displayPhoneNumber: '+54 9 11 5000-0001',
                  verifiedName: 'Salon Caballito',
                },
                bookingSession: {
                  id: 'session-1',
                  state: 'HANDED_TO_HUMAN',
                  createdPublicBookingRequestId: 'request-1',
                  createdTurnoId: withTurno ? 'turno-1' : null,
                  selectedSucursalId: 'sucursal-1',
                  customerName: 'Gregorio Moreno',
                  customerPhone: '+5491199990001',
                  handedToHumanAt: '2026-07-03T11:02:00.000Z',
                  updatedAt: '2026-07-03T11:02:00.000Z',
                },
                cliente: {
                  id: 'cliente-1',
                  nombre: 'Gregorio',
                  apellido: 'Moreno',
                  telefono: '+5491199990001',
                  email: 'gregorio@example.com',
                },
                request: {
                  id: 'request-1',
                  status: 'APPROVED',
                  publicRef: 'PB-001',
                  whatsappThreadId: 'thread-1',
                  customerName: 'Gregorio Moreno',
                  customerPhone: '+5491199990001',
                  requestedStartsAt: '2026-07-03T09:30:00.000Z',
                  requestedEndsAt: '2026-07-03T10:00:00.000Z',
                  message: 'Uñas top',
                  approvedTurnoId: withTurno ? 'turno-1' : null,
                  service: {
                    id: 'service-1',
                    nombre: 'Uñas top',
                    duracionMinutos: 30,
                  },
                  barber: {
                    id: 'barbero-1',
                    nombre: 'Gisela',
                    apellido: 'Navajini',
                  },
                  sucursal: {
                    id: 'sucursal-1',
                    nombre: 'Caballito',
                  },
                },
                turno: withTurno
                  ? {
                      id: 'turno-1',
                      fecha: '2026-07-03T09:30:00.000Z',
                      horaInicio: '09:30',
                      horaFin: '10:00',
                      estado: 'CONFIRMADO',
                      estadoAtencion: 'PENDIENTE',
                      estadoCobro: 'PENDIENTE',
                      observaciones: null,
                      servicio: {
                        id: 'service-1',
                        nombre: 'Uñas top',
                        duracionMinutos: 30,
                      },
                      barbero: {
                        id: 'barbero-1',
                        nombre: 'Gisela',
                        apellido: 'Navajini',
                      },
                      sucursal: {
                        id: 'sucursal-1',
                        nombre: 'Caballito',
                      },
                    }
                  : null,
                sucursal: {
                  id: 'sucursal-1',
                  nombre: 'Caballito',
                  telefono: '+54 9 11 4000-0001',
                  direccion: 'Rivadavia 1234',
                },
              }
            : {
                channel: null,
                bookingSession: null,
                cliente: null,
                request: null,
                turno: null,
                sucursal: null,
              },
        },
      });
    }

    if (url === '/me/communications/whatsapp/inbox/threads/thread-1/messages') {
      return Promise.resolve({
        data: {
          items: [
            {
              id: 'msg-1',
              direction: 'INBOUND',
              textBody: 'Necesito hablar con el salón',
              payloadJson: null,
              actorKind: 'CLIENTE',
              createdAt: '2026-07-03T11:00:00.000Z',
            },
            {
              id: 'msg-2',
              direction: 'OUTBOUND',
              textBody: withPayloadFallback ? null : 'Te escribimos desde BarberOS',
              payloadJson: withPayloadFallback ? { text: 'Te escribimos desde BarberOS' } : null,
              actorKind: 'OWNER',
              createdAt: '2026-07-03T11:01:00.000Z',
            },
          ],
          pagination: { page: 1, pageSize: 100, total: 2, totalPages: 1, order: 'desc' },
        },
      });
    }

    return Promise.resolve({ data: {} });
  });
}

describe('WhatsAppInboxPage', () => {
  beforeEach(() => {
    getMock.mockReset();
    postMock.mockReset();
    pushToastMock.mockReset();
  });

  afterEach(() => {
    cleanup();
  });

  it('muestra composer compacto y contexto operativo con links cruzados', async () => {
    mockInboxData();

    render(
      <MemoryRouter initialEntries={['/app/whatsapp']}>
        <WhatsAppInboxPage />
      </MemoryRouter>,
    );

    await waitFor(() => expect(screen.getByRole('heading', { name: 'Gregorio Moreno', level: 2 })).toBeTruthy());

    const composer = screen.getByRole('textbox', { name: 'Responder por WhatsApp' });
    expect(composer.getAttribute('placeholder')).toBe('Responder por WhatsApp...');
    expect(screen.getByText('Esperando humano')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Ver operación/i }));
    const requestLinks = await screen.findAllByRole('link', { name: 'Ver solicitud' });
    expect(requestLinks[0]?.getAttribute('href')).toBe('/app/solicitudes-publicas?requestId=request-1');

    const turnoLinks = screen.getAllByRole('link', { name: 'Ver turno' });
    expect(turnoLinks[0]?.getAttribute('href')).toContain('/app/turnos?');
    expect(turnoLinks[0]?.getAttribute('href')).toContain('appointmentBarberId=barbero-1');
    expect(turnoLinks[0]?.getAttribute('href')).toContain('selectedServiceId=service-1');
  });

  it('permite enviar mensaje manual desde el composer fijo', async () => {
    mockInboxData();
    postMock.mockResolvedValue({ data: { ok: true } });

    render(
      <MemoryRouter initialEntries={['/app/whatsapp']}>
        <WhatsAppInboxPage />
      </MemoryRouter>,
    );

    const composer = await screen.findByRole('textbox', { name: 'Responder por WhatsApp' });
    fireEvent.change(composer, { target: { value: 'Hola Gregorio' } });
    fireEvent.click(screen.getByRole('button', { name: 'Responder' }));

    await waitFor(() => expect(postMock).toHaveBeenCalledWith('/me/communications/whatsapp/inbox/threads/thread-1/messages', {
      text: 'Hola Gregorio',
    }));
    expect(pushToastMock).toHaveBeenCalled();
  });

  it('no rompe cuando no hay contexto asociado', async () => {
    mockInboxData({ withContext: false, withTurno: false });

    render(
      <MemoryRouter initialEntries={['/app/whatsapp']}>
        <WhatsAppInboxPage />
      </MemoryRouter>,
    );

    await waitFor(() => expect(screen.getByRole('heading', { name: 'Gregorio Moreno', level: 2 })).toBeTruthy());
    fireEvent.click(screen.getByRole('button', { name: /Ver operación/i }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Cerrar' })).toBeTruthy());
    expect(screen.getByText('Operación')).toBeTruthy();
  });

  it('muestra texto secundario cuando no hay turno confirmado', async () => {
    mockInboxData({ withTurno: false });

    render(
      <MemoryRouter initialEntries={['/app/whatsapp']}>
        <WhatsAppInboxPage />
      </MemoryRouter>,
    );

    await waitFor(() => expect(screen.getByRole('heading', { name: 'Gregorio Moreno', level: 2 })).toBeTruthy());
    fireEvent.click(screen.getByRole('button', { name: /Ver operación/i }));
    await waitFor(() => expect(screen.getAllByText('Sin turno confirmado asociado.').length).toBeGreaterThan(0));
    expect(screen.queryByRole('link', { name: 'Ver turno' })).toBeNull();
  });

  it('usa fallback de payload y evita mostrar mensaje sin cuerpo de texto', async () => {
    mockInboxData({ withPayloadFallback: true });

    render(
      <MemoryRouter initialEntries={['/app/whatsapp']}>
        <WhatsAppInboxPage />
      </MemoryRouter>,
    );

    await waitFor(() => expect(screen.getByText('Te escribimos desde BarberOS')).toBeTruthy());
    expect(screen.queryByText('Mensaje sin cuerpo de texto.')).toBeNull();
  });
});
