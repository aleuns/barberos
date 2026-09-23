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

test('lease vigente no se roba; lease vencido se reclama una vez y dueño viejo no finaliza', async () => {
  const { claimWebhookEvent, completeWebhookEvent, failWebhookEvent, renewWebhookLease } = await import('./communication-webhook-recovery.service');
  const now = new Date();
  const event = await prisma.communicationWebhookEvent.create({ data: eventData('lease') });
  try {
    assert.ok(await claimWebhookEvent(event.id, 'old', now));
    assert.equal(await claimWebhookEvent(event.id, 'contender', now), null);
    const expired = new Date(now.getTime() + 60_001);
    assert.equal((await completeWebhookEvent(event.id, 'old', expired)).count, 0);
    assert.equal((await renewWebhookLease(event.id, 'old', expired)).count, 0);
    const results = await Promise.all([claimWebhookEvent(event.id, 'new-one', expired), claimWebhookEvent(event.id, 'new-two', expired)]);
    assert.equal(results.filter(Boolean).length, 1);
    assert.equal((await completeWebhookEvent(event.id, 'old', expired)).count, 0);
    assert.equal((await failWebhookEvent(event.id, 'old', new Error('secret'), expired)).count, 0);
    const winner = results.find(Boolean)!;
    assert.equal((await completeWebhookEvent(event.id, winner.leaseOwner!, expired)).count, 1);
    let effects = 0;
    assert.equal(await claimAndProcessWebhookEvent(event.id, 'replay', async () => { effects += 1; }), false);
    assert.equal(effects, 0);
  } finally { await prisma.communicationWebhookEvent.delete({ where: { id: event.id } }); }
});

test('dos schedulers recuperan payload durable; un FAILED del batch no impide el siguiente evento', async () => {
  const { recoverWahaWebhookEvents } = await import('./communication-webhook-recovery.service');
  const failed = await prisma.communicationWebhookEvent.create({ data: { ...eventData('bad'), payloadJson: { missing: true } } });
  const good = await prisma.communicationWebhookEvent.create({ data: eventData('good') });
  try {
    await Promise.all([recoverWahaWebhookEvents({ workerId: 'scheduler-one' }), recoverWahaWebhookEvents({ workerId: 'scheduler-two' })]);
    const stored = await prisma.communicationWebhookEvent.findUniqueOrThrow({ where: { id: good.id } });
    assert.equal(stored.processingStatus, 'PROCESSED');
    assert.equal(stored.attemptCount, 1);
    const bad = await prisma.communicationWebhookEvent.findUniqueOrThrow({ where: { id: failed.id } });
    assert.equal(bad.processingStatus, 'FAILED');
    assert.ok(bad.nextAttemptAt);
    assert.equal(bad.errorMessage, 'WAHA_WEBHOOK_PROCESSING_FAILED');
    await prisma.communicationWebhookEvent.update({ where: { id: failed.id }, data: { payloadJson: eventData('repaired').payloadJson, nextAttemptAt: new Date(0) } });
    await recoverWahaWebhookEvents();
    assert.equal((await prisma.communicationWebhookEvent.findUniqueOrThrow({ where: { id: failed.id } })).processingStatus, 'PROCESSED');
  } finally { await prisma.communicationWebhookEvent.deleteMany({ where: { id: { in: [failed.id, good.id] } } }); }
});
