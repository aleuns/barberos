// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ServiciosPage } from './ServiciosPage';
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

describe('ServiciosPage return flow', () => {
  beforeEach(() => {
    getMock.mockReset();
    postMock.mockReset();
    navigateMock.mockReset();
    getMock.mockResolvedValue({ data: [] });
  });

  afterEach(() => {
    cleanup();
  });

  it('abre el formulario con openForm y vuelve a Turnos con el servicio creado', async () => {
    postMock.mockResolvedValueOnce({ data: { id: 'servicio_9' } });

    render(
      <MemoryRouter initialEntries={['/app/servicios?returnTo=turnos&openForm=1&appointmentDate=2026-06-04&appointmentStart=12:00&appointmentEnd=12:30&appointmentBarberId=barbero_1&selectedClientId=cliente_1']}>
        <ServiciosPage />
      </MemoryRouter>,
    );

    expect(await screen.findByText('Nuevo registro')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Nombre'), { target: { value: 'Corte premium' } });
    fireEvent.change(screen.getByLabelText('Categoría'), { target: { value: 'Cabello' } });
    fireEvent.change(screen.getByLabelText('Duración'), { target: { value: '60' } });
    fireEvent.change(screen.getByLabelText('Precio'), { target: { value: '30000' } });
    fireEvent.click(screen.getByRole('button', { name: 'Guardar' }));

    await waitFor(() => expect(postMock).toHaveBeenCalledWith('/servicios', {
      nombre: 'Corte premium',
      categoria: 'Cabello',
      duracionMinutos: 60,
      precio: 30000,
    }));

    expect(navigateMock).toHaveBeenCalledWith(buildTurnosReturnUrl({
      createdServiceId: 'servicio_9',
      context: {
        fecha: '2026-06-04',
        horaInicio: '12:00',
        horaFin: '12:30',
        barberoId: 'barbero_1',
        selectedClientId: 'cliente_1',
      },
    }));
  });

  it('vuelve a Turnos al cancelar cuando viene desde el modal', async () => {
    render(
      <MemoryRouter initialEntries={['/app/servicios?returnTo=turnos&openForm=1&appointmentDate=2026-06-04&appointmentStart=12:00&appointmentEnd=12:30&appointmentBarberId=barbero_1&selectedClientId=cliente_1']}>
        <ServiciosPage />
      </MemoryRouter>,
    );

    expect(await screen.findByText('Nuevo registro')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }));

    expect(navigateMock).toHaveBeenCalledWith(buildTurnosReturnUrl({
      context: {
        fecha: '2026-06-04',
        horaInicio: '12:00',
        horaFin: '12:30',
        barberoId: 'barbero_1',
        selectedClientId: 'cliente_1',
      },
    }));
  });
});
