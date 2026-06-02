// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppointmentDialog } from './AppointmentDialog';
import type { AppointmentRecord } from '../hooks/useAppointmentsBoard';

const { postMock, pushToastMock } = vi.hoisted(() => ({
  postMock: vi.fn(),
  pushToastMock: vi.fn(),
}));

vi.mock('../../../lib/api', () => ({
  api: {
    post: (...args: unknown[]) => postMock(...args),
  },
}));

vi.mock('../../../lib/notifications', () => ({
  useNotifications: () => ({
    pushToast: (...args: unknown[]) => pushToastMock(...args),
  }),
}));

vi.mock('../../barbers/components/BarberAvatar', () => ({
  BarberAvatar: () => <div data-testid="barber-avatar" />,
}));

const turnoFixture: AppointmentRecord = {
  id: 'turno_1',
  fecha: '2026-06-01T09:00:00.000Z',
  horaInicio: '09:00',
  horaFin: '09:30',
  estado: 'CONFIRMADO',
  estadoAtencion: 'PENDIENTE',
  precioEstimado: 20000,
  precioFinal: 22000,
  observaciones: 'Cliente frecuente',
  cliente: {
    id: 'cliente_1',
    nombre: 'Josefina',
    apellido: 'Moreno Bolo',
    telefono: '2914239603',
    email: null,
  },
  barbero: {
    id: 'barbero_1',
    nombre: 'Loreley',
    apellido: 'Bolo',
    telefono: '2914239604',
    email: null,
    fotoUrl: null,
    colorCalendario: '#000000',
    porcentajeComision: 50,
    serviceIds: [],
    availability: [],
  },
  servicio: {
    id: 'servicio_1',
    nombre: 'Corte y lavado',
    precio: 22000,
    duracionMinutos: 30,
  },
  movimientoCaja: null,
};

