import assert from 'node:assert/strict';
import test from 'node:test';
import {
  PUBLIC_MARKETING_SITES,
  buildPublicMarketingUrl,
  findPublicMarketingSiteByHostname,
  publicMarketingSiteSupportsArea,
  resolvePublicMarketingSite,
  resolvePublicMarketingSiteById,
  resolvePublicMarketingSiteForArea,
} from '@barberos/shared';

test('resuelve los dominios comerciales y sus variantes www', () => {
  assert.equal(resolvePublicMarketingSite('turnogestor.com').id, 'main');
  assert.equal(resolvePublicMarketingSite('www.turnosalon.com').id, 'salon');
  assert.equal(resolvePublicMarketingSite('turnoconsulta.com:443').id, 'consulta');
  assert.equal(resolvePublicMarketingSite('barberos.fashion').id, 'salon');
  assert.equal(resolvePublicMarketingSite('desconocido.example').id, 'main');
  assert.equal(findPublicMarketingSiteByHostname('desconocido.example'), null);
});

test('resuelve una selección explícita sin aceptar valores desconocidos', () => {
  assert.equal(resolvePublicMarketingSiteById('salon')?.hostname, 'turnosalon.com');
  assert.equal(resolvePublicMarketingSiteById('CONSULTA')?.hostname, 'turnoconsulta.com');
  assert.equal(resolvePublicMarketingSiteById('otro'), null);
});

test('asigna áreas a su vertical canónica', () => {
  assert.equal(resolvePublicMarketingSiteForArea('estetica-y-bienestar').id, 'salon');
  assert.equal(resolvePublicMarketingSiteForArea('salud').id, 'consulta');
  assert.equal(resolvePublicMarketingSiteForArea('salud-mental').id, 'consulta');
  assert.equal(resolvePublicMarketingSiteForArea('rehabilitacion').id, 'consulta');
  assert.equal(resolvePublicMarketingSiteForArea('legal').id, 'consulta');
  assert.equal(resolvePublicMarketingSiteForArea('sin-mapeo').id, 'main');
});

test('TurnoGestor descubre todas las áreas y cada vertical sólo publica las propias', () => {
  assert.equal(publicMarketingSiteSupportsArea(PUBLIC_MARKETING_SITES.main, 'salud'), true);
  assert.equal(publicMarketingSiteSupportsArea(PUBLIC_MARKETING_SITES.salon, 'estetica-y-bienestar'), true);
  assert.equal(publicMarketingSiteSupportsArea(PUBLIC_MARKETING_SITES.salon, 'salud'), false);
  assert.equal(publicMarketingSiteSupportsArea(PUBLIC_MARKETING_SITES.consulta, 'legal'), true);
  assert.equal(publicMarketingSiteSupportsArea(PUBLIC_MARKETING_SITES.consulta, 'estetica-y-bienestar'), false);
});

test('construye URL canónica sin barras duplicadas', () => {
  assert.equal(buildPublicMarketingUrl(PUBLIC_MARKETING_SITES.salon), 'https://turnosalon.com/');
  assert.equal(buildPublicMarketingUrl(PUBLIC_MARKETING_SITES.consulta, 'especialidades/psicologia'), 'https://turnoconsulta.com/especialidades/psicologia');
});
