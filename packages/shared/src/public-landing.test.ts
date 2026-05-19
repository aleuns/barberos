import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildPublicLandingUrl,
  buildWhatsappBookingMessage,
  buildWhatsappBookingUrl,
  isReservedPublicSubdomain,
  normalizeWhatsappPhone,
  resolveLandingSlugFromHost,
  validateLandingSlug,
} from './index';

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

test('normalizeWhatsappPhone conserva formato internacional y rechaza entradas inválidas', () => {
  assert.equal(normalizeWhatsappPhone('+54 9 11 5555-4444'), '5491155554444');
  assert.equal(normalizeWhatsappPhone('11-5555'), null);
});

test('buildWhatsappBookingMessage incluye profesional, servicios, duración, total y sucursal', () => {
  const message = buildWhatsappBookingMessage({
    professionalName: 'Lucia Perez',
    serviceNames: ['Corte', 'Barba'],
    totalDurationMinutes: 50,
    totalEstimatedPrice: 20000,
    branchName: 'Sucursal Centro',
    branchAddress: 'Avenida Siempreviva 742',
  });

  assert.match(message, /Lucia Perez/);
  assert.match(message, /Corte, Barba/);
  assert.match(message, /50 min/);
  assert.match(message, /\$20000/);
  assert.match(message, /Sucursal Centro/);
  assert.match(message, /Avenida Siempreviva 742/);
});

test('buildWhatsappBookingUrl arma un enlace wa.me con mensaje codificado', () => {
  const url = buildWhatsappBookingUrl('+54 9 11 5555-4444', 'Hola mundo');

  assert.equal(url, 'https://wa.me/5491155554444?text=Hola%20mundo');
});