import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildMercadoPagoSubscriptionPreferencePayload,
  humanizeMercadoPagoApiError,
  mapMercadoPagoStatus,
  resolveMercadoPagoCheckoutUrl,
  sanitizeMercadoPagoPayment,
  summarizeMercadoPagoPreference,
  summarizeMercadoPagoPreferencePayload,
  summarizeMercadoPagoUser,
} from './payments';

test('resolveMercadoPagoCheckoutUrl prefers sandbox url in sandbox env', () => {
  const checkoutUrl = resolveMercadoPagoCheckoutUrl({
    init_point: 'https://www.mercadopago.com/checkout/v1/redirect?pref_id=prod',
    sandbox_init_point: 'https://sandbox.mercadopago.com/checkout/v1/redirect?pref_id=test',
  });

  assert.equal(checkoutUrl, 'https://sandbox.mercadopago.com/checkout/v1/redirect?pref_id=test');
});

test('buildMercadoPagoSubscriptionPreferencePayload includes back_urls and omits auto_return for localhost', () => {
  const payload = buildMercadoPagoSubscriptionPreferencePayload({
    plan: 'MULTI_BRANCH',
    planId: 'multi_branch_monthly',
    billingCycle: 'monthly',
    countryCode: 'AR',
    account: {
      id: 'acct_123',
      businessName: 'Barber Manager',
      owner: {
        nombre: 'Test',
        apellido: 'Owner',
        email: 'owner@example.com',
      },
    },
    subscription: {
      id: 'sub_123',
      externalReference: 'acct_acct_123_external',
    },
  });

  assert.ok(payload);
  assert.equal(payload?.auto_return, undefined);
  assert.deepEqual(payload?.back_urls, {
    success: 'http://localhost:5174/payment/success?provider=mercado_pago',
    pending: 'http://localhost:5174/payment/pending?provider=mercado_pago',
    failure: 'http://localhost:5174/payment/failure?provider=mercado_pago',
  });
  assert.equal('payer' in (payload ?? {}), false);
});

test('summarizeMercadoPagoPreference reports url availability', () => {
  assert.deepEqual(
    summarizeMercadoPagoPreference(
      {
        id: 'pref_123',
        init_point: 'https://prod.example',
        sandbox_init_point: 'https://sandbox.example',
      },
      'https://sandbox.example',
    ),
    {
      preferenceId: 'pref_123',
      createdAt: null,
      collectorId: null,
      hasSandboxInitPoint: true,
      hasInitPoint: true,
      finalCheckoutUrl: 'https://sandbox.example',
    },
  );
});

test('summarizeMercadoPagoPreferencePayload keeps troubleshooting fields and masks payer email', () => {
  const payload = summarizeMercadoPagoPreferencePayload({
    items: [{
      title: 'Plan Multi Sucursal',
      quantity: 1,
      currency_id: 'ARS',
      unit_price: 100000,
    }],
    external_reference: 'acct_123',
    back_urls: {
      success: 'http://localhost:5174/payment/success?provider=mercado_pago',
      pending: 'http://localhost:5174/payment/pending?provider=mercado_pago',
      failure: 'http://localhost:5174/payment/failure?provider=mercado_pago',
    },
    auto_return: 'approved',
    notification_url: 'https://example.test/api/payments/mercado-pago/webhook',
    metadata: { planId: 'multi_branch_monthly' },
    payer: {
      email: 'buyer@example.com',
      name: 'Buyer',
      surname: 'Test',
    },
  });

  assert.deepEqual(payload, {
    title: 'Plan Multi Sucursal',
    quantity: 1,
    currencyId: 'ARS',
    unitPrice: 100000,
    externalReference: 'acct_123',
    backUrls: {
      success: 'http://localhost:5174/payment/success?provider=mercado_pago',
      pending: 'http://localhost:5174/payment/pending?provider=mercado_pago',
      failure: 'http://localhost:5174/payment/failure?provider=mercado_pago',
    },
    autoReturn: 'approved',
    notificationUrl: 'https://example.test/api/payments/mercado-pago/webhook',
    statementDescriptor: null,
    binaryMode: null,
    paymentMethods: null,
    excludedPaymentMethods: null,
    excludedPaymentTypes: null,
    installments: null,
    metadata: { planId: 'multi_branch_monthly' },
    payer: {
      emailMasked: 'bu***@example.com',
      name: 'Buyer',
      surname: 'Test',
    },
  });
});

