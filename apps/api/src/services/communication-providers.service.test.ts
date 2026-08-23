import assert from 'node:assert/strict';
import test from 'node:test';
import { listCommunicationProviders, resolveCommunicationProvider } from './communication-providers.service';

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

test('wahaProvider.sendTextMessage lanza WAHA_NOT_IMPLEMENTED (envío real en WAHA-002)', async () => {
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
    (error: unknown) => error instanceof Error && error.name === 'WAHA_NOT_IMPLEMENTED',
  );
});

test('listCommunicationProviders includes WAHA and META_CLOUD', () => {
  const providers = listCommunicationProviders();
  const entries = providers.map((entry) => entry.provider);

  assert.ok(entries.includes('WAHA'));
  assert.ok(entries.includes('META_CLOUD'));
});
