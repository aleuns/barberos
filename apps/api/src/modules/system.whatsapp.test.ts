import assert from 'node:assert/strict';
import test from 'node:test';
import bcrypt from 'bcryptjs';
import { buildServer } from '../server';
import { prisma } from '../lib/prisma';
import { env } from '../lib/env';

type Fixture = {
  superadminId: string;
  superadminEmail: string;
  ownerId: string;
  ownerEmail: string;
};

const originalWhatsAppEnv = {
  provider: env.WHATSAPP_PROVIDER,
  enabled: env.WHATSAPP_ENABLED,
  phoneNumberId: env.WHATSAPP_PHONE_NUMBER_ID,
  businessAccountId: env.WHATSAPP_BUSINESS_ACCOUNT_ID,
  accessToken: env.WHATSAPP_ACCESS_TOKEN,
  verifyToken: env.WHATSAPP_VERIFY_TOKEN,
  appSecret: env.WHATSAPP_APP_SECRET,
  webhookUrl: env.WHATSAPP_WEBHOOK_URL,
};

async function createFixture(): Promise<Fixture> {
  const suffix = `system-whatsapp-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const passwordHash = await bcrypt.hash('Segura1234!Aa', 10);

  const [superadmin, owner] = await Promise.all([
    prisma.usuario.create({
      data: {
        nombre: 'Super',
        apellido: 'Admin',
        email: `superadmin-${suffix}@example.com`,
        passwordHash,
        platformRole: 'SUPERADMIN',
        twoFactorEnabled: true,
      },
    }),
    prisma.usuario.create({
      data: {
        nombre: 'Owner',
        apellido: 'System',
        email: `owner-${suffix}@example.com`,
        passwordHash,
      },
    }),
  ]);

  return {
    superadminId: superadmin.id,
    superadminEmail: superadmin.email,
    ownerId: owner.id,
    ownerEmail: owner.email,
  };
}

async function cleanupFixture(fixture: Fixture) {
  await prisma.communicationWebhookEvent.deleteMany();
  await prisma.technicalAuditLog.deleteMany({
    where: {
      OR: [
        { actorUserId: fixture.superadminId },
        { actorUserId: fixture.ownerId },
        { entityType: 'SystemSecret' },
      ],
    },
  });
  await prisma.systemSetting.deleteMany({
    where: {
      environment: 'global',
      key: {
        startsWith: 'whatsapp.',
      },
    },
  });
  await prisma.systemSecret.deleteMany({
    where: {
      environment: 'global',
      key: {
        startsWith: 'whatsapp.',
      },
    },
  });
  await prisma.usuario.deleteMany({ where: { id: { in: [fixture.superadminId, fixture.ownerId] } } });
}

function restoreWhatsAppEnv() {
  env.WHATSAPP_PROVIDER = originalWhatsAppEnv.provider;
  env.WHATSAPP_ENABLED = originalWhatsAppEnv.enabled;
  env.WHATSAPP_PHONE_NUMBER_ID = originalWhatsAppEnv.phoneNumberId;
  env.WHATSAPP_BUSINESS_ACCOUNT_ID = originalWhatsAppEnv.businessAccountId;
  env.WHATSAPP_ACCESS_TOKEN = originalWhatsAppEnv.accessToken;
  env.WHATSAPP_VERIFY_TOKEN = originalWhatsAppEnv.verifyToken;
  env.WHATSAPP_APP_SECRET = originalWhatsAppEnv.appSecret;
  env.WHATSAPP_WEBHOOK_URL = originalWhatsAppEnv.webhookUrl;
}

function setWhatsAppEnvDisabled() {
  env.WHATSAPP_PROVIDER = 'META_CLOUD';
  env.WHATSAPP_ENABLED = false;
  env.WHATSAPP_PHONE_NUMBER_ID = 'phone-number-test';
  env.WHATSAPP_BUSINESS_ACCOUNT_ID = 'waba-test';
  env.WHATSAPP_ACCESS_TOKEN = 'whatsapp-access-token-test';
  env.WHATSAPP_VERIFY_TOKEN = 'verify-token-test';
  env.WHATSAPP_APP_SECRET = '1234567890abcdef1234567890abcdef';
  env.WHATSAPP_WEBHOOK_URL = 'https://example.com/api/communications/whatsapp/webhook';
}

function authHeader(app: Awaited<ReturnType<typeof buildServer>>, input: { id: string; email: string; platformRole?: 'USER' | 'SUPERADMIN' }) {
  const token = app.jwt.sign({
    sub: input.id,
    email: input.email,
    platformRole: input.platformRole ?? 'USER',
  });

  return { authorization: `Bearer ${token}` };
}

test.after(async () => {
  restoreWhatsAppEnv();
  await prisma.$disconnect();
});

test('POST /api/system/communications/whatsapp/test no envía mensajes reales si WHATSAPP_ENABLED=false', async () => {
  const app = await buildServer();
  const fixture = await createFixture();
  const previousFetch = globalThis.fetch;
  let fetchCalled = false;

  setWhatsAppEnvDisabled();
  globalThis.fetch = (async () => {
    fetchCalled = true;
    throw new Error('fetch should not be called');
  }) as typeof fetch;

  try {
    const response = await app.inject({
      method: 'POST',
      url: '/api/system/communications/whatsapp/test',
      headers: authHeader(app, {
        id: fixture.superadminId,
        email: fixture.superadminEmail,
        platformRole: 'SUPERADMIN',
      }),
      payload: {
        mode: 'message',
        to: '5491122334455',
        message: 'Mensaje de prueba',
      },
    });

    assert.equal(response.statusCode, 400);
    assert.equal(fetchCalled, false);
    assert.match(response.json().message, /WHATSAPP_ENABLED=false|deshabilitado/i);
  } finally {
    globalThis.fetch = previousFetch;
    restoreWhatsAppEnv();
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('GET /api/system/communications/whatsapp/events es solo SUPERADMIN', async () => {
  const app = await buildServer();
  const fixture = await createFixture();

  try {
    const response = await app.inject({
      method: 'GET',
      url: '/api/system/communications/whatsapp/events',
      headers: authHeader(app, {
        id: fixture.ownerId,
        email: fixture.ownerEmail,
      }),
    });

    assert.equal(response.statusCode, 403);
  } finally {
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('GET /api/system/communications/whatsapp/events lista eventos con filtros sanitizados', async () => {
  const app = await buildServer();
  const fixture = await createFixture();
  const now = new Date();

  await prisma.communicationWebhookEvent.createMany({
    data: [
      {
        channel: 'WHATSAPP',
        provider: 'META_CLOUD',
        eventType: 'MESSAGE_TEXT',
        providerEventId: 'wamid-system-event-1',
        phoneNumberId: '111222333',
        externalContactId: '5491111111111',
        processingStatus: 'PROCESSED',
        dedupeKey: 'system-test-event-1',
        rawBodyFingerprint: 'fingerprint-1',
        payloadJson: {
          field: 'messages',
          messagesCount: 1,
        },
        receivedAt: new Date(now.getTime() - 60_000),
        processedAt: now,
      },
      {
        channel: 'WHATSAPP',
        provider: 'META_CLOUD',
        eventType: 'RAW_WEBHOOK',
        providerEventId: null,
        phoneNumberId: '999888777',
        externalContactId: null,
        processingStatus: 'PROCESSED',
        dedupeKey: 'system-test-event-2',
        rawBodyFingerprint: 'fingerprint-2',
        payloadJson: {
          field: 'messages',
          messagesCount: 0,
          statusesCount: 0,
        },
        receivedAt: now,
        processedAt: now,
      },
    ],
  });

  try {
    const response = await app.inject({
      method: 'GET',
      url: '/api/system/communications/whatsapp/events?eventType=MESSAGE_TEXT&phoneNumberId=111222333&page=1&pageSize=10',
      headers: authHeader(app, {
        id: fixture.superadminId,
        email: fixture.superadminEmail,
        platformRole: 'SUPERADMIN',
      }),
    });

    assert.equal(response.statusCode, 200);
    const body = response.json();

    assert.equal(body.items.length, 1);
    assert.equal(body.total, 1);
    assert.equal(body.page, 1);
    assert.equal(body.pageSize, 10);
    assert.equal(body.items[0].eventType, 'MESSAGE_TEXT');
    assert.equal(body.items[0].providerEventId, 'wamid-system-event-1');
    assert.equal(body.items[0].phoneNumberId, '111222333');
    assert.equal(body.items[0].rawBodyFingerprint, 'fingerprint-1');
    assert.deepEqual(body.items[0].payloadJson, {
      field: 'messages',
      messagesCount: 1,
    });
    assert.equal('headers' in body.items[0], false);
    assert.equal('token' in body.items[0], false);
  } finally {
    await cleanupFixture(fixture);
    await app.close();
  }
});