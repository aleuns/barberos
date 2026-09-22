import crypto from 'node:crypto';
import { Prisma } from '@prisma/client';
import { normalizeWhatsappPhone } from '@barberos/shared';
import { prisma } from '../lib/prisma';
import { resolveCommunicationProvider } from './communication-providers.service';
import { enqueueWahaOutboundMessage, processWahaOutboundDelivery } from './waha-outbound-delivery.service';
import { resolveOutgoingWhatsAppRuntimeByChannelId } from './whatsapp-channel.service';

export type AppointmentNotificationEvent = 'BOOKING_CONFIRMED' | 'BOOKING_PENDING_APPROVAL' | 'BOOKING_CANCELLED' | 'BOOKING_RESCHEDULED_CONFIRMED' | 'BOOKING_RESCHEDULED_PENDING_APPROVAL' | 'BOOKING_REMINDER';
type NotificationInput = { turnoId: string; barberiaId: string; cuentaId: string; event: AppointmentNotificationEvent; version?: string };
const LEASE_MS = 60_000;
const MAX_ATTEMPTS = 6;

function content(event: AppointmentNotificationEvent, turno: { cliente: { nombre: string }; fecha: Date; horaInicio: string; servicio: { nombre: string } }) {
  // fecha stores the appointment's civil day, not a timezone-convertible instant.
  const when = new Intl.DateTimeFormat('es-AR', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'UTC' }).format(turno.fecha);
  const prefix = `Hola ${turno.cliente.nombre}, `;
  if (event === 'BOOKING_PENDING_APPROVAL' || event === 'BOOKING_RESCHEDULED_PENDING_APPROVAL') return `${prefix}recibimos tu solicitud para ${turno.servicio.nombre} el ${when} a las ${turno.horaInicio}. Queda pendiente de aprobación del salón.`;
  if (event === 'BOOKING_CANCELLED') return `${prefix}tu turno del ${when} a las ${turno.horaInicio} fue cancelado.`;
  if (event === 'BOOKING_REMINDER') return `${prefix}te recordamos tu turno de ${turno.servicio.nombre} mañana, ${when} a las ${turno.horaInicio}.`;
  if (event === 'BOOKING_RESCHEDULED_CONFIRMED') return `${prefix}tu turno fue reprogramado y confirmado para ${when} a las ${turno.horaInicio}.`;
  return `${prefix}tu turno de ${turno.servicio.nombre} quedó confirmado para ${when} a las ${turno.horaInicio}.`;
}

function semanticVersion(turno: { estado: string; fecha: Date; horaInicio: string; horaFin: string; barberoId: string; servicioId: string }, event: AppointmentNotificationEvent) {
  // Transport snapshots (phone, channel, provider) and caller operation IDs do
  // not describe an appointment notification. Its identity is the semantic
  // event plus the appointment state shown to the customer.
  return JSON.stringify([
    event,
    turno.estado,
    turno.fecha.toISOString().slice(0, 10),
    turno.horaInicio,
    turno.horaFin,
    turno.barberoId,
    turno.servicioId,
  ]);
}

export async function invalidateFutureAppointmentNotifications(input: {
  turnoId: string;
  barberiaId: string;
  reason: 'APPOINTMENT_RESCHEDULED' | 'APPOINTMENT_CANCELLED';
}, tx: Prisma.TransactionClient = prisma) {
  const intents = await tx.appointmentNotificationIntent.findMany({
    where: {
      turnoId: input.turnoId,
      barberiaId: input.barberiaId,
      eventType: 'BOOKING_REMINDER',
      status: { in: ['PENDING', 'FAILED', 'PROCESSING', 'QUEUED'] },
    },
    select: { id: true, conversationMessageId: true },
  });
  if (!intents.length) return 0;
  await tx.appointmentNotificationIntent.updateMany({
    where: { id: { in: intents.map((intent) => intent.id) } },
    data: { status: 'BLOCKED', lastError: input.reason, nextAttemptAt: null, leaseOwner: null, leaseExpiresAt: null },
  });
  const messageIds = intents.flatMap((intent) => intent.conversationMessageId ? [intent.conversationMessageId] : []);
  if (messageIds.length) {
    await tx.conversationOutboundDelivery.updateMany({
      where: { conversationMessageId: { in: messageIds }, status: { in: ['PENDING', 'FAILED'] } },
      data: { status: 'FAILED', nextAttemptAt: null, lastError: input.reason, leaseOwner: null, leaseExpiresAt: null },
    });
  }
  return intents.length;
}

