import crypto from 'node:crypto';
import { ConversationDeliveryStatus, ConversationThread, Prisma } from '@prisma/client';
import { prisma } from '../lib/prisma';
import { resolveCommunicationProvider, type ConversationActorKind } from './communication-providers.service';
import { resolveOutgoingWahaRuntimeByChannelId } from './whatsapp-channel.service';

const LEASE_MS = 60_000;
const MAX_ATTEMPTS = 6;

export function normalizeWahaRecipient(value: string) {
  return value.includes('@') ? value.trim() : `${value.replace(/\D/g, '')}@c.us`;
}
function retryAt(attempt: number) {
  return new Date(Date.now() + Math.min(15 * 60_000, 5_000 * 2 ** Math.min(attempt, 8)));
}
async function lockDestination(tx: Prisma.TransactionClient, channelId: string, recipient: string) {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`waha:${channelId}:${normalizeWahaRecipient(recipient)}`}, 0))`;
}
function messageExternalId(channelId: string, externalId: string | null) {
  return externalId ? `waha:${channelId}:${externalId}` : null;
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

export async function processWahaOutboundDelivery(deliveryId: string, workerId = `waha-delivery-${crypto.randomUUID()}`) {
  const now = new Date();
  const leaseOwner = `${workerId}:${crypto.randomUUID()}`;
  const delivery = await prisma.$transaction(async (tx) => {
    const candidate = await tx.conversationOutboundDelivery.findUnique({ where: { id: deliveryId } });
    if (!candidate || candidate.provider !== 'WAHA' || !candidate.whatsappChannelId) return null;
    await lockDestination(tx, candidate.whatsappChannelId, candidate.recipient);
    // A worker may have died after WAHA accepted the text. Lease expiry is never proof of non-delivery.
    await tx.conversationOutboundDelivery.updateMany({ where: {
      id: deliveryId, status: 'SENDING', leaseExpiresAt: { lte: now },
    }, data: { status: 'UNKNOWN', nextAttemptAt: null, leaseOwner: null, leaseExpiresAt: null, lastError: 'WAHA_DELIVERY_LEASE_EXPIRED' } });
    const blockers = await tx.conversationOutboundDelivery.findMany({ where: {
      whatsappChannelId: candidate.whatsappChannelId, status: { in: ['SENDING', 'UNKNOWN'] },
    }, select: { recipient: true } });
    if (blockers.some((item) => normalizeWahaRecipient(item.recipient) === normalizeWahaRecipient(candidate.recipient))) return null;
    const message = await tx.conversationMessage.findUniqueOrThrow({ where: { id: candidate.conversationMessageId }, include: { thread: true } });
    const payload = message.payloadJson as { metadata?: { source?: string } } | null;
    if (payload?.metadata?.source === 'whatsapp_booking_assistant_waha'
      && ['HANDOFF_REQUESTED', 'HUMAN_ACTIVE', 'RESOLVED'].includes(message.thread.mode)) {
      await tx.conversationOutboundDelivery.updateMany({ where: { id: deliveryId, status: { in: ['PENDING', 'FAILED'] } }, data: { status: 'FAILED', nextAttemptAt: null, lastError: 'WAHA_ASSISTANT_PAUSED' } });
      return null;
    }
    const claimed = await tx.conversationOutboundDelivery.updateMany({ where: {
      id: deliveryId, provider: 'WAHA', status: { in: ['PENDING', 'FAILED'] }, nextAttemptAt: { lte: now }, attemptCount: { lt: MAX_ATTEMPTS },
    }, data: { status: 'SENDING', leaseOwner, leaseExpiresAt: new Date(now.getTime() + LEASE_MS), attemptCount: { increment: 1 } } });
    if (claimed.count !== 1) return null;
    return tx.conversationOutboundDelivery.findFirstOrThrow({ where: { id: deliveryId, leaseOwner, status: 'SENDING' }, include: { conversationMessage: true } });
  });
  if (!delivery) return null;
  let transportStarted = false;
  try {
    const runtime = await resolveOutgoingWahaRuntimeByChannelId(delivery.whatsappChannelId!);
    if (runtime.channel.provider !== 'WAHA') throw new Error('WAHA_CHANNEL_PROVIDER_MISMATCH');
    const beforeTransport = new Date();
    const ownership = await prisma.conversationOutboundDelivery.updateMany({
      where: { id: delivery.id, status: 'SENDING', leaseOwner, leaseExpiresAt: { gt: beforeTransport } },
      data: { leaseExpiresAt: new Date(beforeTransport.getTime() + LEASE_MS) },
    });
    if (ownership.count !== 1) return null;
    transportStarted = true;
    const result = await resolveCommunicationProvider({ channel: 'WHATSAPP', provider: 'WAHA' }).sendTextMessage({
      channel: 'WHATSAPP', provider: 'WAHA', threadId: delivery.conversationMessage.threadId, to: delivery.recipient,
      text: delivery.conversationMessage.textBody ?? '', wahaRuntimeOverride: { sessionId: runtime.sessionId, instanceId: runtime.instanceId, apiUrl: runtime.apiUrl, apiKey: runtime.apiKey },
    });
    if (!result.accepted) throw new Error('WAHA_SEND_NOT_ACCEPTED');
    const completed = await prisma.$transaction(async (tx) => {
      const updated = await tx.conversationOutboundDelivery.updateMany({ where: { id: delivery.id, status: 'SENDING', leaseOwner }, data: { status: 'SENT', externalMessageId: result.externalMessageId, sentAt: new Date(), leaseOwner: null, leaseExpiresAt: null, nextAttemptAt: null, lastError: null } });
      if (updated.count !== 1) return false; // A reconciler or a human decision already owns the outcome.
      await tx.conversationMessage.update({ where: { id: delivery.conversationMessageId }, data: { externalMessageId: messageExternalId(delivery.whatsappChannelId!, result.externalMessageId) } });
      return true;
    });
    return completed ? result : null;
  } catch (error) {
    // Once transport starts, even an HTTP/server or persistence failure may follow a successful send.
    const uncertain = transportStarted;
    await prisma.conversationOutboundDelivery.updateMany({ where: { id: delivery.id, status: 'SENDING', leaseOwner }, data: {
      status: uncertain ? 'UNKNOWN' : 'FAILED', lastError: uncertain ? 'WAHA_TRANSPORT_OUTCOME_UNKNOWN' : 'WAHA_RUNTIME_UNAVAILABLE',
      nextAttemptAt: uncertain || delivery.attemptCount >= MAX_ATTEMPTS ? null : retryAt(delivery.attemptCount), leaseOwner: null, leaseExpiresAt: null,
    } });
    throw error;
  }
}

export async function recoverWahaOutboundDeliveries(input: { limit?: number; workerId?: string } = {}) {
  const now = new Date();
  const items = await prisma.conversationOutboundDelivery.findMany({ where: { provider: 'WAHA', OR: [ { status: { in: ['PENDING', 'FAILED'] }, nextAttemptAt: { lte: now }, attemptCount: { lt: MAX_ATTEMPTS } }, { status: 'SENDING', leaseExpiresAt: { lte: now } } ] }, orderBy: { createdAt: 'asc' }, take: Math.max(1, Math.min(input.limit ?? 20, 100)), select: { id: true } });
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
      await lockDestination(tx, channel.id, delivery.recipient);
      // Acks annotate an already-associated message; they never create or resurrect a delivery.
      if (input.ack) await tx.conversationMessage.update({ where: { id: delivery.conversationMessageId }, data: { externalStatus: input.ack } });
      return { matched: true, ambiguous: false };
    }
    if (input.ackOnly || !input.recipient || !input.text || !input.occurredAt) return { matched: false, ambiguous: false };
    const recipient = normalizeWahaRecipient(input.recipient);
    await lockDestination(tx, channel.id, recipient);
    const candidates = await tx.conversationOutboundDelivery.findMany({ where: {
      provider: 'WAHA', whatsappChannelId: channel.id, status: 'UNKNOWN',
      createdAt: { gte: new Date(input.occurredAt.getTime() - 5 * 60_000), lte: new Date(input.occurredAt.getTime() + 5 * 60_000) },
      conversationMessage: { textBody: input.text },
    } });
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
    const delivery = await tx.conversationOutboundDelivery.findFirstOrThrow({ where: {
      id: input.deliveryId, provider: 'WAHA', status: 'UNKNOWN',
      conversationMessage: { threadId: input.threadId, cuentaId: input.cuentaId, barberiaId: input.barberiaId, thread: { cuentaId: input.cuentaId, barberiaId: input.barberiaId } },
      whatsappChannel: { provider: 'WAHA', ownerType: 'ACCOUNT', accountId: input.cuentaId, barberiaId: input.barberiaId },
    } });
    await lockDestination(tx, delivery.whatsappChannelId!, delivery.recipient);
    const data = input.decision === 'MARK_SENT' ? { status: ConversationDeliveryStatus.SENT, sentAt: new Date(), nextAttemptAt: null, leaseOwner: null, leaseExpiresAt: null } : input.decision === 'RETRY' ? { status: ConversationDeliveryStatus.PENDING, nextAttemptAt: new Date(), attemptCount: 0, leaseOwner: null, leaseExpiresAt: null } : { status: ConversationDeliveryStatus.FAILED, nextAttemptAt: null, leaseOwner: null, leaseExpiresAt: null };
    const result = await tx.conversationOutboundDelivery.updateMany({ where: { id: delivery.id, status: 'UNKNOWN' }, data });
    if (result.count !== 1) throw new Error('WAHA_DELIVERY_DECISION_CONFLICT');
    await tx.technicalAuditLog.create({ data: { actorUserId: input.userId, action: 'WAHA_DELIVERY_UNKNOWN_RESOLVED', entityType: 'ConversationOutboundDelivery', entityId: delivery.id, metadataJson: { decision: input.decision, reason: input.reason.slice(0, 500), threadId: input.threadId, cuentaId: input.cuentaId, barberiaId: input.barberiaId } } });
    return tx.conversationOutboundDelivery.findUniqueOrThrow({ where: { id: delivery.id } });
  });
}
