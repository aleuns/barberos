import type { CurrentUserPayload, SessionPayload } from '@barberos/api-client';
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
  login: (input: { email: string; password: string }) => Promise<void>;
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

function hasMultipleOperationalContexts(session: AuthSession | null) {
  if (!session) {
    return false;
  }

  return session.barberias.length > 1 || session.sucursales.length > 1;
}

export function AuthProvider({ children }: PropsWithChildren) {
  const [status, setStatus] = useState<AuthStatus>('booting');
  const [session, setSession] = useState<AuthSession | null>(null);
  const [contextSelectionCompleted, setContextSelectionCompleted] = useState(false);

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
    setContextSelectionCompleted(!hasMultipleOperationalContexts(nextSession));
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
        setContextSelectionCompleted(!hasMultipleOperationalContexts(nextSession));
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
    const nextSession = await mobileApi.authClient.login(input);
    await saveSessionToken(nextSession.token);
    mobileApi.httpClient.setAuthToken(nextSession.token);
    setSession(nextSession);
    setContextSelectionCompleted(!hasMultipleOperationalContexts(nextSession));
    setStatus('signed-in');
  }

  async function logout() {
    await clearSessionToken();
    mobileApi.httpClient.setAuthToken(null);
    setSession(null);
    setContextSelectionCompleted(false);
    setStatus('signed-out');
  }

  async function selectBarberia(barberiaId: string) {
    const result = await mobileApi.contextClient.selectBarberia({ barberiaId });
    await saveSessionToken(result.token);
    mobileApi.httpClient.setAuthToken(result.token);
    const currentUser = await mobileApi.authClient.me();
    const nextSession = createSessionFromCurrentUser(currentUser, result.token);
    setSession(nextSession);
    setContextSelectionCompleted(false);
    setStatus('signed-in');
  }

  async function selectSucursal(sucursalId: string | null) {
    const result = await mobileApi.contextClient.selectSucursal({ sucursalId });
    await saveSessionToken(result.token);
    mobileApi.httpClient.setAuthToken(result.token);
    const currentUser = await mobileApi.authClient.me();
    const nextSession = createSessionFromCurrentUser(currentUser, result.token);
    setSession(nextSession);
    setContextSelectionCompleted(false);
    setStatus('signed-in');
  }

  const contextSelectionRequired = status === 'signed-in'
    && hasMultipleOperationalContexts(session)
    && !contextSelectionCompleted;

  const value = useMemo<AuthContextValue>(() => ({
    status,
    session,
    contextSelectionRequired,
    contextSelectionCompleted,
    login,
    logout,
    selectBarberia,
    selectSucursal,
    confirmContextSelection: () => setContextSelectionCompleted(true),
    refreshSession,
  }), [contextSelectionCompleted, contextSelectionRequired, session, status]);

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