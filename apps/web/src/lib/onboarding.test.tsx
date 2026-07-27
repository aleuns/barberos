// @vitest-environment jsdom

import React from 'react';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { OnboardingProvider, useOnboarding } from './onboarding';

const { authState } = vi.hoisted(() => ({
  authState: {
    user: { id: 'superadmin-1' },
    barberias: [] as Array<{ id: string; nombre: string; rol: string; activa: boolean }>,
    activeBarberiaId: null as string | null,
    account: null as { id: string } | null,
    impersonation: null as { active: boolean; targetAccountId: string } | null,
    sessionMode: 'PLATFORM_SUPERADMIN',
  },
}));

vi.mock('./auth', () => ({
  useAuth: () => authState,
}));

function OnboardingProbe() {
  const onboarding = useOnboarding();

  return (
    <div>
      <span data-testid="step">{String(onboarding.currentStep)}</span>
      <span data-testid="completed">{String(onboarding.completed)}</span>
      <span data-testid="active-barberia">{onboarding.activeBarberiaId ?? 'none'}</span>
      <span data-testid="checklist-hidden">{String(onboarding.checklistHidden)}</span>
      <span data-testid="checklist-manual">{onboarding.manualCompletedChecklistIds.join(',') || 'none'}</span>
      <button type="button" onClick={() => onboarding.setChecklistHidden(true)}>hide-checklist</button>
      <button type="button" onClick={() => onboarding.toggleChecklistItemCompleted('users')}>complete-users</button>
    </div>
  );
}

describe('OnboardingProvider scope', () => {
  afterEach(() => {
    localStorage.clear();
    authState.user = { id: 'superadmin-1' };
    authState.barberias = [];
    authState.activeBarberiaId = null;
    authState.account = null;
    authState.impersonation = null;
    authState.sessionMode = 'PLATFORM_SUPERADMIN';
    cleanup();
  });

  it('no conserva onboarding de una cuenta impersonada al volver a Superadmin global', async () => {
    localStorage.setItem('barberia-manager-onboarding:superadmin-1:account-1', JSON.stringify({ currentStep: 4, completed: true, skipped: false }));
    authState.sessionMode = 'SUPERADMIN_IMPERSONATION';
    authState.impersonation = { active: true, targetAccountId: 'account-1' };

    const { rerender } = render(
      <OnboardingProvider>
        <OnboardingProbe />
      </OnboardingProvider>,
    );

    await waitFor(() => expect(screen.getByTestId('completed').textContent).toBe('true'));

    authState.sessionMode = 'PLATFORM_SUPERADMIN';
    authState.impersonation = null;

    rerender(
      <OnboardingProvider>
        <OnboardingProbe />
      </OnboardingProvider>,
    );

    await waitFor(() => expect(screen.getByTestId('step').textContent).toBe('1'));
    expect(screen.getByTestId('completed').textContent).toBe('false');
    expect(localStorage.getItem('barberia-manager-onboarding:superadmin-1')).toBeNull();
  });

  it('persiste el estado del checklist por scope de cuenta', async () => {
    authState.sessionMode = 'SUPERADMIN_IMPERSONATION';
    authState.impersonation = { active: true, targetAccountId: 'account-1' };

    render(
      <OnboardingProvider>
        <OnboardingProbe />
      </OnboardingProvider>,
    );

    screen.getByRole('button', { name: 'hide-checklist' }).click();
    screen.getByRole('button', { name: 'complete-users' }).click();

    await waitFor(() => expect(screen.getByTestId('checklist-hidden').textContent).toBe('true'));
    expect(screen.getByTestId('checklist-manual').textContent).toBe('users');

    const persisted = localStorage.getItem('barberia-manager-onboarding:superadmin-1:account-1');
    expect(persisted).toContain('"checklistHidden":true');
    expect(persisted).toContain('"manualCompletedChecklistIds":["users"]');
  });

  it('reanuda el paso de presets después de hidratar una cuenta con Sucursal activa', async () => {
    localStorage.setItem('barberia-manager-onboarding:owner-1:account-1', JSON.stringify({ currentStep: 4, completed: false, skipped: false }));
    authState.user = { id: 'owner-1' };
    authState.sessionMode = 'OPERATIONAL';
    authState.account = { id: 'account-1' };
    authState.barberias = [{ id: 'barberia-1', nombre: 'Principal', rol: 'OWNER', activa: true }];
    authState.activeBarberiaId = 'barberia-1';

    render(
      <OnboardingProvider>
        <OnboardingProbe />
      </OnboardingProvider>,
    );

    await waitFor(() => expect(screen.getByTestId('step').textContent).toBe('4'));
    expect(localStorage.getItem('barberia-manager-onboarding:owner-1:account-1')).toContain('"currentStep":4');
  });
});