export async function createAppointmentNotificationIntent(input: NotificationInput, tx: Prisma.TransactionClient = prisma) {
  const turno = await tx.turno.findFirst({ where: { id: input.turnoId, barberiaId: input.barberiaId, barberia: { cuentaId: input.cuentaId } }, include: { cliente: true, servicio: true } });
  if (!turno) return null;
  const textBody = content(input.event, turno);
  if (input.version) {
    // Compatibility for historical callers and migration fixtures. Production
    // appointment writers use the canonical state version below.
    const legacyPrefix = `${turno.id}:${input.event}:`;
    const legacyCandidates = await tx.appointmentNotificationIntent.findMany({ where: { turnoId: turno.id, barberiaId: input.barberiaId, cuentaId: input.cuentaId, eventType: input.event, eventKey: { startsWith: `${legacyPrefix}${input.version}:` } } });
    const legacy = legacyCandidates.find((candidate) => candidate.eventKey.slice(legacyPrefix.length).split(':').slice(0, -2).join(':') === input.version);
    if (legacy) return legacy;
  } else {
    // Preserve a pre-R3 intent that already represents the same
    // customer-facing event, even if its old eventKey had caller metadata.
    const existing = await tx.appointmentNotificationIntent.findFirst({
      where: { turnoId: turno.id, barberiaId: input.barberiaId, cuentaId: input.cuentaId, eventType: input.event, textBody },
      orderBy: { createdAt: 'asc' },
    });
    if (existing) return existing;
  }
  const recipient = normalizeWhatsappPhone(turno.cliente.telefono ?? null);
  const scope = { ownerType: 'ACCOUNT' as const, useCase: 'TENANT_BOOKING' as const, accountId: input.cuentaId, barberiaId: input.barberiaId };
  const channel = await tx.whatsAppChannel.findFirst({ where: { ...scope, status: 'CONECTADO' }, orderBy: [{ connectedAt: 'desc' }, { createdAt: 'desc' }] })
    ?? await tx.whatsAppChannel.findFirst({ where: scope, orderBy: [{ updatedAt: 'desc' }, { createdAt: 'desc' }] });
  const eventKey = JSON.stringify([input.cuentaId, input.barberiaId, turno.id, input.version ?? semanticVersion(turno, input.event)]);
  const blocked = !turno.cliente.acceptsTransactionalNotifications ? 'CUSTOMER_NOTIFICATIONS_DISABLED'
    : !recipient ? 'CUSTOMER_PHONE_MISSING' : !channel ? 'WHATSAPP_ACCOUNT_CHANNEL_NOT_CONNECTED' : null;
  return tx.appointmentNotificationIntent.upsert({
    // A nonempty no-op update keeps this a PostgreSQL INSERT ... ON CONFLICT.
    // Prisma emulates an empty update with read/create, which races concurrent callers.
    where: { eventKey }, update: { eventKey },
    create: { turnoId: turno.id, barberiaId: input.barberiaId, cuentaId: input.cuentaId, eventType: input.event, eventKey, recipient, whatsappChannelId: channel?.id ?? null, provider: channel?.provider ?? null, textBody, status: blocked ? 'BLOCKED' : 'PENDING', lastError: blocked, nextAttemptAt: blocked ? null : new Date() },
  });
}

