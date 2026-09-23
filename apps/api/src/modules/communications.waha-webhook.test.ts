import assert from 'node:assert/strict';
import test from 'node:test';
import { buildServer } from '../server';
import { env } from '../lib/env';
import { prisma } from '../lib/prisma';

const originalWahaApiKey = env.WAHA_API_KEY;
const originalWahaApiUrl = env.WAHA_API_URL;

function buildWahaWebhookPayload(input: { session: string; from: string; body: string }) {
  return JSON.stringify({
    event: 'message',
    session: input.session,
    payload: {
      id: `waha-msg-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      from: input.from,
      body: input.body,
      fromMe: false,
      timestamp: Math.floor(Date.now() / 1000),
    },
  });
}

async function cleanupChannel(channelId: string) {
  await prisma.communicationWebhookEvent.deleteMany({ where: { whatsappChannelId: channelId } });
  await prisma.conversationMessage.deleteMany({ where: { thread: { whatsappChannelId: channelId } } });
  await prisma.conversationThread.deleteMany({ where: { whatsappChannelId: channelId } });
  await prisma.whatsAppChannel.deleteMany({ where: { id: channelId } });
  await prisma.systemSetting.deleteMany({
    where: { key: { startsWith: 'communications.whatsapp.waha.webhook.delivery.' } },
  });
}

function buildWahaStatusPayload(session: string, state: string) {
  return JSON.stringify({
    event: 'session.status',
    session,
    payload: {
      state,
      timestamp: Math.floor(Date.now() / 1000),
    },
  });
}

test.after(async () => {
  env.WAHA_API_KEY = originalWahaApiKey;
  env.WAHA_API_URL = originalWahaApiUrl;
  await prisma.$disconnect();
});

test('POST /api/communications/waha/webhook: sin WAHA_API_KEY devuelve 503', async () => {
  const app = await buildServer();
  env.WAHA_API_KEY = undefined;

  try {
    const response = await app.inject({
      method: 'POST',
      url: '/api/communications/waha/webhook',
      headers: {
        'content-type': 'application/json',
        'x-api-key': 'cualquier-cosa',
      },
      payload: buildWahaWebhookPayload({
        session: 'sesion-503',
        from: '5491112345678@c.us',
        body: 'Hola',
      }),
    });

    assert.equal(response.statusCode, 503);
    assert.equal(response.json().code, 'WAHA_MISSING_CONFIGURATION');
  } finally {
    env.WAHA_API_KEY = originalWahaApiKey;
    await app.close();
  }
});

test('POST /api/communications/waha/webhook: header X-Api-Key ausente devuelve 401', async () => {
  const app = await buildServer();
  env.WAHA_API_KEY = 'test-waha-key-absent';

  try {
    const response = await app.inject({
      method: 'POST',
      url: '/api/communications/waha/webhook',
      headers: { 'content-type': 'application/json' },
      payload: buildWahaWebhookPayload({
        session: 'sesion-401a',
        from: '5491112345678@c.us',
        body: 'Hola',
      }),
    });

    assert.equal(response.statusCode, 401);
    assert.equal(response.json().error, 'WAHA_WEBHOOK_UNAUTHORIZED');
  } finally {
    env.WAHA_API_KEY = originalWahaApiKey;
    await app.close();
  }
});

test('POST /api/communications/waha/webhook: header X-Api-Key incorrecto devuelve 401', async () => {
  const app = await buildServer();
  env.WAHA_API_KEY = 'test-waha-key-wrong';

  try {
    const response = await app.inject({
      method: 'POST',
      url: '/api/communications/waha/webhook',
      headers: {
        'content-type': 'application/json',
        'x-api-key': 'otra-clave',
      },
      payload: buildWahaWebhookPayload({
        session: 'sesion-401b',
        from: '5491112345678@c.us',
        body: 'Hola',
      }),
    });

    assert.equal(response.statusCode, 401);
    assert.equal(response.json().error, 'WAHA_WEBHOOK_UNAUTHORIZED');
  } finally {
    env.WAHA_API_KEY = originalWahaApiKey;
    await app.close();
  }
});

test('POST /api/communications/waha/webhook: session.status se registra como evento sin crear thread', async () => {
  const app = await buildServer();
  env.WAHA_API_KEY = 'test-waha-key-status';
  env.WAHA_API_URL = 'http://waha.local:3000';
  const sessionId = `sesion-status-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

  try {
    const response = await app.inject({
      method: 'POST',
      url: '/api/communications/waha/webhook',
      headers: {
        'content-type': 'application/json',
        'x-api-key': 'test-waha-key-status',
      },
      payload: buildWahaStatusPayload(sessionId, 'WORKING'),
    });

    assert.equal(response.statusCode, 200);
    assert.equal(response.json().received, true);
    assert.equal(response.json().eventCount, 1);

    const statusEvent = await prisma.communicationWebhookEvent.findFirst({
      where: { provider: 'WAHA', eventType: 'WAHA_SESSION.STATUS' },
    });
    assert.ok(statusEvent, 'el evento session.status debería persistirse');
    const statusPayload = statusEvent.payloadJson as Record<string, unknown> | null;
    assert.equal(statusPayload?.status, 'WORKING');

    const threadForSession = await prisma.conversationThread.findFirst({
      where: { provider: 'WAHA' },
    });
    assert.equal(threadForSession, null, 'session.status no debería crear thread');
  } finally {
    env.WAHA_API_KEY = originalWahaApiKey;
    env.WAHA_API_URL = originalWahaApiUrl;
    await prisma.communicationWebhookEvent.deleteMany({
      where: { eventType: 'WAHA_SESSION.STATUS' },
    });
    await prisma.systemSetting.deleteMany({
      where: { key: { startsWith: 'communications.whatsapp.waha.webhook.delivery.' } },
    });
    await app.close();
  }
});

test('POST /api/communications/waha/webhook: session.status WORKING actualiza el canal a CONECTADO sin crear thread', async () => {
  const app = await buildServer();
  env.WAHA_API_KEY = 'test-waha-key-status-update';
  env.WAHA_API_URL = 'http://waha.local:3000';
  const sessionId = `sesion-status-work-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const channel = await prisma.whatsAppChannel.create({
    data: {
      ownerType: 'ACCOUNT',
      useCase: 'TENANT_BOOKING',
      provider: 'WAHA',
      status: 'NO_CONECTADO',
      wahaSessionId: sessionId,
    },
  });

  try {
    const response = await app.inject({
      method: 'POST',
      url: '/api/communications/waha/webhook',
      headers: {
        'content-type': 'application/json',
        'x-api-key': 'test-waha-key-status-update',
      },
      payload: buildWahaStatusPayload(sessionId, 'WORKING'),
    });

    assert.equal(response.statusCode, 200);
    assert.equal(response.json().eventCount, 1);

    const persisted = await prisma.whatsAppChannel.findUnique({ where: { id: channel.id } });
    assert.equal(persisted?.status, 'CONECTADO');
    assert.equal(persisted?.wahaSessionState, 'WORKING');
    assert.ok(persisted?.connectedAt, 'debería setear connectedAt al pasar a WORKING');

    const threadForSession = await prisma.conversationThread.findFirst({
      where: { provider: 'WAHA' },
    });
    assert.equal(threadForSession, null, 'session.status no debería crear thread');
  } finally {
    env.WAHA_API_KEY = originalWahaApiKey;
    env.WAHA_API_URL = originalWahaApiUrl;
    await cleanupChannel(channel.id);
    await app.close();
  }
});

test('POST /api/communications/waha/webhook: session.status STOPPED actualiza el canal a DESCONECTADO sin crear thread', async () => {
  const app = await buildServer();
  env.WAHA_API_KEY = 'test-waha-key-status-stop';
  env.WAHA_API_URL = 'http://waha.local:3000';
  const sessionId = `sesion-status-stop-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const channel = await prisma.whatsAppChannel.create({
    data: {
      ownerType: 'ACCOUNT',
      useCase: 'TENANT_BOOKING',
      provider: 'WAHA',
      status: 'CONECTADO',
      connectedAt: new Date(),
      wahaSessionId: sessionId,
    },
  });

  try {
    const response = await app.inject({
      method: 'POST',
      url: '/api/communications/waha/webhook',
      headers: {
        'content-type': 'application/json',
        'x-api-key': 'test-waha-key-status-stop',
      },
      payload: buildWahaStatusPayload(sessionId, 'STOPPED'),
    });

    assert.equal(response.statusCode, 200);
    assert.equal(response.json().eventCount, 1);

    const persisted = await prisma.whatsAppChannel.findUnique({ where: { id: channel.id } });
    assert.equal(persisted?.status, 'DESCONECTADO');
    assert.equal(persisted?.wahaSessionState, 'STOPPED');
    assert.ok(persisted?.disconnectedAt, 'debería setear disconnectedAt al pasar a STOPPED');
  } finally {
    env.WAHA_API_KEY = originalWahaApiKey;
    env.WAHA_API_URL = originalWahaApiUrl;
    await cleanupChannel(channel.id);
    await app.close();
  }
});

test('POST /api/communications/waha/webhook: X-Api-Key válido ingesta mensaje WAHA y responde 200', async () => {
  const app = await buildServer();
  env.WAHA_API_KEY = 'test-waha-key-valid';
  env.WAHA_API_URL = 'http://waha.local:3000';

  const sessionId = `sesion-200-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const channel = await prisma.whatsAppChannel.create({
    data: {
      ownerType: 'ACCOUNT',
      useCase: 'TENANT_BOOKING',
      provider: 'WAHA',
      status: 'CONECTADO',
      phoneNumberId: `phone-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      wahaSessionId: sessionId,
    },
  });

  const body = 'Hola, quiero turno';
  const rawBody = buildWahaWebhookPayload({ session: sessionId, from: '5491112345678@c.us', body });
  const externalMessageId = (JSON.parse(rawBody) as { payload: { id: string } }).payload.id;

  try {
    const response = await app.inject({
      method: 'POST',
      url: '/api/communications/waha/webhook',
      headers: {
        'content-type': 'application/json',
        'x-api-key': 'test-waha-key-valid',
      },
      payload: rawBody,
    });

    assert.equal(response.statusCode, 200);
    assert.equal(response.json().received, true);
    assert.equal(response.json().eventCount, 1);

    const persistedMessage = await prisma.conversationMessage.findFirst({
      where: { provider: 'WAHA', textBody: body, thread: { whatsappChannelId: channel.id } },
    });
    assert.ok(persistedMessage, 'el mensaje entrante debería persistirse con provider WAHA');
    assert.equal(persistedMessage.provider, 'WAHA');
    assert.equal(persistedMessage.direction, 'INBOUND');

    const thread = await prisma.conversationThread.findUnique({
      where: { id: persistedMessage.threadId },
    });
    assert.ok(thread);
    assert.equal(thread.provider, 'WAHA');
    assert.equal(thread.whatsappChannelId, channel.id);

    const webhookEvents = await prisma.communicationWebhookEvent.findMany({
      where: { provider: 'WAHA', eventType: 'MESSAGE_TEXT', whatsappChannelId: channel.id, providerEventId: externalMessageId },
    });
    assert.equal(webhookEvents.length, 1, 'debería persistirse exactamente el evento de esta petición');
    const webhookEvent = webhookEvents[0];
    assert.ok(webhookEvent, 'el evento de webhook debería persistirse con provider WAHA');
    assert.equal(webhookEvent.provider, 'WAHA');
    assert.equal(webhookEvent.whatsappChannelId, channel.id);
    assert.equal(webhookEvent.processingStatus, 'PROCESSED');
  } finally {
    env.WAHA_API_KEY = originalWahaApiKey;
    env.WAHA_API_URL = originalWahaApiUrl;
    await cleanupChannel(channel.id);
    await app.close();
  }
});

