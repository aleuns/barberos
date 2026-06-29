import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import test from 'node:test';
import bcrypt from 'bcryptjs';
import { buildServer } from '../server';
import { prisma } from '../lib/prisma';
import { env } from '../lib/env';
import { sendConversationTextMessage } from '../services/conversation-engine.service';
import { secretService } from '../services/secret.service';
import { sendWhatsAppTestMessage, whatsappSecretKeys, whatsappSettingKeys } from '../services/whatsapp-config.service';

const previousEncryptionKey = env.SYSTEM_SECRET_ENCRYPTION_KEY;
env.SYSTEM_SECRET_ENCRYPTION_KEY = previousEncryptionKey ?? 'test-communications-whatsapp-encryption-key-123456';

type AssistedBookingFixture = {
  ownerId: string;
  accountId: string;
  barberiaId: string;
  sucursalId: string;
  barberoId: string;
  serviceId: string;
  requestId: string;
  publicRef: string;
};

const originalFetch = globalThis.fetch;

const originalWhatsAppEnv = {
  provider: env.WHATSAPP_PROVIDER,
  enabled: env.WHATSAPP_ENABLED,
  phoneNumberId: env.WHATSAPP_PHONE_NUMBER_ID,
  businessAccountId: env.WHATSAPP_BUSINESS_ACCOUNT_ID,
  accessToken: env.WHATSAPP_ACCESS_TOKEN,
  verifyToken: env.WHATSAPP_VERIFY_TOKEN,
  appSecret: env.WHATSAPP_APP_SECRET,
  webhookUrl: env.WHATSAPP_WEBHOOK_URL,
  outboundRecipientAliases: env.WHATSAPP_OUTBOUND_RECIPIENT_ALIASES,
};

function signRawBody(rawBody: string, appSecret: string) {
  return `sha256=${crypto.createHmac('sha256', appSecret).update(rawBody).digest('hex')}`;
}

async function cleanupWhatsAppConfig() {
  await prisma.systemSetting.deleteMany({
    where: {
      environment: 'global',
      key: {
        in: Object.values(whatsappSettingKeys),
      },
    },
  });
  await prisma.systemSecret.deleteMany({
    where: {
      environment: 'global',
      key: {
        in: Object.values(whatsappSecretKeys),
      },
    },
  });
  await prisma.systemSetting.deleteMany({
    where: {
      environment: 'global',
      key: {
        startsWith: 'communications.whatsapp.webhook.delivery.',
      },
    },
  });
  await prisma.technicalAuditLog.deleteMany({
    where: {
      entityType: {
        in: ['WhatsAppWebhook', 'ConversationWebhook', 'SystemSecret'],
      },
    },
  });
  await prisma.communicationWebhookEvent.deleteMany();
  await prisma.conversationMessage.deleteMany();
  await prisma.conversationThread.deleteMany();
  await prisma.devOpsApproval.deleteMany();
  await prisma.devOpsJobEvent.deleteMany();
  await prisma.devOpsJob.deleteMany();
  await prisma.devOpsWorker.deleteMany();
  await prisma.devOpsAuthorizedSender.deleteMany();
  await prisma.whatsAppChannel.deleteMany();
}

function setWhatsAppEnv(appSecret: string) {
  env.WHATSAPP_PROVIDER = 'META_CLOUD';
  env.WHATSAPP_ENABLED = true;
  env.WHATSAPP_PHONE_NUMBER_ID = 'phone-number-test';
  env.WHATSAPP_BUSINESS_ACCOUNT_ID = 'waba-test';
  env.WHATSAPP_ACCESS_TOKEN = 'whatsapp-access-token-test';
  env.WHATSAPP_VERIFY_TOKEN = 'verify-token-test';
  env.WHATSAPP_APP_SECRET = appSecret;
  env.WHATSAPP_WEBHOOK_URL = 'https://example.com/api/communications/whatsapp/webhook';
  env.WHATSAPP_OUTBOUND_RECIPIENT_ALIASES = undefined;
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
  env.WHATSAPP_OUTBOUND_RECIPIENT_ALIASES = originalWhatsAppEnv.outboundRecipientAliases;
}

async function latestAudit(action: string) {
  return prisma.technicalAuditLog.findFirst({
    where: { action },
    orderBy: { createdAt: 'desc' },
  });
}

async function createAssistedBookingFixture(): Promise<AssistedBookingFixture> {
  const suffix = `wa-assisted-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const passwordHash = await bcrypt.hash('secret123', 10);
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
      phone: '5491111111111',
      countryCode: 'AR',
      slug: `cuenta-${suffix}`,
      subscription: {
        create: {
          plan: 'PROFESSIONAL',
          countryCode: 'AR',
          status: 'ACTIVE',
          provider: 'MANUAL',
          externalReference: `subscription-${suffix}`,
        },
      },
      branding: {
        create: {
          businessName: `Marca ${suffix}`,
        },
      },
    },
  });

  const barberia = await prisma.barberia.create({
    data: {
      cuentaId: account.id,
      nombre: `Barberia ${suffix}`,
      pais: 'Argentina',
      ciudad: 'Buenos Aires',
      direccion: 'Calle Falsa 123',
      telefono: '5491111111111',
      activa: true,
      sucursales: {
        create: [{
          nombre: 'Sucursal Principal',
          activa: true,
          direccion: 'Calle Falsa 123',
        }],
      },
      landingConfig: {
        create: {
          enabled: true,
          bookingEnabled: true,
          bookingMode: 'WHATSAPP',
          bookingConfirmationMode: 'CALENDAR_REQUEST',
          bookingWhatsappDestination: 'ASSISTED',
          bookingWhatsapp: '+54 9 11 5555-4444',
          bookingWhatsappText: 'Quiero reservar desde la landing.',
          slug: `landing-${suffix}`,
          title: `Landing ${suffix}`,
          publicEmail: `turnos-${suffix}@example.com`,
        },
      },
    },
    include: { sucursales: true },
  });

  const professional = await prisma.barbero.create({
    data: {
      barberiaId: barberia.id,
      sucursalId: barberia.sucursales[0].id,
      nombre: 'Lucia',
      apellido: suffix,
      telefono: '5491111111112',
      email: `barbero-${suffix}@example.com`,
      activeForPublicBooking: true,
    },
  });

  const service = await prisma.servicio.create({
    data: {
      barberiaId: barberia.id,
      nombre: `Corte ${suffix}`,
      categoria: 'Corte',
      duracionMinutos: 30,
      precio: 12000,
    },
  });

  const request = await prisma.publicBookingRequest.create({
    data: {
      barberiaId: barberia.id,
      sucursalId: barberia.sucursales[0].id,
      barberId: professional.id,
      serviceId: service.id,
      customerName: 'Camila Torres',
      customerPhone: '5491166667777',
      contactPhoneNormalized: '5491166667777',
      customerEmail: 'camila@example.com',
      requestedStartsAt: new Date('2026-12-20T15:00:00.000Z'),
      requestedEndsAt: new Date('2026-12-20T15:30:00.000Z'),
      message: 'Solicitud desde la landing',
      status: 'WAITING_WHATSAPP_CONFIRMATION',
      source: 'PUBLIC_LANDING',
      publicRef: 'BF-ABC123',
      publicRefExpiresAt: new Date('2026-12-31T23:59:59.000Z'),
      whatsappHandoffStatus: 'WAITING',
    },
  });

  return {
    ownerId: owner.id,
    accountId: account.id,
    barberiaId: barberia.id,
    sucursalId: barberia.sucursales[0].id,
    barberoId: professional.id,
    serviceId: service.id,
    requestId: request.id,
    publicRef: request.publicRef!,
  };
}

async function cleanupAssistedBookingFixture(fixture: AssistedBookingFixture) {
  await prisma.cuenta.deleteMany({ where: { id: fixture.accountId } });
  await prisma.usuario.deleteMany({ where: { id: fixture.ownerId } });
}

type ChannelRoutingFixture = {
  ownerId: string;
  accountId: string;
  barberiaId: string;
  ownerMembershipId: string;
  platformChannelId: string;
  platformPhoneNumberId: string;
  accountChannelId: string;
  accountPhoneNumberId: string;
};

async function createChannelRoutingFixture(): Promise<ChannelRoutingFixture> {
  const suffix = `wa-routing-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const passwordHash = await bcrypt.hash('secret123', 10);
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
      phone: '5491111111111',
      countryCode: 'AR',
      slug: `cuenta-routing-${suffix}`,
    },
  });

  const barberia = await prisma.barberia.create({
    data: {
      cuentaId: account.id,
      nombre: `Barberia ${suffix}`,
      pais: 'Argentina',
      ciudad: 'Buenos Aires',
      activa: true,
    },
  });

  const ownerMembership = await prisma.usuarioBarberia.create({
    data: {
      usuarioId: owner.id,
      barberiaId: barberia.id,
      rol: 'OWNER',
    },
  });

  const platformPhoneNumberId = `platform-phone-${suffix}`;
  const accountPhoneNumberId = `account-phone-${suffix}`;

  const platformChannel = await prisma.whatsAppChannel.create({
    data: {
      ownerType: 'PLATFORM',
      useCase: 'PLATFORM_COMMERCIAL',
      provider: 'META_CLOUD',
      status: 'CONECTADO',
      wabaId: `waba-platform-${suffix}`,
      phoneNumberId: platformPhoneNumberId,
      displayPhoneNumber: '+5492914444509',
      verifiedName: 'BarberOS Fashion',
      connectedAt: new Date(),
    },
  });

  const accountChannel = await prisma.whatsAppChannel.create({
    data: {
      ownerType: 'ACCOUNT',
      useCase: 'TENANT_BOOKING',
      provider: 'META_CLOUD',
      status: 'CONECTADO',
      accountId: account.id,
      barberiaId: barberia.id,
      wabaId: `waba-account-${suffix}`,
      phoneNumberId: accountPhoneNumberId,
      displayPhoneNumber: '+5491155554444',
      verifiedName: `Salon ${suffix}`,
      connectedAt: new Date(),
    },
  });

  await secretService.setSecret({
    environment: `whatsapp-channel:${accountChannel.id}`,
    key: whatsappSecretKeys.accessToken,
    value: `test-account-token-${suffix}`,
    category: 'communications',
  });

  return {
    ownerId: owner.id,
    accountId: account.id,
    barberiaId: barberia.id,
    ownerMembershipId: ownerMembership.id,
    platformChannelId: platformChannel.id,
    platformPhoneNumberId,
    accountChannelId: accountChannel.id,
    accountPhoneNumberId,
  };
}

