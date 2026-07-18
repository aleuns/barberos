// @vitest-environment jsdom

import React from 'react';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SystemMarketingPage } from './SystemMarketingPage';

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

vi.mock('../lib/marketingSite', () => ({
  buildMarketingSiteUrl: (path: string) => `https://turnogestor.com${path.startsWith('/') ? path : `/${path}`}`,
}));

const campaignsResponse = {
  items: [{
    id: 'campaign-1',
    code: 'BAHIA2026',
    name: 'Bahía Lanzamiento 2026',
    description: 'Campaña de DM',
    status: 'ACTIVE',
    channel: 'instagram',
    utmSource: 'instagram',
    utmMedium: 'DM',
    landingPath: null,
    sharePath: '/?code=LANDING30&campaign=BAHIA2026&utm_source=instagram&utm_medium=dm&utm_campaign=BAHIA2026',
    startsAt: null,
    endsAt: null,
    notes: null,
    createdAt: '2026-06-11T12:00:00.000Z',
    updatedAt: '2026-06-11T12:00:00.000Z',
    defaultBenefitCode: {
      id: 'benefit-1',
      code: 'LANDING30',
      template: {
        id: 'template-1',
        name: 'Landing 30',
        effectivePlan: 'PROFESSIONAL',
      },
    },
    counts: {
      prospects: 1,
      attributions: 1,
    },
  }],
};

const prospectsResponse = {
  items: [{
    id: 'prospect-1',
    fullName: 'Sofía Dueña',
    businessName: 'Barbería Sofía',
    businessType: 'Barbería',
    instagram: '@barberiasofia',
    city: 'Bahía Blanca',
    province: 'Buenos Aires',
    country: 'Argentina',
    whatsapp: '+5492910000000',
    email: 'sofia@example.com',
    notes: null,
    source: 'MANUAL',
    status: 'NEW',
    campaignId: 'campaign-1',
    campaign: {
      id: 'campaign-1',
      code: 'BAHIA2026',
      name: 'Bahía Lanzamiento 2026',
      status: 'ACTIVE',
    },
    convertedAccount: null,
    contactedAt: null,
    qualifiedAt: null,
    convertedAt: null,
    discardedAt: null,
    createdAt: '2026-06-11T12:00:00.000Z',
    updatedAt: '2026-06-11T12:00:00.000Z',
  }],
};

const attributionsResponse = {
  items: [{
    id: 'attr-1',
    rawCampaignCode: 'BAHIA2026',
    rawReferralCode: null,
    rawBenefitCode: 'LANDING30',
    utmSource: 'instagram',
    utmMedium: 'dm',
    utmCampaign: 'BAHIA2026',
    createdAt: '2026-06-11T12:30:00.000Z',
    campaign: {
      id: 'campaign-1',
      code: 'BAHIA2026',
      name: 'Bahía Lanzamiento 2026',
      status: 'ACTIVE',
    },
    referralCode: null,
    benefitCode: {
      id: 'benefit-1',
      code: 'LANDING30',
      template: {
        id: 'template-1',
        name: 'Landing 30',
        effectivePlan: 'PROFESSIONAL',
      },
    },
    prospect: {
      id: 'prospect-1',
      fullName: 'Sofía Dueña',
      status: 'NEW',
    },
    account: {
      id: 'account-1',
      businessName: 'Barbería Sofía',
      owner: {
        email: 'owner@example.com',
      },
    },
  }],
};

const benefitCodesResponse = {
  items: [{
    id: 'benefit-1',
    code: 'LANDING30',
    template: {
      id: 'template-1',
      name: 'Landing 30',
      effectivePlan: 'PROFESSIONAL',
    },
  }],
};

function setupDefaultGet() {
  getMock.mockImplementation(async (url: string) => {
    if (url === '/system/marketing/campaigns') {
      return { data: campaignsResponse };
    }

    if (url === '/system/marketing/prospects') {
      return { data: prospectsResponse };
    }

    if (url === '/system/marketing/attributions') {
      return { data: attributionsResponse };
    }

    if (url === '/system/benefits/codes') {
      return { data: benefitCodesResponse };
    }

    if (url === '/system/marketing/geo/provinces') {
      return { data: { items: [] } };
    }

    if (url === '/system/marketing/geo/cities') {
      return { data: { items: [] } };
    }

    if (url === '/system/marketing/discovery-runs') {
      return { data: { items: [] } };
    }

    if (url === '/system/marketing/outreach-queue/rendered') {
      return { data: { items: [] } };
    }

    if (url === '/system/marketing/message-templates') {
      return { data: { items: [] } };
    }

    throw new Error(`Unexpected GET ${url}`);
  });
}

