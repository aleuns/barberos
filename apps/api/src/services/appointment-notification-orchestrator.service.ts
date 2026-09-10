import crypto from 'node:crypto';
import { Prisma } from '@prisma/client';
import { normalizeWhatsappPhone } from '@barberos/shared';
import { prisma } from '../lib/prisma';
import { sendConversationTextMessage } from './conversation-engine.service';
import { getTenantAccountWhatsAppChannel } from './whatsapp-channel.service';

export type AppointmentNotificationEvent = 'BOOKING_CONFIRMED' | 'BOOKING_PENDING_APPROVAL' | 'BOOKING_CANCELLED' | 'BOOKING_RESCHEDULED_CONFIRMED' | 'BOOKING_RESCHEDULED_PENDING_APPROVAL' | 'BOOKING_REMINDER';
const LEASE_MS = 60_000;

function content(event: AppointmentNotificationEvent, turno: { cliente: { nombre: string }; fecha: Date; horaInicio: string; servicio: { nombre: string }; barberia: { nombre: string } }) {
  const when = new Intl.DateTimeFormat('es-AR', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'America/Argentina/Buenos_Aires' }).format(turno.fecha);
  const prefix = `Hola ${turno.cliente.nombre}, `;
  if (event === 'BOOKING_PENDING_APPROVAL' || event === 'BOOKING_RESCHEDULED_PENDING_APPROVAL') return `${prefix}recibimos tu solicitud para ${turno.servicio.nombre} el ${when} a las ${turno.horaInicio}. Queda pendiente de aprobación del salón.`;
  if (event === 'BOOKING_CANCELLED') return `${prefix}tu turno del ${when} a las ${turno.horaInicio} fue cancelado.`;
  if (event === 'BOOKING_REMINDER') return `${prefix}te recordamos tu turno de ${turno.servicio.nombre} mañana, ${when} a las ${turno.horaInicio}.`;
  if (event === 'BOOKING_RESCHEDULED_CONFIRMED') return `${prefix}tu turno fue reprogramado y confirmado para ${when} a las ${turno.horaInicio}.`;
  return `${prefix}tu turno de ${turno.servicio.nombre} quedó confirmado para ${when} a las ${turno.horaInicio}.`;
}
function eventKey(turnoId: string, event: AppointmentNotificationEvent, version: string, recipient: string, channelId: string) { return `${turnoId}:${event}:${version}:${recipient}:${channelId}`; }

export async function createAppointmentNotificationIntent(input: { turnoId: string; barberiaId: string; cuentaId: string; event: AppointmentNotificationEvent; version: string }) {
  const turno = await prisma.turno.findFirst({ where: { id: input.turnoId, barberiaId: input.barberiaId }, include: { cliente: true, servicio: true, barberia: true } });
  if (!turno) return null;
  const recipient = normalizeWhatsappPhone(turno.cliente.telefono ?? null);
  const channel = await getTenantAccountWhatsAppChannel({ accountId: input.cuentaId, barberiaId: input.barberiaId });
  const provider = channel?.provider ?? null;
  const key = eventKey(turno.id, input.event, input.version, recipient ?? 'missing', channel?.id ?? 'missing');
  const textBody = content(input.event, turno);
  try {
    return await prisma.appointmentNotificationIntent.upsert({ where: { eventKey: key }, create: { turnoId: turno.id, barberiaId: input.barberiaId, cuentaId: input.cuentaId, eventType: input.event, eventKey: key, recipient, whatsappChannelId: channel?.id ?? null, provider, textBody, status: !recipient ? 'BLOCKED' : !channel ? 'BLOCKED' : 'PENDING', lastError: !recipient ? 'CUSTOMER_PHONE_MISSING' : !channel ? 'WHATSAPP_ACCOUNT_CHANNEL_NOT_CONNECTED' : null, nextAttemptAt: recipient && channel ? new Date() : null }, update: {} });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') return prisma.appointmentNotificationIntent.findUniqueOrThrow({ where: { eventKey: key } });
    throw error;
  }
}

