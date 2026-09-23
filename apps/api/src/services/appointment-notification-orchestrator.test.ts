import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import test from 'node:test';
import { prisma } from '../lib/prisma';
import { env } from '../lib/env';
import { secretService } from './secret.service';
import { ensurePlanCatalogSeeded } from './plan-catalog.service';
import { resolveCommunicationProvider } from './communication-providers.service';
import { createAppointmentNotificationIntent, deliverAppointmentNotification, recoverAppointmentNotificationIntents } from './appointment-notification-orchestrator.service';
import { processWahaOutboundDelivery, recoverWahaOutboundDeliveries } from './waha-outbound-delivery.service';

async function fixture(provider = 'WAHA') {
  const suffix = crypto.randomUUID();
  const owner = await prisma.usuario.create({ data: { nombre: 'Owner', apellido: 'Prueba', email: `notification-${suffix}@example.com`, passwordHash: 'test-only' } });
  const account = await prisma.cuenta.create({ data: { ownerId: owner.id, businessName: 'Notificaciones', slug: `notification-${suffix}`, plan: 'MULTI_BRANCH' } });
  const barberia = await prisma.barberia.create({ data: { cuentaId: account.id, nombre: 'Sucursal', pais: 'Argentina', sucursales: { create: { nombre: 'Principal' } } }, include: { sucursales: true } });
  const sucursalId = barberia.sucursales[0]!.id;
  const cliente = await prisma.cliente.create({ data: { cuentaId: account.id, barberiaId: barberia.id, sucursalId, nombre: 'Ana', apellido: 'Prueba', telefono: '+5492915044843', acceptsTransactionalNotifications: true } });
  const barbero = await prisma.barbero.create({ data: { barberiaId: barberia.id, sucursalId, nombre: 'Profesional', apellido: 'Prueba', telefono: '5491112345679' } });
  const servicio = await prisma.servicio.create({ data: { barberiaId: barberia.id, nombre: 'Corte', categoria: 'Cabello', duracionMinutos: 30, precio: 10000 } });
  const turno = await prisma.turno.create({ data: { barberiaId: barberia.id, sucursalId, clienteId: cliente.id, barberoId: barbero.id, servicioId: servicio.id, fecha: new Date('2027-01-10T00:00:00.000Z'), horaInicio: '14:00', horaFin: '14:30', estado: 'CONFIRMADO' } });
  const channel = await prisma.whatsAppChannel.create({ data: { accountId: account.id, barberiaId: barberia.id, ownerType: 'ACCOUNT', useCase: 'TENANT_BOOKING', provider, status: 'CONECTADO', wahaSessionId: `notification-${suffix}`, phoneNumberId: `phone-${suffix}` } });
  return { owner, account, barberia, turno, cliente, channel, input: { turnoId: turno.id, barberiaId: barberia.id, cuentaId: account.id, event: 'BOOKING_CONFIRMED' as const, version: 'booking-transition' } };
}
async function cleanup(f: Awaited<ReturnType<typeof fixture>>) {
  await prisma.conversationThread.deleteMany({ where: { barberiaId: f.barberia.id } });
  await prisma.turno.deleteMany({ where: { barberiaId: f.barberia.id } });
  await prisma.whatsAppChannel.deleteMany({ where: { barberiaId: f.barberia.id } });
  await prisma.cliente.deleteMany({ where: { barberiaId: f.barberia.id } });
  await prisma.barbero.deleteMany({ where: { barberiaId: f.barberia.id } });
  await prisma.servicio.deleteMany({ where: { barberiaId: f.barberia.id } });
  await prisma.sucursal.deleteMany({ where: { barberiaId: f.barberia.id } });
  await prisma.barberia.delete({ where: { id: f.barberia.id } });
  await prisma.cuenta.delete({ where: { id: f.account.id } });
  await prisma.usuario.delete({ where: { id: f.owner.id } });
}
async function installDeliveryFault(channelId: string, intentId?: string) {
  const name = `notification_fault_${crypto.randomUUID().replaceAll('-', '')}`;
  // IDs are generated test CUIDs, not application input; both effects are tenant-fixture scoped.
  const action = intentId
    ? `UPDATE "AppointmentNotificationIntent" SET "leaseOwner" = 'replacement-owner' WHERE "id" = '${intentId}';`
    : `RAISE EXCEPTION 'injected delivery persistence failure';`;
  await prisma.$executeRawUnsafe(`CREATE FUNCTION "${name}"() RETURNS trigger LANGUAGE plpgsql AS $body$ BEGIN IF NEW."whatsappChannelId" = '${channelId}' THEN ${action} END IF; RETURN NEW; END $body$;`);
  await prisma.$executeRawUnsafe(`CREATE TRIGGER "${name}" BEFORE INSERT ON "ConversationOutboundDelivery" FOR EACH ROW EXECUTE FUNCTION "${name}"();`);
  return async () => {
    await prisma.$executeRawUnsafe(`DROP TRIGGER IF EXISTS "${name}" ON "ConversationOutboundDelivery";`);
    await prisma.$executeRawUnsafe(`DROP FUNCTION IF EXISTS "${name}"();`);
  };
}
const oldWahaUrl = env.WAHA_API_URL;
test.before(async () => { env.WAHA_API_URL = 'http://waha.test.invalid'; await ensurePlanCatalogSeeded(prisma); });
test.after(async () => { env.WAHA_API_URL = oldWahaUrl; await prisma.$disconnect(); });

