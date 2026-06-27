// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { OwnerWhatsAppSettings } from './OwnerWhatsAppSettings';

vi.mock('../../components/UpgradePlanCard', () => ({
  UpgradePlanCard: ({ title }: { title: string }) => <div>{title}</div>,
}));

function buildProps(overrides?: Partial<Parameters<typeof OwnerWhatsAppSettings>[0]>) {
  return {
    canConfigureLanding: true,
    loading: false,
    starting: false,
    disconnecting: false,
    sendingTest: false,
    channel: {
      status: 'CONECTADO',
      statusLabel: 'Conectado',
      displayPhoneNumber: '+54 9 11 5555-1234',
      verifiedName: 'Barbería Moreno',
      lastError: null,
      connectedAtLabel: '27/06/2026, 23:59',
      webhookSubscribedAtLabel: '27/06/2026, 23:59',
    },
    message: null,
    onConnect: vi.fn(async () => {}),
    onDisconnect: vi.fn(async () => {}),
    onSendTest: vi.fn(async () => {}),
    ...overrides,
  };
}

afterEach(() => {
  cleanup();
});

describe('OwnerWhatsAppSettings', () => {
  it('muestra el estado operativo del canal ACCOUNT sin exponer secretos', () => {
    render(
      <MemoryRouter>
        <OwnerWhatsAppSettings {...buildProps()} />
      </MemoryRouter>,
    );

    expect(screen.getByRole('heading', { name: 'WhatsApp del salón' })).toBeTruthy();
    expect(screen.getByText('Tu WhatsApp está conectado y listo para mensajes operativos del salón.')).toBeTruthy();
    expect(screen.getByText('+54 9 11 5555-1234')).toBeTruthy();
    expect(screen.getByText('Barbería Moreno')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Enviar mensaje de prueba' })).toBeTruthy();
    expect(screen.queryByText(/access token/i)).toBeNull();
    expect(screen.queryByText(/app secret/i)).toBeNull();
  });

  it('muestra CTA de conexión cuando todavía no hay canal conectado', () => {
    render(
      <MemoryRouter>
        <OwnerWhatsAppSettings
          {...buildProps({
            channel: null,
          })}
        />
      </MemoryRouter>,
    );

    expect(screen.getByText('Todavía no hay un WhatsApp conectado para este salón.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Conectar WhatsApp del salón' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Enviar mensaje de prueba' })).toBeNull();
  });

  it('envía la prueba con el número destino y el mensaje opcional', () => {
    const onSendTest = vi.fn(async () => {});

    render(
      <MemoryRouter>
        <OwnerWhatsAppSettings {...buildProps({ onSendTest })} />
      </MemoryRouter>,
    );

    fireEvent.change(screen.getByLabelText('Número destino'), { target: { value: '+5491122334455' } });
    fireEvent.change(screen.getByLabelText('Mensaje opcional'), { target: { value: 'Hola desde el salón' } });
    fireEvent.click(screen.getByRole('button', { name: 'Enviar mensaje de prueba' }));

    expect(onSendTest).toHaveBeenCalledWith({
      to: '+5491122334455',
      message: 'Hola desde el salón',
    });
  });
});
