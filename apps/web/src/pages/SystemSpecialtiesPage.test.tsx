// @vitest-environment jsdom

import React from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SystemSpecialtiesPage } from './SystemSpecialtiesPage';

const { getMock, postMock, patchMock, writeTextMock } = vi.hoisted(() => ({
  getMock: vi.fn(),
  postMock: vi.fn(),
  patchMock: vi.fn(),
  writeTextMock: vi.fn(),
}));

vi.mock('../lib/api', () => ({
  api: {
    get: (...args: unknown[]) => getMock(...args),
    post: (...args: unknown[]) => postMock(...args),
    patch: (...args: unknown[]) => patchMock(...args),
  },
}));

const areasResponse = {
  items: [
    {
      id: 'area-1',
      slug: 'estetica-y-bienestar',
      name: 'Estética y bienestar',
      description: null,
      status: 'ACTIVE',
      displayOrder: 10,
      createdAt: '2026-07-14T12:00:00.000Z',
      updatedAt: '2026-07-14T12:00:00.000Z',
      specialtiesCount: 2,
    },
    {
      id: 'area-2',
      slug: 'salud',
      name: 'Salud',
      description: null,
      status: 'INACTIVE',
      displayOrder: 20,
      createdAt: '2026-07-14T12:00:00.000Z',
      updatedAt: '2026-07-14T12:00:00.000Z',
      specialtiesCount: 1,
    },
  ],
};

const allSpecialties = [
  {
    id: 'spec-1',
    slug: 'barberia',
    name: 'Barbería',
    pluralName: 'Barberías',
    aliasesJson: ['barber shop'],
    status: 'ACTIVE',
    displayOrder: 10,
    recommendedPlan: 'PROFESSIONAL',
    benefitCode: 'LANDING30',
    campaignCode: 'SEO_BARBERIA',
    seoTitle: 'Barbería profesional',
    seoDescription: 'Descripción SEO',
    heroTitle: 'Hero barbería',
    heroSubtitle: 'Sub barbería',
    positioning: 'Posicionamiento barbería',
    painPointsJson: ['agenda'],
    adaptedFeaturesJson: ['landing'],
    exampleServicesJson: ['corte'],
    serviceCategoriesJson: ['cabello'],
    faqJson: [{ question: '¿Cómo funciona?', answer: 'Muy simple', order: 1 }],
    canonicalPath: '/especialidades/barberia',
    sitemapPriority: 0.8,
    sitemapChangefreq: 'weekly',
    primaryCtaLabel: 'Probar demo',
    secondaryCtaLabel: 'Hablar por WhatsApp',
    createdAt: '2026-07-14T12:00:00.000Z',
    updatedAt: '2026-07-14T12:00:00.000Z',
    contentComplete: true,
    incompleteFields: [],
    area: {
      id: 'area-1',
      slug: 'estetica-y-bienestar',
      name: 'Estética y bienestar',
      status: 'ACTIVE',
      displayOrder: 10,
    },
  },
  {
    id: 'spec-2',
    slug: 'dermatologia',
    name: 'Dermatología',
    pluralName: null,
    aliasesJson: [],
    status: 'INACTIVE',
    displayOrder: 20,
    recommendedPlan: 'PROFESSIONAL',
    benefitCode: 'LANDING30',
    campaignCode: 'SEO_DERMATOLOGIA',
    seoTitle: null,
    seoDescription: null,
    heroTitle: null,
    heroSubtitle: null,
    positioning: null,
    painPointsJson: [],
    adaptedFeaturesJson: [],
    exampleServicesJson: [],
    serviceCategoriesJson: [],
    faqJson: [],
    canonicalPath: '/especialidades/dermatologia',
    sitemapPriority: null,
    sitemapChangefreq: null,
    primaryCtaLabel: null,
    secondaryCtaLabel: null,
    createdAt: '2026-07-14T12:00:00.000Z',
    updatedAt: '2026-07-14T12:00:00.000Z',
    contentComplete: false,
    incompleteFields: ['seoTitle', 'faq'],
    area: {
      id: 'area-2',
      slug: 'salud',
      name: 'Salud',
      status: 'INACTIVE',
      displayOrder: 20,
    },
  },
];

function setupGetMocks() {
  getMock.mockImplementation(async (url: string, config?: { params?: Record<string, unknown> }) => {
    if (url === '/system/specialty-areas') {
      return { data: areasResponse };
    }

    if (url === '/system/specialties') {
      const params = config?.params ?? {};
      let items = [...allSpecialties];

      if (typeof params.areaId === 'string' && params.areaId) {
        items = items.filter((item) => item.area.id === params.areaId);
      }

      if (typeof params.status === 'string' && params.status) {
        items = items.filter((item) => item.status === params.status);
      }

      if (typeof params.search === 'string' && params.search) {
        const search = params.search.toLowerCase();
        items = items.filter((item) => item.name.toLowerCase().includes(search) || item.slug.toLowerCase().includes(search));
      }

      if (params.incomplete) {
        items = items.filter((item) => !item.contentComplete);
      }

      return { data: { items } };
    }

    throw new Error(`Unexpected GET ${url}`);
  });
}

