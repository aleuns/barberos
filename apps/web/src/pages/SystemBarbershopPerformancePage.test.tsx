// @vitest-environment jsdom

import React from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SystemBarbershopPerformancePage } from './SystemBarbershopPerformancePage';

const { getMock } = vi.hoisted(() => ({
  getMock: vi.fn(),
}));

vi.mock('../lib/api', () => ({
  api: {
    get: (...args: unknown[]) => getMock(...args),
  },
}));

describe('SystemBarbershopPerformancePage', () => {
  beforeEach(() => {
    getMock.mockReset();
  });

  afterEach(() => {
    cleanup();
  });

  it('renderiza cards y tabla con métricas agregadas por cuenta', async () => {
    getMock.mockResolvedValue({
      data: {
        generatedAt: '2026-05-29T12:00:00.000Z',
        period: {
          from: '2026-05-01T00:00:00.000Z',
          to: '2026-05-29T00:00:00.000Z',
        },
        summary: {
          activeWithUsage: 2,
          inactiveAccounts: 1,
          appointmentsCount: 14,
          salesCount: 9,
          operationalAmount: 185000,
          accounts: 3,
        },
        items: [
          {
            accountId: 'account-1',
            businessName: 'Barberia Centro',
            plan: 'PROFESSIONAL',
            subscriptionStatus: 'ACTIVE',
            lastAccessAt: '2026-05-28T18:00:00.000Z',
            activeUsers: 3,
            activeBarbers: 2,
            appointmentsCount: 10,
            publicBookingsCount: 4,
            salesCount: 6,
            operationalAmount: 120000,
            newClientsCount: 5,
            suggestedRisk: 'low',
          },
          {
            accountId: 'account-2',
            businessName: 'Studio Norte',
            plan: 'MULTI_BRANCH',
            subscriptionStatus: 'PAST_DUE',
            lastAccessAt: '2026-05-20T11:00:00.000Z',
            activeUsers: 1,
            activeBarbers: 1,
            appointmentsCount: 2,
            publicBookingsCount: 1,
            salesCount: 1,
            operationalAmount: 15000,
            newClientsCount: 1,
            suggestedRisk: 'high',
          },
        ],
      },
    });

    render(
      <MemoryRouter initialEntries={['/app/sistema/dashboard/performance-barberias']}>
        <SystemBarbershopPerformancePage />
      </MemoryRouter>,
    );

    await waitFor(() => expect(getMock).toHaveBeenCalledWith('/platform/barbershops/performance', {
      params: expect.objectContaining({
        from: expect.any(String),
        to: expect.any(String),
      }),
    }));
    expect(screen.queryByRole('heading', { name: 'Performance de barberías' })).not.toBeNull();
    expect(screen.queryByText('Cuentas activas con uso')).not.toBeNull();
    expect(screen.queryByText('Ventas registradas')).not.toBeNull();
    expect(screen.queryByText('Barberia Centro')).not.toBeNull();
    expect(screen.queryAllByText('Profesional').length >= 1).toBe(true);
    expect(screen.queryAllByText('Abrir cuenta').length).toBe(2);
  });

  it('filtra por búsqueda, plan y riesgo', async () => {
    getMock.mockResolvedValue({
      data: {
        generatedAt: '2026-05-29T12:00:00.000Z',
        period: {
          from: '2026-05-01T00:00:00.000Z',
          to: '2026-05-29T00:00:00.000Z',
        },
        summary: {
          activeWithUsage: 2,
          inactiveAccounts: 1,
          appointmentsCount: 14,
          salesCount: 9,
          operationalAmount: 185000,
          accounts: 3,
        },
        items: [
          {
            accountId: 'account-1',
            businessName: 'Barberia Centro',
            plan: 'PROFESSIONAL',
            subscriptionStatus: 'ACTIVE',
            lastAccessAt: '2026-05-28T18:00:00.000Z',
            activeUsers: 3,
            activeBarbers: 2,
            appointmentsCount: 10,
            publicBookingsCount: 4,
            salesCount: 6,
            operationalAmount: 120000,
            newClientsCount: 5,
            suggestedRisk: 'low',
          },
          {
            accountId: 'account-2',
            businessName: 'Studio Norte',
            plan: 'MULTI_BRANCH',
            subscriptionStatus: 'PAST_DUE',
            lastAccessAt: '2026-05-20T11:00:00.000Z',
            activeUsers: 1,
            activeBarbers: 1,
            appointmentsCount: 2,
            publicBookingsCount: 1,
            salesCount: 1,
            operationalAmount: 15000,
            newClientsCount: 1,
            suggestedRisk: 'high',
          },
        ],
      },
    });

    render(
      <MemoryRouter initialEntries={['/app/sistema/dashboard/performance-barberias']}>
        <SystemBarbershopPerformancePage />
      </MemoryRouter>,
    );

    await waitFor(() => expect(getMock).toHaveBeenCalled());

    fireEvent.change(screen.getByPlaceholderText('Nombre de cuenta'), { target: { value: 'Studio' } });
    expect(screen.queryByText('Studio Norte')).not.toBeNull();
    expect(screen.queryByText('Barberia Centro')).toBeNull();

    const selects = screen.getAllByRole('combobox');
    fireEvent.change(selects[0], { target: { value: 'MULTI_BRANCH' } });
    fireEvent.change(selects[1], { target: { value: 'high' } });
    expect(screen.queryByText('Studio Norte')).not.toBeNull();
  });
});