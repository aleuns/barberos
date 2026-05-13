import { createContext, PropsWithChildren, useContext, useEffect, useMemo, useState } from 'react';
import { api, setApiBarberiaId, setApiToken } from './api';

type AuthState = {
  token: string | null;
  user: { id: string; nombre: string; apellido: string; email: string } | null;
  barberias: Array<{ id: string; nombre: string; rol: string; activa: boolean }>;
  activeBarberiaId: string | null;
};

type AuthContextValue = AuthState & {
  loading: boolean;
  login: (email: string, password: string) => Promise<void>;
  register: (payload: { nombre: string; apellido: string; email: string; password: string }) => Promise<void>;
  createBarberia: (payload: { nombre: string; telefono?: string; direccion?: string; email?: string }) => Promise<{ id: string; nombre: string }>;
  logout: () => void;
  refresh: () => Promise<void>;
  selectBarberia: (barberiaId: string) => Promise<void>;
};

const STORAGE_KEY = 'barberia-manager-auth';
const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: PropsWithChildren) {
  const [state, setState] = useState<AuthState>(() => {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw
      ? JSON.parse(raw)
      : { token: null, user: null, barberias: [], activeBarberiaId: null };
  });
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setApiToken(state.token);
    setApiBarberiaId(state.activeBarberiaId);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  }, [state]);

  useEffect(() => {
    void refresh();
  }, []);

  async function refresh() {
    if (!state.token) {
      setLoading(false);
      return;
    }
    try {
      setApiToken(state.token);
      const { data } = await api.get('/auth/me');
      setState((current) => ({ ...current, ...data }));
    } catch {
      setState({ token: null, user: null, barberias: [], activeBarberiaId: null });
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
    });
    setApiToken(data.token);
  }

  async function register(payload: { nombre: string; apellido: string; email: string; password: string }) {
    await api.post('/auth/register', payload);
  }

  async function createBarberia(payload: { nombre: string; telefono?: string; direccion?: string; email?: string }) {
    const { data } = await api.post('/barberias', payload);
    setApiToken(data.token);
    setApiBarberiaId(data.activeBarberiaId);
    setState((current) => ({ ...current, token: data.token, activeBarberiaId: data.activeBarberiaId }));
    await refresh();
    return data.barberia;
  }

  function logout() {
    setState({ token: null, user: null, barberias: [], activeBarberiaId: null });
    setApiToken(null);
    setApiBarberiaId(null);
  }

  async function selectBarberia(barberiaId: string) {
    const { data } = await api.post('/barberias/seleccionar', { barberiaId });
    setApiToken(data.token);
    setApiBarberiaId(data.activeBarberiaId);
    setState((current) => ({ ...current, token: data.token, activeBarberiaId: data.activeBarberiaId }));
    await refresh();
  }

  const value = useMemo(
    () => ({ ...state, loading, login, register, createBarberia, logout, refresh, selectBarberia }),
    [state, loading],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
