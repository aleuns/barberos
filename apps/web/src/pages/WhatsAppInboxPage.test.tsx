// @vitest-environment jsdom

import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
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

function createDeferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function mockInboxData(options?: {
  withContext?: boolean;
  withTurno?: boolean;
  withPayloadFallback?: boolean;
  withAppointmentSummary?: boolean;
  unknownDelivery?: boolean;
  mode?: 'BOT_ACTIVE' | 'WAITING_USER' | 'HANDOFF_REQUESTED' | 'HUMAN_ACTIVE' | 'RESOLVED' | 'ERROR_RECOVERABLE';
  channel?: 'WHATSAPP' | 'LANDING_ASSISTANT';
}) {
  const withContext = options?.withContext ?? true;
  const withTurno = options?.withTurno ?? true;
  const withPayloadFallback = options?.withPayloadFallback ?? false;
  const withAppointmentSummary = options?.withAppointmentSummary ?? false;
  const mode = options?.mode ?? 'HANDOFF_REQUESTED';
  const channel = options?.channel ?? 'WHATSAPP';
  const isLandingAssistant = channel === 'LANDING_ASSISTANT';
  const unknownDelivery = options?.unknownDelivery ?? false;

  getMock.mockImplementation((url: string) => {
    if (url === '/me/conversations') {
      return Promise.resolve({
        data: {
          items: [
            {
              id: 'thread-1',
              channel,
              provider: isLandingAssistant ? 'INTERNAL' : 'META_CLOUD',
              mode,
              displayName: isLandingAssistant ? 'Josefina Cliente' : 'Gregorio Moreno',
              participantPhone: '+5491199990001',
              participantNormalizedPhone: '5491199990001',
              resolutionStatus: 'RESOLVED',
              clienteId: 'cliente-1',
              sucursalId: null,
              lastMessageAt: '2026-07-03T11:00:00.000Z',
              messageCount: 4,
              pendingHuman: true,
              unreadCount: 1,
              assignedToUserId: null,
              handoffReason: 'CUSTOMER_REQUESTED_HUMAN',
              appointmentSummary: isLandingAssistant && withAppointmentSummary ? {
                turnoId: 'turno-1',
                appointmentStatus: 'CONFIRMADO',
                startsAt: '2026-07-03T09:30:00.000Z',
                serviceName: 'Uñas top',
                professionalName: 'Gisela Navajini',
                branchName: 'Caballito',
                customerName: 'Josefina Cliente',
                customerPhone: '+5491199990001',
              } : null,
              lastMessage: {
                id: 'msg-1',
                direction: 'INBOUND',
                kind: 'TEXT',
                textBody: isLandingAssistant ? '+54 9 11 9999 0001' : 'Necesito hablar con el salón',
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

    if (url === '/me/conversations/thread-1') {
      return Promise.resolve({
        data: {
          thread: {
            id: 'thread-1',
            channel,
            provider: isLandingAssistant ? 'INTERNAL' : 'META_CLOUD',
            mode,
            displayName: isLandingAssistant ? 'Josefina Cliente' : 'Gregorio Moreno',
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
            assignedToUserId: null,
            handoffReason: 'CUSTOMER_REQUESTED_HUMAN',
            appointmentSummary: isLandingAssistant && withAppointmentSummary ? {
              turnoId: 'turno-1',
              appointmentStatus: 'CONFIRMADO',
              startsAt: '2026-07-03T09:30:00.000Z',
              serviceName: 'Uñas top',
              professionalName: 'Gisela Navajini',
              branchName: 'Caballito',
              customerName: 'Josefina Cliente',
              customerPhone: '+5491199990001',
            } : null,
            lastMessage: null,
          },
          context: withContext
            ? {
                assistant: isLandingAssistant ? {
                  assistantName: 'Brisa',
                  lastIntent: withAppointmentSummary ? 'BOOK' : 'HUMAN',
                } : null,
                channel: isLandingAssistant ? null : {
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
                assistant: null,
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

    if (url === '/me/conversations/thread-1/messages') {
      return Promise.resolve({
        data: {
          items: [
            {
              id: 'msg-1',
              direction: 'INBOUND',
              textBody: isLandingAssistant ? 'Hablar con el salón' : 'Necesito hablar con el salón',
              payloadJson: null,
              actorKind: 'CLIENTE',
              createdAt: '2026-07-03T11:00:00.000Z',
            },
            {
              id: 'msg-2',
              direction: 'OUTBOUND',
              textBody: withPayloadFallback ? null : (isLandingAssistant ? 'Ahora te responde el salón.' : 'Te escribimos desde BarberOS'),
              payloadJson: withPayloadFallback ? { text: 'Te escribimos desde BarberOS' } : null,
              actorKind: isLandingAssistant ? 'UNKNOWN' : 'OWNER',
              deliveries: unknownDelivery ? [{
                id: 'delivery-unknown-1', provider: 'WAHA', recipientMasked: '••••0001', status: 'UNKNOWN', externalMessageId: null,
                attemptCount: 2, lastError: 'WAHA_TRANSPORT_OUTCOME_UNKNOWN', sentAt: null,
                createdAt: '2026-07-03T11:01:00.000Z', updatedAt: '2026-07-03T11:02:00.000Z',
              }] : [],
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
    vi.useRealTimers();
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
    expect(screen.queryByRole('link', { name: 'Ver solicitud' })).toBeNull();

    const turnoLinks = screen.getAllByRole('link', { name: 'Ver turno' });
    expect(turnoLinks[0]?.getAttribute('href')).toContain('/app/turnos?');
    expect(turnoLinks[0]?.getAttribute('href')).toContain('appointmentBarberId=barbero-1');
    expect(turnoLinks[0]?.getAttribute('href')).toContain('selectedServiceId=service-1');
  });

  it('permite enviar mensaje manual desde el composer fijo', async () => {
    mockInboxData({ mode: 'HUMAN_ACTIVE' });
    postMock.mockResolvedValue({ data: { ok: true } });

    render(
      <MemoryRouter initialEntries={['/app/whatsapp']}>
        <WhatsAppInboxPage />
      </MemoryRouter>,
    );

    const composer = await screen.findByRole('textbox', { name: 'Responder por WhatsApp' });
    fireEvent.change(composer, { target: { value: 'Hola Gregorio' } });
    fireEvent.click(screen.getByRole('button', { name: 'Responder' }));

    await waitFor(() => expect(postMock).toHaveBeenCalledWith('/me/conversations/thread-1/messages', {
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

  it('renderiza conversación LANDING_ASSISTANT en Atención con chip Asistente y contexto no-WhatsApp', async () => {
    mockInboxData({ channel: 'LANDING_ASSISTANT', withTurno: false });

    render(
      <MemoryRouter initialEntries={['/app/conversaciones']}>
        <WhatsAppInboxPage />
      </MemoryRouter>,
    );

    await waitFor(() => expect(screen.getByRole('heading', { name: 'Josefina Cliente', level: 2 })).toBeTruthy());
    expect(screen.getAllByText('Asistente').length).toBeGreaterThan(0);
    expect(screen.getByText(/Solicitud aprobada · Uñas top/i)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Tomar conversación' })).toBeTruthy();
    expect(screen.getByText('Solicitud asociada')).toBeTruthy();
    expect(screen.queryByRole('link', { name: 'Ver solicitud' })).toBeNull();
    expect(screen.getByText('+54 9 11 9999 0001')).toBeTruthy();
  });

  it('renderiza Turno confirmado para LANDING_ASSISTANT cuando la conversación ya quedó auto-confirmada', async () => {
    mockInboxData({ channel: 'LANDING_ASSISTANT', mode: 'RESOLVED', withAppointmentSummary: true });

    render(
      <MemoryRouter initialEntries={['/app/conversaciones']}>
        <WhatsAppInboxPage />
      </MemoryRouter>,
    );

    await waitFor(() => expect(screen.getByRole('heading', { name: 'Josefina Cliente', level: 2 })).toBeTruthy());
    expect(screen.getAllByText(/Turno confirmado · Uñas top/i).length).toBeGreaterThan(0);
    expect(screen.getAllByText('Turno confirmado').length).toBeGreaterThan(0);
    expect(screen.getByText('Turno asociado')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Ver turno' }).getAttribute('href')).toContain('/app/turnos?');
    expect(screen.queryByText(/WhatsApp ACCOUNT/i)).toBeNull();
  });

  it('al tomar una LANDING_ASSISTANT habilita composer y responde sin usar endpoint de WhatsApp', async () => {
    mockInboxData({ channel: 'LANDING_ASSISTANT' });
    postMock.mockImplementation((url: string) => {
      if (url === '/me/conversations/thread-1/take') {
        mockInboxData({ channel: 'LANDING_ASSISTANT', mode: 'HUMAN_ACTIVE' });
        return Promise.resolve({ data: { thread: { id: 'thread-1' } } });
      }

      if (url === '/me/conversations/thread-1/messages') {
        return Promise.resolve({ data: { ok: true } });
      }

      return Promise.resolve({ data: {} });
    });

    render(
      <MemoryRouter initialEntries={['/app/conversaciones']}>
        <WhatsAppInboxPage />
      </MemoryRouter>,
    );

    fireEvent.click(await screen.findByRole('button', { name: 'Tomar conversación' }));

    const composer = await screen.findByRole('textbox', { name: 'Responder en el asistente de landing' });
    expect(composer.getAttribute('placeholder')).toBe('Responder en el asistente de landing...');

    fireEvent.change(composer, { target: { value: 'Hola, te responde el salón.' } });
    fireEvent.click(screen.getByRole('button', { name: 'Responder' }));

    await waitFor(() => expect(postMock).toHaveBeenCalledWith('/me/conversations/thread-1/messages', {
      text: 'Hola, te responde el salón.',
    }));
    expect(postMock.mock.calls.some(([url]) => String(url).includes('/communications/whatsapp'))).toBe(false);
  });

  it('mapea mensajes automáticos de LANDING_ASSISTANT a etiquetas legibles y evita UNKNOWN', async () => {
    mockInboxData({ channel: 'LANDING_ASSISTANT', withTurno: false });

    render(
      <MemoryRouter initialEntries={['/app/conversaciones']}>
        <WhatsAppInboxPage />
      </MemoryRouter>,
    );

    await waitFor(() => expect(screen.getByText('Ahora te responde el salón.')).toBeTruthy());
    expect(screen.getByText(/Sistema ·/i)).toBeTruthy();
    expect(screen.queryByText(/UNKNOWN ·/i)).toBeNull();
  });

  it('mantiene la conversación visible y el composer durante background refresh por polling', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });

    const listResponses = [
      {
        data: {
          items: [
            {
              id: 'thread-1',
              channel: 'LANDING_ASSISTANT',
              provider: 'INTERNAL',
              mode: 'HUMAN_ACTIVE',
              displayName: 'Josefina Cliente',
              participantPhone: '+5491199990001',
              participantNormalizedPhone: '5491199990001',
              resolutionStatus: 'RESOLVED',
              clienteId: 'cliente-1',
              sucursalId: null,
              lastMessageAt: '2026-07-03T11:00:00.000Z',
              messageCount: 2,
              pendingHuman: true,
              unreadCount: 1,
              assignedToUserId: null,
              handoffReason: 'CUSTOMER_REQUESTED_HUMAN',
              requestSummary: null,
              appointmentSummary: null,
              lastMessage: {
                id: 'msg-1',
                direction: 'INBOUND',
                kind: 'TEXT',
                textBody: 'Hola, sigo esperando respuesta.',
                payloadJson: null,
                externalStatus: null,
                createdAt: '2026-07-03T11:00:00.000Z',
              },
            },
          ],
          pagination: { page: 1, pageSize: 20, total: 1, totalPages: 1 },
        },
      },
      {
        data: {
          items: [
            {
              id: 'thread-1',
              channel: 'LANDING_ASSISTANT',
              provider: 'INTERNAL',
              mode: 'HUMAN_ACTIVE',
              displayName: 'Josefina Cliente',
              participantPhone: '+5491199990001',
              participantNormalizedPhone: '5491199990001',
              resolutionStatus: 'RESOLVED',
              clienteId: 'cliente-1',
              sucursalId: null,
              lastMessageAt: '2026-07-03T11:02:00.000Z',
              messageCount: 3,
              pendingHuman: true,
              unreadCount: 2,
              assignedToUserId: null,
              handoffReason: 'CUSTOMER_REQUESTED_HUMAN',
              requestSummary: null,
              appointmentSummary: null,
              lastMessage: {
                id: 'msg-3',
                direction: 'INBOUND',
                kind: 'TEXT',
                textBody: '¿Siguen ahí?',
                payloadJson: null,
                externalStatus: null,
                createdAt: '2026-07-03T11:02:00.000Z',
              },
            },
          ],
          pagination: { page: 1, pageSize: 20, total: 1, totalPages: 1 },
        },
      },
    ];

    const detailPayload = {
      data: {
        thread: {
          id: 'thread-1',
          channel: 'LANDING_ASSISTANT',
          provider: 'INTERNAL',
          mode: 'HUMAN_ACTIVE',
          displayName: 'Josefina Cliente',
          participantPhone: '+5491199990001',
          participantNormalizedPhone: '5491199990001',
          resolutionStatus: 'RESOLVED',
          clienteId: 'cliente-1',
          sucursalId: null,
          lastMessageAt: '2026-07-03T11:02:00.000Z',
          messageCount: 3,
          pendingHuman: true,
          unreadCount: 2,
          externalContactId: '5491199990001',
          participantUserId: null,
          barberoId: null,
          cuentaId: 'cuenta-1',
          barberiaId: 'barberia-1',
          assignedToUserId: null,
          handoffReason: 'CUSTOMER_REQUESTED_HUMAN',
          appointmentSummary: null,
          lastMessage: null,
        },
        context: {
          assistant: {
            assistantName: 'Brisa',
            lastIntent: 'HUMAN',
          },
          channel: null,
          bookingSession: {
            id: 'session-1',
            state: 'HANDED_TO_HUMAN',
            createdTurnoId: null,
            selectedSucursalId: 'sucursal-1',
            customerName: 'Josefina Cliente',
            customerPhone: '+5491199990001',
            handedToHumanAt: '2026-07-03T11:02:00.000Z',
            updatedAt: '2026-07-03T11:02:00.000Z',
          },
          cliente: {
            id: 'cliente-1',
            nombre: 'Josefina',
            apellido: 'Cliente',
            telefono: '+5491199990001',
            email: 'josefina@example.com',
          },
          request: null,
          turno: null,
          sucursal: {
            id: 'sucursal-1',
            nombre: 'Caballito',
            telefono: '+54 9 11 4000-0001',
            direccion: 'Rivadavia 1234',
          },
        },
      },
    };

    const initialMessagesPayload = {
      data: {
        items: [
          {
            id: 'msg-1',
            direction: 'INBOUND',
            textBody: 'Hola, sigo esperando respuesta.',
            payloadJson: null,
            actorKind: 'CLIENTE',
            createdAt: '2026-07-03T11:00:00.000Z',
          },
          {
            id: 'msg-2',
            direction: 'OUTBOUND',
            textBody: 'Ahora te responde el salón.',
            payloadJson: { metadata: { senderType: 'SYSTEM' } },
            actorKind: 'UNKNOWN',
            createdAt: '2026-07-03T11:01:00.000Z',
          },
        ],
        pagination: { page: 1, pageSize: 100, total: 2, totalPages: 1, order: 'desc' },
      },
    };

    const pollingMessagesPayload = {
      data: {
        items: [
          {
            id: 'msg-1',
            direction: 'INBOUND',
            textBody: 'Hola, sigo esperando respuesta.',
            payloadJson: null,
            actorKind: 'CLIENTE',
            createdAt: '2026-07-03T11:00:00.000Z',
          },
          {
            id: 'msg-2',
            direction: 'OUTBOUND',
            textBody: 'Ahora te responde el salón.',
            payloadJson: { metadata: { senderType: 'SYSTEM' } },
            actorKind: 'UNKNOWN',
            createdAt: '2026-07-03T11:01:00.000Z',
          },
          {
            id: 'msg-3',
            direction: 'INBOUND',
            textBody: '¿Siguen ahí?',
            payloadJson: null,
            actorKind: 'CLIENTE',
            createdAt: '2026-07-03T11:02:00.000Z',
          },
        ],
        pagination: { page: 1, pageSize: 100, total: 3, totalPages: 1, order: 'desc' },
      },
    };

    let listCallCount = 0;
    let detailCallCount = 0;
    let messagesCallCount = 0;
    let deferredDetail = createDeferred<typeof detailPayload>();
    let deferredMessages = createDeferred<typeof pollingMessagesPayload>();

    getMock.mockImplementation((url: string) => {
      if (url === '/me/conversations') {
        const response = listResponses[Math.min(listCallCount, listResponses.length - 1)];
        listCallCount += 1;
        return Promise.resolve(response);
      }

      if (url === '/me/conversations/thread-1') {
        detailCallCount += 1;
        if (detailCallCount === 1) {
          return Promise.resolve(detailPayload);
        }
        return deferredDetail.promise;
      }

      if (url === '/me/conversations/thread-1/messages') {
        messagesCallCount += 1;
        if (messagesCallCount === 1) {
          return Promise.resolve(initialMessagesPayload);
        }
        return deferredMessages.promise;
      }

      return Promise.resolve({ data: {} });
    });

    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      value: 'visible',
    });

    render(
      <MemoryRouter initialEntries={['/app/conversaciones']}>
        <WhatsAppInboxPage />
      </MemoryRouter>,
    );

    const composer = await screen.findByRole('textbox', { name: 'Responder en el asistente de landing' });
    fireEvent.change(composer, { target: { value: 'respuesta en borrador' } });
    await waitFor(() => expect(screen.getByText('Hola, sigo esperando respuesta.')).toBeTruthy());

    await act(async () => {
      vi.advanceTimersByTime(10_000);
      await Promise.resolve();
    });

    expect(screen.getByRole('heading', { name: 'Josefina Cliente', level: 2 })).toBeTruthy();
    expect(screen.getByDisplayValue('respuesta en borrador')).toBeTruthy();
    expect(screen.getByText('Hola, sigo esperando respuesta.')).toBeTruthy();
    expect(screen.queryByText('Cargando historial...')).toBeNull();
    expect(screen.queryByText('Seleccioná una conversación para ver el historial y responder.')).toBeNull();

    await act(async () => {
      deferredDetail.resolve(detailPayload);
      deferredMessages.resolve(pollingMessagesPayload);
      await Promise.resolve();
    });

    await waitFor(() => expect(screen.getAllByText('¿Siguen ahí?').length).toBeGreaterThan(0));
    expect(screen.getByText('Ahora te responde el salón.')).toBeTruthy();
    expect(screen.getByDisplayValue('respuesta en borrador')).toBeTruthy();
  });

  it('mantiene el thread seleccionado cuando la lista se refresca con nuevas referencias', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });

    let listCallCount = 0;
    getMock.mockImplementation((url: string) => {
      if (url === '/me/conversations') {
        listCallCount += 1;
        return Promise.resolve({
          data: {
            items: [
              {
                id: 'thread-1',
                channel: 'LANDING_ASSISTANT',
                provider: 'INTERNAL',
                mode: 'HUMAN_ACTIVE',
                displayName: 'Josefina Cliente',
                participantPhone: '+5491199990001',
                participantNormalizedPhone: '5491199990001',
                resolutionStatus: 'RESOLVED',
                clienteId: 'cliente-1',
                sucursalId: null,
                lastMessageAt: listCallCount > 1 ? '2026-07-03T11:03:00.000Z' : '2026-07-03T11:00:00.000Z',
                messageCount: listCallCount > 1 ? 3 : 2,
                pendingHuman: true,
                unreadCount: listCallCount > 1 ? 2 : 1,
                assignedToUserId: null,
                handoffReason: 'CUSTOMER_REQUESTED_HUMAN',
                requestSummary: null,
                appointmentSummary: null,
                lastMessage: {
                  id: listCallCount > 1 ? 'msg-3' : 'msg-1',
                  direction: 'INBOUND',
                  kind: 'TEXT',
                  textBody: listCallCount > 1 ? '¿Siguen ahí?' : 'Hola, sigo esperando respuesta.',
                  payloadJson: null,
                  externalStatus: null,
                  createdAt: listCallCount > 1 ? '2026-07-03T11:03:00.000Z' : '2026-07-03T11:00:00.000Z',
                },
              },
            ],
            pagination: { page: 1, pageSize: 20, total: 1, totalPages: 1 },
          },
        });
      }

      if (url === '/me/conversations/thread-1') {
        return Promise.resolve({
          data: {
            thread: {
              id: 'thread-1',
              channel: 'LANDING_ASSISTANT',
              provider: 'INTERNAL',
              mode: 'HUMAN_ACTIVE',
              displayName: 'Josefina Cliente',
              participantPhone: '+5491199990001',
              participantNormalizedPhone: '5491199990001',
              resolutionStatus: 'RESOLVED',
              clienteId: 'cliente-1',
              sucursalId: null,
              lastMessageAt: '2026-07-03T11:03:00.000Z',
              messageCount: 3,
              pendingHuman: true,
              unreadCount: 2,
              externalContactId: '5491199990001',
              participantUserId: null,
              barberoId: null,
              cuentaId: 'cuenta-1',
              barberiaId: 'barberia-1',
              assignedToUserId: null,
              handoffReason: 'CUSTOMER_REQUESTED_HUMAN',
              requestSummary: null,
              appointmentSummary: null,
              lastMessage: null,
            },
            context: {
              assistant: { assistantName: 'Brisa', lastIntent: 'HUMAN' },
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

      if (url === '/me/conversations/thread-1/messages') {
        return Promise.resolve({
          data: {
            items: [
              {
                id: 'msg-1',
                direction: 'INBOUND',
                textBody: 'Hola, sigo esperando respuesta.',
                payloadJson: null,
                actorKind: 'CLIENTE',
                createdAt: '2026-07-03T11:00:00.000Z',
              },
            ],
            pagination: { page: 1, pageSize: 100, total: 1, totalPages: 1, order: 'desc' },
          },
        });
      }

      return Promise.resolve({ data: {} });
    });

    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      value: 'visible',
    });

    render(
      <MemoryRouter initialEntries={['/app/conversaciones']}>
        <WhatsAppInboxPage />
      </MemoryRouter>,
    );

    await waitFor(() => expect(screen.getByRole('heading', { name: 'Josefina Cliente', level: 2 })).toBeTruthy());

    await act(async () => {
      vi.advanceTimersByTime(10_000);
      await Promise.resolve();
    });

    await waitFor(() => expect(screen.getByText('¿Siguen ahí?')).toBeTruthy());
    expect(screen.getByRole('heading', { name: 'Josefina Cliente', level: 2 })).toBeTruthy();
    expect(screen.queryByText('Cargando historial...')).toBeNull();
  });

  it.each([
    ['MARK_SENT', 'Marcar como enviado'],
    ['RETRY', 'Reintentar envío'],
    ['DISCARD', 'Descartar envío'],
  ] as const)('hace operable UNKNOWN con %s y refresca la conversación', async (decision, label) => {
    mockInboxData({ unknownDelivery: true });
    postMock.mockImplementation((url: string) => {
      if (url.includes('/resolve-unknown')) {
        mockInboxData();
        return Promise.resolve({ data: { id: 'delivery-unknown-1', status: decision === 'MARK_SENT' ? 'SENT' : decision === 'RETRY' ? 'PENDING' : 'FAILED' } });
      }
      return Promise.resolve({ data: {} });
    });

    render(<MemoryRouter initialEntries={['/app/whatsapp']}><WhatsAppInboxPage /></MemoryRouter>);
    fireEvent.click((await screen.findAllByRole('button', { name: 'Resolver entrega' }))[0]!);
    expect(screen.getByText('Resolver estado incierto')).toBeTruthy();
    if (decision === 'RETRY') {
      expect(screen.getByText('El mensaje puede haber sido enviado aunque TurnoGestor no haya podido confirmarlo. Reintentar podría enviar un duplicado.')).toBeTruthy();
    }
    fireEvent.click(screen.getByLabelText(new RegExp(label)));
    fireEvent.change(screen.getByLabelText('Motivo de la decisión'), { target: { value: 'Verificado por el equipo' } });
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar decisión' }));
    await waitFor(() => expect(postMock).toHaveBeenCalledWith('/me/conversations/thread-1/deliveries/delivery-unknown-1/resolve-unknown', {
      decision,
      reason: 'Verificado por el equipo',
    }));
    await waitFor(() => expect(screen.queryByText('Resolver estado incierto')).toBeNull());
    expect(screen.queryByText('Hay una entrega con estado incierto.')).toBeNull();
  });

  it('cancelar la resolución UNKNOWN no llama al endpoint', async () => {
    mockInboxData({ unknownDelivery: true });
    render(<MemoryRouter initialEntries={['/app/whatsapp']}><WhatsAppInboxPage /></MemoryRouter>);
    fireEvent.click((await screen.findAllByRole('button', { name: 'Resolver entrega' }))[0]!);
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }));
    expect(screen.queryByText('Resolver estado incierto')).toBeNull();
    expect(postMock).not.toHaveBeenCalled();
  });

  it('no informa éxito falso ante una carrera y refresca el estado', async () => {
    mockInboxData({ unknownDelivery: true });
    postMock.mockRejectedValue({ response: { status: 404, data: { message: 'Entrega no encontrada' } } });
    render(<MemoryRouter initialEntries={['/app/whatsapp']}><WhatsAppInboxPage /></MemoryRouter>);
    fireEvent.click((await screen.findAllByRole('button', { name: 'Resolver entrega' }))[0]!);
    fireEvent.click(screen.getByLabelText(/Marcar como enviado/));
    fireEvent.change(screen.getByLabelText('Motivo de la decisión'), { target: { value: 'Otro operador actuó' } });
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar decisión' }));
    await waitFor(() => expect(pushToastMock).toHaveBeenCalledWith(expect.objectContaining({ severity: 'error', title: 'No se aplicó la decisión' })));
    expect(pushToastMock).not.toHaveBeenCalledWith(expect.objectContaining({ severity: 'success' }));
    expect(getMock.mock.calls.filter(([url]) => url === '/me/conversations/thread-1/messages').length).toBeGreaterThan(1);
  });
});