describe('AppointmentDialog', () => {
  beforeEach(() => {
    postMock.mockReset();
    pushToastMock.mockReset();
  });

  afterEach(() => {
    cleanup();
  });

  it('mantiene visibles el cliente y el servicio asignados al editar aunque las listas estén vacías', () => {
    render(
      <AppointmentDialog
        open
        turno={turnoFixture}
        preset={null}
        clientes={[]}
        servicios={[]}
        barberos={[]}
        onClose={vi.fn()}
        onSave={vi.fn()}
        onMarkAtendido={vi.fn()}
        onOpenFacturador={vi.fn()}
        onChangeEstado={vi.fn()}
      />,
    );

    expect((screen.getByLabelText('Cliente') as HTMLSelectElement).value).toBe('cliente_1');
    expect((screen.getByLabelText('Servicio') as HTMLSelectElement).value).toBe('servicio_1');
    expect(screen.getByRole('option', { name: 'Josefina Moreno Bolo' })).toBeTruthy();
    expect(screen.getByRole('option', { name: 'Corte y lavado' })).toBeTruthy();
  });

  it('muestra alta rápida de cliente cuando no hay clientes y selecciona el creado preservando el resto del formulario', async () => {
    postMock.mockResolvedValueOnce({
      data: {
        id: 'cliente_2',
        nombre: 'Ana',
        apellido: 'Gomez',
        telefono: '2914001122',
        email: 'ana@example.com',
      },
    });

    render(
      <AppointmentDialog
        open
        turno={null}
        preset={{ fecha: '2026-06-02', horaInicio: '09:00', horaFin: '09:30', barberoId: 'barbero_1' }}
        clientes={[]}
        servicios={[turnoFixture.servicio]}
        barberos={[{ ...turnoFixture.barbero, serviceIds: ['servicio_1'] }]}
        onClose={vi.fn()}
        onSave={vi.fn()}
        onMarkAtendido={vi.fn()}
        onOpenFacturador={vi.fn()}
        onChangeEstado={vi.fn()}
      />,
    );

    expect(screen.getByText('Sin clientes todavía. Creá uno para agendar este turno.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Crear cliente' }));
    fireEvent.change(screen.getByLabelText('Nombre'), { target: { value: 'Ana' } });
    fireEvent.change(screen.getByLabelText('Apellido'), { target: { value: 'Gomez' } });
    fireEvent.change(screen.getByLabelText('Teléfono'), { target: { value: '2914001122' } });
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'ana@example.com' } });
    fireEvent.click(screen.getByRole('button', { name: 'Guardar cliente' }));

    await waitFor(() => expect(postMock).toHaveBeenCalledWith('/clientes', {
      nombre: 'Ana',
      apellido: 'Gomez',
      telefono: '2914001122',
      email: 'ana@example.com',
    }));

    await waitFor(() => expect((screen.getByLabelText('Cliente') as HTMLSelectElement).value).toBe('cliente_2'));
    expect(pushToastMock).toHaveBeenCalledWith({
      severity: 'success',
      title: 'Cliente creado',
      message: 'Ana Gomez quedó seleccionado para el turno.',
    });
    expect((screen.getByLabelText('Fecha') as HTMLInputElement).value).toBe('2026-06-02');
    expect((screen.getByLabelText('Hora desde') as HTMLInputElement).value).toBe('09:00');
    expect((screen.getByLabelText('Hora hasta') as HTMLInputElement).value).toBe('09:30');
    expect((screen.getByLabelText('Servicio') as HTMLSelectElement).value).toBe('');
  });

  it('muestra error al fallar cliente rápido y conserva los datos del turno', async () => {
    postMock.mockRejectedValueOnce(new Error('fallo cliente'));

    render(
      <AppointmentDialog
        open
        turno={null}
        preset={{ fecha: '2026-06-02', horaInicio: '10:00', horaFin: '10:30', barberoId: 'barbero_1' }}
        clientes={[]}
        servicios={[turnoFixture.servicio]}
        barberos={[{ ...turnoFixture.barbero, serviceIds: ['servicio_1'] }]}
        onClose={vi.fn()}
        onSave={vi.fn()}
        onMarkAtendido={vi.fn()}
        onOpenFacturador={vi.fn()}
        onChangeEstado={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Crear cliente' }));
    fireEvent.change(screen.getByLabelText('Nombre'), { target: { value: 'Ana' } });
    fireEvent.change(screen.getByLabelText('Apellido'), { target: { value: 'Gomez' } });
    fireEvent.change(screen.getByLabelText('Teléfono'), { target: { value: '2914001122' } });
    fireEvent.click(screen.getByRole('button', { name: 'Guardar cliente' }));

    await waitFor(() => expect(screen.getByText('fallo cliente')).toBeTruthy());
    expect(pushToastMock).toHaveBeenCalledWith({ severity: 'error', title: 'No se pudo crear el cliente', message: 'fallo cliente' });
    expect((screen.getByLabelText('Fecha') as HTMLInputElement).value).toBe('2026-06-02');
    expect((screen.getByLabelText('Hora desde') as HTMLInputElement).value).toBe('10:00');
    expect((screen.getByLabelText('Hora hasta') as HTMLInputElement).value).toBe('10:30');
  });

  it('muestra alta rápida de servicio cuando no hay servicios y selecciona el creado recalculando duración', async () => {
    postMock.mockResolvedValueOnce({
      data: {
        id: 'servicio_2',
        nombre: 'Corte premium',
        categoria: 'Cabello',
        duracionMinutos: 60,
        precio: 30000,
      },
    });

    render(
      <AppointmentDialog
        open
        turno={null}
        preset={{ fecha: '2026-06-02', horaInicio: '09:00', horaFin: '09:30', barberoId: 'barbero_1' }}
        clientes={[turnoFixture.cliente]}
        servicios={[]}
        barberos={[{ ...turnoFixture.barbero, serviceIds: [] }]}
        onClose={vi.fn()}
        onSave={vi.fn()}
        onMarkAtendido={vi.fn()}
        onOpenFacturador={vi.fn()}
        onChangeEstado={vi.fn()}
      />,
    );

    expect(screen.getByText('Sin servicios todavía. Creá uno para usarlo en este turno.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Crear servicio' }));
    fireEvent.change(screen.getByLabelText('Nombre'), { target: { value: 'Corte premium' } });
    fireEvent.change(screen.getByLabelText('Categoría'), { target: { value: 'Cabello' } });
    fireEvent.change(screen.getByLabelText('Duración (min)'), { target: { value: '60' } });
    fireEvent.change(screen.getByLabelText('Precio'), { target: { value: '30000' } });
    fireEvent.click(screen.getByRole('button', { name: 'Guardar servicio' }));

    await waitFor(() => expect(postMock).toHaveBeenCalledWith('/servicios', {
      nombre: 'Corte premium',
      categoria: 'Cabello',
      duracionMinutos: 60,
      precio: 30000,
    }));

    await waitFor(() => expect((screen.getByLabelText('Servicio') as HTMLSelectElement).value).toBe('servicio_2'));
    expect(pushToastMock).toHaveBeenCalledWith({
      severity: 'success',
      title: 'Servicio creado',
      message: 'Corte premium quedó seleccionado y actualizó la duración del turno.',
    });
    expect((screen.getByLabelText('Hora desde') as HTMLInputElement).value).toBe('09:00');
    expect((screen.getByLabelText('Hora hasta') as HTMLInputElement).value).toBe('10:00');
    expect(screen.getByText('$ 30000')).toBeTruthy();
  });

  it('muestra error al fallar servicio rápido y conserva los datos del turno', async () => {
    postMock.mockRejectedValueOnce(new Error('fallo servicio'));

    render(
      <AppointmentDialog
        open
        turno={null}
        preset={{ fecha: '2026-06-02', horaInicio: '11:00', horaFin: '11:30', barberoId: 'barbero_1' }}
        clientes={[turnoFixture.cliente]}
        servicios={[]}
        barberos={[{ ...turnoFixture.barbero, serviceIds: [] }]}
        onClose={vi.fn()}
        onSave={vi.fn()}
        onMarkAtendido={vi.fn()}
        onOpenFacturador={vi.fn()}
        onChangeEstado={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Crear servicio' }));
    fireEvent.change(screen.getByLabelText('Nombre'), { target: { value: 'Corte premium' } });
    fireEvent.change(screen.getByLabelText('Categoría'), { target: { value: 'Cabello' } });
    fireEvent.change(screen.getByLabelText('Duración (min)'), { target: { value: '60' } });
    fireEvent.change(screen.getByLabelText('Precio'), { target: { value: '30000' } });
    fireEvent.click(screen.getByRole('button', { name: 'Guardar servicio' }));

    await waitFor(() => expect(screen.getByText('fallo servicio')).toBeTruthy());
    expect(pushToastMock).toHaveBeenCalledWith({ severity: 'error', title: 'No se pudo crear el servicio', message: 'fallo servicio' });
    expect((screen.getByLabelText('Fecha') as HTMLInputElement).value).toBe('2026-06-02');
    expect((screen.getByLabelText('Hora desde') as HTMLInputElement).value).toBe('11:00');
    expect((screen.getByLabelText('Hora hasta') as HTMLInputElement).value).toBe('11:30');
  });

  it('muestra errores inline si intenta guardar sin cliente y sin servicio', async () => {
    render(
      <AppointmentDialog
        open
        turno={null}
        preset={{ fecha: '2026-06-02', horaInicio: '11:00', horaFin: '11:30', barberoId: 'barbero_1' }}
        clientes={[]}
        servicios={[]}
        barberos={[{ ...turnoFixture.barbero, serviceIds: [] }]}
        onClose={vi.fn()}
        onSave={vi.fn()}
        onMarkAtendido={vi.fn()}
        onOpenFacturador={vi.fn()}
        onChangeEstado={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Guardar' }));

    expect(screen.getByText('Seleccioná un cliente.')).toBeTruthy();
    expect(screen.getByText('Seleccioná un servicio.')).toBeTruthy();
  });

  it('no muestra el texto rápido en los CTA de creación', () => {
    render(
      <AppointmentDialog
        open
        turno={null}
        preset={{ fecha: '2026-06-02', horaInicio: '09:00', horaFin: '09:30', barberoId: 'barbero_1' }}
        clientes={[]}
        servicios={[]}
        barberos={[{ ...turnoFixture.barbero, serviceIds: [] }]}
        onClose={vi.fn()}
        onSave={vi.fn()}
        onMarkAtendido={vi.fn()}
        onOpenFacturador={vi.fn()}
        onChangeEstado={vi.fn()}
      />,
    );

    expect(screen.queryByText('Crear cliente rápido')).toBeNull();
    expect(screen.queryByText('Crear servicio rápido')).toBeNull();
    expect(screen.getByRole('button', { name: 'Crear cliente' }).textContent).toBe('+ Nuevo');
    expect(screen.getByRole('button', { name: 'Crear servicio' }).textContent).toBe('+ Nuevo');
  });
});
