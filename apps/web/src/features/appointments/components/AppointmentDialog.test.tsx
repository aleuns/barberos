// @vitest-environment jsdom

import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AppointmentDialog } from './AppointmentDialog';
import type { AppointmentRecord } from '../hooks/useAppointmentsBoard';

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
});