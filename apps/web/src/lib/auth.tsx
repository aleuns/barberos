import { createContext, PropsWithChildren, useContext, useEffect, useMemo, useState } from 'react';
import type {
  AccountPlan,
  PublicMarketingSiteId,
  ResolvedProductProfile,
  TwoFactorMethod,
  UserRole,
} from '@barberos/shared';
import { api, setApiToken, setTrustedDeviceToken } from './api';
import { getActiveBarberiaRole } from './permissions';

type AccountState = {
  id: string;
  plan: AccountPlan;
  realPlan?: AccountPlan | null;
  effectivePlan?: AccountPlan | null;
  effectiveFeatures?: string[];
  canConfigureLanding?: boolean;
  canConfigurePublicBooking?: boolean;
  effectiveLimits?: {
    branches: number | null;
    barbers: number | null;
    users: number | null;
    clients: number | null;
  };
  accessReason?: string | null;
  accessSource?: string | null;
  activeOverlay?: {
    status: string;
    displayName: string | null;
    reasonCode: string | null;
    effectivePlan: string | null;
    startsAt: string | null;
    endsAt: string | null;
    permanent: boolean;
  } | null;
  productProfile?: ResolvedProductProfile;
  businessName: string;
  phone: string | null;
  countryCode: string;
  slug: string;
  isActive?: boolean;
  deletedAt?: string | null;
  deletionRequestedAt?: string | null;
  deletionReason?: string | null;
  canBeRestored?: boolean;
  subscription: {
    id: string;
    plan: AccountPlan;
    countryCode: string;
    status: 'TRIAL' | 'PENDING_PAYMENT' | 'PENDING_ACTIVATION' | 'ACTIVE' | 'PAUSED' | 'PAST_DUE' | 'GRACE_PERIOD' | 'PAYMENT_FAILED' | 'SUSPENDED' | 'CANCELLED';
    provider: 'MERCADO_PAGO' | 'MANUAL' | null;
    providerReferenceType?: 'CHECKOUT_PREFERENCE' | 'PREAPPROVAL' | null;
    changeStatus?: 'NONE' | 'UPGRADE_PENDING' | 'DOWNGRADE_SCHEDULED' | 'PAUSE_SCHEDULED' | 'CANCELLATION_SCHEDULED' | 'CANCELLED' | 'REACTIVATION_PENDING' | null;
    pendingPlan?: AccountPlan | null;
    changeEffectiveAt?: string | null;
    cancelAtPeriodEnd?: boolean;
    currentPeriodStart?: string | null;
    currentPeriodEnd?: string | null;
    planPriceAtSubscription?: number | null;
    planCurrencyAtSubscription?: string | null;
    pauseRequestedAt?: string | null;
    pausedAt?: string | null;
    checkoutUrl?: string | null;
    activatedAt?: string | null;
    nextBillingAt?: string | null;
    gracePeriodEndsAt?: string | null;
    cancelledAt?: string | null;
    externalReference?: string;
    providerReferenceId?: string | null;
    providerPaymentId?: string | null;
    lastProviderStatus?: string | null;
    lastPaymentStatus?: string | null;
    lastPaymentAt?: string | null;
    paymentRetryBlockedReason?: string | null;
    paymentRetryBlockedUntil?: string | null;
    paymentRetryBlockedMessage?: string | null;
    recurringAmount?: number | null;
    recurringCurrency?: string | null;
    recurringInterval?: number | null;
    recurringIntervalUnit?: string | null;
  } | null;
  branding: {
    businessName?: string | null;
    logoUrl?: string | null;
    primaryColor?: string | null;
    loginBackgroundUrl?: string | null;
    welcomeText?: string | null;
    publicBookingSlug?: string | null;
    instagramUrl?: string | null;
    whatsappNumber?: string | null;
  } | null;
};

type BranchState = {
  id: string;
  nombre: string;
  activa: boolean;
};

