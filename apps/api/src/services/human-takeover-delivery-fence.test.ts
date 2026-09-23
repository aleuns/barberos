import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import test from 'node:test';
import { prisma } from '../lib/prisma';
import { env } from '../lib/env';
import { sendConversationTextMessage, takeConversationThread } from './conversation-engine.service';
import { enqueueWahaOutboundMessage, processWahaOutboundDelivery, recoverWahaOutboundDeliveries } from './waha-outbound-delivery.service';

const suffix = crypto.randomUUID();
let userId: string, cuentaId: string, barberiaId: string;
const originalFetch = globalThis.fetch;
const originalUrl = env.WAHA_API_URL;
const deferred = () => {
  let release!: () => void;
  const promise = new Promise<void>((resolve) => { release = resolve; });
  return { promise, release };
};

test.before(async () => {
  const user = await prisma.usuario.create({ data: { email: `fence-${suffix}@example.com`, nombre: 'Owner', apellido: 'Fence', passwordHash: 'test-only' } });
  userId = user.id;
  cuentaId = (await prisma.cuenta.create({ data: { ownerId: userId, slug: `fence-${suffix}`, businessName: 'Fence', plan: 'PROFESSIONAL', countryCode: 'AR' } })).id;
  barberiaId = (await prisma.barberia.create({ data: { cuentaId, nombre: 'Fence', pais: 'Argentina' } })).id;
  env.WAHA_API_URL = 'http://waha.invalid';
});
test.after(async () => {
  globalThis.fetch = originalFetch; env.WAHA_API_URL = originalUrl;
  await prisma.conversationThread.deleteMany({ where: { cuentaId } });
  await prisma.whatsAppChannel.deleteMany({ where: { accountId: cuentaId } });
  await prisma.technicalAuditLog.deleteMany({ where: { actorUserId: userId } });
  await prisma.barberia.deleteMany({ where: { id: barberiaId } });
  await prisma.cuenta.deleteMany({ where: { id: cuentaId } });
  await prisma.usuario.deleteMany({ where: { id: userId } });
  await prisma.$disconnect();
});
test.afterEach(() => { globalThis.fetch = originalFetch; });

async function fixture() {
  const channel = await prisma.whatsAppChannel.create({ data: { provider: 'WAHA', ownerType: 'ACCOUNT', useCase: 'TENANT_BOOKING', status: 'CONECTADO', accountId: cuentaId, barberiaId, wahaSessionId: `fence-${crypto.randomUUID()}` } });
  const thread = await prisma.conversationThread.create({ data: { channel: 'WHATSAPP', provider: 'WAHA', whatsappChannelId: channel.id, externalContactKey: channel.wahaSessionId!, externalContactId: '5491112345678@c.us', cuentaId, barberiaId } });
  const automated = () => prisma.$transaction((tx) => enqueueWahaOutboundMessage({ thread, text: 'Respuesta automática', recipient: thread.externalContactId!, metadata: { automation: 'BOT', source: 'whatsapp_booking_assistant_waha' } }, tx));
  const manual = () => prisma.$transaction((tx) => enqueueWahaOutboundMessage({ thread, text: 'Respuesta humana', recipient: thread.externalContactId!, metadata: { source: 'conversations_inbox' } }, tx));
  return { channel, thread, automated, manual };
}

async function take(threadId: string) {
  return takeConversationThread({ threadId, requestedByUserId: userId, cuentaId, barberiaId });
}

test('la toma humana cancela duraderamente el bot pendiente y el recovery no lo transporta', async () => {
  const f = await fixture();
  const delivery = await f.automated();
  let sends = 0;
  globalThis.fetch = async () => { sends += 1; return new Response(JSON.stringify({ id: 'forbidden' }), { status: 200 }); };
  await take(f.thread.id);
  await recoverWahaOutboundDeliveries({ workerId: 'recovery' });
  const stored = await prisma.conversationOutboundDelivery.findUniqueOrThrow({ where: { id: delivery.id } });
  assert.equal(stored.status, 'FAILED');
  assert.equal(stored.nextAttemptAt, null);
  assert.equal(stored.lastError, 'AUTOMATION_CANCELLED_BY_HUMAN_TAKEOVER');
  assert.equal(stored.transportStartedAt, null);
  assert.equal(sends, 0);
  const audit = await prisma.technicalAuditLog.findFirstOrThrow({ where: { entityId: f.thread.id, action: 'CONVERSATION_THREAD_TAKEN' }, orderBy: { createdAt: 'desc' } });
  assert.equal((audit.metadataJson as { automatedDeliveriesCancelled: number }).automatedDeliveriesCancelled, 1);
});

