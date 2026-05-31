// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ReferralsPage } from './ReferralsPage';

const { getMock, writeTextMock } = vi.hoisted(() => ({
  getMock: vi.fn(),
  writeTextMock: vi.fn(),
}));

vi.mock('../lib/api', () => ({
  api: {
    get: (...args: unknown[]) => getMock(...args),
  },
}));

vi.mock('../lib/auth', () => ({
  useAuth: () => ({
    account: {
      businessName: 'Barberia Demo',
    },
  }),
}));

describe('ReferralsPage', () => {
  beforeEach(() => {
    getMock.mockReset();
    writeTextMock.mockReset();

    Object.defineProperty(window.navigator, 'clipboard', {
      configurable: true,
      value: {
        writeText: writeTextMock,
      },
    });

    getMock.mockImplementation((url: string) => {
      if (url === '/me/referrals/summary') {
        return Promise.resolve({
          data: {
            code: 'REFERENTE60',
            active: true,
            promotionType: 'FREE_DAYS',
            freeDays: 60,
            createdAt: '2026-05-29T12:00:00.000Z',
            invitationPath: '/register?plan=PROFESSIONAL&ref=REFERENTE60',
            metrics: {
              totalRegistered: 2,
              totalActive: 1,
              pendingActivation: 1,
              points: 8,
              rewardPointsAccumulated: 8,
              rewardPointsPending: 3,
              rewardPointsSettled: 5,
            },
            receivedReferral: null,
            assignedBenefitCodes: [
              {
                id: 'benefit-1',
                code: 'PROMOREFERENTE',
                status: 'ACTIVE',
                storedStatus: 'ACTIVE',
                maxUses: 30,
                usedCount: 6,
                remainingUses: 24,
                startsAt: null,
                expiresAt: null,
                reason: 'Campaña comercial',
                isApplicableNow: true,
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
            ],
          },
        });
      }

      if (url === '/me/referrals') {
        return Promise.resolve({
          data: {
            items: [],
          },
        });
      }

      if (url === '/me/referrals/benefit-codes') {
        return Promise.resolve({
          data: {
            referralCode: 'REFERENTE60',
            items: [
              {
                id: 'benefit-1',
                code: 'PROMOREFERENTE',
                status: 'ACTIVE',
                storedStatus: 'ACTIVE',
                maxUses: 30,
                usedCount: 6,
                remainingUses: 24,
                startsAt: null,
                expiresAt: null,
                reason: 'Campaña comercial',
                isApplicableNow: true,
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
            ],
          },
        });
      }

      return Promise.reject(new Error(`Unexpected GET ${url}`));
    });
  });

  afterEach(() => {
    cleanup();
  });

  it('muestra Mis referidos, sólo sus códigos asignados y copia el link comercial combinado', async () => {
    render(
      <MemoryRouter initialEntries={['/app/referidos']}>
        <ReferralsPage />
      </MemoryRouter>,
    );

    await waitFor(() => expect(getMock).toHaveBeenCalledTimes(3));

    expect(screen.getAllByText('Mis referidos').length).toBeGreaterThan(0);
    expect(screen.getByText('Tus referidos y tus códigos asignados')).not.toBeNull();
    expect(screen.getByText('Códigos comerciales asignados')).not.toBeNull();
    expect(screen.getByText('PROMOREFERENTE')).not.toBeNull();
    expect(screen.getByText('Promo 45 días')).not.toBeNull();
    expect(screen.getByText('1 códigos disponibles')).not.toBeNull();
    expect(screen.getByText(/Este link mantiene tu identificación de referente/)).not.toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Copiar link comercial' }));

    expect(writeTextMock).toHaveBeenCalledWith(expect.stringContaining('/register?plan=pro&ref=REFERENTE60&code=PROMOREFERENTE'));
    expect(screen.queryByText('Nuevo referente')).toBeNull();
  });
});
