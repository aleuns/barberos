// @vitest-environment jsdom

import React from 'react';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SystemAccountsDashboardPage } from './SystemAccountsDashboardPage';

const { getMock } = vi.hoisted(() => ({
  getMock: vi.fn(),
}));

vi.mock('../lib/api', () => ({
  api: {
    get: (...args: unknown[]) => getMock(...args),
  },
}));

describe('SystemAccountsDashboardPage', () => {
  beforeEach(() => {
    getMock.mockReset();
  });

  afterEach(() => {
    cleanup();
  });

  it('renderiza las métricas analíticas de cuentas', async () => {
    getMock.mockResolvedValue({
      data: {
        generatedAt: '2026-05-29T12:00:00.000Z',
        summary: {
          total: 12,
          active: 10,
          newThisMonth: 3,
          inactiveRecent: 2,
          highRisk: 1,
        },
        byPlan: [
          { plan: 'INITIAL', count: 4 },
          { plan: 'PROFESSIONAL', count: 6 },
          { plan: 'MULTI_BRANCH', count: 2 },
        ],
        bySubscriptionStatus: [
          { status: 'ACTIVE', count: 8 },
          { status: 'PAST_DUE', count: 1 },
        ],
        monthlySignups: [
          { month: '2026-04', label: 'abr 2026', count: 2 },
          { month: '2026-05', label: 'may 2026', count: 3 },
        ],
        monthlyCancellations: [
          { month: '2026-04', label: 'abr 2026', count: 1 },
          { month: '2026-05', label: 'may 2026', count: 0 },
        ],
      },
    });

    render(
      <MemoryRouter initialEntries={['/app/sistema/dashboard/cuentas']}>
        <SystemAccountsDashboardPage />
      </MemoryRouter>,
    );

    await waitFor(() => expect(getMock).toHaveBeenCalledWith('/platform/accounts/summary'));
    expect(screen.queryByRole('heading', { name: 'Cuentas' })).not.toBeNull();
    expect(screen.queryByText('Total de cuentas')).not.toBeNull();
    expect(screen.queryByText('Cuentas por plan')).not.toBeNull();
    expect(screen.queryByText('ACTIVE')).not.toBeNull();
    expect(screen.queryByText('Altas y bajas recientes')).not.toBeNull();
    expect(screen.getByRole('link', { name: 'Ir a Performance' }).getAttribute('href')?.includes('/app/sistema/dashboard/performance-barberias')).toBe(true);
    expect(screen.getByRole('link', { name: 'ACTIVE 8' }).getAttribute('href')?.includes('status=ACTIVE')).toBe(true);
    expect(screen.getByRole('link', { name: 'Abrir cuentas' }).getAttribute('href')).toBe('/app/sistema/cuentas');
    expect(screen.getByRole('link', { name: 'Cuentas' }).className.includes('bg-stone-950')).toBe(true);
    expect(screen.getByRole('link', { name: 'Resumen ejecutivo' }).className.includes('bg-stone-950')).toBe(false);
  });
});