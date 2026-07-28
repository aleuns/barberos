import assert from 'node:assert/strict';
import test from 'node:test';
import type { BarberosHttpClient } from './httpClient';
import { createAuthClient } from './authClient';
import { createOnboardingClient } from './onboardingClient';

function recordingClient() {
  const calls: Array<{ method: string; url: string; body?: unknown }> = [];
  const client = {
    get: async (url: string) => {
      calls.push({ method: 'GET', url });
      return { items: [] };
    },
    post: async (url: string, body?: unknown) => {
      calls.push({ method: 'POST', url, body });
      return {};
    },
  } as unknown as BarberosHttpClient;
  return { calls, client };
}

test('authClient.register consume POST /auth/register con specialtySlug', async () => {
  const { calls, client } = recordingClient();
  await createAuthClient(client).register({
    nombre: 'Ada',
    apellido: 'Owner',
    email: 'ada@example.com',
    telefono: '2915550000',
    businessName: 'Consultorio Ada',
    countryCode: 'AR',
    plan: 'INITIAL',
    password: 'secret123',
    specialtySlug: 'kinesiologia',
  });

  assert.deepEqual(calls, [{
    method: 'POST',
    url: '/auth/register',
    body: {
      nombre: 'Ada',
      apellido: 'Owner',
      email: 'ada@example.com',
      telefono: '2915550000',
      businessName: 'Consultorio Ada',
      countryCode: 'AR',
      plan: 'INITIAL',
      password: 'secret123',
      specialtySlug: 'kinesiologia',
    },
  }]);
});

test('onboardingClient usa catálogo público y POST /barberias existente', async () => {
  const { calls, client } = recordingClient();
  const onboarding = createOnboardingClient(client);
  await onboarding.listSpecialtyAreas();
  await onboarding.createInitialBarberia({ nombre: 'Barbería Ada', telefono: '2915550000', pais: 'Argentina' });

  assert.deepEqual(calls, [
    { method: 'GET', url: '/public/specialty-areas' },
    { method: 'POST', url: '/barberias', body: { nombre: 'Barbería Ada', telefono: '2915550000', pais: 'Argentina' } },
  ]);
});