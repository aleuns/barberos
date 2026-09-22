import type { Prisma, Turno } from '@prisma/client';
import { atencionEstadoSchema, cobroEstadoSchema, formatLocalDateInputValue, turnoEstadoSchema } from '@barberos/shared';
import { z } from 'zod';
import { DEFAULT_PUBLIC_BOOKING_AVAILABILITY } from '../lib/public-booking';
import { prisma } from '../lib/prisma';
import { deriveAtencionEstado, deriveCobroEstado } from './turno-management.service';
import { acquireAppointmentSlotAuthorities } from './appointment-slot-authority.service';
export { acquireAppointmentSlotAuthorities, appointmentSlotAuthorityKey, type AppointmentSlotAuthority } from './appointment-slot-authority.service';

function toDayStart(value: string) {
  return new Date(`${value}T00:00:00`);
}

function toDayEnd(value: string) {
  return new Date(`${value}T23:59:59.999`);
}

function toMinutes(time: string) {
  const [hours, minutes] = time.split(':').map(Number);
  return hours * 60 + minutes;
}

function isQuarterHour(time: string) {
  return Number.isInteger(toMinutes(time)) && toMinutes(time) % 15 === 0;
}

function hasOverlap(startA: string, endA: string, startB: string, endB: string) {
  return toMinutes(startA) < toMinutes(endB) && toMinutes(endA) > toMinutes(startB);
}

export const turnoWithRelationsInclude = {
  cliente: true,
  barbero: true,
  servicio: true,
  sucursal: {
    select: {
      id: true,
      nombre: true,
    },
  },
  movimientoCaja: true,
} satisfies Prisma.TurnoInclude;

export type TurnoWithRelations = Prisma.TurnoGetPayload<{
  include: typeof turnoWithRelationsInclude;
}>;

const turnoCurrentSelect = {
  id: true,
  barberiaId: true,
  sucursalId: true,
  clienteId: true,
  barberoId: true,
  servicioId: true,
  fecha: true,
  horaInicio: true,
  horaFin: true,
  estado: true,
  estadoAtencion: true,
  estadoCobro: true,
  precioEstimado: true,
  precioFinal: true,
  observaciones: true,
  movimientoCajaId: true,
} satisfies Prisma.TurnoSelect;

export type TurnoCurrentRecord = Prisma.TurnoGetPayload<{
  select: typeof turnoCurrentSelect;
}>;

export type TurnoUpdateInput = {
  sucursalId: string;
  fecha: string;
  horaInicio: string;
  horaFin: string;
  estado: z.infer<typeof turnoEstadoSchema>;
  estadoAtencion?: z.infer<typeof atencionEstadoSchema>;
  estadoCobro?: z.infer<typeof cobroEstadoSchema>;
  precioEstimado: number;
  precioFinal?: number | null;
  observaciones?: string | null;
  clienteId: string;
  barberoId: string;
  servicioId: string;
};

type TurnoPatchInput = Partial<{
  clienteId: string;
  barberoId: string;
  servicioId: string;
  fecha: string;
  horaInicio: string;
  horaFin: string;
  estado: z.infer<typeof turnoEstadoSchema>;
  estadoAtencion: z.infer<typeof atencionEstadoSchema>;
  estadoCobro: z.infer<typeof cobroEstadoSchema>;
  precioEstimado: number;
  precioFinal: number | null;
  observaciones: string | null;
}>;

export class TurnoUpdateValidationError extends Error {
  statusCode = 400;

  constructor(message: string) {
    super(message);
    this.name = 'TurnoUpdateValidationError';
  }
}

export class TurnoUpdateConflictError extends Error {
  statusCode = 409;
  payload: {
    code: 'APPOINTMENT_OVERLAP_WARNING' | 'APPOINTMENT_OVERLAP_BLOCKED';
    message: string;
    overlap: true;
    conflictingAppointments: Array<{
      id: string;
      horaInicio: string;
      horaFin: string;
      estado: string;
      servicio: string;
    }>;
    overlapPolicy: 'BLOCK' | 'WARN' | 'ALLOW';
    canForce: boolean;
  };