async function cleanupChannelRoutingFixture(fixture: ChannelRoutingFixture) {
  await prisma.systemSecret.deleteMany({
    where: {
      environment: `whatsapp-channel:${fixture.accountChannelId}`,
      key: whatsappSecretKeys.accessToken,
    },
  });
  await prisma.usuarioBarberia.deleteMany({ where: { id: fixture.ownerMembershipId } });
  await prisma.whatsAppChannel.deleteMany({
    where: { id: { in: [fixture.platformChannelId, fixture.accountChannelId] } },
  });
  await prisma.cuenta.deleteMany({ where: { id: fixture.accountId } });
  await prisma.usuario.deleteMany({ where: { id: fixture.ownerId } });
}

async function createOutboundThreadFixture(input: {
  channelId?: string | null;
  waId: string;
  cuentaId?: string | null;
  barberiaId?: string | null;
}) {
  return prisma.conversationThread.create({
    data: {
      channel: 'WHATSAPP',
      provider: 'META_CLOUD',
      whatsappChannelId: input.channelId ?? null,
      externalContactKey: input.channelId
        ? `whatsapp:META_CLOUD:channel:${input.channelId}:contact:${input.waId}`
        : `WHATSAPP:META_CLOUD:${input.waId}`,
      externalContactId: input.waId,
      participantPhone: input.waId,
      participantNormalizedPhone: input.waId,
      participantKind: 'CLIENTE',
      resolutionStatus: 'RESOLVED',
      resolutionSource: 'TEST_FIXTURE',
      cuentaId: input.cuentaId ?? null,
      barberiaId: input.barberiaId ?? null,
      lastMessageAt: new Date(),
    },
  });
}

function buildInboundWhatsAppMessageRawBody(input: {
  phoneNumberId: string;
  waId: string;
  messageId: string;
  text: string;
  profileName?: string;
  timestamp?: string;
}) {
  return JSON.stringify({
    object: 'whatsapp_business_account',
    entry: [
      {
        changes: [
          {
            value: {
              metadata: {
                phone_number_id: input.phoneNumberId,
              },
              contacts: [
                {
                  wa_id: input.waId,
                  profile: {
                    name: input.profileName ?? 'Cliente Test',
                  },
                },
              ],
              messages: [
                {
                  id: input.messageId,
                  from: input.waId,
                  timestamp: input.timestamp ?? '1717601000',
                  text: {
                    body: input.text,
                  },
                },
              ],
            },
          },
        ],
      },
    ],
  });
}

function buildAccountUpdateRawBody(input: {
  phoneNumberId?: string;
  eventId: string;
  event: string;
  wabaId?: string;
  businessId?: string;
  timestamp?: string;
}) {
  return JSON.stringify({
    object: 'whatsapp_business_account',
    entry: [
      {
        changes: [
          {
            field: 'account_update',
            value: {
              metadata: input.phoneNumberId
                ? {
                    phone_number_id: input.phoneNumberId,
                  }
                : undefined,
              event: input.event,
              event_id: input.eventId,
              waba_id: input.wabaId,
              business_id: input.businessId,
              timestamp: input.timestamp ?? '1717601200',
            },
          },
        ],
      },
    ],
  });
}

test.beforeEach(async () => {
  restoreWhatsAppEnv();
  await cleanupWhatsAppConfig();
  globalThis.fetch = async () => new Response(JSON.stringify({ messages: [{ id: 'wamid.test' }], contacts: [{ wa_id: '5492915044843' }] }), {
    status: 200,
    headers: { 'content-type': 'application/json' },
  });
});

test.after(async () => {
  restoreWhatsAppEnv();
  env.SYSTEM_SECRET_ENCRYPTION_KEY = previousEncryptionKey;
  await cleanupWhatsAppConfig();
  globalThis.fetch = originalFetch;
  await prisma.$disconnect();
});

test.afterEach(() => {
  globalThis.fetch = originalFetch;
});

test('sendWhatsAppTestMessage aplica alias outbound configurado', async () => {
  setWhatsAppEnv('1234567890abcdef1234567890abcdef');
  env.WHATSAPP_OUTBOUND_RECIPIENT_ALIASES = '{"5492915044843":"54291155044843"}';

  let sentBody: Record<string, unknown> | null = null;
  globalThis.fetch = async (_input, init) => {
    sentBody = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
    return new Response(JSON.stringify({ messages: [{ id: 'wamid.alias' }], contacts: [{ wa_id: '54291155044843' }] }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    });
  };

  const result = await sendWhatsAppTestMessage({
    to: '5492915044843',
    message: 'hola',
  });

  assert.equal(sentBody?.['to'], '54291155044843');
  assert.equal(result.waId, '54291155044843');
});

test('sendWhatsAppTestMessage sin alias no modifica destinatario', async () => {
  setWhatsAppEnv('abcdef1234567890abcdef1234567890');

  let sentBody: Record<string, unknown> | null = null;
  globalThis.fetch = async (_input, init) => {
    sentBody = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
    return new Response(JSON.stringify({ messages: [{ id: 'wamid.no-alias' }], contacts: [{ wa_id: '5492915044843' }] }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    });
  };

  await sendWhatsAppTestMessage({
    to: '5492915044843',
    message: 'hola',
  });

  assert.equal(sentBody?.['to'], '5492915044843');
});

test('sendWhatsAppTestMessage propaga error Meta 131030 con detalle útil y sin token', async () => {
  setWhatsAppEnv('fedcba0987654321fedcba0987654321');

  const originalConsoleError = console.error;
  const logged: unknown[] = [];
  console.error = (...args: unknown[]) => {
    logged.push(args);
  };

  globalThis.fetch = async () => new Response(JSON.stringify({
    error: {
      message: 'Recipient phone number not in allowed list.',
      code: 131030,
      error_data: {
        details: 'The recipient phone number is not in the allowed list for this Meta test number.',
      },
    },
  }), {
    status: 400,
    headers: { 'content-type': 'application/json' },
  });

  try {
    await assert.rejects(
      () => sendWhatsAppTestMessage({ to: '5492915044843', message: 'hola' }),
      (error: unknown) => {
        assert.ok(error instanceof Error);
        assert.match(error.message, /131030/);
        assert.match(error.message, /Recipient phone number not in allowed list/);
        assert.match(error.message, /allowed list for this Meta test number/);
        assert.doesNotMatch(error.message, /whatsapp-access-token-test/);
        return true;
      },
    );

    assert.equal(logged.length > 0, true);
    const serialized = JSON.stringify(logged);
    assert.match(serialized, /131030/);
    assert.match(serialized, /Recipient phone number not in allowed list/);
    assert.doesNotMatch(serialized, /whatsapp-access-token-test/);
  } finally {
    console.error = originalConsoleError;
  }
});

test('GET handshake devuelve hub.challenge cuando verify token coincide', async () => {
  setWhatsAppEnv('1234567890abcdef1234567890abcdef');
  const app = await buildServer();

  try {
    const response = await app.inject({
      method: 'GET',
      url: '/api/communications/whatsapp/webhook?hub.mode=subscribe&hub.verify_token=verify-token-test&hub.challenge=challenge-123',
    });

    assert.equal(response.statusCode, 200);
    assert.equal(response.body, 'challenge-123');
  } finally {
    await app.close();
  }
});

