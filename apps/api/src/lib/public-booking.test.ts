import assert from 'node:assert/strict';
import test from 'node:test';
import { calculateBookingSummary, resolveProfessionalServiceIds, splitFullName, suggestAvailableSlots } from './public-booking';

test('calculateBookingSummary soporta selección múltiple de servicios', () => {
  const summary = calculateBookingSummary([
    { serviceId: 'serv-1', durationMinutes: 30, publicPrice: 12000 },
    { serviceId: 'serv-2', durationMinutes: 45, publicPrice: 15000 },
    { serviceId: 'serv-3', durationMinutes: 15, publicPrice: 5000 },
  ]);

  assert.deepEqual(summary, {
    totalDurationMinutes: 90,
    totalEstimatedPrice: 32000,
  });
});

test('resolveProfessionalServiceIds usa fallback a todos los servicios activos cuando no hay asociación explícita', () => {
  assert.deepEqual(resolveProfessionalServiceIds([], ['serv-1', 'serv-2']), ['serv-1', 'serv-2']);
  assert.deepEqual(resolveProfessionalServiceIds(['serv-3'], ['serv-1', 'serv-2']), ['serv-3']);
});

test('splitFullName separa nombre y apellido de forma segura', () => {
  assert.deepEqual(splitFullName('Lucia Gomez'), { nombre: 'Lucia', apellido: 'Gomez' });
  assert.deepEqual(splitFullName('Marcos'), { nombre: 'Marcos', apellido: 'Landing' });
});

test('suggestAvailableSlots prioriza horarios pegados a otros turnos', () => {
  const suggestions = suggestAvailableSlots({
    date: '2026-05-20',
    totalDurationMinutes: 30,
    existingAppointments: [
      { horaInicio: '09:00', horaFin: '09:30' },
      { horaInicio: '11:00', horaFin: '11:30' },
    ],
    availability: {
      0: [],
      1: [{ start: '09:00', end: '12:00' }],
      2: [{ start: '09:00', end: '12:00' }],
      3: [{ start: '09:00', end: '12:00' }],
      4: [{ start: '09:00', end: '12:00' }],
      5: [{ start: '09:00', end: '12:00' }],
      6: [{ start: '09:00', end: '12:00' }],
    },
    now: new Date('2026-05-19T08:00:00.000Z'),
  });

  assert.ok(suggestions[0]);
  assert.deepEqual(
    [suggestions[0]!.horaInicio, suggestions[0]!.horaFin],
    ['11:30', '12:00'],
  );
  assert.ok(
    suggestions.some((slot) => slot.horaInicio === '09:30' && slot.horaFin === '10:00'),
  );
});

test('suggestAvailableSlots respeta la disponibilidad semanal del profesional', () => {
  const suggestions = suggestAvailableSlots({
    date: '2026-05-20',
    totalDurationMinutes: 30,
    existingAppointments: [],
    availability: {
      0: [],
      1: [],
      2: [],
      3: [{ start: '14:00', end: '16:00' }],
      4: [],
      5: [],
      6: [],
    },
    now: new Date('2026-05-19T08:00:00.000Z'),
  });

  assert.equal(suggestions[0]?.horaInicio, '14:00');
  assert.ok(suggestions.some((slot) => slot.horaFin === '16:00'));
  assert.ok(suggestions.every((slot) => slot.horaInicio >= '14:00' && slot.horaFin <= '16:00'));
});