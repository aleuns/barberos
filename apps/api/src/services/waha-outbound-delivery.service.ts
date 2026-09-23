import crypto from 'node:crypto';
import { ConversationDeliveryStatus, ConversationThread, Prisma } from '@prisma/client';
import { prisma } from '../lib/prisma';
import { resolveCommunicationProvider, type ConversationActorKind } from './communication-providers.service';
import { resolveOutgoingWahaRuntimeByChannelId } from './whatsapp-channel.service';

const LEASE_MS = 60_000;
const MAX_ATTEMPTS = 6;
const AUTOMATED_SOURCES = new Set(['whatsapp_booking_assistant_waha', 'whatsapp_booking_assistant']);

export function normalizeWahaRecipient(value: string) {
  return value.includes('@') ? value.trim() : `${value.replace(/\D/g, '')}@c.us`;
}
function retryAt(attempt: number) {
  return new Date(Date.now() + Math.min(15 * 60_000, 5_000 * 2 ** Math.min(attempt, 8)));
}
export async function lockConversationAutomation(tx: Prisma.TransactionClient, threadId: string) {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`conversation-automation:${threadId}`}, 0))`;
}
export async function lockWahaDestination(tx: Prisma.TransactionClient, channelId: string, recipient: string) {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`waha:${channelId}:${normalizeWahaRecipient(recipient)}`}, 0))`;
}
function messageExternalId(channelId: string, externalId: string | null) {
  return externalId ? `waha:${channelId}:${externalId}` : null;
}
export function isAutomatedConversationMessage(message: { payloadJson: Prisma.JsonValue | null }) {
  const payload = message.payloadJson as { metadata?: { automation?: unknown; source?: unknown } } | null;
  return payload?.metadata?.automation === 'BOT'
    || (typeof payload?.metadata?.source === 'string' && AUTOMATED_SOURCES.has(payload.metadata.source));
}
function isHumanPaused(mode: string) {
  return ['HANDOFF_REQUESTED', 'HUMAN_ACTIVE', 'RESOLVED'].includes(mode);
}

// Callers own the transaction, including any business effect referencing this message.
export async function enqueueWahaOutboundMessage(input: {
  thread: Pick<ConversationThread, 'id' | 'whatsappChannelId' | 'participantKind' | 'participantUserId' | 'clienteId' | 'barberoId' | 'cuentaId' | 'barberiaId' | 'sucursalId'>; text: string; recipient: string; actorKind?: ConversationActorKind;
  participantUserId?: string | null; clienteId?: string | null; barberoId?: string | null;
  cuentaId?: string | null; barberiaId?: string | null; sucursalId?: string | null;
  metadata?: Prisma.InputJsonValue;
}, tx: Prisma.TransactionClient) {
  if (!input.thread.whatsappChannelId) throw new Error('WAHA_DELIVERY_MISSING_CHANNEL');
  const thread = input.thread;
  const message = await tx.conversationMessage.create({ data: {
    threadId: thread.id, channel: 'WHATSAPP', provider: 'WAHA', direction: 'OUTBOUND', kind: 'TEXT',
    textBody: input.text, payloadJson: { metadata: input.metadata ?? null },
    actorKind: input.actorKind ?? thread.participantKind,
    participantUserId: input.participantUserId ?? thread.participantUserId,
    clienteId: input.clienteId ?? thread.clienteId, barberoId: input.barberoId ?? thread.barberoId,
    cuentaId: thread.cuentaId, barberiaId: thread.barberiaId, sucursalId: thread.sucursalId,
  } });
  const delivery = await tx.conversationOutboundDelivery.create({ data: {
    conversationMessageId: message.id, whatsappChannelId: thread.whatsappChannelId, provider: 'WAHA',
    recipient: normalizeWahaRecipient(input.recipient),
  }, include: { conversationMessage: true } });
  await tx.conversationThread.update({ where: { id: thread.id }, data: { lastMessageAt: message.createdAt, lastOutboundAt: message.createdAt } });
  return delivery;
}

