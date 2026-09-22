import crypto from 'node:crypto';
import { BookingOperationStatus, Prisma } from '@prisma/client';
import { buildNaiveDateStartValue, formatLocalDateInputValue } from '@barberos/shared';
import { prisma } from '../lib/prisma';
import { deriveAtencionEstado, deriveCobroEstado } from './turno-management.service';
import { createAppointmentNotificationIntent, invalidateFutureAppointmentNotifications } from './appointment-notification-orchestrator.service';
import { completeBookingOperation, withBookingOperation } from './booking-operation.service';
import { acquireAppointmentSlotAuthorities } from './appointment-slot-authority.service';

export type BookingCancellationResult = 'CANCELLED' | 'ALREADY_CANCELLED' | 'NOT_ALLOWED' | 'NOT_FOUND';
export type BookingRescheduleResult = 'RESCHEDULED_CONFIRMED' | 'RESCHEDULED_PENDING_APPROVAL' | 'SLOT_UNAVAILABLE' | 'NOT_ALLOWED' | 'NOT_FOUND';

function fingerprint(payload: Record<string, unknown>) {
  return crypto.createHash('sha256').update(JSON.stringify(payload)).digest('hex');
}
async function lock(tx: Prisma.TransactionClient, key: string) { await tx.$executeRaw(Prisma.sql`SELECT pg_advisory_xact_lock(hashtext(${key}))`); }
async function finish(tx: Prisma.TransactionClient, operation: { id: string; leaseOwner: string | null }, turnoId: string | null, resultCode: string) {
  await completeBookingOperation(tx, operation, { status: BookingOperationStatus.CONFIRMED, turnoId, resultCode });
}
function replay<T extends string>(operation: { status: BookingOperationStatus; resultCode: string | null }, fallback: T): T | null {
  return operation.status === 'PROCESSING' ? null : (operation.resultCode as T | null) ?? fallback;
}
function minutes(value: string) { const [hour, minute] = value.split(':').map(Number); return hour * 60 + minute; }
function overlaps(aStart: string, aEnd: string, bStart: string, bEnd: string) { return minutes(aStart) < minutes(bEnd) && minutes(aEnd) > minutes(bStart); }

export async function cancelBookingAuthoritatively(input: { cuentaId: string; barberiaId: string; turnoId: string; operationKey: string; origin: string; actorUserId?: string | null; allowedClienteId?: string | null; reason: string; transaction?: Prisma.TransactionClient }) {
  const db = input.transaction ?? prisma;
  if (!await db.barberia.findFirst({ where: { id: input.barberiaId, cuentaId: input.cuentaId }, select: { id: true } })) return { result: 'NOT_FOUND' as const, turnoId: null };
  const outcome = await withBookingOperation({ cuentaId: input.cuentaId, barberiaId: input.barberiaId, origin: input.origin, operationKey: input.operationKey, fingerprint: fingerprint({ action: 'CANCEL', turnoId: input.turnoId, allowedClienteId: input.allowedClienteId ?? null, reason: input.reason }) }, async (tx, operation) => {
    const old = replay<BookingCancellationResult>(operation, 'CANCELLED'); if (old) return { result: old, turnoId: operation.turnoId };
    await lock(tx, `booking-turno:${input.barberiaId}:${input.turnoId}`);
    const turno = await tx.turno.findFirst({ where: { id: input.turnoId, barberiaId: input.barberiaId }, include: { venta: true } });
    if (!turno) { await finish(tx, operation, null, 'NOT_FOUND'); return { result: 'NOT_FOUND' as const, turnoId: null }; }
    await acquireAppointmentSlotAuthorities(tx, [{ barberiaId: input.barberiaId, barberoId: turno.barberoId, fecha: formatLocalDateInputValue(turno.fecha) }]);
    if (input.allowedClienteId && turno.clienteId !== input.allowedClienteId) { await finish(tx, operation, turno.id, 'NOT_FOUND'); return { result: 'NOT_FOUND' as const, turnoId: turno.id }; }
    if (turno.estado === 'CANCELADO') { await finish(tx, operation, turno.id, 'ALREADY_CANCELLED'); return { result: 'ALREADY_CANCELLED' as const, turnoId: turno.id }; }
    if (turno.estado === 'NO_ASISTIO' || turno.estadoAtencion === 'ATENDIDO' || turno.estadoAtencion === 'EN_ATENCION' || (turno.venta && turno.venta.estado !== 'BORRADOR')) { await finish(tx, operation, turno.id, 'NOT_ALLOWED'); return { result: 'NOT_ALLOWED' as const, turnoId: turno.id }; }
    const updated = await tx.turno.update({ where: { id: turno.id }, data: { estado: 'CANCELADO', estadoAtencion: deriveAtencionEstado('CANCELADO', turno.estadoAtencion), estadoCobro: deriveCobroEstado({ estado: 'CANCELADO', current: turno.estadoCobro, movimientoCajaId: turno.movimientoCajaId }), observaciones: [turno.observaciones, input.reason].filter(Boolean).join('\n\n') } });
    await tx.venta.updateMany({ where: { turnoId: turno.id, estado: 'BORRADOR' }, data: { estado: 'ANULADA' } });
    await tx.technicalAuditLog.create({ data: { actorUserId: input.actorUserId ?? null, action: 'BOOKING_CANCELLED_AUTHORITATIVELY', entityType: 'Turno', entityId: turno.id, metadataJson: { origin: input.origin, operationId: operation.id, previousEstado: turno.estado, reason: input.reason } } });
    await invalidateFutureAppointmentNotifications({ turnoId: updated.id, barberiaId: input.barberiaId, reason: 'APPOINTMENT_CANCELLED' }, tx);
    await createAppointmentNotificationIntent({ turnoId: updated.id, barberiaId: input.barberiaId, cuentaId: input.cuentaId, event: 'BOOKING_CANCELLED' }, tx);
    await finish(tx, operation, updated.id, 'CANCELLED');
    return { result: 'CANCELLED' as const, turnoId: updated.id };
  }, input.transaction);
  return outcome;
}

