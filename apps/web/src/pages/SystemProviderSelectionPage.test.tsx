// @vitest-environment jsdom

import React from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SystemProviderSelectionPage } from './SystemProviderSelectionPage';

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

describe('SystemProviderSelectionPage', () => {
  beforeEach(() => {
    getMock.mockReset();
    putMock.mockReset();
    postMock.mockReset();
  });

  afterEach(() => {
    cleanup();
  });

  it('carga el resumen operativo y guarda una policy actualizada', async () => {
    const summary = {
      policy: {
        AR: 'MERCADO_PAGO',
        BR: 'REBILL',
      },
      defaults: {
        AR: 'MERCADO_PAGO',
        BR: 'REBILL',
      },
      countries: [
        {
          countryCode: 'AR',
          currency: 'ARS',
          providerDefault: 'MERCADO_PAGO',
          providerRecommended: 'MERCADO_PAGO',
          status: 'RECOMMENDED',
        },
        {
          countryCode: 'BR',
          currency: 'BRL',
          providerDefault: 'REBILL',
          providerRecommended: 'REBILL',
          status: 'RECOMMENDED',
        },
      ],
      operationalStatus: {
        mercadoPago: {
          enabled: true,
          configured: true,
          operational: true,
          warningCode: null,
          warningMessage: null,
          errorCode: null,
          errorMessage: null,
        },
        rebill: {
          enabled: true,
          configured: true,
          operational: true,
          warningCode: null,
          warningMessage: null,
          errorCode: null,
          errorMessage: null,
          plans: [],
        },
        warnings: [],
      },
      audit: [],
      updatedAt: '2026-05-28T12:00:00.000Z',
      updatedBy: 'user-1',
    };

    getMock.mockResolvedValue({ data: summary });
    putMock.mockResolvedValue({ data: summary });

    render(
      <MemoryRouter initialEntries={['/app/sistema/configuraciones/providers-saas']}>
        <SystemProviderSelectionPage />
      </MemoryRouter>,
    );

    await waitFor(() => expect(getMock).toHaveBeenCalledWith('/system/subscription-provider-selection'));
    expect(screen.getByRole('heading', { name: 'Providers SaaS' })).not.toBeNull();
    expect(screen.getByText('Policy global por país')).not.toBeNull();
    expect(screen.queryByText(/TEST-REBILL-SECRET|APP_USR|sk_test/i)).toBeNull();

    fireEvent.change(screen.getByLabelText('Provider BR'), { target: { value: 'MANUAL' } });
    fireEvent.click(screen.getByRole('button', { name: 'Guardar policy' }));

    await waitFor(() => expect(putMock).toHaveBeenCalledWith('/system/subscription-provider-policy', {
      policy: {
        AR: 'MERCADO_PAGO',
        BR: 'MANUAL',
      },
    }));
    await waitFor(() => expect(screen.getByText('Policy actualizada y auditada.')).not.toBeNull());
  });

  it('muestra preview bloqueado, existing provider preservado y feedback claro al limpiar override', async () => {
    const summary = {
      policy: {
        AR: 'MERCADO_PAGO',
        BR: 'REBILL',
      },
      defaults: {
        AR: 'MERCADO_PAGO',
        BR: 'REBILL',
      },
      countries: [
        {
          countryCode: 'AR',
          currency: 'ARS',
          providerDefault: 'MERCADO_PAGO',
          providerRecommended: 'MERCADO_PAGO',
          status: 'RECOMMENDED',
        },
      ],
      operationalStatus: {
        mercadoPago: {
          enabled: true,
          configured: true,
          operational: true,
          warningCode: null,
          warningMessage: null,
          errorCode: null,
          errorMessage: null,
        },
        rebill: {
          enabled: true,
          configured: true,
          operational: true,
          warningCode: null,
          warningMessage: null,
          errorCode: null,
          errorMessage: null,
          plans: [],
        },
        warnings: [],
      },
      audit: [],
      updatedAt: '2026-05-28T12:00:00.000Z',
      updatedBy: 'user-1',
    };

    getMock
      .mockResolvedValueOnce({ data: summary })
      .mockResolvedValueOnce({
        data: {
          accountId: 'account-1',
          account: {
            businessName: 'Barber Test',
            countryCode: 'BR',
            owner: {
              id: 'owner-1',
              nombre: 'Lucia',
              apellido: 'Owner',
              email: 'lucia@example.com',
            },
          },
          overrideProvider: 'REBILL',
          effectiveProvider: 'MERCADO_PAGO',
          reason: 'EXISTING_PROVIDER',
          message: 'La cuenta conserva el provider existente (MERCADO_PAGO) para evitar migraciones automáticas.',
          existingProvider: 'MERCADO_PAGO',
          updatedAt: '2026-05-28T13:00:00.000Z',
          updatedBy: 'user-1',
        },
      })
      .mockResolvedValueOnce({ data: summary });

    putMock.mockResolvedValue({
      data: {
        accountId: 'account-1',
        account: {
          businessName: 'Barber Test',
          countryCode: 'BR',
          owner: {
            id: 'owner-1',
            nombre: 'Lucia',
            apellido: 'Owner',
            email: 'lucia@example.com',
          },
        },
        overrideProvider: null,
        effectiveProvider: 'MERCADO_PAGO',
        reason: 'EXISTING_PROVIDER',
        message: 'La cuenta conserva el provider existente (MERCADO_PAGO) para evitar migraciones automáticas.',
        existingProvider: 'MERCADO_PAGO',
        updatedAt: '2026-05-28T13:05:00.000Z',
        updatedBy: 'user-1',
      },
    });

    postMock.mockResolvedValue({
      data: {
        decision: 'BLOCKED',
        code: 'PROVIDER_SELECTION_BLOCKED',
        provider: 'REBILL',
        reason: 'MISSING_REMOTE_PLAN',
        message: 'La policy del pais BR apunta a Rebill, pero falta un remotePlanId sincronizado para PROFESSIONAL (monthly, BRL).',
        countryCode: 'BR',
        currency: 'BRL',
        plan: 'PROFESSIONAL',
        billingCycle: 'monthly',
        diagnostics: {
          existingProvider: 'MERCADO_PAGO',
          accountOverrideProvider: 'REBILL',
          countryPolicyProvider: 'REBILL',
          rebillEnabled: true,
          mercadoPagoEnabled: true,
          rebillRemotePlanIdPresent: false,
        },
      },
    });

    render(
      <MemoryRouter initialEntries={['/app/sistema/configuraciones/providers-saas']}>
        <SystemProviderSelectionPage />
      </MemoryRouter>,
    );

    await waitFor(() => expect(getMock).toHaveBeenCalledWith('/system/subscription-provider-selection'));

    fireEvent.change(screen.getByPlaceholderText('accountId'), { target: { value: 'account-1' } });
    fireEvent.click(screen.getByRole('button', { name: 'Consultar override' }));

    await waitFor(() => expect(getMock).toHaveBeenCalledWith('/system/accounts/account-1/subscription-provider-override'));
    expect(screen.getByText(/Existing provider: MERCADO_PAGO/i)).not.toBeNull();
    expect(screen.getByText(/Mensaje: La cuenta conserva el provider existente/i)).not.toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Limpiar override' }));

    await waitFor(() => expect(putMock).toHaveBeenCalledWith('/system/accounts/account-1/subscription-provider-override', {
      provider: null,
    }));
    await waitFor(() => expect(screen.getByText('Override limpiado. La cuenta vuelve a resolver por existing provider o policy.')).not.toBeNull());

    fireEvent.click(screen.getByRole('button', { name: 'Ejecutar preview' }));

    await waitFor(() => expect(postMock).toHaveBeenCalledWith('/system/subscription-provider-selection/preview', {
      accountId: 'account-1',
      countryCode: 'BR',
      plan: 'PROFESSIONAL',
      billingCycle: 'monthly',
    }));

    expect(screen.getByText('PROVIDER_SELECTION_BLOCKED')).not.toBeNull();
    expect(screen.getByText(/remotePlanId/i)).not.toBeNull();
    expect(screen.getByText(/Existing provider preservado: MERCADO_PAGO/i)).not.toBeNull();
    expect(screen.getByText('Decisión por override: No')).not.toBeNull();
    expect(screen.getByText('Decisión por policy: No')).not.toBeNull();
  });
});
