// @vitest-environment jsdom

import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from './App';

const specialtyAreasPayload = {
  items: [
    {
      id: 'area-1',
      slug: 'estetica-y-bienestar',
      name: 'Estética y bienestar',
      description: 'Área principal para estética.',
      displayOrder: 10,
      specialties: [
        {
          id: 'specialty-1',
          areaId: 'area-1',
          slug: 'depilacion-cera',
          name: 'Depilación con cera',
          pluralName: 'centros de depilación con cera',
          status: 'ACTIVE',
          summary: 'Agenda y operación para depilación con cera.',
          heroTitle: 'La agenda para depilación con cera',
          canonicalPath: '/especialidades/depilacion-cera',
          displayOrder: 1,
        },
      ],
    },
  ],
};

const specialtyDetailPayload = {
  specialty: {
    id: 'specialty-1',
    slug: 'depilacion-cera',
    name: 'Depilación con cera',
    pluralName: 'centros de depilación con cera',
    aliases: [],
    seoTitle: 'Depilación con cera | Barberos.Fashion',
    seoDescription: 'Agenda y operación para centros de depilación con cera.',
    heroTitle: 'La agenda para depilación con cera',
    heroSubtitle: 'Turnos, profesionales y clientes sin doble carga.',
    positioning: 'Operación simple para cabinas, tiempos y seguimiento.',
    painPoints: ['Huecos en agenda'],
    adaptedFeatures: ['Agenda por profesional'],
    exampleServices: ['Piernas completas'],
    serviceCategories: ['Depilación corporal'],
    recommendedPlan: 'PROFESSIONAL',
    benefitCode: 'LANDING30',
    campaignCode: 'SEO_DEPILACION_CERA',
    primaryCtaLabel: 'Empezar gratis',
    secondaryCtaLabel: 'Ver planes',
    canonicalPath: '/especialidades/depilacion-cera',
    sitemapPriority: 0.8,
    sitemapChangefreq: 'weekly',
    faq: [{ question: '¿Sirve para varias cabinas?', answer: 'Sí.' }],
    area: {
      id: 'area-1',
      slug: 'estetica-y-bienestar',
      name: 'Estética y bienestar',
      description: 'Área principal para estética.',
      displayOrder: 10,
    },
  },
};

function mockLandingFetch(options?: { specialtyAreasOk?: boolean; specialtyDetail?: 'ok' | '404'; homeAreasOk?: boolean }) {
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input);

    if (url.includes('/public/specialty-areas')) {
      const shouldSucceed = options?.specialtyAreasOk ?? options?.homeAreasOk ?? true;
      if (!shouldSucceed) {
        return { ok: false, status: 500, json: async () => ({}) } as Response;
      }

      return { ok: true, status: 200, json: async () => specialtyAreasPayload } as Response;
    }

    if (url.includes('/public/specialties/depilacion-cera')) {
      return { ok: true, status: 200, json: async () => specialtyDetailPayload } as Response;
    }

    if (url.includes('/public/specialties/estetica-y-bienestar')) {
      return { ok: false, status: 404, json: async () => ({}) } as Response;
    }

    if (url.includes('/payments/plans')) {
      return { ok: false, status: 500, json: async () => ({}) } as Response;
    }

    return { ok: false, status: 404, json: async () => ({}) } as Response;
  }));
}

describe('Landing specialties routes', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    window.history.replaceState({}, '', '/');
  });

  afterEach(() => {
    cleanup();
  });

  it('renderiza /especialidades con el heading principal', async () => {
    window.history.replaceState({}, '', '/especialidades');
    mockLandingFetch();

    render(<App />);

    expect(await screen.findByRole('heading', { name: 'Encontrá tu especialidad' })).toBeTruthy();
  });

  it('muestra cards de especialidades devueltas por el API en /especialidades', async () => {
    window.history.replaceState({}, '', '/especialidades');
    mockLandingFetch();

    render(<App />);

    expect(await screen.findByText('Depilación con cera')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Ver solución' }).getAttribute('href')).toBe('/especialidades/depilacion-cera');
  });

  it('renderiza el hero personalizado en /especialidades/depilacion-cera', async () => {
    window.history.replaceState({}, '', '/especialidades/depilacion-cera');
    mockLandingFetch();

    render(<App />);

    expect(await screen.findByRole('heading', { name: 'La agenda para depilación con cera' })).toBeTruthy();
  });

  it('incluye plan, code, specialty y campaign en el CTA principal de la landing de especialidad', async () => {
    window.history.replaceState({}, '', '/especialidades/depilacion-cera');
    mockLandingFetch();

    render(<App />);

    const ctas = await screen.findAllByRole('link', { name: 'Empezar gratis' });
    const href = ctas[0]?.getAttribute('href');
    expect(href).not.toBeNull();
    const url = new URL(href!);
    expect(url.searchParams.get('plan')).toBe('pro');
    expect(url.searchParams.get('code')).toBe('LANDING30');
    expect(url.searchParams.get('specialty')).toBe('depilacion-cera');
    expect(url.searchParams.get('campaign')).toBe('SEO_DEPILACION_CERA');
  });

  it('no renderiza landing personalizada para un slug de área', async () => {
    window.history.replaceState({}, '', '/especialidades/estetica-y-bienestar');
    mockLandingFetch();

    render(<App />);

    expect(await screen.findByText('Esta especialidad no está disponible.')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Volver a especialidades' }).getAttribute('href')).toBe('/especialidades');
  });

  it('la home sigue renderizando aunque falle el endpoint de especialidades', async () => {
    window.history.replaceState({}, '', '/');
    mockLandingFetch({ homeAreasOk: false });

    render(<App />);

    expect(await screen.findByRole('heading', { name: /Tu salón siempre ordenado, siempre bajo control\./i })).toBeTruthy();
  });

  it('el navbar muestra el link Especialidades', async () => {
    window.history.replaceState({}, '', '/');
    mockLandingFetch();

    render(<App />);

    const links = await screen.findAllByRole('link', { name: 'Especialidades' });
    expect(links[0]?.getAttribute('href')).toBe('/especialidades');
  });
});