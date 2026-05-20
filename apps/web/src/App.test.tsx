// @vitest-environment jsdom

import React from 'react';
import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter, useParams } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from './App';

const { vi_resolveHostLandingSlugMock } = vi.hoisted(() => ({
  vi_resolveHostLandingSlugMock: vi.fn<(hostname?: string | null) => string | null>(),
}));

vi.mock('./lib/publicLandingRouting', () => ({
  resolveHostLandingSlug: vi_resolveHostLandingSlugMock,
  resolvePublicLandingSlug: vi.fn(),
}));

vi.mock('./lib/auth', () => ({
  useAuth: () => ({
    token: null,
    loading: false,
    account: null,
    accessDecision: null,
    barberias: [],
    activeBarberiaId: null,
    user: null,
  }),
}));

vi.mock('./lib/onboarding', () => ({
  useOnboarding: () => ({
    loading: false,
    completed: false,
    skipped: false,
  }),
}));

vi.mock('./pages/PublicLandingPage', () => ({
  PublicLandingPage: ({ publicSlug }: { publicSlug?: string | null }) => {
    const params = useParams();
    return <div data-testid="public-landing">{publicSlug ?? params.publicSlug ?? 'missing'}</div>;
  },
}));

vi.mock('./pages/LoginPage', () => ({
  LoginPage: () => <div data-testid="login-page">login</div>,
}));

describe('App public landing routing', () => {
  beforeEach(() => {
    vi_resolveHostLandingSlugMock.mockReset();
  });

  afterEach(() => {
    cleanup();
  });

  it('renderiza la landing publica para un host publico y no muestra login', () => {
    vi_resolveHostLandingSlugMock.mockReturnValue('barberiademo');

    render(
      <MemoryRouter initialEntries={['/']}>
        <App />
      </MemoryRouter>,
    );

    expect(screen.getByTestId('public-landing').textContent).toBe('barberiademo');
    expect(screen.queryByTestId('login-page')).toBeNull();
  });

  it('mantiene el fallback por ruta /landing/:publicSlug', () => {
    vi_resolveHostLandingSlugMock.mockReturnValue(null);

    render(
      <MemoryRouter initialEntries={['/landing/barberiademo']}>
        <App />
      </MemoryRouter>,
    );

    expect(screen.getByTestId('public-landing').textContent).toBe('barberiademo');
  });

  it('sin host publico no renderiza landing publica desde la raiz y cae en login privado', () => {
    vi_resolveHostLandingSlugMock.mockReturnValue(null);

    render(
      <MemoryRouter initialEntries={['/']}>
        <App />
      </MemoryRouter>,
    );

    expect(screen.getByTestId('login-page').textContent).toBe('login');
    expect(screen.queryByTestId('public-landing')).toBeNull();
  });
});