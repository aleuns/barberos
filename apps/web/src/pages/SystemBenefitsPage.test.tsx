// @vitest-environment jsdom

import React from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SystemBenefitsPage } from './SystemBenefitsPage';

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

const templatesResponse = {
  items: [{
    id: 'template-1',
    code: 'ACCESS_PRO',
    name: 'Acceso Profesional',
    description: 'Habilita acceso con overlay.',
    kind: 'ACCESS_OVERLAY',
    active: true,
    accessStatus: 'ACTIVE',
    effectivePlan: 'PROFESSIONAL',
    allowsPermanent: true,
    defaultDurationDays: 14,
    createdAt: '2026-05-31T12:00:00.000Z',
    updatedAt: '2026-05-31T12:00:00.000Z',
  }],
};

const assignmentsResponse = {
  items: [{
    id: 'assignment-1',
    status: 'ACTIVE',
    note: 'Soporte premium',
    startsAt: '2026-05-31T12:00:00.000Z',
    endsAt: '2026-06-15T12:00:00.000Z',
    permanent: false,
    revokeReason: null,
    template: {
      id: 'template-1',
      code: 'ACCESS_PRO',
      name: 'Acceso Profesional',
      accessStatus: 'ACTIVE',
      effectivePlan: 'PROFESSIONAL',
      allowsPermanent: true,
    },
    account: {
      id: 'account-1',
      businessName: 'Atlas Barber Club',
      plan: 'PROFESSIONAL',
      isActive: true,
      owner: {
        id: 'owner-1',
        nombre: 'Lucia',
        apellido: 'Owner',
        email: 'lucia@example.com',
      },
    },
    accessOverlay: {
      id: 'overlay-1',
      status: 'ACTIVE',
      displayName: 'Acceso Profesional',
      reasonCode: 'ACCESS_PRO',
      accessStatus: 'ACTIVE',
      effectivePlan: 'PROFESSIONAL',
      startsAt: '2026-05-31T12:00:00.000Z',
      endsAt: '2026-06-15T12:00:00.000Z',
      permanent: false,
    },
  }],
  summary: {
    total: 1,
    active: 1,
    revoked: 0,
    expired: 0,
  },
};

function renderPage() {
  return render(
    <MemoryRouter initialEntries={['/app/sistema/beneficios']}>
      <SystemBenefitsPage />
    </MemoryRouter>,
  );
}

describe('SystemBenefitsPage', () => {
  beforeEach(() => {
    getMock.mockReset();
    postMock.mockReset();
  });

  afterEach(() => {
    cleanup();
  });

  it('renderiza templates y asignaciones', async () => {
    getMock.mockImplementation(async (url: string) => {
      if (url === '/system/benefits/templates') {
        return { data: templatesResponse };
      }
      if (url === '/system/benefits/assignments?status=ACTIVE') {
        return { data: assignmentsResponse };
      }
      throw new Error(`Unexpected GET ${url}`);
    });

    renderPage();

    await waitFor(() => expect(screen.queryByRole('heading', { name: 'Beneficios y overlays' })).not.toBeNull());
    expect(screen.queryAllByText('Acceso Profesional').length).toBeGreaterThan(0);
    expect(screen.queryByText('Atlas Barber Club')).not.toBeNull();
    expect(screen.queryByText('Base operativa para templates comerciales, asignaciones manuales y overlays de acceso compatibles con accessDecision sin tocar la suscripción real.')).not.toBeNull();
  });

  it('crea un template nuevo', async () => {
    getMock.mockImplementation(async (url: string) => {
      if (url === '/system/benefits/templates') {
        return { data: templatesResponse };
      }
      if (url === '/system/benefits/assignments?status=ACTIVE') {
        return { data: assignmentsResponse };
      }
      throw new Error(`Unexpected GET ${url}`);
    });
    postMock.mockResolvedValue({ data: { id: 'template-2' } });

    renderPage();

    await waitFor(() => expect(screen.queryByDisplayValue('Acceso Profesional')).not.toBeNull());

    fireEvent.change(screen.getByPlaceholderText('overlay_cortesia'), { target: { value: 'overlay_vip' } });
    fireEvent.change(screen.getByPlaceholderText('Acceso cortesía'), { target: { value: 'Overlay VIP' } });
    fireEvent.click(screen.getByText('Crear template'));

    await waitFor(() => expect(postMock).toHaveBeenCalledWith('/system/benefits/templates', expect.objectContaining({
      code: 'overlay_vip',
      name: 'Overlay VIP',
      accessStatus: 'ACTIVE',
    })));
  });

  it('busca una cuenta y asigna un beneficio', async () => {
    getMock.mockImplementation(async (url: string) => {
      if (url === '/system/benefits/templates') {
        return { data: templatesResponse };
      }
      if (url === '/system/benefits/assignments?status=ACTIVE') {
        return { data: assignmentsResponse };
      }
      if (url === '/system/benefits/accounts?q=Atlas') {
        return {
          data: {
            items: [{
              id: 'account-1',
              businessName: 'Atlas Barber Club',
              plan: 'PROFESSIONAL',
              isActive: true,
              owner: {
                id: 'owner-1',
                nombre: 'Lucia',
                apellido: 'Owner',
                email: 'lucia@example.com',
              },
            }],
          },
        };
      }
      throw new Error(`Unexpected GET ${url}`);
    });
    postMock.mockResolvedValue({ data: { id: 'assignment-2' } });

    renderPage();

    await waitFor(() => expect(screen.queryByText('Asignación manual')).not.toBeNull());

    fireEvent.change(screen.getByLabelText('Buscar cuenta'), { target: { value: 'Atlas' } });
    await waitFor(() => expect(getMock).toHaveBeenCalledWith('/system/benefits/accounts?q=Atlas'));
    fireEvent.click(screen.getByRole('button', { name: /Atlas Barber Club/i }));
    fireEvent.change(screen.getByLabelText('Duración manual'), { target: { value: '10' } });
    fireEvent.change(screen.getByLabelText('Nota de asignación'), { target: { value: 'Cortesía operativa' } });
    fireEvent.click(screen.getByText('Asignar beneficio'));

    await waitFor(() => expect(postMock).toHaveBeenCalledWith('/system/benefits/assignments', expect.objectContaining({
      templateId: 'template-1',
      accountId: 'account-1',
      durationDays: 10,
      note: 'Cortesía operativa',
    })));
  });

  it('revoca una asignación activa', async () => {
    getMock.mockImplementation(async (url: string) => {
      if (url === '/system/benefits/templates') {
        return { data: templatesResponse };
      }
      if (url === '/system/benefits/assignments?status=ACTIVE') {
        return { data: assignmentsResponse };
      }
      throw new Error(`Unexpected GET ${url}`);
    });
    postMock.mockResolvedValue({ data: { id: 'assignment-1', status: 'REVOKED' } });

    renderPage();

    await waitFor(() => expect(screen.queryByText('Atlas Barber Club')).not.toBeNull());
    fireEvent.click(screen.getByText('Revocar'));

    await waitFor(() => expect(postMock).toHaveBeenCalledWith('/system/benefits/assignments/assignment-1/revoke', {
      reason: 'Revocado por Superadmin',
    }));
  });
});
