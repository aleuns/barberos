// @vitest-environment jsdom

import { cleanup, render, screen, waitFor } from '@testing-library/react';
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

describe('WhatsAppInboxPage', () => {
  beforeEach(() => {
    getMock.mockReset();
    postMock.mockReset();
    pushToastMock.mockReset();
  });

  afterEach(() => {
    cleanup();
  });

  it('muestra solicitud asociada, links cruzados y estado esperando humano', async () => {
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
            context: {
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
                createdTurnoId: 'turno-1',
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
                approvedTurnoId: 'turno-1',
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
              turno: {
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
              },
              sucursal: {
                id: 'sucursal-1',
                nombre: 'Caballito',
                telefono: '+54 9 11 4000-0001',
                direccion: 'Rivadavia 1234',
              },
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

    render(
      <MemoryRouter initialEntries={['/app/whatsapp']}>
        <WhatsAppInboxPage />
      </MemoryRouter>,
    );

    await waitFor(() => expect(screen.getByRole('heading', { name: 'Gregorio Moreno', level: 2 })).toBeTruthy());
    expect(screen.getByText('Esperando humano')).toBeTruthy();
    expect(screen.getByText(/1 sin leer/i)).toBeTruthy();

    const requestLink = await screen.findByRole('link', { name: 'Ver solicitud' });
    expect(requestLink.getAttribute('href')).toBe('/app/solicitudes-publicas?requestId=request-1');
    expect(screen.getByText((content) => content.includes('Estado: APPROVED'))).toBeTruthy();

    const turnoLink = screen.getByRole('link', { name: 'Ver turno' });
    expect(turnoLink.getAttribute('href')).toContain('/app/turnos?');
    expect(turnoLink.getAttribute('href')).toContain('appointmentBarberId=barbero-1');
    expect(turnoLink.getAttribute('href')).toContain('selectedServiceId=service-1');
  });
});