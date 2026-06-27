import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import test from 'node:test';
import bcrypt from 'bcryptjs';
import { buildServer } from '../server';
import { env } from '../lib/env';
import { prisma } from '../lib/prisma';

type Fixture = {
  ownerId: string;
  accountId: string;
  barberiaId: string;
  channelId: string;
  wabaId: string;
  phoneNumberId: string;
};

const originalMetaEnv = {
  embeddedSignupAppSecret: env.WHATSAPP_EMBEDDED_SIGNUP_APP_SECRET,
  embeddedSignupAppId: env.WHATSAPP_EMBEDDED_SIGNUP_APP_ID,
  embeddedSignupConfigId: env.WHATSAPP_EMBEDDED_SIGNUP_CONFIG_ID,
  whatsappAppSecret: env.WHATSAPP_APP_SECRET,
  webOrigin: env.WEB_ORIGIN,
};

function base64UrlEncode(input: string | Buffer) {
  return Buffer.from(input).toString('base64url');
}

function createSignedRequest(payload: Record<string, unknown>, appSecret: string) {
  const encodedPayload = base64UrlEncode(JSON.stringify(payload));
  const signature = crypto.createHmac('sha256', appSecret).update(encodedPayload).digest();
  const encodedSignature = base64UrlEncode(signature);
  return `${encodedSignature}.${encodedPayload}`;
}

async function latestAudit(action: string) {
  return prisma.technicalAuditLog.findFirst({
    where: { action },
    orderBy: { createdAt: 'desc' },
  });
}

