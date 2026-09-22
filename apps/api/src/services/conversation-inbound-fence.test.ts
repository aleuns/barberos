import assert from 'node:assert/strict';
import test from 'node:test';
import { env } from '../lib/env';
import { prisma } from '../lib/prisma';
import { processPersistedWahaWebhookEvent } from './conversation-engine.service';
import {
  applyWebhookDomainTransition,
  claimAndProcessWebhookEvent,
  claimWebhookEvent,
} from './communication-webhook-recovery.service';

type Fixture = { userId: string; accountId: string; barberiaId: string; channelId: string; sessionId: string };

function suffix() { return `inbound-fence-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`; }

async function createFixture(): Promise<Fixture> {
  const id = suffix();
  const user = await prisma.usuario.create({ data: { nombre: 'R1', apellido: id, email: `${id}@example.test`, passwordHash: 'test' } });
  const account = await prisma.cuenta.create({ data: { ownerId: user.id, plan: 'MULTI_BRANCH', businessName: `R1 ${id}`, slug: id } });
  const barberia = await prisma.barberia.create({
    data: {
      cuentaId: account.id,
      nombre: `R1 ${id}`,
      landingConfig: {
        create: {
          enabled: true, bookingEnabled: true, bookingMode: 'CALENDAR_AUTO', bookingConfirmationMode: 'CALENDAR_AUTO',
          bookingWhatsappDestination: 'ASSISTED', whatsappAssistantEnabled: true, slug: id, assistantConfigJson: { enabled: true },
        },
      },
    },
  });
  const sessionId = `r1-${id}`;
  const channel = await prisma.whatsAppChannel.create({ data: {
    ownerType: 'ACCOUNT', useCase: 'TENANT_BOOKING', provider: 'WAHA', status: 'CONECTADO',
    accountId: account.id, barberiaId: barberia.id, wahaSessionId: sessionId,
  } });
  return { userId: user.id, accountId: account.id, barberiaId: barberia.id, channelId: channel.id, sessionId };
}

async function cleanupFixture(fixture: Fixture) {
  await prisma.communicationWebhookEvent.deleteMany({ where: { whatsappChannelId: fixture.channelId } });
  await prisma.conversationMessage.deleteMany({ where: { barberiaId: fixture.barberiaId } });
  await prisma.conversationThread.deleteMany({ where: { barberiaId: fixture.barberiaId } });
  await prisma.whatsAppChannel.deleteMany({ where: { id: fixture.channelId } });
  await prisma.landingConfig.deleteMany({ where: { barberiaId: fixture.barberiaId } });
  await prisma.barberia.deleteMany({ where: { id: fixture.barberiaId } });
  await prisma.cuenta.deleteMany({ where: { id: fixture.accountId } });
  await prisma.usuario.deleteMany({ where: { id: fixture.userId } });
}

function inboundPayload(sessionId: string, externalId: string, text = 'hola') {
  return { event: 'message', session: sessionId, payload: {
    id: externalId, from: '5491112345678@c.us', body: text, fromMe: false, timestamp: Math.floor(Date.now() / 1000),
  } };
}

async function createInboundEvent(fixture: Fixture, label: string) {
  const externalId = `${label}-${suffix()}`;
  const payload = inboundPayload(fixture.sessionId, externalId);
  return prisma.communicationWebhookEvent.create({ data: {
    channel: 'WHATSAPP', provider: 'WAHA', eventType: 'MESSAGE_TEXT', whatsappChannelId: fixture.channelId,
    providerEventId: externalId, dedupeKey: `r1:${externalId}`,
    payloadJson: { rawPayload: payload.payload, wahaSessionId: fixture.sessionId, wahaEventName: 'message' },
  } });
}

async function processDurableEvent(eventId: string, leaseOwner: string, fixture: Fixture) {
  const event = await prisma.communicationWebhookEvent.findUniqueOrThrow({ where: { id: eventId } });
  const persisted = event.payloadJson as { rawPayload: unknown; wahaSessionId: string; wahaEventName: string };
  return processPersistedWahaWebhookEvent({
    rawBody: event.rawBodyFingerprint ?? `r1:${event.id}`,
    reprocessEventId: event.id,
    lease: { eventId: event.id, leaseOwner },
    payload: { event: persisted.wahaEventName, session: persisted.wahaSessionId, payload: persisted.rawPayload },
  });
}

