// @vitest-environment jsdom

import React from 'react';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SystemWhatsAppSessionsPage } from './SystemWhatsAppSessionsPage';

const { getMock, postMock } = vi.hoisted(() => ({
  getMock: vi.fn(),
  postMock: vi.fn(),
}));

vi.mock('../lib/api', () => ({
  api: {
    get: (...args: unknown[]) => getMock(...args),
    post: (...args: unknown[]) => postMock(...args),
  },
}));

const disconnectedWahaChannel = {
  id: 'ch-waha-1',
  provider: 'WAHA',
  status: 'DESCONECTADO',
  connectedAt: null,
  disconnectedAt: '2026-08-22T12:00:00.000Z',
  displayPhoneNumber: '+5491100001111',
  verifiedName: 'Barbería Demo',
  lastError: null,
  operational: false,
  ownerType: 'PLATFORM',
  useCase: 'PLATFORM_COMMERCIAL',
};

const connectedWahaChannel = {
  id: 'ch-waha-2',
  provider: 'WAHA',
  status: 'CONECTADO',
  connectedAt: '2026-08-22T12:00:00.000Z',
  disconnectedAt: null,
  displayPhoneNumber: '+5491100002222',
  verifiedName: 'Barbería Dos',
  lastError: null,
  operational: true,
  ownerType: 'PLATFORM',
  useCase: 'PLATFORM_COMMERCIAL',
};

const metaCloudChannel = {
  id: 'ch-meta-1',
  provider: 'META_CLOUD',
  status: 'CONECTADO',
  connectedAt: '2026-08-22T12:00:00.000Z',
  disconnectedAt: null,
  displayPhoneNumber: '+5491100003333',
  verifiedName: 'Meta Canal',
  lastError: null,
  operational: true,
  ownerType: 'PLATFORM',
  useCase: 'PLATFORM_COMMERCIAL',
};

function axiosError(status: number, message: string, code?: string) {
  return {
    response: {
      status,
      data: { message, code },
    },
  };
}

function card(title: string) {
  const heading = screen.getByText(title);
  const article = heading.closest('article');
  if (!article) {
    throw new Error(`No se encontró la card para ${title}`);
  }
  return within(article as HTMLElement);
}

function channelsApiGet(url: string) {
  if (url === '/system/communications/whatsapp/channels') {
    return Promise.resolve({ data: { items: [disconnectedWahaChannel, connectedWahaChannel, metaCloudChannel] } });
  }
  if (url === '/system/communications/whatsapp/channels/ch-waha-1/waha/qr') {
    return Promise.resolve({ data: { ok: true, session: 'waha-session-1', qrDataUrl: 'data:image/png;base64,QUJDRA==' } });
  }
  if (url === '/system/communications/whatsapp/channels/ch-waha-1/waha/status') {
    return Promise.resolve({
      data: { ok: true, session: 'waha-session-1', status: 'WORKING', instanceId: 'instance-1', me: { id: '5491100001111' }, phone: '5491100001111' },
    });
  }
  return Promise.reject(new Error(`Unhandled GET ${url}`));
}

