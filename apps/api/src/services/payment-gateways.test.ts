import assert from 'node:assert/strict';
import test from 'node:test';
import { MercadoPagoApiError } from '../lib/payments';
import { RebillApiError } from './rebill-api.service';
import {
  getPaymentGateway,
  mapExternalPaymentStatus,
  normalizePaymentGatewayError,
  resolveDefaultPaymentProviderForScope,
  sanitizePaymentGatewayLogContext,
} from './payment-gateways';

test('resolveDefaultPaymentProviderForScope keeps platform SaaS on Mercado Pago', () => {
  assert.equal(resolveDefaultPaymentProviderForScope('PLATFORM_SAAS'), 'MERCADO_PAGO');
  assert.equal(resolveDefaultPaymentProviderForScope('ACCOUNT_CUSTOMER_PAYMENTS'), 'MANUAL');
});

test('getPaymentGateway resolves gateways by provider and scope', () => {
  assert.equal(getPaymentGateway({ provider: 'MERCADO_PAGO', scope: 'PLATFORM_SAAS' }).provider, 'MERCADO_PAGO');
  assert.equal(getPaymentGateway({ provider: 'REBILL', scope: 'PLATFORM_SAAS' }).provider, 'REBILL');
  assert.equal(getPaymentGateway({ provider: 'MANUAL', scope: 'ACCOUNT_CUSTOMER_PAYMENTS' }).provider, 'MANUAL');
});

test('sanitizePaymentGatewayLogContext masks nested credentials', () => {
  assert.deepEqual(
    sanitizePaymentGatewayLogContext({
      authorization: 'Bearer secret-token-1234',
      nested: {
        apiKey: 'rk_live_987654',
        webhookSecret: 'whsec_123456',
        publicValue: 'ok',
      },
    }),
    {
      authorization: 'Be***34',
      nested: {
        apiKey: 'rk***54',
        webhookSecret: 'wh***56',
        publicValue: 'ok',
      },
    },
  );
});

test('mapExternalPaymentStatus normalizes Mercado Pago and manual states', () => {
  assert.equal(mapExternalPaymentStatus({ provider: 'MERCADO_PAGO', providerReferenceType: 'PREAPPROVAL', status: 'authorized' }), 'ACTIVE');
  assert.equal(mapExternalPaymentStatus({ provider: 'MANUAL', status: 'pending' }), 'PENDING_PAYMENT');
  assert.equal(mapExternalPaymentStatus({ provider: 'REBILL', status: 'failed' }), 'PAYMENT_FAILED');
});

test('normalizePaymentGatewayError exposes Mercado Pago policy diagnostics', () => {
  const error = new MercadoPagoApiError(403, JSON.stringify({
    message: 'At least one policy returned UNAUTHORIZED.',
    blocked_by: 'PolicyAgent',
    code: 'PA_UNAUTHORIZED_RESULT_FROM_POLICIES',
    status: 403,
  }));

  assert.deepEqual(normalizePaymentGatewayError(error, 'MERCADO_PAGO'), {
    provider: 'MERCADO_PAGO',
    message: 'Mercado Pago rechazó la creación de la suscripción por una política de autorización de la cuenta o del producto. Verificá que la cuenta vendedora tenga habilitado el uso de suscripciones/preapproval y que el pagador sea válido.',
    code: 'PA_UNAUTHORIZED_RESULT_FROM_POLICIES',
    status: 403,
    blockedBy: 'PolicyAgent',
    retryable: false,
    raw: JSON.stringify({
      message: 'At least one policy returned UNAUTHORIZED.',
      blocked_by: 'PolicyAgent',
      code: 'PA_UNAUTHORIZED_RESULT_FROM_POLICIES',
      status: 403,
    }),
  });
});

test('normalizePaymentGatewayError maps Rebill API failures', () => {
  const error = new RebillApiError('Invalid API key', 401, JSON.stringify({ statusCode: 401, message: 'Invalid API key' }), { statusCode: 401, message: 'Invalid API key' });

  assert.deepEqual(normalizePaymentGatewayError(error, 'REBILL'), {
    provider: 'REBILL',
    message: 'Invalid API key',
    code: '401',
    status: 401,
    blockedBy: null,
    retryable: false,
    raw: JSON.stringify({ statusCode: 401, message: 'Invalid API key' }),
  });
});