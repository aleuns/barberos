import assert from 'node:assert/strict';
import test from 'node:test';
import { prisma } from '../lib/prisma';
import { claimAndProcessWebhookEvent } from './communication-webhook-recovery.service';

function eventData(suffix: string) {
  return { channel: 'WHATSAPP' as const, provider: 'WAHA' as const, eventType: 'WAHA_SESSION.STATUS', dedupeKey: `recovery-${suffix}-${Date.now()}-${Math.random()}`, payloadJson: { rawPayload: { state: 'WORKING' }, wahaSessionId: 'recovery-session', wahaEventName: 'session.status' } };
}

test.after(async () => { await prisma.$disconnect(); });

test('claimAndProcessWebhookEvent usa CAS: dos workers tienen un único propietario y el retry recupera FAILED', async () => {
  const event = await prisma.communicationWebhookEvent.create({ data: eventData('cas') });
  let effects = 0;
  const [one, two] = await Promise.all([
    claimAndProcessWebhookEvent(event.id, 'worker-a', async () => { effects += 1; }),
    claimAndProcessWebhookEvent(event.id, 'worker-b', async () => { effects += 1; }),
  ]);
  assert.equal([one, two].filter(Boolean).length, 1);
  assert.equal(effects, 1);
  assert.equal((await prisma.communicationWebhookEvent.findUniqueOrThrow({ where: { id: event.id } })).processingStatus, 'PROCESSED');

  const failed = await prisma.communicationWebhookEvent.create({ data: eventData('retry') });
  await assert.rejects(() => claimAndProcessWebhookEvent(failed.id, 'failure-owner', async () => { throw new Error('fallo recuperable'); }));
  const failedState = await prisma.communicationWebhookEvent.findUniqueOrThrow({ where: { id: failed.id } });
  assert.equal(failedState.processingStatus, 'FAILED');
  assert.ok(failedState.nextAttemptAt);
  await prisma.communicationWebhookEvent.update({ where: { id: failed.id }, data: { nextAttemptAt: new Date(Date.now() - 1) } });
  assert.equal(await claimAndProcessWebhookEvent(failed.id, 'recovery-owner', async () => { effects += 1; }), true);
  assert.equal((await prisma.communicationWebhookEvent.findUniqueOrThrow({ where: { id: failed.id } })).processingStatus, 'PROCESSED');
  await prisma.communicationWebhookEvent.deleteMany({ where: { id: { in: [event.id, failed.id] } } });
});