test('mapMercadoPagoStatus maps provider states into subscription states', () => {
  assert.equal(mapMercadoPagoStatus('approved'), 'ACTIVE');
  assert.equal(mapMercadoPagoStatus('rejected'), 'PAYMENT_FAILED');
  assert.equal(mapMercadoPagoStatus('cancelled'), 'PAYMENT_FAILED');
  assert.equal(mapMercadoPagoStatus('refunded'), 'CANCELLED');
  assert.equal(mapMercadoPagoStatus('in_process'), 'PENDING_PAYMENT');
});

test('humanizeMercadoPagoApiError explains same user sandbox failure', () => {
  const message = humanizeMercadoPagoApiError(JSON.stringify({
    message: 'The payer and the collector cannot be the same user',
    error: 'same_user',
  }));

  assert.match(message, /cuenta compradora y la cuenta vendedora coinciden/i);
});

test('humanizeMercadoPagoApiError explains invalid seller token', () => {
  const message = humanizeMercadoPagoApiError(JSON.stringify({
    message: 'invalid access token',
    error: 'unauthorized',
  }));

  assert.match(message, /revisá la credencial del vendedor configurada en \.env/i);
});

test('summarizeMercadoPagoUser masks sensitive fields', () => {
  assert.deepEqual(
    summarizeMercadoPagoUser({
      id: 3404739258,
      nickname: 'TESTUSER4512390925618747761',
      email: 'seller@example.com',
      country_id: 'AR',
    }),
    {
      userId: '3404739258',
      nickname: 'TESTUSER4512390925618747761',
      emailMasked: 'se***@example.com',
      countryId: 'AR',
      siteId: null,
    },
  );
});

test('sanitizeMercadoPagoPayment hides sensitive payer fields and preserves status_detail', () => {
  assert.deepEqual(
    sanitizeMercadoPagoPayment({
      id: 159421214114,
      status: 'rejected',
      status_detail: 'cc_rejected_insufficient_amount',
      operation_type: 'regular_payment',
      payment_method_id: 'master',
      payment_type_id: 'credit_card',
      issuer_id: '24',
      installments: 1,
      transaction_amount: 100000,
      currency_id: 'ARS',
      description: 'Plan Multi Sucursal',
      external_reference: 'acct_ext_123',
      date_created: '2025-01-01T00:00:00.000-04:00',
      date_approved: null,
      date_last_updated: '2025-01-01T00:01:00.000-04:00',
      live_mode: false,
      metadata: { planId: 'multi_branch_monthly' },
      order: { id: 'order_123' },
      merchant_account_id: 'mla',
      collector_id: 3404739258,
      payer: {
        id: 123456,
        email: 'buyer@example.com',
        type: 'customer',
        identification: {
          type: 'DNI',
          number: '12345678',
        },
      },
    }),
    {
      id: 159421214114,
      status: 'rejected',
      status_detail: 'cc_rejected_insufficient_amount',
      operation_type: 'regular_payment',
      payment_method_id: 'master',
      payment_type_id: 'credit_card',
      issuer_id: '24',
      installments: 1,
      transaction_amount: 100000,
      currency_id: 'ARS',
      description: 'Plan Multi Sucursal',
      external_reference: 'acct_ext_123',
      date_created: '2025-01-01T00:00:00.000-04:00',
      date_approved: null,
      date_last_updated: '2025-01-01T00:01:00.000-04:00',
      live_mode: false,
      metadata: { planId: 'multi_branch_monthly' },
      order: { id: 'order_123' },
      merchant_account_id: 'mla',
      collector_id: 3404739258,
      payer: {
        id: 123456,
        emailMasked: 'bu***@example.com',
        type: 'customer',
        identification: {
          type: 'DNI',
          numberMasked: '12***78',
        },
      },
    },
  );
});