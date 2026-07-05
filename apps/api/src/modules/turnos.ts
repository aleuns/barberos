import type { Prisma } from '@prisma/client';
import { FastifyInstance } from 'fastify';
import { atencionEstadoSchema, buildNaiveDateStartValue, cobroEstadoSchema, medioPagoSchema, normalizeWhatsappPhone, turnoEstadoSchema, turnoPatchSchema, turnoSchema } from '@barberos/shared';
import { z } from 'zod';
import { prisma } from '../lib/prisma';
import { requireAuth } from '../middlewares/auth';
import { requirePermission } from '../middlewares/permissions';
import { requireTenant } from '../middlewares/tenant';
import { sendAppointmentCancelledEmail, sendAppointmentCancelledWhatsApp, sendAppointmentConfirmedEmail, sendAppointmentConfirmedWhatsApp, sendAppointmentRescheduledEmail, sendAppointmentRescheduledWhatsApp } from '../services/appointment-whatsapp-notifications.service';
import { cancelTurnoWithSideEffects, deriveAtencionEstado, deriveCobroEstado } from '../services/turno-management.service';
import {
  assertTurnoFitsBarberoConfiguration,
  buildInvalidTurnoReferenceMessage,
  didOperationalRescheduleOccur,
  enforceOverlapPolicy,
  findTurnoForScopedUpdate,
  turnoWithRelationsInclude,
  type TurnoWithRelations,
  TurnoUpdateConflictError,
  TurnoUpdateValidationError,
  validateAndApplyTurnoUpdate,
  validateTimeRange,
  validateTurnoReferences,
} from '../services/turno-reschedule.service';

const turnoInclude = turnoWithRelationsInclude;

const appointmentStateSchema = z.object({
  estado: turnoEstadoSchema.optional(),
  estadoAtencion: atencionEstadoSchema.optional(),
  estadoCobro: cobroEstadoSchema.optional(),
});

const movimientoTurnoSchema = z.object({
  medioPago: medioPagoSchema.optional(),
});

const turnoCreateRequestSchema = z.object({
  forceOverlap: z.boolean().optional(),
});

const turnoPatchRequestSchema = z.object({
  forceOverlap: z.boolean().optional(),
});

function toDayStart(value: string) {
  return buildNaiveDateStartValue(value.slice(0, 10));
}

function toDayEnd(value: string) {
  const end = toDayStart(value);
  end.setUTCDate(end.getUTCDate() + 1);
  return end;
}

function resolveTurnoCustomerDisplayName(turno: Pick<TurnoWithRelations, 'cliente' | 'approvedPublicBookingRequest'>) {
  const requestCustomerName = turno.approvedPublicBookingRequest?.customerName?.trim();
  if (requestCustomerName) {
    return requestCustomerName;
  }

  return `${turno.cliente.nombre} ${turno.cliente.apellido}`.trim();
}

function resolveTurnoLinkedCustomerName(turno: Pick<TurnoWithRelations, 'cliente' | 'approvedPublicBookingRequest'>) {
  const linkedCustomerName = `${turno.cliente.nombre} ${turno.cliente.apellido}`.trim();
  const displayCustomerName = resolveTurnoCustomerDisplayName(turno);

  if (!linkedCustomerName || linkedCustomerName === displayCustomerName) {
    return null;
  }

  return linkedCustomerName;
}

function serializeTurno(turno: TurnoWithRelations) {
  return {
    ...turno,
    customerDisplayName: resolveTurnoCustomerDisplayName(turno),
    linkedCustomerName: resolveTurnoLinkedCustomerName(turno),
    publicBookingRequest: turno.approvedPublicBookingRequest
      ? {
          id: turno.approvedPublicBookingRequest.id,
          customerName: turno.approvedPublicBookingRequest.customerName,
        }
      : null,
  };
}

