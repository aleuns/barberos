import crypto from 'node:crypto';
import { Prisma } from '@prisma/client';
import { prisma } from '../lib/prisma';

const LEASE_MS = 60_000;
export function webhookRetryAt(attempt: number, now = new Date()) {
  return new Date(now.getTime() + Math.min(15 * 60_000, 5_000 * 2 ** Math.min(attempt, 8)));
}
export async function claimWebhookEvent(eventId: string, workerId: string = crypto.randomUUID(), now = new Date()) {
  const claimed = await prisma.communicationWebhookEvent.updateMany({
    where: { id: eventId, OR: [
      { processingStatus: 'RECEIVED' },
      { processingStatus: 'FAILED', nextAttemptAt: { lte: now } },
      { processingStatus: 'PROCESSING', leaseExpiresAt: { lte: now } },
    ] },
    data: { processingStatus: 'PROCESSING', leaseOwner: workerId, leaseExpiresAt: new Date(now.getTime() + LEASE_MS), processingStartedAt: now, attemptCount: { increment: 1 }, errorMessage: null },
  });
  if (claimed.count !== 1) return null;
  return prisma.communicationWebhookEvent.findFirst({ where: { id: eventId, processingStatus: 'PROCESSING', leaseOwner: workerId } });
}
export async function completeWebhookEvent(eventId: string, workerId: string, now = new Date()) {
  return prisma.communicationWebhookEvent.updateMany({
    where: { id: eventId, processingStatus: 'PROCESSING', leaseOwner: workerId, leaseExpiresAt: { gt: now } },
    data: { processingStatus: 'PROCESSED', processedAt: now, leaseOwner: null, leaseExpiresAt: null, nextAttemptAt: null },
  });
}
export async function failWebhookEvent(eventId: string, workerId: string, _error: unknown, now = new Date()) {
  const event = await prisma.communicationWebhookEvent.findFirst({ where: { id: eventId, processingStatus: 'PROCESSING', leaseOwner: workerId, leaseExpiresAt: { gt: now } }, select: { attemptCount: true } });
  if (!event) return { count: 0 };
  return prisma.communicationWebhookEvent.updateMany({
    where: { id: eventId, processingStatus: 'PROCESSING', leaseOwner: workerId, leaseExpiresAt: { gt: now } },
    data: { processingStatus: 'FAILED', errorMessage: 'WAHA_WEBHOOK_PROCESSING_FAILED', nextAttemptAt: webhookRetryAt(event.attemptCount, now), leaseOwner: null, leaseExpiresAt: null },
  });
}
export async function renewWebhookLease(eventId: string, workerId: string, now = new Date()) {
  return prisma.communicationWebhookEvent.updateMany({
    where: { id: eventId, processingStatus: 'PROCESSING', leaseOwner: workerId, leaseExpiresAt: { gt: now } },
    data: { leaseExpiresAt: new Date(now.getTime() + LEASE_MS) },
  });
}
export type WebhookLease = {
  eventId: string;
  leaseOwner: string;
};

/**
 * Runs the local domain transition behind the webhook lease fence. The event
 * row is locked and checked again immediately before the application outcome
 * is committed. A crash after this transaction leaves APPLIED durable, so the
 * next owner completes the webhook without replaying the domain callback.
 */
