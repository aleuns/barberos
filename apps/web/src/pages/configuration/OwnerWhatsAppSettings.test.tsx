// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { OwnerWhatsAppSettings } from './OwnerWhatsAppSettings';
import { runMetaEmbeddedSignupFlow } from './metaEmbeddedSignup';

vi.mock('../../components/UpgradePlanCard', () => ({
  UpgradePlanCard: ({ title }: { title: string }) => <div>{title}</div>,
}));

vi.mock('./metaEmbeddedSignup', () => ({
  runMetaEmbeddedSignupFlow: vi.fn(),
}));

function buildProps(overrides?: Partial<Parameters<typeof OwnerWhatsAppSettings>[0]>) {
  return {
    canManageOwnerWhatsApp: true,
    realPlan: 'PROFESSIONAL',
    effectivePlan: 'PROFESSIONAL',
    accessDecisionStatus: 'ACTIVE',
    accessSource: 'ACCESS_OVERLAY',
    activeOverlayDisplayName: 'LANDING30',
    loading: false,
    starting: false,
    disconnecting: false,
    sendingTest: false,
    channel: {
      status: 'CONECTADO',
      statusLabel: 'Conectado',
      displayPhoneNumber: '+54 9 11 5555-1234',
      verifiedName: 'Barbería Moreno',
      phoneNumberIdMasked: 'phon***1234',
      businessAccountIdMasked: 'waba***5678',
      lastError: null,
      connectedAtLabel: '27/06/2026, 23:59',
      webhookSubscribedAtLabel: '27/06/2026, 23:59',
    },
    latestDisconnectedChannel: null,
    message: null,
    onStartEmbeddedSignup: vi.fn(async () => ({
      clientConfig: {
        appId: 'meta-app-id',
        configId: 'meta-config-id',
      },
      graphApiVersion: 'v25.0',
      redirectUri: 'https://app.barberos.fashion/app/configuracion/whatsapp',
    })),
    onCompleteEmbeddedSignup: vi.fn(async () => {}),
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
    expect(screen.getByText('waba***5678')).toBeTruthy();
    expect(screen.getByText('phon***1234')).toBeTruthy();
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

    expect(screen.getAllByText('No hay WhatsApp activo para este salón.').length).toBeGreaterThan(0);
    expect(screen.getByRole('button', { name: 'Conectar WhatsApp del salón' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Enviar mensaje de prueba' })).toBeNull();
    expect(document.querySelector('fb\\:login-button')).toBeNull();
  });

  it('cuando está bloqueado muestra plan real y acceso efectivo por separado', () => {
    render(
      <MemoryRouter>
        <OwnerWhatsAppSettings
          {...buildProps({
            canManageOwnerWhatsApp: false,
            realPlan: 'PROFESSIONAL',
            effectivePlan: 'PROFESSIONAL',
            accessDecisionStatus: 'PENDING_PAYMENT',
            accessSource: 'PAYMENT_REQUIRED',
            activeOverlayDisplayName: null,
          })}
        />
      </MemoryRouter>
    );

    expect(screen.getByText('Tu acceso efectivo actual no habilita la gestión del WhatsApp del salón')).toBeTruthy();
    expect(screen.getByText('Plan real: Professional. Plan efectivo: Professional. Acceso operativo: Bloqueado por pago pendiente.')).toBeTruthy();
  });

  it('muestra el último canal desconectado como historial y no como canal activo', () => {
    render(
      <MemoryRouter>
        <OwnerWhatsAppSettings
          {...buildProps({
            channel: null,
            latestDisconnectedChannel: {
              status: 'DESCONECTADO',
              statusLabel: 'Desconectado',
              displayPhoneNumber: '+1 555-650-5939',
              verifiedName: 'Test Number',
              phoneNumberIdMasked: 'phon***3689',
              businessAccountIdMasked: 'waba***1735',
              lastError: 'Desconectado desde Configuración del Owner.',
              connectedAtLabel: '26/06/2026, 10:00',
              webhookSubscribedAtLabel: '26/06/2026, 10:00',
              disconnectedAtLabel: '27/06/2026, 11:30',
            },
          })}
        />
      </MemoryRouter>,
    );

    expect(screen.getAllByText('No hay WhatsApp activo para este salón.').length).toBeGreaterThan(0);
    expect(screen.getByText('Último canal desconectado')).toBeTruthy();
    expect(screen.getByText('+1 555-650-5939 — Test Number')).toBeTruthy();
    expect(screen.getByText('Motivo: Desconectado desde Configuración del Owner.')).toBeTruthy();
    expect(screen.queryByText('Número conectado: +1 555-650-5939')).toBeNull();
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

  it('completa Embedded Signup con el code devuelto por Meta sin exponer tokens', async () => {
    vi.mocked(runMetaEmbeddedSignupFlow).mockResolvedValueOnce({
      kind: 'completed',
      code: 'meta-code-123',
      redirectUri: 'https://app.barberos.fashion/app/configuracion/whatsapp',
      sessionInfo: null,
    });
    const onStartEmbeddedSignup = vi.fn(async () => ({
      clientConfig: {
        appId: 'meta-app-id',
        configId: 'meta-config-id',
      },
      graphApiVersion: 'v25.0',
      redirectUri: 'https://app.barberos.fashion/app/configuracion/whatsapp',
    }));
    const onCompleteEmbeddedSignup = vi.fn(async () => {});

    render(
      <MemoryRouter>
        <OwnerWhatsAppSettings
          {...buildProps({
            channel: null,
            onStartEmbeddedSignup,
            onCompleteEmbeddedSignup,
          })}
        />
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Conectar WhatsApp del salón' }));

    await waitFor(() => {
      expect(onStartEmbeddedSignup).toHaveBeenCalledOnce();
      expect(runMetaEmbeddedSignupFlow).toHaveBeenCalledWith({
        appId: 'meta-app-id',
        configId: 'meta-config-id',
        graphApiVersion: 'v25.0',
        redirectUri: 'https://app.barberos.fashion/app/configuracion/whatsapp',
      });
      expect(onCompleteEmbeddedSignup).toHaveBeenCalledWith({
        code: 'meta-code-123',
          redirectUri: 'https://app.barberos.fashion/app/configuracion/whatsapp',
        sessionInfo: null,
      });
    });
  });

  it('muestra feedback claro si falta configuración Meta', async () => {
    vi.mocked(runMetaEmbeddedSignupFlow).mockResolvedValueOnce({
      kind: 'missing_config',
      message: 'La configuración de Meta para conectar el WhatsApp del salón no está completa en este entorno.',
    });

    render(
      <MemoryRouter>
        <OwnerWhatsAppSettings {...buildProps({ channel: null })} />
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Conectar WhatsApp del salón' }));

    expect(await screen.findByText('La configuración de Meta para conectar el WhatsApp del salón no está completa en este entorno.')).toBeTruthy();
  });

  it('muestra feedback claro cuando el usuario cancela el flujo de Meta', async () => {
    vi.mocked(runMetaEmbeddedSignupFlow).mockResolvedValueOnce({
      kind: 'cancelled',
    });
    const onCompleteEmbeddedSignup = vi.fn(async () => {});

    render(
      <MemoryRouter>
        <OwnerWhatsAppSettings {...buildProps({ channel: null, onCompleteEmbeddedSignup })} />
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Conectar WhatsApp del salón' }));

    expect(await screen.findByText('La conexión de WhatsApp del salón no se completó.')).toBeTruthy();
    expect(onCompleteEmbeddedSignup).not.toHaveBeenCalled();
  });
});