test('POST firmado con X-Hub-Signature-256 y raw body minificado responde 200', async () => {
  setWhatsAppEnv('1234567890abcdef1234567890abcdef');
  const app = await buildServer();
  const rawBody = JSON.stringify({ object: 'whatsapp_business_account', entry: [] });

  try {
    const response = await app.inject({
      method: 'POST',
      url: '/api/communications/whatsapp/webhook',
      headers: {
        'content-type': 'application/json',
        'x-hub-signature-256': signRawBody(rawBody, env.WHATSAPP_APP_SECRET!),
      },
      payload: rawBody,
    });

    assert.equal(response.statusCode, 200);
    assert.deepEqual(response.json(), {
      received: true,
      signatureValidated: true,
      deduplicated: false,
      eventCount: 1,
    });

    const rawEvent = await prisma.communicationWebhookEvent.findFirstOrThrow({
      where: {
        eventType: 'RAW_WEBHOOK',
      },
    });
    const audit = await latestAudit('WHATSAPP_WEBHOOK_RECEIVED');
    assert.ok(audit);
    assert.equal(rawEvent.processingStatus, 'PROCESSED');
    assert.equal((audit.metadataJson as Record<string, unknown>).configSource, 'env');
    assert.equal((audit.metadataJson as Record<string, unknown>).rawBodyLength, Buffer.byteLength(rawBody, 'utf8'));
  } finally {
    await app.close();
  }
});

test('POST firmado con pretty JSON responde 200 si se firma exactamente ese raw body', async () => {
  setWhatsAppEnv('abcdef1234567890abcdef1234567890');
  const app = await buildServer();
  const rawBody = JSON.stringify({ object: 'whatsapp_business_account', entry: [{ changes: [] }] }, null, 2);

  try {
    const response = await app.inject({
      method: 'POST',
      url: '/api/communications/whatsapp/webhook',
      headers: {
        'content-type': 'application/json; charset=utf-8',
        'x-hub-signature-256': signRawBody(rawBody, env.WHATSAPP_APP_SECRET!),
      },
      payload: rawBody,
    });

    assert.equal(response.statusCode, 200);
    assert.equal(response.json().signatureValidated, true);
  } finally {
    await app.close();
  }
});

test('POST sin firma responde 401 si app secret está configurado', async () => {
  setWhatsAppEnv('fedcba0987654321fedcba0987654321');
  const app = await buildServer();
  const rawBody = JSON.stringify({ object: 'whatsapp_business_account', entry: [] });

  try {
    const response = await app.inject({
      method: 'POST',
      url: '/api/communications/whatsapp/webhook',
      headers: {
        'content-type': 'application/json',
      },
      payload: rawBody,
    });

    assert.equal(response.statusCode, 401);
    assert.deepEqual(response.json(), { received: false, error: 'INVALID_SIGNATURE' });

    const audit = await latestAudit('WHATSAPP_WEBHOOK_REJECTED');
    assert.ok(audit);
    assert.equal((audit.metadataJson as Record<string, unknown>).hasSignatureHeader, false);
    assert.equal((audit.metadataJson as Record<string, unknown>).appSecretConfigured, true);
  } finally {
    await app.close();
  }
});

test('POST con firma inválida responde 401', async () => {
  setWhatsAppEnv('00112233445566778899aabbccddeeff');
  const app = await buildServer();
  const rawBody = JSON.stringify({ object: 'whatsapp_business_account', entry: [] });

  try {
    const response = await app.inject({
      method: 'POST',
      url: '/api/communications/whatsapp/webhook',
      headers: {
        'content-type': 'application/json',
        'x-hub-signature-256': 'sha256=0000000000000000000000000000000000000000000000000000000000000000',
      },
      payload: rawBody,
    });

    assert.equal(response.statusCode, 401);
    const audit = await latestAudit('WHATSAPP_WEBHOOK_REJECTED');
    assert.ok(audit);
    assert.equal((audit.metadataJson as Record<string, unknown>).signatureHeaderPrefix, 'sha256=');
  } finally {
    await app.close();
  }
});

test('header x-hub-signature-256 se lee en minúsculas', async () => {
  setWhatsAppEnv('ffeeddccbbaa99887766554433221100');
  const app = await buildServer();
  const rawBody = JSON.stringify({ object: 'whatsapp_business_account', entry: [] });

  try {
    const response = await app.inject({
      method: 'POST',
      url: '/api/communications/whatsapp/webhook',
      headers: {
        'content-type': 'application/json',
        'x-hub-signature-256': signRawBody(rawBody, env.WHATSAPP_APP_SECRET!),
      },
      payload: rawBody,
    });

    assert.equal(response.statusCode, 200);
    const audit = await latestAudit('WHATSAPP_WEBHOOK_RECEIVED');
    assert.ok(audit);
    assert.equal((audit.metadataJson as Record<string, unknown>).hasSignatureHeader, true);
    assert.equal((audit.metadataJson as Record<string, unknown>).signatureHeaderPrefix, 'sha256=');
  } finally {
    await app.close();
  }
});

test('POST firmado con mensaje inbound persiste CommunicationWebhookEvent y ConversationMessage', async () => {
  setWhatsAppEnv('aabbccddeeff00112233445566778899');
  const app = await buildServer();
  const rawBody = JSON.stringify({
    object: 'whatsapp_business_account',
    entry: [
      {
        changes: [
          {
            value: {
              metadata: {
                phone_number_id: '123456789',
              },
              contacts: [
                {
                  wa_id: '5491122334455',
                  profile: {
                    name: 'Cliente Test',
                  },
                },
              ],
              messages: [
                {
                  id: 'wamid.test-message-1',
                  from: '5491122334455',
                  timestamp: '1717600000',
                  text: {
                    body: 'Hola desde WhatsApp',
                  },
                },
              ],
            },
          },
        ],
      },
    ],
  });

  try {
    const response = await app.inject({
      method: 'POST',
      url: '/api/communications/whatsapp/webhook',
      headers: {
        'content-type': 'application/json',
        'x-hub-signature-256': signRawBody(rawBody, env.WHATSAPP_APP_SECRET!),
      },
      payload: rawBody,
    });

    assert.equal(response.statusCode, 200);
    assert.deepEqual(response.json(), {
      received: true,
      signatureValidated: true,
      deduplicated: false,
      eventCount: 1,
    });

    const storedEvent = await prisma.communicationWebhookEvent.findFirstOrThrow({
      where: {
        providerEventId: 'wamid.test-message-1',
      },
    });
    const storedMessage = await prisma.conversationMessage.findFirstOrThrow({
      where: {
        externalMessageId: 'wamid.test-message-1',
      },
    });

    assert.equal(storedEvent.eventType, 'MESSAGE_TEXT');
    assert.equal(storedEvent.phoneNumberId, '123456789');
    assert.equal(storedEvent.externalContactId, '5491122334455');
    assert.equal(storedEvent.processingStatus, 'PROCESSED');
    assert.equal(storedMessage.textBody, 'Hola desde WhatsApp');
  } finally {
    await app.close();
  }
});

test('POST firmado con /dev autorizado crea DevOpsJob y responde por WhatsApp', async () => {
  setWhatsAppEnv('aabbccddeeff00112233445566778899');
  await prisma.devOpsAuthorizedSender.create({
    data: {
      phoneE164: '+5492915044843',
      displayName: 'Alejandro DevOps',
      role: 'OWNER',
      active: true,
    },
  });
  await prisma.devOpsWorker.create({
    data: {
      slug: 'barberos',
      displayName: 'Barberos Local Worker',
      machineName: 'local-barberos',
      repoPath: '/home/alejandro/dev/barberos',
      canDeploy: false,
      active: true,
    },
  });

  let outboundCalls = 0;
  globalThis.fetch = async (_input, init) => {
    outboundCalls += 1;
    assert.equal(init?.method, 'POST');
    return new Response(JSON.stringify({ messages: [{ id: 'wamid.devops' }], contacts: [{ wa_id: '5492915044843' }] }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    });
  };

  const app = await buildServer();
  const rawBody = JSON.stringify({
    object: 'whatsapp_business_account',
    entry: [
      {
        changes: [
          {
            value: {
              metadata: { phone_number_id: '123456789' },
              contacts: [{ wa_id: '5492915044843', profile: { name: 'Alejandro' } }],
              messages: [{ id: 'wamid-inbound-dev-1', from: '5492915044843', timestamp: '1719180000', text: { body: '/dev @barberos revisar página pública y correr build focal' } }],
            },
          },
        ],
      },
    ],
  });

  try {
    const response = await app.inject({
      method: 'POST',
      url: '/api/communications/whatsapp/webhook',
      headers: {
        'content-type': 'application/json',
        'x-hub-signature-256': signRawBody(rawBody, env.WHATSAPP_APP_SECRET!),
      },
      payload: rawBody,
    });

    assert.equal(response.statusCode, 200);
    const job = await prisma.devOpsJob.findFirstOrThrow({
      where: { requestedByPhoneNormalized: '5492915044843' },
      include: { events: true },
    });
    assert.equal(job.code, 'DEV-001');
    assert.equal(job.targetWorkerSlug, 'barberos');
    assert.equal(job.status, 'PENDING');
    assert.equal(job.sourceMessageId !== null, true);
    assert.equal(job.events[0]?.type, 'CREATED');
    assert.equal(outboundCalls > 0, true);
  } finally {
    await app.close();
  }
});

