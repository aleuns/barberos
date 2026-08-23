import assert from 'node:assert/strict';
import test from 'node:test';
import { prisma } from '../lib/prisma';
import { env } from '../lib/env';
import { getWahaSessionQr, getWahaSessionState, startWahaSession, stopWahaSession } from './waha-session.service';

const originalWahaApiUrl = env.WAHA_API_URL;
const originalWahaApiKey = env.WAHA_API_KEY;
const originalFetch = globalThis.fetch;
const originalWhatsAppChannelDelegate = (prisma as unknown as { whatsAppChannel: unknown }).whatsAppChannel;
const originalTechnicalAuditLogDelegate = (prisma as unknown as { technicalAuditLog: unknown }).technicalAuditLog;

let capturedUrl: string | null = null;
let capturedInit: RequestInit | null = null;
let capturedUpdateData: Record<string, unknown> | null = null;
let capturedAudit: Record<string, unknown> | null = null;

function buildChannelRecord(overrides: Record<string, unknown> = {}) {
  return {
    id: 'ch-1',
    ownerType: 'ACCOUNT',
    useCase: 'TENANT_BOOKING',
    provider: 'WAHA',
    status: 'NO_CONECTADO',
    accountId: 'acc-1',
    barberiaId: 'bar-1',
    wabaId: null,
    phoneNumberId: null,
    displayPhoneNumber: '+54 9 291 5551234',
    verifiedName: null,
    connectedAt: null,
    disconnectedAt: null,
    webhookSubscribedAt: null,
    lastError: null,
    wahaSessionId: 'sesion-waha',
    wahaInstanceId: null,
    wahaSessionState: null,
    metadataJson: null,
    createdAt: new Date(),
    updatedAt: new Date(),
    ...overrides,
  };
}

function mockChannelDelegate(overrides: Record<string, unknown> = {}) {
  (prisma as unknown as { whatsAppChannel: unknown }).whatsAppChannel = {
    findUnique: async () => buildChannelRecord(overrides),
    update: async ({ data }: { data: Record<string, unknown> }) => {
      capturedUpdateData = data;
      return { ...buildChannelRecord(overrides), ...data };
    },
  };
}

function mockAuditDelegate() {
  (prisma as unknown as { technicalAuditLog: unknown }).technicalAuditLog = {
    create: async ({ data }: { data: Record<string, unknown> }) => {
      capturedAudit = data;
      return { id: 'audit-1' };
    },
  };
}

function resetCaptures() {
  capturedUrl = null;
  capturedInit = null;
  capturedUpdateData = null;
  capturedAudit = null;
}

function mockFetchJson(payload: unknown, status = 200) {
  globalThis.fetch = (async () => new Response(JSON.stringify(payload), {
    status,
    headers: { 'content-type': 'application/json' },
  })) as typeof fetch;
}

test.after(() => {
  globalThis.fetch = originalFetch;
  env.WAHA_API_URL = originalWahaApiUrl;
  env.WAHA_API_KEY = originalWahaApiKey;
  (prisma as unknown as { whatsAppChannel: unknown }).whatsAppChannel = originalWhatsAppChannelDelegate;
  (prisma as unknown as { technicalAuditLog: unknown }).technicalAuditLog = originalTechnicalAuditLogDelegate;
});

test('startWahaSession: canal WAHA con sesión llama POST /api/sessions/start y persiste estado + audit', async () => {
  env.WAHA_API_URL = 'http://waha.local:3000';
  env.WAHA_API_KEY = 'test-key';
  resetCaptures();
  globalThis.fetch = (async (url: RequestInfo | URL, init?: RequestInit) => {
    capturedUrl = String(url);
    capturedInit = init ?? null;
    return new Response(JSON.stringify({ status: 'STARTING', id: 'inst-1' }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    });
  }) as typeof fetch;
  mockChannelDelegate();
  mockAuditDelegate();

  const result = await startWahaSession({ channelId: 'ch-1', requestedByUserId: 'user-1' });

  assert.equal(capturedUrl, 'http://waha.local:3000/api/sessions/start');
  assert.equal(capturedInit?.method, 'POST');
  assert.deepEqual(JSON.parse(capturedInit?.body as string), { name: 'sesion-waha', config: {} });
  assert.equal((capturedInit?.headers as Record<string, string>)['X-Api-Key'], 'test-key');
  assert.equal(capturedUpdateData?.wahaSessionState, 'STARTING');
  assert.equal(capturedUpdateData?.wahaInstanceId, 'inst-1');
  assert.equal(capturedAudit?.action, 'WAHA_SESSION_STARTED');
  assert.equal(result.session.state, 'STARTING');
  assert.equal(result.session.name, 'sesion-waha');
});

