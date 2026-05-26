import { formatLocalDateInputValue } from '@barberos/shared';

type TimeRange = {
  start: string;
  end: string;
};

type AppointmentRange = {
  horaInicio: string;
  horaFin: string;
};

type ServiceLike = {
  serviceId: string;
  durationMinutes: number;
  publicPrice: number;
};

export type SuggestedSlot = {
  horaInicio: string;
  horaFin: string;
  score: number;
};

export const DEFAULT_PUBLIC_BOOKING_AVAILABILITY: Record<number, TimeRange[]> = {
  0: [],
  1: [{ start: '09:00', end: '20:00' }],
  2: [{ start: '09:00', end: '20:00' }],
  3: [{ start: '09:00', end: '20:00' }],
  4: [{ start: '09:00', end: '20:00' }],
  5: [{ start: '09:00', end: '20:00' }],
  6: [{ start: '10:00', end: '18:00' }],
};

export function toMinutes(value: string) {
  const [hours, minutes] = value.split(':').map(Number);
  return hours * 60 + minutes;
}

export function fromMinutes(value: number) {
  const hours = Math.floor(value / 60).toString().padStart(2, '0');
  const minutes = (value % 60).toString().padStart(2, '0');
  return `${hours}:${minutes}`;
}

export function resolveProfessionalServiceIds(assignedServiceIds: string[], activeServiceIds: string[]) {
  return assignedServiceIds.length > 0 ? assignedServiceIds : activeServiceIds;
}

export function calculateBookingSummary(services: ServiceLike[]) {
  return services.reduce(
    (summary, service) => ({
      totalDurationMinutes: summary.totalDurationMinutes + service.durationMinutes,
      totalEstimatedPrice: summary.totalEstimatedPrice + service.publicPrice,
    }),
    { totalDurationMinutes: 0, totalEstimatedPrice: 0 },
  );
}

export function splitFullName(fullName: string) {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) {
    return { nombre: 'Cliente', apellido: 'Landing' };
  }

  if (parts.length === 1) {
    return { nombre: parts[0], apellido: 'Landing' };
  }

  return {
    nombre: parts[0],
    apellido: parts.slice(1).join(' '),
  };
}

function getDateWeekday(date: string) {
  return new Date(`${date}T12:00:00`).getDay();
}

function rangesOverlap(startA: number, endA: number, startB: number, endB: number) {
  return startA < endB && endA > startB;
}

function ceilToStep(value: number, step: number) {
  return Math.ceil(value / step) * step;
}

export function suggestAvailableSlots(params: {
  date: string;
  totalDurationMinutes: number;
  existingAppointments: AppointmentRange[];
  availability?: Record<number, TimeRange[]>;
  incrementMinutes?: number;
  limit?: number;
  now?: Date;
}) {
  const {
    date,
    totalDurationMinutes,
    existingAppointments,
    availability = DEFAULT_PUBLIC_BOOKING_AVAILABILITY,
    incrementMinutes = 15,
    limit = 10,
    now = new Date(),
  } = params;

  if (totalDurationMinutes <= 0) {
    return [] satisfies SuggestedSlot[];
  }

  const weekday = getDateWeekday(date);
  const intervals = availability[weekday] ?? [];
  if (intervals.length === 0) {
    return [] satisfies SuggestedSlot[];
  }

  const busyRanges = existingAppointments
    .map((appointment) => ({
      start: toMinutes(appointment.horaInicio),
      end: toMinutes(appointment.horaFin),
    }))
    .sort((left, right) => left.start - right.start);

  const isToday = formatLocalDateInputValue(now) === date;
  const minStartToday = isToday ? ceilToStep(now.getHours() * 60 + now.getMinutes() + incrementMinutes, incrementMinutes) : null;

  const suggestions: SuggestedSlot[] = [];

  for (const interval of intervals) {
    const intervalStart = toMinutes(interval.start);
    const intervalEnd = toMinutes(interval.end);

    for (let candidateStart = intervalStart; candidateStart + totalDurationMinutes <= intervalEnd; candidateStart += incrementMinutes) {
      if (minStartToday !== null && candidateStart < minStartToday) {
        continue;
      }

      const candidateEnd = candidateStart + totalDurationMinutes;
      const overlapsBusyRange = busyRanges.some((busyRange) => rangesOverlap(candidateStart, candidateEnd, busyRange.start, busyRange.end));
      if (overlapsBusyRange) {
        continue;
      }

      const previousBoundary = busyRanges
        .filter((busyRange) => busyRange.end <= candidateStart)
        .map((busyRange) => busyRange.end)
        .reduce((latest, current) => Math.max(latest, current), intervalStart);
      const nextBoundary = busyRanges
        .filter((busyRange) => busyRange.start >= candidateEnd)
        .map((busyRange) => busyRange.start)
        .reduce((nearest, current) => Math.min(nearest, current), intervalEnd);

      const gapBefore = candidateStart - previousBoundary;
      const gapAfter = nextBoundary - candidateEnd;
      const adjacencyBonus = (gapBefore === 0 ? 2 : 0) + (gapAfter === 0 ? 2 : 0);
      const score = adjacencyBonus * 10_000 - (gapBefore + gapAfter) * 10 - candidateStart;

      suggestions.push({
        horaInicio: fromMinutes(candidateStart),
        horaFin: fromMinutes(candidateEnd),
        score,
      });
    }
  }

  return suggestions
    .sort((left, right) => right.score - left.score || left.horaInicio.localeCompare(right.horaInicio))
    .slice(0, limit);
}