test('POST firmado con /dev no autorizado no crea job y registra intento técnico', async () => {
  setWhatsAppEnv('aabbccddeeff00112233445566778899');
  const app = await buildServer();
  const rawBody = JSON.stringify({
    object: 'whatsapp_business_account',
    entry: [
      {
        changes: [
          {
            value: {
              metadata: { phone_number_id: '123456789' },
              contacts: [{ wa_id: '5491110001111', profile: { name: 'Intruso' } }],
              messages: [{ id: 'wamid-inbound-dev-2', from: '5491110001111', timestamp: '1719180001', text: { body: '/dev tocar producción' } }],
            },
          },
        ],
      },
    ],
  });

  try {
    const response = await app.inject({
      method: 'POST',
      url: '/api/communications/whatsapp/webhook',
      headers: {
        'content-type': 'application/json',
        'x-hub-signature-256': signRawBody(rawBody, env.WHATSAPP_APP_SECRET!),
      },
      payload: rawBody,
    });

    assert.equal(response.statusCode, 200);
    const jobs = await prisma.devOpsJob.count();
    assert.equal(jobs, 0);
    const audit = await latestAudit('DEVOPS_WHATSAPP_UNAUTHORIZED_ATTEMPT');
    assert.ok(audit);
  } finally {
    await app.close();
  }
});

test('POST firmado con código público asocia la conversación a una solicitud pendiente de WhatsApp asistido', async () => {
  setWhatsAppEnv('ffeeddccbbaa00998877665544332211');
  const app = await buildServer();
  const fixture = await createAssistedBookingFixture();
  const rawBody = JSON.stringify({
    object: 'whatsapp_business_account',
    entry: [
      {
        changes: [
          {
            value: {
              metadata: {
                phone_number_id: '123456789',
              },
              contacts: [
                {
                  wa_id: '5491166667777',
                  profile: {
                    name: 'Camila Torres',
                  },
                },
              ],
              messages: [
                {
                  id: 'wamid.assisted-booking-1',
                  from: '5491166667777',
                  timestamp: '1780000000',
                  text: {
                    body: `Hola, quiero confirmar mi turno. Código: ${fixture.publicRef}`,
                  },
                },
              ],
            },
          },
        ],
      },
    ],
  });

  try {
    const response = await app.inject({
      method: 'POST',
      url: '/api/communications/whatsapp/webhook',
      headers: {
        'content-type': 'application/json',
        'x-hub-signature-256': signRawBody(rawBody, env.WHATSAPP_APP_SECRET!),
      },
      payload: rawBody,
    });

    assert.equal(response.statusCode, 200);

    const request = await prisma.publicBookingRequest.findUniqueOrThrow({ where: { id: fixture.requestId } });
    const thread = await prisma.conversationThread.findFirstOrThrow({
      where: { externalContactId: '5491166667777' },
      orderBy: { createdAt: 'desc' },
    });
    const message = await prisma.conversationMessage.findFirstOrThrow({
      where: { externalMessageId: 'wamid.assisted-booking-1' },
    });

    assert.equal(request.status, 'PENDING');
    assert.equal(request.whatsappHandoffStatus, 'RECEIVED');
    assert.equal(request.whatsappWaId, '5491166667777');
    assert.equal(request.whatsappThreadId, thread.id);
    assert.equal(thread.participantKind, 'CLIENTE');
    assert.equal(thread.resolutionStatus, 'RESOLVED');
    assert.equal(thread.resolutionSource, 'PUBLIC_BOOKING_PUBLIC_REF');
    assert.equal(thread.barberiaId, fixture.barberiaId);
    assert.equal(thread.sucursalId, fixture.sucursalId);
    assert.equal((message.payloadJson as Record<string, unknown>).publicBookingRequestId, fixture.requestId);
    assert.equal((message.payloadJson as Record<string, unknown>).resolutionSource, 'PUBLIC_BOOKING_PUBLIC_REF');
  } finally {
    await cleanupWhatsAppConfig();
    await cleanupAssistedBookingFixture(fixture);
    await app.close();
  }
});

test('POST firmado con payload parcial { field, value } inserta MESSAGE_TEXT', async () => {
  setWhatsAppEnv('11223344556677889900aabbccddeeff');
  const app = await buildServer();
  const rawBody = JSON.stringify({
    field: 'messages',
    value: {
      metadata: {
        phone_number_id: '123123123',
      },
      contacts: [
        {
          wa_id: '5491112345678',
          profile: {
            name: 'Meta Tester',
          },
        },
      ],
      messages: [
        {
          id: 'wamid.partial-message-1',
          from: '5491112345678',
          timestamp: '1717600200',
          text: {
            body: 'Mensaje desde payload parcial',
          },
        },
      ],
    },
  });

  try {
    const response = await app.inject({
      method: 'POST',
      url: '/api/communications/whatsapp/webhook',
      headers: {
        'content-type': 'application/json',
        'x-hub-signature-256': signRawBody(rawBody, env.WHATSAPP_APP_SECRET!),
      },
      payload: rawBody,
    });

    assert.equal(response.statusCode, 200);
    assert.equal(response.json().eventCount, 1);

    const storedEvent = await prisma.communicationWebhookEvent.findFirstOrThrow({
      where: {
        providerEventId: 'wamid.partial-message-1',
      },
    });

    assert.equal(storedEvent.eventType, 'MESSAGE_TEXT');
    assert.equal(storedEvent.phoneNumberId, '123123123');
  } finally {
    await app.close();
  }
});

test('POST firmado con status partial inserta status', async () => {
  setWhatsAppEnv('223344556677889900aabbccddeeff11');
  const app = await buildServer();
  const rawBody = JSON.stringify({
    field: 'messages',
    value: {
      metadata: {
        phone_number_id: '456456456',
      },
      statuses: [
        {
          id: 'wamid.partial-status-1',
          recipient_id: '5491100000001',
          status: 'read',
          timestamp: '1717600300',
        },
      ],
    },
  });

  try {
    const response = await app.inject({
      method: 'POST',
      url: '/api/communications/whatsapp/webhook',
      headers: {
        'content-type': 'application/json',
        'x-hub-signature-256': signRawBody(rawBody, env.WHATSAPP_APP_SECRET!),
      },
      payload: rawBody,
    });

    assert.equal(response.statusCode, 200);

    const storedEvent = await prisma.communicationWebhookEvent.findFirstOrThrow({
      where: {
        providerEventId: 'wamid.partial-status-1',
      },
    });

    assert.equal(storedEvent.eventType, 'STATUS_READ');
    assert.equal(storedEvent.externalContactId, '5491100000001');
  } finally {
    await app.close();
  }
});

test('payload firmado válido sin messages ni statuses inserta RAW_WEBHOOK para observabilidad', async () => {
  setWhatsAppEnv('3344556677889900aabbccddeeff1122');
  const app = await buildServer();
  const rawBody = JSON.stringify({
    field: 'messages',
    value: {
      metadata: {
        phone_number_id: '999888777',
      },
      contacts: [
        {
          wa_id: '5491199998888',
        },
      ],
    },
  });

  try {
    const response = await app.inject({
      method: 'POST',
      url: '/api/communications/whatsapp/webhook',
      headers: {
        'content-type': 'application/json',
        'x-hub-signature-256': signRawBody(rawBody, env.WHATSAPP_APP_SECRET!),
      },
      payload: rawBody,
    });

    assert.equal(response.statusCode, 200);
    assert.deepEqual(response.json(), {
      received: true,
      signatureValidated: true,
      deduplicated: false,
      eventCount: 1,
    });

    const storedEvent = await prisma.communicationWebhookEvent.findFirstOrThrow({
      where: {
        eventType: 'RAW_WEBHOOK',
      },
    });

    assert.equal(storedEvent.processingStatus, 'PROCESSED');
    assert.deepEqual(storedEvent.payloadJson, {
      object: null,
      field: 'messages',
      entryCount: 0,
      changeCount: 1,
      messagesCount: 0,
      statusesCount: 0,
    });
  } finally {
    await app.close();
  }
});