async function counts(fixture: Fixture, eventId: string) {
  const [threads, sessions, inbound, outbound, deliveries, applications] = await Promise.all([
    prisma.conversationThread.count({ where: { barberiaId: fixture.barberiaId } }),
    prisma.whatsAppBookingSession.count({ where: { barberiaId: fixture.barberiaId } }),
    prisma.conversationMessage.count({ where: { barberiaId: fixture.barberiaId, direction: 'INBOUND' } }),
    prisma.conversationMessage.count({ where: { barberiaId: fixture.barberiaId, direction: 'OUTBOUND' } }),
    prisma.conversationOutboundDelivery.count({ where: { conversationMessage: { barberiaId: fixture.barberiaId } } }),
    prisma.conversationInboundApplication.count({ where: { webhookEventId: eventId, status: 'APPLIED' } }),
  ]);
  return { threads, sessions, inbound, outbound, deliveries, applications };
}

const originalWahaApiUrl = env.WAHA_API_URL;
const originalWahaApiKey = env.WAHA_API_KEY;
test.before(() => { env.WAHA_API_URL = 'http://waha.test'; env.WAHA_API_KEY = 'r1-test-key'; });
test.after(async () => { env.WAHA_API_URL = originalWahaApiUrl; env.WAHA_API_KEY = originalWahaApiKey; await prisma.$disconnect(); });

test('R1: request y recovery convergen en una sola transición durable y no reinterpretan un crash posterior al commit', async () => {
  const fixture = await createFixture();
  const event = await createInboundEvent(fixture, 'crash-after-commit');
  try {
    const first = await claimWebhookEvent(event.id, 'immediate-owner');
    assert.ok(first);
    await processDurableEvent(event.id, first.leaseOwner!, fixture);
    assert.deepEqual(await counts(fixture, event.id), { threads: 1, sessions: 1, inbound: 1, outbound: 1, deliveries: 1, applications: 1 });

    // Simulate death after local commit and before administrative completion.
    await prisma.communicationWebhookEvent.update({ where: { id: event.id }, data: { leaseExpiresAt: new Date(0) } });
    let recoveryCallbacks = 0;
    assert.equal(await claimAndProcessWebhookEvent(event.id, 'scheduler-owner', async (_event, lease) => {
      recoveryCallbacks += 1;
      await processDurableEvent(event.id, lease.leaseOwner, fixture);
    }), true);
    assert.equal(recoveryCallbacks, 1);
    assert.deepEqual(await counts(fixture, event.id), { threads: 1, sessions: 1, inbound: 1, outbound: 1, deliveries: 1, applications: 1 });
    assert.equal((await prisma.communicationWebhookEvent.findUniqueOrThrow({ where: { id: event.id } })).processingStatus, 'PROCESSED');
    assert.equal(await claimAndProcessWebhookEvent(event.id, 'processed-replay', async () => { throw new Error('must not execute'); }), false);
  } finally { await cleanupFixture(fixture); }
});

test('R1: el worker vencido no confirma efectos y el nuevo propietario aplica una única vez', async () => {
  const fixture = await createFixture();
  const event = await createInboundEvent(fixture, 'stale-owner');
  try {
    const old = await claimWebhookEvent(event.id, 'old-owner');
    assert.ok(old);
    await prisma.communicationWebhookEvent.update({ where: { id: event.id }, data: { leaseExpiresAt: new Date(0) } });
    const current = await claimWebhookEvent(event.id, 'current-owner');
    assert.ok(current);
    await assert.rejects(() => processDurableEvent(event.id, old.leaseOwner!, fixture), { name: 'WEBHOOK_LEASE_LOST' });
    assert.deepEqual(await counts(fixture, event.id), { threads: 0, sessions: 0, inbound: 0, outbound: 0, deliveries: 0, applications: 0 });
    await processDurableEvent(event.id, current.leaseOwner!, fixture);
    assert.deepEqual(await counts(fixture, event.id), { threads: 1, sessions: 1, inbound: 1, outbound: 1, deliveries: 1, applications: 1 });
  } finally { await cleanupFixture(fixture); }
});