async function claimWahaDelivery(deliveryId: string, leaseOwner: string, now: Date) {
  return prisma.$transaction(async (tx) => {
    const initial = await tx.conversationOutboundDelivery.findUnique({ where: { id: deliveryId }, include: { conversationMessage: { include: { thread: true } } } });
    if (!initial || initial.provider !== 'WAHA' || !initial.whatsappChannelId) return null;
    // Thread lock must precede the destination lock in every takeover and worker path.
    await lockConversationAutomation(tx, initial.conversationMessage.threadId);
    await lockWahaDestination(tx, initial.whatsappChannelId, initial.recipient);
    await tx.conversationOutboundDelivery.updateMany({ where: { id: deliveryId, status: 'SENDING', leaseExpiresAt: { lte: now } }, data: {
      status: 'UNKNOWN', nextAttemptAt: null, leaseOwner: null, leaseExpiresAt: null, lastError: 'WAHA_DELIVERY_LEASE_EXPIRED',
    } });
    const candidate = await tx.conversationOutboundDelivery.findUnique({ where: { id: deliveryId }, include: { conversationMessage: { include: { thread: true } } } });
    if (!candidate || candidate.status === 'UNKNOWN') return null;
    const blockers = await tx.conversationOutboundDelivery.findMany({ where: { whatsappChannelId: candidate.whatsappChannelId, status: { in: ['SENDING', 'UNKNOWN'] } }, select: { recipient: true } });
    if (blockers.some((item) => normalizeWahaRecipient(item.recipient) === normalizeWahaRecipient(candidate.recipient))) return null;
    if (isAutomatedConversationMessage(candidate.conversationMessage) && isHumanPaused(candidate.conversationMessage.thread.mode)) {
      await tx.conversationOutboundDelivery.updateMany({ where: { id: deliveryId, status: { in: ['PENDING', 'FAILED'] } }, data: {
        status: 'FAILED', nextAttemptAt: null, leaseOwner: null, leaseExpiresAt: null, lastError: 'AUTOMATION_CANCELLED_BY_HUMAN_TAKEOVER',
      } });
      return null;
    }
    const claimed = await tx.conversationOutboundDelivery.updateMany({ where: {
      id: deliveryId, provider: 'WAHA', status: { in: ['PENDING', 'FAILED'] }, nextAttemptAt: { lte: now }, attemptCount: { lt: MAX_ATTEMPTS },
    }, data: { status: 'SENDING', leaseOwner, leaseExpiresAt: new Date(now.getTime() + LEASE_MS), attemptCount: { increment: 1 } } });
    if (claimed.count !== 1) return null;
    return tx.conversationOutboundDelivery.findFirstOrThrow({ where: { id: deliveryId, leaseOwner, status: 'SENDING' }, include: { conversationMessage: true } });
  });
}

// This is the durable, local boundary. A takeover serialized before this update cancels the bot;
// once it commits, the provider call is allowed and the outcome remains observable rather than claimed cancelled.
async function authorizeWahaTransport(deliveryId: string, leaseOwner: string) {
  const now = new Date();
  return prisma.$transaction(async (tx) => {
    const delivery = await tx.conversationOutboundDelivery.findUnique({ where: { id: deliveryId }, include: { conversationMessage: { include: { thread: true } } } });
    if (!delivery || delivery.provider !== 'WAHA' || !delivery.whatsappChannelId) return null;
    await lockConversationAutomation(tx, delivery.conversationMessage.threadId);
    await lockWahaDestination(tx, delivery.whatsappChannelId, delivery.recipient);
    if (isAutomatedConversationMessage(delivery.conversationMessage) && isHumanPaused(delivery.conversationMessage.thread.mode)) {
      await tx.conversationOutboundDelivery.updateMany({ where: { id: delivery.id, status: 'SENDING', leaseOwner, transportStartedAt: null }, data: {
        status: 'FAILED', nextAttemptAt: null, leaseOwner: null, leaseExpiresAt: null, lastError: 'AUTOMATION_CANCELLED_BY_HUMAN_TAKEOVER',
      } });
      return null;
    }
    const authorized = await tx.conversationOutboundDelivery.updateMany({ where: {
      id: delivery.id, status: 'SENDING', leaseOwner, leaseExpiresAt: { gt: now }, transportStartedAt: null,
    }, data: { transportStartedAt: now, leaseExpiresAt: new Date(now.getTime() + LEASE_MS) } });
    if (authorized.count !== 1) return null;
    return tx.conversationOutboundDelivery.findUniqueOrThrow({ where: { id: delivery.id }, include: { conversationMessage: true } });
  });
}

