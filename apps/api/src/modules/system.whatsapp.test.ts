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
  apiPublicUrl: env.API_PUBLIC_URL,
  provider: env.WHATSAPP_PROVIDER,
  enabled: env.WHATSAPP_ENABLED,
  phoneNumberId: env.WHATSAPP_PHONE_NUMBER_ID,
  businessAccountId: env.WHATSAPP_BUSINESS_ACCOUNT_ID,
  accessToken: env.WHATSAPP_ACCESS_TOKEN,
  verifyToken: env.WHATSAPP_VERIFY_TOKEN,
  appSecret: env.WHATSAPP_APP_SECRET,
  webhookUrl: env.WHATSAPP_WEBHOOK_URL,
};

const previousEncryptionKey = env.SYSTEM_SECRET_ENCRYPTION_KEY;
env.SYSTEM_SECRET_ENCRYPTION_KEY = previousEncryptionKey ?? 'test-system-whatsapp-encryption-key-123456';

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
  await prisma.whatsAppChannel.deleteMany();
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
      OR: [
        {
          environment: 'global',
          key: {
            startsWith: 'whatsapp.',
          },
        },
        {
          environment: {
            startsWith: 'whatsapp-channel:',
          },
        },
      ],
    },
  });
  await prisma.usuario.deleteMany({ where: { id: { in: [fixture.superadminId, fixture.ownerId] } } });
}

function restoreWhatsAppEnv() {
  env.API_PUBLIC_URL = originalWhatsAppEnv.apiPublicUrl;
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

function setWhatsAppEnvOperational() {
  env.API_PUBLIC_URL = 'https://api.turnogestor.com';
  env.WHATSAPP_PROVIDER = 'META_CLOUD';
  env.WHATSAPP_ENABLED = true;
  env.WHATSAPP_PHONE_NUMBER_ID = 'phone-number-test';
  env.WHATSAPP_BUSINESS_ACCOUNT_ID = 'waba-test';
  env.WHATSAPP_ACCESS_TOKEN = 'whatsapp-access-token-test';
  env.WHATSAPP_VERIFY_TOKEN = 'verify-token-test';
  env.WHATSAPP_APP_SECRET = '1234567890abcdef1234567890abcdef';
  env.WHATSAPP_WEBHOOK_URL = 'https://api.turnogestor.com/api/communications/whatsapp/webhook';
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
  env.SYSTEM_SECRET_ENCRYPTION_KEY = previousEncryptionKey;
  await prisma.$disconnect();
});

