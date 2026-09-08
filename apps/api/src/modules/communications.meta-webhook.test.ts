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