test('R1: el claimant inmediato y el recovery concurrente generan una sola sesión, respuesta y entrega', async () => {
  const fixture = await createFixture();
  const event = await createInboundEvent(fixture, 'concurrent-claimants');
  try {
    const outcomes = await Promise.all([
      claimAndProcessWebhookEvent(event.id, 'http-owner', async (_event, lease) => { await processDurableEvent(event.id, lease.leaseOwner, fixture); }),
      claimAndProcessWebhookEvent(event.id, 'scheduler-owner', async (_event, lease) => { await processDurableEvent(event.id, lease.leaseOwner, fixture); }),
    ]);
    assert.equal(outcomes.filter(Boolean).length, 1);
    assert.deepEqual(await counts(fixture, event.id), { threads: 1, sessions: 1, inbound: 1, outbound: 1, deliveries: 1, applications: 1 });
  } finally { await cleanupFixture(fixture); }
});

test('R1: el CAS final aborta todos los efectos si cambia el ownership durante la transición', async () => {
  const event = await prisma.communicationWebhookEvent.create({ data: {
    channel: 'WHATSAPP', provider: 'WAHA', eventType: 'MESSAGE_TEXT', dedupeKey: `r1-fence-${suffix()}`, payloadJson: {},
  } });
  try {
    const claim = await claimWebhookEvent(event.id, 'owner-a');
    assert.ok(claim);
    await assert.rejects(() => applyWebhookDomainTransition({
      eventId: event.id,
      leaseOwner: claim.leaseOwner!,
      apply: async (tx) => {
        await tx.technicalAuditLog.create({ data: { action: 'R1_STALE_EFFECT', entityType: 'CommunicationWebhookEvent', entityId: event.id } });
        // Controlled in-transaction ownership change: the final conditional
        // update must affect zero rows and roll this whole transaction back.
        await tx.communicationWebhookEvent.update({ where: { id: event.id }, data: { leaseOwner: 'owner-b' } });
        return { resultJson: { stale: true } };
      },
    }), { name: 'WEBHOOK_LEASE_LOST' });
    assert.equal(await prisma.conversationInboundApplication.count({ where: { webhookEventId: event.id } }), 0);
    assert.equal(await prisma.technicalAuditLog.count({ where: { action: 'R1_STALE_EFFECT', entityId: event.id } }), 0);
    assert.equal((await prisma.communicationWebhookEvent.findUniqueOrThrow({ where: { id: event.id } })).leaseOwner, claim.leaseOwner);
  } finally { await prisma.communicationWebhookEvent.delete({ where: { id: event.id } }); }
});

test('R1: un fallo anterior al commit revierte efectos y el retry conserva un único resultado', async () => {
  const event = await prisma.communicationWebhookEvent.create({ data: {
    channel: 'WHATSAPP', provider: 'WAHA', eventType: 'MESSAGE_TEXT', dedupeKey: `r1-failure-${suffix()}`, payloadJson: {},
  } });
  try {
    await assert.rejects(() => claimAndProcessWebhookEvent(event.id, 'failing-owner', async (_event, lease) => {
      await applyWebhookDomainTransition({
        ...lease,
        apply: async (tx) => {
          await tx.technicalAuditLog.create({ data: { action: 'R1_SHOULD_ROLLBACK', entityType: 'CommunicationWebhookEvent', entityId: event.id } });
          throw new Error('before-domain-commit');
        },
      });
    }));
    assert.equal(await prisma.conversationInboundApplication.count({ where: { webhookEventId: event.id } }), 0);
    assert.equal(await prisma.technicalAuditLog.count({ where: { action: 'R1_SHOULD_ROLLBACK', entityId: event.id } }), 0);
    const failed = await prisma.communicationWebhookEvent.findUniqueOrThrow({ where: { id: event.id } });
    assert.equal(failed.processingStatus, 'FAILED');
    assert.ok(failed.nextAttemptAt);
    await prisma.communicationWebhookEvent.update({ where: { id: event.id }, data: { nextAttemptAt: new Date(0) } });
    assert.equal(await claimAndProcessWebhookEvent(event.id, 'retry-owner', async (_event, lease) => {
      await applyWebhookDomainTransition({
        ...lease,
        apply: async (tx) => {
          await tx.technicalAuditLog.create({ data: { action: 'R1_COMMITTED_ONCE', entityType: 'CommunicationWebhookEvent', entityId: event.id } });
          return { resultJson: { result: 'once' } };
        },
      });
    }), true);
    assert.equal(await prisma.conversationInboundApplication.count({ where: { webhookEventId: event.id, status: 'APPLIED' } }), 1);
    assert.equal(await prisma.technicalAuditLog.count({ where: { action: 'R1_COMMITTED_ONCE', entityId: event.id } }), 1);
  } finally { await prisma.communicationWebhookEvent.delete({ where: { id: event.id } }); }
});