describe('SystemWhatsAppSessionsPage', () => {
  beforeEach(() => {
    getMock.mockReset();
    postMock.mockReset();
    getMock.mockImplementation((url: string) => channelsApiGet(url));
    postMock.mockResolvedValue({ data: { ok: true } });
  });

  afterEach(() => {
    cleanup();
  });

  it('renderiza solo los canales WAHA y omite los de otros providers', async () => {
    render(
      <MemoryRouter initialEntries={['/app/sistema/configuraciones/sesiones-whatsapp']}>
        <SystemWhatsAppSessionsPage />
      </MemoryRouter>,
    );

    await waitFor(() => expect(getMock).toHaveBeenCalledWith('/system/communications/whatsapp/channels'));
    expect(screen.getByText('Barbería Demo')).not.toBeNull();
    expect(screen.getByText('Barbería Dos')).not.toBeNull();
    expect(screen.getByText('Desconectado')).not.toBeNull();
    expect(screen.getByText('Conectado')).not.toBeNull();
    expect(screen.queryByText('Meta Canal')).toBeNull();

    const navigation = screen.getByRole('navigation', { name: 'Navegación de Configuraciones' });
    expect(within(navigation).getByText('Sesiones de WhatsApp')).not.toBeNull();
  });

  it('inicia y detiene sesiones llamando a los endpoints correctos y refrescando el listado', async () => {
    render(
      <MemoryRouter initialEntries={['/app/sistema/configuraciones/sesiones-whatsapp']}>
        <SystemWhatsAppSessionsPage />
      </MemoryRouter>,
    );

    await waitFor(() => expect(screen.getByText('Barbería Demo')).not.toBeNull());
    expect(getMock).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: 'Iniciar sesión' }));

    await waitFor(() => expect(postMock).toHaveBeenCalledWith('/system/communications/whatsapp/channels/ch-waha-1/waha/start'));
    await waitFor(() => expect(getMock).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(screen.getByText(/Sesión iniciada en Barbería Demo/)).not.toBeNull());

    fireEvent.click(screen.getByRole('button', { name: 'Detener sesión' }));

    await waitFor(() => expect(postMock).toHaveBeenCalledWith('/system/communications/whatsapp/channels/ch-waha-2/waha/stop'));
    await waitFor(() => expect(getMock).toHaveBeenCalledTimes(3));
    await waitFor(() => expect(screen.getByText(/Sesión detenida en Barbería Dos/)).not.toBeNull());
  });

  it('muestra el QR como imagen desde qrDataUrl sin persistirlo', async () => {
    getMock.mockImplementation((url: string) => channelsApiGet(url));

    render(
      <MemoryRouter initialEntries={['/app/sistema/configuraciones/sesiones-whatsapp']}>
        <SystemWhatsAppSessionsPage />
      </MemoryRouter>,
    );

    await waitFor(() => expect(screen.getByText('Barbería Demo')).not.toBeNull());

    fireEvent.click(card('Barbería Demo').getByRole('button', { name: 'Ver QR' }));

    const image = await screen.findByAltText('QR de vinculación de WhatsApp');
    expect(image.getAttribute('src')).toBe('data:image/png;base64,QUJDRA==');
    expect(screen.getByRole('dialog', { name: 'QR de Barbería Demo' })).not.toBeNull();
  });

  it('consulta el estado live y muestra status, instancia y número', async () => {
    getMock.mockImplementation((url: string) => channelsApiGet(url));

    render(
      <MemoryRouter initialEntries={['/app/sistema/configuraciones/sesiones-whatsapp']}>
        <SystemWhatsAppSessionsPage />
      </MemoryRouter>,
    );

    await waitFor(() => expect(screen.getByText('Barbería Demo')).not.toBeNull());

    fireEvent.click(card('Barbería Demo').getByRole('button', { name: 'Consultar estado' }));

    await waitFor(() => expect(screen.getByText('WORKING')).not.toBeNull());
    expect(screen.getByText('instance-1')).not.toBeNull();
    expect(screen.getByText('5491100001111')).not.toBeNull();
    expect(screen.getByText(/Estado:/)).not.toBeNull();
  });

  it('mapea el error 404 del QR a un mensaje amigable sin crash', async () => {
    getMock
      .mockResolvedValueOnce({ data: { items: [disconnectedWahaChannel] } })
      .mockRejectedValueOnce(axiosError(404, 'No encontramos el canal WhatsApp solicitado.', 'WHATSAPP_CHANNEL_NOT_FOUND'));

    render(
      <MemoryRouter initialEntries={['/app/sistema/configuraciones/sesiones-whatsapp']}>
        <SystemWhatsAppSessionsPage />
      </MemoryRouter>,
    );

    await waitFor(() => expect(screen.getByText('Barbería Demo')).not.toBeNull());

    fireEvent.click(screen.getByRole('button', { name: 'Ver QR' }));

    await waitFor(() => expect(screen.getByText('No encontramos el canal de WhatsApp solicitado.')).not.toBeNull());
  });

  it('mapea el error 503 de la consulta de estado a un mensaje amigable sin crash', async () => {
    getMock
      .mockResolvedValueOnce({ data: { items: [disconnectedWahaChannel] } })
      .mockRejectedValueOnce(axiosError(503, 'No pudimos consultar el estado de la sesión WAHA.', 'WAHA_SESSION_STATE_FAILED'));

    render(
      <MemoryRouter initialEntries={['/app/sistema/configuraciones/sesiones-whatsapp']}>
        <SystemWhatsAppSessionsPage />
      </MemoryRouter>,
    );

    await waitFor(() => expect(screen.getByText('Barbería Demo')).not.toBeNull());

    fireEvent.click(screen.getByRole('button', { name: 'Consultar estado' }));

    await waitFor(() => expect(screen.getByText('El servicio WAHA no está disponible en este momento.')).not.toBeNull());
  });

  it('mapea el error 401 al iniciar sesión a un mensaje amigable sin crash', async () => {
    getMock.mockResolvedValueOnce({ data: { items: [disconnectedWahaChannel] } });
    postMock.mockRejectedValueOnce(axiosError(401, 'Tu sesión expiró.', 'JWT_EXPIRED'));

    render(
      <MemoryRouter initialEntries={['/app/sistema/configuraciones/sesiones-whatsapp']}>
        <SystemWhatsAppSessionsPage />
      </MemoryRouter>,
    );

    await waitFor(() => expect(screen.getByText('Barbería Demo')).not.toBeNull());

    fireEvent.click(screen.getByRole('button', { name: 'Iniciar sesión' }));

    await waitFor(() => expect(screen.getByText('Tu sesión expiró. Volvé a iniciar sesión para continuar.')).not.toBeNull());
    expect(screen.getByText('Barbería Demo')).not.toBeNull();
  });
});
