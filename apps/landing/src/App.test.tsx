// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resolveRegisterEntry } from '@barberos/shared';
import App, { buildCommercialRegisterHref, buildRegisterHref } from './App';
import { resolveAppPublicUrl, resolveLandingApiUrl } from './data/config';

const referralPayload = {
  valid: true,
  code: 'ACTIVO60',
  publicName: 'Embajador Barber',
  promotionType: 'FREE_DAYS' as const,
  freeDays: 60,
  publicLink: 'https://turnogestor.com/r/ACTIVO60',
  widgetLink: 'https://turnogestor.com/widgets/referral?code=ACTIVO60',
  qrSvgUrl: null,
  qrPngUrl: null,
  widgetSnippet: '<iframe></iframe>',
  shareText: 'Probalo 60 dias',
  ctaLabel: 'Ver planes',
};

describe('Landing referral CTA', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
    window.history.replaceState({}, '', '/r/ACTIVO60');
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: true,
      json: async () => referralPayload,
    }));
  });

  afterEach(() => {
    cleanup();
    delete (window as Window & { fbq?: unknown }).fbq;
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
      configuredUrl: 'https://app.turnogestor.com',
      isDev: false,
    })).toBe('http://localhost:5174');

    expect(resolveAppPublicUrl({
      location: { protocol: 'http:', hostname: '192.168.1.25' },
      configuredUrl: 'https://app.turnogestor.com',
      isDev: false,
    })).toBe('http://192.168.1.25:5174');

    const productionHref = buildRegisterHref('ACTIVO60', 'https://app.turnogestor.com/register');
    const productionUrl = new URL(productionHref);

    expect(resolveAppPublicUrl({
      location: { protocol: 'https:', hostname: 'turnogestor.com' },
      configuredUrl: 'https://app.turnogestor.com',
      isDev: false,
    })).toBe('https://app.turnogestor.com');
    expect(resolveLandingApiUrl({
      location: { protocol: 'https:', hostname: 'turnogestor.com' },
      configuredUrl: undefined,
      isDev: false,
    })).toBe('https://api.turnogestor.com/api');
    expect(productionUrl.origin).toBe('https://app.turnogestor.com');
    expect(productionUrl.pathname).toBe('/register');
    expect(productionUrl.searchParams.get('ref')).toBe('ACTIVO60');
    expect(resolveRegisterEntry(productionUrl.searchParams).plan).toBe('INITIAL');
    expect(productionHref.includes('/login')).toBe(false);
  });

  it('arma el CTA comercial con LANDING30 y conserva el referido cuando existe', () => {
    const href = buildCommercialRegisterHref({ referralCode: 'ACTIVO60', baseUrl: 'https://app.turnogestor.com/register' });
    const url = new URL(href);

    expect(url.origin).toBe('https://app.turnogestor.com');
    expect(url.pathname).toBe('/register/specialty');
    expect(url.searchParams.get('plan')).toBe('pro');
    expect(url.searchParams.get('code')).toBe('LANDING30');
    expect(resolveRegisterEntry(url.searchParams).plan).toBe('PROFESSIONAL');
    expect(resolveRegisterEntry(url.searchParams).referralCode).toBe('ACTIVO60');
    expect(resolveRegisterEntry(url.searchParams).benefitCode).toBe('LANDING30');
  });

  it('preserva un benefit code entrante desde la landing pública hacia registro', async () => {
    window.history.replaceState({}, '', '/?code=SIMON2026');

    render(<App />);

    const registerCtas = await waitFor(() => screen.getAllByRole('link', { name: /Probar gratis/i }));
    const href = registerCtas[0]?.getAttribute('href');

    expect(href).not.toBeNull();
    expect(href?.startsWith('http://localhost:5174/register')).toBe(true);
    expect(href?.includes('code=SIMON2026')).toBe(true);

    const url = new URL(href!);
    expect(resolveRegisterEntry(url.searchParams).benefitCode).toBe('SIMON2026');
  });

  it('preserva utm_content, utm_term y fbclid hacia registro', async () => {
    window.history.replaceState({}, '', '/?utm_source=meta&utm_medium=paid_social&utm_campaign=winter&utm_content=hero-video&utm_term=barber-software&fbclid=fbclid-123&code=LANDING30');

    render(<App />);

    const registerCtas = await waitFor(() => screen.getAllByRole('link', { name: /Probar gratis/i }));
    const href = registerCtas[0]?.getAttribute('href');

    expect(href).not.toBeNull();

    const url = new URL(href!);
    expect(url.searchParams.get('utm_content')).toBe('hero-video');
    expect(url.searchParams.get('utm_term')).toBe('barber-software');
    expect(url.searchParams.get('fbclid')).toBe('fbclid-123');
  });

  it('preserva specialty hacia registro desde la landing comercial', async () => {
    window.history.replaceState({}, '', '/especialidades/depilacion-con-cera?specialty=depilacion-con-cera&campaign=SEO_DEPILACION_CERA&code=LANDING30');

    render(<App />);

    const registerCtas = await waitFor(() => screen.getAllByRole('link', { name: /Probar gratis/i }));
    const href = registerCtas[0]?.getAttribute('href');

    expect(href).not.toBeNull();

    const url = new URL(href!);
    expect(url.searchParams.get('specialty')).toBe('depilacion-con-cera');
    expect(url.searchParams.get('campaign')).toBe('SEO_DEPILACION_CERA');
    expect(url.searchParams.get('code')).toBe('LANDING30');
  });

  it('infiera specialty desde el pathname cuando la landing de especialidad no trae query specialty', async () => {
    window.history.replaceState({}, '', '/especialidades/depilacion-con-cera?campaign=SEO_DEPILACION_CERA&code=LANDING30');

    render(<App />);

    const registerCtas = await waitFor(() => screen.getAllByRole('link', { name: /Probar gratis/i }));
    const href = registerCtas[0]?.getAttribute('href');

    expect(href).not.toBeNull();

    const url = new URL(href!);
    expect(url.searchParams.get('specialty')).toBe('depilacion-con-cera');
    expect(url.searchParams.get('campaign')).toBe('SEO_DEPILACION_CERA');
    expect(url.searchParams.get('code')).toBe('LANDING30');
  });

  it('inicializa Meta Pixel, envía PageView y trackea el CTA principal', async () => {
    const fbq = vi.fn();
    vi.stubEnv('VITE_META_PIXEL_ID', '1410850501093945');
    window.history.replaceState({}, '', '/');
    Object.assign(window, { fbq });

    render(<App />);

    await waitFor(() => {
      expect(fbq).toHaveBeenCalledWith('init', '1410850501093945');
    });
    expect(fbq).toHaveBeenCalledWith('track', 'PageView', expect.objectContaining({ path: '/' }), expect.objectContaining({ eventID: expect.any(String) }));
    expect(fbq).toHaveBeenCalledWith('trackCustom', 'landing_viewed', expect.objectContaining({ landing_variant: 'commercial' }), expect.objectContaining({ eventID: expect.any(String) }));

    fireEvent.click((await waitFor(() => screen.getAllByRole('link', { name: /Probar gratis/i })))[0]!);

    expect(fbq.mock.calls.some((call) => (
      call[0] === 'trackCustom'
      && call[1] === 'cta_clicked'
      && typeof call[2] === 'object'
      && call[2] !== null
      && 'register_plan' in (call[2] as Record<string, unknown>)
      && (call[2] as Record<string, unknown>).register_plan === 'PROFESSIONAL'
    ))).toBe(true);
  });
});

