// @vitest-environment jsdom

import React from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SystemBenefitsPage } from './SystemBenefitsPage';

const { getMock, postMock, patchMock } = vi.hoisted(() => ({
  getMock: vi.fn(),
  postMock: vi.fn(),
  patchMock: vi.fn(),
}));

vi.mock('../lib/api', () => ({
  api: {
    get: (...args: unknown[]) => getMock(...args),
    post: (...args: unknown[]) => postMock(...args),
    patch: (...args: unknown[]) => patchMock(...args),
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
    activeCodesCount: 1,
    appliedAssignmentsCount: 2,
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

const codesResponse = {
  items: [{
    id: 'code-1',
    code: 'EXPO2026',
    scope: 'CAMPAIGN',
    status: 'ACTIVE',
    storedStatus: 'ACTIVE',
    maxUses: 30,
    usedCount: 5,
    remainingUses: 25,
    startsAt: '2026-05-31T12:00:00.000Z',
    expiresAt: '2026-06-30T12:00:00.000Z',
    createdByUserId: 'super-1',
    reason: 'Campaña Expo 2026',
    metadataJson: null,
    isApplicableNow: true,
    template: templatesResponse.items[0],
    createdAt: '2026-05-31T12:00:00.000Z',
    updatedAt: '2026-05-31T12:00:00.000Z',
  }],
  summary: {
    total: 1,
    active: 1,
    inactive: 0,
    expired: 0,
    revoked: 0,
  },
};

function setupDefaultGet(overrides?: {
  templates?: typeof templatesResponse;
  active?: typeof activeAssignmentsResponse;
  codes?: typeof codesResponse;
  byStatus?: Record<string, unknown>;
}) {
  getMock.mockImplementation(async (url: string) => {
    if (url === '/system/benefits/templates') {
      return { data: overrides?.templates ?? templatesResponse };
    }

    if (url === '/system/benefits/assignments?status=ACTIVE') {
      return { data: overrides?.active ?? activeAssignmentsResponse };
    }

    if (url === '/system/benefits/codes') {
      return { data: overrides?.codes ?? codesResponse };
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
    patchMock.mockReset();
  });

  afterEach(() => {
    cleanup();
  });

  it('muestra tabs por dominio y deja los formularios cerrados hasta abrir Nuevo', async () => {
    setupDefaultGet();

    renderPage();

    await waitFor(() => expect(screen.getByRole('heading', { name: 'Beneficios y overlays' })).not.toBeNull());
    expect(screen.getByRole('tab', { name: /Templates/i }).getAttribute('aria-selected')).toBe('true');
    expect(screen.getByRole('heading', { name: 'Templates' })).not.toBeNull();
    expect(screen.queryByRole('heading', { name: 'Nuevo template' })).toBeNull();
    expect(screen.queryByRole('heading', { name: 'Nueva asignación' })).toBeNull();
    expect(screen.queryByRole('heading', { name: 'Nuevo código' })).toBeNull();
    expect(screen.getAllByText('Acceso Profesional').length).toBeGreaterThan(0);
    expect(screen.getByText('Códigos activos')).not.toBeNull();
    expect(screen.getAllByText('1').length).toBeGreaterThan(0);

    fireEvent.click(screen.getByRole('tab', { name: /Asignaciones/i }));

    expect(screen.getAllByText('Atlas Barber Club').length).toBeGreaterThan(0);
    expect(screen.getByRole('heading', { name: 'Overlays activos' })).not.toBeNull();
    expect(screen.getByText('Overlay aplicando ahora')).not.toBeNull();
    expect(screen.getByText(/Creado por Sofi Superadmin/i)).not.toBeNull();

    fireEvent.click(screen.getByRole('tab', { name: /Códigos/i }));

    expect(screen.getByRole('heading', { name: 'Códigos' })).not.toBeNull();
    expect(screen.getByText('EXPO2026')).not.toBeNull();
    expect(screen.getByText('5/30')).not.toBeNull();
  });

  it('muestra advertencia para beneficio permanente', async () => {
    setupDefaultGet();

    renderPage();

    await waitFor(() => expect(screen.getByRole('tab', { name: /Asignaciones/i })).not.toBeNull());
    fireEvent.click(screen.getByRole('tab', { name: /Asignaciones/i }));
    fireEvent.click(screen.getByRole('button', { name: 'Nueva asignación' }));
    fireEvent.click(screen.getByLabelText(/Permanente sólo para acuerdos comerciales especiales/i));

    expect(screen.getByText('Este beneficio no tiene vencimiento. Usalo sólo para acuerdos comerciales especiales. La acción quedará auditada.')).not.toBeNull();
  });

  it('muestra estados vacíos mejorados', async () => {
    setupDefaultGet({
      templates: { items: [] },
      active: emptyAssignmentsResponse,
      codes: {
        items: [],
        summary: { total: 0, active: 0, inactive: 0, expired: 0, revoked: 0 },
      },
      byStatus: {
        '/system/benefits/assignments?status=ACTIVE': emptyAssignmentsResponse,
      },
    });

    renderPage();

    await waitFor(() => expect(screen.getByRole('heading', { name: 'Beneficios y overlays' })).not.toBeNull());
    expect(screen.getByText('Todavía no hay plantillas. Creá la primera para empezar a otorgar beneficios auditables.')).not.toBeNull();

    fireEvent.click(screen.getByRole('tab', { name: /Códigos/i }));
    expect(screen.getByText('Todavía no hay códigos. Creá el primero para distribuir beneficios comerciales por campaña.')).not.toBeNull();

    fireEvent.click(screen.getByRole('tab', { name: /Asignaciones/i }));
    expect(screen.getByText('No hay overlays activos aplicables en este momento.')).not.toBeNull();
    expect(screen.getByText('No hay asignaciones para este filtro. Probá con otro estado o creá un beneficio nuevo.')).not.toBeNull();
  });

  it('crea código, lo normaliza a uppercase y muestra ayuda de no modificar pagos', async () => {
    setupDefaultGet();
    postMock.mockResolvedValue({ data: { id: 'code-2' } });

    renderPage();

    await waitFor(() => expect(screen.getByRole('tab', { name: /Códigos/i })).not.toBeNull());
    fireEvent.click(screen.getByRole('tab', { name: /Códigos/i }));
    fireEvent.click(screen.getByRole('button', { name: 'Nuevo código' }));
    fireEvent.change(screen.getByLabelText('Código de beneficio'), { target: { value: 'pro30' } });
    fireEvent.change(screen.getByLabelText('Máximo de usos'), { target: { value: '12' } });
    fireEvent.change(screen.getByLabelText('Motivo del código'), { target: { value: 'Campaña Pro 30 días' } });
    expect(screen.getByText('Cantidad máxima de cuentas que pueden canjear este código. No define duración.')).not.toBeNull();
    fireEvent.click(screen.getByText('Crear código'));

    await waitFor(() => expect(postMock).toHaveBeenCalledWith('/system/benefits/codes', expect.objectContaining({
      code: 'PRO30',
      benefitTemplateId: 'template-1',
      maxUses: 12,
      reason: 'Campaña Pro 30 días',
    })));
    expect(screen.getByText('Aplicar un código crea una asignación de beneficio. Si el beneficio otorga acceso, también crea un overlay. No modifica Mercado Pago, Rebill ni la suscripción real.')).not.toBeNull();
  });

  it('permite editar template y muestra advertencias operativas', async () => {
    setupDefaultGet();
    patchMock.mockResolvedValue({ data: { id: 'template-1' } });

    renderPage();

    await waitFor(() => expect(screen.getByRole('heading', { name: 'Beneficios y overlays' })).not.toBeNull());
    fireEvent.click(screen.getByRole('button', { name: 'Editar' }));

    expect(screen.getByText('Este template tiene 1 códigos activos asociados. Los cambios afectarán nuevos canjes, no beneficios ya aplicados.')).not.toBeNull();
    expect(screen.getByText('Este template tiene 2 beneficios ya aplicados. Los cambios no modifican beneficios ya otorgados.')).not.toBeNull();

    fireEvent.change(screen.getByDisplayValue('14'), { target: { value: '30' } });
    fireEvent.click(screen.getByText('Guardar template'));

    await waitFor(() => expect(patchMock).toHaveBeenCalledWith('/system/benefits/templates/template-1', expect.objectContaining({
      defaultDurationDays: 30,
    })));
  });

  it('muestra error de código inválido antes de enviar', async () => {
    setupDefaultGet();

    renderPage();

    await waitFor(() => expect(screen.getByRole('tab', { name: /Códigos/i })).not.toBeNull());
    fireEvent.click(screen.getByRole('tab', { name: /Códigos/i }));
    fireEvent.click(screen.getByRole('button', { name: 'Nuevo código' }));
    fireEvent.change(screen.getByLabelText('Código de beneficio'), { target: { value: 'ab' } });
    fireEvent.click(screen.getByText('Crear código'));

    expect(screen.getAllByText('El código debe tener entre 4 y 40 caracteres y usar sólo letras, números, guiones o guiones bajos.').length).toBeGreaterThan(0);
    expect(postMock).not.toHaveBeenCalledWith('/system/benefits/codes', expect.anything());
  });

  it('permite aplicar código a cuenta con motivo obligatorio', async () => {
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
    postMock.mockResolvedValue({ data: { id: 'assignment-code-1' } });

    renderPage();

  await waitFor(() => expect(screen.getByRole('tab', { name: /Códigos/i })).not.toBeNull());
  fireEvent.click(screen.getByRole('tab', { name: /Códigos/i }));
  await waitFor(() => expect(screen.getByText('EXPO2026')).not.toBeNull());
    fireEvent.click(screen.getByText('Aplicar a cuenta'));
    fireEvent.change(screen.getByLabelText('Buscar cuenta para código'), { target: { value: 'Atlas' } });
    await waitFor(() => expect(getMock).toHaveBeenCalledWith('/system/benefits/accounts?q=Atlas'));
    fireEvent.click(screen.getAllByRole('button', { name: /Atlas Barber Club/i })[0]!);
    fireEvent.change(screen.getByLabelText('Motivo para aplicar código'), { target: { value: 'Aplicación manual por campaña Expo 2026' } });
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar aplicación' }));

    await waitFor(() => expect(postMock).toHaveBeenCalledWith('/system/benefits/codes/code-1/apply', {
      accountId: 'account-1',
      reason: 'Aplicación manual por campaña Expo 2026',
    }));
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

  await waitFor(() => expect(screen.getByRole('tab', { name: /Asignaciones/i })).not.toBeNull());
  fireEvent.click(screen.getByRole('tab', { name: /Asignaciones/i }));
  fireEvent.click(screen.getByRole('button', { name: 'Nueva asignación' }));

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

    fireEvent.click(screen.getByRole('tab', { name: /Asignaciones/i }));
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

  await waitFor(() => expect(screen.getByRole('tab', { name: /Asignaciones/i })).not.toBeNull());
  fireEvent.click(screen.getByRole('tab', { name: /Asignaciones/i }));
  fireEvent.click(screen.getByRole('button', { name: 'Nueva asignación' }));
    fireEvent.click(screen.getByText('Asignar beneficio'));

    expect(screen.getByText('Seleccioná una cuenta y un template para asignar el beneficio.')).not.toBeNull();
    expect(postMock).not.toHaveBeenCalled();
  });
});
