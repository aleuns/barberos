import type { Prisma } from '@prisma/client';
import { atencionEstadoSchema, cobroEstadoSchema, formatLocalDateInputValue, turnoEstadoSchema } from '@barberos/shared';
import { z } from 'zod';
import { prisma } from '../lib/prisma';
import { sendAppointmentCancelledEmail, sendAppointmentCancelledWhatsApp } from './appointment-whatsapp-notifications.service';
import { acquireAppointmentSlotAuthorities } from './appointment-slot-authority.service';

const turnoCancellationInclude = {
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

export type TurnoCancellationRecord = Prisma.TurnoGetPayload<{
  include: typeof turnoCancellationInclude;
}>;

export function deriveAtencionEstado(estado: z.infer<typeof turnoEstadoSchema>, current?: z.infer<typeof atencionEstadoSchema>) {
  if (estado === 'ATENDIDO') return 'ATENDIDO' as const;
  if (estado === 'EN_ATENCION') return 'EN_ATENCION' as const;
  if (estado === 'CANCELADO') return 'CANCELADO' as const;
  if (estado === 'NO_ASISTIO') return 'NO_ASISTIO' as const;
  if (estado === 'BLOQUEADO') return 'PENDIENTE' as const;
  return current ?? 'PENDIENTE';
}

export function deriveCobroEstado(input: { estado: z.infer<typeof turnoEstadoSchema>; movimientoCajaId?: string | null; current?: z.infer<typeof cobroEstadoSchema> }) {
  if (input.movimientoCajaId) return 'COBRADO' as const;
  if (input.estado === 'CANCELADO' || input.estado === 'NO_ASISTIO' || input.estado === 'BLOQUEADO') return 'NO_APLICA' as const;
  return input.current ?? 'PENDIENTE';
}

function appendObservation(existing: string | null | undefined, note: string | null | undefined) {
  const trimmedExisting = existing?.trim() ?? '';
  const trimmedNote = note?.trim() ?? '';

  if (!trimmedNote) {
    return trimmedExisting || null;
  }

  if (trimmedExisting.includes(trimmedNote)) {
    return trimmedExisting || null;
  }

  return trimmedExisting ? `${trimmedExisting}\n\n${trimmedNote}` : trimmedNote;
}

export async function cancelTurnoWithSideEffects(input: {
  turnoId: string;
  barberiaId: string;
  cuentaId: string | null;
  requestedByUserId?: string | null;
  observationNote?: string | null;
  auditAction?: string | null;
  auditMetadata?: Prisma.InputJsonValue;
}) {
  const outcome = await prisma.$transaction(async (tx) => {
    const current = await tx.turno.findFirst({
      where: { id: input.turnoId, barberiaId: input.barberiaId },
      include: turnoCancellationInclude,
    });
    if (!current) return null;
    await acquireAppointmentSlotAuthorities(tx, [{
      barberiaId: input.barberiaId,
      barberoId: current.barberoId,
      fecha: formatLocalDateInputValue(current.fecha),
    }]);
    const observaciones = appendObservation(current.observaciones, input.observationNote);
    const estadoAtencion = deriveAtencionEstado('CANCELADO', current.estadoAtencion);
    const estadoCobro = deriveCobroEstado({ estado: 'CANCELADO', current: current.estadoCobro, movimientoCajaId: current.movimientoCajaId });
    const turno = await tx.turno.update({
      where: { id: current.id },
      data: { estado: 'CANCELADO', estadoAtencion, estadoCobro, observaciones },
      include: turnoCancellationInclude,
    });
    if (input.auditAction) {
      await tx.technicalAuditLog.create({
        data: {
          actorUserId: input.requestedByUserId ?? null,
          action: input.auditAction,
          entityType: 'Turno',
          entityId: turno.id,
          metadataJson: input.auditMetadata,
        },
      });
    }
    return { current, turno };
  });
  if (!outcome) return null;
  const { current, turno } = outcome;

  if (current.estado !== 'CANCELADO') {
    void sendAppointmentCancelledEmail({
      turnoId: turno.id,
      barberiaId: input.barberiaId,
      cuentaId: input.cuentaId,
      requestedByUserId: input.requestedByUserId,
    }).catch(() => undefined);

    void sendAppointmentCancelledWhatsApp({
      turnoId: turno.id,
      barberiaId: input.barberiaId,
      cuentaId: input.cuentaId,
      requestedByUserId: input.requestedByUserId,
    }).catch(() => undefined);
  }

  return {
    current,
    turno,
  };
}