describe('Landing Mercado Pago return', () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('muestra loading mientras verifica el pago', async () => {
    let resolveFetch!: (value: { ok: boolean; json: () => Promise<Record<string, unknown>> }) => void;
    window.history.replaceState({}, '', '/payment/mercadopago/return?preapproval_id=pre_123');
    vi.stubGlobal('fetch', vi.fn().mockImplementation(() => new Promise((resolve) => {
      resolveFetch = resolve;
    })));

    render(<App />);

    expect(screen.getByRole('heading', { name: 'Estamos verificando tu pago...' })).toBeTruthy();

    resolveFetch({
      ok: true,
      json: async () => ({
        status: 'pending',
        subscriptionStatus: 'PENDING_PAYMENT',
        accountStatus: 'ACTIVE',
        message: 'Estamos verificando tu pago. Puede demorar unos instantes.',
        loginUrl: 'https://app.barberos.fashion/login',
        appUrl: 'https://app.barberos.fashion/app',
      }),
    });

    await waitFor(() => {
      expect(screen.getByText('Estamos verificando tu pago. Puede demorar unos instantes.')).toBeTruthy();
    });
  });

  it('muestra approved con boton de login y canoniza la ruta si vuelve por la raiz', async () => {
    window.history.replaceState({}, '', '/?preapproval_id=pre_ok&status=approved');
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        status: 'approved',
        subscriptionStatus: 'ACTIVE',
        accountStatus: 'ACTIVE',
        message: 'Pago aprobado. Ya podés ingresar a tu panel.',
        loginUrl: 'https://app.barberos.fashion/login',
        appUrl: 'https://app.barberos.fashion/app',
      }),
    }));

    render(<App />);

    await waitFor(() => {
      expect(screen.getByText('Pago aprobado. Ya podés ingresar a tu panel.')).toBeTruthy();
    });

    expect(window.location.pathname).toBe('/payment/mercadopago/return');
    const loginLink = screen.getByRole('link', { name: 'Ingresar a la plataforma' });
    expect(loginLink.getAttribute('href')).toBe('https://app.barberos.fashion/login');
  });

  it('muestra pending', async () => {
    window.history.replaceState({}, '', '/payment/mercadopago/return?preapproval_id=pre_pending');
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        status: 'pending',
        subscriptionStatus: 'PENDING_PAYMENT',
        accountStatus: 'ACTIVE',
        message: 'Estamos verificando tu pago. Puede demorar unos instantes.',
        loginUrl: 'https://app.barberos.fashion/login',
        appUrl: 'https://app.barberos.fashion/app',
      }),
    }));

    render(<App />);

    await waitFor(() => {
      expect(screen.getByText('Estamos verificando tu pago. Puede demorar unos instantes.')).toBeTruthy();
    });
  });

  it('muestra rejected', async () => {
    window.history.replaceState({}, '', '/payment/mercadopago/return?preapproval_id=pre_rejected');
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        status: 'rejected',
        subscriptionStatus: 'PAYMENT_FAILED',
        accountStatus: 'ACTIVE',
        message: 'No pudimos aprobar el pago.',
        loginUrl: 'https://app.barberos.fashion/login',
        appUrl: 'https://app.barberos.fashion/app',
      }),
    }));

    render(<App />);

    await waitFor(() => {
      expect(screen.getByText('No pudimos aprobar el pago.')).toBeTruthy();
    });
  });

  it('muestra unknown si el backend no responde', async () => {
    window.history.replaceState({}, '', '/payment/mercadopago/return?preapproval_id=pre_unknown');
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('network')));

    render(<App />);

    await waitFor(() => {
      expect(screen.getByText('No pudimos confirmar el estado todavía.')).toBeTruthy();
    });
  });
});

