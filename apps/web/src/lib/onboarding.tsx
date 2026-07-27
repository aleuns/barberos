import { createContext, PropsWithChildren, useContext, useEffect, useMemo, useState } from 'react';
import { useAuth } from './auth';

export type OnboardingChecklistItemId =
  | 'first-turno'
  | 'first-sale'
  | 'opening-cash'
  | 'products'
  | 'public-booking'
  | 'landing'
  | 'users';

type OnboardingState = {
  currentStep: number;
  completed: boolean;
  skipped: boolean;
  createdBarberiaName: string | null;
  createdBarberoName: string | null;
  createdServicioName: string | null;
  openingBalance: number | null;
  checklistHidden: boolean;
  manualCompletedChecklistIds: OnboardingChecklistItemId[];
};

type OnboardingContextValue = OnboardingState & {
  loading: boolean;
  hasBarberias: boolean;
  activeBarberiaId: string | null;
  setCurrentStep: (step: number) => void;
  updateDraft: (patch: Partial<OnboardingState>) => void;
  markCompleted: () => void;
  markSkipped: () => void;
  setChecklistHidden: (hidden: boolean) => void;
  toggleChecklistItemCompleted: (itemId: OnboardingChecklistItemId) => void;
  resetOnboarding: () => void;
};

const defaultState: OnboardingState = {
  currentStep: 1,
  completed: false,
  skipped: false,
  createdBarberiaName: null,
  createdBarberoName: null,
  createdServicioName: null,
  openingBalance: null,
  checklistHidden: false,
  manualCompletedChecklistIds: [],
};

const OnboardingContext = createContext<OnboardingContextValue | null>(null);

function storageKey(userId?: string) {
  return `barberia-manager-onboarding:${userId ?? 'guest'}`;
}

function resolveOnboardingScope(params: {
  sessionMode: string;
  accountId?: string | null;
  activeBarberiaId?: string | null;
  impersonationTargetAccountId?: string | null;
}) {
  if (params.sessionMode === 'PLATFORM_SUPERADMIN') {
    return null;
  }

  return params.impersonationTargetAccountId ?? params.accountId ?? params.activeBarberiaId ?? null;
}

export function OnboardingProvider({ children }: PropsWithChildren) {
  const { user, barberias, activeBarberiaId, account, impersonation, sessionMode } = useAuth();
  const [loading, setLoading] = useState(true);
  const [state, setState] = useState<OnboardingState>(defaultState);
  const [hydratedScope, setHydratedScope] = useState<string | null>(null);
  const scope = resolveOnboardingScope({
    sessionMode,
    accountId: account?.id ?? null,
    activeBarberiaId,
    impersonationTargetAccountId: impersonation?.targetAccountId ?? null,
  });

  useEffect(() => {
    if (!user?.id || !scope) {
      setState(defaultState);
      setHydratedScope(null);
      setLoading(false);
      return;
    }

    setLoading(true);
    const raw = localStorage.getItem(`${storageKey(user.id)}:${scope}`);
    setState(raw ? { ...defaultState, ...JSON.parse(raw) } : defaultState);
    setHydratedScope(scope);
    setLoading(false);
  }, [scope, user?.id]);

  useEffect(() => {
    if (!user?.id || !scope || loading || hydratedScope !== scope) {
      return;
    }
    localStorage.setItem(`${storageKey(user.id)}:${scope}`, JSON.stringify(state));
  }, [hydratedScope, loading, scope, state, user?.id]);

  useEffect(() => {
    if (loading || hydratedScope !== scope || state.completed || state.skipped) {
      return;
    }
    if (activeBarberiaId && state.currentStep < 3) {
      setState((current) => ({ ...current, currentStep: 3 }));
    }
    if (!barberias.length && state.currentStep > 2 && !activeBarberiaId) {
      setState((current) => ({ ...current, currentStep: 2 }));
    }
  }, [activeBarberiaId, barberias.length, hydratedScope, loading, scope, state.completed, state.currentStep, state.skipped]);

  const value = useMemo<OnboardingContextValue>(
    () => ({
      ...state,
      loading,
      hasBarberias: barberias.length > 0,
      activeBarberiaId,
      setCurrentStep: (step) => setState((current) => ({ ...current, currentStep: step })),
      updateDraft: (patch) => setState((current) => ({ ...current, ...patch })),
      markCompleted: () => setState((current) => ({ ...current, completed: true, skipped: false, currentStep: 5 })),
      markSkipped: () => setState((current) => ({ ...current, skipped: true })),
      setChecklistHidden: (hidden) => setState((current) => ({ ...current, checklistHidden: hidden })),
      toggleChecklistItemCompleted: (itemId) => setState((current) => ({
        ...current,
        manualCompletedChecklistIds: current.manualCompletedChecklistIds.includes(itemId)
          ? current.manualCompletedChecklistIds.filter((currentItemId) => currentItemId !== itemId)
          : [...current.manualCompletedChecklistIds, itemId],
      })),
      resetOnboarding: () => setState(defaultState),
    }),
    [state, loading, barberias.length, activeBarberiaId],
  );

  return <OnboardingContext.Provider value={value}>{children}</OnboardingContext.Provider>;
}

export function useOnboarding() {
  const context = useContext(OnboardingContext);
  if (!context) {
    throw new Error('useOnboarding must be used within OnboardingProvider');
  }
  return context;
}