  constructor(payload: TurnoUpdateConflictError['payload']) {
    super(payload.message);
    this.name = 'TurnoUpdateConflictError';
    this.payload = payload;
  }
}

type TurnoOverlapPayload = TurnoUpdateConflictError['payload'];

export function didOperationalRescheduleOccur(current: {
  fecha: Date;
  horaInicio: string;
  barberoId: string;
  servicioId: string;
  sucursalId: string;
  estado: string;
}, next: {
  fecha: Date;
  horaInicio: string;
  barberoId: string;
  servicioId: string;
  sucursalId: string;
  estado: string;
}) {
  if (current.estado !== 'CONFIRMADO' || next.estado !== 'CONFIRMADO') {
    return false;
  }

  return formatLocalDateInputValue(current.fecha) !== formatLocalDateInputValue(next.fecha)
    || current.horaInicio !== next.horaInicio
    || current.barberoId !== next.barberoId
    || current.servicioId !== next.servicioId
    || current.sucursalId !== next.sucursalId;
}

export function buildTurnoUpdateData(current: Pick<Turno, 'movimientoCajaId' | 'estadoAtencion' | 'estadoCobro'>, input: TurnoUpdateInput): Prisma.TurnoUncheckedUpdateInput {
  const estadoAtencion = input.estadoAtencion ?? deriveAtencionEstado(input.estado, current.estadoAtencion);
  const estadoCobro = input.estadoCobro ?? deriveCobroEstado({
    estado: input.estado,
    current: current.estadoCobro,
    movimientoCajaId: current.movimientoCajaId,
  });

  return {
    sucursalId: input.sucursalId,
    fecha: new Date(input.fecha),
    horaInicio: input.horaInicio,
    horaFin: input.horaFin,
    estado: input.estado,
    estadoAtencion,
    estadoCobro,
    precioEstimado: input.precioEstimado,
    precioFinal: input.precioFinal ?? null,
    observaciones: input.observaciones ?? null,
    clienteId: input.clienteId,
    barberoId: input.barberoId,
    servicioId: input.servicioId,
  };
}

export async function applyTurnoUpdate(params: {
  tx?: Prisma.TransactionClient;
  turnoId: string;
  current: Pick<Turno, 'id' | 'movimientoCajaId' | 'estadoAtencion' | 'estadoCobro'>;
  input: TurnoUpdateInput;
}) {
  const db = params.tx ?? prisma;
  return db.turno.update({
    where: { id: params.turnoId },
    data: buildTurnoUpdateData(params.current, params.input),
    include: turnoWithRelationsInclude,
  });
}

async function findOverlapConflicts(params: {
  barberiaId: string;
  barberoId: string;
  fecha: string;
  horaInicio: string;
  horaFin: string;
  excludeId?: string;
  tx?: Prisma.TransactionClient;
}) {
  const db = params.tx ?? prisma;
  const dayStart = toDayStart(params.fecha);
  const dayEnd = toDayEnd(params.fecha);
  const turnos = await db.turno.findMany({
    where: {
      barberiaId: params.barberiaId,
      barberoId: params.barberoId,
      id: params.excludeId ? { not: params.excludeId } : undefined,
      fecha: { gte: dayStart, lt: dayEnd },
      estado: { notIn: ['CANCELADO', 'NO_ASISTIO'] },
    },
    include: {
      cliente: { select: { nombre: true, apellido: true } },
      servicio: { select: { nombre: true } },
    },
    orderBy: { horaInicio: 'asc' },
  });

  return turnos
    .filter((turno) => hasOverlap(params.horaInicio, params.horaFin, turno.horaInicio, turno.horaFin))
    .map((turno) => ({
      id: turno.id,
      horaInicio: turno.horaInicio,
      horaFin: turno.horaFin,
      estado: turno.estado,
      servicio: turno.servicio.nombre,
    }));
}

