import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DEFAULT_BILLING_COUNTRY,
  DEFAULT_BILLING_CURRENCY,
  defaultSaasPaymentProviderPolicy,
  getBillingCountryConfig,
  getBillingCurrencyForCountry,
  getDefaultSaasPaymentProviderForCountry,
  isBillingCountryActiveInWeb,
  listBillingCountryOptions,
  normalizeCountryCode,
} from './index';

test('default billing market queda en Argentina / ARS', () => {
  assert.equal(DEFAULT_BILLING_COUNTRY, 'AR');
  assert.equal(DEFAULT_BILLING_CURRENCY, 'ARS');
  assert.equal(getBillingCurrencyForCountry('AR'), 'ARS');
});

test('provider automático AR queda en Mercado Pago y Rebill sigue preparado', () => {
  assert.equal(getDefaultSaasPaymentProviderForCountry('AR'), 'MERCADO_PAGO');
  assert.equal(defaultSaasPaymentProviderPolicy.BR, 'REBILL');
  assert.equal(defaultSaasPaymentProviderPolicy.PE, 'REBILL');
});

test('solo Argentina queda activa en web por ahora', () => {
  assert.equal(isBillingCountryActiveInWeb('AR'), true);
  assert.equal(isBillingCountryActiveInWeb('BR'), false);
  assert.equal(isBillingCountryActiveInWeb('MX'), false);

  const registerOptions = listBillingCountryOptions();
  assert.equal(registerOptions.find((item) => item.value === 'AR')?.activeInWeb, true);
  assert.equal(registerOptions.find((item) => item.value === 'BR')?.activeInWeb, false);
});

test('normaliza aliases nuevos sin cerrar la arquitectura', () => {
  assert.equal(normalizeCountryCode('argentina'), 'AR');
  assert.equal(normalizeCountryCode('Brasil'), 'BR');
  assert.equal(normalizeCountryCode('México'), 'MX');
  assert.equal(getBillingCountryConfig('PE').currency, 'PEN');
});