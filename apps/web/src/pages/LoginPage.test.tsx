// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LoginPage } from './LoginPage';

const { loginMock, verifyTwoFactorMock, resendTwoFactorEmailMock, apiGetMock } = vi.hoisted(() => ({
  loginMock: vi.fn(),
  verifyTwoFactorMock: vi.fn(),
  resendTwoFactorEmailMock: vi.fn(),
  apiGetMock: vi.fn(),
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
    get: apiGetMock,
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
    apiGetMock.mockReset();
  });

  afterEach(() => {
    cleanup();
  });

  it('envia el CTA de registro a la pagina de registro de la app', () => {
    render(
      <MemoryRouter initialEntries={['/login']}>
        <LoginPage />
      </MemoryRouter>,
    );

    expect(screen.getByRole('link', { name: 'auth.login.registerLink' }).getAttribute('href')).toBe('/register');
  });

  it('precarga el email desde query params', () => {
    render(
      <MemoryRouter initialEntries={['/login?email=owner%40example.com']}>
        <LoginPage />
      </MemoryRouter>,
    );

    expect((screen.getByPlaceholderText('auth.login.emailPlaceholder') as HTMLInputElement).value).toBe('owner@example.com');
  });

  it('usa el email precargado al intentar login', async () => {
    loginMock.mockResolvedValueOnce({
      user: { platformRole: 'USER' },
      impersonation: null,
      securitySetupRequired: false,
      accessDecision: { canAccessDashboard: false, redirectTo: '/payment/pending' },
    });

    render(
      <MemoryRouter initialEntries={['/login?email=owner%40example.com']}>
        <LoginPage />
      </MemoryRouter>,
    );

    fireEvent.change(screen.getByPlaceholderText('auth.login.passwordPlaceholder'), { target: { value: 'secret123' } });
    fireEvent.click(screen.getByRole('button', { name: 'auth.login.submit' }));

    await waitFor(() => {
      expect(loginMock).toHaveBeenCalledWith('owner@example.com', 'secret123');
    });
  });

  it('habilita branding publico cuando la feature efectiva viene desde el backend aunque el plan real no la tenga', async () => {
    apiGetMock.mockResolvedValueOnce({
      data: {
        account: {
          slug: 'fade-studio',
          plan: 'INITIAL',
          effectivePlan: 'PROFESSIONAL',
          businessName: 'Fade Studio',
          features: {
            customBranding: true,
          },
          branding: {
            businessName: 'Fade Studio Premium',
            welcomeText: 'Bienvenido a tu acceso personalizado',
            primaryColor: '#123456',
          },
        },
      },
    });

    render(
      <MemoryRouter initialEntries={['/login?account=fade-studio']}>
        <LoginPage />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText('Fade Studio Premium')).toBeTruthy();
    });

    expect(screen.getByText('Bienvenido a tu acceso personalizado')).toBeTruthy();
  });
});