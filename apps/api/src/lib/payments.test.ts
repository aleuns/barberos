import assert from 'node:assert/strict';
import test from 'node:test';
import { env } from './env';
import {
  buildMercadoPagoRecurringSubscriptionPayload,
  buildMercadoPagoSubscriptionPreferencePayload,
  getRecurringPaymentReturnUrl,
  getMercadoPagoConfig,
  humanizeMercadoPagoApiError,
  MERCADOPAGO_ARS_RECURRING_MINIMUM_AMOUNT,
  mapMercadoPagoPreapprovalStatus,
  mapMercadoPagoStatus,
  MercadoPagoRecurringConfigurationError,
  resolveMercadoPagoCheckoutUrl,
  sanitizeMercadoPagoApiError,
  sanitizeMercadoPagoPreapproval,
  summarizeMercadoPagoRecurringSubscriptionPayload,
  sanitizeMercadoPagoPayment,
  summarizeMercadoPagoPreference,
  summarizeMercadoPagoPreapproval,
  summarizeMercadoPagoPreferencePayload,
  summarizeMercadoPagoUser,
  validateMercadoPagoBackUrl,
} from './payments';

test('resolveMercadoPagoCheckoutUrl prefers init_point and falls back to sandbox_init_point', () => {
  const checkoutUrl = resolveMercadoPagoCheckoutUrl({
    init_point: 'https://www.mercadopago.com/checkout/v1/redirect?pref_id=prod',
    sandbox_init_point: 'https://sandbox.mercadopago.com/checkout/v1/redirect?pref_id=test',
  });

  assert.equal(checkoutUrl, 'https://www.mercadopago.com/checkout/v1/redirect?pref_id=prod');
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

test('buildMercadoPagoRecurringSubscriptionPayload includes only recurring trace fields that are safe for Mercado Pago preapproval', () => {
  const expectedAmount = getMercadoPagoConfig('PROFESSIONAL', 'AR')?.price;
  const payload = buildMercadoPagoRecurringSubscriptionPayload({
    plan: 'PROFESSIONAL',
    planId: 'professional_monthly',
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
  }, {
    backUrl: 'https://barberos.fashion',
  });

  assert.ok(payload);
  assert.equal(typeof expectedAmount, 'number');
  assert.deepEqual(Object.keys(payload ?? {}).sort(), ['auto_recurring', 'back_url', 'external_reference', 'metadata', 'payer_email', 'reason']);
  assert.equal(payload?.back_url, 'https://barberos.fashion');
  assert.equal(payload?.payer_email, 'owner@example.com');
  assert.equal(payload?.external_reference, 'acct_acct_123_external');
  assert.equal(typeof payload?.back_url, 'string');
  assert.equal('notification_url' in (payload ?? {}), false);
  assert.equal('status' in (payload ?? {}), false);
  assert.deepEqual(payload?.metadata, {
    accountId: 'acct_123',
    subscriptionId: 'sub_123',
    planId: 'professional_monthly',
    billingCycle: 'monthly',
    provider: 'MERCADO_PAGO',
    source: 'saas_subscription',
    environment: env.MERCADOPAGO_ENV,
  });
  assert.equal('email' in ((payload?.metadata as Record<string, unknown>) ?? {}), false);
  assert.equal('phone' in ((payload?.metadata as Record<string, unknown>) ?? {}), false);
  assert.equal('address' in ((payload?.metadata as Record<string, unknown>) ?? {}), false);
  assert.equal('cuit' in ((payload?.metadata as Record<string, unknown>) ?? {}), false);
  assert.deepEqual(payload?.auto_recurring, {
    frequency: 1,
    frequency_type: 'months',
    transaction_amount: expectedAmount,
    currency_id: 'ARS',
  });
});

test('buildMercadoPagoRecurringSubscriptionPayload keeps back_url exactly as configured', () => {
  const payload = buildMercadoPagoRecurringSubscriptionPayload({
    plan: 'PROFESSIONAL',
    planId: 'professional_monthly',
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
  }, {
    backUrl: 'https://app.barberos.fashion/payment/mercadopago/return',
  });

  assert.ok(payload);
  assert.equal(payload?.back_url, 'https://app.barberos.fashion/payment/mercadopago/return');
});

test('buildMercadoPagoRecurringSubscriptionPayload rejects ARS recurring amounts below the Mercado Pago minimum', () => {
  assert.throws(() => buildMercadoPagoRecurringSubscriptionPayload({
    plan: 'PROFESSIONAL',
    planId: 'professional_monthly',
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
  }, {
    config: {
      price: 10,
      currencyId: 'ARS',
    },
  }), (error) => {
    assert.ok(error instanceof MercadoPagoRecurringConfigurationError);
    assert.equal(error.amount, 10);
    assert.equal(error.minimumAmount, MERCADOPAGO_ARS_RECURRING_MINIMUM_AMOUNT);
    return true;
  });
});

test('buildMercadoPagoRecurringSubscriptionPayload accepts ARS recurring amounts at the Mercado Pago minimum', () => {
  const payload = buildMercadoPagoRecurringSubscriptionPayload({
    plan: 'PROFESSIONAL',
    planId: 'professional_monthly',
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
  }, {
    backUrl: 'https://barberos.fashion',
    config: {
      price: MERCADOPAGO_ARS_RECURRING_MINIMUM_AMOUNT,
      currencyId: 'ARS',
    },
  });

  assert.equal(payload?.auto_recurring.transaction_amount, MERCADOPAGO_ARS_RECURRING_MINIMUM_AMOUNT);
  assert.equal(payload?.auto_recurring.currency_id, 'ARS');
  assert.equal(payload?.back_url, 'https://barberos.fashion');
});

test('buildMercadoPagoRecurringSubscriptionPayload rejects missing payer_email before calling Mercado Pago', () => {
  assert.throws(() => buildMercadoPagoRecurringSubscriptionPayload({
    plan: 'PROFESSIONAL',
    planId: 'professional_monthly',
    billingCycle: 'monthly',
    countryCode: 'AR',
    account: {
      id: 'acct_123',
      businessName: 'Barber Manager',
      owner: {
        nombre: 'Test',
        apellido: 'Owner',
        email: '',
      },
    },
    subscription: {
      id: 'sub_123',
      externalReference: 'acct_acct_123_external',
    },
  }), (error) => {
    assert.ok(error instanceof MercadoPagoRecurringConfigurationError);
    assert.equal(error.code, 'INVALID_PAYER_EMAIL');
    return true;
  });
});

test('buildMercadoPagoRecurringSubscriptionPayload keeps a valid payer_email in the preapproval payload', () => {
  const payload = buildMercadoPagoRecurringSubscriptionPayload({
    plan: 'PROFESSIONAL',
    planId: 'professional_monthly',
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
  }, {
    backUrl: 'https://app.barberos.fashion',
  });

  assert.equal(payload?.payer_email, 'owner@example.com');
  assert.equal(payload?.back_url, 'https://app.barberos.fashion');
});

test('getRecurringPaymentReturnUrl rewrites legacy api callback to canonical web callback', () => {
  const returnUrl = getRecurringPaymentReturnUrl('https://api.barberos.fashion/api/payments/mercado-pago/return', 'sandbox');

  assert.equal(returnUrl, 'https://api.barberos.fashion/payment/mercadopago/return');
});

test('getRecurringPaymentReturnUrl rewrites root urls to the canonical web callback', () => {
  const returnUrl = getRecurringPaymentReturnUrl('https://app.barberos.fashion', 'production');

  assert.equal(returnUrl, 'https://app.barberos.fashion/payment/mercadopago/return');
});

test('getRecurringPaymentReturnUrl rejects unsupported paths instead of normalizing them silently', () => {
  assert.throws(() => getRecurringPaymentReturnUrl('https://app.barberos.fashion/payment/success', 'production'), (error) => {
    assert.ok(error instanceof MercadoPagoRecurringConfigurationError);
    assert.equal(error.code, 'INVALID_BACK_URL');
    return true;
  });
});

test('getRecurringPaymentReturnUrl rejects invalid back_url values before calling Mercado Pago', () => {
  assert.throws(() => getRecurringPaymentReturnUrl('app.barberos.fashion/payment/success', 'production'), (error) => {
    assert.ok(error instanceof MercadoPagoRecurringConfigurationError);
    assert.equal(error.code, 'INVALID_BACK_URL');
    return true;
  });
});

test('validateMercadoPagoBackUrl accepts explicit production https url', () => {
  assert.deepEqual(
    validateMercadoPagoBackUrl('https://app.barberos.fashion/payment/mercadopago/return', { requireHttps: true }),
    {
      valid: true,
      value: 'https://app.barberos.fashion/payment/mercadopago/return',
    },
  );
});

test('validateMercadoPagoBackUrl accepts app root https url in production', () => {
  assert.deepEqual(
    validateMercadoPagoBackUrl('https://app.barberos.fashion', { requireHttps: true }),
    {
      valid: true,
      value: 'https://app.barberos.fashion',
    },
  );
});

test('validateMercadoPagoBackUrl rejects invisible characters', () => {
  assert.deepEqual(validateMercadoPagoBackUrl('https://api.barberos.fashion/api/payments/mercado-pago/return\n', { requireHttps: true }), {
    valid: false,
    reason: 'leading_or_trailing_whitespace',
  });
});

test('validateMercadoPagoBackUrl rejects embedded newlines', () => {
  assert.deepEqual(validateMercadoPagoBackUrl('https://app.barberos.fashion/payment/mercado\npago/return', { requireHttps: true }), {
    valid: false,
    reason: 'contains_invisible_chars',
  });
});

test('validateMercadoPagoBackUrl rejects relative path', () => {
  assert.deepEqual(validateMercadoPagoBackUrl('/payment/success', { requireHttps: true }), {
    valid: false,
    reason: 'invalid_url',
  });
});

test('validateMercadoPagoBackUrl rejects url without protocol', () => {
  assert.deepEqual(validateMercadoPagoBackUrl('app.barberos.fashion/payment/success', { requireHttps: true }), {
    valid: false,
    reason: 'invalid_url',
  });
});

test('validateMercadoPagoBackUrl rejects localhost', () => {
  assert.deepEqual(validateMercadoPagoBackUrl('http://localhost:5173/payment/success', { requireHttps: true }), {
    valid: false,
    reason: 'local_hostname',
  });
});

test('validateMercadoPagoBackUrl allows localhost outside production', () => {
  assert.deepEqual(validateMercadoPagoBackUrl('http://localhost:5173/payment/success', { requireHttps: false }), {
    valid: true,
    value: 'http://localhost:5173/payment/success',
  });
});

test('validateMercadoPagoBackUrl rejects undefined path fragments', () => {
  assert.deepEqual(validateMercadoPagoBackUrl('undefined/payment/success', { requireHttps: true }), {
    valid: false,
    reason: 'contains_invalid_token',
  });
});

test('validateMercadoPagoBackUrl rejects empty string', () => {
  assert.deepEqual(validateMercadoPagoBackUrl('', { requireHttps: true }), {
    valid: false,
    reason: 'missing',
  });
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

test('summarizeMercadoPagoPreapproval keeps provider identifiers and init point flags', () => {
  assert.deepEqual(
    summarizeMercadoPagoPreapproval(
      {
        id: 'pre_123',
        collector_id: 3419048697,
        application_id: 'app_123',
        status: 'pending',
        init_point: 'https://www.mercadopago.com.ar/subscriptions/checkout?preapproval_id=pre_123',
      },
      'https://www.mercadopago.com.ar/subscriptions/checkout?preapproval_id=pre_123',
    ),
    {
      preapprovalId: 'pre_123',
      collectorId: 3419048697,
      applicationId: 'app_123',
      status: 'pending',
      hasSandboxInitPoint: false,
      hasInitPoint: true,
      finalCheckoutUrl: 'https://www.mercadopago.com.ar/subscriptions/checkout?preapproval_id=pre_123',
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

test('summarizeMercadoPagoRecurringSubscriptionPayload keeps recurring troubleshooting fields', () => {
  const payload = summarizeMercadoPagoRecurringSubscriptionPayload({
    reason: 'Plan Profesional - Barber Manager',
    external_reference: 'acct_123',
    payer_email: 'buyer@example.com',
    back_url: 'https://example.test/',
    notification_url: 'https://example.test/api/payments/mercado-pago/webhook',
    status: 'pending',
    auto_recurring: {
      frequency: 1,
      frequency_type: 'months',
      transaction_amount: 40000,
      currency_id: 'ARS',
    },
    metadata: {
      accountId: 'acct_123',
      subscriptionId: 'sub_123',
      planId: 'professional_monthly',
      billingCycle: 'monthly',
      provider: 'MERCADO_PAGO',
      source: 'saas_subscription',
      environment: 'sandbox',
    },
  });

  assert.deepEqual(payload, {
    reason: 'Plan Profesional - Barber Manager',
    externalReference: 'acct_123',
    hasExternalReference: true,
    hasPayerEmail: true,
    backUrl: 'https://example.test/',
    backUrlJson: '"https://example.test/"',
    backUrlType: 'string',
    backUrlLength: 'https://example.test/'.length,
    backUrlCharCodes: Array.from('https://example.test/').map((char) => char.charCodeAt(0)),
    hasBackUrlsObject: false,
    hasAutoReturn: false,
    backUrlIsArray: false,
    backUrlIsObject: false,
    notificationUrl: 'https://example.test/api/payments/mercado-pago/webhook',
    status: 'pending',
    frequency: 1,
    frequencyType: 'months',
    transactionAmount: 40000,
    currencyId: 'ARS',
    metadataKeys: ['accountId', 'billingCycle', 'environment', 'planId', 'provider', 'source', 'subscriptionId'],
  });
});

test('summarizeMercadoPagoRecurringSubscriptionPayload includes raw back_url diagnostics', () => {
  const payload = summarizeMercadoPagoRecurringSubscriptionPayload({
    reason: 'Plan Profesional - Barber Manager',
    external_reference: 'acct_123',
    payer_email: 'buyer@example.com',
    back_url: 'https://api.barberos.fashion/api/payments/mercado-pago/return',
    notification_url: 'https://api.barberos.fashion/api/payments/mercado-pago/webhook',
    status: 'pending',
    auto_recurring: {
      frequency: 1,
      frequency_type: 'months',
      transaction_amount: 40000,
      currency_id: 'ARS',
    },
    metadata: { planId: 'professional_monthly' },
  });

  assert.equal(payload.backUrl, 'https://api.barberos.fashion/api/payments/mercado-pago/return');
  assert.equal(payload.backUrlJson, '"https://api.barberos.fashion/api/payments/mercado-pago/return"');
  assert.equal(payload.backUrlType, 'string');
  assert.equal(payload.hasBackUrlsObject, false);
  assert.equal(payload.hasAutoReturn, false);
  assert.equal(payload.backUrlIsArray, false);
  assert.equal(payload.backUrlIsObject, false);
  assert.ok(Array.isArray(payload.backUrlCharCodes));
});

test('mapMercadoPagoStatus maps provider states into subscription states', () => {
  assert.equal(mapMercadoPagoStatus('approved'), 'ACTIVE');
  assert.equal(mapMercadoPagoStatus('rejected'), 'PAYMENT_FAILED');
  assert.equal(mapMercadoPagoStatus('cancelled'), 'PAYMENT_FAILED');
  assert.equal(mapMercadoPagoStatus('refunded'), 'CANCELLED');
  assert.equal(mapMercadoPagoStatus('in_process'), 'PENDING_PAYMENT');
});

test('mapMercadoPagoPreapprovalStatus maps provider states into recurring subscription states', () => {
  assert.equal(mapMercadoPagoPreapprovalStatus('authorized'), 'ACTIVE');
  assert.equal(mapMercadoPagoPreapprovalStatus('pending'), 'PENDING_PAYMENT');
  assert.equal(mapMercadoPagoPreapprovalStatus('paused'), 'SUSPENDED');
  assert.equal(mapMercadoPagoPreapprovalStatus('cancelled'), 'CANCELLED');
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

test('humanizeMercadoPagoApiError explains back_url rejection precisely', () => {
  const message = humanizeMercadoPagoApiError(JSON.stringify({
    message: 'Invalid value for back_url, must be a valid URL',
    status: 400,
  }));

  assert.equal(message, 'Mercado Pago rechazó la URL de retorno configurada. Revisá mercadopago.back_url.');
});

test('humanizeMercadoPagoApiError explains notification_url rejection precisely', () => {
  const message = humanizeMercadoPagoApiError(JSON.stringify({
    message: 'Invalid value for notification_url, must be a valid URL',
    status: 400,
  }));

  assert.equal(message, 'Mercado Pago rechazó la URL de notificación/webhook configurada.');
});

test('humanizeMercadoPagoApiError explains policy-agent unauthorized preapproval failure', () => {
  const message = humanizeMercadoPagoApiError(JSON.stringify({
    message: 'At least one policy returned UNAUTHORIZED.',
    blocked_by: 'PolicyAgent',
    status: 403,
    code: 'PA_UNAUTHORIZED_RESULT_FROM_POLICIES',
  }));

  assert.match(message, /política de autorización de la cuenta o del producto/i);
  assert.match(message, /preapproval/i);
  assert.match(message, /al menos 15/i);
});

test('sanitizeMercadoPagoApiError exposes parsed fields and humanized message', () => {
  const raw = JSON.stringify({
    message: 'invalid back_urls',
    error: 'bad_request',
    cause: [
      {
        code: 'invalid_back_url',
        description: 'back_url must be valid',
      },
    ],
  });

  assert.deepEqual(sanitizeMercadoPagoApiError(raw), {
    message: 'invalid back_urls',
    error: 'bad_request',
    code: null,
    blockedBy: null,
    status: null,
    rejectedField: 'back_url',
    causes: [
      {
        code: 'invalid_back_url',
        description: 'back_url must be valid',
      },
    ],
    raw,
    humanizedMessage: 'Mercado Pago rechazó la URL de retorno configurada. Revisá mercadopago.back_url.',
  });
});

test('sanitizeMercadoPagoApiError exposes policy-agent diagnostics', () => {
  const raw = JSON.stringify({
    message: 'At least one policy returned UNAUTHORIZED.',
    blocked_by: 'PolicyAgent',
    status: 403,
    code: 'PA_UNAUTHORIZED_RESULT_FROM_POLICIES',
  });

  assert.deepEqual(sanitizeMercadoPagoApiError(raw), {
    message: 'At least one policy returned UNAUTHORIZED.',
    error: null,
    code: 'PA_UNAUTHORIZED_RESULT_FROM_POLICIES',
    blockedBy: 'PolicyAgent',
    status: 403,
    rejectedField: null,
    causes: [],
    raw,
    humanizedMessage: 'Mercado Pago rechazó la creación de la suscripción por una política de autorización de la cuenta o del producto. Verificá que la cuenta vendedora tenga habilitado el uso de suscripciones/preapproval, que el pagador sea válido y, para Argentina/ARS, que transaction_amount sea al menos 15.',
  });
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

test('sanitizeMercadoPagoPreapproval keeps recurring fields and masks payer email', () => {
  assert.deepEqual(
    sanitizeMercadoPagoPreapproval({
      id: 'pre_123',
      status: 'authorized',
      external_reference: 'acct_123',
      reason: 'Plan Profesional - Barber Manager',
      back_url: 'https://example.test/payment/pending?provider=mercado_pago&flow=recurring',
      init_point: 'https://www.mercadopago.com/subscriptions/checkout?preapproval_id=pre_123',
      sandbox_init_point: 'https://sandbox.mercadopago.com/subscriptions/checkout?preapproval_id=pre_123',
      date_created: '2026-01-01T00:00:00.000-04:00',
      last_modified: '2026-01-01T00:01:00.000-04:00',
      next_payment_date: '2026-02-01T00:00:00.000-04:00',
      payer_email: 'buyer@example.com',
      auto_recurring: {
        frequency: 1,
        frequency_type: 'months',
        transaction_amount: 40000,
        currency_id: 'ARS',
      },
    }),
    {
      id: 'pre_123',
      status: 'authorized',
      external_reference: 'acct_123',
      reason: 'Plan Profesional - Barber Manager',
      back_url: 'https://example.test/payment/pending?provider=mercado_pago&flow=recurring',
      init_point: 'https://www.mercadopago.com/subscriptions/checkout?preapproval_id=pre_123',
      sandbox_init_point: 'https://sandbox.mercadopago.com/subscriptions/checkout?preapproval_id=pre_123',
      date_created: '2026-01-01T00:00:00.000-04:00',
      last_modified: '2026-01-01T00:01:00.000-04:00',
      next_payment_date: '2026-02-01T00:00:00.000-04:00',
      payer_email_masked: 'bu***@example.com',
      auto_recurring: {
        frequency: 1,
        frequency_type: 'months',
        transaction_amount: 40000,
        currency_id: 'ARS',
      },
    },
  );
});