describe('Landing legal pages', () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('renderiza /privacidad sin depender de login ni fetch de referidos', () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal('fetch', fetchSpy);
    window.history.replaceState({}, '', '/privacidad');

    render(<App />);

    expect(screen.getByRole('heading', { name: 'Como tratamos la informacion en BarberOS / Barberos.Fashion' })).toBeTruthy();
    expect(screen.getByText('Para consultas vinculadas a privacidad o proteccion de datos, podes escribir a aleuns@gmail.com.')).toBeTruthy();
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('renderiza /terminos y mantiene acceso al home y login', () => {
    window.history.replaceState({}, '', '/terminos');

    render(<App />);

    expect(screen.getByRole('heading', { name: 'Condiciones generales de uso de BarberOS / Barberos.Fashion' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Ingresar' }).getAttribute('href')).toContain('/login');
    expect(screen.getByRole('link', { name: 'TurnoGestorBarberos.Fashion' }).getAttribute('href')).toBe('/');
  });

  it('muestra los links legales en el footer comercial', () => {
    window.history.replaceState({}, '', '/');
    vi.stubGlobal('fetch', vi.fn());

    render(<App />);

    expect(screen.getByRole('link', { name: 'Política de privacidad' }).getAttribute('href')).toBe('/privacidad');
    expect(screen.getByRole('link', { name: 'Términos y condiciones' }).getAttribute('href')).toBe('/terminos');
  });
});
