import assert from 'node:assert/strict';
import test from 'node:test';
import { prisma } from '../lib/prisma';
import { env } from '../lib/env';
import { extractIncomingWahaEvents, recordIncomingWhatsAppWebhookEvent } from './conversation-engine.service';
import { resolveIncomingWhatsAppChannelByWahaSessionId } from './whatsapp-channel.service';

const originalWahaApiUrl = env.WAHA_API_URL;
const originalWhatsAppChannelDelegate = (prisma as unknown as { whatsAppChannel: unknown }).whatsAppChannel;
const originalCommunicationWebhookEventDelegate = (prisma as unknown as { communicationWebhookEvent: unknown }).communicationWebhookEvent;

function buildWahaMessagePayload(overrides: Record<string, unknown> = {}) {
  return {
    event: 'message',
    session: 'sesion-test',
    payload: {
      id: 'WAHA_MSG_001',
      from: '5491112345678@c.us',
      body: 'Hola, quiero reservar',
      fromMe: false,
      timestamp: 1700000000,
      ...overrides,
    },
  };
}

function buildIncomingWhatsAppEvent(overrides: Record<string, unknown> = {}) {
  return {
    kind: 'message' as const,
    eventType: 'MESSAGE_TEXT',
    externalId: 'WAHA_MSG_001',
    phoneNumberId: null,
    whatsappContactId: '5491112345678@c.us',
    waId: null,
    phoneNumber: '5491112345678',
    displayName: null,
    text: 'Hola',
    status: null,
    occurredAt: new Date(1700000000 * 1000),
    actorKind: 'CLIENTE' as const,
    rawPayload: { from: '5491112345678@c.us' },
    ...overrides,
  };
}

test.after(() => {
  (prisma as unknown as { whatsAppChannel: unknown }).whatsAppChannel = originalWhatsAppChannelDelegate;
  (prisma as unknown as { communicationWebhookEvent: unknown }).communicationWebhookEvent = originalCommunicationWebhookEventDelegate;
  env.WAHA_API_URL = originalWahaApiUrl;
});

test('extractIncomingWahaEvents: message fromMe=false normaliza a MESSAGE_TEXT con text, externalId y phoneNumber derivado', () => {
  const events = extractIncomingWahaEvents(buildWahaMessagePayload());

  assert.equal(events.length, 1);
  const event = events[0];
  assert.equal(event.kind, 'message');
  assert.equal(event.eventType, 'MESSAGE_TEXT');
  assert.equal(event.externalId, 'WAHA_MSG_001');
  assert.equal(event.text, 'Hola, quiero reservar');
  assert.equal(event.whatsappContactId, '5491112345678@c.us');
  assert.equal(event.phoneNumber, '5491112345678');
  assert.equal(event.actorKind, 'CLIENTE');
  assert.deepEqual(event.occurredAt, new Date(1700000000 * 1000));
});

test('extractIncomingWahaEvents: message fromMe=true sólo se dirige al reconciliador', () => {
  const events = extractIncomingWahaEvents(buildWahaMessagePayload({ fromMe: true }));

  assert.equal(events.length, 1);
  assert.equal(events[0]!.kind, 'status');
  assert.equal(events[0]!.eventType, 'WAHA_MESSAGE_ANY');
});

test('extractIncomingWahaEvents: message sin body se descarta (0 eventos)', () => {
  const events = extractIncomingWahaEvents(buildWahaMessagePayload({ body: '' }));

  assert.equal(events.length, 0);
});

test('extractIncomingWahaEvents: session.status se registra como evento status sin thread', () => {
  const events = extractIncomingWahaEvents({
    event: 'session.status',
    session: 'sesion-test',
    payload: {
      state: 'WORKING',
      timestamp: 1700000000,
    },
  });

  assert.equal(events.length, 1);
  const event = events[0];
  assert.equal(event.kind, 'status');
  assert.equal(event.eventType, 'WAHA_SESSION.STATUS');
  assert.equal(event.status, 'WORKING');
  assert.equal(event.externalId, null);
});

