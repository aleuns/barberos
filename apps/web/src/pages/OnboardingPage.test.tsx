// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { OnboardingPage } from './OnboardingPage';

const { apiPostMock } = vi.hoisted(() => ({
  apiPostMock: vi.fn(),
}));

const authState = {
  account: {
    plan: 'INITIAL',
    effectivePlan: 'MULTI_BRANCH',
    productProfile: {
      terminology: {
        customer: { singular: 'Cliente', plural: 'Clientes' },
        professional: { singular: 'Barbero', plural: 'Barberos' },
        appointment: { singular: 'Turno', plural: 'Turnos' },
        service: { singular: 'Servicio', plural: 'Servicios' },
        sale: { singular: 'Venta', plural: 'Ventas' },
        cash: { singular: 'Caja', plural: 'Caja' },
        bookingRequest: { singular: 'Solicitud de turno', plural: 'Solicitudes de turno' },
        agenda: { label: 'Agenda' },
      },
      specialty: {
        id: 'specialty_1',
        slug: 'barberia',
        name: 'Barbería',
        area: { id: 'area_1', slug: 'estetica-y-bienestar', name: 'Estética y bienestar' },
      },
    },
  },
  activeBarberiaId: 'barberia_1',
  barberias: [{ id: 'barberia_1', nombre: 'Moreno\'s' }],
  createBarberia: vi.fn(),
};

const onboardingState = {
  currentStep: 5,
  skipped: false,
  completed: false,
  createdBarberiaName: 'Moreno\'s',
  createdBarberoName: 'Josefina Moreno',
  createdServicioName: 'Corte clásico',
  setCurrentStep: vi.fn(),
  updateDraft: vi.fn(),
  markCompleted: vi.fn(),
  markSkipped: vi.fn(),
};

vi.mock('../lib/auth', () => ({
  useAuth: () => ({
    ...authState,
  }),
}));

vi.mock('../lib/api', () => ({
  api: {
    post: apiPostMock,
  },
}));

vi.mock('../lib/humanizeApiError', () => ({
  humanizeApiError: vi.fn(() => 'error'),
}));

vi.mock('../lib/onboarding', () => ({
  useOnboarding: () => onboardingState,
}));

vi.mock('../shared/i18n/i18n', () => ({
  useI18n: () => ({
    t: (value: string, params?: Record<string, string | number>) => {
      if (value === 'onboarding.step') {
        return `${params?.current}/${params?.total}`;
      }

      if (value === 'onboarding.planBadge') {
        return `Plan ${params?.plan}`;
      }

      if (value === 'onboarding.specialtyTitle') {
        return `Prepará tu configuración inicial de ${params?.specialty}`;
      }

      if (value === 'auth.register.plans.INITIAL') {
        return 'Inicial';
      }

      if (value === 'auth.register.plans.MULTI_BRANCH') {
        return 'Multi Sucursal';
      }

      return value;
    },
  }),
}));

