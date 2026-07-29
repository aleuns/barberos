// @vitest-environment jsdom

import React from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Outlet, useLocation, useParams } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from './App';

const { vi_resolveHostLandingSlugMock } = vi.hoisted(() => ({
  vi_resolveHostLandingSlugMock: vi.fn<(hostname?: string | null) => string | null>(),
}));

const { authState, onboardingState } = vi.hoisted(() => ({
  authState: {
    token: null as string | null,
    loading: false,
    account: null as any,
    accessDecision: null as any,
    barberias: [] as Array<{ id: string; nombre: string; rol: string; activa: boolean }>,
    activeBarberiaId: null as string | null,
    user: null as any,
    bypassAccountStatusRedirect: false,
    securitySetupRequired: false,
    canAccessSystem: false,
    sessionMode: 'STANDARD' as 'STANDARD' | 'PLATFORM_SUPERADMIN',
    effectiveRole: 'OWNER',
    isPlatformSuperadmin: false,
    impersonation: null as any,
    register: vi.fn(),
    logout: vi.fn(() => {
      authState.token = null;
    }),
    createBarberia: vi.fn(),
    selectBarberia: vi.fn(),
  },
  onboardingState: {
    loading: false,
    completed: false,
    skipped: false,
  },
}));

const { i18nState } = vi.hoisted(() => ({
  i18nState: {
    t: (key: string) => key,
  },
}));

vi.mock('./lib/publicLandingRouting', () => ({
  resolveHostLandingSlug: vi_resolveHostLandingSlugMock,
  resolvePublicLandingSlug: vi.fn(),
}));

vi.mock('./lib/auth', () => ({
  useAuth: () => authState,
}));

vi.mock('./lib/api', () => ({
  api: {
    get: vi.fn(() => Promise.resolve({ data: { valid: true, message: 'ok' } })),
  },
}));

vi.mock('./shared/i18n/i18n', () => ({
  useI18n: () => ({
    t: i18nState.t,
  }),
}));

vi.mock('./lib/onboarding', () => ({
  useOnboarding: () => onboardingState,
}));

vi.mock('./layouts/AppLayout', () => ({
  AppLayout: () => (
    <div data-testid="app-layout">
      <Outlet />
    </div>
  ),
}));

vi.mock('./pages/PublicLandingPage', () => ({
  PublicLandingPage: ({ publicSlug }: { publicSlug?: string | null }) => {
    const params = useParams();
    return <div data-testid="public-landing">{publicSlug ?? params.publicSlug ?? 'missing'}</div>;
  },
}));

vi.mock('./pages/PublicBookingCustomerPortalPage', () => ({
  PublicBookingCustomerPortalPage: () => {
    const params = useParams();
    return <div data-testid="public-booking-customer-portal">{params.token ?? 'missing'}</div>;
  },
}));

vi.mock('./pages/PaymentMercadoPagoReturnPage', () => ({
  PaymentMercadoPagoReturnPage: () => <div data-testid="payment-mercadopago-return-page">mercadopago-return</div>,
}));

vi.mock('./pages/LoginPage', () => ({
  LoginPage: () => <div data-testid="login-page">login</div>,
}));

vi.mock('./pages/DashboardPage', () => ({
  DashboardPage: () => <div data-testid="dashboard-page">dashboard</div>,
}));

vi.mock('./pages/OnboardingPage', () => ({
  OnboardingPage: () => <div data-testid="onboarding-page">onboarding</div>,
}));

vi.mock('./pages/SystemStatusPage', () => ({
  SystemStatusPage: () => <div data-testid="system-status-page">resumen-ejecutivo</div>,
}));

vi.mock('./pages/SystemPlansPage', () => ({
  SystemPlansPage: () => <div data-testid="system-plans-page">planes</div>,
}));

vi.mock('./pages/SystemAccountsPage', () => ({
  SystemAccountsPage: () => <div data-testid="system-accounts-page">cuentas-operativas</div>,
}));

vi.mock('./pages/SystemAccountsDashboardPage', () => ({
  SystemAccountsDashboardPage: () => <div data-testid="system-accounts-dashboard-page">cuentas-dashboard</div>,
}));

vi.mock('./pages/SystemReferralsDashboardPage', () => ({
  SystemReferralsDashboardPage: () => <div data-testid="system-referrals-dashboard-page">referidos-dashboard</div>,
}));

function LocationProbe() {
  const location = useLocation();

  return <div data-testid="location-probe">{`${location.pathname}${location.search}`}</div>;
}

vi.mock('./pages/SystemRisksPage', () => ({
  SystemRisksPage: () => <div data-testid="system-risks-page">riesgos</div>,
}));

vi.mock('./pages/SystemBarbershopPerformancePage', () => ({
  SystemBarbershopPerformancePage: () => <div data-testid="system-barbershop-performance-page">performance</div>,
}));

