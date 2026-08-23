import assert from 'node:assert/strict';
import test from 'node:test';
import { listCommunicationProviders, resolveCommunicationProvider, toWahaChatId } from './communication-providers.service';

const originalFetch = globalThis.fetch;

test.after(() => {
  globalThis.fetch = originalFetch;
});

test('resolveCommunicationProvider WHATSAPP:WAHA returns the WAHA provider', () => {
  const provider = resolveCommunicationProvider({
    channel: 'WHATSAPP',
    provider: 'WAHA',
  });

  assert.equal(provider.channel, 'WHATSAPP');
  assert.equal(provider.provider, 'WAHA');
});

test('resolveCommunicationProvider WHATSAPP default still resolves to META_CLOUD', () => {
  const provider = resolveCommunicationProvider({
    channel: 'WHATSAPP',
    provider: null,
  });

  assert.equal(provider.provider, 'META_CLOUD');
});

test('resolveCommunicationProvider throws for an unknown provider', () => {
  assert.throws(
    () => resolveCommunicationProvider({
      channel: 'WHATSAPP',
      provider: 'UNKNOWN' as never,
    }),
    /No existe provider registrado para WHATSAPP:UNKNOWN/,
  );
});

test('toWahaChatId deriva un chatId E.164 con @c.us', () => {
  assert.equal(toWahaChatId('+54 9 11 1234-5678'), '5491112345678@c.us');
});

test('toWahaChatId conserva sufijos @c.us y @g.us', () => {
  assert.equal(toWahaChatId('5491112345678@c.us'), '5491112345678@c.us');
  assert.equal(toWahaChatId('1234567890@g.us'), '1234567890@g.us');
});

test('wahaProvider.sendTextMessage sin wahaRuntimeOverride lanza WAHA_MISSING_CONFIGURATION', async () => {
  const provider = resolveCommunicationProvider({
    channel: 'WHATSAPP',
    provider: 'WAHA',
  });

  await assert.rejects(
    provider.sendTextMessage({
      channel: 'WHATSAPP',
      provider: 'WAHA',
      to: '+54 9 11 1234-5678',
      text: 'Hola',
    }),
    (error: unknown) => error instanceof Error && error.name === 'WAHA_MISSING_CONFIGURATION',
  );
});

test('wahaProvider.sendTextMessage envía POST /api/sendText con override y X-Api-Key', async () => {
  const fetchCalls: Array<{ url: string; init?: RequestInit }> = [];

  globalThis.fetch = async (input, init) => {
    fetchCalls.push({ url: String(input), init });
    return new Response(JSON.stringify({
      id: 'waha-msg-1',
      key: { remoteJid: '5491112345678@c.us' },
    }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  };

  const provider = resolveCommunicationProvider({
    channel: 'WHATSAPP',
    provider: 'WAHA',
  });

  const result = await provider.sendTextMessage({
    channel: 'WHATSAPP',
    provider: 'WAHA',
    to: '+54 9 11 1234-5678',
    text: 'Hola',
    wahaRuntimeOverride: {
      sessionId: 'sesion-1',
      apiUrl: 'http://waha.local:3000',
      apiKey: 'waha-key',
    },
  });

  assert.equal(fetchCalls.length, 1);
  assert.equal(fetchCalls[0]?.url, 'http://waha.local:3000/api/sendText');
  assert.equal(fetchCalls[0]?.init?.method, 'POST');

  const headers = fetchCalls[0]?.init?.headers as Record<string, string>;
  assert.equal(headers['Content-Type'], 'application/json');
  assert.equal(headers['X-Api-Key'], 'waha-key');

  const parsedBody = JSON.parse(String(fetchCalls[0]?.init?.body));
  assert.deepEqual(parsedBody, {
    session: 'sesion-1',
    chatId: '5491112345678@c.us',
    text: 'Hola',
  });

  assert.deepEqual(result, {
    channel: 'WHATSAPP',
    provider: 'WAHA',
    accepted: true,
    externalMessageId: 'waha-msg-1',
    externalRecipientId: '5491112345678@c.us',
  });
});

test('wahaProvider.sendTextMessage omite X-Api-Key y usa fallbacks id/message id', async () => {
  let capturedInit: RequestInit | undefined;

  globalThis.fetch = async (_input, init) => {
    capturedInit = init;
    return new Response(JSON.stringify({
      message: { id: 'waha-msg-2' },
    }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  };

  const provider = resolveCommunicationProvider({
    channel: 'WHATSAPP',
    provider: 'WAHA',
  });

  const result = await provider.sendTextMessage({
    channel: 'WHATSAPP',
    provider: 'WAHA',
    to: '+54 9 11 1234-5678',
    text: 'Hola',
    wahaRuntimeOverride: {
      sessionId: 'sesion-1',
      apiUrl: 'http://waha.local:3000',
      apiKey: null,
    },
  });

  const headers = capturedInit?.headers as Record<string, string>;
  assert.equal(headers['X-Api-Key'], undefined);
  assert.equal(result.externalMessageId, 'waha-msg-2');
  assert.equal(result.externalRecipientId, '5491112345678@c.us');
});

test('wahaProvider.sendTextMessage con respuesta no-OK lanza WAHA_SEND_FAILED', async () => {
  globalThis.fetch = async () => {
    return new Response(JSON.stringify({ message: 'Sesión no encontrada' }), {
      status: 404,
      headers: { 'Content-Type': 'application/json' },
    });
  };

  const provider = resolveCommunicationProvider({
    channel: 'WHATSAPP',
    provider: 'WAHA',
  });

  await assert.rejects(
    provider.sendTextMessage({
      channel: 'WHATSAPP',
      provider: 'WAHA',
      to: '+54 9 11 1234-5678',
      text: 'Hola',
      wahaRuntimeOverride: {
        sessionId: 'sesion-1',
        apiUrl: 'http://waha.local:3000',
        apiKey: 'waha-key',
      },
    }),
    (error: unknown) => error instanceof Error && error.name === 'WAHA_SEND_FAILED',
  );
});

test('listCommunicationProviders includes WAHA and META_CLOUD', () => {
  const providers = listCommunicationProviders();
  const entries = providers.map((entry) => entry.provider);

  assert.ok(entries.includes('WAHA'));
  assert.ok(entries.includes('META_CLOUD'));
});
