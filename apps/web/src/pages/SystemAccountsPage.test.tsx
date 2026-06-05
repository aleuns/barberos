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

function buildListResponse() {
  return {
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
  };
}

function buildDetailResponse() {
  return {
    data: {
      id: 'account-1',
      businessName: 'Barberia Centro',
      realPlan: 'PROFESSIONAL',
      effectivePlan: 'MULTI_BRANCH',
      isActive: true,
      deletedAt: null,
      deletionRequestedAt: null,
      deletionReason: null,
      owner: {
        id: 'owner-1',
        nombre: 'Ana',
        apellido: 'Perez',
        email: 'ana@example.com',
      },
      stats: {
        activeBarberiaCount: 1,
        barberCount: 3,
        userCount: 2,
        maxBranches: 1,
        maxBarbers: 5,
        maxUsers: 5,
      },
      memberships: [
        {
          id: 'membership-1',
          role: 'OWNER',
          active: true,
          createdAt: '2026-06-01T00:00:00.000Z',
          updatedAt: '2026-06-01T00:00:00.000Z',
          barberia: {
            id: 'barberia-1',
            nombre: 'Barberia Centro',
          },
          user: {
            id: 'owner-1',
            nombre: 'Ana',
            apellido: 'Perez',
            email: 'ana@example.com',
            active: true,
          },
        },
      ],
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
      subscriptionHistory: [
        {
          id: 'event-1',
          eventType: 'PLAN_UPGRADED',
          fromPlanCode: 'INITIAL',
          toPlanCode: 'PROFESSIONAL',
          amount: 10000,
          currency: 'ARS',
          provider: 'MERCADO_PAGO',
          providerReferenceId: 'pref-1',
          createdAt: '2026-06-01T00:00:00.000Z',
          performedByUser: null,
          metadataJson: null,
        },
      ],
      auditHistory: [
        {
          id: 'audit-1',
          action: 'SYSTEM_ACCOUNT_DETAIL_VIEWED',
          entityType: 'Cuenta',
          entityId: 'account-1',
          createdAt: '2026-06-01T00:00:00.000Z',
          ip: '127.0.0.1',
          userAgent: 'Vitest',
          actorUser: null,
          metadataJson: null,
        },
      ],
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
        grantedByUser: null,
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
        benefitCode: null,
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
      benefitHistory: [],
    },
  };
}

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

    getMock.mockImplementation((url: string) => {
      if (url === '/system/subscriptions') {
        return Promise.resolve(buildListResponse());
      }
      if (url === '/system/accounts/account-1') {
        return Promise.resolve(buildDetailResponse());
      }
      return Promise.reject(new Error(`Unexpected GET ${url}`));
    });
    postMock.mockResolvedValue({ data: { ok: true } });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    cleanup();
  });

  it('renderiza el listado operativo limpio y abre el detalle reemplazando la grilla', async () => {
    render(
      <MemoryRouter initialEntries={['/app/sistema/cuentas']}>
        <SystemAccountsPage />
      </MemoryRouter>,
    );

    await waitFor(() => expect(getMock).toHaveBeenCalledWith('/system/subscriptions'));

    expect(screen.getByRole('heading', { name: 'Cuentas' })).not.toBeNull();
    expect(screen.getByLabelText('Listado de cuentas')).not.toBeNull();
    expect(screen.queryByRole('button', { name: '← Volver a cuentas' })).toBeNull();

    fireEvent.click(screen.getAllByRole('button', { name: 'Ver detalle' })[0]);

    await waitFor(() => expect(getMock).toHaveBeenCalledWith('/system/accounts/account-1'));

    expect(screen.queryByLabelText('Listado de cuentas')).toBeNull();
    expect(screen.getByRole('button', { name: '← Volver a cuentas' })).not.toBeNull();
    expect(screen.getByText('Resumen')).not.toBeNull();
    expect(screen.getByText('Administración')).not.toBeNull();
    expect(screen.getByText('Plan y suscripción')).not.toBeNull();
    expect(screen.getByText('Beneficios y overlays')).not.toBeNull();
    expect(screen.getByText('Usuarios / memberships')).not.toBeNull();
    expect(screen.getByText('Auditoría / historial')).not.toBeNull();
  });

  it('volver restaura filtros y regresa al listado', async () => {
    render(
      <MemoryRouter initialEntries={['/app/sistema/cuentas?q=centro&status=ALL']}>
        <SystemAccountsPage />
      </MemoryRouter>,
    );

    await waitFor(() => expect(getMock).toHaveBeenCalledWith('/system/subscriptions'));

    expect(screen.getByDisplayValue('centro')).not.toBeNull();
    expect(screen.getByDisplayValue('Todas incluyendo eliminadas')).not.toBeNull();

    fireEvent.click(screen.getAllByRole('button', { name: 'Ver detalle' })[0]);
    await waitFor(() => expect(getMock).toHaveBeenCalledWith('/system/accounts/account-1'));

    fireEvent.click(screen.getByRole('button', { name: '← Volver a cuentas' }));

    expect(screen.getByLabelText('Listado de cuentas')).not.toBeNull();
    expect(screen.getByDisplayValue('centro')).not.toBeNull();
    expect(screen.getByDisplayValue('Todas incluyendo eliminadas')).not.toBeNull();
  });

  it('muestra plan real y plan efectivo por separado en el detalle', async () => {
    render(
      <MemoryRouter initialEntries={['/app/sistema/cuentas?accountId=account-1']}>
        <SystemAccountsPage />
      </MemoryRouter>,
    );

    await waitFor(() => expect(getMock).toHaveBeenCalledWith('/system/accounts/account-1'));

    expect(document.body.textContent?.includes('Plan real')).toBe(true);
    expect(document.body.textContent?.includes('Plan efectivo')).toBe(true);
    expect(document.body.textContent?.includes('Profesional')).toBe(true);
    expect(document.body.textContent?.includes('Multi Sucursal')).toBe(true);
  });

  it('abrir guardar cambio muestra confirmación con motivo obligatorio', async () => {
    render(
      <MemoryRouter initialEntries={['/app/sistema/cuentas?accountId=account-1']}>
        <SystemAccountsPage />
      </MemoryRouter>,
    );

    await waitFor(() => expect(getMock).toHaveBeenCalledWith('/system/accounts/account-1'));

    fireEvent.change(screen.getByLabelText('Plan real'), {
      target: { value: 'MULTI_BRANCH' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Guardar cambio' }));

    expect(screen.getByRole('dialog', { name: 'Confirmar cambio de plan real' })).not.toBeNull();
    expect(screen.getByText('Plan actual:')).not.toBeNull();
    expect(screen.getByText('Plan nuevo:')).not.toBeNull();
    expect(screen.getByText('Revocar overlay activo si el nuevo plan ya cubre el beneficio.')).not.toBeNull();
  });

  it('guardar cambio de plan real llama el endpoint Superadmin', async () => {
    render(
      <MemoryRouter initialEntries={['/app/sistema/cuentas?accountId=account-1']}>
        <SystemAccountsPage />
      </MemoryRouter>,
    );

    await waitFor(() => expect(getMock).toHaveBeenCalledWith('/system/accounts/account-1'));

    fireEvent.change(screen.getByLabelText('Plan real'), {
      target: { value: 'MULTI_BRANCH' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Guardar cambio' }));
    fireEvent.change(screen.getByPlaceholderText('Indicá por qué se corrige el plan real'), {
      target: { value: 'Escalado manual por decisión comercial' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar cambio' }));

    await waitFor(() => expect(postMock).toHaveBeenCalledWith('/system/accounts/account-1/change-plan', {
      targetPlan: 'MULTI_BRANCH',
      mode: 'CHANGE_NOW',
      reason: 'Escalado manual por decisión comercial',
      revokeActiveOverlay: false,
    }));
  });
});