function renderPage() {
  return render(
    <MemoryRouter initialEntries={['/app/sistema/marketing']}>
      <SystemMarketingPage />
    </MemoryRouter>,
  );
}

describe('SystemMarketingPage', () => {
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

  it('envía fullName y businessName desde campos distintos al crear prospecto', async () => {
    setupDefaultGet();
    postMock.mockResolvedValue({
      data: {
        ...prospectsResponse.items[0],
        id: 'prospect-2',
        fullName: 'Carla Dueña',
        businessName: 'Barbería Carla',
      },
    });

    renderPage();

    await waitFor(() => expect(screen.getByRole('heading', { name: 'Marketing' })).not.toBeNull());
    fireEvent.click(screen.getByRole('button', { name: 'Nuevo prospecto' }));

    fireEvent.change(screen.getByLabelText('Contacto / responsable'), { target: { value: 'Carla Dueña' } });
    fireEvent.change(screen.getByLabelText('Nombre comercial'), { target: { value: 'Barbería Carla' } });
    fireEvent.click(screen.getByRole('button', { name: 'Crear prospecto' }));

    await waitFor(() => expect(postMock).toHaveBeenCalledWith('/system/marketing/prospects', expect.objectContaining({
      fullName: 'Carla Dueña',
      businessName: 'Barbería Carla',
    })));
  });

  it('copia link de prospecto con campaign, code, prospect y utms sobre turnogestor.com', async () => {
    setupDefaultGet();
    writeTextMock.mockResolvedValue(undefined);

    renderPage();

    await waitFor(() => expect(screen.getByText('Barbería Sofía')).not.toBeNull());
    const prospectCard = screen.getByText('Barbería Sofía').closest('article');
    expect(prospectCard).not.toBeNull();

    fireEvent.click(within(prospectCard!).getByRole('button', { name: 'Copiar link' }));

    await waitFor(() => expect(writeTextMock).toHaveBeenCalled());
    const copiedUrl = String(writeTextMock.mock.calls[0][0]);
    const parsed = new URL(copiedUrl);

    expect(`${parsed.origin}${parsed.pathname}`).toBe('https://turnogestor.com/');
    expect(parsed.searchParams.get('campaign')).toBe('BAHIA2026');
    expect(parsed.searchParams.get('code')).toBe('LANDING30');
    expect(parsed.searchParams.get('prospect')).toBe('prospect-1');
    expect(parsed.searchParams.get('utm_source')).toBe('instagram');
    expect(parsed.searchParams.get('utm_medium')).toBe('dm');
    expect(parsed.searchParams.get('utm_campaign')).toBe('BAHIA2026');
    expect(parsed.searchParams.get('utm_content')).toBeNull();
    expect(parsed.searchParams.get('utm_term')).toBeNull();
  });

  it('copia link de campaña al home publico y no directo a register', async () => {
    setupDefaultGet();
    writeTextMock.mockResolvedValue(undefined);

    renderPage();

    await waitFor(() => expect(screen.getByRole('heading', { name: 'Marketing' })).not.toBeNull());
    fireEvent.click(screen.getByRole('button', { name: 'Campañas' }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Nueva campaña' })).not.toBeNull());

    const campaignCard = await waitFor(() => screen.getByText('Código: BAHIA2026').closest('article'));
    expect(campaignCard).not.toBeNull();

    fireEvent.click(within(campaignCard!).getByRole('button', { name: 'Copiar link' }));

    await waitFor(() => expect(writeTextMock).toHaveBeenCalled());
    const copiedUrl = String(writeTextMock.mock.calls[0][0]);
    const parsed = new URL(copiedUrl);

    expect(`${parsed.origin}${parsed.pathname}`).toBe('https://turnogestor.com/');
    expect(parsed.searchParams.get('plan')).toBeNull();
    expect(parsed.searchParams.get('code')).toBe('LANDING30');
    expect(parsed.searchParams.get('campaign')).toBe('BAHIA2026');
    expect(parsed.searchParams.get('utm_source')).toBe('instagram');
    expect(parsed.searchParams.get('utm_medium')).toBe('dm');
    expect(parsed.searchParams.get('utm_campaign')).toBe('BAHIA2026');
  });
});