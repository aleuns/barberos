import assert from 'node:assert/strict';
import test from 'node:test';
import { buildServer } from '../server';
import { env } from '../lib/env';
import { prisma } from '../lib/prisma';

const originalAppSecret = env.WHATSAPP_APP_SECRET;

test.after(async () => {
  env.WHATSAPP_APP_SECRET = originalAppSecret;
  await prisma.$disconnect();
});

test('POST Meta webhook rechaza y audita una configuración sin secreto de firma antes de ingerir', async () => {
  const app = await buildServer();
  env.WHATSAPP_APP_SECRET = undefined;

  try {
    await prisma.systemSecret.deleteMany({ where: { environment: 'global', key: 'whatsapp.app_secret' } });
    const before = await Promise.all([
      prisma.communicationWebhookEvent.count(),
      prisma.conversationThread.count(),
      prisma.conversationMessage.count(),
    ]);
    const response = await app.inject({
      method: 'POST',
      url: '/api/communications/whatsapp/webhook',
      payload: { object: 'whatsapp_business_account', entry: [] },
    });

    assert.equal(response.statusCode, 503);
    assert.deepEqual(response.json(), {
      received: false,
      error: 'WEBHOOK_SIGNATURE_NOT_CONFIGURED',
    });
    assert.deepEqual(await Promise.all([
      prisma.communicationWebhookEvent.count(),
      prisma.conversationThread.count(),
      prisma.conversationMessage.count(),
    ]), before);
    const audit = await prisma.technicalAuditLog.findFirstOrThrow({
      where: { action: 'WHATSAPP_WEBHOOK_REJECTED', entityType: 'WhatsAppWebhook' },
      orderBy: { createdAt: 'desc' },
    });
    assert.equal((audit.metadataJson as { reason?: string }).reason, 'MISSING_APP_SECRET');
  } finally {
    env.WHATSAPP_APP_SECRET = originalAppSecret;
    await prisma.technicalAuditLog.deleteMany({ where: { action: 'WHATSAPP_WEBHOOK_REJECTED', entityType: 'WhatsAppWebhook' } });
    await app.close();
  }
});

test('status Meta ajeno o desconocido no altera mensaje ni crea historial; status propio conserva contenido', async () => {
  const { ingestWhatsAppWebhook } = await import('../services/conversation-engine.service');
  const suffix = `${Date.now()}-${Math.random()}`;
  const channel = await prisma.whatsAppChannel.create({ data: { provider: 'META_CLOUD', ownerType: 'ACCOUNT', useCase: 'TENANT_BOOKING', status: 'CONECTADO', phoneNumberId: `status-phone-${suffix}` } });
  const thread = await prisma.conversationThread.create({ data: { channel: 'WHATSAPP', provider: 'META_CLOUD', whatsappChannelId: channel.id, externalContactKey: `status-scope-${suffix}` } });
  const externalMessageId = `status-outbound-${suffix}`;
  const message = await prisma.conversationMessage.create({ data: { threadId: thread.id, channel: 'WHATSAPP', provider: 'META_CLOUD', direction: 'OUTBOUND', externalMessageId, textBody: 'Tu reserva está confirmada', payloadJson: { preserve: true } } });
  async function status(phoneNumberId: string, id: string, value: string) {
    const payload = { object: 'whatsapp_business_account', entry: [{ changes: [{ field: 'messages', value: { metadata: { phone_number_id: phoneNumberId }, statuses: [{ id, status: value, timestamp: String(Math.floor(Date.now() / 1000)), recipient_id: '5491112345678' }] } }] }] };
    return ingestWhatsAppWebhook({ rawBody: JSON.stringify(payload), payload, signatureValidated: true });
  }
  try {
    await status('unknown-phone', externalMessageId, 'read');
    assert.equal((await prisma.conversationMessage.findUniqueOrThrow({ where: { id: message.id } })).externalStatus, null);
    await status(channel.phoneNumberId!, `unknown-message-${suffix}`, 'delivered');
    assert.equal(await prisma.conversationMessage.count({ where: { threadId: thread.id } }), 1);
    await status(channel.phoneNumberId!, externalMessageId, 'delivered');
    const stored = await prisma.conversationMessage.findUniqueOrThrow({ where: { id: message.id } });
    assert.equal(stored.externalStatus, 'delivered');
    assert.equal(stored.textBody, 'Tu reserva está confirmada');
    assert.deepEqual(stored.payloadJson, { preserve: true });
    await status(channel.phoneNumberId!, externalMessageId, 'sent');
    assert.equal((await prisma.conversationMessage.findUniqueOrThrow({ where: { id: message.id } })).externalStatus, 'delivered');
  } finally {
    await prisma.communicationWebhookEvent.deleteMany({ where: { providerEventId: { in: [externalMessageId, `unknown-message-${suffix}`] } } });
    await prisma.conversationThread.delete({ where: { id: thread.id } });
    await prisma.whatsAppChannel.delete({ where: { id: channel.id } });
  }
});

test('inbound Meta con ID externo repetido en dos canales conserva dos historiales aislados', async () => {
  const { ingestWhatsAppWebhook } = await import('../services/conversation-engine.service');
  const suffix = `${Date.now()}-${Math.random()}`;
  const channels = await Promise.all([0, 1].map((index) => prisma.whatsAppChannel.create({ data: { provider: 'META_CLOUD', ownerType: 'ACCOUNT', useCase: 'TENANT_BOOKING', status: 'CONECTADO', phoneNumberId: `isolation-${index}-${suffix}` } })));
  const externalId = `shared-external-${suffix}`;
  try {
    for (const [index, channel] of channels.entries()) {
      const payload = { object: 'whatsapp_business_account', entry: [{ changes: [{ field: 'messages', value: { metadata: { phone_number_id: channel.phoneNumberId }, contacts: [{ wa_id: '5491112345678' }], messages: [{ id: externalId, from: '5491112345678', type: 'text', timestamp: '1780000000', text: { body: `Mensaje canal ${index}` } }] } }] }] };
      await ingestWhatsAppWebhook({ rawBody: JSON.stringify(payload), payload, signatureValidated: true });
    }
    const messages = await prisma.conversationMessage.findMany({ where: { thread: { whatsappChannelId: { in: channels.map((item) => item.id) } } }, orderBy: { textBody: 'asc' } });
    assert.equal(messages.length, 2);
    assert.deepEqual(messages.map((item) => item.textBody), ['Mensaje canal 0', 'Mensaje canal 1']);
    assert.notEqual(messages[0]!.threadId, messages[1]!.threadId);
    assert.notEqual(messages[0]!.externalMessageId, messages[1]!.externalMessageId);
  } finally {
    await prisma.communicationWebhookEvent.deleteMany({ where: { whatsappChannelId: { in: channels.map((item) => item.id) } } });
    await prisma.conversationThread.deleteMany({ where: { whatsappChannelId: { in: channels.map((item) => item.id) } } });
    await prisma.whatsAppChannel.deleteMany({ where: { id: { in: channels.map((item) => item.id) } } });
  }
});
