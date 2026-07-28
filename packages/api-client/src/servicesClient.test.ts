import assert from 'node:assert/strict';
import test from 'node:test';
import type { BarberosHttpClient } from './httpClient';
import { createServicesClient } from './servicesClient';

test('applyPreset confirma el preset vigente en el endpoint tenant', async () => {
  const calls: Array<{ url: string; body: unknown }> = [];
  const client = {
    post: async (url: string, body: unknown) => {
      calls.push({ url, body });
      return {
        application: {
          id: 'application-1',
          presetId: 'barberia-v1',
          presetVersion: 1,
          accountId: 'account-1',
          confirmedByUserId: 'user-1',
          confirmedAt: '2026-07-28T12:00:00.000Z',
        },
        created: [],
        existing: [],
        skipped: [],
        counts: { created: 0, existing: 0, skipped: 0 },
      };
    },
  } as unknown as BarberosHttpClient;

  await createServicesClient(client).applyPreset({
    presetId: 'barberia-v1',
    presetVersion: 1,
    confirmed: true,
  });

  assert.deepEqual(calls, [{
    url: '/servicios/presets/aplicar',
    body: { presetId: 'barberia-v1', presetVersion: 1, confirmed: true },
  }]);
});