test('POST firmado con status inbound deduplica por combinación estable y guarda un único evento', async () => {
  setWhatsAppEnv('99887766554433221100ffeeddccbbaa');
  const app = await buildServer();
  const rawBody = JSON.stringify({
    object: 'whatsapp_business_account',
    entry: [
      {
        changes: [
          {
            value: {
              metadata: {
                phone_number_id: '987654321',
              },
              contacts: [
                {
                  wa_id: '5491199988877',
                },
              ],
              statuses: [
                {
                  id: 'wamid.status-1',
                  recipient_id: '5491199988877',
                  status: 'delivered',
                  timestamp: '1717600100',
                },
              ],
            },
          },
        ],
      },
    ],
  });

  try {
    const headers = {
      'content-type': 'application/json',
      'x-hub-signature-256': signRawBody(rawBody, env.WHATSAPP_APP_SECRET!),
    };

    const firstResponse = await app.inject({
      method: 'POST',
      url: '/api/communications/whatsapp/webhook',
      headers,
      payload: rawBody,
    });
    const secondResponse = await app.inject({
      method: 'POST',
      url: '/api/communications/whatsapp/webhook',
      headers,
      payload: rawBody,
    });

    assert.equal(firstResponse.statusCode, 200);
    assert.equal(secondResponse.statusCode, 202);

    const storedEvents = await prisma.communicationWebhookEvent.findMany({
      where: {
        providerEventId: 'wamid.status-1',
      },
    });

    assert.equal(storedEvents.length, 1);
    assert.equal(storedEvents[0].eventType, 'STATUS_DELIVERED');
  } finally {
    await app.close();
  }
});

test('mismo wa_id entrando por canal PLATFORM y ACCOUNT crea dos threads distintos y no fusiona conversaciones', async () => {
  setWhatsAppEnv('99887766554433221100ffeeddccbbaa');
  const app = await buildServer();
  const fixture = await createChannelRoutingFixture();
  const waId = '5491100011112';
  const platformRawBody = JSON.stringify({
    object: 'whatsapp_business_account',
    entry: [{ changes: [{ value: { metadata: { phone_number_id: fixture.platformPhoneNumberId }, contacts: [{ wa_id: waId, profile: { name: 'Cliente Dual' } }], messages: [{ id: 'wamid.platform-dual-1', from: waId, timestamp: '1717600500', text: { body: 'Hola BarberOS' } }] } }] }],
  });
  const accountRawBody = JSON.stringify({
    object: 'whatsapp_business_account',
    entry: [{ changes: [{ value: { metadata: { phone_number_id: fixture.accountPhoneNumberId }, contacts: [{ wa_id: waId, profile: { name: 'Cliente Dual' } }], messages: [{ id: 'wamid.account-dual-1', from: waId, timestamp: '1717600600', text: { body: 'Hola Salon' } }] } }] }],
  });

  try {
    const platformResponse = await app.inject({
      method: 'POST',
      url: '/api/communications/whatsapp/webhook',
      headers: {
        'content-type': 'application/json',
        'x-hub-signature-256': signRawBody(platformRawBody, env.WHATSAPP_APP_SECRET!),
      },
      payload: platformRawBody,
    });
    const accountResponse = await app.inject({
      method: 'POST',
      url: '/api/communications/whatsapp/webhook',
      headers: {
        'content-type': 'application/json',
        'x-hub-signature-256': signRawBody(accountRawBody, env.WHATSAPP_APP_SECRET!),
      },
      payload: accountRawBody,
    });

    assert.equal(platformResponse.statusCode, 200);
    assert.equal(accountResponse.statusCode, 200);

    const threads = await prisma.conversationThread.findMany({
      where: { externalContactId: waId },
      orderBy: { createdAt: 'asc' },
    });

    assert.equal(threads.length, 2);
    assert.notEqual(threads[0].externalContactKey, threads[1].externalContactKey);
    assert.deepEqual(
      threads.map((thread) => thread.whatsappChannelId).sort(),
      [fixture.accountChannelId, fixture.platformChannelId].sort(),
    );
  } finally {
    await cleanupChannelRoutingFixture(fixture);
    await app.close();
  }
});

test('inbound por canal PLATFORM persistido usa whatsappChannelId y clave scopeada por channel', async () => {
  setWhatsAppEnv('887766554433221100ffeeddccbbaa99');
  const app = await buildServer();
  const fixture = await createChannelRoutingFixture();
  const waId = '5491100011113';
  const rawBody = JSON.stringify({
    object: 'whatsapp_business_account',
    entry: [{ changes: [{ value: { metadata: { phone_number_id: fixture.platformPhoneNumberId }, contacts: [{ wa_id: waId, profile: { name: 'Cliente Platform' } }], messages: [{ id: 'wamid.platform-scope-1', from: waId, timestamp: '1717600700', text: { body: 'Consulta institucional' } }] } }] }],
  });

  try {
    const response = await app.inject({
      method: 'POST',
      url: '/api/communications/whatsapp/webhook',
      headers: {
        'content-type': 'application/json',
        'x-hub-signature-256': signRawBody(rawBody, env.WHATSAPP_APP_SECRET!),
      },
      payload: rawBody,
    });

    assert.equal(response.statusCode, 200);

    const thread = await prisma.conversationThread.findFirstOrThrow({
      where: { externalContactId: waId },
      orderBy: { createdAt: 'desc' },
    });
    const webhookEvent = await prisma.communicationWebhookEvent.findFirstOrThrow({
      where: { providerEventId: 'wamid.platform-scope-1' },
    });

    assert.equal(thread.whatsappChannelId, fixture.platformChannelId);
    assert.equal(thread.externalContactKey, `whatsapp:META_CLOUD:channel:${fixture.platformChannelId}:contact:${waId}`);
    assert.equal(webhookEvent.whatsappChannelId, fixture.platformChannelId);
  } finally {
    await cleanupChannelRoutingFixture(fixture);
    await app.close();
  }
});

test('inbound por canal ACCOUNT persistido usa whatsappChannelId y clave scopeada por channel', async () => {
  setWhatsAppEnv('7766554433221100ffeeddccbbaa9988');
  const app = await buildServer();
  const fixture = await createChannelRoutingFixture();
  const waId = '5491100011114';
  const rawBody = JSON.stringify({
    object: 'whatsapp_business_account',
    entry: [{ changes: [{ value: { metadata: { phone_number_id: fixture.accountPhoneNumberId }, contacts: [{ wa_id: waId, profile: { name: 'Cliente Salon' } }], messages: [{ id: 'wamid.account-scope-1', from: waId, timestamp: '1717600800', text: { body: 'Consulta al salon' } }] } }] }],
  });

  try {
    const response = await app.inject({
      method: 'POST',
      url: '/api/communications/whatsapp/webhook',
      headers: {
        'content-type': 'application/json',
        'x-hub-signature-256': signRawBody(rawBody, env.WHATSAPP_APP_SECRET!),
      },
      payload: rawBody,
    });

    assert.equal(response.statusCode, 200);

    const thread = await prisma.conversationThread.findFirstOrThrow({
      where: { externalContactId: waId },
      orderBy: { createdAt: 'desc' },
    });
    const webhookEvent = await prisma.communicationWebhookEvent.findFirstOrThrow({
      where: { providerEventId: 'wamid.account-scope-1' },
    });

    assert.equal(thread.whatsappChannelId, fixture.accountChannelId);
    assert.equal(thread.externalContactKey, `whatsapp:META_CLOUD:channel:${fixture.accountChannelId}:contact:${waId}`);
    assert.equal(thread.cuentaId, fixture.accountId);
    assert.equal(thread.barberiaId, fixture.barberiaId);
    assert.equal(webhookEvent.whatsappChannelId, fixture.accountChannelId);
  } finally {
    await cleanupChannelRoutingFixture(fixture);
    await app.close();
  }
});

test('inbound por canal ACCOUNT con asistente activo crea sesión y responde menú inicial', async () => {
  setWhatsAppEnv('aa66554433221100ffeeddccbbaa9988');
  const app = await buildServer();
  const fixture = await createChannelRoutingFixture();
  const previousFetch = globalThis.fetch;
  const rawBody = buildInboundWhatsAppMessageRawBody({
    phoneNumberId: fixture.accountPhoneNumberId,
    waId: '5491100011120',
    messageId: 'wamid.account-assistant-1',
    text: 'Hola, quiero reservar. Origen: LANDING_WHATSAPP',
    profileName: 'Lucia Cliente',
    timestamp: '1717601000',
  });

  await prisma.landingConfig.create({
    data: {
      barberiaId: fixture.barberiaId,
      slug: `landing-assistant-${Date.now()}`,
      enabled: true,
      bookingEnabled: true,
      bookingMode: 'CALENDAR_REQUEST',
      bookingConfirmationMode: 'CALENDAR_REQUEST',
      bookingWhatsappDestination: 'ASSISTED',
      whatsappAssistantEnabled: true,
    },
  });

  globalThis.fetch = (async (_input, init) => {
    const body = JSON.parse(String(init?.body ?? '{}')) as { messaging_product: string; text?: { body?: string } };
    assert.equal(body.messaging_product, 'whatsapp');
    assert.match(body.text?.body ?? '', /Elegí una opción:/);
    return new Response(JSON.stringify({ messages: [{ id: 'wamid.outbound-account-assistant-1' }], contacts: [{ wa_id: '5491100011120' }] }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    });
  }) as typeof globalThis.fetch;

  try {
    const response = await app.inject({
      method: 'POST',
      url: '/api/communications/whatsapp/webhook',
      headers: {
        'content-type': 'application/json',
        'x-hub-signature-256': signRawBody(rawBody, env.WHATSAPP_APP_SECRET!),
      },
      payload: rawBody,
    });

    assert.equal(response.statusCode, 200);

    const thread = await prisma.conversationThread.findFirstOrThrow({
      where: { externalContactId: '5491100011120' },
      orderBy: { createdAt: 'desc' },
    });
    const session = await prisma.whatsAppBookingSession.findUniqueOrThrow({ where: { threadId: thread.id } });
    const outbound = await prisma.conversationMessage.findFirstOrThrow({
      where: {
        threadId: thread.id,
        direction: 'OUTBOUND',
      },
      orderBy: { createdAt: 'desc' },
    });

    assert.equal(session.accountId, fixture.accountId);
    assert.equal(session.barberiaId, fixture.barberiaId);
    assert.equal(session.source, 'LANDING_WHATSAPP');
    assert.equal(session.state, 'STARTED');
    assert.match(outbound.textBody ?? '', /1\. Reservar turno/);
    assert.match(outbound.textBody ?? '', /3\. Hablar con una persona/);
  } finally {
    globalThis.fetch = previousFetch;
    await prisma.landingConfig.deleteMany({ where: { barberiaId: fixture.barberiaId } });
    await cleanupChannelRoutingFixture(fixture);
    await app.close();
  }
});

