// @vitest-environment jsdom

import React from 'react';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SystemReferralsDashboardPage } from './SystemReferralsDashboardPage';

const { getMock } = vi.hoisted(() => ({
  getMock: vi.fn(),
}));

vi.mock('../lib/api', () => ({
  api: {
    get: (...args: unknown[]) => getMock(...args),
  },
}));

describe('SystemReferralsDashboardPage', () => {
  beforeEach(() => {
    getMock.mockReset();
  });

  afterEach(() => {
    cleanup();
  });

  it('renderiza métricas globales de referidos para Superadmin', async () => {
    getMock.mockResolvedValue({
      data: {
        generatedAt: '2026-05-29T12:00:00.000Z',
        period: {
          from: '2026-05-01T00:00:00.000Z',
          to: '2026-05-29T00:00:00.000Z',
        },
        summary: {
          totalReferrers: 5,
          activeReferrers: 3,
          invitedRegistered: 8,
          invitedConverted: 3,
          conversionRate: 37.5,
          pointsAccumulated: 420,
          rewardsGranted: 3,
          saasGeneratedAmount: 54000,
        },
        referralsByPlan: [
          { plan: 'INITIAL', count: 0 },
          { plan: 'PROFESSIONAL', count: 2 },
          { plan: 'MULTI_BRANCH', count: 1 },
        ],
        conversionsByMonth: [
          { month: '2026-04', label: 'abr 2026', count: 1 },
          { month: '2026-05', label: 'may 2026', count: 2 },
        ],
        ranking: [
          {
            referrerId: 'account-1',
            referrerName: 'Barberia Centro',
            referrerType: 'Cuenta',
            invitedCount: 4,
            convertedCount: 2,
            conversionRate: 50,
            points: 240,
            rewards: 2,
            generatedAmount: 36000,
            lastReferredAt: '2026-05-27T15:00:00.000Z',
          },
        ],
      },
    });

    render(
      <MemoryRouter initialEntries={['/app/sistema/dashboard/referidos']}>
        <SystemReferralsDashboardPage />
      </MemoryRouter>,
    );

    await waitFor(() => expect(getMock).toHaveBeenCalledWith('/platform/referrals/summary', {
      params: expect.objectContaining({
        from: expect.any(String),
        to: expect.any(String),
      }),
    }));

    expect(screen.queryByRole('heading', { name: 'Referidos globales' })).not.toBeNull();
    expect(screen.queryByText('Referentes activos')).not.toBeNull();
    expect(screen.queryByText('Conversiones por mes')).not.toBeNull();
    expect(screen.queryByText('Referidos por plan')).not.toBeNull();
    expect(screen.queryAllByText('Barberia Centro').length >= 1).toBe(true);
    expect(screen.queryAllByText('Abrir operación global').length >= 1).toBe(true);
    expect(screen.getByRole('link', { name: 'Abrir operación global' }).getAttribute('href')?.includes('/app/sistema/referidos?')).toBe(true);
    expect(screen.getAllByRole('link', { name: 'Abrir operativo' }).some((link) => link.getAttribute('href')?.includes('referrerId=account-1'))).toBe(true);
    expect(screen.getByRole('link', { name: 'Invitados convertidos 3' }).getAttribute('href')?.includes('status=CONVERTED')).toBe(true);
    expect(screen.getByRole('link', { name: 'Referentes' }).className.includes('bg-stone-950')).toBe(true);
    expect(screen.getByRole('link', { name: 'Resumen ejecutivo' }).className.includes('bg-stone-950')).toBe(false);
  });
});