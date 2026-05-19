import assert from 'node:assert/strict';
import test from 'node:test';
import { buildPublicLandingUrl, isReservedPublicSubdomain, resolveLandingSlugFromHost, validateLandingSlug } from './index';

test('isReservedPublicSubdomain detecta nombres internos de la plataforma', () => {
  assert.equal(isReservedPublicSubdomain('app'), true);
  assert.equal(isReservedPublicSubdomain('api'), true);
  assert.equal(isReservedPublicSubdomain('cintia'), false);
});

test('validateLandingSlug rechaza slugs reservados con mensaje humano', () => {
  const result = validateLandingSlug('checkout');

  assert.equal(result.ok, false);
  if (!result.ok) {
    assert.equal(result.message, 'Ese nombre está reservado para la plataforma. Probá con el nombre de tu barbería.');
  }
});

test('resolveLandingSlugFromHost resuelve subdominios de cuenta y descarta los internos', () => {
  assert.equal(resolveLandingSlugFromHost('barberos.fashion'), null);
  assert.equal(resolveLandingSlugFromHost('www.barberos.fashion'), null);
  assert.equal(resolveLandingSlugFromHost('app.barberos.fashion'), null);
  assert.equal(resolveLandingSlugFromHost('api.barberos.fashion'), null);
  assert.equal(resolveLandingSlugFromHost('admin.barberos.fashion'), null);
  assert.equal(resolveLandingSlugFromHost('cintia.barberos.fashion'), 'cintia');
  assert.equal(resolveLandingSlugFromHost('barberia-centro.barberos.fashion'), 'barberia-centro');
  assert.equal(resolveLandingSlugFromHost('localhost'), null);
  assert.equal(resolveLandingSlugFromHost('127.0.0.1'), null);
});

test('buildPublicLandingUrl construye URL pública por subdominio en producción', () => {
  assert.equal(buildPublicLandingUrl('cintia', { useSubdomain: true }), 'https://cintia.barberos.fashion');
});

test('buildPublicLandingUrl conserva fallback local por ruta', () => {
  assert.equal(buildPublicLandingUrl('cintia'), '/landing/cintia');
  assert.equal(buildPublicLandingUrl('cintia', { localOrigin: 'http://localhost:5173' }), 'http://localhost:5173/landing/cintia');
});