export async function rescheduleBookingAuthoritatively(input: { cuentaId: string; barberiaId: string; turnoId: string; operationKey: string; origin: string; actorUserId?: string | null; allowedClienteId?: string | null; sucursalId: string; serviceId: string; barberoId: string; fecha: string; horaInicio: string; horaFin: string; estado: 'CONFIRMADO' | 'PENDIENTE'; reason: string; transaction?: Prisma.TransactionClient }) {
  const db = input.transaction ?? prisma;
  if (!await db.barberia.findFirst({ where: { id: input.barberiaId, cuentaId: input.cuentaId }, select: { id: true } })) return { result: 'NOT_FOUND' as const, turnoId: null };
  const outcome = await withBookingOperation({ cuentaId: input.cuentaId, barberiaId: input.barberiaId, origin: input.origin, operationKey: input.operationKey, fingerprint: fingerprint({ action: 'RESCHEDULE', ...input, actorUserId: undefined, reason: undefined }) }, async (tx, operation) => {
    const old = replay<BookingRescheduleResult>(operation, input.estado === 'CONFIRMADO' ? 'RESCHEDULED_CONFIRMED' : 'RESCHEDULED_PENDING_APPROVAL'); if (old) return { result: old, turnoId: operation.turnoId };
    await lock(tx, `booking-turno:${input.barberiaId}:${input.turnoId}`);
    const current = await tx.turno.findFirst({ where: { id: input.turnoId, barberiaId: input.barberiaId }, include: { venta: true } });
    if (!current) { await finish(tx, operation, null, 'NOT_FOUND'); return { result: 'NOT_FOUND' as const, turnoId: null }; }
    if (input.allowedClienteId && current.clienteId !== input.allowedClienteId) { await finish(tx, operation, current.id, 'NOT_FOUND'); return { result: 'NOT_FOUND' as const, turnoId: current.id }; }
    if (current.estado === 'CANCELADO' || current.estado === 'NO_ASISTIO' || current.estadoAtencion === 'ATENDIDO' || current.estadoAtencion === 'EN_ATENCION' || (current.venta && (current.venta.estado !== 'BORRADOR' || current.servicioId !== input.serviceId))) { await finish(tx, operation, current.id, 'NOT_ALLOWED'); return { result: 'NOT_ALLOWED' as const, turnoId: current.id }; }
    const [branch, professional, service] = await Promise.all([tx.sucursal.findFirst({ where: { id: input.sucursalId, barberiaId: input.barberiaId, activa: true } }), tx.barbero.findFirst({ where: { id: input.barberoId, barberiaId: input.barberiaId, sucursalId: input.sucursalId, activo: true }, include: { professionalServices: { select: { serviceId: true } } } }), tx.servicio.findFirst({ where: { id: input.serviceId, barberiaId: input.barberiaId, activo: true } })]);
    if (!branch || !professional || !service || (professional.professionalServices.length > 0 && !professional.professionalServices.some((item) => item.serviceId === input.serviceId)) || minutes(input.horaFin) <= minutes(input.horaInicio)) { await finish(tx, operation, current.id, 'NOT_ALLOWED'); return { result: 'NOT_ALLOWED' as const, turnoId: current.id }; }
    await acquireAppointmentSlotAuthorities(tx, [
      { barberiaId: input.barberiaId, barberoId: current.barberoId, fecha: formatLocalDateInputValue(current.fecha) },
      { barberiaId: input.barberiaId, barberoId: input.barberoId, fecha: input.fecha },
    ]);
    const occupied = await tx.turno.findMany({ where: { barberiaId: input.barberiaId, barberoId: input.barberoId, id: { not: current.id }, fecha: { gte: buildNaiveDateStartValue(input.fecha), lte: new Date(`${input.fecha}T23:59:59.999Z`) }, estado: { notIn: ['CANCELADO', 'NO_ASISTIO'] } }, select: { horaInicio: true, horaFin: true } });
    if (occupied.some((item) => overlaps(input.horaInicio, input.horaFin, item.horaInicio, item.horaFin))) { await finish(tx, operation, current.id, 'SLOT_UNAVAILABLE'); return { result: 'SLOT_UNAVAILABLE' as const, turnoId: current.id }; }
    const prior = { fecha: current.fecha, horaInicio: current.horaInicio, horaFin: current.horaFin, barberoId: current.barberoId, servicioId: current.servicioId, sucursalId: current.sucursalId, estado: current.estado };
    const updated = await tx.turno.update({ where: { id: current.id }, data: { sucursalId: input.sucursalId, servicioId: input.serviceId, barberoId: input.barberoId, fecha: buildNaiveDateStartValue(input.fecha), horaInicio: input.horaInicio, horaFin: input.horaFin, estado: input.estado, observaciones: [current.observaciones, input.reason].filter(Boolean).join('\n\n') } });
    const result = input.estado === 'CONFIRMADO' ? 'RESCHEDULED_CONFIRMED' : 'RESCHEDULED_PENDING_APPROVAL';
    await tx.technicalAuditLog.create({ data: { actorUserId: input.actorUserId ?? null, action: 'BOOKING_RESCHEDULED_AUTHORITATIVELY', entityType: 'Turno', entityId: current.id, metadataJson: { origin: input.origin, operationId: operation.id, prior, result } } });
    if (current.venta) {
      await tx.venta.update({ where: { id: current.venta.id }, data: { sucursalId: input.sucursalId, barberoId: input.barberoId, fecha: buildNaiveDateStartValue(input.fecha) } });
      await tx.ventaItem.updateMany({ where: { ventaId: current.venta.id, tipoItem: 'SERVICIO' }, data: { barberoId: input.barberoId } });
    }
    await invalidateFutureAppointmentNotifications({ turnoId: updated.id, barberiaId: input.barberiaId, reason: 'APPOINTMENT_RESCHEDULED' }, tx);
    await createAppointmentNotificationIntent({ turnoId: updated.id, barberiaId: input.barberiaId, cuentaId: input.cuentaId, event: result === 'RESCHEDULED_CONFIRMED' ? 'BOOKING_RESCHEDULED_CONFIRMED' : 'BOOKING_RESCHEDULED_PENDING_APPROVAL' }, tx);
    await finish(tx, operation, updated.id, result);
    return { result, turnoId: updated.id };
  }, input.transaction);
  return outcome;
}