function renderPage() {
  return render(
    <MemoryRouter initialEntries={['/app/sistema/configuraciones/especialidades']}>
      <SystemSpecialtiesPage />
    </MemoryRouter>,
  );
}

describe('SystemSpecialtiesPage', () => {
  beforeEach(() => {
    getMock.mockReset();
    postMock.mockReset();
    patchMock.mockReset();
    writeTextMock.mockReset();
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: writeTextMock },
    });
  });

  afterEach(() => {
    cleanup();
  });

  it('renderiza áreas en master-detail sin mostrar especialidades ni SEO por defecto', async () => {
    setupGetMocks();

    renderPage();

    await waitFor(() => expect(screen.getByRole('heading', { name: 'Especialidades' })).not.toBeNull());
    expect(screen.getAllByText('Estética y bienestar').length).toBeGreaterThan(0);
    expect(screen.queryByText('Barbería')).toBeNull();
    expect(screen.queryByText('Barbería profesional')).toBeNull();
    await waitFor(() => expect(screen.getByRole('tab', { name: 'General' }).getAttribute('aria-selected')).toBe('true'));
    expect(screen.getAllByText('ACTIVE').length).toBeGreaterThan(0);
    expect(screen.getAllByText('INACTIVE').length).toBeGreaterThan(0);
  });

  it('filtra especialidades por área y estado', async () => {
    setupGetMocks();

    renderPage();

    await waitFor(() => expect(screen.getAllByRole('button', { name: 'Ver especialidades' }).length).toBeGreaterThan(0));
    fireEvent.click(screen.getAllByRole('button', { name: 'Ver especialidades' })[0]);
    await waitFor(() => expect(screen.getByText('Barbería')).not.toBeNull());

    fireEvent.change(screen.getByLabelText('Área'), { target: { value: 'area-2' } });
    await waitFor(() => expect(screen.queryByText('Barbería')).toBeNull());
    expect(screen.getByText('Dermatología')).not.toBeNull();

    fireEvent.change(screen.getByLabelText('Estado'), { target: { value: 'INACTIVE' } });
    await waitFor(() => expect(getMock).toHaveBeenCalled());
    expect(screen.getByText('Dermatología')).not.toBeNull();
  });

  it('abre el editor y valida campos requeridos', async () => {
    setupGetMocks();

    renderPage();

    await waitFor(() => expect(screen.getAllByRole('button', { name: 'Ver especialidades' }).length).toBeGreaterThan(0));
    fireEvent.click(screen.getAllByRole('button', { name: 'Ver especialidades' })[0]);
    fireEvent.click(screen.getByRole('button', { name: 'Nueva especialidad' }));

    expect(screen.getByRole('dialog', { name: 'Nueva especialidad' })).not.toBeNull();
    expect(screen.getByRole('heading', { name: 'Nueva especialidad' })).not.toBeNull();
    const editorSeoDisclosure = screen.getAllByText('SEO avanzado').find((element) => element.closest('[role="dialog"]'));
    expect(editorSeoDisclosure?.closest('details')?.open).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: 'Crear especialidad' }));

    expect(screen.getByText('El área es obligatoria.')).not.toBeNull();
    expect(screen.getByText('El nombre es obligatorio.')).not.toBeNull();
    expect(screen.getByText('El slug es obligatorio.')).not.toBeNull();
  });

  it('guarda cambios al editar una especialidad', async () => {
    setupGetMocks();
    patchMock.mockResolvedValue({ data: { item: allSpecialties[0] } });

    renderPage();

    await waitFor(() => expect(screen.getAllByRole('button', { name: 'Ver especialidades' }).length).toBeGreaterThan(0));
    fireEvent.click(screen.getAllByRole('button', { name: 'Ver especialidades' })[0]);
    await waitFor(() => expect(screen.getByText('Barbería')).not.toBeNull());
    const specialtyCard = screen.getByText('Barbería').closest('article');
    const editButton = specialtyCard?.querySelector<HTMLButtonElement>('button:nth-of-type(2)');
    expect(editButton).not.toBeNull();
    fireEvent.click(editButton!);

    const editorSeoDisclosure = screen.getAllByText('SEO avanzado').find((element) => element.closest('[role="dialog"]'));
    expect(editorSeoDisclosure).not.toBeUndefined();
    fireEvent.click(editorSeoDisclosure!);
    fireEvent.change(screen.getByLabelText('SEO title'), { target: { value: 'Barbería SEO editada' } });
    fireEvent.click(screen.getByRole('button', { name: 'Guardar cambios' }));

    await waitFor(() => expect(patchMock).toHaveBeenCalledWith('/system/specialties/spec-1', expect.objectContaining({ seoTitle: 'Barbería SEO editada' })));
  });
});