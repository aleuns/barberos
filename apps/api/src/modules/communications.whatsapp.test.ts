import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import test from 'node:test';
import bcrypt from 'bcryptjs';
import { buildServer } from '../server';
import { prisma } from '../lib/prisma';
import { env } from '../lib/env';
import { sendWhatsAppTestMessage, whatsappSecretKeys, whatsappSettingKeys } from '../services/whatsapp-config.service';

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
      requestedStartsAt: new Date('2026-07-20T15:00:00.000Z'),
      requestedEndsAt: new Date('2026-07-20T15:30:00.000Z'),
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