test('POST /api/communications/waha/webhook: HMAC válido es obligatorio cuando está configurado', async () => {
  const app = await buildServer();
  const originalHmac = process.env.WHATSAPP_HOOK_HMAC_KEY;
  env.WAHA_API_KEY = 'legacy-key-that-must-not-bypass-hmac';
  process.env.WHATSAPP_HOOK_HMAC_KEY = 'waha-webhook-hmac-test';
  const payload = buildWahaStatusPayload(`sesion-hmac-${Date.now()}`, 'WORKING');
  const crypto = await import('node:crypto');
  const hmac = crypto.createHmac('sha256', process.env.WHATSAPP_HOOK_HMAC_KEY).update(payload).digest('hex');
  try {
    const accepted = await app.inject({ method: 'POST', url: '/api/communications/waha/webhook', headers: { 'content-type': 'application/json', 'x-webhook-hmac': `sha256=${hmac}` }, payload });
    assert.equal(accepted.statusCode, 200);
    const rejected = await app.inject({ method: 'POST', url: '/api/communications/waha/webhook', headers: { 'content-type': 'application/json', 'x-api-key': env.WAHA_API_KEY!, 'x-webhook-hmac': 'sha256=00' }, payload });
    assert.equal(rejected.statusCode, 401, 'X-Api-Key no debe hacer fallback si HMAC está configurado');
    const malformed = await app.inject({ method: 'POST', url: '/api/communications/waha/webhook', headers: { 'content-type': 'application/json', 'x-webhook-hmac': `${hmac}not-hex`, 'x-api-key': env.WAHA_API_KEY }, payload });
    assert.equal(malformed.statusCode, 401, 'una firma válida con sufijo malformado debe rechazarse');
  } finally {
    if (originalHmac === undefined) delete process.env.WHATSAPP_HOOK_HMAC_KEY;
    else process.env.WHATSAPP_HOOK_HMAC_KEY = originalHmac;
    env.WAHA_API_KEY = originalWahaApiKey;
    await prisma.communicationWebhookEvent.deleteMany({ where: { provider: 'WAHA' } });
    await app.close();
  }
});

test('POST /api/communications/waha/webhook: fromMe no crea entrada del asistente', async () => {
  const app = await buildServer();
  env.WAHA_API_KEY = 'test-waha-from-me';
  const sessionId = `sesion-from-me-${Date.now()}`;
  const payload = JSON.stringify({ event: 'message', session: sessionId, payload: { id: `outbound-${Date.now()}`, from: '5491112345678@c.us', to: '5491112345678@c.us', body: 'respuesta saliente', fromMe: true, timestamp: Math.floor(Date.now() / 1000) } });
  try {
    const response = await app.inject({ method: 'POST', url: '/api/communications/waha/webhook', headers: { 'content-type': 'application/json', 'x-api-key': env.WAHA_API_KEY! }, payload });
    assert.equal(response.statusCode, 200);
    assert.equal(await prisma.conversationMessage.count({ where: { provider: 'WAHA', direction: 'INBOUND', textBody: 'respuesta saliente' } }), 0);
  } finally {
    env.WAHA_API_KEY = originalWahaApiKey;
    await prisma.communicationWebhookEvent.deleteMany({ where: { provider: 'WAHA' } });
    await app.close();
  }
});