export async function processWahaOutboundDelivery(deliveryId: string, workerId = `waha-delivery-${crypto.randomUUID()}`) {
  const leaseOwner = `${workerId}:${crypto.randomUUID()}`;
  const claimed = await claimWahaDelivery(deliveryId, leaseOwner, new Date());
  if (!claimed) return null;
  let transportAuthorized = false;
  let delivery = claimed;
  try {
    const runtime = await resolveOutgoingWahaRuntimeByChannelId(delivery.whatsappChannelId!);
    if (runtime.channel.provider !== 'WAHA') throw new Error('WAHA_CHANNEL_PROVIDER_MISMATCH');
    const authorized = await authorizeWahaTransport(delivery.id, leaseOwner);
    if (!authorized) return null;
    delivery = authorized;
    transportAuthorized = true;
    const result = await resolveCommunicationProvider({ channel: 'WHATSAPP', provider: 'WAHA' }).sendTextMessage({
      channel: 'WHATSAPP', provider: 'WAHA', threadId: delivery.conversationMessage.threadId, to: delivery.recipient,
      text: delivery.conversationMessage.textBody ?? '', wahaRuntimeOverride: { sessionId: runtime.sessionId, instanceId: runtime.instanceId, apiUrl: runtime.apiUrl, apiKey: runtime.apiKey },
    });
    if (!result.accepted) throw new Error('WAHA_SEND_NOT_ACCEPTED');
    const completed = await prisma.$transaction(async (tx) => {
      const updated = await tx.conversationOutboundDelivery.updateMany({ where: { id: delivery.id, status: 'SENDING', leaseOwner }, data: { status: 'SENT', externalMessageId: result.externalMessageId, sentAt: new Date(), leaseOwner: null, leaseExpiresAt: null, nextAttemptAt: null, lastError: null } });
      if (updated.count !== 1) return false;
      await tx.conversationMessage.update({ where: { id: delivery.conversationMessageId }, data: { externalMessageId: messageExternalId(delivery.whatsappChannelId!, result.externalMessageId) } });
      return true;
    });
    return completed ? result : null;
  } catch (error) {
    await prisma.conversationOutboundDelivery.updateMany({ where: { id: delivery.id, status: 'SENDING', leaseOwner }, data: {
      status: transportAuthorized ? 'UNKNOWN' : 'FAILED', lastError: transportAuthorized ? 'WAHA_TRANSPORT_OUTCOME_UNKNOWN' : 'WAHA_RUNTIME_UNAVAILABLE',
      nextAttemptAt: transportAuthorized || delivery.attemptCount >= MAX_ATTEMPTS ? null : retryAt(delivery.attemptCount), leaseOwner: null, leaseExpiresAt: null,
    } });
    throw error;
  }
}

export async function recoverWahaOutboundDeliveries(input: { limit?: number; workerId?: string } = {}) {
  const now = new Date();
  const items = await prisma.conversationOutboundDelivery.findMany({ where: { provider: 'WAHA', OR: [{ status: { in: ['PENDING', 'FAILED'] }, nextAttemptAt: { lte: now }, attemptCount: { lt: MAX_ATTEMPTS } }, { status: 'SENDING', leaseExpiresAt: { lte: now } }] }, orderBy: { createdAt: 'asc' }, take: Math.max(1, Math.min(input.limit ?? 20, 100)), select: { id: true } });
  const outcomes = await Promise.allSettled(items.map((item) => processWahaOutboundDelivery(item.id, input.workerId)));
  return { claimed: items.length, delivered: outcomes.filter((item) => item.status === 'fulfilled' && item.value).length };
}

