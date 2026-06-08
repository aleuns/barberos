// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AppointmentsBoard } from './AppointmentsBoard';
import type { AppointmentRecord, BarberRecord } from '../hooks/useAppointmentsBoard';

const barberoFixture: BarberRecord = {
  id: 'barbero_1',
  nombre: 'Josefina',
  apellido: 'Moreno',
  telefono: '2914239603',
  email: null,
  fotoUrl: null,
  colorCalendario: '#000000',
  porcentajeComision: 50,
  serviceIds: ['servicio_1'],
  availability: [{ dayOfWeek: 1, startTime: '08:00', endTime: '20:00' }],
};

function createTurnoFixture(partial?: Partial<AppointmentRecord>): AppointmentRecord {
  return {
    id: 'turno_1',
    fecha: '2026-06-01T09:00:00.000Z',
    horaInicio: '09:00',
    horaFin: '09:30',
    estado: 'CONFIRMADO',
    estadoAtencion: 'PENDIENTE',
    estadoCobro: 'PENDIENTE',
    precioEstimado: 20000,
    precioFinal: null,
    observaciones: null,
    movimientoCajaId: null,
    cliente: {
      id: 'cliente_1',
      nombre: 'Loreley',
      apellido: 'Bolo',
      telefono: '2914000000',
      email: null,
    },
    barbero: barberoFixture,
    servicio: {
      id: 'servicio_1',
      nombre: 'Corte y lavado',
      precio: 20000,
      duracionMinutos: 30,
    },
    movimientoCaja: null,
    ...partial,
  };
}

function getNextDateForDay(dayOfWeek: number) {
  const date = new Date();
  date.setHours(12, 0, 0, 0);
  do {
    date.setDate(date.getDate() + 1);
  } while (date.getDay() !== dayOfWeek);

  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

const nextAvailableDate = getNextDateForDay(1);

describe('AppointmentsBoard', () => {
  afterEach(() => {
    cleanup();
  });

  it('mantiene la creación desde una celda disponible', async () => {
    const onOpenCreate = vi.fn();

    render(
      <AppointmentsBoard
        barberos={[barberoFixture]}
        turnos={[]}
        date={nextAvailableDate}
        loading={false}
        containerRef={{ current: null }}
        onOpenCreate={onOpenCreate}
        onOpenEdit={vi.fn()}
      />,
    );

    const availableCell = screen.getByRole('button', { name: 'Horario disponible a las 18:00. Click para crear turno.' });
    fireEvent.mouseDown(availableCell);
    fireEvent.mouseUp(window);

    await waitFor(() => expect(onOpenCreate).toHaveBeenCalledWith({
      fecha: nextAvailableDate,
      horaInicio: '18:00',
      horaFin: '18:30',
      barberoId: 'barbero_1',
    }));
  });

  it('mantiene la creación por arrastre cuando se selecciona más de un slot', async () => {
    const onOpenCreate = vi.fn();

    render(
      <AppointmentsBoard
        barberos={[barberoFixture]}
        turnos={[]}
        date={nextAvailableDate}
        loading={false}
        containerRef={{ current: null }}
        onOpenCreate={onOpenCreate}
        onOpenEdit={vi.fn()}
      />,
    );

    const startCell = screen.getByRole('button', { name: 'Horario disponible a las 18:00. Click para crear turno.' });
    const endCell = screen.getByRole('button', { name: 'Horario disponible a las 18:15. Click para crear turno.' });

    fireEvent.mouseDown(startCell);
    fireEvent.mouseMove(endCell, { buttons: 1 });
    fireEvent.mouseUp(window);

    await waitFor(() => expect(onOpenCreate).toHaveBeenCalledWith({
      fecha: nextAvailableDate,
      horaInicio: '18:00',
      horaFin: '18:30',
      barberoId: 'barbero_1',
    }));
  });

  it('muestra indicador pendiente y no CTA de crear en una celda ocupada pendiente', () => {
    render(
      <AppointmentsBoard
        barberos={[barberoFixture]}
        turnos={[createTurnoFixture({ estado: 'PENDIENTE' })]}
        date={nextAvailableDate}
        loading={false}
        containerRef={{ current: null }}
        onOpenCreate={vi.fn()}
        onOpenEdit={vi.fn()}
      />,
    );

    expect(screen.getAllByTitle('Solicitud pendiente de aprobación').length).toBeGreaterThan(0);
    expect(screen.queryByRole('button', { name: 'Horario disponible a las 09:00. Click para crear turno.' })).toBeNull();
  });

  it('muestra en agenda el nombre declarado en la solicitud pública como cliente principal', () => {
    render(
      <AppointmentsBoard
        barberos={[barberoFixture]}
        turnos={[createTurnoFixture({
          customerDisplayName: 'Ale',
          linkedCustomerName: 'Rodolfo Moreno',
          cliente: {
            id: 'cliente_1',
            nombre: 'Rodolfo',
            apellido: 'Moreno',
            telefono: '2914000000',
            email: null,
          },
        })]}
        date={nextAvailableDate}
        loading={false}
        containerRef={{ current: null }}
        onOpenCreate={vi.fn()}
        onOpenEdit={vi.fn()}
      />,
    );

    expect(screen.getByText('Ale')).toBeTruthy();
    expect(screen.queryByText('Rodolfo Moreno')).toBeNull();
  });

  it('muestra el turno aprobado con horario confirmado sin restar offset', () => {
    render(
      <AppointmentsBoard
        barberos={[barberoFixture]}
        turnos={[createTurnoFixture({
          horaInicio: '13:45',
          horaFin: '14:15',
          estado: 'CONFIRMADO',
          customerDisplayName: 'Ruben',
        })]}
        date={nextAvailableDate}
        loading={false}
        containerRef={{ current: null }}
        onOpenCreate={vi.fn()}
        onOpenEdit={vi.fn()}
      />,
    );

    expect(screen.getByText('Ruben')).toBeTruthy();
    expect(screen.getByText('13:45 - 14:15')).toBeTruthy();
  });
});