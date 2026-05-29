// @vitest-environment jsdom

import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SystemReferralsPage } from './SystemReferralsPage';

const { getMock, postMock } = vi.hoisted(() => ({
  getMock: vi.fn(),
  postMock: vi.fn(),
}));

vi.mock('../lib/api', () => ({
  api: {
    get: (...args: unknown[]) => getMock(...args),
    post: (...args: unknown[]) => postMock(...args),
  },
}));

describe('SystemReferralsPage', () => {
  beforeEach(() => {
    getMock.mockReset();
    postMock.mockReset();

    getMock.mockImplementation((url: string) => {
      if (url === '/admin/referrals/summary') {
        return Promise.resolve({
          data: {
            totalReferrers: 1,
            totalReferredAccounts: 0,
            pendingReferrals: 0,
            activeReferrals: 0,
            awardedReferrals: 0,
            activeCodes: 1,
            maxFreeDays: 60,
            paidConversions: 0,
            pendingRewardPoints: 0,
            settledRewardPoints: 0,
            totalPointsToReferrers: 0,
            totalPointsToReferred: 0,
            totalPoints: 0,
          },
        });
      }

      if (url.startsWith('/admin/referrals/accounts?')) {
        return Promise.resolve({
          data: {
            items: [
              {
                referrerId: 'ref-ext-1',
                referrerAccountId: 'ref-ext-1',
                referrerBusinessName: 'Referente Nuevo',
                referrerDisplayName: 'Referente Nuevo',
                referrerPublicName: 'Referente Nuevo',
                referrerPlan: 'INITIAL',
                referrerType: 'EXTERNAL',
                email: 'referente@example.com',
                phone: null,
                notes: null,
                code: 'NUEVO60',
                codeId: 'code-1',
                active: true,
                promotionType: 'FREE_DAYS',
                freeDays: 60,
                codeCreatedAt: '2026-05-29T12:00:00.000Z',
                totalReferrals: 0,
                activeReferrals: 0,
                totalPoints: 0,
                rewardPointsAccumulated: 0,
                rewardPointsPending: 0,
                rewardPointsSettled: 0,
                paidConversions: 0,
                estimatedRewardPoints: 0,
                lastReferralAt: null,
                status: 'ACTIVE',
                publicLink: 'https://barberos.fashion/r/NUEVO60',
                publicPath: '/r/NUEVO60',
                widgetLink: 'https://barberos.fashion/widgets/referral?code=NUEVO60',
                widgetSnippet: '<iframe></iframe>',
                qrSvgUrl: null,
                qrPngUrl: null,
                shareText: 'Probalo 60 dias',
                referrals: [],
              },
            ],
            pagination: {
              page: 1,
              pageSize: 10,
              total: 1,
              totalPages: 1,
            },
          },
        });
      }

      if (url.startsWith('/admin/referrals/audit?')) {
        return Promise.resolve({
          data: {
            items: [],
            pagination: {
              page: 1,
              pageSize: 20,
              total: 0,
              totalPages: 1,
            },
          },
        });
      }

      if (url.startsWith('/admin/referrals/ledger?')) {
        return Promise.resolve({
          data: {
            items: [],
            pagination: {
              page: 1,
              pageSize: 25,
              total: 0,
              totalPages: 1,
            },
          },
        });
      }

      return Promise.reject(new Error(`Unexpected GET ${url}`));
    });
  });

  afterEach(() => {
    cleanup();
  });

  it('mantiene visible al referente nuevo aunque haya filtros de auditoria activos', async () => {
    render(
      <MemoryRouter initialEntries={['/app/sistema/dashboard/referidos?from=2026-05-01&to=2026-05-29&status=PENDING']}>
        <SystemReferralsPage />
      </MemoryRouter>,
    );

    await waitFor(() => expect(getMock).toHaveBeenCalledTimes(4));

    expect(screen.getAllByText('Referente Nuevo').length).toBeGreaterThan(0);
    expect(document.body.textContent?.includes('1 referentes filtrados.')).toBe(true);
    expect(document.body.textContent?.includes('0 referidos filtrados.')).toBe(true);
    expect(screen.queryByText('Cuenta Invitada Demo')).toBeNull();
    expect(screen.getByRole('link', { name: 'Ver estadísticas' }).getAttribute('href')).toBe('/app/sistema/dashboard/referidos');
    expect(screen.queryByRole('link', { name: 'Resumen ejecutivo' })).toBeNull();
    expect(screen.queryByRole('link', { name: 'Ventas SaaS' })).toBeNull();
    expect(screen.queryByRole('link', { name: 'Suscripciones' })).toBeNull();

    const accountsRequest = getMock.mock.calls.find(([url]) => String(url).startsWith('/admin/referrals/accounts?'))?.[0] as string;
    const auditRequest = getMock.mock.calls.find(([url]) => String(url).startsWith('/admin/referrals/audit?'))?.[0] as string;

    expect(accountsRequest).toBe('/admin/referrals/accounts?page=1&pageSize=10');
    expect(accountsRequest.includes('fromDate=')).toBe(false);
    expect(accountsRequest.includes('toDate=')).toBe(false);
    expect(accountsRequest.includes('status=')).toBe(false);

    expect(auditRequest.includes('fromDate=2026-05-01')).toBe(true);
    expect(auditRequest.includes('toDate=2026-05-29')).toBe(true);
    expect(auditRequest.includes('status=PENDING')).toBe(true);
  });
});
