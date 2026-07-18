import assert from 'node:assert/strict';
import test from 'node:test';
import { buildServer } from '../server';

test('GET /api/public/sitemap.xml separa TurnoGestor, TurnoSalón y TurnoConsulta', async () => {
  const app = await buildServer();

  try {
    const mainResponse = await app.inject({
      method: 'GET',
      url: '/api/public/sitemap.xml',
      headers: { host: 'turnogestor.com' },
    });

    assert.equal(mainResponse.statusCode, 200);
    assert.equal(mainResponse.headers['content-type'], 'application/xml; charset=UTF-8');
    assert.match(mainResponse.body, /https:\/\/turnogestor\.com\//);
    assert.match(mainResponse.body, /https:\/\/turnogestor\.com\/especialidades/);
    assert.doesNotMatch(mainResponse.body, /barberos\.fashion/);
    assert.doesNotMatch(mainResponse.body, /\/especialidades\/(peluqueria|psicologia)/);

    const salonResponse = await app.inject({
      method: 'GET',
      url: '/api/public/sitemap.xml',
      headers: { host: 'turnosalon.com' },
    });

    assert.equal(salonResponse.statusCode, 200);
    assert.match(salonResponse.body, /https:\/\/turnosalon\.com\/especialidades\/peluqueria/);
    assert.match(salonResponse.body, /https:\/\/turnosalon\.com\/especialidades\/barberia/);
    assert.doesNotMatch(salonResponse.body, /kinesiologia|psicologia|fonoaudiologia/);
    assert.doesNotMatch(salonResponse.body, /turnogestor\.com|barberos\.fashion/);

    const consultaResponse = await app.inject({
      method: 'GET',
      url: '/api/public/sitemap.xml',
      headers: { host: 'turnoconsulta.com' },
    });

    assert.equal(consultaResponse.statusCode, 200);
    assert.match(consultaResponse.body, /https:\/\/turnoconsulta\.com\/especialidades\/kinesiologia/);
    assert.match(consultaResponse.body, /https:\/\/turnoconsulta\.com\/especialidades\/psicologia/);
    assert.doesNotMatch(consultaResponse.body, /peluqueria|barberia|manicuria-y-unas/);
    assert.doesNotMatch(consultaResponse.body, /turnogestor\.com|barberos\.fashion/);

    const explicitSiteResponse = await app.inject({
      method: 'GET',
      url: '/api/public/sitemap.xml?site=salon',
      headers: { host: 'api.turnogestor.com' },
    });

    assert.equal(explicitSiteResponse.statusCode, 200);
    assert.match(explicitSiteResponse.body, /https:\/\/turnosalon\.com\/especialidades\/peluqueria/);
  } finally {
    await app.close();
  }
});
