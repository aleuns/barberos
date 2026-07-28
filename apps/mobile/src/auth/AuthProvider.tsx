import type { CreateInitialBarberiaPayload, CurrentUserPayload, RegisterPayload, SessionPayload } from '@barberos/api-client';
import { createContext, useContext, useEffect, useMemo, useState, type PropsWithChildren } from 'react';
import { mobileApi } from '../api/mobileApi';
import { clearSessionToken, loadSessionToken, saveSessionToken } from './sessionStorage';

type AuthSession = SessionPayload;
type AuthStatus = 'booting' | 'signed-out' | 'signed-in';

type AuthContextValue = {
  status: AuthStatus;
  session: AuthSession | null;
  contextSelectionRequired: boolean;
  contextSelectionCompleted: boolean;
  initialSetupInProgress: boolean;
  login: (input: { email: string; password: string }) => Promise<void>;
  registerAndBootstrap: (input: RegisterPayload, barberia: CreateInitialBarberiaPayload) => Promise<void>;
  completeInitialSetup: (barberia: CreateInitialBarberiaPayload) => Promise<void>;
  logout: () => Promise<void>;
  selectBarberia: (barberiaId: string) => Promise<void>;
  selectSucursal: (sucursalId: string | null) => Promise<void>;
  confirmContextSelection: () => void;
  refreshSession: () => Promise<void>;
};

const AuthContext = createContext<AuthContextValue | null>(null);

function createSessionFromCurrentUser(payload: CurrentUserPayload, token: string) : AuthSession {
  return {
    token,
    ...payload,
  };
}

function canDefaultToAllBranches(session: AuthSession) {
  const activeMembership = session.barberias.find((item) => item.id === session.activeBarberiaId);
  return session.sucursales.length > 1
    && activeMembership?.rol === 'OWNER'
    && session.activeSucursalId !== null;
}

export function AuthProvider({ children }: PropsWithChildren) {
  const [status, setStatus] = useState<AuthStatus>('booting');
  const [session, setSession] = useState<AuthSession | null>(null);
  const [contextSelectionCompleted, setContextSelectionCompleted] = useState(false);
  const [initialSetupInProgress, setInitialSetupInProgress] = useState(false);

  async function persistSession(nextSession: AuthSession) {
    mobileApi.httpClient.setAuthToken(nextSession.token);
    await saveSessionToken(nextSession.token);
    setSession(nextSession);
    setContextSelectionCompleted(true);
    setStatus('signed-in');
  }

  async function bootstrapInitialBarberia(barberia: CreateInitialBarberiaPayload) {
    const created = await mobileApi.onboardingClient.createInitialBarberia(barberia);
    mobileApi.httpClient.setAuthToken(created.token);
    const currentUser = await mobileApi.authClient.me();
    await persistSession(createSessionFromCurrentUser(currentUser, created.token));
  }

  async function completeInitialSetup(barberia: CreateInitialBarberiaPayload) {
    try {
      setInitialSetupInProgress(true);
      await bootstrapInitialBarberia(barberia);
    } finally {
      setInitialSetupInProgress(false);
    }
  }

  async function registerAndBootstrap(input: RegisterPayload, barberia: CreateInitialBarberiaPayload) {
    try {
      setInitialSetupInProgress(true);
      const registered = await mobileApi.authClient.register(input);
      await persistSession(registered);

      if (registered.accessDecision && !registered.accessDecision.canAccessDashboard) {
        return;
      }

      await bootstrapInitialBarberia(barberia);
    } finally {
      setInitialSetupInProgress(false);
    }
  }

  async function refreshSession() {
    const token = session?.token ?? await loadSessionToken();

    if (!token) {
      setSession(null);
      setStatus('signed-out');
      return;
    }

    mobileApi.httpClient.setAuthToken(token);
    const currentUser = await mobileApi.authClient.me();
    const nextSession = createSessionFromCurrentUser(currentUser, token);
    setSession(nextSession);
    setContextSelectionCompleted(true);
    setStatus('signed-in');
  }

  useEffect(() => {
    let mounted = true;

    async function bootstrap() {
      try {
        const token = await loadSessionToken();

        if (!token) {
          if (mounted) {
            setStatus('signed-out');
          }
          return;
        }

        mobileApi.httpClient.setAuthToken(token);
        const currentUser = await mobileApi.authClient.me();

        if (!mounted) {
          return;
        }

        const nextSession = createSessionFromCurrentUser(currentUser, token);
        setSession(nextSession);
        setContextSelectionCompleted(true);
        setStatus('signed-in');
      } catch {
        await clearSessionToken();
        mobileApi.httpClient.setAuthToken(null);

        if (mounted) {
          setSession(null);
          setStatus('signed-out');
        }
      }
    }

    void bootstrap();

    return () => {
      mounted = false;
    };
  }, []);

  async function login(input: { email: string; password: string }) {
    let nextSession = await mobileApi.authClient.login(input);
    mobileApi.httpClient.setAuthToken(nextSession.token);

    if (canDefaultToAllBranches(nextSession)) {
      const selected = await mobileApi.contextClient.selectSucursal({ sucursalId: null });
      mobileApi.httpClient.setAuthToken(selected.token);
      nextSession = createSessionFromCurrentUser(await mobileApi.authClient.me(), selected.token);
    }

    await saveSessionToken(nextSession.token);
    setSession(nextSession);
    setContextSelectionCompleted(true);
    setStatus('signed-in');
  }

  async function logout() {
    await clearSessionToken();
    mobileApi.httpClient.setAuthToken(null);
    setSession(null);
    setContextSelectionCompleted(true);
    setInitialSetupInProgress(false);
    setStatus('signed-out');
  }

  async function selectBarberia(barberiaId: string) {
    const result = await mobileApi.contextClient.selectBarberia({ barberiaId });
    await saveSessionToken(result.token);
    mobileApi.httpClient.setAuthToken(result.token);
    const currentUser = await mobileApi.authClient.me();
    const nextSession = createSessionFromCurrentUser(currentUser, result.token);
    setSession(nextSession);
    setContextSelectionCompleted(true);
    setStatus('signed-in');
  }

  async function selectSucursal(sucursalId: string | null) {
    const result = await mobileApi.contextClient.selectSucursal({ sucursalId });
    await saveSessionToken(result.token);
    mobileApi.httpClient.setAuthToken(result.token);
    const currentUser = await mobileApi.authClient.me();
    const nextSession = createSessionFromCurrentUser(currentUser, result.token);
    setSession(nextSession);
    setContextSelectionCompleted(true);
    setStatus('signed-in');
  }

  const contextSelectionRequired = false;

  const value = useMemo<AuthContextValue>(() => ({
    status,
    session,
    contextSelectionRequired,
    contextSelectionCompleted,
    initialSetupInProgress,
    login,
    registerAndBootstrap,
    completeInitialSetup,
    logout,
    selectBarberia,
    selectSucursal,
    confirmContextSelection: () => setContextSelectionCompleted(true),
    refreshSession,
  }), [contextSelectionCompleted, contextSelectionRequired, initialSetupInProgress, session, status]);

  return (
    <AuthContext.Provider value={value}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);

  if (!context) {
    throw new Error('useAuth debe usarse dentro de AuthProvider');
  }

  return context;
}
