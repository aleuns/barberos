import assert from 'node:assert/strict';
import test from 'node:test';
import { env } from '../lib/env';
import { runGooglePlacesMarketingDiscovery } from './marketing-discovery-google-places.service';
import { resolveCityOutreachStatusFromQueueStatuses, resolveMarketingDiscoveryProvider, resolveOutreachQueueTarget, runMarketingDiscoveryProvider } from './marketing-discovery.service';

const originalFetch = globalThis.fetch;

test.after(() => {
  globalThis.fetch = originalFetch;
});

test('resolveMarketingDiscoveryProvider usa MOCK por default', () => {
  assert.equal(resolveMarketingDiscoveryProvider(), 'MOCK');
});

test('runGooglePlacesMarketingDiscovery mapea la respuesta de Places Text Search', async () => {
  const fetchCalls: Array<{ url: string; init?: RequestInit }> = [];
  const previousApiKey = env.GOOGLE_PLACES_API_KEY;

  env.GOOGLE_PLACES_API_KEY = 'test-google-places-key';

  try {
    globalThis.fetch = async (input, init) => {
      fetchCalls.push({ url: String(input), init });

      return new Response(JSON.stringify({
        places: [
          {
            id: 'places/abc123',
            displayName: { text: 'Barberos Fashion Bahia' },
            formattedAddress: 'Bahia Blanca, Buenos Aires, Argentina',
            internationalPhoneNumber: '+54 9 291 4000000',
            websiteUri: 'https://barberos.example',
            googleMapsUri: 'https://maps.google.com/?cid=abc123',
            location: { latitude: -38.7196, longitude: -62.2724 },
            rating: 4.7,
            userRatingCount: 31,
          },
        ],
      }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    };

    const items = await runGooglePlacesMarketingDiscovery({
      cityName: 'Bahia Blanca',
      provinceName: 'Buenos Aires',
      queries: [{
        businessType: 'BARBERSHOP',
        term: 'barberia',
        textQuery: 'barberia Bahia Blanca Buenos Aires',
      }],
    });

    assert.equal(fetchCalls.length, 1);
    assert.equal(fetchCalls[0]?.url, `${env.GOOGLE_PLACES_BASE_URL}/places:searchText`);
    assert.match(String(fetchCalls[0]?.init?.headers instanceof Headers ? fetchCalls[0]?.init?.headers.get('X-Goog-FieldMask') : (fetchCalls[0]?.init?.headers as Record<string, string>)['X-Goog-FieldMask']), /places\.displayName/);
    assert.deepEqual(items, [{
      sourceExternalId: 'places/abc123',
      businessName: 'Barberos Fashion Bahia',
      businessType: 'BARBERSHOP',
      address: 'Bahia Blanca, Buenos Aires, Argentina',
      phone: '+54 9 291 4000000',
      whatsapp: '+54 9 291 4000000',
      email: null,
      instagram: null,
      website: 'https://barberos.example',
      sourceUrl: 'https://maps.google.com/?cid=abc123',
      latitude: -38.7196,
      longitude: -62.2724,
      rating: 4.7,
      reviewsCount: 31,
    }]);
  } finally {
    env.GOOGLE_PLACES_API_KEY = previousApiKey;
  }
});

test('runMarketingDiscoveryProvider usa mock y produce candidatos deterministas', async () => {
  const result = await runMarketingDiscoveryProvider({
    cityName: 'Bahia Blanca',
    provinceName: 'Buenos Aires',
    latitude: -38.7196,
    longitude: -62.2724,
    queries: [{
      businessType: 'BARBERSHOP',
      term: 'barberia',
      textQuery: 'barberia Bahia Blanca Buenos Aires',
    }],
  });

  assert.equal(result.provider, 'MOCK');
  assert.equal(result.candidates.length, 2);
  assert.equal(result.candidates[0]?.businessType, 'BARBERSHOP');
  assert.equal(result.candidates[0]?.businessName.includes('Bahia Blanca'), true);
});

test('resolveOutreachQueueTarget prioriza WhatsApp, luego telefono, Instagram y email', () => {
  assert.deepEqual(resolveOutreachQueueTarget({
    phone: '+54 9 11 4444 5555',
    whatsapp: '+54 9 11 3333 2222',
    instagram: 'https://instagram.com/barberosfashion',
    email: 'hola@example.com',
  }), {
    channel: 'WHATSAPP',
    contactValue: '5491133332222',
  });

  assert.deepEqual(resolveOutreachQueueTarget({
    phone: '+54 9 11 4444 5555',
    whatsapp: null,
    instagram: '@barberosfashion',
    email: 'hola@example.com',
  }), {
    channel: 'PHONE',
    contactValue: '5491144445555',
  });

  assert.deepEqual(resolveOutreachQueueTarget({
    phone: null,
    whatsapp: null,
    instagram: 'https://instagram.com/barberosfashion/',
    email: 'hola@example.com',
  }), {
    channel: 'INSTAGRAM',
    contactValue: '@barberosfashion',
  });

  assert.deepEqual(resolveOutreachQueueTarget({
    phone: null,
    whatsapp: null,
    instagram: null,
    email: 'Hola@Example.com',
  }), {
    channel: 'EMAIL',
    contactValue: 'hola@example.com',
  });

  assert.equal(resolveOutreachQueueTarget({ phone: null, whatsapp: null, instagram: null, email: null }), null);
});

test('resolveCityOutreachStatusFromQueueStatuses deriva el estado operativo de la ciudad', () => {
  assert.equal(resolveCityOutreachStatusFromQueueStatuses([]), 'NOT_STARTED');
  assert.equal(resolveCityOutreachStatusFromQueueStatuses(['PENDING']), 'READY');
  assert.equal(resolveCityOutreachStatusFromQueueStatuses(['PENDING', 'FAILED']), 'READY');
  assert.equal(resolveCityOutreachStatusFromQueueStatuses(['PROCESSING']), 'CONTACTING');
  assert.equal(resolveCityOutreachStatusFromQueueStatuses(['SENT', 'FAILED']), 'CONTACTING');
  assert.equal(resolveCityOutreachStatusFromQueueStatuses(['FAILED', 'CANCELLED', 'SKIPPED']), 'EXHAUSTED');
});