type AuthState = {
  token: string | null;
  user: {
    id: string;
    nombre: string;
    apellido: string;
    email: string;
    platformRole?: 'USER' | 'SUPERADMIN';
    emailVerified?: boolean;
    emailVerifiedAt?: string | null;
    twoFactorEnabled?: boolean;
    twoFactorMethod?: TwoFactorMethod | null;
    recoveryCodesRemaining?: number;
  } | null;
  // TODO: Renombrar conceptualmente activeBarberiaId/barberias a account semantics in a future migration without breaking current API contracts.
  barberias: Array<{ id: string; nombre: string; rol: string; activa: boolean }>;
  activeBarberiaId: string | null;
  sucursales: BranchState[];
  activeSucursalId: string | null;
  allSucursales: boolean;
  securitySetupRequired: boolean;
  localSuperadminTwoFactorBypassEnabled: boolean;
  impersonation: {
    active: boolean;
    targetAccountId: string;
    targetBarberiaId: string;
    targetOwnerUserId: string;
    targetBusinessName?: string | null;
    sourceBarberiaId?: string | null;
    sourceSucursalId?: string | null;
  } | null;
  account: AccountState | null;
  accessDecision: {
    canAccessDashboard: boolean;
    status: string;
    reason: string;
    redirectTo: '/app' | '/payment/pending' | '/payment/suspended' | '/payment/cancelled';
  } | null;
};

type SessionPayload = {
  token: string;
  user: NonNullable<AuthState['user']>;
  barberias: AuthState['barberias'];
  activeBarberiaId: string | null;
  sucursales: BranchState[];
  activeSucursalId: string | null;
  allSucursales?: boolean;
  securitySetupRequired?: boolean;
  localSuperadminTwoFactorBypassEnabled?: boolean;
  impersonation?: AuthState['impersonation'];
  account: AccountState | null;
  accessDecision: AuthState['accessDecision'];
  trustedDeviceToken?: string | null;
  registerBenefitCode?: {
    code: string;
    applied: boolean;
    message: string;
  } | null;
};

type TwoFactorChallengePayload = {
  requiresTwoFactor: true;
  challengeId: string;
  method: TwoFactorMethod;
  expiresAt: string;
  maskedEmail?: string | null;
  canTrustDevice: boolean;
};

type LoginResult = SessionPayload | TwoFactorChallengePayload;

function isTwoFactorChallengePayload(value: LoginResult): value is TwoFactorChallengePayload {
  return 'requiresTwoFactor' in value && value.requiresTwoFactor === true;
}

function sanitizeAuthState(nextState: AuthState): AuthState {
  if (nextState.user?.platformRole === 'SUPERADMIN' && !nextState.impersonation?.active) {
    return {
      ...nextState,
      activeBarberiaId: null,
      activeSucursalId: null,
      allSucursales: false,
      sucursales: [],
      account: null,
      accessDecision: null,
      impersonation: null,
    };
  }

  return nextState;
}

export type SessionMode = 'OPERATIONAL' | 'PLATFORM_SUPERADMIN' | 'SUPERADMIN_IMPERSONATION';

type AuthContextValue = AuthState & {
  loading: boolean;
  sessionMode: SessionMode;
  effectiveRole: UserRole | null;
  isImpersonating: boolean;
  isPlatformSuperadmin: boolean;
  canAccessSystem: boolean;
  canUseAllSucursales: boolean;
  bypassAccountStatusRedirect: boolean;
  showOperationalContextSelectors: boolean;
  configurationView: 'FULL' | 'SECURITY_ONLY';
  login: (email: string, password: string) => Promise<LoginResult>;
  verifyTwoFactor: (payload: { challengeId: string; code: string; trustDevice?: boolean; deviceLabel?: string | null }) => Promise<SessionPayload>;
  resendTwoFactorEmail: (challengeId: string) => Promise<{ resent: boolean; expiresAt: string; maskedEmail?: string | null }>;
  register: (payload: {
    nombre: string;
    apellido: string;
    email: string;
    telefono: string;
    businessName: string;
    countryCode: string;
    plan: AccountPlan;
    password: string;
    referralCode?: string;
    benefitCode?: string;
    campaignCode?: string;
    specialtySlug?: string;
    acquisitionSiteId?: PublicMarketingSiteId;
    prospectId?: string;
    utmSource?: string;
    utmMedium?: string;
    utmCampaign?: string;
    utmContent?: string;
    utmTerm?: string;
  }) => Promise<SessionPayload>;
  applySessionPayload: (payload: SessionPayload) => void;
  createBarberia: (payload: { nombre: string; telefono?: string; direccion?: string; email?: string; pais?: string; ciudad?: string }) => Promise<{ id: string; nombre: string }>;
  logout: () => void;
  refresh: () => Promise<void>;
  selectBarberia: (barberiaId: string) => Promise<void>;
  selectSucursal: (sucursalId: string | null) => Promise<void>;
  startOwnerImpersonation: (accountId: string) => Promise<void>;
  stopOwnerImpersonation: () => Promise<void>;
};

