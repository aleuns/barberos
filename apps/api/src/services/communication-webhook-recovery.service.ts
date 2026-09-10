import crypto from 'node:crypto';
import { CommunicationWebhookProcessingStatus } from '@prisma/client';
import { prisma } from '../lib/prisma';

const LEASE_MS = 60_000;
export function webhookRetryAt(attempt: number, now = new Date()) { return new Date(now.getTime() + Math.min(15 * 60_000, 5_000 * 2 ** Math.min(attempt, 8))); }
export async function claimWebhookEvent(eventId: string, workerId: string = crypto.randomUUID(), now = new Date()) {
  const claimed = await prisma.communicationWebhookEvent.updateMany({ where: { id: eventId, OR: [ { processingStatus: 'RECEIVED' }, { processingStatus: 'FAILED', nextAttemptAt: { lte: now } }, { processingStatus: 'PROCESSING', leaseExpiresAt: { lt: now } } ] }, data: { processingStatus: 'PROCESSING', leaseOwner: workerId, leaseExpiresAt: new Date(now.getTime() + LEASE_MS), processingStartedAt: now, attemptCount: { increment: 1 }, errorMessage: null } });
  if (claimed.count !== 1) return null;
  return prisma.communicationWebhookEvent.findFirst({ where: { id: eventId, processingStatus: 'PROCESSING', leaseOwner: workerId } });
}
export async function completeWebhookEvent(eventId: string, workerId: string) {
  return prisma.communicationWebhookEvent.updateMany({ where: { id: eventId, processingStatus: 'PROCESSING', leaseOwner: workerId }, data: { processingStatus: 'PROCESSED', processedAt: new Date(), leaseOwner: null, leaseExpiresAt: null, nextAttemptAt: null } });
}
export async function failWebhookEvent(eventId: string, workerId: string, error: unknown) {
  const event = await prisma.communicationWebhookEvent.findFirst({ where: { id: eventId, processingStatus: 'PROCESSING', leaseOwner: workerId }, select: { attemptCount: true } });
  if (!event) return { count: 0 };
  return prisma.communicationWebhookEvent.updateMany({ where: { id: eventId, processingStatus: 'PROCESSING', leaseOwner: workerId }, data: { processingStatus: 'FAILED', errorMessage: (error instanceof Error ? error.message : 'Webhook processing failed').slice(0, 500), nextAttemptAt: webhookRetryAt(event.attemptCount), leaseOwner: null, leaseExpiresAt: null } });
}
export async function claimAndProcessWebhookEvent(eventId: string, workerId: string, processor: (event: NonNullable<Awaited<ReturnType<typeof claimWebhookEvent>>>) => Promise<void>) {
 const event=await claimWebhookEvent(eventId,workerId); if(!event)return false; try { await processor(event); const completed=await completeWebhookEvent(eventId,workerId); if(completed.count!==1) throw new Error('WEBHOOK_LEASE_LOST'); return true; } catch(error){ await failWebhookEvent(eventId,workerId,error); throw error; }
}

export async function recoverWahaWebhookEvents(input: { limit?: number; workerId?: string } = {}) {
  const { processPersistedWahaWebhookEvent } = await import('./conversation-engine.service');
  const now = new Date();
  const candidates = await prisma.communicationWebhookEvent.findMany({ where: { provider: 'WAHA', OR: [{ processingStatus: 'RECEIVED' }, { processingStatus: 'FAILED', nextAttemptAt: { lte: now } }, { processingStatus: 'PROCESSING', leaseExpiresAt: { lt: now } }] }, orderBy: { receivedAt: 'asc' }, take: Math.min(input.limit ?? 20, 100) });
  const results = await Promise.allSettled(candidates.map((candidate) => claimAndProcessWebhookEvent(candidate.id, input.workerId ?? crypto.randomUUID(), async (event) => {
    const payload = event.payloadJson as Record<string, unknown> | null;
    const raw = payload?.rawPayload;
    const session = typeof payload?.wahaSessionId === 'string' ? payload.wahaSessionId : null;
    if (!raw || !session) throw new Error('El evento WAHA no contiene un payload recuperable.');
    await processPersistedWahaWebhookEvent({ rawBody: event.rawBodyFingerprint ?? '', payload: { event: typeof payload?.wahaEventName === 'string' ? payload.wahaEventName : (event.eventType === 'MESSAGE_TEXT' ? 'message' : 'status'), session, payload: raw }, reprocessEventId: event.id });
  })));
  return { selected: candidates.length, processed: results.filter((item) => item.status === 'fulfilled' && item.value).length };
}
