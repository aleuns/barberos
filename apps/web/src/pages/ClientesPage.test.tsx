// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ClientesPage } from './ClientesPage';
import { buildTurnosReturnUrl } from '../lib/turnosReturn';

const { getMock, postMock, navigateMock } = vi.hoisted(() => ({
  getMock: vi.fn(),
  postMock: vi.fn(),
  navigateMock: vi.fn(),
}));

vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual<typeof import('react-router-dom')>('react-router-dom');
  return {
    ...actual,
    useNavigate: () => navigateMock,
  };
});

vi.mock('../lib/api', () => ({
  api: {
    get: (...args: unknown[]) => getMock(...args),
    post: (...args: unknown[]) => postMock(...args),
    put: vi.fn(),
    delete: vi.fn(),
  },
}));

vi.mock('../lib/auth', () => ({
  useAuth: () => ({
    sucursales: [{ id: 'sucursal_1', nombre: 'Sucursal Principal', activa: true }],
    activeSucursalId: 'sucursal_1',
    allSucursales: false,
  }),
}));

describe('ClientesPage return flow', () => {
  beforeEach(() => {
    getMock.mockReset();
    postMock.mockReset();
    navigateMock.mockReset();
    getMock.mockImplementation((endpoint: string) => {
      if (endpoint === '/clientes') {
        return Promise.resolve({ data: [] });
      }
      if (endpoint === '/clientes/resumen-comercial') {
        return Promise.resolve({ data: [] });
      }
      return Promise.resolve({ data: [] });
    });
  });

  afterEach(() => {
    cleanup();
  });

  it('abre el formulario con openForm y vuelve a Turnos con el cliente creado', async () => {
    postMock.mockResolvedValueOnce({ data: { id: 'cliente_9' } });

    render(
      <MemoryRouter initialEntries={['/app/clientes?returnTo=turnos&openForm=1&appointmentDate=2026-06-04&appointmentStart=10:00&appointmentEnd=10:30&appointmentBarberId=barbero_1&selectedServiceId=servicio_1']}>
        <ClientesPage />
      </MemoryRouter>,
    );

    expect(await screen.findByText('Nuevo cliente')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Nombre'), { target: { value: 'Ana' } });
    fireEvent.change(screen.getByLabelText('Apellido'), { target: { value: 'Gomez' } });
    fireEvent.change(screen.getByLabelText('Teléfono'), { target: { value: '2914001122' } });
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'ana@example.com' } });
    fireEvent.click(screen.getByRole('button', { name: 'Guardar' }));

    await waitFor(() => expect(postMock).toHaveBeenCalledWith('/clientes', {
      nombre: 'Ana',
      apellido: 'Gomez',
      telefono: '2914001122',
      email: 'ana@example.com',
    }));

    expect(navigateMock).toHaveBeenCalledWith(buildTurnosReturnUrl({
      createdClientId: 'cliente_9',
      context: {
        fecha: '2026-06-04',
        horaInicio: '10:00',
        horaFin: '10:30',
        barberoId: 'barbero_1',
        selectedServiceId: 'servicio_1',
      },
    }));
  });

  it('vuelve a Turnos al cancelar cuando viene desde el modal', async () => {
    render(
      <MemoryRouter initialEntries={['/app/clientes?returnTo=turnos&openForm=1&appointmentDate=2026-06-04&appointmentStart=10:00&appointmentEnd=10:30&appointmentBarberId=barbero_1&selectedServiceId=servicio_1']}>
        <ClientesPage />
      </MemoryRouter>,
    );

    expect(await screen.findByText('Nuevo cliente')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }));

    expect(navigateMock).toHaveBeenCalledWith(buildTurnosReturnUrl({
      context: {
        fecha: '2026-06-04',
        horaInicio: '10:00',
        horaFin: '10:30',
        barberoId: 'barbero_1',
        selectedServiceId: 'servicio_1',
      },
    }));
  });
});
