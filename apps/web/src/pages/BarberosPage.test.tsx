// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BarberosPage } from './BarberosPage';

const { getMock, putMock, postMock, deleteMock } = vi.hoisted(() => ({
  getMock: vi.fn(),
  putMock: vi.fn(),
  postMock: vi.fn(),
  deleteMock: vi.fn(),
}));

vi.mock('../lib/api', () => ({
  api: {
    get: (...args: unknown[]) => getMock(...args),
    put: (...args: unknown[]) => putMock(...args),
    post: (...args: unknown[]) => postMock(...args),
    delete: (...args: unknown[]) => deleteMock(...args),
  },
}));

vi.mock('../lib/auth', () => ({
  useAuth: () => ({
    sucursales: [{ id: 'sucursal-1', nombre: 'Sucursal Principal', activa: true }],
    activeSucursalId: 'sucursal-1',
    account: { id: 'account-1', canConfigureLanding: true },
    user: { platformRole: 'USER' },
  }),
}));

vi.mock('../shared/i18n/i18n', () => ({
  useI18n: () => ({
    t: (value: string) => value,
  }),
}));

vi.mock('../shared/hooks/useIsMobileLayout', () => ({
  useIsMobileLayout: () => false,
}));

vi.mock('../shared/mobile/MobileOperationalChromeContext', () => ({
  useMobileOperationalChrome: vi.fn(),
}));

vi.mock('../components/DismissibleErrorNotice', () => ({
  DismissibleErrorNotice: ({ error }: { error: { message: string } }) => <div>{error.message}</div>,
}));

vi.mock('../components/ProfilePhotoUploader', () => ({
  ProfilePhotoUploader: () => <div>Photo uploader</div>,
}));

vi.mock('../features/barbers/components/BarberAvatar', () => ({
  BarberAvatar: ({ nombre, apellido }: { nombre: string; apellido: string }) => <div>{nombre} {apellido}</div>,
}));

describe('BarberosPage', () => {
  beforeEach(() => {
    getMock.mockReset();
    putMock.mockReset();
    postMock.mockReset();
    deleteMock.mockReset();

    getMock.mockImplementation(async (url: string) => {
      if (url === '/barberos') {
        return {
          data: [{
            id: 'barbero-1',
            nombre: 'Norma',
            apellido: 'Perez',
            telefono: '5491122334455',
            email: 'norma@example.com',
            colorCalendario: '#a95d2d',
            porcentajeComision: 40,
            publicRole: 'Colorista',
            bioShort: 'Especialista en cortes.',
            observaciones: null,
            accessStatus: 'NO_ACCESS',
            pendingInvitation: null,
            serviceIds: ['servicio-1'],
            availability: [{ dayOfWeek: 1, startTime: '09:00', endTime: '18:00' }],
          }],
        };
      }

      if (url === '/servicios') {
        return {
          data: [{
            id: 'servicio-1',
            nombre: 'Corte',
            categoria: 'Cabello',
            duracionMinutos: 45,
            precio: 12000,
          }],
        };
      }

      if (url === '/landing-config') {
        throw new Error('landing unavailable');
      }

      if (url === '/account/users') {
        return { data: { items: [] } };
      }

      throw new Error(`Unexpected GET ${url}`);
    });
  });

  afterEach(() => {
    cleanup();
  });

  it('mantiene editable servicios y agenda cuando la landing no está inicializada', async () => {
    render(
      <MemoryRouter>
        <BarberosPage />
      </MemoryRouter>,
    );

    await waitFor(() => expect(screen.getByRole('heading', { name: 'Norma Perez' })).toBeTruthy());
    fireEvent.click(screen.getByRole('button', { name: 'Servicios' }));

    await waitFor(() => expect(screen.getByRole('button', { name: 'Guardar servicios' })).toBeTruthy());
    expect(screen.getByRole('button', { name: 'Guardar servicios' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Guardar agenda' })).toBeTruthy();
    expect(screen.getByText('La configuración pública de landing no está disponible para esta cuenta o todavía no fue habilitada.')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Inicializar landing pública' }).getAttribute('href')).toBe('/app/configuracion/landing');
  });
});