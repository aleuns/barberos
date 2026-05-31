// @vitest-environment jsdom

import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PaymentPendingPage } from './PaymentPendingPage';

const { authState, apiGetMock, apiPostMock } = vi.hoisted(() => ({
  authState: {
    token: 'token',
    account: {
      id: 'acct_1',
      plan: 'PROFESSIONAL',
      countryCode: 'AR',
      subscription: {
        status: 'PENDING_PAYMENT',
        provider: 'MERCADO_PAGO',
        checkoutUrl: 'https://www.mercadopago.com/subscriptions/checkout?preapproval_id=pre_1',
      },
    } as any,
  },
  apiGetMock: vi.fn(),
  apiPostMock: vi.fn(),
}));

vi.mock('../components/MercadoPagoDiagnosticPanel', () => ({
  MercadoPagoDiagnosticPanel: () => null,
}));

vi.mock('../lib/auth', () => ({
  useAuth: () => authState,
}));

vi.mock('../lib/api', () => ({
  api: {
    get: apiGetMock,
    post: apiPostMock,
  },
}));

vi.mock('../lib/mercadoPagoDevice', () => ({
  useMercadoPagoDeviceSessionId: vi.fn(() => 'device-session-123456'),
}));

vi.mock('../lib/accountPlan', () => ({
  resolveCheckoutPlanId: vi.fn(() => 'professional_monthly'),
}));

vi.mock('../lib/humanizeApiError', () => ({
  humanizeApiError: vi.fn((value: unknown) => String(value ?? 'error')),
}));

vi.mock('../lib/mercadoPagoMessages', () => ({
  extractMercadoPagoReturnParams: vi.fn(() => ({})),
  humanizeMercadoPagoReturn: vi.fn(() => 'Estamos esperando la confirmación del pago para activar tu suscripción. Cuando se apruebe, podrás seguir al dashboard.'),
  humanizeMercadoPagoStatusDetail: vi.fn(() => ''),
  resolveMercadoPagoPaymentId: vi.fn(() => null),
}));

describe('PaymentPendingPage', () => {
  beforeEach(() => {
    apiGetMock.mockReset();
    apiPostMock.mockReset();
    apiGetMock.mockResolvedValue({
      data: {
        subscription: {
          id: 'sub_1',
          plan: 'PROFESSIONAL',
          countryCode: 'AR',
          status: 'PENDING_PAYMENT',
          provider: 'MERCADO_PAGO',
          providerReferenceType: 'PREAPPROVAL',
          providerReferenceId: 'pre_1',
          checkoutUrl: 'https://www.mercadopago.com/subscriptions/checkout?preapproval_id=pre_1',
          providerPaymentId: 'pay_1',
          lastProviderStatus: 'recycling',
          lastPaymentStatus: 'recycling',
          recurringAmount: 30000,
          recurringCurrency: 'ARS',
        },
      },
    });
  });

  afterEach(() => {
    cleanup();
  });

  it('muestra un mensaje claro cuando Mercado Pago deja el cobro en recycling', async () => {
    render(
      <MemoryRouter initialEntries={['/payment/pending']}>
        <PaymentPendingPage />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText('Mercado Pago rechazó el cobro. Podés elegir otro medio de pago o intentar nuevamente.')).toBeTruthy();
    });

    expect(screen.getByText('Último estado de cobro:')).toBeTruthy();
    expect(screen.getByText('recycling')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Pagar' })).toBeTruthy();
  });

  it('muestra el mensaje antifraude y deshabilita pagar si existe cooldown por high risk', async () => {
    apiGetMock.mockResolvedValueOnce({
      data: {
        subscription: {
          id: 'sub_1',
          plan: 'PROFESSIONAL',
          countryCode: 'AR',
          status: 'PENDING_PAYMENT',
          provider: 'MERCADO_PAGO',
          providerReferenceType: 'PREAPPROVAL',
          providerReferenceId: 'pre_1',
          checkoutUrl: 'https://www.mercadopago.com/subscriptions/checkout?preapproval_id=pre_1',
          providerPaymentId: 'pay_1',
          lastProviderStatus: 'rejected',
          lastPaymentStatus: 'cc_rejected_high_risk',
          paymentRetryBlockedReason: 'cc_rejected_high_risk',
          paymentRetryBlockedUntil: '2026-05-31T15:00:00.000Z',
          paymentRetryBlockedMessage: 'Mercado Pago rechazó el pago por validación de seguridad. Para evitar nuevos rechazos, esperá unas horas o probá con otro medio más adelante.',
          recurringAmount: 30000,
          recurringCurrency: 'ARS',
        },
      },
    });

    render(
      <MemoryRouter initialEntries={['/payment/pending']}>
        <PaymentPendingPage />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText('Mercado Pago rechazó el pago por validación de seguridad. Para evitar nuevos rechazos, esperá unas horas o probá con otro medio más adelante.')).toBeTruthy();
    });

    expect((screen.getByRole('button', { name: 'Pagar' }) as HTMLButtonElement).disabled).toBe(true);
    expect(apiPostMock).not.toHaveBeenCalled();
  });

  it('permite reintentar cuando la suscripción inicial quedó cancelada antes de activarse', async () => {
    apiGetMock.mockResolvedValueOnce({
      data: {
        subscription: {
          id: 'sub_1',
          plan: 'PROFESSIONAL',
          countryCode: 'AR',
          status: 'CANCELLED',
          provider: 'MERCADO_PAGO',
          providerReferenceType: 'PREAPPROVAL',
          providerReferenceId: null,
          checkoutUrl: null,
          activatedAt: null,
          lastProviderStatus: 'cancelled',
          lastPaymentStatus: 'cancelled',
          recurringAmount: 30000,
          recurringCurrency: 'ARS',
        },
      },
    });

    render(
      <MemoryRouter initialEntries={['/payment/pending']}>
        <PaymentPendingPage />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText('No pudimos activar tu suscripción. Podés reintentar el pago o elegir otro medio.')).toBeTruthy();
    });

    expect((screen.getByRole('button', { name: 'Pagar' }) as HTMLButtonElement).disabled).toBe(false);
  });
});
