import { parseTimeToMinutes, SLOT_HEIGHT, SLOT_MINUTES, BUSINESS_START_HOUR } from './timeSlots';

export function getAppointmentLayout(horaInicio: string, horaFin: string) {
  const dayStartMinutes = BUSINESS_START_HOUR * 60;
  const startOffset = parseTimeToMinutes(horaInicio) - dayStartMinutes;
  const duration = parseTimeToMinutes(horaFin) - parseTimeToMinutes(horaInicio);

  return {
    top: (startOffset / SLOT_MINUTES) * SLOT_HEIGHT,
    height: Math.max((duration / SLOT_MINUTES) * SLOT_HEIGHT, SLOT_HEIGHT),
    duration,
  };
}