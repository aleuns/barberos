import assert from 'node:assert/strict';
import test from 'node:test';
import { buildServer } from '../server';

test('GET /api/public/sitemap.xml usa turnogestor.com y excluye dominios y especialidades bloqueadas', async () => {
  const app = await buildServer();

  try {
    const response = await app.inject({
      method: 'GET',
      url: '/api/public/sitemap.xml',
    });

    assert.equal(response.statusCode, 200);
    assert.equal(response.headers['content-type'], 'application/xml; charset=UTF-8');

    const body = response.body;
    assert.match(body, /https:\/\/turnogestor\.com\//);
    assert.match(body, /https:\/\/turnogestor\.com\/especialidades/);
    assert.match(body, /peluqueria/);
    assert.match(body, /barberia/);
    assert.match(body, /kinesiologia/);
    assert.match(body, /psicologia/);
    assert.match(body, /fonoaudiologia/);
    assert.doesNotMatch(body, /barberos\.fashion/);
    assert.doesNotMatch(body, /abogado|medicina-general|odontologia|psiquiatria|oncologia|veterinaria/);
  } finally {
    await app.close();
  }
});