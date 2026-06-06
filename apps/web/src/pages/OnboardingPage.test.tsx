// @vitest-environment jsdom

import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { OnboardingPage } from './OnboardingPage';

const authState = {
  account: { plan: 'INITIAL', effectivePlan: 'MULTI_BRANCH' },
  activeBarberiaId: 'barberia_1',
  barberias: [{ id: 'barberia_1', nombre: 'Moreno\'s' }],
  createBarberia: vi.fn(),
};

const onboardingState = {
  currentStep: 4,
  skipped: false,
  completed: false,
  createdBarberiaName: 'Moreno\'s',
  createdBarberoName: 'Josefina Moreno',
  createdServicioName: 'Corte clásico',
  setCurrentStep: vi.fn(),
  updateDraft: vi.fn(),
  markCompleted: vi.fn(),
  markSkipped: vi.fn(),
};

vi.mock('../lib/auth', () => ({
  useAuth: () => ({
    ...authState,
  }),
}));

vi.mock('../lib/api', () => ({
  api: {
    post: vi.fn(),
  },
}));

vi.mock('../lib/humanizeApiError', () => ({
  humanizeApiError: vi.fn(() => 'error'),
}));

vi.mock('../lib/onboarding', () => ({
  useOnboarding: () => onboardingState,
}));

vi.mock('../shared/i18n/i18n', () => ({
  useI18n: () => ({
    t: (value: string, params?: Record<string, string | number>) => {
      if (value === 'onboarding.step') {
        return `${params?.current}/${params?.total}`;
      }

      if (value === 'onboarding.planBadge') {
        return `Plan ${params?.plan}`;
      }

      if (value === 'auth.register.plans.INITIAL') {
        return 'Inicial';
      }

      if (value === 'auth.register.plans.MULTI_BRANCH') {
        return 'Multi Sucursal';
      }

      return value;
    },
  }),
}));

describe('OnboardingPage', () => {
  afterEach(() => {
    cleanup();
    authState.account = { plan: 'INITIAL', effectivePlan: 'MULTI_BRANCH' };
    onboardingState.setCurrentStep.mockReset();
    onboardingState.markCompleted.mockReset();
    onboardingState.markSkipped.mockReset();
    onboardingState.updateDraft.mockReset();
  });

  it('cierra con handoff operativo y sin caja inicial obligatoria', () => {
    render(
      <MemoryRouter>
        <OnboardingPage />
      </MemoryRouter>,
    );

    expect(screen.getByText('Ya podés empezar a operar')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Ir a Turnos' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Ir al facturador' })).toBeTruthy();
    expect(screen.getByText('Plan contratado: Inicial · Acceso actual: Multi Sucursal')).toBeTruthy();
    expect(screen.queryByText('Saldo inicial de caja')).toBeNull();
  });
});