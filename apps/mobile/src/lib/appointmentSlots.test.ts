import assert from 'node:assert/strict';
import test from 'node:test';
import type { AppointmentRecord, BarberSummary, ServiceSummary } from '@barberos/api-client';
import { buildAvailableAppointmentSlots, resolveAppointmentBlockDuration } from './appointmentSlots';

const barber: BarberSummary = {
  id: 'barber-1',
  nombre: 'Ada',
  apellido: 'Lovelace',
  serviceIds: ['service-1'],
  availability: [{ dayOfWeek: 6, startTime: '09:00', endTime: '12:00' }],
};

const service: ServiceSummary = {
  id: 'service-1',
  nombre: 'Consulta',
  categoria: 'General',
  duracionMinutos: 30,
  precio: 1000,
};

function appointment(input: Partial<AppointmentRecord> & Pick<AppointmentRecord, 'id' | 'horaInicio' | 'horaFin'>): AppointmentRecord {
  return {
    fecha: '2026-07-25',
    estado: 'CONFIRMADO',
    estadoAtencion: 'PENDIENTE',
    estadoCobro: 'PENDIENTE',
    cliente: { nombre: 'Cliente', apellido: 'Prueba' },
    barbero: { nombre: 'Ada', apellido: 'Lovelace' },
    servicio: { nombre: 'Consulta' },
    ...input,
  };
}

test('descuenta solapamientos y conserva bloques liberados por cancelación', () => {
  const slots = buildAvailableAppointmentSlots({
    barber,
    service,
    date: '2026-07-25',
    now: new Date('2026-07-24T12:00:00'),
    appointments: [
      appointment({ id: 'busy', horaInicio: '09:30', horaFin: '10:00' }),
      appointment({ id: 'cancelled', horaInicio: '10:30', horaFin: '11:00', estado: 'CANCELADO' }),
    ],
  });

  assert.equal(slots.some((slot) => slot.start === '09:15'), false);
  assert.equal(slots.some((slot) => slot.start === '09:30'), false);
  assert.equal(slots.some((slot) => slot.start === '10:30'), true);
});

test('ignora el turno actual al calcular una reprogramación', () => {
  const slots = buildAvailableAppointmentSlots({
    barber,
    service,
    date: '2026-07-25',
    now: new Date('2026-07-24T12:00:00'),
    ignoredAppointmentId: 'current',
    appointments: [appointment({ id: 'current', horaInicio: '09:00', horaFin: '09:30' })],
  });

  assert.equal(slots.some((slot) => slot.start === '09:00'), true);
});

test('no ofrece horarios pasados cuando la fecha es hoy', () => {
  const slots = buildAvailableAppointmentSlots({
    barber,
    service,
    date: '2026-07-25',
    now: new Date('2026-07-25T10:07:00'),
    appointments: [],
  });

  assert.equal(slots.some((slot) => slot.start <= '10:07'), false);
  assert.equal(slots[0]?.start, '10:15');
});

test('redondea la reserva al siguiente bloque de 15 minutos exigido por la agenda', () => {
  const fortyMinuteService = { ...service, duracionMinutos: 40 };
  const slots = buildAvailableAppointmentSlots({
    barber,
    service: fortyMinuteService,
    date: '2026-07-25',
    now: new Date('2026-07-24T12:00:00'),
    appointments: [],
  });

  assert.equal(resolveAppointmentBlockDuration(fortyMinuteService.duracionMinutos), 45);
  assert.deepEqual(slots[0], { start: '09:00', end: '09:45' });
  assert.equal(slots.at(-1)?.start, '11:15');
});