async function getAppointmentOverlapPolicy(barberiaId: string, tx?: Prisma.TransactionClient) {
  const settings = await (tx ?? prisma).barberiaSettings.findUnique({
    where: { barberiaId },
    select: { appointmentOverlapPolicy: true },
  });

  return settings?.appointmentOverlapPolicy ?? 'BLOCK';
}

export async function enforceOverlapPolicy(params: {
  barberiaId: string;
  barberoId: string;
  fecha: string;
  horaInicio: string;
  horaFin: string;
  excludeId?: string;
  forceOverlap?: boolean;
  tx?: Prisma.TransactionClient;
}): Promise<TurnoOverlapPayload | null> {
  const conflicts = await findOverlapConflicts(params);
  if (conflicts.length === 0) {
    return null;
  }

  const policy = await getAppointmentOverlapPolicy(params.barberiaId, params.tx);
  if (policy === 'ALLOW') {
    return null;
  }

  if (policy === 'WARN' && params.forceOverlap) {
    return null;
  }

  return {
    code: policy === 'WARN' ? 'APPOINTMENT_OVERLAP_WARNING' : 'APPOINTMENT_OVERLAP_BLOCKED',
    message: policy === 'WARN'
      ? 'Este turno se superpone con otro turno existente. ¿Querés guardarlo igual?'
      : 'Este turno se superpone con otro turno existente y la configuración actual no permite solapamientos.',
    overlap: true as const,
    conflictingAppointments: conflicts,
    overlapPolicy: policy,
    canForce: policy === 'WARN',
  };
}

export async function validateTurnoReferences(input: { barberiaId: string; clienteId: string; barberoId: string; servicioId: string }, tx?: Prisma.TransactionClient) {
  const db = tx ?? prisma;
  const [cliente, barbero, servicio] = await Promise.all([
    db.cliente.findFirst({ where: { id: input.clienteId, barberiaId: input.barberiaId, activo: true } }),
    db.barbero.findFirst({
      where: { id: input.barberoId, barberiaId: input.barberiaId, activo: true },
      include: {
        professionalServices: {
          select: { serviceId: true },
        },
        publicAvailability: {
          select: {
            dayOfWeek: true,
            startTime: true,
            endTime: true,
          },
        },
        sucursal: {
          select: {
            publicOpeningHours: true,
          },
        },
      },
    }),
    db.servicio.findFirst({ where: { id: input.servicioId, barberiaId: input.barberiaId, activo: true } }),
  ]);

  return { cliente, barbero, servicio };
}

export function buildInvalidTurnoReferenceMessage(params: {
  cliente: unknown;
  barbero: unknown;
  servicio: unknown;
}) {
  if (!params.barbero) {
    return 'Debes seleccionar un barbero válido de esta barbería.';
  }

  if (!params.servicio) {
    return 'Debes seleccionar un servicio válido de esta barbería.';
  }

  if (!params.cliente) {
    return 'Debes seleccionar un cliente válido de esta barbería.';
  }

  return 'Cliente, barbero o servicio inválidos';
}

export function validateTimeRange(input: { horaInicio: string; horaFin: string }) {
  if (!isQuarterHour(input.horaInicio) || !isQuarterHour(input.horaFin)) {
    throw new TurnoUpdateValidationError('Los turnos deben usar bloques de 15 minutos');
  }

  if (toMinutes(input.horaFin) <= toMinutes(input.horaInicio)) {
    throw new TurnoUpdateValidationError('La hora de fin debe ser mayor a la hora de inicio');
  }
}

