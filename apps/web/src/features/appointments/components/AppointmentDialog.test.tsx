// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppointmentDialog } from './AppointmentDialog';
import type { AppointmentRecord } from '../hooks/useAppointmentsBoard';

const { pushToastMock } = vi.hoisted(() => ({
  pushToastMock: vi.fn(),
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
        onCreateCliente={vi.fn()}
        onCreateServicio={vi.fn()}
      />,
    );

    expect((screen.getByLabelText('Cliente') as HTMLSelectElement).value).toBe('cliente_1');
    expect((screen.getByLabelText('Servicio') as HTMLSelectElement).value).toBe('servicio_1');
    expect(screen.getByRole('option', { name: 'Josefina Moreno Bolo' })).toBeTruthy();
    expect(screen.getByRole('option', { name: 'Corte y lavado' })).toBeTruthy();
  });

  it('usa callbacks de navegacion para crear cliente y servicio sin mostrar formularios inline', () => {
    const onCreateCliente = vi.fn();
    const onCreateServicio = vi.fn();

    render(
      <AppointmentDialog
        open
        turno={null}
        preset={{ fecha: '2026-06-02', horaInicio: '09:00', horaFin: '09:30', barberoId: 'barbero_1' }}
        initialClienteId="cliente_1"
        initialServicioId="servicio_1"
        clientes={[turnoFixture.cliente]}
        servicios={[turnoFixture.servicio]}
        barberos={[{ ...turnoFixture.barbero, serviceIds: ['servicio_1'] }]}
        onClose={vi.fn()}
        onSave={vi.fn()}
        onMarkAtendido={vi.fn()}
        onOpenFacturador={vi.fn()}
        onChangeEstado={vi.fn()}
        onCreateCliente={onCreateCliente}
        onCreateServicio={onCreateServicio}
      />,
    );

    expect(screen.queryByRole('button', { name: 'Guardar cliente' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Guardar servicio' })).toBeNull();
    expect(screen.queryByText('Crear cliente rápido')).toBeNull();
    expect(screen.queryByText('Crear servicio rápido')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Crear cliente' }));
    expect(onCreateCliente).toHaveBeenCalledWith({
      fecha: '2026-06-02',
      horaInicio: '09:00',
      horaFin: '09:30',
      barberoId: 'barbero_1',
      servicioId: 'servicio_1',
    });

    fireEvent.click(screen.getByRole('button', { name: 'Crear servicio' }));
    expect(onCreateServicio).toHaveBeenCalledWith({
      fecha: '2026-06-02',
      horaInicio: '09:00',
      horaFin: '09:30',
      barberoId: 'barbero_1',
      clienteId: 'cliente_1',
    });
  });

  it('preselecciona cliente y servicio devueltos al reabrir el modal y recalcula la duracion', async () => {
    render(
      <AppointmentDialog
        open
        turno={null}
        preset={{ fecha: '2026-06-02', horaInicio: '09:00', horaFin: '09:30', barberoId: 'barbero_1' }}
        initialClienteId="cliente_2"
        initialServicioId="servicio_2"
        clientes={[
          turnoFixture.cliente,
          {
            id: 'cliente_2',
            nombre: 'Ana',
            apellido: 'Gomez',
            telefono: '2914001122',
            email: 'ana@example.com',
          },
        ]}
        servicios={[
          turnoFixture.servicio,
          {
            id: 'servicio_2',
            nombre: 'Corte premium',
            precio: 30000,
            duracionMinutos: 60,
          },
        ]}
        barberos={[{ ...turnoFixture.barbero, serviceIds: [] }]}
        onClose={vi.fn()}
        onSave={vi.fn()}
        onMarkAtendido={vi.fn()}
        onOpenFacturador={vi.fn()}
        onChangeEstado={vi.fn()}
        onCreateCliente={vi.fn()}
        onCreateServicio={vi.fn()}
      />,
    );

    await waitFor(() => expect((screen.getByLabelText('Cliente') as HTMLSelectElement).value).toBe('cliente_2'));
    await waitFor(() => expect((screen.getByLabelText('Servicio') as HTMLSelectElement).value).toBe('servicio_2'));
    expect((screen.getByLabelText('Hora desde') as HTMLInputElement).value).toBe('09:00');
    expect((screen.getByLabelText('Hora hasta') as HTMLInputElement).value).toBe('10:00');
    expect(screen.getByText('$ 30000')).toBeTruthy();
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
        onCreateCliente={vi.fn()}
        onCreateServicio={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Guardar' }));

    expect(screen.getByText('Seleccioná un cliente.')).toBeTruthy();
    expect(screen.getByText('Seleccioná un servicio.')).toBeTruthy();
  });
});
