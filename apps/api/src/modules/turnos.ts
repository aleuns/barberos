import type { Prisma } from '@prisma/client';
import { FastifyInstance } from 'fastify';
import { atencionEstadoSchema, buildNaiveDateStartValue, cobroEstadoSchema, formatLocalDateInputValue, medioPagoSchema, normalizeWhatsappPhone, turnoEstadoSchema, turnoPatchSchema, turnoSchema } from '@barberos/shared';
import { z } from 'zod';
import { DEFAULT_PUBLIC_BOOKING_AVAILABILITY } from '../lib/public-booking';
import { prisma } from '../lib/prisma';
import { requireAuth } from '../middlewares/auth';
import { requirePermission } from '../middlewares/permissions';
import { requireTenant } from '../middlewares/tenant';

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

function deriveAtencionEstado(estado: z.infer<typeof turnoEstadoSchema>, current?: z.infer<typeof atencionEstadoSchema>) {
  if (estado === 'ATENDIDO') return 'ATENDIDO' as const;
  if (estado === 'EN_ATENCION') return 'EN_ATENCION' as const;
  if (estado === 'CANCELADO') return 'CANCELADO' as const;
  if (estado === 'NO_ASISTIO') return 'NO_ASISTIO' as const;
  if (estado === 'BLOQUEADO') return 'PENDIENTE' as const;
  return current ?? 'PENDIENTE';
}

function deriveCobroEstado(input: { estado: z.infer<typeof turnoEstadoSchema>; movimientoCajaId?: string | null; current?: z.infer<typeof cobroEstadoSchema> }) {
  if (input.movimientoCajaId) return 'COBRADO' as const;
  if (input.estado === 'CANCELADO' || input.estado === 'NO_ASISTIO' || input.estado === 'BLOQUEADO') return 'NO_APLICA' as const;
  return input.current ?? 'PENDIENTE';
}

const turnoInclude = {
  cliente: true,
  barbero: true,
  servicio: true,
  movimientoCaja: true,
  approvedPublicBookingRequest: {
    select: {
      id: true,
      customerName: true,
    },
  },
} satisfies Prisma.TurnoInclude;

type TurnoWithRelations = Prisma.TurnoGetPayload<{
  include: typeof turnoInclude;
}>;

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

async function assertNoOverlap(params: {
  barberiaId: string;
  barberoId: string;
  fecha: string;
  horaInicio: string;
  horaFin: string;
  excludeId?: string;
}) {
  const dayStart = toDayStart(params.fecha);
  const dayEnd = toDayEnd(params.fecha);
  const turnos = await prisma.turno.findMany({
    where: {
      barberiaId: params.barberiaId,
      barberoId: params.barberoId,
      id: params.excludeId ? { not: params.excludeId } : undefined,
      fecha: { gte: dayStart, lt: dayEnd },
      estado: { notIn: ['CANCELADO', 'NO_ASISTIO'] },
    },
    select: { horaInicio: true, horaFin: true },
  });

  const conflict = turnos.some((turno) => hasOverlap(params.horaInicio, params.horaFin, turno.horaInicio, turno.horaFin));
  if (conflict) {
    throw new Error('El barbero ya tiene un turno en ese horario');
  }
}

