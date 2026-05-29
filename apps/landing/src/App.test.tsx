// @vitest-environment jsdom

import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resolveRegisterEntry } from '@barberos/shared';
import App, { buildRegisterHref } from './App';
import { resolveAppPublicUrl } from './data/config';

const referralPayload = {
  valid: true,
  code: 'ACTIVO60',
  publicName: 'Embajador Barber',
  promotionType: 'FREE_DAYS' as const,
  freeDays: 60,
  publicLink: 'https://barberos.fashion/r/ACTIVO60',
  widgetLink: 'https://barberos.fashion/widgets/referral?code=ACTIVO60',
  qrSvgUrl: null,
  qrPngUrl: null,
  widgetSnippet: '<iframe></iframe>',
  shareText: 'Probalo 60 dias',
  ctaLabel: 'Ver planes',
};

describe('Landing referral CTA', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    window.history.replaceState({}, '', '/r/ACTIVO60');
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: true,
      json: async () => referralPayload,
    }));
  });

  afterEach(() => {
    cleanup();
  });

  it('renderiza el CTA de alta real desde /r/:code con host local y referral preservado', async () => {
    render(<App />);

    const registerCta = await waitFor(() => screen.getByRole('link', { name: 'Crear cuenta con referido' }));
    const href = registerCta.getAttribute('href');

    expect(href).not.toBeNull();
    expect(href?.startsWith('http://localhost:5174/register')).toBe(true);
    expect(href?.includes('ref=ACTIVO60')).toBe(true);
    expect(href?.includes('/login')).toBe(false);

    const url = new URL(href!);
    expect(url.pathname).toBe('/register');
    expect(resolveRegisterEntry(url.searchParams).plan).toBe('INITIAL');
    expect(resolveRegisterEntry(url.searchParams).referralCode).toBe('ACTIVO60');
  });

  it('resuelve la app local para localhost o red privada y usa el host configurado en produccion', () => {
    expect(resolveAppPublicUrl({
      location: { protocol: 'http:', hostname: 'localhost' },
      configuredUrl: 'https://app.barberos.fashion',
      isDev: false,
    })).toBe('http://localhost:5174');

    expect(resolveAppPublicUrl({
      location: { protocol: 'http:', hostname: '192.168.1.25' },
      configuredUrl: 'https://app.barberos.fashion',
      isDev: false,
    })).toBe('http://192.168.1.25:5174');

    const productionHref = buildRegisterHref('ACTIVO60', 'https://app.barberos.fashion/register');
    const productionUrl = new URL(productionHref);

    expect(resolveAppPublicUrl({
      location: { protocol: 'https:', hostname: 'barberos.fashion' },
      configuredUrl: 'https://app.barberos.fashion',
      isDev: false,
    })).toBe('https://app.barberos.fashion');
    expect(productionUrl.origin).toBe('https://app.barberos.fashion');
    expect(productionUrl.pathname).toBe('/register');
    expect(productionUrl.searchParams.get('ref')).toBe('ACTIVO60');
    expect(resolveRegisterEntry(productionUrl.searchParams).plan).toBe('INITIAL');
    expect(productionHref.includes('/login')).toBe(false);
  });
});
