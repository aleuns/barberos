// @vitest-environment jsdom

import React from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SystemAccountsPage } from './SystemAccountsPage';

const { getMock, postMock, startOwnerImpersonationMock, navigateMock, confirmMock, promptMock } = vi.hoisted(() => ({
  getMock: vi.fn(),
  postMock: vi.fn(),
  startOwnerImpersonationMock: vi.fn(),
  navigateMock: vi.fn(),
  confirmMock: vi.fn(),
  promptMock: vi.fn(),
}));

vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual<typeof import('react-router-dom')>('react-router-dom');
  return {
    ...actual,
    useNavigate: () => navigateMock,
  };
});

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
    navigateMock.mockReset();
    confirmMock.mockReset();
    promptMock.mockReset();
    confirmMock.mockReturnValue(true);
    promptMock.mockReturnValue('Motivo administrativo de prueba');
    vi.stubGlobal('confirm', confirmMock);
    vi.stubGlobal('prompt', promptMock);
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
    vi.unstubAllGlobals();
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

  it('abre usuarios globales filtrados por cuenta sin impersonar', async () => {
    render(
      <MemoryRouter initialEntries={['/app/sistema/cuentas']}>
        <SystemAccountsPage />
      </MemoryRouter>,
    );

    await waitFor(() => expect(getMock).toHaveBeenCalledWith('/system/subscriptions'));

    fireEvent.click(screen.getAllByRole('button', { name: 'Usuarios' })[0]!);

    expect(startOwnerImpersonationMock).not.toHaveBeenCalled();
    expect(navigateMock).toHaveBeenCalledWith('/app/sistema/usuarios?accountId=account-1');
  });

  it('abre detalle seguro con beneficios y permite revocar overlay activo', async () => {
    getMock.mockImplementation((url: string) => {
      if (url === '/system/subscriptions') {
        return Promise.resolve({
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
                  status: 'PENDING_PAYMENT',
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
      }

      if (url === '/system/accounts/account-1') {
        return Promise.resolve({
          data: {
            id: 'account-1',
            businessName: 'Barberia Centro',
            realPlan: 'PROFESSIONAL',
            effectivePlan: 'MULTI_BRANCH',
            isActive: true,
            owner: {
              id: 'owner-1',
              nombre: 'Ana',
              apellido: 'Perez',
              email: 'ana@example.com',
            },
            subscription: {
              id: 'sub-1',
              status: 'PENDING_PAYMENT',
              changeStatus: 'NONE',
              nextBillingAt: '2026-06-15T00:00:00.000Z',
              currentPeriodEnd: '2026-06-30T00:00:00.000Z',
              gracePeriodEndsAt: null,
              provider: 'MERCADO_PAGO',
              providerReferenceId: 'pref-1',
              recurringAmount: 10000,
              recurringCurrency: 'ARS',
              planPriceAtSubscription: 10000,
              planCurrencyAtSubscription: 'ARS',
            },
            effectiveAccess: {
              canAccessDashboard: true,
              status: 'ACTIVE',
              reason: 'ACCESS_OVERLAY',
              redirectTo: '/app',
              accessOverlay: {
                status: 'ACTIVE',
                displayName: 'Atlas Barber Club',
                reasonCode: 'DETAIL_1',
                effectivePlan: 'MULTI_BRANCH',
                startsAt: '2026-06-01T00:00:00.000Z',
                endsAt: '2026-06-10T00:00:00.000Z',
                permanent: false,
              },
            },
            activeBenefitAssignment: {
              id: 'assignment-1',
              status: 'ACTIVE',
              reason: 'Cortesía comercial',
              startsAt: '2026-06-01T00:00:00.000Z',
              endsAt: '2026-06-10T00:00:00.000Z',
              permanent: false,
              grantedByUser: {
                id: 'super-1',
                nombre: 'Super',
                apellido: 'Admin',
                email: 'super@example.com',
              },
              revokedAt: null,
              revokedByUser: null,
              revokeReason: null,
              template: {
                id: 'template-1',
                code: 'DETAIL_1',
                name: 'Atlas Barber Club',
                accessStatus: 'ACTIVE',
                effectivePlan: 'MULTI_BRANCH',
                allowsPermanent: true,
              },
              accessOverlay: {
                id: 'overlay-1',
                status: 'ACTIVE',
                displayName: 'Atlas Barber Club',
                reasonCode: 'DETAIL_1',
                accessStatus: 'ACTIVE',
                effectivePlan: 'MULTI_BRANCH',
                startsAt: '2026-06-01T00:00:00.000Z',
                endsAt: '2026-06-10T00:00:00.000Z',
                permanent: false,
                isApplicableNow: true,
              },
            },
            benefitHistory: [
              {
                id: 'assignment-1',
                status: 'ACTIVE',
                reason: 'Cortesía comercial',
                startsAt: '2026-06-01T00:00:00.000Z',
                endsAt: '2026-06-10T00:00:00.000Z',
                permanent: false,
                grantedByUser: {
                  id: 'super-1',
                  nombre: 'Super',
                  apellido: 'Admin',
                  email: 'super@example.com',
                },
                revokedAt: null,
                revokedByUser: null,
                revokeReason: null,
                template: {
                  id: 'template-1',
                  code: 'DETAIL_1',
                  name: 'Atlas Barber Club',
                  accessStatus: 'ACTIVE',
                  effectivePlan: 'MULTI_BRANCH',
                  allowsPermanent: true,
                },
                accessOverlay: {
                  id: 'overlay-1',
                  status: 'ACTIVE',
                  displayName: 'Atlas Barber Club',
                  reasonCode: 'DETAIL_1',
                  accessStatus: 'ACTIVE',
                  effectivePlan: 'MULTI_BRANCH',
                  startsAt: '2026-06-01T00:00:00.000Z',
                  endsAt: '2026-06-10T00:00:00.000Z',
                  permanent: false,
                  isApplicableNow: true,
                },
              },
            ],
          },
        });
      }

      return Promise.reject(new Error(`Unexpected GET ${url}`));
    });

    postMock.mockResolvedValue({ data: { ok: true } });

    render(
      <MemoryRouter initialEntries={['/app/sistema/cuentas']}>
        <SystemAccountsPage />
      </MemoryRouter>,
    );

    await waitFor(() => expect(getMock).toHaveBeenCalledWith('/system/subscriptions'));

    screen.getAllByRole('button', { name: 'Ver detalle' })[0]?.click();

    await waitFor(() => expect(getMock).toHaveBeenCalledWith('/system/accounts/account-1'));

    expect(screen.getByRole('heading', { name: 'Beneficios y acceso promocional' })).not.toBeNull();
    expect(document.body.textContent?.includes('Los beneficios comerciales no modifican Mercado Pago, Rebill ni la suscripción real. Sólo afectan el acceso efectivo dentro de la plataforma.')).toBe(true);
    expect(document.body.textContent?.includes('Plan real')).toBe(true);
    expect(document.body.textContent?.includes('Plan efectivo calculado')).toBe(true);
    expect(document.body.textContent?.includes('Atlas Barber Club')).toBe(true);
    expect(screen.getByRole('link', { name: 'Otorgar beneficio' }).getAttribute('href')).toBe('/app/sistema/beneficios?accountId=account-1');

    screen.getByRole('button', { name: 'Revocar overlay activo' }).click();

    await waitFor(() => expect(postMock).toHaveBeenCalledWith('/system/benefits/assignments/assignment-1/revoke', {
      reason: 'Revocación manual desde detalle seguro de cuenta',
    }));
  });

  it('excluye eliminadas por defecto y permite verlas desde el filtro de estado', async () => {
    getMock.mockResolvedValue({
      data: {
        items: [
          {
            accountId: 'account-active',
            businessName: 'Barberia Visible',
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
            subscription: null,
          },
          {
            accountId: 'account-deleted',
            businessName: 'Barberia Oculta',
            owner: {
              id: 'owner-2',
              nombre: 'Luis',
              apellido: 'Suarez',
              email: 'luis@example.com',
            },
            plan: 'PROFESSIONAL',
            isActive: false,
            deletedAt: '2026-06-01T00:00:00.000Z',
            deletionRequestedAt: '2026-06-01T00:00:00.000Z',
            deletionReason: 'Cierre definitivo',
            activeBarberiaCount: 0,
            barberCount: 0,
            userCount: 0,
            maxBranches: 1,
            maxBarbers: 5,
            maxUsers: 5,
            subscription: null,
          },
        ],
      },
    });

    render(
      <MemoryRouter initialEntries={['/app/sistema/cuentas']}>
        <SystemAccountsPage />
      </MemoryRouter>,
    );

    await waitFor(() => expect(getMock).toHaveBeenCalledWith('/system/subscriptions'));

    expect(screen.getAllByText('Barberia Visible').length).toBeGreaterThan(0);
    expect(screen.queryByText('Barberia Oculta')).toBeNull();

    fireEvent.change(screen.getByDisplayValue('Operativas y desactivadas'), {
      target: { value: 'DELETED' },
    });

    expect(screen.queryByText('Barberia Visible')).toBeNull();
    expect(screen.getAllByText('Barberia Oculta').length).toBeGreaterThan(0);
    expect(screen.queryByRole('button', { name: 'Entrar' })).toBeNull();
  });

  it('muestra acciones contextuales para desactivar, eliminar y reactivar cuentas', async () => {
    getMock.mockResolvedValue({
      data: {
        items: [
          {
            accountId: 'account-active',
            businessName: 'Barberia Activa',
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
            subscription: null,
          },
          {
            accountId: 'account-inactive',
            businessName: 'Barberia Inactiva',
            owner: {
              id: 'owner-2',
              nombre: 'Luis',
              apellido: 'Suarez',
              email: 'luis@example.com',
            },
            plan: 'PROFESSIONAL',
            isActive: false,
            deletedAt: null,
            deletionRequestedAt: '2026-06-01T00:00:00.000Z',
            deletionReason: 'Pausa administrativa',
            activeBarberiaCount: 1,
            barberCount: 1,
            userCount: 1,
            maxBranches: 1,
            maxBarbers: 5,
            maxUsers: 5,
            subscription: null,
          },
        ],
      },
    });
    postMock.mockResolvedValue({ data: { ok: true } });

    render(
      <MemoryRouter initialEntries={['/app/sistema/cuentas?status=ALL']}>
        <SystemAccountsPage />
      </MemoryRouter>,
    );

    await waitFor(() => expect(getMock).toHaveBeenCalledWith('/system/subscriptions'));

    fireEvent.click(screen.getAllByRole('button', { name: 'Desactivar' })[0]!);

    await waitFor(() => expect(postMock).toHaveBeenCalledWith('/system/accounts/account-active/deactivate', {
      reason: 'Motivo administrativo de prueba',
    }));

    fireEvent.click(screen.getAllByRole('button', { name: 'Eliminar' })[0]!);

    await waitFor(() => expect(postMock).toHaveBeenCalledWith('/system/accounts/account-inactive/soft-delete', {
      reason: 'Motivo administrativo de prueba',
    }));

    fireEvent.click(screen.getAllByRole('button', { name: 'Reactivar' })[0]!);

    await waitFor(() => expect(postMock).toHaveBeenCalledWith('/system/accounts/account-inactive/restore', {
      restoreSubscription: false,
    }));
  });

  it('muestra el estado administrativo en el detalle seguro', async () => {
    getMock.mockImplementation((url: string) => {
      if (url === '/system/subscriptions') {
        return Promise.resolve({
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
                isActive: false,
                deletedAt: '2026-06-05T00:00:00.000Z',
                deletionRequestedAt: '2026-06-04T00:00:00.000Z',
                deletionReason: 'Cuenta archivada por cierre',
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
      }

      if (url === '/system/accounts/account-1') {
        return Promise.resolve({
          data: {
            id: 'account-1',
            businessName: 'Barberia Centro',
            realPlan: 'PROFESSIONAL',
            effectivePlan: 'PROFESSIONAL',
            isActive: false,
            deletedAt: '2026-06-05T00:00:00.000Z',
            deletionRequestedAt: '2026-06-04T00:00:00.000Z',
            deletionReason: 'Cuenta archivada por cierre',
            owner: {
              id: 'owner-1',
              nombre: 'Ana',
              apellido: 'Perez',
              email: 'ana@example.com',
            },
            subscription: {
              id: 'sub-1',
              status: 'ACTIVE',
              changeStatus: 'NONE',
              nextBillingAt: '2026-06-15T00:00:00.000Z',
              currentPeriodEnd: '2026-06-30T00:00:00.000Z',
              gracePeriodEndsAt: null,
              provider: 'MERCADO_PAGO',
              providerReferenceId: 'pref-1',
              recurringAmount: 10000,
              recurringCurrency: 'ARS',
              planPriceAtSubscription: 10000,
              planCurrencyAtSubscription: 'ARS',
            },
            effectiveAccess: {
              canAccessDashboard: false,
              status: 'SUSPENDED',
              reason: 'ACCOUNT_DELETED',
              redirectTo: '/payment/suspended',
            },
            activeBenefitAssignment: null,
            benefitHistory: [],
          },
        });
      }

      return Promise.reject(new Error(`Unexpected GET ${url}`));
    });

    render(
      <MemoryRouter initialEntries={['/app/sistema/cuentas?status=ALL']}>
        <SystemAccountsPage />
      </MemoryRouter>,
    );

    await waitFor(() => expect(getMock).toHaveBeenCalledWith('/system/subscriptions'));

    fireEvent.click(screen.getAllByRole('button', { name: 'Ver detalle' })[0]!);

    await waitFor(() => expect(getMock).toHaveBeenCalledWith('/system/accounts/account-1'));

    expect(screen.getByRole('heading', { name: 'Bloqueo operativo y visibilidad' })).not.toBeNull();
    expect(document.body.textContent?.includes('Estado administrativo')).toBe(true);
    expect(document.body.textContent?.includes('Cuenta archivada por cierre')).toBe(true);
    expect(screen.getByRole('button', { name: 'Restaurar cuenta' })).not.toBeNull();
  });
});