// This suite mocks the provider boundary: no actual WhatsApp HTTP calls are permitted.
test('notification intent rolls back with the booking transaction and preserves the civil appointment day', async () => {
  const f = await fixture();
  try {
    await assert.rejects(prisma.$transaction(async (tx) => {
      await tx.turno.update({ where: { id: f.turno.id }, data: { estado: 'CANCELADO' } });
      await createAppointmentNotificationIntent({ ...f.input, event: 'BOOKING_CANCELLED' }, tx);
      throw new Error('injected booking rollback');
    }), /injected booking rollback/);
    assert.equal(await prisma.appointmentNotificationIntent.count({ where: { turnoId: f.turno.id } }), 0);
    assert.equal((await prisma.turno.findUniqueOrThrow({ where: { id: f.turno.id } })).estado, 'CONFIRMADO');
    const intent = await createAppointmentNotificationIntent(f.input);
    assert.match(intent!.textBody!, /10\/01\/2027/);
  } finally { await cleanup(f); }
});

test('same logical notification remains one intent across concurrency, changed phone and changed channel', async () => {
  const f = await fixture();
  try {
    const results = await Promise.all(Array.from({ length: 4 }, () => createAppointmentNotificationIntent(f.input)));
    assert.equal(new Set(results.map((intent) => intent!.id)).size, 1);
    await prisma.cliente.update({ where: { id: f.cliente.id }, data: { telefono: '+5492915044844' } });
    await prisma.whatsAppChannel.update({ where: { id: f.channel.id }, data: { status: 'DESCONECTADO' } });
    await prisma.whatsAppChannel.create({ data: { accountId: f.account.id, barberiaId: f.barberia.id, ownerType: 'ACCOUNT', useCase: 'TENANT_BOOKING', provider: 'WAHA', status: 'CONECTADO', wahaSessionId: `replacement-${crypto.randomUUID()}` } });
    const replay = await createAppointmentNotificationIntent(f.input);
    assert.equal(replay!.id, results[0]!.id);
    assert.equal(replay!.recipient, results[0]!.recipient);
    assert.equal(replay!.whatsappChannelId, f.channel.id);
    assert.equal(await prisma.appointmentNotificationIntent.count({ where: { turnoId: f.turno.id } }), 1);
    assert.equal(await createAppointmentNotificationIntent({ ...f.input, cuentaId: 'another-account' }), null);
  } finally { await cleanup(f); }
});