test('GET /api/system/communications/whatsapp/status expone diagnóstico seguro de runtime sin secretos', async () => {
  const app = await buildServer();
  const fixture = await createFixture();

  setWhatsAppEnvOperational();

  try {
    const response = await app.inject({
      method: 'GET',
      url: '/api/system/communications/whatsapp/status',
      headers: authHeader(app, {
        id: fixture.superadminId,
        email: fixture.superadminEmail,
        platformRole: 'SUPERADMIN',
      }),
    });

    assert.equal(response.statusCode, 200);
    const body = response.json();
    assert.equal(body.source, 'environment_fallback');
    assert.equal(body.diagnostics.configSource, 'ENV');
    assert.equal(body.diagnostics.appSecret, 'set');
    assert.equal(body.diagnostics.verifyToken, 'set');
    assert.equal(body.diagnostics.webhookUrl, 'https://api.turnogestor.com/api/communications/whatsapp/webhook');
    assert.equal('appSecret' in body, false);
    assert.equal('verifyToken' in body, false);
  } finally {
    restoreWhatsAppEnv();
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('POST /api/system/communications/whatsapp/import-env requiere replaceExisting para sobrescribir config DB previa', async () => {
  const app = await buildServer();
  const fixture = await createFixture();

  env.WHATSAPP_PROVIDER = 'META_CLOUD';
  env.WHATSAPP_ENABLED = true;
  env.WHATSAPP_PHONE_NUMBER_ID = 'phone-number-test';
  env.WHATSAPP_BUSINESS_ACCOUNT_ID = 'waba-test';
  env.WHATSAPP_ACCESS_TOKEN = 'whatsapp-access-token-test';
  env.WHATSAPP_VERIFY_TOKEN = 'verify-token-test';
  env.WHATSAPP_APP_SECRET = 'aaaaaaaaaaaaaaaaaaaaaaaaaaaa1111';
  env.WHATSAPP_WEBHOOK_URL = 'https://api.turnogestor.com/api/communications/whatsapp/webhook';

  try {
    const firstImport = await app.inject({
      method: 'POST',
      url: '/api/system/communications/whatsapp/import-env',
      headers: authHeader(app, {
        id: fixture.superadminId,
        email: fixture.superadminEmail,
        platformRole: 'SUPERADMIN',
      }),
      payload: { replaceExisting: true },
    });

    assert.equal(firstImport.statusCode, 200);
    assert.equal(firstImport.json().ok, true);
    assert.equal(firstImport.json().config.source, 'database');
    assert.equal(firstImport.json().config.secrets.appSecret.lastFour, '1111');

    env.WHATSAPP_APP_SECRET = 'bbbbbbbbbbbbbbbbbbbbbbbbbbbb2222';

    const blockedImport = await app.inject({
      method: 'POST',
      url: '/api/system/communications/whatsapp/import-env',
      headers: authHeader(app, {
        id: fixture.superadminId,
        email: fixture.superadminEmail,
        platformRole: 'SUPERADMIN',
      }),
      payload: {},
    });

    assert.equal(blockedImport.statusCode, 400);
    assert.equal(blockedImport.json().ok, false);
    assert.match(blockedImport.json().message, /reemplazo expl[ií]cito|sobrescribirla con valores desde \.env/i);

    const replacedImport = await app.inject({
      method: 'POST',
      url: '/api/system/communications/whatsapp/import-env',
      headers: authHeader(app, {
        id: fixture.superadminId,
        email: fixture.superadminEmail,
        platformRole: 'SUPERADMIN',
      }),
      payload: { replaceExisting: true },
    });

    assert.equal(replacedImport.statusCode, 200);
    assert.equal(replacedImport.json().ok, true);
    assert.equal(replacedImport.json().config.source, 'database');
    assert.equal(replacedImport.json().config.diagnostics.configSource, 'DB');
    assert.equal(replacedImport.json().config.secrets.appSecret.lastFour, '2222');
  } finally {
    restoreWhatsAppEnv();
    await cleanupFixture(fixture);
    await app.close();
  }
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

test('GET /api/system/communications/whatsapp/channels lista canales enmascarados sin exponer secretos', async () => {
  const app = await buildServer();
  const fixture = await createFixture();

  await prisma.whatsAppChannel.create({
    data: {
      ownerType: 'PLATFORM',
      useCase: 'PLATFORM_COMMERCIAL',
      provider: 'META_CLOUD',
      status: 'CONECTADO',
      phoneNumberId: '9876543210',
      wabaId: '123456789012345',
      displayPhoneNumber: '+54 9 291 4444509',
    },
  });

  try {
    const response = await app.inject({
      method: 'GET',
      url: '/api/system/communications/whatsapp/channels',
      headers: authHeader(app, {
        id: fixture.superadminId,
        email: fixture.superadminEmail,
        platformRole: 'SUPERADMIN',
      }),
    });

    assert.equal(response.statusCode, 200);
    const body = response.json();
    assert.equal(body.items.length, 1);
    assert.equal(body.items[0].ownerType, 'PLATFORM');
    assert.equal(body.items[0].displayPhoneNumber, '+54 9 291 4444509');
    assert.equal(body.items[0].phoneNumberIdMasked, '9876***3210');
    assert.equal(body.items[0].wabaIdMasked, '1234***2345');
    assert.equal('phoneNumberId' in body.items[0], false);
    assert.equal('wabaId' in body.items[0], false);
    assert.equal('accessToken' in body.items[0], false);
    assert.equal('verifyToken' in body.items[0], false);
    assert.equal('appSecret' in body.items[0], false);
  } finally {
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('POST /api/system/communications/whatsapp/channels/platform/import-legacy crea o actualiza el canal institucional en forma idempotente', async () => {
  const app = await buildServer();
  const fixture = await createFixture();

  setWhatsAppEnvOperational();

  try {
    const firstResponse = await app.inject({
      method: 'POST',
      url: '/api/system/communications/whatsapp/channels/platform/import-legacy',
      headers: authHeader(app, {
        id: fixture.superadminId,
        email: fixture.superadminEmail,
        platformRole: 'SUPERADMIN',
      }),
    });

    assert.equal(firstResponse.statusCode, 200);
    assert.equal(firstResponse.json().ok, true);

    const secondResponse = await app.inject({
      method: 'POST',
      url: '/api/system/communications/whatsapp/channels/platform/import-legacy',
      headers: authHeader(app, {
        id: fixture.superadminId,
        email: fixture.superadminEmail,
        platformRole: 'SUPERADMIN',
      }),
    });

    assert.equal(secondResponse.statusCode, 200);
    assert.equal(secondResponse.json().ok, true);

    const channels = await prisma.whatsAppChannel.findMany({
      where: {
        ownerType: 'PLATFORM',
        useCase: 'PLATFORM_COMMERCIAL',
      },
    });

    assert.equal(channels.length, 1);
    assert.equal(channels[0].accountId, null);
    assert.equal(channels[0].barberiaId, null);
    assert.equal(channels[0].status, 'CONECTADO');
    assert.equal(channels[0].displayPhoneNumber, '+54 9 291 4444509');
    assert.equal(channels[0].phoneNumberId, 'phone-number-test');
    assert.equal(channels[0].wabaId, 'waba-test');
  } finally {
    restoreWhatsAppEnv();
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('GET /api/system/communications/whatsapp/channels/platform devuelve detalle técnico enmascarado con fallback legacy', async () => {
  const app = await buildServer();
  const fixture = await createFixture();

  setWhatsAppEnvOperational();

  try {
    const response = await app.inject({
      method: 'GET',
      url: '/api/system/communications/whatsapp/channels/platform',
      headers: authHeader(app, {
        id: fixture.superadminId,
        email: fixture.superadminEmail,
        platformRole: 'SUPERADMIN',
      }),
    });

    assert.equal(response.statusCode, 200);
    const body = response.json();
    assert.equal(body.source, 'legacy_runtime');
    assert.equal(body.ownerType, 'PLATFORM');
    assert.equal(body.displayPhoneNumber, '+54 9 291 4444509');
    assert.equal(body.usesLegacyFallback, true);
    assert.equal(body.phoneNumberIdMasked, 'phon***test');
    assert.equal(body.wabaIdMasked, 'waba***test');
    assert.equal('phoneNumberId' in body, false);
    assert.equal('wabaId' in body, false);
  } finally {
    restoreWhatsAppEnv();
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('GET /api/system/communications/whatsapp/channels/platform/diagnostic informa canal institucional sin tenant y con fallback legacy', async () => {
  const app = await buildServer();
  const fixture = await createFixture();

  setWhatsAppEnvOperational();

  try {
    await app.inject({
      method: 'POST',
      url: '/api/system/communications/whatsapp/channels/platform/import-legacy',
      headers: authHeader(app, {
        id: fixture.superadminId,
        email: fixture.superadminEmail,
        platformRole: 'SUPERADMIN',
      }),
    });

    const response = await app.inject({
      method: 'GET',
      url: '/api/system/communications/whatsapp/channels/platform/diagnostic',
      headers: authHeader(app, {
        id: fixture.superadminId,
        email: fixture.superadminEmail,
        platformRole: 'SUPERADMIN',
      }),
    });

    assert.equal(response.statusCode, 200);
    const body = response.json();
    assert.equal(body.channel.ownerType, 'PLATFORM');
    assert.equal(body.channel.accountId, null);
    assert.equal(body.channel.barberiaId, null);
    assert.equal(body.diagnostic.hasPhoneNumberId, true);
    assert.equal(body.diagnostic.hasWabaId, true);
    assert.equal(body.diagnostic.legacyConfigOperational, true);
    assert.equal(body.diagnostic.usesLegacyFallback, false);
  } finally {
    restoreWhatsAppEnv();
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('GET /api/system/communications/whatsapp/platform/diagnostic es solo SUPERADMIN', async () => {
  const app = await buildServer();
  const fixture = await createFixture();

  try {
    const response = await app.inject({
      method: 'GET',
      url: '/api/system/communications/whatsapp/platform/diagnostic',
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

test('GET /api/system/communications/whatsapp/platform/diagnostic no expone secretos y marca modo LEGACY_GLOBAL si no existe PLATFORM persistido', async () => {
  const app = await buildServer();
  const fixture = await createFixture();

  setWhatsAppEnvOperational();

  try {
    const response = await app.inject({
      method: 'GET',
      url: '/api/system/communications/whatsapp/platform/diagnostic',
      headers: authHeader(app, {
        id: fixture.superadminId,
        email: fixture.superadminEmail,
        platformRole: 'SUPERADMIN',
      }),
    });

    assert.equal(response.statusCode, 200);
    const body = response.json();
    assert.equal(body.mode, 'LEGACY_GLOBAL');
    assert.equal(body.hasPersistedPlatformChannel, false);
    assert.equal(body.ownerType, 'PLATFORM');
    assert.equal(body.useCase, 'PLATFORM_COMMERCIAL');
    assert.equal(body.status, 'CONECTADO');
    assert.equal(body.displayPhoneNumber, '+54 9 291 4444509');
    assert.equal(body.phoneNumberIdMasked, 'phon***test');
    assert.equal(body.wabaIdMasked, 'waba***test');
    assert.equal(body.accessTokenConfigured, true);
    assert.equal(body.appSecretConfigured, true);
    assert.equal(body.verifyTokenConfigured, true);
    assert.equal(body.expectedWebhookUrl, 'https://api.turnogestor.com/api/communications/whatsapp/webhook');
    assert.equal(body.channel.accountId, null);
    assert.equal(body.channel.barberiaId, null);
    assert.equal('accessToken' in body, false);
    assert.equal('verifyToken' in body, false);
    assert.equal('appSecret' in body, false);
  } finally {
    restoreWhatsAppEnv();
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('GET /api/system/communications/whatsapp/platform/diagnostic marca modo PERSISTED_PLATFORM y muestra ultimo inbound y outbound', async () => {
  const app = await buildServer();
  const fixture = await createFixture();

  setWhatsAppEnvOperational();

  const channel = await prisma.whatsAppChannel.create({
    data: {
      ownerType: 'PLATFORM',
      useCase: 'PLATFORM_COMMERCIAL',
      provider: 'META_CLOUD',
      status: 'CONECTADO',
      phoneNumberId: 'phone-number-test',
      wabaId: 'waba-test',
      displayPhoneNumber: '+54 9 291 4444509',
      accountId: null,
      barberiaId: null,
    },
  });

  const thread = await prisma.conversationThread.create({
    data: {
      channel: 'WHATSAPP',
      provider: 'META_CLOUD',
      whatsappChannelId: channel.id,
      externalContactKey: `whatsapp:META_CLOUD:channel:${channel.id}:contact:5491111111111`,
      externalContactId: '5491111111111',
      participantPhone: '5491111111111',
      participantNormalizedPhone: '5491111111111',
      resolutionStatus: 'UNRESOLVED',
      participantKind: 'UNKNOWN',
    },
  });

  await prisma.communicationWebhookEvent.create({
    data: {
      channel: 'WHATSAPP',
      provider: 'META_CLOUD',
      eventType: 'MESSAGE_TEXT',
      providerEventId: 'wamid-inbound-1',
      whatsappChannelId: channel.id,
      phoneNumberId: 'phone-number-test',
      externalContactId: '5491111111111',
      processingStatus: 'PROCESSED',
      dedupeKey: 'phase2-platform-inbound-1',
      rawBodyFingerprint: 'phase2-platform-inbound-fp-1',
      receivedAt: new Date('2026-06-26T12:00:00.000Z'),
      processedAt: new Date('2026-06-26T12:00:05.000Z'),
    },
  });

  await prisma.conversationMessage.create({
    data: {
      threadId: thread.id,
      channel: 'WHATSAPP',
      provider: 'META_CLOUD',
      direction: 'OUTBOUND',
      kind: 'TEXT',
      externalMessageId: 'wamid-outbound-1',
      textBody: 'Prueba outbound institucional',
      createdAt: new Date('2026-06-26T12:05:00.000Z'),
    },
  });

  try {
    const response = await app.inject({
      method: 'GET',
      url: '/api/system/communications/whatsapp/platform/diagnostic',
      headers: authHeader(app, {
        id: fixture.superadminId,
        email: fixture.superadminEmail,
        platformRole: 'SUPERADMIN',
      }),
    });

    assert.equal(response.statusCode, 200);
    const body = response.json();
    assert.equal(body.mode, 'PERSISTED_PLATFORM');
    assert.equal(body.hasPersistedPlatformChannel, true);
    assert.equal(body.channel.accountId, null);
    assert.equal(body.channel.barberiaId, null);
    assert.equal(body.lastInbound.eventType, 'MESSAGE_TEXT');
    assert.equal(body.lastInbound.receivedAt, '2026-06-26T12:00:00.000Z');
    assert.equal(body.lastOutbound.createdAt, '2026-06-26T12:05:00.000Z');
    assert.equal(body.lastOutbound.externalMessageIdMasked, 'wami***nd-1');
  } finally {
    restoreWhatsAppEnv();
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('GET /api/system/communications/whatsapp/platform/checklist marca MISSING cuando falta phoneNumberId', async () => {
  const app = await buildServer();
  const fixture = await createFixture();

  env.WHATSAPP_PROVIDER = 'META_CLOUD';
  env.WHATSAPP_ENABLED = true;
  env.WHATSAPP_PHONE_NUMBER_ID = '';
  env.WHATSAPP_BUSINESS_ACCOUNT_ID = 'waba-test';
  env.WHATSAPP_ACCESS_TOKEN = 'whatsapp-access-token-test';
  env.WHATSAPP_VERIFY_TOKEN = 'verify-token-test';
  env.WHATSAPP_APP_SECRET = '1234567890abcdef1234567890abcdef';
  env.WHATSAPP_WEBHOOK_URL = 'https://api.turnogestor.com/api/communications/whatsapp/webhook';

  try {
    const response = await app.inject({
      method: 'GET',
      url: '/api/system/communications/whatsapp/platform/checklist',
      headers: authHeader(app, {
        id: fixture.superadminId,
        email: fixture.superadminEmail,
        platformRole: 'SUPERADMIN',
      }),
    });

    assert.equal(response.statusCode, 200);
    const body = response.json();
    const phoneNumberItem = body.items.find((item: { key: string }) => item.key === 'phone_number_id');
    assert.equal(phoneNumberItem.status, 'MISSING');
  } finally {
    restoreWhatsAppEnv();
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('GET /api/system/communications/whatsapp/platform/checklist marca OK con configuracion minima mockeada', async () => {
  const app = await buildServer();
  const fixture = await createFixture();

  setWhatsAppEnvOperational();
  await prisma.technicalAuditLog.create({
    data: {
      actorUserId: fixture.superadminId,
      action: 'WHATSAPP_WEBHOOK_VERIFIED',
      entityType: 'WhatsAppWebhook',
      entityId: 'global',
    },
  });
  await prisma.technicalAuditLog.create({
    data: {
      actorUserId: fixture.superadminId,
      action: 'WHATSAPP_WEBHOOK_RECEIVED',
      entityType: 'WhatsAppWebhook',
      entityId: 'global',
      metadataJson: {
        signatureValidated: true,
      },
    },
  });

  try {
    const response = await app.inject({
      method: 'GET',
      url: '/api/system/communications/whatsapp/platform/checklist',
      headers: authHeader(app, {
        id: fixture.superadminId,
        email: fixture.superadminEmail,
        platformRole: 'SUPERADMIN',
      }),
    });

    assert.equal(response.statusCode, 200);
    const body = response.json();
    const byKey = Object.fromEntries(body.items.map((item: { key: string; status: string }) => [item.key, item.status]));
    assert.equal(body.mode, 'LEGACY_GLOBAL');
    assert.equal(byKey.waba_id, 'OK');
    assert.equal(byKey.phone_number_id, 'OK');
    assert.equal(byKey.access_token, 'OK');
    assert.equal(byKey.app_secret, 'OK');
    assert.equal(byKey.verify_token, 'OK');
    assert.equal(byKey.webhook_callback_url, 'OK');
    assert.equal(byKey.webhook_get_verified, 'OK');
    assert.equal(byKey.webhook_post_received, 'OK');
    assert.equal(byKey.hmac_signature_validated, 'OK');
    assert.equal(byKey.platform_not_tenant_owned, 'OK');
  } finally {
    restoreWhatsAppEnv();
    await cleanupFixture(fixture);
    await app.close();
  }
});