test('inbound por canal ACCOUNT con comando humano marca handoff y corta automatización posterior', async () => {
  setWhatsAppEnv('bb66554433221100ffeeddccbbaa9988');
  const app = await buildServer();
  const fixture = await createChannelRoutingFixture();
  const previousFetch = globalThis.fetch;
  const sentBodies: string[] = [];

  await prisma.landingConfig.create({
    data: {
      barberiaId: fixture.barberiaId,
      slug: `landing-assistant-human-${Date.now()}`,
      enabled: true,
      bookingEnabled: true,
      bookingMode: 'CALENDAR_REQUEST',
      bookingConfirmationMode: 'CALENDAR_REQUEST',
      bookingWhatsappDestination: 'ASSISTED',
      whatsappAssistantEnabled: true,
    },
  });

  globalThis.fetch = (async (_input, init) => {
    const body = JSON.parse(String(init?.body ?? '{}')) as { text?: { body?: string } };
    sentBodies.push(body.text?.body ?? '');
    return new Response(JSON.stringify({ messages: [{ id: `wamid.outbound-${sentBodies.length}` }], contacts: [{ wa_id: '5491100011121' }] }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    });
  }) as typeof globalThis.fetch;

  try {
    const firstRawBody = buildInboundWhatsAppMessageRawBody({
      phoneNumberId: fixture.accountPhoneNumberId,
      waId: '5491100011121',
      messageId: 'wamid.account-assistant-human-1',
      text: 'humano',
      profileName: 'Cliente Humano',
      timestamp: '1717601100',
    });
    const secondRawBody = buildInboundWhatsAppMessageRawBody({
      phoneNumberId: fixture.accountPhoneNumberId,
      waId: '5491100011121',
      messageId: 'wamid.account-assistant-human-2',
      text: 'hola de nuevo',
      profileName: 'Cliente Humano',
      timestamp: '1717601200',
    });

    const firstResponse = await app.inject({
      method: 'POST',
      url: '/api/communications/whatsapp/webhook',
      headers: {
        'content-type': 'application/json',
        'x-hub-signature-256': signRawBody(firstRawBody, env.WHATSAPP_APP_SECRET!),
      },
      payload: firstRawBody,
    });
    const secondResponse = await app.inject({
      method: 'POST',
      url: '/api/communications/whatsapp/webhook',
      headers: {
        'content-type': 'application/json',
        'x-hub-signature-256': signRawBody(secondRawBody, env.WHATSAPP_APP_SECRET!),
      },
      payload: secondRawBody,
    });

    assert.equal(firstResponse.statusCode, 200);
    assert.equal(secondResponse.statusCode, 200);

    const thread = await prisma.conversationThread.findFirstOrThrow({ where: { externalContactId: '5491100011121' } });
    const session = await prisma.whatsAppBookingSession.findUniqueOrThrow({ where: { threadId: thread.id } });
    const notification = await prisma.appNotification.findFirstOrThrow({
      where: {
        barberiaId: fixture.barberiaId,
        entityType: 'WHATSAPP_BOOKING_SESSION',
        entityId: session.id,
      },
    });

    assert.equal(session.state, 'HANDED_TO_HUMAN');
    assert.equal(sentBodies.length, 1);
    assert.match(sentBodies[0] ?? '', /dejamos de automatizar/);
    assert.match(notification.title, /atención humana/i);
  } finally {
    globalThis.fetch = previousFetch;
    await prisma.landingConfig.deleteMany({ where: { barberiaId: fixture.barberiaId } });
    await cleanupChannelRoutingFixture(fixture);
    await app.close();
  }
});

test('webhook legacy/global sigue funcionando y usa scope por phone_number_id sin canal persistido', async () => {
  setWhatsAppEnv('66554433221100ffeeddccbbaa998877');
  env.WHATSAPP_PHONE_NUMBER_ID = 'legacy-platform-phone';
  const app = await buildServer();
  const waId = '5491100011115';
  const rawBody = JSON.stringify({
    object: 'whatsapp_business_account',
    entry: [{ changes: [{ value: { metadata: { phone_number_id: 'legacy-platform-phone' }, contacts: [{ wa_id: waId, profile: { name: 'Cliente Legacy' } }], messages: [{ id: 'wamid.legacy-scope-1', from: waId, timestamp: '1717600900', text: { body: 'Hola legacy' } }] } }] }],
  });

  try {
    const response = await app.inject({
      method: 'POST',
      url: '/api/communications/whatsapp/webhook',
      headers: {
        'content-type': 'application/json',
        'x-hub-signature-256': signRawBody(rawBody, env.WHATSAPP_APP_SECRET!),
      },
      payload: rawBody,
    });

    assert.equal(response.statusCode, 200);

    const thread = await prisma.conversationThread.findFirstOrThrow({
      where: { externalContactId: waId },
      orderBy: { createdAt: 'desc' },
    });
    const webhookEvent = await prisma.communicationWebhookEvent.findFirstOrThrow({
      where: { providerEventId: 'wamid.legacy-scope-1' },
    });

    assert.equal(thread.whatsappChannelId, null);
    assert.equal(thread.externalContactKey, `whatsapp:META_CLOUD:phone:legacy-platform-phone:contact:${waId}`);
    assert.equal(webhookEvent.whatsappChannelId, null);
  } finally {
    await app.close();
  }
});

test('account_update válido no rompe la ingesta, registra auditoría útil y no crea thread conversacional', async () => {
  setWhatsAppEnv('5566778899aabbccddeeff0011223344');
  const app = await buildServer();
  const fixture = await createChannelRoutingFixture();
  const rawBody = buildAccountUpdateRawBody({
    phoneNumberId: fixture.accountPhoneNumberId,
    eventId: 'acct-update-1',
    event: 'phone_number_name_update',
    wabaId: `waba-account-audit-${Date.now()}`,
    businessId: 'business-meta-1',
  });
  const previousFetch = globalThis.fetch;
  let fetchCalled = false;

  globalThis.fetch = (async () => {
    fetchCalled = true;
    throw new Error('fetch should not be called');
  }) as typeof globalThis.fetch;

  try {
    const response = await app.inject({
      method: 'POST',
      url: '/api/communications/whatsapp/webhook',
      headers: {
        'content-type': 'application/json',
        'x-hub-signature-256': signRawBody(rawBody, env.WHATSAPP_APP_SECRET!),
      },
      payload: rawBody,
    });

    assert.equal(response.statusCode, 200);
    assert.equal(fetchCalled, false);
    assert.equal(response.json().received, true);

    const webhookEvent = await prisma.communicationWebhookEvent.findFirstOrThrow({
      where: { providerEventId: 'acct-update-1' },
    });
    const audit = await latestAudit('WHATSAPP_ACCOUNT_UPDATE_RECEIVED');
    const threads = await prisma.conversationThread.findMany();
    const channel = await prisma.whatsAppChannel.findUniqueOrThrow({ where: { id: fixture.accountChannelId } });

    assert.equal(webhookEvent.eventType, 'ACCOUNT_UPDATE_PHONE_NUMBER_NAME_UPDATE');
    assert.equal(webhookEvent.processingStatus, 'PROCESSED');
    assert.equal(webhookEvent.whatsappChannelId, fixture.accountChannelId);
    assert.equal(threads.length, 0);
    assert.equal(channel.status, 'CONECTADO');
    assert.ok(audit);
    assert.equal((audit.metadataJson as Record<string, unknown>).whatsappChannelId, fixture.accountChannelId);
    assert.equal((audit.metadataJson as Record<string, unknown>).ownerType, 'ACCOUNT');

    const botAudit = await latestAudit('INSTITUTIONAL_WHATSAPP_BOT_GUARDRAIL');
    assert.equal(botAudit, null);
  } finally {
    globalThis.fetch = previousFetch;
    await cleanupChannelRoutingFixture(fixture);
    await app.close();
  }
});