export async function reconcileWahaOutboundEvent(input: { sessionId: string; externalMessageId: string | null; recipient: string | null; text: string | null; occurredAt: Date | null; ack?: string | null; ackOnly?: boolean }) {
  if (!input.externalMessageId) return { matched: false, ambiguous: false };
  const channels = await prisma.whatsAppChannel.findMany({ where: { provider: 'WAHA', wahaSessionId: input.sessionId }, select: { id: true }, take: 2 });
  if (channels.length !== 1) return { matched: false, ambiguous: channels.length > 1 };
  const channel = channels[0]!;
  return prisma.$transaction(async (tx) => {
    const associated = await tx.conversationOutboundDelivery.findMany({ where: { provider: 'WAHA', whatsappChannelId: channel.id, externalMessageId: input.externalMessageId }, take: 2 });
    if (associated.length > 1) return { matched: false, ambiguous: true };
    if (associated.length === 1) {
      const delivery = associated[0]!;
      await lockWahaDestination(tx, channel.id, delivery.recipient);
      if (input.ack) await tx.conversationMessage.update({ where: { id: delivery.conversationMessageId }, data: { externalStatus: input.ack } });
      return { matched: true, ambiguous: false };
    }
    if (input.ackOnly || !input.recipient || !input.text || !input.occurredAt) return { matched: false, ambiguous: false };
    const recipient = normalizeWahaRecipient(input.recipient);
    await lockWahaDestination(tx, channel.id, recipient);
    const candidates = await tx.conversationOutboundDelivery.findMany({ where: { provider: 'WAHA', whatsappChannelId: channel.id, status: 'UNKNOWN', createdAt: { gte: new Date(input.occurredAt.getTime() - 5 * 60_000), lte: new Date(input.occurredAt.getTime() + 5 * 60_000) }, conversationMessage: { textBody: input.text } } });
    const matching = candidates.filter((item) => normalizeWahaRecipient(item.recipient) === recipient);
    if (matching.length !== 1) return { matched: false, ambiguous: matching.length > 1 };
    const delivery = matching[0]!;
    const updated = await tx.conversationOutboundDelivery.updateMany({ where: { id: delivery.id, status: 'UNKNOWN' }, data: { status: 'SENT', sentAt: new Date(), externalMessageId: input.externalMessageId, lastError: null, nextAttemptAt: null, leaseOwner: null, leaseExpiresAt: null } });
    if (updated.count !== 1) return { matched: false, ambiguous: false };
    await tx.conversationMessage.update({ where: { id: delivery.conversationMessageId }, data: { externalMessageId: messageExternalId(channel.id, input.externalMessageId), externalStatus: input.ack ?? null } });
    return { matched: true, ambiguous: false };
  });
}

export async function resolveUnknownWahaDelivery(input: { deliveryId: string; threadId: string; cuentaId: string; barberiaId: string; userId: string; decision: 'MARK_SENT' | 'RETRY' | 'DISCARD'; reason: string }) {
  return prisma.$transaction(async (tx) => {
    const delivery = await tx.conversationOutboundDelivery.findFirstOrThrow({ where: { id: input.deliveryId, provider: 'WAHA', status: 'UNKNOWN', conversationMessage: { threadId: input.threadId, cuentaId: input.cuentaId, barberiaId: input.barberiaId, thread: { cuentaId: input.cuentaId, barberiaId: input.barberiaId } }, whatsappChannel: { provider: 'WAHA', ownerType: 'ACCOUNT', accountId: input.cuentaId, barberiaId: input.barberiaId } } });
    await lockWahaDestination(tx, delivery.whatsappChannelId!, delivery.recipient);
    const data = input.decision === 'MARK_SENT' ? { status: ConversationDeliveryStatus.SENT, sentAt: new Date(), nextAttemptAt: null, leaseOwner: null, leaseExpiresAt: null } : input.decision === 'RETRY' ? { status: ConversationDeliveryStatus.PENDING, nextAttemptAt: new Date(), attemptCount: 0, leaseOwner: null, leaseExpiresAt: null, transportStartedAt: null } : { status: ConversationDeliveryStatus.FAILED, nextAttemptAt: null, leaseOwner: null, leaseExpiresAt: null };
    const result = await tx.conversationOutboundDelivery.updateMany({ where: { id: delivery.id, status: 'UNKNOWN' }, data });
    if (result.count !== 1) throw new Error('WAHA_DELIVERY_DECISION_CONFLICT');
    await tx.technicalAuditLog.create({ data: { actorUserId: input.userId, action: 'WAHA_DELIVERY_UNKNOWN_RESOLVED', entityType: 'ConversationOutboundDelivery', entityId: delivery.id, metadataJson: { decision: input.decision, reason: input.reason.slice(0, 500), threadId: input.threadId, cuentaId: input.cuentaId, barberiaId: input.barberiaId } } });
    return tx.conversationOutboundDelivery.findUniqueOrThrow({ where: { id: delivery.id } });
  });
}