function parsePublicOpeningHours(publicOpeningHours: unknown) {
  if (!publicOpeningHours || typeof publicOpeningHours !== 'object' || Array.isArray(publicOpeningHours)) {
    return [] as Array<{ dayOfWeek: number; startTime: string; endTime: string }>;
  }

  return Object.entries(publicOpeningHours as Record<string, unknown>).flatMap(([dayOfWeek, entries]) => {
    if (!Array.isArray(entries)) {
      return [];
    }

    return entries.flatMap((entry) => {
      if (!entry || typeof entry !== 'object') {
        return [];
      }

      const candidate = entry as Record<string, unknown>;
      if (typeof candidate.start !== 'string' || typeof candidate.end !== 'string') {
        return [];
      }

      return [{
        dayOfWeek: Number(dayOfWeek),
        startTime: candidate.start,
        endTime: candidate.end,
      }];
    });
  });
}

function getDefaultAvailability() {
  return Object.entries(DEFAULT_PUBLIC_BOOKING_AVAILABILITY).flatMap(([dayOfWeek, ranges]) =>
    ranges.map((range) => ({
      dayOfWeek: Number(dayOfWeek),
      startTime: range.start,
      endTime: range.end,
    })));
}

function isTimeRangeWithinAvailability(params: {
  fecha: string;
  horaInicio: string;
  horaFin: string;
  availability: Array<{ dayOfWeek: number; startTime: string; endTime: string }>;
}) {
  const dayOfWeek = new Date(`${params.fecha}T12:00:00`).getDay();
  const dayRanges = params.availability.filter((range) => range.dayOfWeek === dayOfWeek);

  return dayRanges.some((range) => (
    toMinutes(params.horaInicio) >= toMinutes(range.startTime)
    && toMinutes(params.horaFin) <= toMinutes(range.endTime)
  ));
}

export function assertTurnoFitsBarberoConfiguration(params: {
  fecha: string;
  horaInicio: string;
  horaFin: string;
  servicioId: string;
  barbero: {
    professionalServices: Array<{ serviceId: string }>;
    publicAvailability: Array<{ dayOfWeek: number; startTime: string; endTime: string }>;
    sucursal: { publicOpeningHours: unknown } | null;
  };
}) {
  const assignedServiceIds = params.barbero.professionalServices.map((assignment) => assignment.serviceId);
  if (assignedServiceIds.length > 0 && !assignedServiceIds.includes(params.servicioId)) {
    throw new TurnoUpdateValidationError('El servicio elegido no está habilitado para este barbero.');
  }

  const availability = params.barbero.publicAvailability.length > 0
    ? params.barbero.publicAvailability
    : parsePublicOpeningHours(params.barbero.sucursal?.publicOpeningHours);

  const effectiveAvailability = availability.length > 0 ? availability : getDefaultAvailability();
  if (!isTimeRangeWithinAvailability({
    fecha: params.fecha,
    horaInicio: params.horaInicio,
    horaFin: params.horaFin,
    availability: effectiveAvailability,
  })) {
    throw new TurnoUpdateValidationError('El horario elegido queda fuera de la agenda habilitada para este barbero.');
  }
}

export function assertTurnoCanBeRescheduled(current: Pick<TurnoCurrentRecord, 'estado' | 'estadoAtencion'>) {
  if (current.estado === 'CANCELADO' || current.estado === 'NO_ASISTIO') {
    throw new TurnoUpdateValidationError('Este turno ya no admite reprogramación porque está cerrado.');
  }

  if (current.estadoAtencion === 'ATENDIDO') {
    throw new TurnoUpdateValidationError('Este turno ya fue atendido y no admite reprogramación.');
  }
}

export async function findTurnoForScopedUpdate(params: {
  turnoId: string;
  barberiaId: string;
  scopedBarberoId?: string | null;
}) {
  return prisma.turno.findFirst({
    where: {
      id: params.turnoId,
      barberiaId: params.barberiaId,
      barberoId: params.scopedBarberoId ?? undefined,
    },
    select: turnoCurrentSelect,
  });
}

