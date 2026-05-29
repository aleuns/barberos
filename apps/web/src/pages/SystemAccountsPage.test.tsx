// @vitest-environment jsdom

import React from 'react';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SystemAccountsPage } from './SystemAccountsPage';

const { getMock, postMock, startOwnerImpersonationMock } = vi.hoisted(() => ({
  getMock: vi.fn(),
  postMock: vi.fn(),
  startOwnerImpersonationMock: vi.fn(),
}));

vi.mock('../lib/api', () => ({
  api: {
    get: (...args: unknown[]) => getMock(...args),
    post: (...args: unknown[]) => postMock(...args),
  },
}));

vi.mock('../lib/auth', () => ({
  useAuth: () => ({
    startOwnerImpersonation: startOwnerImpersonationMock,
  }),
}));

describe('SystemAccountsPage', () => {
  beforeEach(() => {
    getMock.mockReset();
    postMock.mockReset();
    startOwnerImpersonationMock.mockReset();
    getMock.mockResolvedValue({
      data: {
        items: [
          {
            accountId: 'account-1',
            businessName: 'Barberia Centro',
            owner: {
              id: 'owner-1',
              nombre: 'Ana',
              apellido: 'Perez',
              email: 'ana@example.com',
            },
            plan: 'PROFESSIONAL',
            isActive: true,
            deletedAt: null,
            deletionRequestedAt: null,
            deletionReason: null,
            activeBarberiaCount: 1,
            barberCount: 3,
            userCount: 2,
            maxBranches: 1,
            maxBarbers: 5,
            maxUsers: 5,
            subscription: {
              id: 'sub-1',
              status: 'ACTIVE',
              changeStatus: 'NONE',
              nextBillingAt: '2026-06-15T00:00:00.000Z',
              currentPeriodEnd: '2026-06-30T00:00:00.000Z',
              providerReferenceId: 'pref-1',
              recurringAmount: 10000,
              recurringCurrency: 'ARS',
              planPriceAtSubscription: 10000,
              planCurrencyAtSubscription: 'ARS',
            },
          },
        ],
      },
    });
  });

  afterEach(() => {
    cleanup();
  });

  it('mantiene Cuentas operativo sin tabs analiticos y con link a estadisticas', async () => {
    render(
      <MemoryRouter initialEntries={['/app/sistema/cuentas']}>
        <SystemAccountsPage />
      </MemoryRouter>,
    );

    await waitFor(() => expect(getMock).toHaveBeenCalledWith('/system/subscriptions'));

    expect(screen.getByRole('heading', { name: 'Cuentas' })).not.toBeNull();
    expect(document.body.textContent?.includes('Superadmin')).toBe(true);
    expect(document.body.textContent?.includes('Operación')).toBe(true);
    expect(screen.getByRole('link', { name: 'Ver estadísticas' }).getAttribute('href')).toBe('/app/sistema/dashboard/cuentas');
    expect(screen.queryByRole('link', { name: 'Resumen ejecutivo' })).toBeNull();
    expect(screen.queryByRole('link', { name: 'Ventas SaaS' })).toBeNull();
    expect(screen.queryByRole('link', { name: 'Suscripciones' })).toBeNull();
    expect(screen.queryByRole('link', { name: 'Referidos' })).toBeNull();
    expect(screen.getAllByText('3/5').length).toBeGreaterThan(0);
    expect(screen.getAllByText('2').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Prof').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Estado').length).toBeGreaterThan(0);
    expect(screen.queryByText('uso del plan')).toBeNull();
    expect(screen.queryByText('usuarios activos')).toBeNull();
  });
});
