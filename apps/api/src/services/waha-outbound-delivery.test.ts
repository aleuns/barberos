import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import test from 'node:test';
import { prisma } from '../lib/prisma';
import { env } from '../lib/env';
import { enqueueWahaOutboundMessage, processWahaOutboundDelivery, reconcileWahaOutboundEvent, resolveUnknownWahaDelivery } from './waha-outbound-delivery.service';

const suffix = crypto.randomUUID();
let userId: string, cuentaId: string, barberiaId: string;
const originalUrl = env.WAHA_API_URL;
const originalFetch = globalThis.fetch;

test.before(async () => {
  const user = await prisma.usuario.create({ data: { email: `delivery-${suffix}@example.com`, nombre: 'Owner', apellido: 'Delivery', passwordHash: 'test-only' } });
  userId = user.id;
  const account = await prisma.cuenta.create({ data: { ownerId: userId, slug: `delivery-${suffix}`, businessName: 'Delivery', plan: 'PROFESSIONAL', countryCode: 'AR' } });
  cuentaId = account.id;
  barberiaId = (await prisma.barberia.create({ data: { cuentaId, nombre: 'Delivery', pais: 'Argentina' } })).id;
  env.WAHA_API_URL = 'http://waha.invalid';
});
test.after(async () => {
  globalThis.fetch = originalFetch;
  env.WAHA_API_URL = originalUrl;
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
  const session = `delivery-${crypto.randomUUID()}`;
  const channel = await prisma.whatsAppChannel.create({ data: { provider: 'WAHA', ownerType: 'ACCOUNT', useCase: 'TENANT_BOOKING', status: 'CONECTADO', accountId: cuentaId, barberiaId, wahaSessionId: session } });
  const thread = await prisma.conversationThread.create({ data: { channel: 'WHATSAPP', provider: 'WAHA', whatsappChannelId: channel.id, externalContactKey: session, externalContactId: '5491112345678@c.us', cuentaId, barberiaId } });
  const enqueue = () => prisma.$transaction((tx) => enqueueWahaOutboundMessage({ thread, text: 'Confirmación de reserva', recipient: '+54 9 11 1234 5678' }, tx));
  return { channel, thread, session, enqueue };
}
function deferred() {
  let release!: () => void;
  const promise = new Promise<void>((resolve) => { release = resolve; });
  return { promise, release };
}

test('SENDING vencida pasa a UNKNOWN y nunca repite transporte, también bloquea la siguiente entrega', async () => {
  const f = await fixture();
  const delivery = await f.enqueue();
  const next = await f.enqueue();
  await prisma.conversationOutboundDelivery.update({ where: { id: delivery.id }, data: { status: 'SENDING', leaseOwner: 'dead-worker', leaseExpiresAt: new Date(0) } });
  let sends = 0;
  globalThis.fetch = async () => { sends += 1; throw new Error('transport forbidden'); };
  await Promise.all([processWahaOutboundDelivery(delivery.id), processWahaOutboundDelivery(next.id)]);
  assert.equal(sends, 0);
  assert.equal((await prisma.conversationOutboundDelivery.findUniqueOrThrow({ where: { id: delivery.id } })).status, 'UNKNOWN');
  assert.equal((await prisma.conversationOutboundDelivery.findUniqueOrThrow({ where: { id: next.id } })).status, 'PENDING');
});

test('mensaje y delivery rollback juntos y siempre están persistidos antes del transporte', async () => {
  const f = await fixture();
  await assert.rejects(prisma.$transaction(async (tx) => { await enqueueWahaOutboundMessage({ thread: f.thread, text: 'rollback', recipient: '5491112345678' }, tx); throw new Error('injected'); }));
  assert.equal(await prisma.conversationMessage.count({ where: { threadId: f.thread.id } }), 0);
  const delivery = await f.enqueue();
  globalThis.fetch = async () => {
    assert.equal(await prisma.conversationOutboundDelivery.count({ where: { id: delivery.id, status: 'SENDING' } }), 1);
    assert.equal(await prisma.conversationMessage.count({ where: { id: delivery.conversationMessageId } }), 1);
    return new Response(JSON.stringify({ id: `provider-${crypto.randomUUID()}` }), { status: 200 });
  };
  await processWahaOutboundDelivery(delivery.id);
  assert.equal((await prisma.conversationOutboundDelivery.findUniqueOrThrow({ where: { id: delivery.id } })).status, 'SENT');
});

test('dos workers y dos mensajes del mismo destino permiten un único transporte simultáneo', async () => {
  const f = await fixture();
  const first = await f.enqueue(), second = await f.enqueue();
  const entered = deferred(), finish = deferred();
  let sends = 0;
  globalThis.fetch = async () => { sends += 1; entered.release(); await finish.promise; return new Response(JSON.stringify({ id: `provider-${crypto.randomUUID()}` }), { status: 200 }); };
  const processing = processWahaOutboundDelivery(first.id, 'first');
  await Promise.race([entered.promise, processing.then(() => { throw new Error('El worker terminó sin iniciar el transporte'); })]);
  try {
    assert.deepEqual(await Promise.all([processWahaOutboundDelivery(first.id, 'second'), processWahaOutboundDelivery(second.id, 'third')]), [null, null]);
    assert.equal(sends, 1);
  } finally { finish.release(); await processing; }
  assert.equal(await prisma.conversationMessage.count({ where: { threadId: f.thread.id } }), 2);
});

test('timeout es UNKNOWN, scheduler no reenvía y message.any asocia el ID por coincidencia única', async () => {
  const f = await fixture();
  const delivery = await f.enqueue();
  let sends = 0;
  globalThis.fetch = async () => { sends += 1; throw new DOMException('timeout', 'TimeoutError'); };
  await assert.rejects(processWahaOutboundDelivery(delivery.id));
  const unknown = await prisma.conversationOutboundDelivery.findUniqueOrThrow({ where: { id: delivery.id } });
  assert.equal(unknown.status, 'UNKNOWN');
  assert.equal(unknown.nextAttemptAt, null);
  await processWahaOutboundDelivery(delivery.id);
  assert.equal(sends, 1);
  const result = await reconcileWahaOutboundEvent({ sessionId: f.session, externalMessageId: 'unique-outgoing', recipient: '5491112345678@c.us', text: delivery.conversationMessage.textBody, occurredAt: delivery.createdAt });
  assert.deepEqual(result, { matched: true, ambiguous: false });
  assert.equal((await prisma.conversationOutboundDelivery.findUniqueOrThrow({ where: { id: delivery.id } })).externalMessageId, 'unique-outgoing');
  await reconcileWahaOutboundEvent({ sessionId: f.session, externalMessageId: 'unique-outgoing', recipient: null, text: null, occurredAt: null, ack: '3', ackOnly: true });
  assert.equal((await prisma.conversationMessage.findUniqueOrThrow({ where: { id: delivery.conversationMessageId } })).externalStatus, '3');
  assert.equal(await prisma.conversationMessage.count({ where: { threadId: f.thread.id } }), 1);
});

test('reconciliación ambigua o de otra sesión conserva UNKNOWN; ack sin asociación no crea nada', async () => {
  const f = await fixture();
  const first = await f.enqueue(), second = await f.enqueue();
  await prisma.conversationOutboundDelivery.updateMany({ where: { id: { in: [first.id, second.id] } }, data: { status: 'UNKNOWN' } });
  const input = { sessionId: f.session, externalMessageId: 'ambiguous-id', recipient: '5491112345678@c.us', text: first.conversationMessage.textBody, occurredAt: first.createdAt };
  assert.deepEqual(await reconcileWahaOutboundEvent(input), { matched: false, ambiguous: true });
  assert.deepEqual(await reconcileWahaOutboundEvent({ ...input, sessionId: 'unrelated' }), { matched: false, ambiguous: false });
  assert.deepEqual(await reconcileWahaOutboundEvent({ ...input, ackOnly: true, ack: '2' }), { matched: false, ambiguous: false });
  assert.equal(await prisma.conversationOutboundDelivery.count({ where: { whatsappChannelId: f.channel.id, status: 'UNKNOWN' } }), 2);
});

test('resolución manual verifica tenant y audita atómicamente las tres decisiones', async () => {
  for (const decision of ['MARK_SENT', 'RETRY', 'DISCARD'] as const) {
    const f = await fixture();
    const delivery = await f.enqueue();
    await prisma.conversationOutboundDelivery.update({ where: { id: delivery.id }, data: { status: 'UNKNOWN' } });
    const input = { deliveryId: delivery.id, threadId: f.thread.id, cuentaId, barberiaId, userId, decision, reason: 'Verificación manual realizada' };
    await assert.rejects(resolveUnknownWahaDelivery({ ...input, cuentaId: 'another-account' }));
    assert.equal((await prisma.conversationOutboundDelivery.findUniqueOrThrow({ where: { id: delivery.id } })).status, 'UNKNOWN');
    const outcomes = await Promise.allSettled([resolveUnknownWahaDelivery(input), resolveUnknownWahaDelivery(input)]);
    assert.equal(outcomes.filter((item) => item.status === 'fulfilled').length, 1);
    assert.equal(await prisma.technicalAuditLog.count({ where: { entityId: delivery.id, action: 'WAHA_DELIVERY_UNKNOWN_RESOLVED' } }), 1);
    const result = await prisma.conversationOutboundDelivery.findUniqueOrThrow({ where: { id: delivery.id } });
    assert.equal(result.status, decision === 'MARK_SENT' ? 'SENT' : decision === 'RETRY' ? 'PENDING' : 'FAILED');
    if (decision !== 'RETRY') { assert.equal(result.nextAttemptAt, null); assert.equal(await processWahaOutboundDelivery(delivery.id), null); }
  }
});

test('decisión humana compite con reconciliación sin sobrescribir la decisión ganadora', async () => {
  const f = await fixture();
  const delivery = await f.enqueue();
  await prisma.conversationOutboundDelivery.update({ where: { id: delivery.id }, data: { status: 'UNKNOWN' } });
  await Promise.allSettled([
    resolveUnknownWahaDelivery({ deliveryId: delivery.id, threadId: f.thread.id, cuentaId, barberiaId, userId, decision: 'DISCARD', reason: 'Descartar esta respuesta' }),
    reconcileWahaOutboundEvent({ sessionId: f.session, externalMessageId: 'race-id', recipient: delivery.recipient, text: delivery.conversationMessage.textBody, occurredAt: delivery.createdAt }),
  ]);
  const result = await prisma.conversationOutboundDelivery.findUniqueOrThrow({ where: { id: delivery.id } });
  const audits = await prisma.technicalAuditLog.count({ where: { entityId: delivery.id, action: 'WAHA_DELIVERY_UNKNOWN_RESOLVED' } });
  assert.ok(result.status === 'SENT' || result.status === 'FAILED');
  assert.equal(audits, result.status === 'FAILED' ? 1 : 0);
  assert.equal(await processWahaOutboundDelivery(delivery.id), null);
});

test('IDs externos iguales entre sesiones se asocian sólo a su canal y ack no cruza tenants', async () => {
  const one = await fixture(), two = await fixture();
  const first = await one.enqueue(), second = await two.enqueue();
  await prisma.conversationOutboundDelivery.updateMany({ where: { id: { in: [first.id, second.id] } }, data: { status: 'UNKNOWN' } });
  for (const [f, delivery] of [[one, first], [two, second]] as const) {
    assert.equal((await reconcileWahaOutboundEvent({ sessionId: f.session, externalMessageId: 'same-provider-id', recipient: delivery.recipient, text: delivery.conversationMessage.textBody, occurredAt: delivery.createdAt })).matched, true);
  }
  await reconcileWahaOutboundEvent({ sessionId: one.session, externalMessageId: 'same-provider-id', recipient: null, text: null, occurredAt: null, ackOnly: true, ack: '3' });
  const firstMessage = await prisma.conversationMessage.findUniqueOrThrow({ where: { id: first.conversationMessageId } });
  const secondMessage = await prisma.conversationMessage.findUniqueOrThrow({ where: { id: second.conversationMessageId } });
  assert.equal(firstMessage.externalStatus, '3');
  assert.equal(secondMessage.externalStatus, null);
  assert.notEqual(firstMessage.externalMessageId, secondMessage.externalMessageId);
});

test('respuesta del bot en cola se descarta al pausar; mensajes humanos siguen siendo elegibles', async () => {
  const f = await fixture();
  const assistant = await prisma.$transaction((tx) => enqueueWahaOutboundMessage({ thread: f.thread, text: 'Respuesta bot', recipient: f.thread.externalContactId!, metadata: { source: 'whatsapp_booking_assistant_waha' } }, tx));
  const human = await f.enqueue();
  await prisma.conversationThread.update({ where: { id: f.thread.id }, data: { mode: 'HUMAN_ACTIVE' } });
  let sends = 0;
  globalThis.fetch = async () => { sends += 1; return new Response(JSON.stringify({ id: `human-${crypto.randomUUID()}` }), { status: 200 }); };
  await processWahaOutboundDelivery(assistant.id);
  assert.equal(sends, 0);
  const stopped = await prisma.conversationOutboundDelivery.findUniqueOrThrow({ where: { id: assistant.id } });
  assert.equal(stopped.status, 'FAILED');
  assert.equal(stopped.nextAttemptAt, null);
  await processWahaOutboundDelivery(human.id);
  assert.equal(sends, 1);
});

test('fallo de auditoría revierte la decisión manual de UNKNOWN', async () => {
  const f = await fixture();
  const delivery = await f.enqueue();
  await prisma.conversationOutboundDelivery.update({ where: { id: delivery.id }, data: { status: 'UNKNOWN' } });
  const realTransaction = prisma.$transaction.bind(prisma);
  const original = prisma.$transaction;
  prisma.$transaction = ((callback: (tx: unknown) => Promise<unknown>, options: unknown) => realTransaction(async (tx) => {
    const proxy = new Proxy(tx, { get(target, property) {
      if (property === 'technicalAuditLog') return new Proxy(target.technicalAuditLog, { get(delegate, method) {
        if (method === 'create') return async () => { throw new Error('audit-injected-failure'); };
        return Reflect.get(delegate, method);
      } });
      return Reflect.get(target, property);
    } });
    return callback(proxy);
  }, options as never)) as typeof prisma.$transaction;
  try {
    await assert.rejects(resolveUnknownWahaDelivery({ deliveryId: delivery.id, threadId: f.thread.id, cuentaId, barberiaId, userId, decision: 'RETRY', reason: 'Reintento manual' }), /audit-injected-failure/);
  } finally { prisma.$transaction = original; }
  assert.equal((await prisma.conversationOutboundDelivery.findUniqueOrThrow({ where: { id: delivery.id } })).status, 'UNKNOWN');
  assert.equal(await prisma.technicalAuditLog.count({ where: { entityId: delivery.id } }), 0);
});

test('un worker viejo no confirma después de retry con la misma etiqueta de worker', async () => {
  const f = await fixture();
  const delivery = await f.enqueue();
  const entered = deferred(), finish = deferred();
  let calls = 0;
  globalThis.fetch = async () => {
    calls += 1;
    if (calls === 1) { entered.release(); await finish.promise; return new Response(JSON.stringify({ id: 'old-owner-message' }), { status: 200 }); }
    return new Response(JSON.stringify({ id: 'new-owner-message' }), { status: 200 });
  };
  const old = processWahaOutboundDelivery(delivery.id, 'reused-label');
  await Promise.race([entered.promise, old.then(() => { throw new Error('El worker terminó sin iniciar el transporte'); })]);
  try {
    await prisma.conversationOutboundDelivery.update({ where: { id: delivery.id }, data: { status: 'UNKNOWN', leaseOwner: null, leaseExpiresAt: null } });
    await resolveUnknownWahaDelivery({ deliveryId: delivery.id, threadId: f.thread.id, cuentaId, barberiaId, userId, decision: 'RETRY', reason: 'Reintento autorizado tras verificación' });
    await processWahaOutboundDelivery(delivery.id, 'reused-label');
  } finally { finish.release(); }
  assert.equal(await old, null);
  const stored = await prisma.conversationOutboundDelivery.findUniqueOrThrow({ where: { id: delivery.id } });
  assert.equal(stored.status, 'SENT');
  assert.equal(stored.externalMessageId, 'new-owner-message');
  assert.equal((await prisma.conversationMessage.findUniqueOrThrow({ where: { id: delivery.conversationMessageId } })).externalMessageId, `waha:${f.channel.id}:new-owner-message`);
});