async function findOverlapConflicts(params: {
  barberiaId: string;
  barberoId: string;
  fecha: string;
  horaInicio: string;
  horaFin: string;
  excludeId?: string;
}) {
  const dayStart = toDayStart(params.fecha);
  const dayEnd = toDayEnd(params.fecha);
  const turnos = await prisma.turno.findMany({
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

async function getAppointmentOverlapPolicy(barberiaId: string) {
  const settings = await prisma.barberiaSettings.findUnique({
    where: { barberiaId },
    select: { appointmentOverlapPolicy: true },
  });

  return settings?.appointmentOverlapPolicy ?? 'BLOCK';
}

async function enforceOverlapPolicy(params: {
  barberiaId: string;
  barberoId: string;
  fecha: string;
  horaInicio: string;
  horaFin: string;
  excludeId?: string;
  forceOverlap?: boolean;
}) {
  const conflicts = await findOverlapConflicts(params);
  if (conflicts.length === 0) {
    return null;
  }

  const policy = await getAppointmentOverlapPolicy(params.barberiaId);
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
    overlap: true,
    conflictingAppointments: conflicts,
    overlapPolicy: policy,
    canForce: policy === 'WARN',
  };
}

async function validateTurnoReferences(input: { barberiaId: string; clienteId: string; barberoId: string; servicioId: string }) {
  const [cliente, barbero, servicio] = await Promise.all([
    prisma.cliente.findFirst({ where: { id: input.clienteId, barberiaId: input.barberiaId, activo: true } }),
    prisma.barbero.findFirst({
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
    prisma.servicio.findFirst({ where: { id: input.servicioId, barberiaId: input.barberiaId, activo: true } }),
  ]);

  return { cliente, barbero, servicio };
}

function buildInvalidTurnoReferenceMessage(params: {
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

function validateTimeRange(input: { horaInicio: string; horaFin: string }) {
  if (!isQuarterHour(input.horaInicio) || !isQuarterHour(input.horaFin)) {
    throw new Error('Los turnos deben usar bloques de 15 minutos');
  }

  if (toMinutes(input.horaFin) <= toMinutes(input.horaInicio)) {
    throw new Error('La hora de fin debe ser mayor a la hora de inicio');
  }
}

function getScopedBarberoId(request: { tenant?: { role: string; barberoId: string | null } }) {
  return request.tenant?.role === 'BARBERO' ? request.tenant.barberoId : null;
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

function assertTurnoFitsBarberoConfiguration(params: {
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
    throw new Error('El servicio elegido no está habilitado para este barbero.');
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
    throw new Error('El horario elegido queda fuera de la agenda habilitada para este barbero.');
  }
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
      include: turnoInclude,
    });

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
    const current = await prisma.turno.findFirst({
      where: {
        id: params.id,
        barberiaId: request.tenant!.barberiaId,
        barberoId: scopedBarberoId ?? undefined,
      },
    });
    if (!current) return reply.notFound('Turno no encontrado');

    if (scopedBarberoId && input.barberoId && input.barberoId !== scopedBarberoId) {
      return reply.forbidden('Solo puedes reasignar turnos a tu propia agenda.');
    }

    const merged = {
      clienteId: input.clienteId ?? current.clienteId,
      barberoId: scopedBarberoId ?? input.barberoId ?? current.barberoId,
      servicioId: input.servicioId ?? current.servicioId,
      fecha: input.fecha ?? formatLocalDateInputValue(current.fecha),
      horaInicio: input.horaInicio ?? current.horaInicio,
      horaFin: input.horaFin ?? current.horaFin,
      estado: input.estado ?? current.estado,
      estadoAtencion: input.estadoAtencion ?? current.estadoAtencion,
      estadoCobro: input.estadoCobro ?? current.estadoCobro,
      precioEstimado: input.precioEstimado ?? current.precioEstimado,
      precioFinal: input.precioFinal ?? current.precioFinal,
      observaciones: input.observaciones ?? current.observaciones,
    };

    try {
      validateTimeRange({ horaInicio: merged.horaInicio, horaFin: merged.horaFin });
    } catch (error) {
      return reply.badRequest(error instanceof Error ? error.message : 'Horario inválido');
    }

    const { cliente, barbero, servicio } = await validateTurnoReferences({
      barberiaId: request.tenant!.barberiaId,
      clienteId: merged.clienteId,
      barberoId: merged.barberoId,
      servicioId: merged.servicioId,
    });

    if (!cliente || !barbero || !servicio) {
      return reply.badRequest(buildInvalidTurnoReferenceMessage({ cliente, barbero, servicio }));
    }

    try {
      assertTurnoFitsBarberoConfiguration({
        fecha: merged.fecha,
        horaInicio: merged.horaInicio,
        horaFin: merged.horaFin,
        servicioId: merged.servicioId,
        barbero,
      });
    } catch (error) {
      return reply.badRequest(error instanceof Error ? error.message : 'Configuración de agenda inválida para este barbero.');
    }

    const overlap = await enforceOverlapPolicy({
      barberiaId: request.tenant!.barberiaId,
      barberoId: merged.barberoId,
      fecha: merged.fecha,
      horaInicio: merged.horaInicio,
      horaFin: merged.horaFin,
      excludeId: current.id,
      forceOverlap: patchOptions.forceOverlap,
    });
    if (overlap) {
      return reply.code(409).send(overlap);
    }

    const estadoAtencion = input.estadoAtencion ?? deriveAtencionEstado(merged.estado, merged.estadoAtencion);
    const estadoCobro = input.estadoCobro ?? deriveCobroEstado({
      estado: merged.estado,
      current: merged.estadoCobro,
      movimientoCajaId: current.movimientoCajaId,
    });

    const turno = await prisma.turno.update({
      where: { id: current.id },
      data: {
        sucursalId: activeSucursalId,
        fecha: new Date(merged.fecha),
        horaInicio: merged.horaInicio,
        horaFin: merged.horaFin,
        estado: merged.estado,
        estadoAtencion,
        estadoCobro,
        precioEstimado: merged.precioEstimado,
        precioFinal: merged.precioFinal,
        observaciones: merged.observaciones,
        clienteId: merged.clienteId,
        barberoId: merged.barberoId,
        servicioId: merged.servicioId,
      },
      include: turnoInclude,
    });

    return {
      ...serializeTurno(turno),
      notification: buildTurnUpdateNotification(turno),
    };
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
