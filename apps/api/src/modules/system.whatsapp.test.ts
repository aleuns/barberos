import assert from 'node:assert/strict';
import test from 'node:test';
import bcrypt from 'bcryptjs';
import { buildServer } from '../server';
import { prisma } from '../lib/prisma';
import { env } from '../lib/env';

type Fixture = {
  superadminId: string;
  superadminEmail: string;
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

  const superadmin = await prisma.usuario.create({
    data: {
      nombre: 'Super',
      apellido: 'Admin',
      email: `superadmin-${suffix}@example.com`,
      passwordHash,
      platformRole: 'SUPERADMIN',
      twoFactorEnabled: true,
    },
  });

  return {
    superadminId: superadmin.id,
    superadminEmail: superadmin.email,
  };
}

async function cleanupFixture(fixture: Fixture) {
  await prisma.technicalAuditLog.deleteMany({
    where: {
      OR: [
        { actorUserId: fixture.superadminId },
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
  await prisma.usuario.delete({ where: { id: fixture.superadminId } });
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