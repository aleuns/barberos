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

const activeAssignment = {
  id: 'assignment-1',
  status: 'ACTIVE',
  note: 'Soporte premium',
  reason: 'Soporte premium',
  startsAt: '2026-05-31T12:00:00.000Z',
  endsAt: '2026-06-15T12:00:00.000Z',
  permanent: false,
  isApplicableNow: true,
  grantedByUserId: 'super-1',
  grantedByUser: {
    id: 'super-1',
    nombre: 'Sofi',
    apellido: 'Superadmin',
    email: 'sofi@example.com',
  },
  revokedAt: null,
  revokedByUserId: null,
  revokedByUser: null,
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
    isApplicableNow: true,
    revokedAt: null,
  },
};

const activeAssignmentsResponse = {
  items: [activeAssignment],
  summary: {
    total: 1,
    active: 1,
    revoked: 0,
    expired: 0,
  },
};

const emptyAssignmentsResponse = {
  items: [],
  summary: {
    total: 0,
    active: 0,
    revoked: 0,
    expired: 0,
  },
};

function setupDefaultGet(overrides?: {
  templates?: typeof templatesResponse;
  active?: typeof activeAssignmentsResponse;
  byStatus?: Record<string, unknown>;
}) {
  getMock.mockImplementation(async (url: string) => {
    if (url === '/system/benefits/templates') {
      return { data: overrides?.templates ?? templatesResponse };
    }

    if (url === '/system/benefits/assignments?status=ACTIVE') {
      return { data: overrides?.active ?? activeAssignmentsResponse };
    }

    if (overrides?.byStatus?.[url]) {
      return { data: overrides.byStatus[url] };
    }

    throw new Error(`Unexpected GET ${url}`);
  });
}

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

  it('muestra overlay activo y secciones separadas', async () => {
    setupDefaultGet();

    renderPage();

    await waitFor(() => expect(screen.getByRole('heading', { name: 'Beneficios y overlays' })).not.toBeNull());
    expect(screen.getByRole('heading', { name: 'Plantillas' })).not.toBeNull();
    expect(screen.getByRole('heading', { name: 'Overlays activos' })).not.toBeNull();
    expect(screen.getAllByRole('heading', { name: 'Asignaciones' }).length).toBeGreaterThan(0);
    expect(screen.getAllByText('Atlas Barber Club').length).toBeGreaterThan(0);
    expect(screen.getByText('Overlay aplicando ahora')).not.toBeNull();
    expect(screen.getAllByText('Acceso Profesional').length).toBeGreaterThan(0);
    expect(screen.getByText(/Creado por Sofi Superadmin/i)).not.toBeNull();
  });

  it('muestra advertencia para beneficio permanente', async () => {
    setupDefaultGet();

    renderPage();

    await waitFor(() => expect(screen.getAllByRole('heading', { name: 'Asignaciones' }).length).toBeGreaterThan(0));
    fireEvent.click(screen.getByLabelText(/Permanente sólo para acuerdos comerciales especiales/i));

    expect(screen.getByText('Este beneficio no tiene vencimiento. Usalo sólo para acuerdos comerciales especiales. La acción quedará auditada.')).not.toBeNull();
  });

  it('muestra estados vacíos mejorados', async () => {
    setupDefaultGet({
      templates: { items: [] },
      active: emptyAssignmentsResponse,
      byStatus: {
        '/system/benefits/assignments?status=ACTIVE': emptyAssignmentsResponse,
      },
    });

    renderPage();

    await waitFor(() => expect(screen.getByRole('heading', { name: 'Beneficios y overlays' })).not.toBeNull());
    expect(screen.getByText('Todavía no hay plantillas. Creá la primera para empezar a otorgar beneficios auditables.')).not.toBeNull();
    expect(screen.getByText('No hay overlays activos aplicables en este momento.')).not.toBeNull();
    expect(screen.getByText('No hay asignaciones para este filtro. Probá con otro estado o creá un beneficio nuevo.')).not.toBeNull();
  });

  it('busca una cuenta y asigna un beneficio con motivo obligatorio', async () => {
    setupDefaultGet({
      byStatus: {
        '/system/benefits/accounts?q=Atlas': {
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
      },
    });
    postMock.mockResolvedValue({ data: { id: 'assignment-2' } });

    renderPage();

    await waitFor(() => expect(screen.getAllByRole('heading', { name: 'Asignaciones' }).length).toBeGreaterThan(0));

    fireEvent.change(screen.getByLabelText('Buscar cuenta'), { target: { value: 'Atlas' } });
    await waitFor(() => expect(getMock).toHaveBeenCalledWith('/system/benefits/accounts?q=Atlas'));
    fireEvent.click(screen.getByRole('button', { name: /Atlas Barber Club/i }));
    fireEvent.change(screen.getByLabelText('Duración manual'), { target: { value: '10' } });
    fireEvent.change(screen.getByLabelText('Motivo de asignación'), { target: { value: 'Cortesía operativa' } });
    fireEvent.click(screen.getByText('Asignar beneficio'));

    await waitFor(() => expect(postMock).toHaveBeenCalledWith('/system/benefits/assignments', expect.objectContaining({
      templateId: 'template-1',
      accountId: 'account-1',
      durationDays: 10,
      reason: 'Cortesía operativa',
    })));
  });

  it('revocar pide confirmación y motivo', async () => {
    setupDefaultGet();
    postMock.mockResolvedValue({ data: { id: 'assignment-1', status: 'REVOKED' } });

    renderPage();

    await waitFor(() => expect(screen.getAllByText('Atlas Barber Club').length).toBeGreaterThan(0));
    fireEvent.click(screen.getByText('Revocar'));

    expect(screen.getByRole('button', { name: 'Confirmar revocación' })).not.toBeNull();
    fireEvent.change(screen.getByLabelText('Motivo de revocación'), { target: { value: 'Fin del acuerdo comercial' } });
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar revocación' }));

    await waitFor(() => expect(postMock).toHaveBeenCalledWith('/system/benefits/assignments/assignment-1/revoke', {
      reason: 'Fin del acuerdo comercial',
    }));
  });

  it('muestra errores humanos antes de enviar', async () => {
    setupDefaultGet();

    renderPage();

    await waitFor(() => expect(screen.getAllByRole('heading', { name: 'Asignaciones' }).length).toBeGreaterThan(0));
    fireEvent.click(screen.getByText('Asignar beneficio'));

    expect(screen.getByText('Seleccioná una cuenta y un template para asignar el beneficio.')).not.toBeNull();
    expect(postMock).not.toHaveBeenCalled();
  });
});
