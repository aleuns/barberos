import crypto from 'node:crypto';
import { ConversationDeliveryStatus, Prisma } from '@prisma/client';
import { prisma } from '../lib/prisma';
import { resolveCommunicationProvider } from './communication-providers.service';
import { resolveOutgoingWahaRuntimeByChannelId } from './whatsapp-channel.service';

const LEASE_MS = 60_000;
const MAX_ATTEMPTS = 6;

function retryAt(attempt: number) {
  return new Date(Date.now() + Math.min(15 * 60_000, 5_000 * 2 ** Math.min(attempt, 8)));
}
function sanitized(error: unknown) {
  return (error instanceof Error ? error.message : 'WAHA delivery failed').slice(0, 500);
}
function isUncertain(error: unknown) {
  return error instanceof Error && (error.name === 'AbortError' || error.name === 'TimeoutError' || /timeout|network|socket|fetch failed|disconnect/i.test(error.message));
}

export async function processWahaOutboundDelivery(deliveryId: string, workerId = `waha-delivery-${crypto.randomUUID()}`) {
  const now = new Date();
  const claimed = await prisma.conversationOutboundDelivery.updateMany({
    where: { id: deliveryId, provider: 'WAHA', OR: [
      { status: { in: [ConversationDeliveryStatus.PENDING, ConversationDeliveryStatus.FAILED] }, nextAttemptAt: { lte: now } },
      { status: ConversationDeliveryStatus.SENDING, leaseExpiresAt: { lt: now } },
    ] },
    data: { status: ConversationDeliveryStatus.SENDING, leaseOwner: workerId, leaseExpiresAt: new Date(now.getTime() + LEASE_MS), attemptCount: { increment: 1 } },
  });
  if (claimed.count !== 1) return null;
  const delivery = await prisma.conversationOutboundDelivery.findUniqueOrThrow({ where: { id: deliveryId }, include: { conversationMessage: true } });
  try {
    if (!delivery.whatsappChannelId) throw new Error('WAHA delivery missing channel');
    const runtime = await resolveOutgoingWahaRuntimeByChannelId(delivery.whatsappChannelId);
    const result = await resolveCommunicationProvider({ channel: 'WHATSAPP', provider: 'WAHA' }).sendTextMessage({
      channel: 'WHATSAPP', provider: 'WAHA', threadId: delivery.conversationMessage.threadId, to: delivery.recipient,
      text: delivery.conversationMessage.textBody ?? '', wahaRuntimeOverride: { sessionId: runtime.sessionId, instanceId: runtime.instanceId, apiUrl: runtime.apiUrl, apiKey: runtime.apiKey },
    });
    await prisma.$transaction([
      prisma.conversationOutboundDelivery.updateMany({ where: { id: delivery.id, status: 'SENDING', leaseOwner: workerId }, data: { status: 'SENT', externalMessageId: result.externalMessageId, sentAt: new Date(), leaseOwner: null, leaseExpiresAt: null, nextAttemptAt: null, lastError: null } }),
      prisma.conversationMessage.update({ where: { id: delivery.conversationMessageId }, data: { externalMessageId: result.externalMessageId } }),
    ]);
    return result;
  } catch (error) {
    const uncertain = isUncertain(error);
    const nextStatus = uncertain ? ConversationDeliveryStatus.UNKNOWN : ConversationDeliveryStatus.FAILED;
    const nextAttemptAt = uncertain || delivery.attemptCount >= MAX_ATTEMPTS ? null : retryAt(delivery.attemptCount);
    await prisma.conversationOutboundDelivery.updateMany({ where: { id: delivery.id, status: 'SENDING', leaseOwner: workerId }, data: { status: nextStatus, lastError: sanitized(error), nextAttemptAt, leaseOwner: null, leaseExpiresAt: null } });
    throw error;
  }
}