test('account_update sin phone_number_id confiable no asocia canal ni usa PLATFORM como fallback', async () => {
  setWhatsAppEnv('66778899aabbccddeeff001122334455');
  const app = await buildServer();
  const fixture = await createChannelRoutingFixture();
  const rawBody = buildAccountUpdateRawBody({
    eventId: 'acct-update-2',
    event: 'account_review_update',
    wabaId: `waba-only-${Date.now()}`,
    businessId: 'business-meta-2',
  });
  const previousFetch = globalThis.fetch;
  let fetchCalled = false;

  globalThis.fetch = (async () => {
    fetchCalled = true;
    throw new Error('fetch should not be called');
  }) as typeof globalThis.fetch;

  try {
    const response = await app.inject({
      method: 'POST',
      url: '/api/communications/whatsapp/webhook',
      headers: {
        'content-type': 'application/json',
        'x-hub-signature-256': signRawBody(rawBody, env.WHATSAPP_APP_SECRET!),
      },
      payload: rawBody,
    });

    assert.equal(response.statusCode, 200);
    assert.equal(fetchCalled, false);

    const webhookEvent = await prisma.communicationWebhookEvent.findFirstOrThrow({
      where: { providerEventId: 'acct-update-2' },
    });
    const audit = await latestAudit('WHATSAPP_ACCOUNT_UPDATE_RECEIVED');
    const threads = await prisma.conversationThread.findMany();

    assert.equal(webhookEvent.whatsappChannelId, null);
    assert.equal(threads.length, 0);
    assert.ok(audit);
    assert.equal((audit.metadataJson as Record<string, unknown>).whatsappChannelId, null);
    assert.equal((audit.metadataJson as Record<string, unknown>).ownerType, null);
  } finally {
    globalThis.fetch = previousFetch;
    await cleanupChannelRoutingFixture(fixture);
    await app.close();
  }
});

test('outbound desde thread PLATFORM usa PLATFORM o legacy PLATFORM controlado', async () => {
  restoreWhatsAppEnv();
  setWhatsAppEnv('554433221100ffeeddccbbaa99887766');
  const fixture = await createChannelRoutingFixture();
  env.WHATSAPP_PHONE_NUMBER_ID = fixture.platformPhoneNumberId;
  const thread = await createOutboundThreadFixture({
    channelId: fixture.platformChannelId,
    waId: '5491100012221',
  });
  const previousFetch = globalThis.fetch;
  let calledUrl: string | null = null;

  globalThis.fetch = (async (input) => {
    calledUrl = String(input);
    return new Response(JSON.stringify({
      messages: [{ id: 'wamid.outbound-platform-1' }],
      contacts: [{ wa_id: '5491100012221' }],
    }), { status: 200, headers: { 'Content-Type': 'application/json' } });
  }) as typeof globalThis.fetch;

  try {
    const result = await sendConversationTextMessage({
      channel: 'WHATSAPP',
      to: '5491100012221',
      text: 'Mensaje institucional',
      threadId: thread.id,
      metadata: { testCase: 'platform_outbound' },
    });

    assert.equal(result.accepted, true);
    assert.equal(typeof calledUrl, 'string');
    assert.ok((calledUrl ?? '').includes(`/${fixture.platformPhoneNumberId}/messages`));
  } finally {
    globalThis.fetch = previousFetch;
    await cleanupChannelRoutingFixture(fixture);
  }
});

test('outbound desde thread ACCOUNT usa el canal ACCOUNT correcto', async () => {
  restoreWhatsAppEnv();
  setWhatsAppEnv('4433221100ffeeddccbbaa9988776655');
  const fixture = await createChannelRoutingFixture();
  await secretService.setSecret({
    key: whatsappSecretKeys.accessToken,
    value: 'account-access-token-test',
    category: 'communications',
    environment: `whatsapp-channel:${fixture.accountChannelId}`,
  });
  const thread = await createOutboundThreadFixture({
    channelId: fixture.accountChannelId,
    waId: '5491100012222',
    cuentaId: fixture.accountId,
    barberiaId: fixture.barberiaId,
  });
  const previousFetch = globalThis.fetch;
  let calledUrl: string | null = null;

  globalThis.fetch = (async (input) => {
    calledUrl = String(input);
    return new Response(JSON.stringify({
      messages: [{ id: 'wamid.outbound-account-1' }],
      contacts: [{ wa_id: '5491100012222' }],
    }), { status: 200, headers: { 'Content-Type': 'application/json' } });
  }) as typeof globalThis.fetch;

  try {
    const result = await sendConversationTextMessage({
      channel: 'WHATSAPP',
      to: '5491100012222',
      text: 'Mensaje del salon',
      threadId: thread.id,
      metadata: { testCase: 'account_outbound' },
    });

    assert.equal(result.accepted, true);
    assert.equal(typeof calledUrl, 'string');
    assert.ok((calledUrl ?? '').includes(`/${fixture.accountPhoneNumberId}/messages`));
  } finally {
    globalThis.fetch = previousFetch;
    await cleanupChannelRoutingFixture(fixture);
  }
});

test('outbound desde thread ACCOUNT inactivo falla controladamente', async () => {
  restoreWhatsAppEnv();
  setWhatsAppEnv('33221100ffeeddccbbaa998877665544');
  const fixture = await createChannelRoutingFixture();
  await prisma.whatsAppChannel.update({
    where: { id: fixture.accountChannelId },
    data: { status: 'DESCONECTADO' },
  });
  const thread = await createOutboundThreadFixture({
    channelId: fixture.accountChannelId,
    waId: '5491100012223',
    cuentaId: fixture.accountId,
    barberiaId: fixture.barberiaId,
  });
  const previousFetch = globalThis.fetch;
  let fetchCalled = false;
  globalThis.fetch = (async () => {
    fetchCalled = true;
    throw new Error('fetch should not be called');
  }) as typeof globalThis.fetch;

  try {
    await assert.rejects(
      () => sendConversationTextMessage({
        channel: 'WHATSAPP',
        to: '5491100012223',
        text: 'Mensaje bloqueado',
        threadId: thread.id,
      }),
      /no está activo/i,
    );
    assert.equal(fetchCalled, false);
  } finally {
    globalThis.fetch = previousFetch;
    await cleanupChannelRoutingFixture(fixture);
  }
});

test('thread legacy sin whatsappChannelId mantiene comportamiento anterior', async () => {
  restoreWhatsAppEnv();
  setWhatsAppEnv('221100ffeeddccbbaa99887766554433');
  env.WHATSAPP_PHONE_NUMBER_ID = 'legacy-outbound-phone';
  const thread = await createOutboundThreadFixture({
    waId: '5491100012224',
  });
  const previousFetch = globalThis.fetch;
  let calledUrl: string | null = null;

  globalThis.fetch = (async (input) => {
    calledUrl = String(input);
    return new Response(JSON.stringify({
      messages: [{ id: 'wamid.outbound-legacy-1' }],
      contacts: [{ wa_id: '5491100012224' }],
    }), { status: 200, headers: { 'Content-Type': 'application/json' } });
  }) as typeof globalThis.fetch;

  try {
    const result = await sendConversationTextMessage({
      channel: 'WHATSAPP',
      to: '5491100012224',
      text: 'Mensaje legacy',
      threadId: thread.id,
    });

    assert.equal(result.accepted, true);
    assert.equal(typeof calledUrl, 'string');
    assert.ok((calledUrl ?? '').includes('/legacy-outbound-phone/messages'));

    const updatedThread = await prisma.conversationThread.findUniqueOrThrow({ where: { id: thread.id } });
    assert.equal(updatedThread.externalContactKey, `WHATSAPP:META_CLOUD:5491100012224`);
  } finally {
    globalThis.fetch = previousFetch;
  }
});

test('no se usa número institucional como fallback cuando el contexto exige ACCOUNT', async () => {
  restoreWhatsAppEnv();
  setWhatsAppEnv('1100ffeeddccbbaa9988776655443322');
  const fixture = await createChannelRoutingFixture();
  const thread = await createOutboundThreadFixture({
    channelId: fixture.platformChannelId,
    waId: '5491100012225',
  });
  const previousFetch = globalThis.fetch;
  let fetchCalled = false;
  globalThis.fetch = (async () => {
    fetchCalled = true;
    throw new Error('fetch should not be called');
  }) as typeof globalThis.fetch;

  try {
    await assert.rejects(
      () => sendConversationTextMessage({
        channel: 'WHATSAPP',
        to: '5491100012225',
        text: 'No deberia salir por BarberOS',
        threadId: thread.id,
        requiredOwnerType: 'ACCOUNT',
        recipientScope: 'CUSTOMER_FINAL',
        useCase: 'BOOKING',
      }),
      /requiere un canal ACCOUNT/i,
    );
    assert.equal(fetchCalled, false);
  } finally {
    globalThis.fetch = previousFetch;
    await cleanupChannelRoutingFixture(fixture);
  }
});

