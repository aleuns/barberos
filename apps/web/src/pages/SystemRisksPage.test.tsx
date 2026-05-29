// @vitest-environment jsdom

import React from 'react';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SystemRisksPage } from './SystemRisksPage';

const { getMock } = vi.hoisted(() => ({
  getMock: vi.fn(),
}));

vi.mock('../lib/api', () => ({
  api: {
    get: (...args: unknown[]) => getMock(...args),
  },
}));

describe('SystemRisksPage', () => {
  beforeEach(() => {
    getMock.mockReset();
  });

  afterEach(() => {
    cleanup();
  });

  it('renderiza cards y tabla con riesgos agregados', async () => {
    getMock.mockResolvedValue({
      data: {
        generatedAt: '2026-05-29T12:00:00.000Z',
        summary: {
          critical: 2,
          high: 3,
          medium: 1,
          low: 1,
          delinquentAccounts: 4,
          failedPayments: 2,
          technicalAlerts: 3,
        },
        countsByType: {
          PAST_DUE: 2,
          WEBHOOK_UNPROCESSED: 1,
        },
        items: [
          {
            id: 'risk-1',
            severity: 'critical',
            type: 'PAST_DUE',
            component: 'Barberia Centro',
            accountId: 'account-1',
            accountName: 'Barberia Centro',
            detail: 'La suscripción quedó en past due y requiere regularización urgente.',
            detectedAt: '2026-05-29T10:00:00.000Z',
            suggestedAction: 'Revisar estado del abono y contactar a la cuenta.',
            linkTo: '/app/sistema/dashboard/suscripciones',
          },
          {
            id: 'risk-2',
            severity: 'high',
            type: 'WEBHOOK_UNPROCESSED',
            component: 'Mercado Pago webhook',
            accountId: null,
            accountName: null,
            detail: 'Webhook sin procesar.',
            detectedAt: '2026-05-29T09:00:00.000Z',
            suggestedAction: 'Revisar auditoría técnica.',
            linkTo: '/app/sistema/configuraciones/auditoria-tecnica',
          },
        ],
      },
    });

    render(
      <MemoryRouter initialEntries={['/app/sistema/dashboard/riesgos']}>
        <SystemRisksPage />
      </MemoryRouter>,
    );

    await waitFor(() => expect(getMock).toHaveBeenCalledWith('/platform/risks/summary'));
    expect(screen.queryByRole('heading', { name: 'Riesgos' })).not.toBeNull();
    expect(screen.queryByText('Riesgos críticos')).not.toBeNull();
    expect(screen.queryByText('Cuentas morosas')).not.toBeNull();
    expect(screen.queryAllByText('Severidad').length >= 1).toBe(true);
    expect(screen.queryAllByText('Tipo de riesgo').length >= 1).toBe(true);
    expect(screen.queryAllByText('Past due').length >= 1).toBe(true);
    expect(screen.queryAllByText('Webhook no procesado').length >= 1).toBe(true);
    expect(screen.queryByText('Barberia Centro')).not.toBeNull();
    expect(screen.queryByText('Abrir suscripciones')).not.toBeNull();
    expect(screen.queryByText('Abrir auditoría técnica')).not.toBeNull();
    expect(screen.getByRole('link', { name: 'Abrir suscripciones' }).getAttribute('href')?.includes('accountId=account-1')).toBe(true);
  });
});