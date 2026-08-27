import assert from 'node:assert/strict';
import test from 'node:test';
import Fastify from 'fastify';
import { registerVersionRoute, versionPayload } from './version';

test('GET /version devuelve el SHA inyectado en build (APP_SHA)', async () => {
  process.env.APP_SHA = 'a'.repeat(40);
  const app = Fastify();
  registerVersionRoute(app);
  const res = await app.inject({ method: 'GET', url: '/version' });
  assert.equal(res.statusCode, 200);
  assert.deepEqual(res.json(), { sha: 'a'.repeat(40) });
  await app.close();
});

test('versionPayload cae a null sin APP_SHA', () => {
  delete process.env.APP_SHA;
  assert.deepEqual(versionPayload(), { sha: null });
});
