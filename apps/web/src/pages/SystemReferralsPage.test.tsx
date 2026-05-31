// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SystemReferralsPage } from './SystemReferralsPage';

const { getMock, postMock, patchMock, deleteMock, writeTextMock } = vi.hoisted(() => ({
  getMock: vi.fn(),
  postMock: vi.fn(),
  patchMock: vi.fn(),
  deleteMock: vi.fn(),
  writeTextMock: vi.fn(),
}));

vi.mock('../lib/api', () => ({
  api: {
    get: (...args: unknown[]) => getMock(...args),
    post: (...args: unknown[]) => postMock(...args),
    patch: (...args: unknown[]) => patchMock(...args),
    delete: (...args: unknown[]) => deleteMock(...args),
  },
}));

describe('SystemReferralsPage', () => {
  beforeEach(() => {
    getMock.mockReset();
    postMock.mockReset();
    patchMock.mockReset();
    deleteMock.mockReset();
    writeTextMock.mockReset();

    Object.defineProperty(window.navigator, 'clipboard', {
      configurable: true,
      value: {
        writeText: writeTextMock,
      },
    });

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
                referrerId: 'cmprg7kjb0004qI7wm2f8euxe',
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
                defaultBenefitCodeId: 'benefit-1',
                defaultBenefitCode: {
                  id: 'benefit-1',
                  code: 'PROMOREFERENTE',
                  status: 'ACTIVE',
                  storedStatus: 'ACTIVE',
                  maxUses: 25,
                  usedCount: 4,
                  remainingUses: 21,
                  startsAt: null,
                  expiresAt: null,
                  reason: 'Campaña de referente',
                  isApplicableNow: true,
                  template: {
                    id: 'template-1',
                    code: 'PROMO45',
                    name: 'Promo 45 días',
                    description: null,
                    active: true,
                    accessStatus: 'ACTIVE',
                    effectivePlan: 'PROFESSIONAL',
                    defaultDurationDays: 45,
                  },
                },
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
                assignedBenefitCodesCount: 1,
                assignedBenefitCodes: [
                  {
                    id: 'benefit-1',
                    code: 'PROMOREFERENTE',
                    status: 'ACTIVE',
                    storedStatus: 'ACTIVE',
                    maxUses: 25,
                    usedCount: 4,
                    remainingUses: 21,
                    startsAt: null,
                    expiresAt: null,
                    reason: 'Campaña de referente',
                    isApplicableNow: true,
                    isDefault: true,
                    template: {
                      id: 'template-1',
                      code: 'PROMO45',
                      name: 'Promo 45 días',
                      description: null,
                      accessStatus: 'ACTIVE',
                      effectivePlan: 'PROFESSIONAL',
                      defaultDurationDays: 45,
                    },
                  },
                  {
                    id: 'benefit-2',
                    code: 'PROMOSECUNDARIA',
                    status: 'ACTIVE',
                    storedStatus: 'ACTIVE',
                    maxUses: 10,
                    usedCount: 1,
                    remainingUses: 9,
                    startsAt: null,
                    expiresAt: null,
                    reason: 'Campaña secundaria',
                    isApplicableNow: true,
                    isDefault: false,
                    template: {
                      id: 'template-2',
                      code: 'PROMO30',
                      name: 'Promo 30 días',
                      description: null,
                      accessStatus: 'ACTIVE',
                      effectivePlan: 'PROFESSIONAL',
                      defaultDurationDays: 30,
                    },
                  },
                ],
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

      if (url === '/system/benefits/templates') {
        return Promise.resolve({
          data: {
            items: [
              {
                id: 'template-1',
                code: 'PROMO45',
                name: 'Promo 45 días',
                description: null,
                effectivePlan: 'PROFESSIONAL',
                defaultDurationDays: 45,
                active: true,
              },
            ],
          },
        });
      }

      if (url === '/system/benefits/codes') {
        return Promise.resolve({
          data: {
            items: [
              {
                id: 'benefit-1',
                code: 'PROMOREFERENTE',
                scope: 'PARTNER',
                status: 'ACTIVE',
                storedStatus: 'ACTIVE',
                maxUses: 25,
                usedCount: 4,
                remainingUses: 21,
                startsAt: null,
                expiresAt: null,
                reason: 'Campaña de referente',
                isApplicableNow: true,
                assignedReferrer: {
                  id: 'cmprg7kjb0004qI7wm2f8euxe',
                  displayName: 'Referente Nuevo',
                  publicName: 'Referente Nuevo',
                  accountId: 'ref-ext-1',
                  accountBusinessName: 'Referente Nuevo',
                },
                template: {
                  id: 'template-1',
                  code: 'PROMO45',
                  name: 'Promo 45 días',
                  description: null,
                  accessStatus: 'ACTIVE',
                  effectivePlan: 'PROFESSIONAL',
                  defaultDurationDays: 45,
                },
              },
              {
                id: 'benefit-2',
                code: 'PROMOSECUNDARIA',
                scope: 'PARTNER',
                status: 'ACTIVE',
                storedStatus: 'ACTIVE',
                maxUses: 10,
                usedCount: 1,
                remainingUses: 9,
                startsAt: null,
                expiresAt: null,
                reason: 'Campaña secundaria',
                isApplicableNow: true,
                assignedReferrer: {
                  id: 'cmprg7kjb0004qI7wm2f8euxe',
                  displayName: 'Referente Nuevo',
                  publicName: 'Referente Nuevo',
                  accountId: 'ref-ext-1',
                  accountBusinessName: 'Referente Nuevo',
                },
                template: {
                  id: 'template-2',
                  code: 'PROMO30',
                  name: 'Promo 30 días',
                  description: null,
                  accessStatus: 'ACTIVE',
                  effectivePlan: 'PROFESSIONAL',
                  defaultDurationDays: 30,
                },
              },
            ],
          },
        });
      }

      return Promise.reject(new Error(`Unexpected GET ${url}`));
    });

    patchMock.mockResolvedValue({ data: { success: true } });
    deleteMock.mockResolvedValue({ data: { success: true } });
  });

  afterEach(() => {
    cleanup();
  });

  it('separa la operación global en tabs de Referentes, Referidos y Recompensas', async () => {
    render(
      <MemoryRouter initialEntries={['/app/sistema/dashboard/referidos?from=2026-05-01&to=2026-05-29&status=PENDING']}>
        <SystemReferralsPage />
      </MemoryRouter>,
    );

    await waitFor(() => expect(getMock).toHaveBeenCalledTimes(6));

    expect(screen.getByRole('heading', { name: 'Referentes y referidos' })).not.toBeNull();
    expect(screen.getByRole('button', { name: 'Referentes' })).not.toBeNull();
    expect(screen.getByRole('button', { name: 'Referidos' })).not.toBeNull();
    expect(screen.getByRole('button', { name: 'Recompensas' })).not.toBeNull();
    expect(screen.getAllByText('Referente Nuevo').length).toBeGreaterThan(0);
    expect(document.body.textContent?.includes('1 referentes filtrados.')).toBe(true);
    expect(document.body.textContent?.includes('0 cuentas invitadas filtradas.')).toBe(false);
    expect(screen.queryByText('Cuenta Invitada Demo')).toBeNull();
    expect(screen.queryByText('Alta y kit comercial')).toBeNull();
    expect(screen.getByRole('button', { name: 'Nuevo referente' })).not.toBeNull();
    expect(screen.queryByText('Ranking de referentes')).toBeNull();
    expect(screen.queryByText('cmprg7kjb0004qI7wm2f8euxe')).toBeNull();
    expect(document.body.textContent?.includes('Externo · referente@example.com')).toBe(true);
    expect(screen.getByText('NUEVO60')).not.toBeNull();
    expect(screen.getByText('60 días gratis')).not.toBeNull();
    expect(screen.getAllByText('Activo').length).toBeGreaterThan(0);
    expect(screen.getByRole('button', { name: 'Copiar código' })).not.toBeNull();
    expect(screen.getByRole('button', { name: 'Copiar link' })).not.toBeNull();
    expect(screen.getByRole('button', { name: 'Ver' })).not.toBeNull();
    expect(screen.getAllByRole('button', { name: 'Enviar kit' }).length).toBeGreaterThan(0);
    expect(screen.getByRole('link', { name: 'Ver estadísticas globales' }).getAttribute('href')).toBe('/app/sistema/dashboard/referidos');
    expect(screen.queryByRole('link', { name: 'Resumen ejecutivo' })).toBeNull();
    expect(screen.queryByRole('link', { name: 'Ventas SaaS' })).toBeNull();
    expect(screen.queryByRole('link', { name: 'Suscripciones' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Nuevo referente' }));

    expect(screen.getByText('Alta y kit comercial')).not.toBeNull();
    expect(screen.getByPlaceholderText('Nombre visible')).not.toBeNull();
    expect(screen.getByRole('button', { name: 'Cancelar' })).not.toBeNull();
    expect(screen.getByRole('button', { name: 'Crear referente' })).not.toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }));

    expect(screen.queryByText('Alta y kit comercial')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Ver' }));

    expect(screen.getByText('Detalle operativo, assets y administración del referente.')).not.toBeNull();
    const assetsSection = screen.getByText('Código y assets').closest('section');
    const qrContainer = screen.getByTestId('referral-qr');

    expect(assetsSection).not.toBeNull();
    const assetsScope = within(assetsSection!);

    expect(qrContainer.getAttribute('data-qr-value')).toBe('https://barberos.fashion/r/NUEVO60');
    expect(qrContainer.querySelector('svg')).not.toBeNull();
    expect(screen.queryByAltText(/QR/i)).toBeNull();
    expect(screen.getAllByText('NUEVO60').length).toBeGreaterThan(1);
    expect(assetsScope.getByText('Código activo')).not.toBeNull();
    expect(assetsScope.getByText('Link público')).not.toBeNull();
    expect(assetsScope.getByText('Widget iframe')).not.toBeNull();
    expect(assetsScope.getByRole('button', { name: 'Copiar código' })).not.toBeNull();
    expect(assetsScope.getByRole('button', { name: 'Copiar link público' })).not.toBeNull();
    expect(assetsScope.getByRole('button', { name: 'Copiar iframe' })).not.toBeNull();
    expect(assetsScope.queryByRole('button', { name: 'Copiar resumen' })).toBeNull();
    expect(assetsScope.queryByRole('button', { name: 'Copiar assets' })).toBeNull();
    expect(assetsScope.getByRole('link', { name: 'Abrir link público' }).getAttribute('href')).toBe('https://barberos.fashion/r/NUEVO60');
    expect(assetsScope.getByText(/\/widgets\/referral\?code=NUEVO60/)).not.toBeNull();
    expect(screen.getAllByRole('button', { name: 'Enviar kit' }).length).toBeGreaterThan(1);
    expect(screen.getByRole('button', { name: 'Renovar código' })).not.toBeNull();
    expect(screen.getByRole('button', { name: 'Ajustar puntos' })).not.toBeNull();
    expect(screen.getByRole('button', { name: 'Pausar' })).not.toBeNull();
    expect(screen.getByRole('button', { name: 'Archivar' })).not.toBeNull();
    expect(screen.getByText('Beneficios comerciales')).not.toBeNull();
    expect(screen.getAllByText('PROMOREFERENTE').length).toBeGreaterThan(0);
    expect(screen.getByText('Beneficio por defecto del código de invitación')).not.toBeNull();
    expect(screen.getAllByText('Por defecto').length).toBeGreaterThan(0);
    expect(screen.getByText('Fallback legacy activo: 60 días gratis.')).not.toBeNull();
    expect(screen.getAllByRole('button', { name: 'Copiar BenefitCode' }).length).toBeGreaterThan(0);
    expect(screen.getAllByRole('button', { name: 'Copiar link comercial' }).length).toBeGreaterThan(0);
    expect(screen.getByRole('button', { name: 'Usar por defecto' })).not.toBeNull();
    expect(screen.getByRole('button', { name: 'Quitar por defecto' })).not.toBeNull();
    expect(screen.getAllByRole('button', { name: 'Quitar' }).length).toBeGreaterThan(0);
    expect(screen.getByRole('button', { name: 'Asignar código existente' })).not.toBeNull();
    expect(screen.getByRole('button', { name: 'Crear y asignar' })).not.toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Usar por defecto' }));

    await waitFor(() => expect(patchMock).toHaveBeenCalledWith('/system/referrals/referrers/cmprg7kjb0004qI7wm2f8euxe/default-benefit-code', {
      benefitCodeId: 'benefit-2',
    }));

    fireEvent.click(screen.getByRole('button', { name: 'Quitar por defecto' }));

    await waitFor(() => expect(deleteMock).toHaveBeenCalledWith('/system/referrals/referrers/cmprg7kjb0004qI7wm2f8euxe/default-benefit-code'));

    fireEvent.click(assetsScope.getByRole('button', { name: 'Copiar link público' }));

    expect(writeTextMock).toHaveBeenCalledWith('https://barberos.fashion/r/NUEVO60');

    const accountsRequest = getMock.mock.calls.find(([url]) => String(url).startsWith('/admin/referrals/accounts?'))?.[0] as string;
    const auditRequest = getMock.mock.calls.find(([url]) => String(url).startsWith('/admin/referrals/audit?'))?.[0] as string;

    expect(accountsRequest).toBe('/admin/referrals/accounts?page=1&pageSize=10');
    expect(accountsRequest.includes('fromDate=')).toBe(false);
    expect(accountsRequest.includes('toDate=')).toBe(false);
    expect(accountsRequest.includes('status=')).toBe(false);

    expect(auditRequest.includes('fromDate=2026-05-01')).toBe(true);
    expect(auditRequest.includes('toDate=2026-05-29')).toBe(true);
    expect(auditRequest.includes('status=PENDING')).toBe(true);

    fireEvent.click(screen.getByRole('button', { name: 'Referidos' }));

    await waitFor(() => expect(screen.getByText('Referidos y conversiones')).not.toBeNull());
    expect(screen.getByText('Filtros de cuentas invitadas')).not.toBeNull();
    expect(document.body.textContent?.includes('0 cuentas invitadas filtradas.')).toBe(true);
    expect(screen.queryByRole('button', { name: 'Nuevo referente' })).toBeNull();
    expect(screen.queryByText('Recompensas del referente')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Recompensas' }));

    await waitFor(() => expect(screen.getByText('Movimientos auditables del programa')).not.toBeNull());
    expect(screen.getByText('Recompensas del referente')).not.toBeNull();
    expect(screen.queryByText('Filtros de cuentas invitadas')).toBeNull();
  });
});