export async function applyWebhookDomainTransition<T>(input: WebhookLease & {
  apply: (tx: Prisma.TransactionClient, application: { id: string; status: string; resultJson: Prisma.JsonValue | null }) => Promise<{
    threadId?: string | null;
    inboundMessageId?: string | null;
    outboundMessageId?: string | null;
    outboundDeliveryId?: string | null;
    resultJson?: Prisma.InputJsonValue | null;
  }>;
}) {
  return prisma.$transaction(async (tx) => {
    const now = new Date();
    const fenced = await tx.communicationWebhookEvent.updateMany({
      where: {
        id: input.eventId,
        processingStatus: 'PROCESSING',
        leaseOwner: input.leaseOwner,
        leaseExpiresAt: { gt: now },
      },
      data: { processingStartedAt: now },
    });
    if (fenced.count !== 1) {
      const error = new Error('WEBHOOK_LEASE_LOST');
      error.name = 'WEBHOOK_LEASE_LOST';
      throw error;
    }

    const application = await tx.conversationInboundApplication.upsert({
      where: { webhookEventId: input.eventId },
      create: { webhookEventId: input.eventId },
      update: {},
    });
    if (application.status === 'APPLIED') {
      return { applied: false as const, application };
    }

    const outcome = await input.apply(tx, application);
    // This second CAS is the write fence. If an owner is stale or the lease
    // elapsed while the transition ran, throw so the whole transaction rolls
    // back together with session, messages and deliveries.
    const stillOwned = await tx.communicationWebhookEvent.updateMany({
      where: {
        id: input.eventId,
        processingStatus: 'PROCESSING',
        leaseOwner: input.leaseOwner,
        leaseExpiresAt: { gt: new Date() },
      },
      data: { processingStartedAt: new Date() },
    });
    if (stillOwned.count !== 1) {
      const error = new Error('WEBHOOK_LEASE_LOST');
      error.name = 'WEBHOOK_LEASE_LOST';
      throw error;
    }
    const completed = await tx.conversationInboundApplication.updateMany({
      where: { id: application.id, webhookEventId: input.eventId, status: 'APPLYING' },
      data: {
        status: 'APPLIED',
        threadId: outcome.threadId ?? null,
        inboundMessageId: outcome.inboundMessageId ?? null,
        outboundMessageId: outcome.outboundMessageId ?? null,
        outboundDeliveryId: outcome.outboundDeliveryId ?? null,
        resultJson: outcome.resultJson ?? Prisma.JsonNull,
        appliedAt: new Date(),
      },
    });
    if (completed.count !== 1) throw new Error('WEBHOOK_APPLICATION_CONFLICT');
    return {
      applied: true as const,
      application: await tx.conversationInboundApplication.findUniqueOrThrow({ where: { id: application.id } }),
    };
  }, { timeout: 10_000, maxWait: 10_000 });
}

export async function claimAndProcessWebhookEvent(eventId: string, workerId: string, processor: (event: NonNullable<Awaited<ReturnType<typeof claimWebhookEvent>>>, lease: WebhookLease) => Promise<void>) {
  // A new invocation always has a fresh token, even if a scheduler reuses its worker label.
  const owner = `${workerId}:${crypto.randomUUID()}`;
  const event = await claimWebhookEvent(eventId, owner);
  if (!event) return false;
  let leaseLost = false;
  let renewal: Promise<void> = Promise.resolve();
  const heartbeat = setInterval(() => {
    renewal = renewal.then(async () => {
      const updated = await renewWebhookLease(eventId, owner);
      if (updated.count !== 1) leaseLost = true;
    }).catch(() => { leaseLost = true; });
  }, LEASE_MS / 3);
  heartbeat.unref();
  try {
    await processor(event, { eventId, leaseOwner: owner });
    clearInterval(heartbeat);
    await renewal;
    if (leaseLost) throw new Error('WEBHOOK_LEASE_LOST');
    const completed = await completeWebhookEvent(eventId, owner);
    if (completed.count !== 1) throw new Error('WEBHOOK_LEASE_LOST');
    return true;
  } catch (error) {
    await failWebhookEvent(eventId, owner, error);
    throw error;
  } finally {
    clearInterval(heartbeat);
    await renewal;
  }
}

export async function recoverWahaWebhookEvents(input: { limit?: number; workerId?: string } = {}) {
  const { processPersistedWahaWebhookEvent } = await import('./conversation-engine.service');
  const now = new Date();
  const candidates = await prisma.communicationWebhookEvent.findMany({ where: { provider: 'WAHA', OR: [{ processingStatus: 'RECEIVED' }, { processingStatus: 'FAILED', nextAttemptAt: { lte: now } }, { processingStatus: 'PROCESSING', leaseExpiresAt: { lte: now } }] }, orderBy: { receivedAt: 'asc' }, take: Math.max(1, Math.min(input.limit ?? 20, 100)) });
  const results = await Promise.allSettled(candidates.map((candidate) => claimAndProcessWebhookEvent(candidate.id, input.workerId ?? crypto.randomUUID(), async (event, lease) => {
    const payload = event.payloadJson as Record<string, unknown> | null;
    const raw = payload?.rawPayload;
    const session = typeof payload?.wahaSessionId === 'string' ? payload.wahaSessionId : null;
    if (!raw || !session) throw new Error('El evento WAHA no contiene un payload recuperable.');
    await processPersistedWahaWebhookEvent({ rawBody: event.rawBodyFingerprint ?? '', payload: { event: typeof payload?.wahaEventName === 'string' ? payload.wahaEventName : (event.eventType === 'MESSAGE_TEXT' ? 'message' : 'status'), session, payload: raw }, reprocessEventId: event.id, lease });
  })));
  return { selected: candidates.length, processed: results.filter((item) => item.status === 'fulfilled' && item.value).length };
}