describe('OnboardingPage', () => {
  afterEach(() => {
    cleanup();
    authState.account = {
      plan: 'INITIAL',
      effectivePlan: 'MULTI_BRANCH',
      productProfile: {
        terminology: {
          customer: { singular: 'Cliente', plural: 'Clientes' },
          professional: { singular: 'Barbero', plural: 'Barberos' },
          appointment: { singular: 'Turno', plural: 'Turnos' },
          service: { singular: 'Servicio', plural: 'Servicios' },
          sale: { singular: 'Venta', plural: 'Ventas' },
          cash: { singular: 'Caja', plural: 'Caja' },
          bookingRequest: { singular: 'Solicitud de turno', plural: 'Solicitudes de turno' },
          agenda: { label: 'Agenda' },
        },
        specialty: {
          id: 'specialty_1',
          slug: 'barberia',
          name: 'Barbería',
          area: { id: 'area_1', slug: 'estetica-y-bienestar', name: 'Estética y bienestar' },
        },
      },
    };
    onboardingState.currentStep = 5;
    apiPostMock.mockReset();
    onboardingState.setCurrentStep.mockReset();
    onboardingState.markCompleted.mockReset();
    onboardingState.markSkipped.mockReset();
    onboardingState.updateDraft.mockReset();
  });

  it('cierra con handoff operativo y sin caja inicial obligatoria', () => {
    render(
      <MemoryRouter>
        <OnboardingPage />
      </MemoryRouter>,
    );

    expect(screen.getByText('Ya podés empezar a operar')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Ir a Turnos' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Ir a Facturación' })).toBeTruthy();
    expect(screen.getByText('Plan contratado: Inicial · Acceso actual: Multi Sucursal')).toBeTruthy();
    expect(screen.queryByText('Saldo inicial de caja')).toBeNull();
  });

  it('muestra el preset por categorías y lo aplica sólo con confirmación explícita', async () => {
    onboardingState.currentStep = 3;
    apiPostMock.mockResolvedValue({
      data: {
        application: {
          id: 'application_1',
          presetId: 'barberia-v1',
          presetVersion: 1,
          accountId: 'account_1',
          confirmedByUserId: 'owner_1',
          confirmedAt: '2026-07-27T12:00:00.000Z',
        },
        created: [],
        existing: [],
        skipped: [],
        counts: { created: 6, existing: 0, skipped: 0 },
      },
    });

    render(
      <MemoryRouter>
        <OnboardingPage />
      </MemoryRouter>,
    );

    expect(screen.getByText('Prepará tu configuración inicial')).toBeTruthy();
    expect(screen.getByText('Cortes')).toBeTruthy();
    expect(screen.getByText('Corte clásico')).toBeTruthy();
    expect(screen.getAllByText('30 min · Sin precio').length).toBeGreaterThan(0);

    fireEvent.click(screen.getByRole('button', { name: 'Agregar servicios sugeridos' }));

    await waitFor(() => expect(apiPostMock).toHaveBeenCalledWith('/servicios/presets/aplicar', {
      presetId: 'barberia-v1',
      presetVersion: 1,
      confirmed: true,
    }));
    expect(await screen.findByText('Servicios procesados correctamente')).toBeTruthy();
    expect(screen.getByText('6 creados · 0 ya existentes · 0 omitidos por coincidencia')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Continuar' })).toBeTruthy();
  });

  it('permite omitir el preset sin llamar a la API ni omitir todo el onboarding', () => {
    onboardingState.currentStep = 3;

    render(
      <MemoryRouter>
        <OnboardingPage />
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Omitir por ahora' }));

    expect(onboardingState.setCurrentStep).toHaveBeenCalledWith(4);
    expect(onboardingState.markSkipped).not.toHaveBeenCalled();
    expect(apiPostMock).not.toHaveBeenCalled();
  });

  it('usa terminología genérica para consulta y evita copy barber-céntrica', () => {
    onboardingState.currentStep = 4;
    authState.account = {
      plan: 'INITIAL',
      effectivePlan: 'PROFESSIONAL',
      productProfile: {
        terminology: {
          customer: { singular: 'Paciente', plural: 'Pacientes' },
          professional: { singular: 'Profesional', plural: 'Profesionales' },
          appointment: { singular: 'Consulta', plural: 'Consultas' },
          service: { singular: 'Prestación', plural: 'Prestaciones' },
          sale: { singular: 'Cobro', plural: 'Cobros' },
          cash: { singular: 'Caja', plural: 'Caja' },
          bookingRequest: { singular: 'Solicitud de consulta', plural: 'Solicitudes de consulta' },
          agenda: { label: 'Agenda' },
        },
        specialty: {
          id: 'specialty_2',
          slug: 'kinesiologia',
          name: 'Kinesiología',
          area: { id: 'area_2', slug: 'salud', name: 'Salud' },
        },
      },
    } as any;

    render(
      <MemoryRouter>
        <OnboardingPage />
      </MemoryRouter>,
    );

    expect(screen.getByText('Sumá tu primer profesional y revisá tus prestaciones')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'common.actions.skipForNow' })).toBeTruthy();
    expect(screen.queryByText('Barbero')).toBeNull();
  });

  it('muestra en el encabezado la especialidad persistida de la cuenta', () => {
    onboardingState.currentStep = 1;
    authState.account = {
      plan: 'INITIAL',
      effectivePlan: 'PROFESSIONAL',
      productProfile: {
        terminology: {
          customer: { singular: 'Cliente', plural: 'Clientes' },
          professional: { singular: 'Profesional', plural: 'Profesionales' },
          appointment: { singular: 'Turno', plural: 'Turnos' },
          service: { singular: 'Servicio', plural: 'Servicios' },
          sale: { singular: 'Venta', plural: 'Ventas' },
          cash: { singular: 'Caja', plural: 'Caja' },
          bookingRequest: { singular: 'Solicitud de turno', plural: 'Solicitudes de turno' },
          agenda: { label: 'Agenda' },
        },
        specialty: {
          id: 'specialty_3',
          slug: 'depilacion-con-cera',
          name: 'Depilación con cera',
          area: { id: 'area_3', slug: 'estetica-y-bienestar', name: 'Estética y bienestar' },
        },
      },
    } as any;

    render(
      <MemoryRouter>
        <OnboardingPage />
      </MemoryRouter>,
    );

    expect(screen.getByRole('heading', { name: 'Prepará tu configuración inicial de Depilación con cera' })).toBeTruthy();
    expect(screen.queryByText('Configura tu barbería inicial')).toBeNull();
  });
});