async function createFixture(): Promise<Fixture> {
  const suffix = `meta-integrations-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const passwordHash = await bcrypt.hash('Segura1234!Aa', 10);
  const owner = await prisma.usuario.create({
    data: {
      nombre: 'Owner',
      apellido: suffix,
      email: `owner-${suffix}@example.com`,
      passwordHash,
    },
  });

  const account = await prisma.cuenta.create({
    data: {
      ownerId: owner.id,
      plan: 'PROFESSIONAL',
      businessName: `Cuenta ${suffix}`,
      slug: `cuenta-meta-${suffix}`,
      countryCode: 'AR',
    },
  });

  const barberia = await prisma.barberia.create({
    data: {
      cuentaId: account.id,
      nombre: `Barberia ${suffix}`,
      pais: 'Argentina',
    },
  });

  const wabaId = `waba-meta-${suffix}`;
  const phoneNumberId = `phone-meta-${suffix}`;

  const channel = await prisma.whatsAppChannel.create({
    data: {
      ownerType: 'ACCOUNT',
      useCase: 'TENANT_BOOKING',
      provider: 'META_CLOUD',
      status: 'CONECTADO',
      accountId: account.id,
      barberiaId: barberia.id,
      wabaId,
      phoneNumberId,
      displayPhoneNumber: '+5491112345678',
      verifiedName: `Salon ${suffix}`,
      connectedAt: new Date(),
    },
  });

  return {
    ownerId: owner.id,
    accountId: account.id,
    barberiaId: barberia.id,
    channelId: channel.id,
    wabaId,
    phoneNumberId,
  };
}

async function cleanupFixture(fixture: Fixture) {
  await prisma.whatsAppChannel.deleteMany({ where: { id: fixture.channelId } });
  await prisma.technicalAuditLog.deleteMany({
    where: {
      OR: [
        { actorUserId: fixture.ownerId },
        { entityType: 'MetaIntegration' },
      ],
    },
  });
  await prisma.barberia.deleteMany({ where: { id: fixture.barberiaId } });
  await prisma.cuenta.deleteMany({ where: { id: fixture.accountId } });
  await prisma.usuario.deleteMany({ where: { id: fixture.ownerId } });
}

function setMetaEnv(appSecret: string) {
  env.WHATSAPP_EMBEDDED_SIGNUP_APP_SECRET = appSecret;
  env.WHATSAPP_EMBEDDED_SIGNUP_APP_ID = '27195884966711791';
  env.WHATSAPP_EMBEDDED_SIGNUP_CONFIG_ID = '1757411619004784';
  env.WHATSAPP_APP_SECRET = undefined;
  env.WEB_ORIGIN = 'https://app.barberos.test';
}

function restoreMetaEnv() {
  env.WHATSAPP_EMBEDDED_SIGNUP_APP_SECRET = originalMetaEnv.embeddedSignupAppSecret;
  env.WHATSAPP_EMBEDDED_SIGNUP_APP_ID = originalMetaEnv.embeddedSignupAppId;
  env.WHATSAPP_EMBEDDED_SIGNUP_CONFIG_ID = originalMetaEnv.embeddedSignupConfigId;
  env.WHATSAPP_APP_SECRET = originalMetaEnv.whatsappAppSecret;
  env.WEB_ORIGIN = originalMetaEnv.webOrigin;
}

test.beforeEach(async () => {
  restoreMetaEnv();
  await prisma.technicalAuditLog.deleteMany({ where: { entityType: 'MetaIntegration' } });
  await prisma.whatsAppChannel.deleteMany({ where: { useCase: 'TENANT_BOOKING', ownerType: 'ACCOUNT' } });
});

test.after(async () => {
  restoreMetaEnv();
  await prisma.technicalAuditLog.deleteMany({ where: { entityType: 'MetaIntegration' } });
  await prisma.whatsAppChannel.deleteMany({ where: { useCase: 'TENANT_BOOKING', ownerType: 'ACCOUNT' } });
  await prisma.$disconnect();
});

test('POST /api/integrations/meta/deauthorize acepta signed_request válido en JSON y responde seguro si no puede identificar canal', async () => {
  setMetaEnv('meta-secret-json-1234567890');
  const app = await buildServer();
  const signedRequest = createSignedRequest({ user_id: 'user-meta-1' }, env.WHATSAPP_EMBEDDED_SIGNUP_APP_SECRET!);

  try {
    const response = await app.inject({
      method: 'POST',
      url: '/api/integrations/meta/deauthorize',
      payload: { signed_request: signedRequest },
    });

    assert.equal(response.statusCode, 200);
    assert.deepEqual(response.json(), { ok: true });
    assert.doesNotMatch(response.body, /meta-secret-json-1234567890/);
    assert.doesNotMatch(response.body, /access[_-]?token/i);

    const audit = await latestAudit('META_DEAUTHORIZE_RECEIVED');
    assert.ok(audit);
    assert.equal(audit.entityType, 'MetaIntegration');
    assert.equal((audit.metadataJson as Record<string, unknown>).matchedCount, 0);
  } finally {
    await app.close();
  }
});

test('POST /api/integrations/meta/deauthorize acepta signed_request válido en form-urlencoded y desconecta por phoneNumberId', async () => {
  setMetaEnv('meta-secret-form-1234567890');
  const app = await buildServer();
  const fixture = await createFixture();
  const signedRequest = createSignedRequest({
    user_id: 'user-meta-2',
    phone_number_id: fixture.phoneNumberId,
  }, env.WHATSAPP_EMBEDDED_SIGNUP_APP_SECRET!);

  try {
    const response = await app.inject({
      method: 'POST',
      url: '/api/integrations/meta/deauthorize',
      headers: {
        'content-type': 'application/x-www-form-urlencoded',
      },
      payload: `signed_request=${encodeURIComponent(signedRequest)}`,
    });

    assert.equal(response.statusCode, 200);
    assert.deepEqual(response.json(), { ok: true });

    const channel = await prisma.whatsAppChannel.findUniqueOrThrow({ where: { id: fixture.channelId } });
    assert.equal(channel.status, 'DESCONECTADO');
    assert.match(channel.lastError ?? '', /deauthorize de Meta/i);

    const audit = await latestAudit('META_DEAUTHORIZE_RECEIVED');
    assert.ok(audit);
    assert.equal((audit.metadataJson as Record<string, unknown>).matchedCount, 1);
  } finally {
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('POST /api/integrations/meta/deauthorize desconecta canal ACCOUNT cuando signed_request permite asociar wabaId', async () => {
  setMetaEnv('meta-secret-waba-1234567890');
  const app = await buildServer();
  const fixture = await createFixture();
  const signedRequest = createSignedRequest({
    user_id: 'user-meta-3',
    asset: {
      whatsapp_business_account_id: fixture.wabaId,
    },
  }, env.WHATSAPP_EMBEDDED_SIGNUP_APP_SECRET!);

  try {
    const response = await app.inject({
      method: 'POST',
      url: '/api/integrations/meta/deauthorize',
      payload: { signed_request: signedRequest },
    });

    assert.equal(response.statusCode, 200);

    const channel = await prisma.whatsAppChannel.findUniqueOrThrow({ where: { id: fixture.channelId } });
    assert.equal(channel.status, 'DESCONECTADO');
  } finally {
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('POST /api/integrations/meta/deauthorize rechaza signed_request inválido', async () => {
  setMetaEnv('meta-secret-invalid-1234567890');
  const app = await buildServer();
  const signedRequest = createSignedRequest({ user_id: 'user-meta-invalid' }, 'other-secret');

  try {
    const response = await app.inject({
      method: 'POST',
      url: '/api/integrations/meta/deauthorize',
      payload: { signed_request: signedRequest },
    });

    assert.equal(response.statusCode, 401);
    assert.deepEqual(response.json(), { ok: false, message: 'signed_request inválido.' });
    assert.doesNotMatch(response.body, /meta-secret-invalid-1234567890/);

    const audit = await latestAudit('META_DEAUTHORIZE_REJECTED');
    assert.ok(audit);
  } finally {
    await app.close();
  }
});

test('POST /api/integrations/meta/deauthorize rechaza payload sin signed_request', async () => {
  setMetaEnv('meta-secret-missing-1234567890');
  const app = await buildServer();

  try {
    const response = await app.inject({
      method: 'POST',
      url: '/api/integrations/meta/deauthorize',
      payload: {},
    });

    assert.equal(response.statusCode, 400);
    assert.deepEqual(response.json(), { ok: false, message: 'signed_request inválido o configuración Meta incompleta.' });
  } finally {
    await app.close();
  }
});

test('POST /api/integrations/meta/data-deletion responde JSON compatible y registra auditoría técnica', async () => {
  setMetaEnv('meta-secret-delete-1234567890');
  const app = await buildServer();
  const fixture = await createFixture();
  const signedRequest = createSignedRequest({
    user_id: 'user-meta-delete',
    phone_number_id: fixture.phoneNumberId,
  }, env.WHATSAPP_EMBEDDED_SIGNUP_APP_SECRET!);

  try {
    const response = await app.inject({
      method: 'POST',
      url: '/api/integrations/meta/data-deletion',
      payload: { signed_request: signedRequest },
    });

    assert.equal(response.statusCode, 200);
    const body = response.json() as { url: string; confirmation_code: string };
    assert.match(body.url, /^https:\/\/app\.barberos\.test\/api\/integrations\/meta\/data-deletion\/status\//);
    assert.equal(typeof body.confirmation_code, 'string');
    assert.ok(body.confirmation_code.length > 10);
    assert.doesNotMatch(response.body, /meta-secret-delete-1234567890/);
    assert.doesNotMatch(response.body, /access[_-]?token/i);

    const requestedAudit = await latestAudit('META_DATA_DELETION_REQUESTED');
    const completedAudit = await latestAudit('META_DATA_DELETION_COMPLETED');
    assert.ok(requestedAudit);
    assert.ok(completedAudit);
    assert.equal(requestedAudit.entityId, body.confirmation_code);
    assert.equal(completedAudit.entityId, body.confirmation_code);
  } finally {
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('GET /api/integrations/meta/data-deletion/status/:code responde estado conocido', async () => {
  setMetaEnv('meta-secret-status-1234567890');
  const app = await buildServer();
  const signedRequest = createSignedRequest({ user_id: 'user-meta-status' }, env.WHATSAPP_EMBEDDED_SIGNUP_APP_SECRET!);

  try {
    const createResponse = await app.inject({
      method: 'POST',
      url: '/api/integrations/meta/data-deletion',
      payload: { signed_request: signedRequest },
    });
    const created = createResponse.json() as { confirmation_code: string };

    const response = await app.inject({
      method: 'GET',
      url: `/api/integrations/meta/data-deletion/status/${created.confirmation_code}`,
    });

    assert.equal(response.statusCode, 200);
    assert.deepEqual(response.json(), {
      status: 'completed',
      confirmation_code: created.confirmation_code,
    });
  } finally {
    await app.close();
  }
});

test('GET /api/integrations/meta/data-deletion/status/:code responde not_found para código inexistente', async () => {
  setMetaEnv('meta-secret-status-missing-1234567890');
  const app = await buildServer();

  try {
    const response = await app.inject({
      method: 'GET',
      url: '/api/integrations/meta/data-deletion/status/no-existe',
    });

    assert.equal(response.statusCode, 200);
    assert.deepEqual(response.json(), {
      status: 'not_found',
      confirmation_code: 'no-existe',
    });
  } finally {
    await app.close();
  }
});