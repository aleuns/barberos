import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildPublicLandingUrl,
  isValidInternationalPhone,
  buildWhatsappBookingMessage,
  buildWhatsappBookingUrl,
  normalizeArgentinaCustomerPhone,
  normalizeInternationalPhone,
  isReservedPublicSubdomain,
  normalizeWhatsappPhone,
  resolveLandingSlugFromHost,
  toWhatsappDigits,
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

test('normalizeInternationalPhone exige E.164 y normaliza formato visual', () => {
  assert.equal(normalizeInternationalPhone('+54 9 11 5555-4444'), '+5491155554444');
  assert.equal(normalizeInternationalPhone('5491155554444'), null);
  assert.equal(normalizeInternationalPhone('11-5555'), null);
  assert.equal(normalizeInternationalPhone('+54 9 abc 123'), null);
});

test('normalizeArgentinaCustomerPhone acepta formatos locales simples y los normaliza de forma consistente', () => {
  assert.equal(normalizeArgentinaCustomerPhone('2915044843'), '+542915044843');
  assert.equal(normalizeArgentinaCustomerPhone('291 504 4843'), '+542915044843');
  assert.equal(normalizeArgentinaCustomerPhone('0291 504 4843'), '+542915044843');
  assert.equal(normalizeArgentinaCustomerPhone('0291 15 504 4843'), '+542915044843');
  assert.equal(normalizeArgentinaCustomerPhone('+54 291 504 4843'), '+542915044843');
  assert.equal(normalizeArgentinaCustomerPhone('+54 9 291 504 4843'), '+542915044843');
  assert.equal(normalizeArgentinaCustomerPhone('54 9 291 504 4843'), '+542915044843');
  assert.equal(normalizeArgentinaCustomerPhone('29150'), null);
});

test('normalizeWhatsappPhone y toWhatsappDigits generan dígitos para wa.me desde E.164', () => {
  assert.equal(normalizeWhatsappPhone('+54 9 11 5555-4444'), '5491155554444');
  assert.equal(toWhatsappDigits('+54 9 11 5555-4444'), '5491155554444');
  assert.equal(normalizeWhatsappPhone('+54 291 5044843'), '5492915044843');
  assert.equal(normalizeWhatsappPhone('11-5555'), null);
});

test('isValidInternationalPhone detecta teléfonos internacionales válidos', () => {
  assert.equal(isValidInternationalPhone('+54 9 291 123 4567'), true);
  assert.equal(isValidInternationalPhone('555'), false);
  assert.equal(isValidInternationalPhone('+54 9 291 ABC 4567'), false);
});

test('buildWhatsappBookingMessage incluye datos de la solicitud publica y referencia cuando existe', () => {
  const message = buildWhatsappBookingMessage({
    customerName: 'Camila Torres',
    professionalName: 'Lucia Perez',
    serviceNames: ['Corte', 'Barba'],
    totalDurationMinutes: 50,
    totalEstimatedPrice: 20000,
    branchName: 'Sucursal Centro',
    branchAddress: 'Avenida Siempreviva 742',
    dateLabel: 'martes 10 de junio',
    timeLabel: '10:00',
    publicRef: 'BF-ABC123',
  });

  assert.match(message, /Hola, acabo de solicitar un turno desde la landing\./);
  assert.match(message, /Camila Torres/);
  assert.match(message, /Lucia Perez/);
  assert.match(message, /Corte, Barba/);
  assert.match(message, /50 min/);
  assert.match(message, /\$20000/);
  assert.match(message, /Sucursal Centro/);
  assert.match(message, /Avenida Siempreviva 742/);
  assert.match(message, /martes 10 de junio/);
  assert.match(message, /10:00/);
  assert.match(message, /BF-ABC123/);
});

test('buildWhatsappBookingUrl arma un enlace wa.me con mensaje codificado', () => {
  const url = buildWhatsappBookingUrl('+54 9 11 5555-4444', 'Hola mundo');

  assert.equal(url, 'https://wa.me/5491155554444?text=Hola%20mundo');
});