test('startWahaSession: cuando WAHA reporta WORKING transiciona status a CONECTADO y setea connectedAt', async () => {
  env.WAHA_API_URL = 'http://waha.local:3000';
  resetCaptures();
  mockFetchJson({ status: 'WORKING', id: 'inst-2' });
  mockChannelDelegate({ connectedAt: null });
  mockAuditDelegate();

  await startWahaSession({ channelId: 'ch-1', requestedByUserId: 'user-1' });

  assert.equal(capturedUpdateData?.status, 'CONECTADO');
  assert.equal(capturedUpdateData?.wahaSessionState, 'WORKING');
  assert.ok(capturedUpdateData?.connectedAt instanceof Date);
  assert.equal(capturedUpdateData?.disconnectedAt, null);
});

test('startWahaSession: sin WAHA_API_URL lanza WAHA_MISSING_CONFIGURATION', async () => {
  env.WAHA_API_URL = undefined;
  env.WAHA_API_KEY = undefined;

  await assert.rejects(
    startWahaSession({ channelId: 'ch-1', requestedByUserId: 'user-1' }),
    (error: unknown) => error instanceof Error && error.name === 'WAHA_MISSING_CONFIGURATION',
  );
});

test('startWahaSession: canal no-WAHA lanza WHATSAPP_CHANNEL_WRONG_PROVIDER', async () => {
  env.WAHA_API_URL = 'http://waha.local:3000';
  mockChannelDelegate({ provider: 'META_CLOUD' });

  await assert.rejects(
    startWahaSession({ channelId: 'ch-1', requestedByUserId: 'user-1' }),
    (error: unknown) => error instanceof Error && error.name === 'WHATSAPP_CHANNEL_WRONG_PROVIDER',
  );
});

test('startWahaSession: canal inexistente lanza WHATSAPP_CHANNEL_NOT_FOUND', async () => {
  env.WAHA_API_URL = 'http://waha.local:3000';
  (prisma as unknown as { whatsAppChannel: unknown }).whatsAppChannel = {
    findUnique: async () => null,
  };

  await assert.rejects(
    startWahaSession({ channelId: 'ch-missing', requestedByUserId: 'user-1' }),
    (error: unknown) => error instanceof Error && error.name === 'WHATSAPP_CHANNEL_NOT_FOUND',
  );
});

test('startWahaSession: WAHA responde error → WAHA_SESSION_START_FAILED', async () => {
  env.WAHA_API_URL = 'http://waha.local:3000';
  mockFetchJson({ message: 'boom' }, 500);
  mockChannelDelegate();

  await assert.rejects(
    startWahaSession({ channelId: 'ch-1', requestedByUserId: 'user-1' }),
    (error: unknown) => error instanceof Error && error.name === 'WAHA_SESSION_START_FAILED',
  );
});

test('getWahaSessionQr: normaliza QR en data URL base64 desde JSON sin persistir', async () => {
  env.WAHA_API_URL = 'http://waha.local:3000';
  resetCaptures();
  globalThis.fetch = (async (url: RequestInfo | URL) => {
    capturedUrl = String(url);
    return new Response(JSON.stringify({ qr: 'data:image/png;base64,QUJD' }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    });
  }) as typeof fetch;
  mockChannelDelegate();

  const result = await getWahaSessionQr({ channelId: 'ch-1' });

  assert.equal(capturedUrl, 'http://waha.local:3000/api/sessions/sesion-waha/qr');
  assert.equal(result.qrDataUrl, 'data:image/png;base64,QUJD');
  assert.equal(result.session, 'sesion-waha');
});