function mergeTurnoPatch(params: {
  current: TurnoCurrentRecord;
  patch: TurnoPatchInput;
  activeSucursalId: string;
  scopedBarberoId?: string | null;
}): TurnoUpdateInput {
  return {
    clienteId: params.patch.clienteId ?? params.current.clienteId,
    barberoId: params.scopedBarberoId ?? params.patch.barberoId ?? params.current.barberoId,
    servicioId: params.patch.servicioId ?? params.current.servicioId,
    fecha: params.patch.fecha ?? formatLocalDateInputValue(params.current.fecha),
    horaInicio: params.patch.horaInicio ?? params.current.horaInicio,
    horaFin: params.patch.horaFin ?? params.current.horaFin,
    estado: params.patch.estado ?? params.current.estado,
    estadoAtencion: params.patch.estadoAtencion,
    estadoCobro: params.patch.estadoCobro,
    precioEstimado: params.patch.precioEstimado ?? params.current.precioEstimado,
    precioFinal: params.patch.precioFinal ?? params.current.precioFinal,
    observaciones: params.patch.observaciones ?? params.current.observaciones,
    sucursalId: params.activeSucursalId,
  };
}

export async function validateAndApplyTurnoUpdate(params: {
  current: TurnoCurrentRecord;
  barberiaId: string;
  activeSucursalId: string;
  patch: TurnoPatchInput;
  scopedBarberoId?: string | null;
  forceOverlap?: boolean;
  requireReschedulableState?: boolean;
  onPersisted?: (tx: Prisma.TransactionClient, state: { current: TurnoCurrentRecord; turno: TurnoWithRelations; didOperationalRescheduleOccur: boolean }) => Promise<void>;
}) {
  const initiallyMerged = mergeTurnoPatch({
    current: params.current, patch: params.patch, activeSucursalId: params.activeSucursalId, scopedBarberoId: params.scopedBarberoId,
  });
  return prisma.$transaction(async (tx) => {
    await acquireAppointmentSlotAuthorities(tx, [
      { barberiaId: params.barberiaId, barberoId: params.current.barberoId, fecha: formatLocalDateInputValue(params.current.fecha) },
      { barberiaId: params.barberiaId, barberoId: initiallyMerged.barberoId, fecha: initiallyMerged.fecha },
    ]);
    const current = await tx.turno.findFirst({
      where: { id: params.current.id, barberiaId: params.barberiaId, barberoId: params.scopedBarberoId ?? undefined },
      select: turnoCurrentSelect,
    });
    if (!current) throw new TurnoUpdateValidationError('El turno ya no está disponible para actualizar.');
    const merged = mergeTurnoPatch({ current, patch: params.patch, activeSucursalId: params.activeSucursalId, scopedBarberoId: params.scopedBarberoId });
    if (params.requireReschedulableState) assertTurnoCanBeRescheduled(current);
    validateTimeRange({ horaInicio: merged.horaInicio, horaFin: merged.horaFin });
    const { cliente, barbero, servicio } = await validateTurnoReferences({
      barberiaId: params.barberiaId, clienteId: merged.clienteId, barberoId: merged.barberoId, servicioId: merged.servicioId,
    }, tx);
    if (!cliente || !barbero || !servicio) throw new TurnoUpdateValidationError(buildInvalidTurnoReferenceMessage({ cliente, barbero, servicio }));
    assertTurnoFitsBarberoConfiguration({ fecha: merged.fecha, horaInicio: merged.horaInicio, horaFin: merged.horaFin, servicioId: merged.servicioId, barbero });
    const overlap = await enforceOverlapPolicy({
      barberiaId: params.barberiaId, barberoId: merged.barberoId, fecha: merged.fecha, horaInicio: merged.horaInicio, horaFin: merged.horaFin,
      excludeId: current.id, forceOverlap: params.forceOverlap, tx,
    });
    if (overlap) throw new TurnoUpdateConflictError(overlap);
    const turno = await applyTurnoUpdate({ tx, turnoId: current.id, current, input: merged });
    const didReschedule = didOperationalRescheduleOccur(current, turno);
    await params.onPersisted?.(tx, { current, turno, didOperationalRescheduleOccur: didReschedule });
    return { current, merged, turno, didOperationalRescheduleOccur: didReschedule };
  });
}
