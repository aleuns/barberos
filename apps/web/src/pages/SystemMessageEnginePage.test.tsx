// @vitest-environment jsdom

import React from 'react';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SystemMercadoPagoPage } from './SystemMercadoPagoPage';
import { SystemMessageEnginePage } from './SystemMessageEnginePage';

const { getMock, putMock, postMock } = vi.hoisted(() => ({
  getMock: vi.fn(),
  putMock: vi.fn(),
  postMock: vi.fn(),
}));

vi.mock('../lib/api', () => ({
  api: {
    get: (...args: unknown[]) => getMock(...args),
    put: (...args: unknown[]) => putMock(...args),
    post: (...args: unknown[]) => postMock(...args),
  },
}));

function buildApiResponse(url: string) {
  if (url === '/system/communications/whatsapp/status') {
    return Promise.resolve({
      data: {
        source: 'database',
        sourceLabel: 'DB_ENCRYPTED',
        operational: true,
        provider: 'META_CLOUD',
        enabled: true,
        phoneNumberId: '1234567890',
        businessAccountId: '9876543210',
        webhookUrl: 'https://api.barberos.fashion/api/communications/whatsapp/webhook',
        warningMessage: null,
        errorMessage: null,
        capabilities: {
          professionalInvitations: {
            whatsappEnabled: true,
            emailEnabled: true,
            defaultChannelMode: 'EMAIL_WHATSAPP',
          },
        },
        sources: {
          provider: 'database',
          enabled: 'database',
          phoneNumberId: 'database',
          businessAccountId: 'database',
          webhookUrl: 'database',
          accessToken: 'database',
          verifyToken: 'database',
          appSecret: 'database',
        },
        secrets: {
          accessToken: { maskedValue: '••••9876', lastFour: '9876' },
          verifyToken: { maskedValue: '••••1234', lastFour: '1234' },
          appSecret: { maskedValue: '••••4321', lastFour: '4321' },
        },
      },
    });
  }

  if (url === '/system/smtp') {
    return Promise.resolve({
      data: {
        source: 'database',
        sourceLabel: 'DB_ENCRYPTED',
        operational: true,
        host: 'smtp.example.com',
        port: 587,
        secure: false,
        from: 'hola@example.com',
        replyTo: 'soporte@example.com',
        warningMessage: null,
        errorMessage: null,
        sources: {
          host: 'database',
          port: 'database',
          secure: 'database',
          user: 'database',
          pass: 'database',
          from: 'database',
          replyTo: 'database',
        },
        secrets: {
          user: { maskedValue: '••••mail', lastFour: 'mail' },
          pass: { maskedValue: '••••pass', lastFour: 'pass' },
        },
      },
    });
  }

  if (url === '/system/runtime-secrets') {
    return Promise.resolve({
      data: {
        jwtSecretConfigured: true,
        jwtSecretSource: { type: 'process', label: 'process.env', fingerprint: 'abc123' },
        systemSecretEncryptionKeyConfigured: true,
        systemSecretEncryptionKeySource: { type: 'process', label: 'process.env', fingerprint: 'def456' },
        totpAvailable: true,
        loadedEnvFiles: ['.env'],
      },
    });
  }

  if (url === '/system/mercadopago') {
    return Promise.resolve({
      data: {
        source: 'database',
        operational: true,
        environment: 'sandbox',
        strictCredentialValidation: true,
        sellerUserId: null,
        sellerUserIdMasked: null,
        backUrl: null,
        notificationUrl: null,
        successUrl: null,
        failureUrl: null,
        pendingUrl: null,
        enabledCountries: ['AR'],
        lastError: null,
        databaseConfigured: true,
        environmentFallbackAvailable: false,
        warningCode: null,
        warningMessage: null,
        warningHint: null,
        errorCode: null,
        errorMessage: null,
        sources: {
          environment: 'database',
          sellerUserId: 'database',
          backUrl: 'database',
          notificationUrl: 'database',
          successUrl: 'database',
          failureUrl: 'database',
          pendingUrl: 'database',
          enabledCountries: 'database',
          accessToken: 'database',
          publicKey: 'database',
          clientSecret: 'database',
          webhookSecret: 'database',
        },
        secrets: {
          accessToken: { maskedValue: '••••APP_USR', lastFour: '1234' },
          publicKey: { maskedValue: '••••PUB', lastFour: '4567' },
          clientSecret: { maskedValue: '••••client', lastFour: '8910' },
          webhookSecret: { maskedValue: '••••hook', lastFour: '1111' },
        },
      },
    });
  }

  if (url === '/system/rebill') {
    return Promise.resolve({
      data: {
        source: 'database',
        operational: true,
        enabled: true,
        environment: 'sandbox',
        apiBaseUrl: 'https://api.rebill.com/v3',
        checkoutBaseUrl: 'https://checkout.rebill.com',
        webhookUrl: 'https://api.barberos.fashion/api/rebill/webhook',
        allowPlanSync: true,
        lastError: null,
        databaseConfigured: true,
        environmentFallbackAvailable: false,
        warningCode: null,
        warningMessage: null,
        warningHint: null,
        errorCode: null,
        errorMessage: null,
        sources: {
          enabled: 'database',
          environment: 'database',
          apiBaseUrl: 'database',
          checkoutBaseUrl: 'database',
          webhookUrl: 'database',
          allowPlanSync: 'database',
          secretKey: 'database',
          publicKey: 'database',
          webhookSecret: 'database',
        },
        secrets: {
          secretKey: { maskedValue: '••••sk_test', lastFour: '2222' },
          publicKey: { maskedValue: '••••pk_test', lastFour: '3333' },
          webhookSecret: { maskedValue: '••••webhook', lastFour: '4444' },
        },
      },
    });
  }

  if (url === '/system/communications/whatsapp/events') {
    return Promise.resolve({
      data: {
        items: [],
        page: 1,
        pageSize: 20,
        total: 0,
        totalPages: 0,
      },
    });
  }

  return Promise.reject(new Error(`Unhandled GET ${url}`));
}