export async function deliverAppointmentNotification(intentId: string, workerId = `appointment-notification-${crypto.randomUUID()}`) {
  const now = new Date();
  const claimed = await prisma.appointmentNotificationIntent.updateMany({ where: { id: intentId, OR: [{ status: { in: ['PENDING', 'FAILED'] }, nextAttemptAt: { lte: now } }, { status: 'PROCESSING', leaseExpiresAt: { lt: now } }] }, data: { status: 'PROCESSING', leaseOwner: workerId, leaseExpiresAt: new Date(now.getTime() + LEASE_MS), attemptCount: { increment: 1 } } });
  if (claimed.count !== 1) return null;
  const intent = await prisma.appointmentNotificationIntent.findUniqueOrThrow({ where: { id: intentId }, include: { turno: { include: { cliente: true } }, whatsappChannel: true } });
  try {
    if (!intent.recipient || !intent.whatsappChannel || intent.whatsappChannel.ownerType !== 'ACCOUNT' || intent.whatsappChannel.accountId !== intent.cuentaId || intent.whatsappChannel.barberiaId !== intent.barberiaId || intent.whatsappChannel.status !== 'CONECTADO') throw new Error('WHATSAPP_ACCOUNT_CHANNEL_UNAVAILABLE');
    if (intent.provider === 'META_CLOUD') {
      const lastInbound = await prisma.conversationThread.findFirst({ where: { whatsappChannelId: intent.whatsappChannelId!, participantNormalizedPhone: intent.recipient, lastInboundAt: { gte: new Date(Date.now() - 24 * 60 * 60 * 1000) } }, select: { id: true } });
      if (!lastInbound) {
        await prisma.appointmentNotificationIntent.updateMany({ where: { id: intent.id, status: 'PROCESSING', leaseOwner: workerId }, data: { status: 'BLOCKED', lastError: 'META_TEMPLATE_REQUIRED_NOT_CONFIGURED', leaseOwner: null, leaseExpiresAt: null, nextAttemptAt: null } });
        return { blocked: true };
      }
    }
    let thread = await prisma.conversationThread.findFirst({ where: { whatsappChannelId: intent.whatsappChannelId!, clienteId: intent.turno.clienteId }, select: { id: true } });
    if (!thread) thread = await prisma.conversationThread.create({ data: { channel: 'WHATSAPP', provider: intent.provider ?? 'META_CLOUD', whatsappChannelId: intent.whatsappChannelId, externalContactKey: `transactional:${intent.whatsappChannelId}:${intent.turno.clienteId}`, externalContactId: intent.recipient, participantPhone: intent.recipient, participantNormalizedPhone: intent.recipient, participantKind: 'CLIENTE', clienteId: intent.turno.clienteId, cuentaId: intent.cuentaId, barberiaId: intent.barberiaId, sucursalId: intent.turno.sucursalId, mode: 'WAITING_USER' }, select: { id: true } });
    const result = await sendConversationTextMessage({ threadId: thread.id, channel: 'WHATSAPP', provider: intent.provider as 'WAHA' | 'META_CLOUD', to: `+${intent.recipient}`, text: intent.textBody ?? '', actorKind: 'OWNER', requiredOwnerType: 'ACCOUNT', recipientScope: 'CUSTOMER_FINAL', useCase: 'BOOKING', clienteId: intent.turno.clienteId, cuentaId: intent.cuentaId, barberiaId: intent.barberiaId, sucursalId: intent.turno.sucursalId, metadata: { appointmentNotificationIntentId: intent.id, event: intent.eventType } });
    await prisma.appointmentNotificationIntent.updateMany({ where: { id: intent.id, status: 'PROCESSING', leaseOwner: workerId }, data: { status: 'SENT', externalMessageId: result.externalMessageId, sentAt: new Date(), leaseOwner: null, leaseExpiresAt: null, nextAttemptAt: null, lastError: null } });
    return result;
  } catch (error) {
    await prisma.appointmentNotificationIntent.updateMany({ where: { id: intent.id, status: 'PROCESSING', leaseOwner: workerId }, data: { status: 'FAILED', lastError: (error instanceof Error ? error.message : 'NOTIFICATION_FAILED').slice(0, 500), nextAttemptAt: new Date(Date.now() + 30_000), leaseOwner: null, leaseExpiresAt: null } });
    throw error;
  }
}

export async function enqueueAndDeliverAppointmentNotification(input: { turnoId: string; barberiaId: string; cuentaId: string; event: AppointmentNotificationEvent; version: string }) {
  const intent = await createAppointmentNotificationIntent(input);
  if (!intent || intent.status !== 'PENDING') return intent;
  await deliverAppointmentNotification(intent.id).catch(() => undefined);
  return prisma.appointmentNotificationIntent.findUnique({ where: { id: intent.id } });
}
export async function recoverAppointmentNotificationIntents(limit = 20) {
  const now = new Date();
  const intents = await prisma.appointmentNotificationIntent.findMany({ where: { OR: [{ status: { in: ['PENDING', 'FAILED'] }, nextAttemptAt: { lte: now } }, { status: 'PROCESSING', leaseExpiresAt: { lt: now } }] }, take: limit, orderBy: { createdAt: 'asc' }, select: { id: true } });
  await Promise.allSettled(intents.map((intent) => deliverAppointmentNotification(intent.id)));
  return intents.length;
}
