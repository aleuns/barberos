// @vitest-environment jsdom

import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LoginPage } from './LoginPage';

const { loginMock, verifyTwoFactorMock, resendTwoFactorEmailMock } = vi.hoisted(() => ({
  loginMock: vi.fn(),
  verifyTwoFactorMock: vi.fn(),
  resendTwoFactorEmailMock: vi.fn(),
}));

vi.mock('../lib/auth', () => ({
  useAuth: () => ({
    login: loginMock,
    verifyTwoFactor: verifyTwoFactorMock,
    resendTwoFactorEmail: resendTwoFactorEmailMock,
  }),
}));

vi.mock('../lib/api', () => ({
  api: {
    get: vi.fn(),
  },
  resolveAssetUrl: vi.fn((value: string | null | undefined) => value ?? null),
}));

vi.mock('../lib/accountPlan', () => ({
  accountHasFeature: vi.fn(() => false),
}));

vi.mock('../lib/humanizeApiError', () => ({
  humanizeApiError: vi.fn(() => 'error'),
}));

vi.mock('../lib/runtimeEnv', () => ({
  smokeLoginEnabled: false,
}));

vi.mock('../lib/marketingSite', () => ({
  buildMarketingSiteUrl: vi.fn((path: string) => `https://barberos.fashion${path.startsWith('/') ? path : `/${path}`}`),
}));

vi.mock('../shared/i18n/i18n', () => ({
  useI18n: () => ({
    t: (key: string) => key,
  }),
}));

describe('LoginPage', () => {
  beforeEach(() => {
    loginMock.mockReset();
    verifyTwoFactorMock.mockReset();
    resendTwoFactorEmailMock.mockReset();
  });

  afterEach(() => {
    cleanup();
  });

  it('envia el CTA de registro al flujo publico de seleccion de plan', () => {
    render(
      <MemoryRouter initialEntries={['/login']}>
        <LoginPage />
      </MemoryRouter>,
    );

    expect(screen.getByRole('link', { name: 'auth.login.registerLink' }).getAttribute('href')).toBe('https://barberos.fashion/#planes');
  });
});