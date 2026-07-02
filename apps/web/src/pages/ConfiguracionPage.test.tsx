// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ConfiguracionPage } from './ConfiguracionPage';

const { apiGetMock, authState, onboardingState, i18nState } = vi.hoisted(() => ({
  apiGetMock: vi.fn(),
  authState: {
    barberias: [{ id: 'barberia_1', rol: 'OWNER', activa: true }],
    activeBarberiaId: 'barberia_1',
    account: {
      id: 'account_1',
      slug: 'moreno',
      plan: 'PROFESSIONAL',
      realPlan: 'PROFESSIONAL',
      effectivePlan: 'PROFESSIONAL',
      subscription: { status: 'ACTIVE' },
      activeOverlay: { displayName: 'LANDING30' } as { displayName: string } | null,
      accessSource: 'ACCESS_OVERLAY',
    },
    accessDecision: { canAccessDashboard: true, status: 'ACTIVE', reason: 'ACCESS_OVERLAY' },
    refresh: vi.fn(),
    user: { email: 'owner@example.com', platformRole: 'USER' },
    configurationView: 'FULL',
  },
  onboardingState: {
    skipped: false,
    completed: true,
    checklistHidden: true,
    setChecklistHidden: vi.fn(),
  },
  i18nState: {
    locale: 'es-AR',
    setLocale: vi.fn(),
    t: (key: string) => key,
  },
}));

vi.mock('../lib/api', () => ({
  api: {
    get: (...args: unknown[]) => apiGetMock(...args),
  },
}));

vi.mock('../lib/auth', () => ({
  useAuth: () => authState,
}));

vi.mock('../lib/onboarding', () => ({
  useOnboarding: () => onboardingState,
}));

vi.mock('../shared/i18n/i18n', () => ({
  useI18n: () => i18nState,
}));

vi.mock('../components/DismissibleErrorNotice', () => ({
  DismissibleErrorNotice: () => null,
}));

vi.mock('../components/UpgradePlanCard', () => ({
  UpgradePlanCard: () => <div>Upgrade plan</div>,
}));

vi.mock('./configuration/BranchOrBarberiaSettings', () => ({
  BranchOrBarberiaSettings: () => <div>Branch settings</div>,
}));

vi.mock('./configuration/NotificationsSettingsSection', () => ({
  NotificationsSettingsSection: () => <div>Notifications settings</div>,
}));

vi.mock('./configuration/PlanSubscriptionSettings', () => ({
  PlanSubscriptionSettings: () => <div>Plan settings</div>,
}));

vi.mock('./configuration/OwnerWhatsAppSettings', () => ({
  OwnerWhatsAppSettings: (props: {
    canManageOwnerWhatsApp: boolean;
    realPlan?: string | null;
    effectivePlan?: string | null;
    accessDecisionStatus?: string | null;
  }) => <div>{props.canManageOwnerWhatsApp ? 'Owner WhatsApp settings' : 'Owner WhatsApp blocked'} | real:{props.realPlan} | effective:{props.effectivePlan} | status:{props.accessDecisionStatus}</div>,
}));

vi.mock('./configuration/PublicLandingSettings', () => ({
  PublicLandingSettings: () => <div>Landing settings</div>,
}));

vi.mock('./configuration/SecuritySettings', () => ({
  SecuritySettings: () => <div>Security settings</div>,
}));