export async function recoverWahaOutboundDeliveries(input: { limit?: number; workerId?: string } = {}) {
  const now = new Date();
  const items = await prisma.conversationOutboundDelivery.findMany({ where: { provider: 'WAHA', OR: [ { status: { in: ['PENDING', 'FAILED'] }, nextAttemptAt: { lte: now } }, { status: 'SENDING', leaseExpiresAt: { lt: now } } ] }, orderBy: { createdAt: 'asc' }, take: Math.min(input.limit ?? 20, 100), select: { id: true } });
  const outcomes = await Promise.allSettled(items.map((item) => processWahaOutboundDelivery(item.id, input.workerId)));
  return { claimed: items.length, delivered: outcomes.filter((item) => item.status === 'fulfilled' && item.value).length };
}

export async function reconcileWahaOutboundEvent(input: { sessionId: string; externalMessageId: string | null; recipient: string | null; text: string | null; occurredAt: Date | null; ack?: string | null }) {
  if (input.externalMessageId) {
    const updated = await prisma.conversationOutboundDelivery.updateMany({
      where: { provider: 'WAHA', externalMessageId: input.externalMessageId, status: { not: 'SENT' } },
      data: { status: 'SENT', sentAt: new Date(), leaseOwner: null, leaseExpiresAt: null, nextAttemptAt: null },
    });
    return { matched: updated.count === 1, ambiguous: false };
  }
  if (!input.recipient || !input.text || !input.occurredAt) return { matched: false, ambiguous: false };
  const from = new Date(input.occurredAt.getTime() - 5 * 60_000);
  const to = new Date(input.occurredAt.getTime() + 5 * 60_000);
  const candidates = await prisma.conversationOutboundDelivery.findMany({
    where: { provider: 'WAHA', status: 'UNKNOWN', recipient: input.recipient, createdAt: { gte: from, lte: to }, whatsappChannel: { wahaSessionId: input.sessionId }, conversationMessage: { textBody: input.text } },
    take: 2,
  });
  if (candidates.length !== 1) return { matched: false, ambiguous: candidates.length > 1 };
  await prisma.conversationOutboundDelivery.update({ where: { id: candidates[0]!.id }, data: { status: 'SENT', sentAt: new Date(), externalMessageId: input.externalMessageId, lastError: null, nextAttemptAt: null } });
  return { matched: true, ambiguous: false };
}

export async function resolveUnknownWahaDelivery(input: { deliveryId: string; threadId: string; cuentaId: string; barberiaId: string; userId: string; decision: 'MARK_SENT' | 'RETRY' | 'DISCARD'; reason: string }) {
  const delivery = await prisma.conversationOutboundDelivery.findFirstOrThrow({ where: { id: input.deliveryId, provider: 'WAHA', status: 'UNKNOWN', conversationMessage: { threadId: input.threadId, cuentaId: input.cuentaId, barberiaId: input.barberiaId } } });
  const data = input.decision === 'MARK_SENT' ? { status: ConversationDeliveryStatus.SENT, sentAt: new Date(), nextAttemptAt: null, leaseOwner: null, leaseExpiresAt: null } : input.decision === 'RETRY' ? { status: ConversationDeliveryStatus.PENDING, nextAttemptAt: new Date(), leaseOwner: null, leaseExpiresAt: null } : { status: ConversationDeliveryStatus.FAILED, nextAttemptAt: null, leaseOwner: null, leaseExpiresAt: null };
  const result = await prisma.conversationOutboundDelivery.updateMany({ where: { id: delivery.id, status: 'UNKNOWN' }, data });
  if (result.count !== 1) throw new Error('La entrega cambió antes de aplicar la decisión.');
  await prisma.technicalAuditLog.create({ data: { actorUserId: input.userId, action: 'WAHA_DELIVERY_UNKNOWN_RESOLVED', entityType: 'ConversationOutboundDelivery', entityId: delivery.id, metadataJson: { decision: input.decision, reason: input.reason.slice(0, 500), threadId: input.threadId } } });
  return prisma.conversationOutboundDelivery.findUniqueOrThrow({ where: { id: delivery.id } });
}