async function synchronizeWahaIntent(intentId: string) {
  const intent = await prisma.appointmentNotificationIntent.findUnique({ where: { id: intentId }, include: { conversationMessage: { include: { deliveries: true } } } });
  if (!intent?.conversationMessageId || intent.provider !== 'WAHA') return null;
  const delivery = intent.conversationMessage?.deliveries[0];
  if (!delivery) return null;
  const status = delivery.status === 'SENT' ? 'SENT' : delivery.status === 'UNKNOWN' ? 'UNKNOWN'
    : delivery.status === 'FAILED' && !delivery.nextAttemptAt ? 'FAILED' : 'QUEUED';
  await prisma.appointmentNotificationIntent.updateMany({
    where: { id: intent.id, conversationMessageId: intent.conversationMessageId, status: { in: ['QUEUED', 'UNKNOWN', 'FAILED'] } },
    data: { status, externalMessageId: delivery.externalMessageId, sentAt: delivery.sentAt, lastError: delivery.lastError, nextAttemptAt: null },
  });
  return delivery;
}

export async function deliverAppointmentNotification(intentId: string, workerId = `appointment-notification-${crypto.randomUUID()}`) {
  // Once handed to WAHA's durable delivery, only that delivery may retry transport.
  if (await synchronizeWahaIntent(intentId)) return null;
  const now = new Date();
  const owner = `${workerId}:${crypto.randomUUID()}`;
  const prepared = await prisma.$transaction(async (tx) => {
    const claimed = await tx.appointmentNotificationIntent.updateMany({
      where: { id: intentId, conversationMessageId: null, attemptCount: { lt: MAX_ATTEMPTS }, OR: [{ status: { in: ['PENDING', 'FAILED'] }, nextAttemptAt: { lte: now } }, { status: 'PROCESSING', leaseExpiresAt: { lte: now } }] },
      data: { status: 'PROCESSING', leaseOwner: owner, leaseExpiresAt: new Date(now.getTime() + LEASE_MS), attemptCount: { increment: 1 } },
    });
    if (claimed.count !== 1) return null;
    const intent = await tx.appointmentNotificationIntent.findFirstOrThrow({ where: { id: intentId, status: 'PROCESSING', leaseOwner: owner }, include: { turno: { include: { cliente: true, servicio: true, barberia: true } }, whatsappChannel: true } });
    const finish = async (data: Prisma.AppointmentNotificationIntentUncheckedUpdateManyInput) => {
      const result = await tx.appointmentNotificationIntent.updateMany({ where: { id: intent.id, status: 'PROCESSING', leaseOwner: owner }, data });
      if (result.count !== 1) throw new Error('APPOINTMENT_NOTIFICATION_LEASE_LOST');
    };
    const channel = intent.whatsappChannel;
    const expectedState = intent.eventType.includes('PENDING_APPROVAL') ? 'PENDIENTE' : intent.eventType === 'BOOKING_CANCELLED' ? 'CANCELADO' : 'CONFIRMADO';
    const blocked = intent.turno.barberiaId !== intent.barberiaId || intent.turno.barberia.cuentaId !== intent.cuentaId ? 'APPOINTMENT_TENANT_MISMATCH'
      : !intent.turno.cliente.acceptsTransactionalNotifications ? 'CUSTOMER_NOTIFICATIONS_DISABLED'
      : intent.turno.estado !== expectedState || content(intent.eventType as AppointmentNotificationEvent, intent.turno) !== intent.textBody ? 'APPOINTMENT_NOTIFICATION_SUPERSEDED'
      : !intent.recipient || !channel || channel.ownerType !== 'ACCOUNT' || channel.useCase !== 'TENANT_BOOKING' || channel.accountId !== intent.cuentaId || channel.barberiaId !== intent.barberiaId || channel.status !== 'CONECTADO' || channel.provider !== intent.provider ? 'WHATSAPP_ACCOUNT_CHANNEL_UNAVAILABLE'
      : !['WAHA', 'META_CLOUD'].includes(intent.provider ?? '') ? 'WHATSAPP_PROVIDER_UNSUPPORTED' : null;
    if (blocked) {
      const retryable = blocked === 'WHATSAPP_ACCOUNT_CHANNEL_UNAVAILABLE' && channel?.ownerType === 'ACCOUNT' && channel.accountId === intent.cuentaId && channel.barberiaId === intent.barberiaId && channel.provider === intent.provider && intent.attemptCount < MAX_ATTEMPTS;
      await finish({ status: retryable ? 'FAILED' : 'BLOCKED', lastError: blocked, leaseOwner: null, leaseExpiresAt: null, nextAttemptAt: retryable ? new Date(now.getTime() + Math.min(15 * 60_000, 30_000 * 2 ** intent.attemptCount)) : null });
      return null;
    }
    if (intent.provider === 'META_CLOUD') {
      const lastInbound = await tx.conversationThread.findFirst({ where: { cuentaId: intent.cuentaId, barberiaId: intent.barberiaId, whatsappChannelId: channel!.id, participantNormalizedPhone: intent.recipient, lastInboundAt: { gte: new Date(now.getTime() - 24 * 60 * 60 * 1000), lte: now } }, select: { id: true } });
      if (!lastInbound) {
        await finish({ status: 'BLOCKED', lastError: 'META_TEMPLATE_REQUIRED_NOT_CONFIGURED', leaseOwner: null, leaseExpiresAt: null, nextAttemptAt: null });
        return null;
      }
    }
    // Serialize thread creation for different events addressed to the same customer.
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`appointment-thread:${channel!.id}:${intent.turno.clienteId}`}, 0))`;
    let thread = await tx.conversationThread.findFirst({ where: { whatsappChannelId: channel!.id, cuentaId: intent.cuentaId, barberiaId: intent.barberiaId, participantNormalizedPhone: intent.recipient } });
    if (!thread) thread = await tx.conversationThread.upsert({
      where: { externalContactKey: `transactional:${channel!.id}:${intent.turno.clienteId}` }, update: {},
      create: { channel: 'WHATSAPP', provider: intent.provider!, whatsappChannelId: channel!.id, externalContactKey: `transactional:${channel!.id}:${intent.turno.clienteId}`, externalContactId: intent.recipient, participantPhone: intent.recipient, participantNormalizedPhone: intent.recipient, participantKind: 'CLIENTE', clienteId: intent.turno.clienteId, cuentaId: intent.cuentaId, barberiaId: intent.barberiaId, sucursalId: intent.turno.sucursalId, mode: 'WAITING_USER' },
    });
    if (thread.cuentaId !== intent.cuentaId || thread.barberiaId !== intent.barberiaId || thread.whatsappChannelId !== channel!.id) throw new Error('APPOINTMENT_THREAD_SCOPE_MISMATCH');
    if (intent.provider === 'WAHA') {
      const delivery = await enqueueWahaOutboundMessage({ thread, recipient: intent.recipient!, text: intent.textBody!, actorKind: 'OWNER', metadata: { appointmentNotificationIntentId: intent.id, event: intent.eventType } }, tx);
      await finish({ status: 'QUEUED', conversationMessageId: delivery.conversationMessageId, nextAttemptAt: null, leaseOwner: null, leaseExpiresAt: null, lastError: null });
      return { intent, deliveryId: delivery.id, messageId: delivery.conversationMessageId, owner };
    }
    const message = await tx.conversationMessage.create({ data: { threadId: thread.id, channel: 'WHATSAPP', provider: 'META_CLOUD', direction: 'OUTBOUND', kind: 'TEXT', actorKind: 'OWNER', textBody: intent.textBody, externalStatus: 'pending', clienteId: intent.turno.clienteId, cuentaId: intent.cuentaId, barberiaId: intent.barberiaId, sucursalId: intent.turno.sucursalId, payloadJson: { metadata: { appointmentNotificationIntentId: intent.id, event: intent.eventType } } } });
    await tx.conversationThread.update({ where: { id: thread.id }, data: { lastMessageAt: now, lastOutboundAt: now } });
    // Meta has no durable transport retry in this pilot. Once transport can start,
    // expiration or failure is UNKNOWN rather than another automatic send.
    await finish({ status: 'SENDING', conversationMessageId: message.id, nextAttemptAt: null, leaseExpiresAt: new Date(now.getTime() + LEASE_MS) });
    return { intent, deliveryId: null, messageId: message.id, owner };
  });
  if (!prepared) return null;
  if (prepared.deliveryId) {
    const result = await processWahaOutboundDelivery(prepared.deliveryId).catch(() => null);
    await synchronizeWahaIntent(intentId);
    return result;
  }
  try {
    const runtime = await resolveOutgoingWhatsAppRuntimeByChannelId(prepared.intent.whatsappChannelId!);
    if (runtime.channel.ownerType !== 'ACCOUNT' || runtime.channel.accountId !== prepared.intent.cuentaId || runtime.channel.barberiaId !== prepared.intent.barberiaId || runtime.provider !== 'META_CLOUD') throw new Error('WHATSAPP_ACCOUNT_CHANNEL_UNAVAILABLE');
    const result = await resolveCommunicationProvider({ channel: 'WHATSAPP', provider: 'META_CLOUD' }).sendTextMessage({ channel: 'WHATSAPP', provider: 'META_CLOUD', to: `+${prepared.intent.recipient}`, text: prepared.intent.textBody!, requiredOwnerType: 'ACCOUNT', whatsappRuntimeOverride: { phoneNumberId: runtime.phoneNumberId, accessToken: runtime.accessToken } });
    if (!result.accepted) throw new Error('META_DELIVERY_NOT_CONFIRMED');
    await prisma.$transaction(async (tx) => {
      const done = await tx.appointmentNotificationIntent.updateMany({ where: { id: intentId, status: 'SENDING', leaseOwner: prepared.owner }, data: { status: 'SENT', externalMessageId: result.externalMessageId, sentAt: new Date(), leaseOwner: null, leaseExpiresAt: null, lastError: null } });
      if (done.count !== 1) throw new Error('APPOINTMENT_NOTIFICATION_LEASE_LOST');
      await tx.conversationMessage.update({ where: { id: prepared.messageId }, data: { externalMessageId: result.externalMessageId, externalStatus: 'sent' } });
    });
    return result;
  } catch {
    await prisma.appointmentNotificationIntent.updateMany({ where: { id: intentId, status: 'SENDING', leaseOwner: prepared.owner }, data: { status: 'UNKNOWN', lastError: 'META_DELIVERY_OUTCOME_UNKNOWN', nextAttemptAt: null, leaseOwner: null, leaseExpiresAt: null } });
    return null;
  }
}

export async function enqueueAndDeliverAppointmentNotification(input: NotificationInput) {
  const intent = await createAppointmentNotificationIntent(input);
  if (!intent || intent.status !== 'PENDING') return intent;
  await deliverAppointmentNotification(intent.id).catch(() => undefined);
  return prisma.appointmentNotificationIntent.findUnique({ where: { id: intent.id } });
}

function appointmentStartsAt(turno: { fecha: Date; horaInicio: string }) {
  const [hour, minute] = turno.horaInicio.split(':').map(Number);
  return new Date(Date.UTC(
    turno.fecha.getUTCFullYear(), turno.fecha.getUTCMonth(), turno.fecha.getUTCDate(),
    Number.isFinite(hour) ? hour : 0, Number.isFinite(minute) ? minute : 0,
  ));
}

export async function runAppointmentReminder24hSweep(input: { now?: Date; limit?: number } = {}) {
  const now = input.now ?? new Date();
  const windowStart = new Date(now.getTime() + 23 * 60 * 60 * 1000);
  const windowEnd = new Date(now.getTime() + 25 * 60 * 60 * 1000);
  const startDay = new Date(Date.UTC(windowStart.getUTCFullYear(), windowStart.getUTCMonth(), windowStart.getUTCDate()));
  const endExclusive = new Date(Date.UTC(windowEnd.getUTCFullYear(), windowEnd.getUTCMonth(), windowEnd.getUTCDate() + 1));
  const turnos = await prisma.turno.findMany({
    where: { estado: 'CONFIRMADO', fecha: { gte: startDay, lt: endExclusive } },
    include: { barberia: { select: { cuentaId: true } } },
    orderBy: [{ fecha: 'asc' }, { horaInicio: 'asc' }, { createdAt: 'asc' }],
    take: Math.max(1, Math.min(input.limit ?? 200, 500)),
  });
  const candidates = turnos.filter((turno) => {
    const startsAt = appointmentStartsAt(turno).getTime();
    return startsAt >= windowStart.getTime() && startsAt <= windowEnd.getTime();
  });
  const results = await Promise.all(candidates.map(async (turno) => {
    if (!turno.barberia.cuentaId) {
      return { turnoId: turno.id, intentId: null, status: 'BLOCKED', skipped: true };
    }
    const cuentaId = turno.barberia.cuentaId;
    const intent = await prisma.$transaction((tx) => createAppointmentNotificationIntent({
      turnoId: turno.id,
      barberiaId: turno.barberiaId,
      cuentaId,
      event: 'BOOKING_REMINDER',
    }, tx));
    return {
      turnoId: turno.id,
      intentId: intent?.id ?? null,
      status: intent?.status ?? 'BLOCKED',
      skipped: !intent || intent.status === 'BLOCKED',
    };
  }));
  return {
    now: now.toISOString(),
    windowStart: windowStart.toISOString(),
    windowEnd: windowEnd.toISOString(),
    examined: turnos.length,
    candidates: candidates.length,
    queued: results.filter((result) => ['PENDING', 'FAILED'].includes(result.status)).length,
    skipped: results.filter((result) => result.skipped).length,
    failed: 0,
    results,
  };
}

export async function recoverAppointmentNotificationIntents(limit = 20) {
  const now = new Date();
  await prisma.appointmentNotificationIntent.updateMany({ where: { status: 'SENDING', leaseExpiresAt: { lte: now } }, data: { status: 'UNKNOWN', lastError: 'META_DELIVERY_OUTCOME_UNKNOWN', leaseOwner: null, leaseExpiresAt: null, nextAttemptAt: null } });
  const intents = await prisma.appointmentNotificationIntent.findMany({ where: { attemptCount: { lt: MAX_ATTEMPTS }, OR: [{ status: { in: ['PENDING', 'FAILED'] }, conversationMessageId: null, nextAttemptAt: { lte: now } }, { status: 'PROCESSING', leaseExpiresAt: { lte: now } }] }, take: Math.max(1, Math.min(limit, 100)), orderBy: { createdAt: 'asc' }, select: { id: true } });
  for (const intent of intents) {
    try { await deliverAppointmentNotification(intent.id); } catch {
      // Preparation transaction rolled back: there is no message or external send.
      await prisma.appointmentNotificationIntent.updateMany({ where: { id: intent.id, conversationMessageId: null, attemptCount: { lt: MAX_ATTEMPTS }, OR: [{ status: { in: ['PENDING', 'FAILED'] }, nextAttemptAt: { lte: now } }, { status: 'PROCESSING', leaseExpiresAt: { lte: now } }] }, data: { status: 'FAILED', leaseOwner: null, leaseExpiresAt: null, lastError: 'APPOINTMENT_NOTIFICATION_PREPARATION_FAILED', nextAttemptAt: new Date(now.getTime() + 30_000), attemptCount: { increment: 1 } } });
    }
  }
  const queued = await prisma.appointmentNotificationIntent.findMany({ where: { provider: 'WAHA', conversationMessageId: { not: null }, status: { in: ['QUEUED', 'UNKNOWN', 'FAILED'] } }, take: Math.max(1, Math.min(limit, 100)), orderBy: { updatedAt: 'asc' }, select: { id: true } });
  for (const intent of queued) await synchronizeWahaIntent(intent.id);
  return intents.length;
}
