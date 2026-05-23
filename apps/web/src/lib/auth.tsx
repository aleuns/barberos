import { createContext, PropsWithChildren, useContext, useEffect, useMemo, useState } from 'react';
import type { AccountPlan } from '@barberos/shared';
import { api, setApiToken } from './api';

type AccountState = {
  id: string;
  plan: AccountPlan;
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
  user: { id: string; nombre: string; apellido: string; email: string; platformRole?: 'USER' | 'SUPERADMIN'; emailVerified?: boolean; emailVerifiedAt?: string | null } | null;
  // TODO: Renombrar conceptualmente activeBarberiaId/barberias a account semantics in a future migration without breaking current API contracts.
  barberias: Array<{ id: string; nombre: string; rol: string; activa: boolean }>;
  activeBarberiaId: string | null;
  sucursales: BranchState[];
  activeSucursalId: string | null;
  account: AccountState | null;
  accessDecision: {
    canAccessDashboard: boolean;
    status: string;
    reason: string;
    redirectTo: '/app' | '/payment/pending' | '/payment/suspended' | '/payment/cancelled';
  } | null;
};

type AuthContextValue = AuthState & {
  loading: boolean;
  login: (email: string, password: string) => Promise<{ token: string; user: { id: string; nombre: string; apellido: string; email: string; platformRole?: 'USER' | 'SUPERADMIN'; emailVerified?: boolean; emailVerifiedAt?: string | null }; barberias: Array<{ id: string; nombre: string; rol: string; activa: boolean }>; activeBarberiaId: string | null; sucursales: BranchState[]; activeSucursalId: string | null; account: AccountState | null; accessDecision: AuthState['accessDecision'] }>;
  register: (payload: { nombre: string; apellido: string; email: string; telefono: string; businessName: string; countryCode: string; plan: AccountPlan; password: string; referralCode?: string }) => Promise<{ token: string; user: { id: string; nombre: string; apellido: string; email: string; platformRole?: 'USER' | 'SUPERADMIN'; emailVerified?: boolean; emailVerifiedAt?: string | null }; barberias: Array<{ id: string; nombre: string; rol: string; activa: boolean }>; activeBarberiaId: string | null; sucursales: BranchState[]; activeSucursalId: string | null; account: AccountState | null }>;
  createBarberia: (payload: { nombre: string; telefono?: string; direccion?: string; email?: string; pais?: string; ciudad?: string }) => Promise<{ id: string; nombre: string }>;
  logout: () => void;
  refresh: () => Promise<void>;
  selectBarberia: (barberiaId: string) => Promise<void>;
  selectSucursal: (sucursalId: string) => Promise<void>;
};

const STORAGE_KEY = 'barberia-manager-auth';
const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: PropsWithChildren) {
  const [state, setState] = useState<AuthState>(() => {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw
      ? JSON.parse(raw)
      : { token: null, user: null, barberias: [], activeBarberiaId: null, sucursales: [], activeSucursalId: null, account: null, accessDecision: null };
  });
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setApiToken(state.token);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  }, [state]);

  useEffect(() => {
    void refresh();
  }, []);

  async function refresh(tokenOverride?: string | null) {
    const token = tokenOverride ?? state.token;
    if (!token) {
      setLoading(false);
      return;
    }
    try {
      setApiToken(token);
      const { data } = await api.get('/auth/me');
      setState((current) => ({ ...current, token, ...data }));
    } catch {
      setState({ token: null, user: null, barberias: [], activeBarberiaId: null, sucursales: [], activeSucursalId: null, account: null, accessDecision: null });
      setApiToken(null);
    } finally {
      setLoading(false);
    }
  }

  async function login(email: string, password: string) {
    const { data } = await api.post('/auth/login', { email, password });
    setState({
      token: data.token,
      user: data.user,
      barberias: data.barberias,
      activeBarberiaId: data.activeBarberiaId,
      sucursales: data.sucursales,
      activeSucursalId: data.activeSucursalId,
      account: data.account,
      accessDecision: data.accessDecision,
    });
    setApiToken(data.token);
    return data;
  }

  async function register(payload: { nombre: string; apellido: string; email: string; telefono: string; businessName: string; countryCode: string; plan: AccountPlan; password: string; referralCode?: string }) {
    const { data } = await api.post('/auth/register', payload);
    setState({
      token: data.token,
      user: data.user,
      barberias: data.barberias,
      activeBarberiaId: data.activeBarberiaId,
      sucursales: data.sucursales,
      activeSucursalId: data.activeSucursalId,
      account: data.account,
      accessDecision: data.accessDecision,
    });
    setApiToken(data.token);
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
    setState({ token: null, user: null, barberias: [], activeBarberiaId: null, sucursales: [], activeSucursalId: null, account: null, accessDecision: null });
    setApiToken(null);
  }

  async function selectBarberia(barberiaId: string) {
    const { data } = await api.post('/barberias/seleccionar', { barberiaId });
    setApiToken(data.token);
    setState((current) => ({ ...current, token: data.token, activeBarberiaId: data.activeBarberiaId, activeSucursalId: data.activeSucursalId ?? null }));
    await refresh(data.token);
  }

  async function selectSucursal(sucursalId: string) {
    const { data } = await api.post('/sucursales/seleccionar', { sucursalId });
    setApiToken(data.token);
    setState((current) => ({ ...current, token: data.token, activeBarberiaId: data.activeBarberiaId, activeSucursalId: data.activeSucursalId }));
    await refresh(data.token);
  }

  const value = useMemo(
    () => ({ ...state, loading, login, register, createBarberia, logout, refresh, selectBarberia, selectSucursal }),
    [state, loading],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
