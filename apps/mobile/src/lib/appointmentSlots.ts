import type { AppointmentRecord, BarberSummary, ServiceSummary } from '@barberos/api-client';

export type AppointmentSlot = { start: string; end: string };

const closedStatuses = new Set(['CANCELADO', 'NO_ASISTIO']);
const appointmentGridMinutes = 15;

export function resolveAppointmentBlockDuration(serviceDurationMinutes: number) {
  return Math.ceil(serviceDurationMinutes / appointmentGridMinutes) * appointmentGridMinutes;
}

function toMinutes(value: string) {
  const [hours, minutes] = value.split(':').map(Number);
  return (hours * 60) + minutes;
}

function toTime(minutes: number) {
  return `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
}

function rangesOverlap(left: AppointmentSlot, right: AppointmentSlot) {
  return toMinutes(left.start) < toMinutes(right.end) && toMinutes(left.end) > toMinutes(right.start);
}

function dateInputValue(date: Date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function buildAvailableAppointmentSlots(input: {
  barber: BarberSummary | null;
  service: ServiceSummary | null;
  date: string | null;
  appointments: AppointmentRecord[];
  ignoredAppointmentId?: string;
  now?: Date;
}) {
  if (!input.barber || !input.service || !input.date) {
    return [] as AppointmentSlot[];
  }

  const dayOfWeek = new Date(`${input.date}T12:00:00`).getDay();
  const ranges = (input.barber.availability ?? []).filter((range) => range.dayOfWeek === dayOfWeek);
  const busy = input.appointments
    .filter((appointment) => appointment.id !== input.ignoredAppointmentId && !closedStatuses.has(appointment.estado))
    .map((appointment) => ({ start: appointment.horaInicio, end: appointment.horaFin }));
  const slots: AppointmentSlot[] = [];
  const now = input.now ?? new Date();
  const isToday = input.date === dateInputValue(now);
  const currentMinutes = (now.getHours() * 60) + now.getMinutes();
  const blockDurationMinutes = resolveAppointmentBlockDuration(input.service.duracionMinutos);

  for (const range of ranges) {
    const rangeEnd = toMinutes(range.endTime);
    for (
      let start = toMinutes(range.startTime);
      start + blockDurationMinutes <= rangeEnd;
      start += appointmentGridMinutes
    ) {
      if (isToday && start <= currentMinutes) {
        continue;
      }
      const slot = {
        start: toTime(start),
        end: toTime(start + blockDurationMinutes),
      };
      if (!busy.some((busyRange) => rangesOverlap(slot, busyRange))) {
        slots.push(slot);
      }
    }
  }

  return slots;
}