test('mensaje hola en PLATFORM devuelve menú institucional y no usa DEVOPS', async () => {
  setWhatsAppEnv('0099aabbccddeeff0011223344556677');
  const app = await buildServer();
  const fixture = await createChannelRoutingFixture();
  env.WHATSAPP_PHONE_NUMBER_ID = fixture.platformPhoneNumberId;
  const rawBody = buildInboundWhatsAppMessageRawBody({
    phoneNumberId: fixture.platformPhoneNumberId,
    waId: '5491100099991',
    messageId: 'wamid.bot-menu-1',
    text: 'hola',
  });
  const previousFetch = globalThis.fetch;
  let sentBody = '';

  globalThis.fetch = (async (_input, init) => {
    sentBody = String(init?.body ?? '');
    return new Response(JSON.stringify({
      messages: [{ id: 'wamid.bot-reply-menu-1' }],
      contacts: [{ wa_id: '5491100099991' }],
    }), { status: 200, headers: { 'Content-Type': 'application/json' } });
  }) as typeof globalThis.fetch;

  try {
    const response = await app.inject({
      method: 'POST',
      url: '/api/communications/whatsapp/webhook',
      headers: {
        'content-type': 'application/json',
        'x-hub-signature-256': signRawBody(rawBody, env.WHATSAPP_APP_SECRET!),
      },
      payload: rawBody,
    });

    assert.equal(response.statusCode, 200);
    assert.match(sentBody, /1\. Conocer BarberOS/);
    assert.match(sentBody, /6\. Hablar con humano/);

    const outbound = await prisma.conversationMessage.findFirstOrThrow({
      where: { externalMessageId: 'wamid.bot-reply-menu-1' },
    });
    assert.equal(outbound.actorKind, 'ADMINISTRATOR');
    assert.notEqual(outbound.actorKind, 'DEVOPS');
  } finally {
    globalThis.fetch = previousFetch;
    await cleanupChannelRoutingFixture(fixture);
    await app.close();
  }
});

test('opciones 1 a 6 en PLATFORM responden el árbol comercial y onboarding', async () => {
  setWhatsAppEnv('1199aabbccddeeff0011223344556677');
  const app = await buildServer();
  const fixture = await createChannelRoutingFixture();
  env.WHATSAPP_PHONE_NUMBER_ID = fixture.platformPhoneNumberId;
  const previousFetch = globalThis.fetch;
  const sentTexts: string[] = [];

  globalThis.fetch = (async (_input, init) => {
    const parsed = JSON.parse(String(init?.body ?? '{}')) as { text?: { body?: string } };
    sentTexts.push(parsed.text?.body ?? '');
    return new Response(JSON.stringify({
      messages: [{ id: `wamid.bot-option-${sentTexts.length}` }],
      contacts: [{ wa_id: '5491100099992' }],
    }), { status: 200, headers: { 'Content-Type': 'application/json' } });
  }) as typeof globalThis.fetch;

  try {
    const scenarios = [
      { text: '1', expected: /ayuda a peluquerías, barberías/i },
      { text: '2', expected: /nombre, el nombre del negocio, la ciudad y una franja horaria/i },
      { text: '3', expected: /barberos\.fashion\/\?code=LANDING30/i },
      { text: '4', expected: /correo de tu cuenta o en qué paso del onboarding/i },
      { text: '5', expected: /LANDING30/i },
      { text: '6', expected: /Una persona del equipo de BarberOS Fashion va a continuar/i },
    ];

    for (const [index, scenario] of scenarios.entries()) {
      const rawBody = buildInboundWhatsAppMessageRawBody({
        phoneNumberId: fixture.platformPhoneNumberId,
        waId: '5491100099992',
        messageId: `wamid.bot-scenario-${index + 1}`,
        text: scenario.text,
        timestamp: String(1717601100 + index),
      });

      const response = await app.inject({
        method: 'POST',
        url: '/api/communications/whatsapp/webhook',
        headers: {
          'content-type': 'application/json',
          'x-hub-signature-256': signRawBody(rawBody, env.WHATSAPP_APP_SECRET!),
        },
        payload: rawBody,
      });

      assert.equal(response.statusCode, 200);
      assert.match(sentTexts[index], scenario.expected);
    }
  } finally {
    globalThis.fetch = previousFetch;
    await cleanupChannelRoutingFixture(fixture);
    await app.close();
  }
});

test('mensaje de reserva en PLATFORM activa guardrail institucional', async () => {
  setWhatsAppEnv('2299aabbccddeeff0011223344556677');
  const app = await buildServer();
  const fixture = await createChannelRoutingFixture();
  env.WHATSAPP_PHONE_NUMBER_ID = fixture.platformPhoneNumberId;
  const rawBody = buildInboundWhatsAppMessageRawBody({
    phoneNumberId: fixture.platformPhoneNumberId,
    waId: '5491100099993',
    messageId: 'wamid.bot-guardrail-1',
    text: 'Quiero cancelar mi turno',
  });
  const previousFetch = globalThis.fetch;
  let sentBody = '';

  globalThis.fetch = (async (_input, init) => {
    sentBody = String(init?.body ?? '');
    return new Response(JSON.stringify({
      messages: [{ id: 'wamid.bot-guardrail-reply-1' }],
      contacts: [{ wa_id: '5491100099993' }],
    }), { status: 200, headers: { 'Content-Type': 'application/json' } });
  }) as typeof globalThis.fetch;

  try {
    const response = await app.inject({
      method: 'POST',
      url: '/api/communications/whatsapp/webhook',
      headers: {
        'content-type': 'application/json',
        'x-hub-signature-256': signRawBody(rawBody, env.WHATSAPP_APP_SECRET!),
      },
      payload: rawBody,
    });

    assert.equal(response.statusCode, 200);
    assert.match(sentBody, /Para modificar o consultar un turno tenés que comunicarte con el salón/i);

    const audit = await latestAudit('INSTITUTIONAL_WHATSAPP_BOT_GUARDRAIL');
    assert.ok(audit);
  } finally {
    globalThis.fetch = previousFetch;
    await cleanupChannelRoutingFixture(fixture);
    await app.close();
  }
});

test('mensaje en ACCOUNT no dispara el bot institucional', async () => {
  setWhatsAppEnv('3399aabbccddeeff0011223344556677');
  const app = await buildServer();
  const fixture = await createChannelRoutingFixture();
  const rawBody = buildInboundWhatsAppMessageRawBody({
    phoneNumberId: fixture.accountPhoneNumberId,
    waId: '5491100099994',
    messageId: 'wamid.bot-account-1',
    text: 'hola',
  });
  const previousFetch = globalThis.fetch;
  let fetchCalled = false;

  globalThis.fetch = (async () => {
    fetchCalled = true;
    throw new Error('fetch should not be called');
  }) as typeof globalThis.fetch;

  try {
    const response = await app.inject({
      method: 'POST',
      url: '/api/communications/whatsapp/webhook',
      headers: {
        'content-type': 'application/json',
        'x-hub-signature-256': signRawBody(rawBody, env.WHATSAPP_APP_SECRET!),
      },
      payload: rawBody,
    });

    assert.equal(response.statusCode, 200);
    assert.equal(fetchCalled, false);

    const outboundCount = await prisma.conversationMessage.count({
      where: {
        externalMessageId: {
          startsWith: 'wamid.bot-',
        },
        direction: 'OUTBOUND',
      },
    });
    assert.equal(outboundCount, 0);
  } finally {
    globalThis.fetch = previousFetch;
    await cleanupChannelRoutingFixture(fixture);
    await app.close();
  }
});

test('bot institucional respeta WHATSAPP_ENABLED=false y no envía respuesta real', async () => {
  setWhatsAppEnv('4499aabbccddeeff0011223344556677');
  env.WHATSAPP_ENABLED = false;
  const app = await buildServer();
  const fixture = await createChannelRoutingFixture();
  const rawBody = buildInboundWhatsAppMessageRawBody({
    phoneNumberId: fixture.platformPhoneNumberId,
    waId: '5491100099995',
    messageId: 'wamid.bot-disabled-1',
    text: 'hola',
  });
  const previousFetch = globalThis.fetch;
  let fetchCalled = false;

  globalThis.fetch = (async () => {
    fetchCalled = true;
    throw new Error('fetch should not be called');
  }) as typeof globalThis.fetch;

  try {
    const response = await app.inject({
      method: 'POST',
      url: '/api/communications/whatsapp/webhook',
      headers: {
        'content-type': 'application/json',
        'x-hub-signature-256': signRawBody(rawBody, env.WHATSAPP_APP_SECRET!),
      },
      payload: rawBody,
    });

    assert.equal(response.statusCode, 200);
    assert.equal(fetchCalled, false);

    const audit = await latestAudit('INSTITUTIONAL_WHATSAPP_BOT_SKIPPED');
    assert.ok(audit);
    assert.equal((audit.metadataJson as Record<string, unknown>).reason, 'WHATSAPP_DISABLED');
  } finally {
    globalThis.fetch = previousFetch;
    await cleanupChannelRoutingFixture(fixture);
    await app.close();
  }
});