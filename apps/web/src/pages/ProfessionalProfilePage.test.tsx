// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ProfessionalProfilePage } from './ProfessionalProfilePage';

const { apiGetMock, apiPostMock, apiPutMock, apiDeleteMock, authState } = vi.hoisted(() => ({
  apiGetMock: vi.fn(),
  apiPostMock: vi.fn(),
  apiPutMock: vi.fn(),
  apiDeleteMock: vi.fn(),
  authState: {
    user: {
      nombre: 'Lucia',
      apellido: 'Barber',
      email: 'lucia@example.com',
    },
    barberias: [{ id: 'barberia_1', nombre: 'Barberia Centro', rol: 'BARBERO', activa: true }],
    activeBarberiaId: 'barberia_1',
    sucursales: [{ id: 'sucursal_1', nombre: 'Sucursal Centro', activa: true }],
    activeSucursalId: 'sucursal_1',
    effectiveRole: 'BARBERO',
  },
}));

vi.mock('../lib/api', () => ({
  api: {
    get: (...args: unknown[]) => apiGetMock(...args),
    post: (...args: unknown[]) => apiPostMock(...args),
    put: (...args: unknown[]) => apiPutMock(...args),
    delete: (...args: unknown[]) => apiDeleteMock(...args),
  },
}));

vi.mock('../lib/auth', () => ({
  useAuth: () => authState,
}));

vi.mock('../features/barbers/components/BarberAvatar', () => ({
  BarberAvatar: ({ nombre, apellido }: { nombre: string; apellido: string }) => <div>{`${nombre} ${apellido}`}</div>,
}));

vi.mock('../components/ImageCropDialog', () => ({
  ImageCropDialog: () => null,
}));