const STORAGE_KEY = 'barberia-manager-auth';
const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: PropsWithChildren) {
  const emptyState: AuthState = {
    token: null,
    user: null,
    barberias: [],
    activeBarberiaId: null,
    sucursales: [],
    activeSucursalId: null,
    allSucursales: false,
    securitySetupRequired: false,
    localSuperadminTwoFactorBypassEnabled: false,
    impersonation: null,
    account: null,
    accessDecision: null,
  };
  const [state, setState] = useState<AuthState>(() => {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw
      ? JSON.parse(raw)
      : emptyState;
  });
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setApiToken(state.token);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  }, [state]);

  useEffect(() => {
    void refresh();
  }, []);

  function applySession(data: SessionPayload) {
    if (data.trustedDeviceToken !== undefined) {
      setTrustedDeviceToken(data.trustedDeviceToken ?? null);
    }

    setState(sanitizeAuthState({
      token: data.token,
      user: data.user,
      barberias: data.barberias,
      activeBarberiaId: data.activeBarberiaId,
      sucursales: data.sucursales,
      activeSucursalId: data.activeSucursalId,
      allSucursales: data.allSucursales ?? false,
      securitySetupRequired: data.securitySetupRequired ?? false,
      localSuperadminTwoFactorBypassEnabled: data.localSuperadminTwoFactorBypassEnabled ?? false,
      impersonation: data.impersonation ?? null,
      account: data.account,
      accessDecision: data.accessDecision,
    }));
    setApiToken(data.token);
  }

  async function refresh(tokenOverride?: string | null) {
    const token = tokenOverride ?? state.token;
    if (!token) {
      setLoading(false);
      return;
    }
    try {
      setApiToken(token);
      const { data } = await api.get('/auth/me');
      setState((current) => sanitizeAuthState({ ...current, token, ...data, allSucursales: data.allSucursales ?? false, securitySetupRequired: data.securitySetupRequired ?? false, localSuperadminTwoFactorBypassEnabled: data.localSuperadminTwoFactorBypassEnabled ?? false, impersonation: data.impersonation ?? null }));
    } catch {
      setState(emptyState);
      setApiToken(null);
    } finally {
      setLoading(false);
    }
  }

  async function login(email: string, password: string) {
    const { data } = await api.post<LoginResult>('/auth/login', { email, password });
    if (isTwoFactorChallengePayload(data)) {
      return data;
    }

    applySession(data);
    return data;
  }

  async function verifyTwoFactor(payload: { challengeId: string; code: string; trustDevice?: boolean; deviceLabel?: string | null }) {
    const { data } = await api.post<SessionPayload>('/auth/2fa/verify', payload);
    applySession(data);
    return data;
  }

  async function resendTwoFactorEmail(challengeId: string) {
    const { data } = await api.post<{ resent: boolean; expiresAt: string; maskedEmail?: string | null }>('/auth/2fa/email/resend', { challengeId });
    return data;
  }

  async function register(payload: {
    nombre: string;
    apellido: string;
    email: string;
    telefono: string;
    businessName: string;
    countryCode: string;
    plan: AccountPlan;
    password: string;
    referralCode?: string;
    benefitCode?: string;
    campaignCode?: string;
    specialtySlug?: string;
    acquisitionSiteId?: PublicMarketingSiteId;
    prospectId?: string;
    utmSource?: string;
    utmMedium?: string;
    utmCampaign?: string;
    utmContent?: string;
    utmTerm?: string;
  }) {
    const { data } = await api.post<SessionPayload>('/auth/register', payload);
    applySession(data);
    return data;
  }

  async function createBarberia(payload: { nombre: string; telefono?: string; direccion?: string; email?: string; pais?: string; ciudad?: string }) {
    const { data } = await api.post('/barberias', payload);
    setApiToken(data.token);
    setState((current) => ({ ...current, token: data.token, activeBarberiaId: data.activeBarberiaId, activeSucursalId: data.activeSucursalId ?? null }));
    await refresh(data.token);
    return data.barberia;
  }

  function logout() {
    setState(emptyState);
    setApiToken(null);
  }

  async function selectBarberia(barberiaId: string) {
    const { data } = await api.post('/barberias/seleccionar', { barberiaId });
    setApiToken(data.token);
    setState((current) => ({ ...current, token: data.token, activeBarberiaId: data.activeBarberiaId, activeSucursalId: data.activeSucursalId ?? null }));
    await refresh(data.token);
  }

  async function selectSucursal(sucursalId: string | null) {
    const { data } = await api.post('/sucursales/seleccionar', { sucursalId });
    setApiToken(data.token);
    setState((current) => ({ ...current, token: data.token, activeBarberiaId: data.activeBarberiaId, activeSucursalId: data.activeSucursalId, allSucursales: data.allSucursales ?? false }));
    await refresh(data.token);
  }

  async function startOwnerImpersonation(accountId: string) {
    const { data } = await api.post<SessionPayload>(`/system/accounts/${accountId}/impersonation/start`);
    applySession(data);
  }

  async function stopOwnerImpersonation() {
    const { data } = await api.post<SessionPayload>('/system/impersonation/stop');
    applySession(data);
  }

  const isImpersonating = Boolean(state.impersonation?.active);
  const sessionMode: SessionMode = isImpersonating
    ? 'SUPERADMIN_IMPERSONATION'
    : state.user?.platformRole === 'SUPERADMIN'
      ? 'PLATFORM_SUPERADMIN'
      : 'OPERATIONAL';
  const isPlatformSuperadmin = sessionMode === 'PLATFORM_SUPERADMIN';
  const effectiveRole = sessionMode === 'SUPERADMIN_IMPERSONATION' ? 'OWNER' : getActiveBarberiaRole(state.barberias, state.activeBarberiaId);
  const canAccessSystem = sessionMode === 'PLATFORM_SUPERADMIN';
  const canUseAllSucursales = canAccessSystem || effectiveRole === 'OWNER';
  const bypassAccountStatusRedirect = sessionMode !== 'OPERATIONAL';
  const showOperationalContextSelectors = sessionMode !== 'PLATFORM_SUPERADMIN';
  const configurationView = sessionMode === 'PLATFORM_SUPERADMIN' ? 'SECURITY_ONLY' as const : 'FULL' as const;

  const value = useMemo(
    () => ({
      ...state,
      loading,
      sessionMode,
      effectiveRole,
      isImpersonating,
      isPlatformSuperadmin,
      canAccessSystem,
      canUseAllSucursales,
      bypassAccountStatusRedirect,
      showOperationalContextSelectors,
      configurationView,
      login,
      verifyTwoFactor,
      resendTwoFactorEmail,
      register,
      applySessionPayload: applySession,
      createBarberia,
      logout,
      refresh,
      selectBarberia,
      selectSucursal,
      startOwnerImpersonation,
      stopOwnerImpersonation,
    }),
    [state, loading, sessionMode, effectiveRole, isImpersonating, isPlatformSuperadmin, canAccessSystem, canUseAllSucursales, bypassAccountStatusRedirect, showOperationalContextSelectors, configurationView],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