describe('SystemMessageEnginePage', () => {
  beforeEach(() => {
    getMock.mockReset();
    putMock.mockReset();
    postMock.mockReset();
    getMock.mockImplementation((url: string) => buildApiResponse(url));
  });

  afterEach(() => {
    cleanup();
  });

  it('muestra Motor de Mensajería como sección propia de Configuraciones al mismo nivel que Planes y Providers SaaS', async () => {
    render(
      <MemoryRouter initialEntries={['/app/sistema/configuraciones/mensajeria']}>
        <SystemMessageEnginePage />
      </MemoryRouter>,
    );

    await waitFor(() => expect(getMock).toHaveBeenCalledWith('/system/communications/whatsapp/status'));
    const navigation = screen.getByRole('navigation', { name: 'Navegación de Configuraciones' });
    const labels = within(navigation).getAllByRole('link').map((item) => item.textContent);

    expect(labels).toEqual([
      'Planes',
      'Especialidades',
      'Presets de servicios',
      'Providers SaaS',
      'Motor de Mensajería',
      'Sesiones de WhatsApp',
      'Asistente de landing',
      'Variables de entorno',
      'Backups',
      'Auditoría técnica',
      'Versiones',
      'Seguridad',
      'Alertas técnicas',
    ]);
  });

  it('muestra WhatsApp, SMTP e In-App sin exponer tokens ni secrets y ofrece links a configuración técnica', async () => {
    render(
      <MemoryRouter initialEntries={['/app/sistema/configuraciones/mensajeria']}>
        <SystemMessageEnginePage />
      </MemoryRouter>,
    );

    await waitFor(() => expect(screen.getByText('Canal predeterminado global')).not.toBeNull());
    expect(screen.getByText('WhatsApp')).not.toBeNull();
    expect(screen.getByText('SMTP')).not.toBeNull();
    expect(screen.getByText('In-App')).not.toBeNull();
    expect(screen.queryByText(/APP_USR|sk_test|WHATSAPP_ACCESS_TOKEN|SMTP_PASS/i)).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Canales' }));
    const whatsappLink = await screen.findByRole('link', { name: 'Configurar WhatsApp' });
    const smtpLink = screen.getByRole('link', { name: 'Configurar SMTP' });
    expect(whatsappLink.getAttribute('href')).toBe('/app/sistema/configuraciones/variables-entorno');
    expect(smtpLink.getAttribute('href')).toBe('/app/sistema/configuraciones/variables-entorno');
  });

  it('deja Variables de entorno como infraestructura técnica y sin formulario funcional de mensajería', async () => {
    render(
      <MemoryRouter initialEntries={['/app/sistema/configuraciones/variables-entorno']}>
        <SystemMercadoPagoPage />
      </MemoryRouter>,
    );

    await waitFor(() => expect(screen.getByText('Variables de Entorno')).not.toBeNull());
    expect(screen.queryByText('Invitaciones profesionales por WhatsApp')).toBeNull();
    expect(screen.queryByText('Invitaciones profesionales por correo electrónico')).toBeNull();
    expect(screen.queryByText('Guardar política funcional')).toBeNull();
  });
});