vi.mock('./pages/SystemReferralsPage', () => ({
  SystemReferralsPage: () => <div data-testid="system-referrals-page">referidos-operativo</div>,
}));

vi.mock('./pages/SystemMessageEnginePage', () => ({
  SystemMessageEnginePage: () => <div data-testid="system-message-engine-page">motor-mensajeria</div>,
}));

vi.mock('./pages/SystemLandingAssistantPage', () => ({
  SystemLandingAssistantPage: () => <div data-testid="system-landing-assistant-page">asistente-landing</div>,
}));

vi.mock('./pages/SystemSecurityPage', () => ({
  SystemSecurityPage: () => <div data-testid="system-security-page">seguridad-superadmin</div>,
}));

describe('App public landing routing', () => {
  beforeEach(() => {
    vi.unstubAllEnvs();
    vi_resolveHostLandingSlugMock.mockReset();
    authState.token = null;
    authState.loading = false;
    authState.account = null;
    authState.accessDecision = null;
    authState.barberias = [];
    authState.activeBarberiaId = null;
    authState.user = null;
    authState.bypassAccountStatusRedirect = false;
    authState.securitySetupRequired = false;
    authState.canAccessSystem = false;
    authState.sessionMode = 'STANDARD';
    authState.effectiveRole = 'OWNER';
    authState.isPlatformSuperadmin = false;
    authState.impersonation = null;
    authState.register.mockReset();
    authState.logout.mockClear();
    authState.createBarberia.mockReset();
    authState.selectBarberia.mockReset();
    onboardingState.loading = false;
    onboardingState.completed = false;
    onboardingState.skipped = false;
  });

  afterEach(() => {
    cleanup();
    delete (window as Window & { fbq?: unknown }).fbq;
  });

  it('renderiza la landing publica para un host publico y no muestra login', () => {
    vi_resolveHostLandingSlugMock.mockReturnValue('barberiademo');

    render(
      <MemoryRouter initialEntries={['/']}>
        <App />
      </MemoryRouter>,
    );

    expect(screen.getByTestId('public-landing').textContent).toBe('barberiademo');
    expect(screen.queryByTestId('login-page')).toBeNull();
  });

  it('prioriza /booking/:token sobre la landing cuando el host es publico', () => {
    vi_resolveHostLandingSlugMock.mockReturnValue('josefina');

    render(
      <MemoryRouter initialEntries={['/booking/test-token']}>
        <App />
      </MemoryRouter>,
    );

    expect(screen.getByTestId('public-booking-customer-portal').textContent).toBe('test-token');
    expect(screen.queryByTestId('public-landing')).toBeNull();
  });

  it('prioriza /payment/mercadopago/return sobre la landing cuando el host es publico', () => {
    vi_resolveHostLandingSlugMock.mockReturnValue('josefina');

    render(
      <MemoryRouter initialEntries={['/payment/mercadopago/return?status=approved']}>
        <App />
      </MemoryRouter>,
    );

    expect(screen.getByTestId('payment-mercadopago-return-page').textContent).toBe('mercadopago-return');
    expect(screen.queryByTestId('public-landing')).toBeNull();
  });

  it('mantiene el fallback por ruta /landing/:publicSlug', () => {
    vi_resolveHostLandingSlugMock.mockReturnValue(null);

    render(
      <MemoryRouter initialEntries={['/landing/barberiademo']}>
        <App />
      </MemoryRouter>,
    );

    expect(screen.getByTestId('public-landing').textContent).toBe('barberiademo');
  });

  it('mantiene el home de la landing para / en un host publico', () => {
    vi_resolveHostLandingSlugMock.mockReturnValue('josefina');

    render(
      <MemoryRouter initialEntries={['/']}>
        <App />
      </MemoryRouter>,
    );

    expect(screen.getByTestId('public-landing').textContent).toBe('josefina');
    expect(screen.queryByTestId('public-booking-customer-portal')).toBeNull();
  });

  it('mantiene /booking/:token en el host principal sin caer en landing', () => {
    vi_resolveHostLandingSlugMock.mockReturnValue(null);

    render(
      <MemoryRouter initialEntries={['/booking/test-token']}>
        <App />
      </MemoryRouter>,
    );

    expect(screen.getByTestId('public-booking-customer-portal').textContent).toBe('test-token');
    expect(screen.queryByTestId('public-landing')).toBeNull();
  });

  it('sin host publico no renderiza landing publica desde la raiz y cae en login privado', () => {
    vi_resolveHostLandingSlugMock.mockReturnValue(null);

    render(
      <MemoryRouter initialEntries={['/']}>
        <App />
      </MemoryRouter>,
    );

    expect(screen.getByTestId('login-page').textContent).toBe('login');
    expect(screen.queryByTestId('public-landing')).toBeNull();
  });

  it('renderiza registro referido publico sin redirigir a login cuando no hay sesion', () => {
    vi_resolveHostLandingSlugMock.mockReturnValue(null);

    render(
      <MemoryRouter initialEntries={['/register?plan=INITIAL&ref=CODIGO60&area=estetica-y-bienestar&specialty=barberia']}>
        <App />
      </MemoryRouter>,
    );

    expect(screen.queryByTestId('login-page')).toBeNull();
    expect(screen.getByText('auth.register.title')).not.toBeNull();
    expect(screen.getByText('Invitación aplicada: CODIGO60')).not.toBeNull();
    expect(screen.getByRole('button', { name: 'Cambiar código' })).not.toBeNull();
    expect(screen.queryByDisplayValue('CODIGO60')).toBeNull();
    expect(document.body.textContent?.includes('auth.register.selectedPlan')).toBe(true);
  });

  it('redirige a la elección de especialidad cuando entra a registro sin plan explicito', () => {
    vi_resolveHostLandingSlugMock.mockReturnValue(null);

    render(
      <MemoryRouter initialEntries={['/register']}>
        <App />
        <LocationProbe />
      </MemoryRouter>,
    );

    expect(screen.queryByTestId('login-page')).toBeNull();
    expect(screen.getByText('Paso 1 de 2')).not.toBeNull();
    expect(screen.getByText('¿Qué tipo de negocio querés gestionar?')).not.toBeNull();
    expect(screen.getByTestId('location-probe').textContent).toBe('/register/specialty?plan=pro');
  });

  it('preserva el referido cuando entra a registro sin plan explicito', () => {
    vi_resolveHostLandingSlugMock.mockReturnValue(null);

    render(
      <MemoryRouter initialEntries={['/register?ref=CODIGO60']}>
        <App />
        <LocationProbe />
      </MemoryRouter>,
    );

    expect(screen.queryByTestId('login-page')).toBeNull();
    expect(screen.getByTestId('location-probe').textContent).toBe('/register/specialty?plan=pro&ref=CODIGO60');
  });

  it('preserva el benefit code cuando entra a registro sin plan explicito', () => {
    vi_resolveHostLandingSlugMock.mockReturnValue(null);

    render(
      <MemoryRouter initialEntries={['/register?promo=EXPO2026']}>
        <App />
        <LocationProbe />
      </MemoryRouter>,
    );

    expect(screen.queryByTestId('login-page')).toBeNull();
    expect(screen.getByTestId('location-probe').textContent).toBe('/register/specialty?plan=pro&code=EXPO2026');
  });

  it('preserva fbclid y utm avanzados al redirigir al paso de especialidad', () => {
    vi_resolveHostLandingSlugMock.mockReturnValue(null);

    render(
      <MemoryRouter initialEntries={['/register?utm_source=meta&utm_medium=paid_social&utm_campaign=winter&utm_content=hero-video&utm_term=barber-software&fbclid=fbclid-123&code=LANDING30']}>
        <App />
        <LocationProbe />
      </MemoryRouter>,
    );

    expect(screen.getByText('Paso 1 de 2')).not.toBeNull();
    expect(screen.getByTestId('location-probe').textContent?.includes('/register/specialty?plan=pro')).toBe(true);
    expect(screen.getByTestId('location-probe').textContent?.includes('code=LANDING30')).toBe(true);
    expect(screen.getByTestId('location-probe').textContent?.includes('utm_content=hero-video')).toBe(true);
    expect(screen.getByTestId('location-probe').textContent?.includes('utm_term=barber-software')).toBe(true);
    expect(screen.getByTestId('location-probe').textContent?.includes('fbclid=fbclid-123')).toBe(true);
  });

  it('renderiza registro público con benefit code y lo valida', async () => {
    vi_resolveHostLandingSlugMock.mockReturnValue(null);

    render(
      <MemoryRouter initialEntries={['/register?plan=INITIAL&code=EXPO2026&area=estetica-y-bienestar&specialty=barberia']}>
        <App />
      </MemoryRouter>,
    );

    expect(screen.queryByTestId('login-page')).toBeNull();
    expect(screen.getByDisplayValue('EXPO2026')).not.toBeNull();

    await waitFor(() => expect(screen.getByText('Beneficio comercial disponible para esta cuenta.')).not.toBeNull());
  });

  it('muestra decision de sesion en registro referido y preserva plan y ref', () => {
    vi_resolveHostLandingSlugMock.mockReturnValue(null);
    authState.token = 'token';

    const { rerender } = render(
      <MemoryRouter initialEntries={['/register?plan=INITIAL&ref=CODIGO60&area=estetica-y-bienestar&specialty=barberia']}>
        <App />
      </MemoryRouter>,
    );

    expect(screen.queryByTestId('login-page')).toBeNull();
    expect(screen.getByText('Ya tenés una sesión iniciada')).not.toBeNull();
    expect(document.body.textContent?.includes('INITIAL')).toBe(true);
    expect(document.body.textContent?.includes('CODIGO60')).toBe(true);

    fireEvent.click(screen.getByRole('button', { name: 'Cerrar sesión y continuar registro' }));
    rerender(
      <MemoryRouter initialEntries={['/register?plan=INITIAL&ref=CODIGO60&area=estetica-y-bienestar&specialty=barberia']}>
        <App />
      </MemoryRouter>,
    );

    expect(authState.logout).toHaveBeenCalledTimes(1);
    expect(screen.getByText('auth.register.title')).not.toBeNull();
    expect(screen.getByText('Invitación aplicada: CODIGO60')).not.toBeNull();
  });

  it('muestra decision de sesion en registro con benefit code y preserva plan y campaña', () => {
    vi_resolveHostLandingSlugMock.mockReturnValue(null);
    authState.token = 'token';

    const { rerender } = render(
      <MemoryRouter initialEntries={['/register?plan=INITIAL&code=EXPO2026&area=estetica-y-bienestar&specialty=barberia']}>
        <App />
      </MemoryRouter>,
    );

    expect(screen.queryByTestId('login-page')).toBeNull();
    expect(screen.getByText('Ya tenés una sesión iniciada')).not.toBeNull();
    expect(document.body.textContent?.includes('EXPO2026')).toBe(true);

    fireEvent.click(screen.getByRole('button', { name: 'Cerrar sesión y continuar registro' }));
    rerender(
      <MemoryRouter initialEntries={['/register?plan=INITIAL&code=EXPO2026&area=estetica-y-bienestar&specialty=barberia']}>
        <App />
      </MemoryRouter>,
    );

    expect(authState.logout).toHaveBeenCalledTimes(1);
    expect(screen.getByText('auth.register.title')).not.toBeNull();
    expect(screen.getByDisplayValue('EXPO2026')).not.toBeNull();
  });

  it('redirige a onboarding para un Owner real con onboarding pendiente', () => {
    vi_resolveHostLandingSlugMock.mockReturnValue(null);
    authState.token = 'token';
    authState.canAccessSystem = false;
    authState.sessionMode = 'STANDARD';
    authState.user = { platformRole: 'USER' };
    authState.barberias = [];
    authState.activeBarberiaId = null;
    onboardingState.completed = false;
    onboardingState.skipped = false;

    render(
      <MemoryRouter initialEntries={['/app']}>
        <App />
      </MemoryRouter>,
    );

    expect(screen.queryByTestId('onboarding-page')).not.toBeNull();
  });

  it('permite onboarding cuando Superadmin está impersonando Owner con onboarding pendiente', () => {
    vi_resolveHostLandingSlugMock.mockReturnValue(null);
    authState.token = 'token';
    authState.canAccessSystem = false;
    authState.sessionMode = 'SUPERADMIN_IMPERSONATION' as any;
    authState.isPlatformSuperadmin = false;
    authState.user = { platformRole: 'SUPERADMIN' };
    authState.impersonation = { active: true, targetAccountId: 'account-1' };
    authState.barberias = [];
    authState.activeBarberiaId = null;
    onboardingState.completed = false;
    onboardingState.skipped = false;

    render(
      <MemoryRouter initialEntries={['/app/onboarding']}>
        <App />
      </MemoryRouter>,
    );

    expect(screen.queryByTestId('onboarding-page')).not.toBeNull();
  });

  it('permite abrir onboarding cuando accessDecision habilita dashboard aunque la suscripción real esté pending payment', () => {
    vi_resolveHostLandingSlugMock.mockReturnValue(null);
    authState.token = 'token';
    authState.account = {
      subscription: {
        status: 'PENDING_PAYMENT',
        activatedAt: null,
      },
    } as any;
    authState.accessDecision = {
      canAccessDashboard: true,
      status: 'ACTIVE',
      reason: 'ACCESS_OVERLAY',
      redirectTo: '/app',
    };
    authState.canAccessSystem = false;
    authState.sessionMode = 'STANDARD';
    authState.user = { platformRole: 'USER' };
    authState.barberias = [];
    authState.activeBarberiaId = null;
    onboardingState.completed = false;
    onboardingState.skipped = false;

    render(
      <MemoryRouter initialEntries={['/app/onboarding']}>
        <App />
      </MemoryRouter>,
    );

    expect(screen.queryByTestId('onboarding-page')).not.toBeNull();
    expect(screen.queryByTestId('login-page')).toBeNull();
  });

  it('expulsa a Superadmin global de onboarding aunque exista estado pendiente previo', () => {
    vi_resolveHostLandingSlugMock.mockReturnValue(null);
    authState.token = 'token';
    authState.canAccessSystem = true;
    authState.sessionMode = 'PLATFORM_SUPERADMIN';
    authState.isPlatformSuperadmin = true;
    authState.user = { platformRole: 'SUPERADMIN' };
    authState.impersonation = null;
    authState.barberias = [{ id: 'barberia-1', nombre: 'Barberia Uno', rol: 'ADMINISTRATOR', activa: true }];
    authState.activeBarberiaId = null;
    onboardingState.completed = false;
    onboardingState.skipped = false;

    render(
      <MemoryRouter initialEntries={['/app/onboarding']}>
        <App />
      </MemoryRouter>,
    );

    expect(screen.queryByTestId('system-status-page')).not.toBeNull();
    expect(screen.queryByTestId('onboarding-page')).toBeNull();
  });

  it('envía benefitCode en el payload de alta pública', async () => {
    vi_resolveHostLandingSlugMock.mockReturnValue(null);
    authState.register.mockResolvedValue({
      account: {
        subscription: {
          status: 'TRIAL',
        },
      },
      registerBenefitCode: {
        code: 'EXPO2026',
        applied: true,
        message: 'Tu beneficio fue aplicado correctamente.',
      },
    });

    render(
      <MemoryRouter initialEntries={['/register?plan=INITIAL&area=estetica-y-bienestar&specialty=barberia']}>
        <App />
      </MemoryRouter>,
    );

    fireEvent.change(screen.getByPlaceholderText('auth.register.firstNamePlaceholder'), { target: { value: 'Ana' } });
    fireEvent.change(screen.getByPlaceholderText('auth.register.lastNamePlaceholder'), { target: { value: 'Owner' } });
    fireEvent.change(screen.getByPlaceholderText('auth.register.emailPlaceholder'), { target: { value: 'ana@example.com' } });
    fireEvent.change(screen.getByPlaceholderText('auth.register.phonePlaceholder'), { target: { value: '29044843' } });
    fireEvent.change(screen.getByPlaceholderText('auth.register.businessNamePlaceholder'), { target: { value: 'Barberia Norte' } });
    fireEvent.change(screen.getByPlaceholderText('Código promocional o cortesía'), { target: { value: 'expo2026' } });
    fireEvent.change(screen.getByPlaceholderText('auth.register.passwordPlaceholder'), { target: { value: 'secret123' } });

    fireEvent.click(screen.getByRole('button', { name: 'auth.register.submit' }));

    await waitFor(() => expect(authState.register).toHaveBeenCalledTimes(1));
    expect(authState.register).toHaveBeenCalledWith(expect.objectContaining({
      email: 'ana@example.com',
      benefitCode: 'EXPO2026',
      referralCode: undefined,
    }));
    await waitFor(() => expect(screen.getByText('Tu beneficio fue aplicado correctamente.')).not.toBeNull());
  });

  it('prioriza accessDecision del backend después del alta con benefitCode', async () => {
    vi_resolveHostLandingSlugMock.mockReturnValue(null);
    const fbq = vi.fn();
    vi.stubEnv('VITE_META_PIXEL_ID', '1410850501093945');
    Object.assign(window, { fbq });
    authState.register.mockImplementation(async () => {
      authState.token = 'token';
      authState.barberias = [];
      authState.activeBarberiaId = null;

      return {
        account: {
          subscription: {
            status: 'PENDING_PAYMENT',
            provider: null,
          },
        },
        accessDecision: {
          canAccessDashboard: true,
          status: 'TRIAL',
          reason: 'ACCESS_OVERLAY',
          redirectTo: '/app',
        },
        registerBenefitCode: {
          code: 'LANDING30',
          applied: true,
          message: 'Tu beneficio fue aplicado correctamente.',
        },
      };
    });

    render(
      <MemoryRouter initialEntries={['/register?plan=pro&code=LANDING30&area=estetica-y-bienestar&specialty=barberia']}>
        <App />
      </MemoryRouter>,
    );

    expect(screen.getByText('Probás Professional gratis por 30 días.')).not.toBeNull();
    expect(screen.getByText('Acceso inicial: Professional')).not.toBeNull();

    fireEvent.change(screen.getByPlaceholderText('auth.register.firstNamePlaceholder'), { target: { value: 'Ana' } });
    fireEvent.change(screen.getByPlaceholderText('auth.register.lastNamePlaceholder'), { target: { value: 'Owner' } });
    fireEvent.change(screen.getByPlaceholderText('auth.register.emailPlaceholder'), { target: { value: 'ana2@example.com' } });
    fireEvent.change(screen.getByPlaceholderText('auth.register.phonePlaceholder'), { target: { value: '29044843' } });
    fireEvent.change(screen.getByPlaceholderText('auth.register.businessNamePlaceholder'), { target: { value: 'Barberia Sur' } });
    fireEvent.change(screen.getByPlaceholderText('auth.register.passwordPlaceholder'), { target: { value: 'secret123' } });

    fireEvent.click(screen.getByRole('button', { name: 'auth.register.submit' }));

    await waitFor(() => expect(authState.register).toHaveBeenCalledTimes(1));
    expect(authState.register).toHaveBeenCalledWith(expect.objectContaining({
      plan: 'PROFESSIONAL',
      benefitCode: 'LANDING30',
    }));
    expect(fbq).toHaveBeenCalledWith('init', '1410850501093945');
    expect(fbq).toHaveBeenCalledWith('track', 'CompleteRegistration', expect.objectContaining({ register_plan: 'PROFESSIONAL', benefit_code: 'LANDING30' }), expect.objectContaining({ eventID: expect.any(String) }));
    expect(fbq).toHaveBeenCalledWith('track', 'StartTrial', expect.objectContaining({ access_reason: 'ACCESS_OVERLAY', benefit_code: 'LANDING30' }), expect.objectContaining({ eventID: expect.any(String) }));
    await waitFor(() => expect(screen.queryByTestId('onboarding-page')).not.toBeNull());
  });

  it('permite abrir Configuraciones > Planes para Superadmin', () => {
    vi_resolveHostLandingSlugMock.mockReturnValue(null);
    authState.token = 'token';
    authState.canAccessSystem = true;
    authState.sessionMode = 'PLATFORM_SUPERADMIN';
    authState.isPlatformSuperadmin = true;
    authState.user = { platformRole: 'SUPERADMIN' };
    onboardingState.completed = true;

    render(
      <MemoryRouter initialEntries={['/app/sistema/configuraciones/planes']}>
        <App />
      </MemoryRouter>,
    );

    expect(screen.queryByTestId('system-plans-page')).not.toBeNull();
  });

  it('permite abrir Configuraciones > Motor de Mensajería para Superadmin', () => {
    vi_resolveHostLandingSlugMock.mockReturnValue(null);
    authState.token = 'token';
    authState.canAccessSystem = true;
    authState.sessionMode = 'PLATFORM_SUPERADMIN';
    authState.isPlatformSuperadmin = true;
    authState.user = { platformRole: 'SUPERADMIN' };
    onboardingState.completed = true;

    render(
      <MemoryRouter initialEntries={['/app/sistema/configuraciones/mensajeria']}>
        <App />
      </MemoryRouter>,
    );

    expect(screen.queryByTestId('system-message-engine-page')).not.toBeNull();
  });

  it('permite abrir Configuraciones > Asistente de landing para Superadmin', () => {
    vi_resolveHostLandingSlugMock.mockReturnValue(null);
    authState.token = 'token';
    authState.canAccessSystem = true;
    authState.sessionMode = 'PLATFORM_SUPERADMIN';
    authState.isPlatformSuperadmin = true;
    authState.user = { platformRole: 'SUPERADMIN' };
    onboardingState.completed = true;

    render(
      <MemoryRouter initialEntries={['/app/sistema/configuraciones/asistente-landing']}>
        <App />
      </MemoryRouter>,
    );

    expect(screen.queryByTestId('system-landing-assistant-page')).not.toBeNull();
  });

  it('redirige a dashboard si un Owner intenta abrir Configuraciones > Asistente de landing', () => {
    vi_resolveHostLandingSlugMock.mockReturnValue(null);
    authState.token = 'token';
    authState.canAccessSystem = false;
    authState.sessionMode = 'STANDARD';
    authState.user = { platformRole: 'USER' };
    authState.barberias = [{ id: 'barberia-1', nombre: 'Barberia Uno', rol: 'OWNER', activa: true }];
    authState.activeBarberiaId = 'barberia-1';
    onboardingState.completed = true;
    onboardingState.skipped = true;

    render(
      <MemoryRouter initialEntries={['/app/sistema/configuraciones/asistente-landing']}>
        <App />
      </MemoryRouter>,
    );

    expect(screen.queryByTestId('dashboard-page')).not.toBeNull();
    expect(screen.queryByTestId('system-landing-assistant-page')).toBeNull();
  });

  it('redirige a dashboard si un Owner intenta abrir Configuraciones > Planes', () => {
    vi_resolveHostLandingSlugMock.mockReturnValue(null);
    authState.token = 'token';
    authState.canAccessSystem = false;
    authState.sessionMode = 'STANDARD';
    authState.user = { platformRole: 'USER' };
    authState.barberias = [{ id: 'barberia-1', nombre: 'Barberia Uno', rol: 'OWNER', activa: true }];
    authState.activeBarberiaId = 'barberia-1';
    onboardingState.completed = true;
    onboardingState.skipped = true;

    render(
      <MemoryRouter initialEntries={['/app/sistema/configuraciones/planes']}>
        <App />
      </MemoryRouter>,
    );

    expect(screen.queryByTestId('dashboard-page')).not.toBeNull();
    expect(screen.queryByTestId('system-plans-page')).toBeNull();
  });

  it('permite abrir Dashboard > Riesgos para Superadmin', () => {
    vi_resolveHostLandingSlugMock.mockReturnValue(null);
    authState.token = 'token';
    authState.canAccessSystem = true;
    authState.sessionMode = 'PLATFORM_SUPERADMIN';
    authState.isPlatformSuperadmin = true;
    authState.user = { platformRole: 'SUPERADMIN' };
    onboardingState.completed = true;

    render(
      <MemoryRouter initialEntries={['/app/sistema/dashboard/riesgos']}>
        <App />
      </MemoryRouter>,
    );

    expect(screen.queryByTestId('system-risks-page')).not.toBeNull();
  });

  it('permite abrir Dashboard > Cuentas para Superadmin', () => {
    vi_resolveHostLandingSlugMock.mockReturnValue(null);
    authState.token = 'token';
    authState.canAccessSystem = true;
    authState.sessionMode = 'PLATFORM_SUPERADMIN';
    authState.isPlatformSuperadmin = true;
    authState.user = { platformRole: 'SUPERADMIN' };
    onboardingState.completed = true;

    render(
      <MemoryRouter initialEntries={['/app/sistema/dashboard/cuentas']}>
        <App />
      </MemoryRouter>,
    );

    expect(screen.queryByTestId('system-accounts-dashboard-page')).not.toBeNull();
  });

  it('permite abrir Dashboard > Referidos para Superadmin', () => {
    vi_resolveHostLandingSlugMock.mockReturnValue(null);
    authState.token = 'token';
    authState.canAccessSystem = true;
    authState.sessionMode = 'PLATFORM_SUPERADMIN';
    authState.isPlatformSuperadmin = true;
    authState.user = { platformRole: 'SUPERADMIN' };
    onboardingState.completed = true;

    render(
      <MemoryRouter initialEntries={['/app/sistema/dashboard/referidos']}>
        <App />
      </MemoryRouter>,
    );

    expect(screen.queryByTestId('system-referrals-dashboard-page')).not.toBeNull();
  });

  it('redirige a dashboard si un Owner intenta abrir Dashboard > Cuentas', () => {
    vi_resolveHostLandingSlugMock.mockReturnValue(null);
    authState.token = 'token';
    authState.canAccessSystem = false;
    authState.sessionMode = 'STANDARD';
    authState.user = { platformRole: 'USER' };
    authState.barberias = [{ id: 'barberia-1', nombre: 'Barberia Uno', rol: 'OWNER', activa: true }];
    authState.activeBarberiaId = 'barberia-1';
    onboardingState.completed = true;
    onboardingState.skipped = true;

    render(
      <MemoryRouter initialEntries={['/app/sistema/dashboard/cuentas']}>
        <App />
      </MemoryRouter>,
    );

    expect(screen.queryByTestId('dashboard-page')).not.toBeNull();
    expect(screen.queryByTestId('system-accounts-dashboard-page')).toBeNull();
  });

  it('redirige a dashboard si un Owner intenta abrir Dashboard > Referidos', () => {
    vi_resolveHostLandingSlugMock.mockReturnValue(null);
    authState.token = 'token';
    authState.canAccessSystem = false;
    authState.sessionMode = 'STANDARD';
    authState.user = { platformRole: 'USER' };
    authState.barberias = [{ id: 'barberia-1', nombre: 'Barberia Uno', rol: 'OWNER', activa: true }];
    authState.activeBarberiaId = 'barberia-1';
    onboardingState.completed = true;
    onboardingState.skipped = true;

    render(
      <MemoryRouter initialEntries={['/app/sistema/dashboard/referidos']}>
        <App />
      </MemoryRouter>,
    );

    expect(screen.queryByTestId('dashboard-page')).not.toBeNull();
    expect(screen.queryByTestId('system-referrals-dashboard-page')).toBeNull();
  });

  it('mantiene la ruta operativa de Cuentas para Superadmin', () => {
    vi_resolveHostLandingSlugMock.mockReturnValue(null);
    authState.token = 'token';
    authState.canAccessSystem = true;
    authState.sessionMode = 'PLATFORM_SUPERADMIN';
    authState.isPlatformSuperadmin = true;
    authState.user = { platformRole: 'SUPERADMIN' };
    onboardingState.completed = true;

    render(
      <MemoryRouter initialEntries={['/app/sistema/cuentas']}>
        <App />
      </MemoryRouter>,
    );

    expect(screen.queryByTestId('system-accounts-page')).not.toBeNull();
  });

  it('mantiene la ruta operativa de Referidos para Superadmin', () => {
    vi_resolveHostLandingSlugMock.mockReturnValue(null);
    authState.token = 'token';
    authState.canAccessSystem = true;
    authState.sessionMode = 'PLATFORM_SUPERADMIN';
    authState.isPlatformSuperadmin = true;
    authState.user = { platformRole: 'SUPERADMIN' };
    onboardingState.completed = true;

    render(
      <MemoryRouter initialEntries={['/app/sistema/referidos']}>
        <App />
      </MemoryRouter>,
    );

    expect(screen.queryByTestId('system-referrals-page')).not.toBeNull();
  });

  it('bloquea la ruta operativa de Cuentas para Owner', () => {
    vi_resolveHostLandingSlugMock.mockReturnValue(null);
    authState.token = 'token';
    authState.canAccessSystem = false;
    authState.sessionMode = 'STANDARD';
    authState.user = { platformRole: 'USER' };
    authState.barberias = [{ id: 'barberia-1', nombre: 'Barberia Uno', rol: 'OWNER', activa: true }];
    authState.activeBarberiaId = 'barberia-1';
    onboardingState.completed = true;
    onboardingState.skipped = true;

    render(
      <MemoryRouter initialEntries={['/app/sistema/cuentas']}>
        <App />
      </MemoryRouter>,
    );

    expect(screen.queryByTestId('dashboard-page')).not.toBeNull();
    expect(screen.queryByTestId('system-accounts-page')).toBeNull();
  });

  it('bloquea la ruta operativa de Referidos para Owner', () => {
    vi_resolveHostLandingSlugMock.mockReturnValue(null);
    authState.token = 'token';
    authState.canAccessSystem = false;
    authState.sessionMode = 'STANDARD';
    authState.user = { platformRole: 'USER' };
    authState.barberias = [{ id: 'barberia-1', nombre: 'Barberia Uno', rol: 'OWNER', activa: true }];
    authState.activeBarberiaId = 'barberia-1';
    onboardingState.completed = true;
    onboardingState.skipped = true;

    render(
      <MemoryRouter initialEntries={['/app/sistema/referidos']}>
        <App />
      </MemoryRouter>,
    );

    expect(screen.queryByTestId('dashboard-page')).not.toBeNull();
    expect(screen.queryByTestId('system-referrals-page')).toBeNull();
  });

  it('redirige a dashboard si un Owner intenta abrir Dashboard > Riesgos', () => {
    vi_resolveHostLandingSlugMock.mockReturnValue(null);
    authState.token = 'token';
    authState.canAccessSystem = false;
    authState.sessionMode = 'STANDARD';
    authState.user = { platformRole: 'USER' };
    authState.barberias = [{ id: 'barberia-1', nombre: 'Barberia Uno', rol: 'OWNER', activa: true }];
    authState.activeBarberiaId = 'barberia-1';
    onboardingState.completed = true;
    onboardingState.skipped = true;

    render(
      <MemoryRouter initialEntries={['/app/sistema/dashboard/riesgos']}>
        <App />
      </MemoryRouter>,
    );

    expect(screen.queryByTestId('dashboard-page')).not.toBeNull();
    expect(screen.queryByTestId('system-risks-page')).toBeNull();
  });

  it('permite abrir Dashboard > Performance de barberías para Superadmin', () => {
    vi_resolveHostLandingSlugMock.mockReturnValue(null);
    authState.token = 'token';
    authState.canAccessSystem = true;
    authState.sessionMode = 'PLATFORM_SUPERADMIN';
    authState.isPlatformSuperadmin = true;
    authState.user = { platformRole: 'SUPERADMIN' };
    onboardingState.completed = true;

    render(
      <MemoryRouter initialEntries={['/app/sistema/dashboard/performance-barberias']}>
        <App />
      </MemoryRouter>,
    );

    expect(screen.queryByTestId('system-barbershop-performance-page')).not.toBeNull();
  });

  it('redirige a dashboard si un Owner intenta abrir Dashboard > Performance de barberías', () => {
    vi_resolveHostLandingSlugMock.mockReturnValue(null);
    authState.token = 'token';
    authState.canAccessSystem = false;
    authState.sessionMode = 'STANDARD';
    authState.user = { platformRole: 'USER' };
    authState.barberias = [{ id: 'barberia-1', nombre: 'Barberia Uno', rol: 'OWNER', activa: true }];
    authState.activeBarberiaId = 'barberia-1';
    onboardingState.completed = true;
    onboardingState.skipped = true;

    render(
      <MemoryRouter initialEntries={['/app/sistema/dashboard/performance-barberias']}>
        <App />
      </MemoryRouter>,
    );

    expect(screen.queryByTestId('dashboard-page')).not.toBeNull();
    expect(screen.queryByTestId('system-barbershop-performance-page')).toBeNull();
  });
});