test('two notification workers persist one message and delivery before one transport, and retries preserve both', async (t) => {
  const f = await fixture();
  const provider = resolveCommunicationProvider({ channel: 'WHATSAPP', provider: 'WAHA' });
  let calls = 0;
  try {
    const intent = (await createAppointmentNotificationIntent(f.input))!;
    t.mock.method(provider, 'sendTextMessage', async () => {
      calls += 1;
      const pending = await prisma.appointmentNotificationIntent.findUniqueOrThrow({ where: { id: intent.id }, include: { conversationMessage: { include: { deliveries: true } } } });
      assert.equal(pending.status, 'QUEUED');
      assert.ok(pending.conversationMessageId);
      assert.equal(pending.conversationMessage!.deliveries.length, 1);
      return { channel: 'WHATSAPP' as const, provider: 'WAHA' as const, accepted: true, externalMessageId: `sent-${intent.id}`, externalRecipientId: f.cliente.telefono };
    });
    await Promise.all([deliverAppointmentNotification(intent.id, 'worker-a'), deliverAppointmentNotification(intent.id, 'worker-b')]);
    const delivery = await prisma.conversationOutboundDelivery.findFirstOrThrow({ where: { whatsappChannelId: f.channel.id } });
    await processWahaOutboundDelivery(delivery.id);
    await recoverAppointmentNotificationIntents();
    await recoverWahaOutboundDeliveries();
    await deliverAppointmentNotification(intent.id);
    const saved = await prisma.appointmentNotificationIntent.findUniqueOrThrow({ where: { id: intent.id } });
    assert.equal(saved.status, 'SENT');
    assert.equal(calls, 1);
    assert.equal(await prisma.conversationMessage.count({ where: { barberiaId: f.barberia.id, direction: 'OUTBOUND' } }), 1);
    assert.equal(await prisma.conversationOutboundDelivery.count({ where: { whatsappChannelId: f.channel.id } }), 1);
  } finally { t.mock.restoreAll(); await cleanup(f); }
});

test('WAHA timeout stays UNKNOWN across both schedulers and later manual sent synchronizes the same intent', async (t) => {
  const f = await fixture();
  const provider = resolveCommunicationProvider({ channel: 'WHATSAPP', provider: 'WAHA' });
  let calls = 0;
  t.mock.method(provider, 'sendTextMessage', async () => { calls += 1; throw new Error('network timeout'); });
  try {
    const intent = (await createAppointmentNotificationIntent(f.input))!;
    await deliverAppointmentNotification(intent.id);
    let saved = await prisma.appointmentNotificationIntent.findUniqueOrThrow({ where: { id: intent.id } });
    assert.equal(saved.status, 'UNKNOWN');
    await recoverAppointmentNotificationIntents();
    await recoverWahaOutboundDeliveries();
    await deliverAppointmentNotification(intent.id);
    assert.equal(calls, 1);
    assert.equal(await prisma.conversationOutboundDelivery.count({ where: { whatsappChannelId: f.channel.id } }), 1);
    await prisma.conversationOutboundDelivery.update({ where: { conversationMessageId: saved.conversationMessageId! }, data: { status: 'SENT', externalMessageId: 'reconciled-id', sentAt: new Date() } });
    await deliverAppointmentNotification(intent.id);
    saved = await prisma.appointmentNotificationIntent.findUniqueOrThrow({ where: { id: intent.id } });
    assert.equal(saved.status, 'SENT');
    assert.equal(saved.externalMessageId, 'reconciled-id');
    assert.equal(calls, 1);
  } finally { t.mock.restoreAll(); await cleanup(f); }
});