test('getWahaSessionQr: respuesta binaria PNG se convierte a data URL', async () => {
  env.WAHA_API_URL = 'http://waha.local:3000';
  const pngBytes = Buffer.from([0x89, 0x50, 0x4e, 0x47]);
  globalThis.fetch = (async () => new Response(pngBytes, {
    status: 200,
    headers: { 'content-type': 'image/png' },
  })) as typeof fetch;
  mockChannelDelegate();

  const result = await getWahaSessionQr({ channelId: 'ch-1' });

  assert.equal(result.qrDataUrl, `data:image/png;base64,${pngBytes.toString('base64')}`);
});

test('getWahaSessionQr: WAHA responde error → WAHA_SESSION_STATE_FAILED', async () => {
  env.WAHA_API_URL = 'http://waha.local:3000';
  mockFetchJson({ message: 'nope' }, 404);
  mockChannelDelegate();

  await assert.rejects(
    getWahaSessionQr({ channelId: 'ch-1' }),
    (error: unknown) => error instanceof Error && error.name === 'WAHA_SESSION_STATE_FAILED',
  );
});

test('getWahaSessionState: normaliza estado con instanceId y me/phone', async () => {
  env.WAHA_API_URL = 'http://waha.local:3000';
  resetCaptures();
  globalThis.fetch = (async (url: RequestInfo | URL) => {
    capturedUrl = String(url);
    return new Response(JSON.stringify({ id: 'inst-1', status: 'WORKING', me: { id: '5491112345678', name: 'Barber' } }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    });
  }) as typeof fetch;
  mockChannelDelegate();

  const state = await getWahaSessionState({ channelId: 'ch-1' });

  assert.equal(capturedUrl, 'http://waha.local:3000/api/sessions/sesion-waha');
  assert.equal(state.status, 'WORKING');
  assert.equal(state.instanceId, 'inst-1');
  assert.equal(state.phone, '5491112345678');
  assert.deepEqual(state.me, { id: '5491112345678', name: 'Barber' });
});

test('getWahaSessionState: WAHA responde error → WAHA_SESSION_STATE_FAILED', async () => {
  env.WAHA_API_URL = 'http://waha.local:3000';
  mockFetchJson({ message: 'nope' }, 500);
  mockChannelDelegate();

  await assert.rejects(
    getWahaSessionState({ channelId: 'ch-1' }),
    (error: unknown) => error instanceof Error && error.name === 'WAHA_SESSION_STATE_FAILED',
  );
});

test('stopWahaSession: llama POST stop y actualiza canal a DESCONECTADO con wahaSessionState STOPPED', async () => {
  env.WAHA_API_URL = 'http://waha.local:3000';
  resetCaptures();
  globalThis.fetch = (async (url: RequestInfo | URL, init?: RequestInit) => {
    capturedUrl = String(url);
    capturedInit = init ?? null;
    return new Response('ok', { status: 200 });
  }) as typeof fetch;
  mockChannelDelegate();
  mockAuditDelegate();

  const result = await stopWahaSession({ channelId: 'ch-1', requestedByUserId: 'user-1' });

  assert.equal(capturedUrl, 'http://waha.local:3000/api/sessions/sesion-waha/stop');
  assert.equal(capturedInit?.method, 'POST');
  assert.equal(capturedUpdateData?.wahaSessionState, 'STOPPED');
  assert.equal(capturedUpdateData?.status, 'DESCONECTADO');
  assert.ok(capturedUpdateData?.disconnectedAt instanceof Date);
  assert.equal(capturedAudit?.action, 'WAHA_SESSION_STOPPED');
  assert.equal(result.session.state, 'STOPPED');
});

test('stopWahaSession: WAHA responde error → WAHA_SESSION_STOP_FAILED', async () => {
  env.WAHA_API_URL = 'http://waha.local:3000';
  mockFetchJson({ message: 'boom' }, 500);
  mockChannelDelegate();

  await assert.rejects(
    stopWahaSession({ channelId: 'ch-1', requestedByUserId: 'user-1' }),
    (error: unknown) => error instanceof Error && error.name === 'WAHA_SESSION_STOP_FAILED',
  );
});
