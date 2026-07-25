import type { Prisma } from '@prisma/client';
import { atencionEstadoSchema, cobroEstadoSchema, turnoEstadoSchema } from '@barberos/shared';
import { z } from 'zod';
import { prisma } from '../lib/prisma';
import { sendAppointmentCancelledEmail, sendAppointmentCancelledWhatsApp } from './appointment-whatsapp-notifications.service';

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
  approvedPublicBookingRequest: {
    select: {
      id: true,
      customerName: true,
    },
  },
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
  const current = await prisma.turno.findFirst({
    where: {
      id: input.turnoId,
      barberiaId: input.barberiaId,
    },
    include: turnoCancellationInclude,
  });

  if (!current) {
    return null;
  }

  const observaciones = appendObservation(current.observaciones, input.observationNote);
  const estadoAtencion = deriveAtencionEstado('CANCELADO', current.estadoAtencion);
  const estadoCobro = deriveCobroEstado({
    estado: 'CANCELADO',
    current: current.estadoCobro,
    movimientoCajaId: current.movimientoCajaId,
  });

  const turno = await prisma.turno.update({
    where: { id: current.id },
    data: {
      estado: 'CANCELADO',
      estadoAtencion,
      estadoCobro,
      observaciones,
    },
    include: turnoCancellationInclude,
  });

  if (input.auditAction) {
    await prisma.technicalAuditLog.create({
      data: {
        actorUserId: input.requestedByUserId ?? null,
        action: input.auditAction,
        entityType: 'Turno',
        entityId: turno.id,
        metadataJson: input.auditMetadata,
      },
    });
  }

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