test('failure saving a delivery rolls back its message; recovery creates a single complete delivery', async (t) => {
  const f = await fixture();
  let removeFault: (() => Promise<void>) | undefined;
  const provider = resolveCommunicationProvider({ channel: 'WHATSAPP', provider: 'WAHA' });
  let calls = 0;
  try {
    const intent = (await createAppointmentNotificationIntent(f.input))!;
    removeFault = await installDeliveryFault(f.channel.id);
    await assert.rejects(deliverAppointmentNotification(intent.id), /injected delivery persistence failure/);
    assert.equal(await prisma.conversationMessage.count({ where: { barberiaId: f.barberia.id } }), 0);
    assert.equal((await prisma.appointmentNotificationIntent.findUniqueOrThrow({ where: { id: intent.id } })).status, 'PENDING');
    await removeFault();
    removeFault = undefined;
    t.mock.method(provider, 'sendTextMessage', async () => { calls += 1; return { channel: 'WHATSAPP' as const, provider: 'WAHA' as const, accepted: true, externalMessageId: `recovery-${intent.id}`, externalRecipientId: f.cliente.telefono }; });
    await deliverAppointmentNotification(intent.id);
    assert.equal(calls, 1);
    assert.equal(await prisma.conversationMessage.count({ where: { barberiaId: f.barberia.id } }), 1);
  } finally { await removeFault?.(); t.mock.restoreAll(); await cleanup(f); }
});

test('a declined consent or a superseded booking prevents notification transport', async (t) => {
  const f = await fixture();
  const provider = resolveCommunicationProvider({ channel: 'WHATSAPP', provider: 'WAHA' });
  let calls = 0;
  t.mock.method(provider, 'sendTextMessage', async () => { calls += 1; throw new Error('must not send'); });
  try {
    await prisma.cliente.update({ where: { id: f.cliente.id }, data: { acceptsTransactionalNotifications: false } });
    const blocked = await createAppointmentNotificationIntent(f.input);
    assert.equal(blocked!.lastError, 'CUSTOMER_NOTIFICATIONS_DISABLED');
    await deliverAppointmentNotification(blocked!.id);
    await prisma.cliente.update({ where: { id: f.cliente.id }, data: { acceptsTransactionalNotifications: true } });
    const pending = await createAppointmentNotificationIntent({ ...f.input, version: 'next-transition' });
    await prisma.turno.update({ where: { id: f.turno.id }, data: { estado: 'CANCELADO' } });
    await deliverAppointmentNotification(pending!.id);
    assert.equal((await prisma.appointmentNotificationIntent.findUniqueOrThrow({ where: { id: pending!.id } })).lastError, 'APPOINTMENT_NOTIFICATION_SUPERSEDED');
    assert.equal(calls, 0);
  } finally { t.mock.restoreAll(); await cleanup(f); }
});

test('Meta outside inbound window is explicitly blocked; timeout inside window cannot be retried', async (t) => {
  const f = await fixture('META_CLOUD');
  const provider = resolveCommunicationProvider({ channel: 'WHATSAPP', provider: 'META_CLOUD' });
  let calls = 0;
  t.mock.method(secretService, 'getSecret', async () => 'fake-test-token');
  t.mock.method(provider, 'sendTextMessage', async () => { calls += 1; throw new Error('network timeout'); });
  try {
    const blocked = (await createAppointmentNotificationIntent(f.input))!;
    await deliverAppointmentNotification(blocked.id);
    assert.equal((await prisma.appointmentNotificationIntent.findUniqueOrThrow({ where: { id: blocked.id } })).lastError, 'META_TEMPLATE_REQUIRED_NOT_CONFIGURED');
    assert.equal(calls, 0);
    await prisma.conversationThread.create({ data: { cuentaId: f.account.id, barberiaId: f.barberia.id, whatsappChannelId: f.channel.id, externalContactKey: `meta-test-${f.channel.id}`, channel: 'WHATSAPP', provider: 'META_CLOUD', participantNormalizedPhone: '5492915044843', lastInboundAt: new Date() } });
    const active = (await createAppointmentNotificationIntent({ ...f.input, version: 'inside-window' }))!;
    await deliverAppointmentNotification(active.id);
    assert.equal((await prisma.appointmentNotificationIntent.findUniqueOrThrow({ where: { id: active.id } })).status, 'UNKNOWN');
    await recoverAppointmentNotificationIntents();
    await deliverAppointmentNotification(active.id);
    assert.equal(calls, 1);
    assert.equal(await prisma.conversationMessage.count({ where: { barberiaId: f.barberia.id } }), 1);
  } finally { t.mock.restoreAll(); await cleanup(f); }
});