test('resolveIncomingWhatsAppChannelByWahaSessionId: sin canal lanza WHATSAPP_CHANNEL_NOT_FOUND', async () => {
  (prisma as unknown as { whatsAppChannel: unknown }).whatsAppChannel = {
    findFirst: async () => null,
  };

  await assert.rejects(
    resolveIncomingWhatsAppChannelByWahaSessionId('sesion-inexistente'),
    (error: unknown) => error instanceof Error && error.name === 'WHATSAPP_CHANNEL_NOT_FOUND',
  );
});

test('resolveIncomingWhatsAppChannelByWahaSessionId: canal no-WAHA lanza WHATSAPP_CHANNEL_WRONG_PROVIDER', async () => {
  (prisma as unknown as { whatsAppChannel: unknown }).whatsAppChannel = {
    findFirst: async () => ({ provider: 'META_CLOUD' }),
  };

  await assert.rejects(
    resolveIncomingWhatsAppChannelByWahaSessionId('sesion-meta'),
    (error: unknown) => error instanceof Error && error.name === 'WHATSAPP_CHANNEL_WRONG_PROVIDER',
  );
});

test('resolveIncomingWhatsAppChannelByWahaSessionId: sin WAHA_API_URL lanza WAHA_MISSING_CONFIGURATION', async () => {
  env.WAHA_API_URL = undefined;
  (prisma as unknown as { whatsAppChannel: unknown }).whatsAppChannel = {
    findFirst: async () => ({ provider: 'WAHA' }),
  };

  await assert.rejects(
    resolveIncomingWhatsAppChannelByWahaSessionId('sesion-waha'),
    (error: unknown) => error instanceof Error && error.name === 'WAHA_MISSING_CONFIGURATION',
  );
});

test('resolveIncomingWhatsAppChannelByWahaSessionId: canal WAHA válido devuelve ResolvedWhatsAppChannel', async () => {
  env.WAHA_API_URL = 'http://waha.local:3000';
  (prisma as unknown as { whatsAppChannel: unknown }).whatsAppChannel = {
    findFirst: async () => ({
      id: 'ch-1',
      ownerType: 'ACCOUNT',
      useCase: 'TENANT_BOOKING',
      provider: 'WAHA',
      status: 'CONECTADO',
      accountId: 'acc-1',
      barberiaId: 'bar-1',
      wabaId: null,
      phoneNumberId: null,
      displayPhoneNumber: '+54 9 291 5551234',
      verifiedName: null,
      connectedAt: new Date('2026-08-23T00:00:00.000Z'),
      disconnectedAt: null,
      webhookSubscribedAt: null,
      lastError: null,
      wahaSessionId: 'sesion-waha',
      wahaInstanceId: null,
      wahaSessionState: 'WORKING',
      metadataJson: null,
    }),
  };

  const channel = await resolveIncomingWhatsAppChannelByWahaSessionId('sesion-waha');

  assert.equal(channel.id, 'ch-1');
  assert.equal(channel.provider, 'WAHA');
  assert.equal(channel.source, 'database');
  assert.equal(channel.ownerType, 'ACCOUNT');
  assert.equal(channel.accountId, 'acc-1');
  assert.equal(channel.barberiaId, 'bar-1');
});

test('recordIncomingWhatsAppWebhookEvent con provider WAHA persiste provider correcto y dedupe con wahaSessionId', async () => {
  let capturedData: unknown = null;
  (prisma as unknown as { communicationWebhookEvent: unknown }).communicationWebhookEvent = {
    findFirst: async () => null,
    create: async ({ data }: { data: unknown }) => {
      capturedData = data;
      return { id: 'evt-waha-1' };
    },
  };

  const result = await recordIncomingWhatsAppWebhookEvent({
    event: buildIncomingWhatsAppEvent(),
    whatsappChannelId: 'ch-1',
    rawBodyFingerprint: 'fp-waha-1',
    provider: 'WAHA',
    wahaSessionId: 'sesion-test',
  });

  assert.equal(result.duplicate, false);
  assert.equal(result.recordId, 'evt-waha-1');
  assert.ok(result.dedupeKey.includes('sesion-test'));

  const data = capturedData as {
    provider: string;
    dedupeKey: string;
    providerEventId: string;
    channel: string;
    whatsappChannelId: string;
  };
  assert.equal(data.provider, 'WAHA');
  assert.equal(data.providerEventId, 'WAHA_MSG_001');
  assert.equal(data.channel, 'WHATSAPP');
  assert.equal(data.whatsappChannelId, 'ch-1');
});