describe('ProfessionalProfilePage', () => {
  beforeEach(() => {
    apiGetMock.mockReset();
    apiPostMock.mockReset();
    apiPutMock.mockReset();
    apiDeleteMock.mockReset();

    apiGetMock
      .mockResolvedValueOnce({
        data: {
          id: 'barbero_1',
          nombre: 'Lucia',
          apellido: 'Barber',
          email: 'perfil@example.com',
          telefono: '5491100000000',
          publicRole: 'Colorista',
          bioShort: 'Perfil profesional',
          especialidades: 'Color, cortes y barba',
          instagramUrl: 'https://instagram.com/lucia',
          facebookUrl: '',
          tiktokUrl: '',
          fotoUrl: null,
          fotoUpdatedAt: null,
          porcentajeComision: 35,
          serviceIds: ['servicio_1', 'servicio_2'],
        },
      })
      .mockResolvedValueOnce({
        data: {
          email: 'lucia@example.com',
          emailVerified: true,
          emailVerifiedAt: '2026-06-01T10:00:00.000Z',
          phone: '5491199998888',
          phoneVerified: false,
          phoneVerifiedAt: null,
          phoneVerificationRequestedAt: null,
          phoneVerificationPending: false,
          phoneVerificationStatus: 'UNVERIFIED',
          phoneVerificationExpiresAt: null,
          phoneVerificationCooldownUntil: null,
          phoneVerificationAttemptsRemaining: 5,
          phoneVerificationMaxAttempts: 5,
        },
      });
  });

  afterEach(() => {
    cleanup();
  });

  it('carga el perfil profesional y permite alternar a la vista de seguridad', async () => {
    render(
      <MemoryRouter>
        <ProfessionalProfilePage />
      </MemoryRouter>,
    );

    await waitFor(() => expect(apiGetMock).toHaveBeenNthCalledWith(1, '/me/professional-profile'));
    expect(apiGetMock).toHaveBeenNthCalledWith(2, '/auth/security');
    expect(screen.getByRole('heading', { name: 'Tu presencia profesional y tu seguridad' })).toBeTruthy();
    expect(screen.getByDisplayValue('Lucia')).toBeTruthy();
    expect(screen.getByText('Servicios asignados')).toBeTruthy();
    expect(screen.getByText('2')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Seguridad' }));

    expect(screen.getByText('Validaciones de acceso')).toBeTruthy();
    expect(screen.getAllByText('Correo validado')).toHaveLength(2);
    expect(screen.getAllByText('Teléfono para validar').length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText('5491100000000')).toBeTruthy();
    expect(screen.queryByDisplayValue('5491199998888')).toBeNull();
  });

  it('guarda el perfil y usa el teléfono profesional actualizado para iniciar la validación', async () => {
    apiPutMock.mockResolvedValue({
      data: {
        id: 'barbero_1',
        nombre: 'Lucia actualizada',
        apellido: 'Barber',
        email: 'perfil@example.com',
        telefono: '5491177776666',
        publicRole: 'Colorista',
        bioShort: 'Perfil profesional',
        especialidades: 'Color, cortes y barba',
        instagramUrl: 'https://instagram.com/lucia',
        facebookUrl: null,
        tiktokUrl: null,
        fotoUrl: null,
        fotoUpdatedAt: null,
        porcentajeComision: 35,
        serviceIds: ['servicio_1', 'servicio_2'],
      },
    });

    apiPostMock.mockResolvedValue({
      data: {
        security: {
          email: 'lucia@example.com',
          emailVerified: true,
          emailVerifiedAt: '2026-06-01T10:00:00.000Z',
          phone: '5491177776666',
          phoneVerified: false,
          phoneVerifiedAt: null,
          phoneVerificationRequestedAt: '2026-06-03T10:00:00.000Z',
          phoneVerificationPending: true,
          phoneVerificationStatus: 'PENDING',
          phoneVerificationExpiresAt: '2026-06-03T10:10:00.000Z',
          phoneVerificationCooldownUntil: '2026-06-03T10:01:00.000Z',
          phoneVerificationAttemptsRemaining: 5,
          phoneVerificationMaxAttempts: 5,
        },
        deliveryAvailable: false,
      },
    });

    render(
      <MemoryRouter>
        <ProfessionalProfilePage />
      </MemoryRouter>,
    );

    await waitFor(() => expect(apiGetMock).toHaveBeenCalledTimes(2));

    fireEvent.change(screen.getByDisplayValue('Lucia'), { target: { value: 'Lucia actualizada' } });
    fireEvent.click(screen.getByRole('button', { name: 'Guardar perfil profesional' }));

    await waitFor(() => expect(apiPutMock).toHaveBeenCalledWith('/me/professional-profile', expect.objectContaining({ nombre: 'Lucia actualizada' })));
    expect(screen.getByText('Guardamos tus datos profesionales para esta barbería.')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Seguridad' }));
    expect(screen.getByText('5491177776666')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Solicitar validación de móvil' }));

    await waitFor(() => expect(apiPostMock).toHaveBeenCalledWith('/me/phone-verification/start', { phone: '5491177776666' }));
    expect(screen.getByText('Código pendiente')).toBeTruthy();
  });

  it('muestra un mensaje claro si falta teléfono profesional antes de validar', async () => {
    apiGetMock.mockReset();
    apiGetMock
      .mockResolvedValueOnce({
        data: {
          id: 'barbero_1',
          nombre: 'Lucia',
          apellido: 'Barber',
          email: 'perfil@example.com',
          telefono: '',
          publicRole: 'Colorista',
          bioShort: 'Perfil profesional',
          especialidades: 'Color, cortes y barba',
          instagramUrl: 'https://instagram.com/lucia',
          facebookUrl: '',
          tiktokUrl: '',
          fotoUrl: null,
          fotoUpdatedAt: null,
          porcentajeComision: 35,
          serviceIds: ['servicio_1', 'servicio_2'],
        },
      })
      .mockResolvedValueOnce({
        data: {
          email: 'lucia@example.com',
          emailVerified: true,
          emailVerifiedAt: '2026-06-01T10:00:00.000Z',
          phone: null,
          phoneVerified: false,
          phoneVerifiedAt: null,
          phoneVerificationRequestedAt: null,
          phoneVerificationPending: false,
          phoneVerificationStatus: 'UNVERIFIED',
          phoneVerificationExpiresAt: null,
          phoneVerificationCooldownUntil: null,
          phoneVerificationAttemptsRemaining: 5,
          phoneVerificationMaxAttempts: 5,
        },
      });

    render(
      <MemoryRouter>
        <ProfessionalProfilePage />
      </MemoryRouter>,
    );

    await waitFor(() => expect(apiGetMock).toHaveBeenCalledTimes(2));

    fireEvent.click(screen.getByRole('button', { name: 'Seguridad' }));
    fireEvent.click(screen.getByRole('button', { name: 'Solicitar validación de móvil' }));

    expect(screen.getByText('Agregá un teléfono profesional antes de iniciar la validación.')).toBeTruthy();
    expect(apiPostMock).not.toHaveBeenCalled();
  });

  it('permite volver a datos profesionales desde seguridad para editar el teléfono', async () => {
    render(
      <MemoryRouter>
        <ProfessionalProfilePage />
      </MemoryRouter>,
    );

    await waitFor(() => expect(apiGetMock).toHaveBeenCalledTimes(2));

    fireEvent.click(screen.getByRole('button', { name: 'Seguridad' }));
    fireEvent.click(screen.getByRole('button', { name: 'Editar teléfono' }));

    expect(screen.getByDisplayValue('5491100000000')).toBeTruthy();
    expect(screen.getByText('Tu perfil visible y de contacto')).toBeTruthy();
  });

  it('mantiene disponible la vista de seguridad aunque el perfil profesional no exista', async () => {
    apiGetMock.mockReset();
    apiGetMock
      .mockRejectedValueOnce({ response: { status: 404, data: { message: 'No encontramos un perfil profesional activo para esta barbería.' } } })
      .mockResolvedValueOnce({
        data: {
          email: 'lucia@example.com',
          emailVerified: true,
          emailVerifiedAt: '2026-06-01T10:00:00.000Z',
          phone: '5491199998888',
          phoneVerified: false,
          phoneVerifiedAt: null,
          phoneVerificationRequestedAt: null,
          phoneVerificationPending: false,
          phoneVerificationStatus: 'UNVERIFIED',
          phoneVerificationExpiresAt: null,
          phoneVerificationCooldownUntil: null,
          phoneVerificationAttemptsRemaining: 5,
          phoneVerificationMaxAttempts: 5,
        },
      });

    render(
      <MemoryRouter>
        <ProfessionalProfilePage />
      </MemoryRouter>,
    );

    await waitFor(() => expect(apiGetMock).toHaveBeenCalledTimes(2));

    expect(screen.getByText('No encontramos un perfil profesional activo para esta barbería.')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Seguridad' }));

    expect(screen.getByText('Validaciones de acceso')).toBeTruthy();
    expect(screen.getByText('5491199998888')).toBeTruthy();
  });
});