test('an inactive ACCOUNT channel backs off without a message and resumes after reconnecting', async (t) => {
  const f = await fixture();
  const provider = resolveCommunicationProvider({ channel: 'WHATSAPP', provider: 'WAHA' });
  let calls = 0;
  t.mock.method(provider, 'sendTextMessage', async () => { calls += 1; return { channel: 'WHATSAPP' as const, provider: 'WAHA' as const, accepted: true, externalMessageId: `reconnected-${f.turno.id}`, externalRecipientId: f.cliente.telefono }; });
  try {
    const intent = (await createAppointmentNotificationIntent(f.input))!;
    await prisma.whatsAppChannel.update({ where: { id: f.channel.id }, data: { status: 'DESCONECTADO' } });
    await deliverAppointmentNotification(intent.id);
    const failed = await prisma.appointmentNotificationIntent.findUniqueOrThrow({ where: { id: intent.id } });
    assert.equal(failed.status, 'FAILED');
    assert.ok(failed.nextAttemptAt);
    assert.equal(failed.conversationMessageId, null);
    assert.equal(calls, 0);
    await prisma.whatsAppChannel.update({ where: { id: f.channel.id }, data: { status: 'CONECTADO' } });
    await prisma.appointmentNotificationIntent.update({ where: { id: intent.id }, data: { nextAttemptAt: new Date(0) } });
    await Promise.all([deliverAppointmentNotification(intent.id), deliverAppointmentNotification(intent.id)]);
    assert.equal(calls, 1);
    assert.equal((await prisma.appointmentNotificationIntent.findUniqueOrThrow({ where: { id: intent.id } })).status, 'SENT');
  } finally { t.mock.restoreAll(); await cleanup(f); }
});

test('lost intent ownership aborts the transaction before committing message or delivery', async (t) => {
  const f = await fixture();
  let removeFault: (() => Promise<void>) | undefined;
  try {
    const intent = (await createAppointmentNotificationIntent(f.input))!;
    removeFault = await installDeliveryFault(f.channel.id, intent.id);
    await assert.rejects(deliverAppointmentNotification(intent.id), /APPOINTMENT_NOTIFICATION_LEASE_LOST/);
    assert.equal((await prisma.appointmentNotificationIntent.findUniqueOrThrow({ where: { id: intent.id } })).status, 'PENDING');
    assert.equal(await prisma.conversationMessage.count({ where: { barberiaId: f.barberia.id } }), 0);
    assert.equal(await prisma.conversationOutboundDelivery.count({ where: { whatsappChannelId: f.channel.id } }), 0);
  } finally { await removeFault?.(); t.mock.restoreAll(); await cleanup(f); }
});

test('legacy notification replay compares the entire transition version, including colons', async () => {
  const f = await fixture();
  try {
    const longerVersion = `${f.input.version}:child`;
    const legacy = (await createAppointmentNotificationIntent({ ...f.input, version: longerVersion }))!;
    await prisma.appointmentNotificationIntent.update({ where: { id: legacy.id }, data: { eventKey: `${f.turno.id}:${f.input.event}:${longerVersion}:${legacy.recipient}:${f.channel.id}` } });
    const distinct = (await createAppointmentNotificationIntent(f.input))!;
    assert.notEqual(distinct.id, legacy.id);
    const replay = (await createAppointmentNotificationIntent({ ...f.input, version: longerVersion }))!;
    assert.equal(replay.id, legacy.id);
    assert.equal(await prisma.appointmentNotificationIntent.count({ where: { turnoId: f.turno.id } }), 2);
  } finally { await cleanup(f); }
});