function buildTurnUpdateNotification(turno: {
  cliente: { nombre: string; apellido: string; telefono?: string | null; email?: string | null };
  barbero: { nombre: string; apellido: string };
  servicio: { nombre: string };
  approvedPublicBookingRequest?: { customerName: string } | null;
  fecha: Date;
  horaInicio: string;
  horaFin: string;
  estado: string;
  observaciones?: string | null;
}) {
  const clientName = turno.approvedPublicBookingRequest?.customerName?.trim() || `${turno.cliente.nombre} ${turno.cliente.apellido}`.trim();
  const professionalName = `${turno.barbero.nombre} ${turno.barbero.apellido}`.trim();
  const formattedDate = new Intl.DateTimeFormat('es-AR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(turno.fecha);

  const messageLines = [
    `Hola ${clientName}, actualizamos tu turno.`,
    '',
    `Fecha: ${formattedDate}`,
    `Horario: ${turno.horaInicio} a ${turno.horaFin}`,
    `Profesional: ${professionalName}`,
    `Servicio: ${turno.servicio.nombre}`,
    `Estado: ${turno.estado}`,
    turno.observaciones ? `Observaciones: ${turno.observaciones}` : null,
    '',
    'Si necesitás corregir algo, respondé este mensaje.',
  ].filter((line): line is string => Boolean(line));

  const messageText = messageLines.join('\n');
  const whatsapp = normalizeWhatsappPhone(turno.cliente.telefono ?? null);

  return {
    subject: `Actualización de tu turno`,
    messageText,
    whatsappUrl: whatsapp ? `https://wa.me/${whatsapp}?text=${encodeURIComponent(messageText)}` : null,
    emailUrl: turno.cliente.email
      ? `mailto:${encodeURIComponent(turno.cliente.email)}?subject=${encodeURIComponent(`Actualización de tu turno`)}&body=${encodeURIComponent(messageText)}`
      : null,
  };
}

function getScopedBarberoId(request: { tenant?: { role: string; barberoId: string | null } }) {
  return request.tenant?.role === 'BARBERO' ? request.tenant.barberoId : null;
}

export async function registerTurnoRoutes(app: FastifyInstance) {
  const appointmentAccess = [requireAuth, requireTenant, requirePermission('appointments')];

  function requireConcreteSucursal(reply: any, sucursalId: string | null) {
    if (sucursalId) {
      return sucursalId;
    }

    reply.badRequest('Debes seleccionar una sucursal concreta para registrar o modificar turnos.');
    return null;
  }

  app.get('/turnos', { preHandler: appointmentAccess }, async (request) => {
    const scopedBarberoId = getScopedBarberoId(request);
    if (request.tenant!.role === 'BARBERO' && !scopedBarberoId) {
      throw app.httpErrors.forbidden('No pudimos vincular tu usuario con un barbero activo en esta barbería.');
    }

    const query = request.query as { fecha?: string; desde?: string; hasta?: string; estado?: string; barberoId?: string; sucursalId?: string };
    const scopedSucursalId = request.tenant!.role === 'BARBERO'
      ? request.tenant!.sucursalId
      : query.sucursalId?.trim() || request.tenant!.sucursalId;
    const fechaFilter = query.fecha
      ? { gte: toDayStart(query.fecha), lt: toDayEnd(query.fecha) }
      : query.desde || query.hasta
        ? {
            gte: query.desde ? toDayStart(query.desde) : undefined,
            lt: query.hasta ? toDayEnd(query.hasta) : undefined,
          }
        : undefined;

    const turnos = await prisma.turno.findMany({
      where: {
        barberiaId: request.tenant!.barberiaId,
        sucursalId: scopedSucursalId ?? undefined,
        fecha: fechaFilter,
        estado: query.estado as any,
        barberoId: scopedBarberoId ?? query.barberoId,
      },
      include: turnoInclude,
      orderBy: [{ fecha: 'asc' }, { horaInicio: 'asc' }, { createdAt: 'asc' }],
    });

    return turnos.map(serializeTurno);
  });

  app.post('/turnos', { preHandler: appointmentAccess }, async (request, reply) => {
    const createOptions = turnoCreateRequestSchema.parse(request.body ?? {});
    const rawBody = (request.body ?? {}) as Partial<z.infer<typeof turnoSchema>>;
    if (!rawBody.barberoId) {
      return reply.badRequest('Debes seleccionar un barbero para crear el turno.');
    }
    const input = turnoSchema.parse(request.body);
    const { barberiaId, sucursalId } = request.tenant!;
    const scopedBarberoId = getScopedBarberoId(request);
    const activeSucursalId = requireConcreteSucursal(reply, sucursalId);

    if (!activeSucursalId) {
      return;
    }

    if (request.tenant!.role === 'BARBERO' && !scopedBarberoId) {
      return reply.forbidden('No pudimos vincular tu usuario con un barbero activo en esta barbería.');
    }

    if (scopedBarberoId && input.barberoId !== scopedBarberoId) {
      return reply.forbidden('Solo puedes crear turnos para tu propia agenda.');
    }

    validateTimeRange(input);

    const { cliente, barbero, servicio } = await validateTurnoReferences({
      barberiaId,
      clienteId: input.clienteId,
      barberoId: input.barberoId,
      servicioId: input.servicioId,
    });

    if (!cliente || !barbero || !servicio) {
      return reply.badRequest(buildInvalidTurnoReferenceMessage({ cliente, barbero, servicio }));
    }

    try {
      assertTurnoFitsBarberoConfiguration({
        fecha: input.fecha,
        horaInicio: input.horaInicio,
        horaFin: input.horaFin,
        servicioId: input.servicioId,
        barbero,
      });
    } catch (error) {
      return reply.badRequest(error instanceof Error ? error.message : 'Configuración de agenda inválida para este barbero.');
    }

    const overlap = await enforceOverlapPolicy({
      barberiaId,
      barberoId: input.barberoId,
      fecha: input.fecha,
      horaInicio: input.horaInicio,
      horaFin: input.horaFin,
      forceOverlap: createOptions.forceOverlap,
    });
    if (overlap) {
      return reply.code(409).send(overlap);
    }

    const estadoAtencion = deriveAtencionEstado(input.estado, input.estadoAtencion);
    const estadoCobro = deriveCobroEstado({ estado: input.estado, current: input.estadoCobro });

    const turno = await prisma.turno.create({
      data: {
        barberiaId,
        sucursalId: activeSucursalId,
        clienteId: input.clienteId,
        barberoId: input.barberoId,
        servicioId: input.servicioId,
        fecha: new Date(input.fecha),
        horaInicio: input.horaInicio,
        horaFin: input.horaFin,
        estado: input.estado,
        estadoAtencion,
        estadoCobro,
        precioEstimado: input.precioEstimado || servicio.precio,
        precioFinal: input.precioFinal || null,
        observaciones: input.observaciones || null,
      },
        include: turnoWithRelationsInclude,
    });

    if (turno.estado === 'CONFIRMADO') {
      void sendAppointmentConfirmedEmail({
        turnoId: turno.id,
        barberiaId,
        cuentaId: request.tenant!.accountId,
        requestedByUserId: request.authUser!.id,
      }).catch(() => undefined);

      void sendAppointmentConfirmedWhatsApp({
        turnoId: turno.id,
        barberiaId,
        cuentaId: request.tenant!.accountId,
        requestedByUserId: request.authUser!.id,
      }).catch(() => undefined);
    }

    return reply.code(201).send({
      ...serializeTurno(turno),
      notification: buildTurnUpdateNotification(turno),
    });
  });

  app.get('/turnos/:id', { preHandler: appointmentAccess }, async (request, reply) => {
    const params = request.params as { id: string };
    const scopedBarberoId = getScopedBarberoId(request);
    const turno = await prisma.turno.findFirst({
      where: {
        id: params.id,
        barberiaId: request.tenant!.barberiaId,
        barberoId: scopedBarberoId ?? undefined,
      },
      include: turnoInclude,
    });
    if (!turno) return reply.notFound('Turno no encontrado');
    return serializeTurno(turno);
  });

  async function updateTurno(request: any, reply: any) {
    const patchOptions = turnoPatchRequestSchema.parse(request.body ?? {});
    const params = request.params as { id: string };
    const input = turnoPatchSchema.parse(request.body);
    const scopedBarberoId = getScopedBarberoId(request);
    const activeSucursalId = requireConcreteSucursal(reply, request.tenant!.sucursalId);

    if (!activeSucursalId) {
      return;
    }
    const current = await findTurnoForScopedUpdate({
      turnoId: params.id,
      barberiaId: request.tenant!.barberiaId,
      scopedBarberoId,
    });
    if (!current) return reply.notFound('Turno no encontrado');

    if (scopedBarberoId && input.barberoId && input.barberoId !== scopedBarberoId) {
      return reply.forbidden('Solo puedes reasignar turnos a tu propia agenda.');
    }

    try {
      const result = await validateAndApplyTurnoUpdate({
        current,
        barberiaId: request.tenant!.barberiaId,
        activeSucursalId,
        patch: input,
        scopedBarberoId,
        forceOverlap: patchOptions.forceOverlap,
      });

      const turno = result.turno;

      if (current.estado !== 'CONFIRMADO' && turno.estado === 'CONFIRMADO') {
        void sendAppointmentConfirmedEmail({
          turnoId: turno.id,
          barberiaId: request.tenant!.barberiaId,
          cuentaId: request.tenant!.accountId,
          requestedByUserId: request.authUser!.id,
        }).catch(() => undefined);

        void sendAppointmentConfirmedWhatsApp({
          turnoId: turno.id,
          barberiaId: request.tenant!.barberiaId,
          cuentaId: request.tenant!.accountId,
          requestedByUserId: request.authUser!.id,
        }).catch(() => undefined);
      }

      if (result.didOperationalRescheduleOccur) {
        void sendAppointmentRescheduledEmail({
          turnoId: turno.id,
          barberiaId: request.tenant!.barberiaId,
          cuentaId: request.tenant!.accountId,
          requestedByUserId: request.authUser!.id,
          previousState: {
            fecha: current.fecha,
            horaInicio: current.horaInicio,
            barberoId: current.barberoId,
            servicioId: current.servicioId,
            sucursalId: current.sucursalId,
          },
        }).catch(() => undefined);

        void sendAppointmentRescheduledWhatsApp({
          turnoId: turno.id,
          barberiaId: request.tenant!.barberiaId,
          cuentaId: request.tenant!.accountId,
          requestedByUserId: request.authUser!.id,
          previousState: {
            fecha: current.fecha,
            horaInicio: current.horaInicio,
            barberoId: current.barberoId,
            servicioId: current.servicioId,
            sucursalId: current.sucursalId,
          },
        }).catch(() => undefined);
      }

      if (current.estado !== 'CANCELADO' && turno.estado === 'CANCELADO') {
        void sendAppointmentCancelledEmail({
          turnoId: turno.id,
          barberiaId: request.tenant!.barberiaId,
          cuentaId: request.tenant!.accountId,
          requestedByUserId: request.authUser!.id,
        }).catch(() => undefined);

        void sendAppointmentCancelledWhatsApp({
          turnoId: turno.id,
          barberiaId: request.tenant!.barberiaId,
          cuentaId: request.tenant!.accountId,
          requestedByUserId: request.authUser!.id,
        }).catch(() => undefined);
      }

      return {
        ...serializeTurno(turno),
        notification: buildTurnUpdateNotification(turno),
      };
    } catch (error) {
      if (error instanceof TurnoUpdateConflictError) {
        return reply.code(409).send(error.payload);
      }

      if (error instanceof TurnoUpdateValidationError) {
        return reply.badRequest(error.message);
      }

      return reply.badRequest(error instanceof Error ? error.message : 'No se pudo actualizar el turno.');
    }
  }

  app.put('/turnos/:id', { preHandler: appointmentAccess }, updateTurno);
  app.patch('/turnos/:id', { preHandler: appointmentAccess }, updateTurno);

  app.patch('/turnos/:id/estado', { preHandler: appointmentAccess }, async (request, reply) => {
    const params = request.params as { id: string };
    const input = appointmentStateSchema.parse(request.body);
    const scopedBarberoId = getScopedBarberoId(request);
    const current = await prisma.turno.findFirst({
      where: {
        id: params.id,
        barberiaId: request.tenant!.barberiaId,
        barberoId: scopedBarberoId ?? undefined,
      },
    });

    if (!current) {
      return reply.notFound('Turno no encontrado');
    }

    const estado = input.estado ?? current.estado;
    if (estado === 'CANCELADO') {
      const cancellation = await cancelTurnoWithSideEffects({
        turnoId: current.id,
        barberiaId: request.tenant!.barberiaId,
        cuentaId: request.tenant!.accountId,
        requestedByUserId: request.authUser!.id,
      });

      if (!cancellation) {
        return reply.notFound('Turno no encontrado');
      }

      return serializeTurno(cancellation.turno);
    }

    const estadoAtencion = input.estadoAtencion ?? deriveAtencionEstado(estado, current.estadoAtencion);
    const estadoCobro = input.estadoCobro ?? deriveCobroEstado({
      estado,
      current: current.estadoCobro,
      movimientoCajaId: current.movimientoCajaId,
    });

    const turno = await prisma.turno.update({
      where: { id: current.id },
      data: { estado, estadoAtencion, estadoCobro },
      include: turnoInclude,
    });

    if (current.estado !== 'CONFIRMADO' && turno.estado === 'CONFIRMADO') {
      void sendAppointmentConfirmedWhatsApp({
        turnoId: turno.id,
        barberiaId: request.tenant!.barberiaId,
        cuentaId: request.tenant!.accountId,
        requestedByUserId: request.authUser!.id,
      }).catch(() => undefined);
    }
    return serializeTurno(turno);
  });

  app.post('/turnos/:id/marcar-atendido', { preHandler: appointmentAccess }, async (request, reply) => {
    const params = request.params as { id: string };
    const scopedBarberoId = getScopedBarberoId(request);
    const current = await prisma.turno.findFirst({
      where: {
        id: params.id,
        barberiaId: request.tenant!.barberiaId,
        barberoId: scopedBarberoId ?? undefined,
      },
      include: turnoInclude,
    });

    if (!current) {
      return reply.notFound('Turno no encontrado');
    }

    const turno = await prisma.turno.update({
      where: { id: current.id },
      data: {
        estado: 'ATENDIDO',
        estadoAtencion: 'ATENDIDO',
        estadoCobro: current.movimientoCajaId ? 'COBRADO' : 'PENDIENTE',
      },
      include: turnoInclude,
    });

    return serializeTurno(turno);
  });

  app.delete('/turnos/:id', { preHandler: appointmentAccess }, async (request, reply) => {
    const params = request.params as { id: string };
    const scopedBarberoId = getScopedBarberoId(request);
    const result = await prisma.turno.deleteMany({
      where: {
        id: params.id,
        barberiaId: request.tenant!.barberiaId,
        barberoId: scopedBarberoId ?? undefined,
      },
    });
    if (!result.count) return reply.notFound('Turno no encontrado');
    return { ok: true };
  });

  app.post('/turnos/:id/generar-movimiento', { preHandler: appointmentAccess }, async (request, reply) => {
    const params = request.params as { id: string };
    const { barberiaId, sucursalId } = request.tenant!;
    const input = movimientoTurnoSchema.parse(request.body ?? {});
    const scopedBarberoId = getScopedBarberoId(request);
    const activeSucursalId = requireConcreteSucursal(reply, sucursalId);

    if (!activeSucursalId) {
      return;
    }

    const turno = await prisma.turno.findFirst({
      where: {
        id: params.id,
        barberiaId,
        barberoId: scopedBarberoId ?? undefined,
      },
      include: turnoInclude,
    });

    if (!turno) return reply.notFound('Turno no encontrado');
    if (turno.estadoAtencion !== 'ATENDIDO' && turno.estado !== 'ATENDIDO') {
      return reply.badRequest('Solo se puede generar movimiento para turnos atendidos');
    }
    if (turno.movimientoCajaId || turno.movimientoCaja) return reply.conflict('El turno ya tiene un movimiento generado');

    const movimiento = await prisma.movimientoCaja.create({
      data: {
        barberiaId,
        sucursalId: activeSucursalId,
        fecha: turno.fecha,
        tipo: 'INGRESO',
        categoria: 'SERVICIO',
        descripcion: `Turno ${turno.servicio.nombre}`,
        clienteId: turno.clienteId,
        barberoId: turno.barberoId,
        servicioId: turno.servicioId,
        turnoId: turno.id,
        importe: turno.precioFinal ?? turno.precioEstimado,
        medioPago: input.medioPago ?? 'EFECTIVO',
        estado: 'CONFIRMADO',
      },
    });

    await prisma.turno.update({
      where: { id: turno.id },
      data: {
        movimientoCajaId: movimiento.id,
        estadoCobro: 'COBRADO',
      },
    });

    return { ok: true, movimientoId: movimiento.id };
  });
}