describe('ConfiguracionPage', () => {
  beforeEach(() => {
    apiGetMock.mockReset();
    onboardingState.setChecklistHidden.mockReset();
    onboardingState.checklistHidden = true;
    onboardingState.completed = true;
    onboardingState.skipped = false;

    apiGetMock.mockImplementation((url: string) => {
      switch (url) {
        case '/barberias':
          return Promise.resolve({ data: [] });
        case '/barberias/actual':
          return Promise.resolve({ data: { barberia: null } });
        case '/me/communications/whatsapp/channel':
          return Promise.resolve({ data: { channel: null, latestDisconnectedChannel: null } });
        default:
          return Promise.resolve({ data: {} });
      }
    });

    authState.account = {
      id: 'account_1',
      slug: 'moreno',
      plan: 'PROFESSIONAL',
      realPlan: 'PROFESSIONAL',
      effectivePlan: 'PROFESSIONAL',
      subscription: { status: 'ACTIVE' },
      activeOverlay: { displayName: 'LANDING30' },
      accessSource: 'ACCESS_OVERLAY',
    };
    authState.accessDecision = { canAccessDashboard: true, status: 'ACTIVE', reason: 'ACCESS_OVERLAY' };
  });

  afterEach(() => {
    cleanup();
  });

  it('permite reabrir el checklist oculto desde configuración', async () => {
    render(
      <MemoryRouter initialEntries={['/app/configuracion/preferences']}>
        <ConfiguracionPage />
      </MemoryRouter>,
    );

    await waitFor(() => expect(screen.getByText('Volver a mostrar checklist')).toBeTruthy());
    fireEvent.click(screen.getByRole('button', { name: 'Mostrar checklist de primeros pasos' }));
    expect(onboardingState.setChecklistHidden).toHaveBeenCalledWith(false);
  });

  it('no muestra la tarjeta si el checklist ya está visible', async () => {
    onboardingState.checklistHidden = false;

    render(
      <MemoryRouter initialEntries={['/app/configuracion/preferences']}>
        <ConfiguracionPage />
      </MemoryRouter>,
    );

    await waitFor(() => expect(apiGetMock).toHaveBeenCalledWith('/barberias'));
    expect(screen.queryByText('Volver a mostrar checklist')).toBeNull();
   });

  it('renderiza la sección WhatsApp owner en su ruta dedicada', async () => {
    render(
      <MemoryRouter initialEntries={['/app/configuracion/whatsapp']}>
        <ConfiguracionPage />
      </MemoryRouter>,
    );

    await waitFor(() => expect(screen.getByText(/Owner WhatsApp settings/i)).toBeTruthy());
    expect(apiGetMock).toHaveBeenCalledWith('/me/communications/whatsapp/channel');
  });

  it('permite entrar a WhatsApp settings con PENDING_PAYMENT si el overlay Professional está activo', async () => {
    authState.account = {
      ...authState.account,
      subscription: { status: 'PENDING_PAYMENT' },
      realPlan: 'PROFESSIONAL',
      effectivePlan: 'PROFESSIONAL',
      activeOverlay: { displayName: 'LANDING30' },
      accessSource: 'ACCESS_OVERLAY',
    };
    authState.accessDecision = { canAccessDashboard: true, status: 'ACTIVE', reason: 'ACCESS_OVERLAY' };

    render(
      <MemoryRouter initialEntries={['/app/configuracion/whatsapp']}>
        <ConfiguracionPage />
      </MemoryRouter>,
    );

    await waitFor(() => expect(screen.getByText(/Owner WhatsApp settings/i)).toBeTruthy());
    expect(screen.getByText(/real:PROFESSIONAL \| effective:PROFESSIONAL \| status:ACTIVE/i)).toBeTruthy();
    expect(apiGetMock).toHaveBeenCalledWith('/me/communications/whatsapp/channel');
  });

  it('bloquea WhatsApp settings con PENDING_PAYMENT sin overlay activo', async () => {
    authState.account = {
      ...authState.account,
      subscription: { status: 'PENDING_PAYMENT' },
      activeOverlay: null,
      accessSource: 'PAYMENT_REQUIRED',
    };
    authState.accessDecision = { canAccessDashboard: false, status: 'PENDING_PAYMENT', reason: 'PAYMENT_REQUIRED' };

    render(
      <MemoryRouter initialEntries={['/app/configuracion/whatsapp']}>
        <ConfiguracionPage />
      </MemoryRouter>,
    );

    await waitFor(() => expect(screen.getByText(/Owner WhatsApp blocked/i)).toBeTruthy());
    expect(apiGetMock).not.toHaveBeenCalledWith('/me/communications/whatsapp/channel');
  });

  it('bloquea WhatsApp settings cuando el overlay venció', async () => {
    authState.account = {
      ...authState.account,
      subscription: { status: 'PENDING_PAYMENT' },
      activeOverlay: null,
      accessSource: 'PAYMENT_REQUIRED',
    };
    authState.accessDecision = { canAccessDashboard: false, status: 'PENDING_PAYMENT', reason: 'PAYMENT_REQUIRED' };

    render(
      <MemoryRouter initialEntries={['/app/configuracion/whatsapp']}>
        <ConfiguracionPage />
      </MemoryRouter>,
    );

    await waitFor(() => expect(screen.getByText(/Owner WhatsApp blocked/i)).toBeTruthy());
    expect(apiGetMock).not.toHaveBeenCalledWith('/me/communications/whatsapp/channel');
  });

  it('bloquea WhatsApp settings cuando el overlay fue revocado', async () => {
    authState.account = {
      ...authState.account,
      subscription: { status: 'PENDING_PAYMENT' },
      activeOverlay: null,
      accessSource: 'PAYMENT_REQUIRED',
    };
    authState.accessDecision = { canAccessDashboard: false, status: 'PENDING_PAYMENT', reason: 'PAYMENT_REQUIRED' };

    render(
      <MemoryRouter initialEntries={['/app/configuracion/whatsapp']}>
        <ConfiguracionPage />
      </MemoryRouter>,
    );

    await waitFor(() => expect(screen.getByText(/Owner WhatsApp blocked/i)).toBeTruthy());
    expect(apiGetMock).not.toHaveBeenCalledWith('/me/communications/whatsapp/channel');
  });
 });
