import assert from 'node:assert/strict';
import test from 'node:test';
import { buildServer } from '../server';

test('CORS permite la landing publica apex en /api/payments/plans', async () => {
  const app = await buildServer();

  try {
    const response = await app.inject({
      method: 'GET',
      url: '/api/payments/plans',
      headers: {
        origin: 'https://barberos.fashion',
      },
    });

    assert.equal(response.statusCode, 200);
    assert.equal(response.headers['access-control-allow-origin'], 'https://barberos.fashion');
  } finally {
    await app.close();
  }
});

test('CORS permite subdominios publicos de barberos.fashion en /api/payments/plans', async () => {
  const app = await buildServer();

  try {
    const response = await app.inject({
      method: 'GET',
      url: '/api/payments/plans',
      headers: {
        origin: 'https://demo.barberos.fashion',
      },
    });

    assert.equal(response.statusCode, 200);
    assert.equal(response.headers['access-control-allow-origin'], 'https://demo.barberos.fashion');
  } finally {
    await app.close();
  }
});

test('CORS no expone /api/payments/plans a origenes ajenos', async () => {
  const app = await buildServer();

  try {
    const response = await app.inject({
      method: 'GET',
      url: '/api/payments/plans',
      headers: {
        origin: 'https://evil.example.com',
      },
    });

    assert.equal(response.statusCode, 200);
    assert.equal(response.headers['access-control-allow-origin'], undefined);
  } finally {
    await app.close();
  }
});