test('una toma posterior al fence conserva el resultado observable y no finge cancelación', async () => {
  const f = await fixture();
  const delivery = await f.automated();
  const entered = deferred(), finish = deferred();
  globalThis.fetch = async () => { entered.release(); await finish.promise; return new Response(JSON.stringify({ id: 'provider-message' }), { status: 200 }); };
  const processing = processWahaOutboundDelivery(delivery.id, 'fenced-worker');
  await entered.promise;
  const beforeTake = await prisma.conversationOutboundDelivery.findUniqueOrThrow({ where: { id: delivery.id } });
  assert.equal(beforeTake.status, 'SENDING');
  assert.ok(beforeTake.transportStartedAt);
  await take(f.thread.id);
  const duringTake = await prisma.conversationOutboundDelivery.findUniqueOrThrow({ where: { id: delivery.id } });
  assert.equal(duringTake.status, 'SENDING');
  assert.ok(duringTake.transportStartedAt);
  finish.release();
  await processing;
  assert.equal((await prisma.conversationOutboundDelivery.findUniqueOrThrow({ where: { id: delivery.id } })).status, 'SENT');
  const audit = await prisma.technicalAuditLog.findFirstOrThrow({ where: { entityId: f.thread.id, action: 'CONVERSATION_THREAD_TAKEN' }, orderBy: { createdAt: 'desc' } });
  assert.equal((audit.metadataJson as { automatedDeliveriesAlreadyAuthorized: number }).automatedDeliveriesAlreadyAuthorized, 1);
});

test('la toma no bloquea una respuesta humana durable posterior', async () => {
  const f = await fixture();
  await take(f.thread.id);
  const delivery = await f.manual();
  globalThis.fetch = async () => new Response(JSON.stringify({ id: 'human-message' }), { status: 200 });
  await processWahaOutboundDelivery(delivery.id, 'human-worker');
  assert.equal((await prisma.conversationOutboundDelivery.findUniqueOrThrow({ where: { id: delivery.id } })).status, 'SENT');
});


test('la respuesta humana usa la misma autoridad y deja el bot sin transporte', async () => {
  const f = await fixture();
  const automated = await f.automated();
  await sendConversationTextMessage({
    channel: 'WHATSAPP', provider: 'WAHA', threadId: f.thread.id, to: f.thread.externalContactId!, text: 'Te responde una persona.',
    actorKind: 'OWNER', requestedByUserId: userId, requiredOwnerType: 'ACCOUNT', recipientScope: 'CUSTOMER_FINAL', useCase: 'GENERAL', metadata: { source: 'conversations_inbox' },
  });
  const bot = await prisma.conversationOutboundDelivery.findUniqueOrThrow({ where: { id: automated.id } });
  assert.equal(bot.status, 'FAILED');
  assert.equal(bot.transportStartedAt, null);
  assert.equal(await prisma.conversationOutboundDelivery.count({ where: { conversationMessage: { threadId: f.thread.id }, status: 'PENDING' } }), 1);
  assert.equal((await prisma.conversationThread.findUniqueOrThrow({ where: { id: f.thread.id } })).mode, 'HUMAN_ACTIVE');
});

test('un lease SENDING sin autorización durable se invalida antes de transporte', async () => {
  const f = await fixture();
  const delivery = await f.automated();
  await prisma.conversationOutboundDelivery.update({ where: { id: delivery.id }, data: { status: 'SENDING', leaseOwner: 'pre-authorization', leaseExpiresAt: new Date(Date.now() + 60_000), transportStartedAt: null } });
  let sends = 0;
  globalThis.fetch = async () => { sends += 1; return new Response(JSON.stringify({ id: 'forbidden' }), { status: 200 }); };
  await take(f.thread.id);
  assert.equal((await prisma.conversationOutboundDelivery.findUniqueOrThrow({ where: { id: delivery.id } })).status, 'FAILED');
  assert.equal(await processWahaOutboundDelivery(delivery.id), null);
  assert.equal(sends, 0);
});

test('timeout posterior al fence y takeover queda UNKNOWN y recovery no lo reintenta', async () => {
  const f = await fixture();
  const delivery = await f.automated();
  const entered = deferred(), finish = deferred();
  let sends = 0;
  globalThis.fetch = async () => { sends += 1; entered.release(); await finish.promise; throw new DOMException('timeout', 'TimeoutError'); };
  const processing = processWahaOutboundDelivery(delivery.id, 'timeout-worker');
  await entered.promise;
  await take(f.thread.id);
  finish.release();
  await assert.rejects(processing);
  const stored = await prisma.conversationOutboundDelivery.findUniqueOrThrow({ where: { id: delivery.id } });
  assert.equal(stored.status, 'UNKNOWN');
  assert.equal(stored.nextAttemptAt, null);
  await recoverWahaOutboundDeliveries({ workerId: 'timeout-recovery' });
  const afterRecovery = await prisma.conversationOutboundDelivery.findUniqueOrThrow({ where: { id: delivery.id } });
  assert.equal(afterRecovery.status, 'UNKNOWN');
});
