import assert from 'node:assert/strict';
import test from 'node:test';
import { env } from '../lib/env';
import { prisma } from '../lib/prisma';
import {
  getSubscription,
  mapRebillPaymentStatus,
  mapRebillSubscriptionStatus,
  patchSubscription,
  patchSubscriptionPlan,
  sanitizeRebillApiError,
} from './rebill-api.service';
import { validateRebillConnection } from './rebill-config.service';
import { validateRebillPlanConfig, type RebillPlanConfig } from './rebill-plan-config.service';
import { normalizeRebillSubscriptionState } from './rebill-subscriptions.service';

const rebillSecretKeys = [
  'rebill.secret_key',
  'rebill.public_key',
  'rebill.webhook_secret',
] as const;

const rebillSettingKeys = [
  'rebill.enabled',
  'rebill.env',
  'rebill.api_base_url',
  'rebill.checkout_base_url',
  'rebill.webhook_url',
  'rebill.allow_plan_sync',
  'rebill.last_error',
] as const;

async function cleanupRebillConfig() {
  await prisma.systemSecret.deleteMany({ where: { key: { in: [...rebillSecretKeys] } } });
  await prisma.systemSetting.deleteMany({ where: { key: { in: [...rebillSettingKeys] } } });
  await prisma.technicalAuditLog.deleteMany({
    where: {
      OR: [
        { entityType: 'SystemSecret' },
        { entityType: 'SystemSetting' },
      ],
    },
  });
}

test.beforeEach(async () => {
  await cleanupRebillConfig();
});

test.after(async () => {
  await cleanupRebillConfig();
  await prisma.$disconnect();
});

function buildConfig(): RebillPlanConfig {
  return {
    monthly: {
      enabled: true,
      remotePlanIdSandbox: null,
      remotePlanIdProduction: null,
      syncStatus: 'NOT_SYNCED',
      lastSyncedAt: null,
      lastError: null,
      currencies: [
        { currency: 'ARS', amount: 10000, enabled: true, isDefault: true },
        { currency: 'BRL', amount: 0, enabled: false, isDefault: false },
        { currency: 'CLP', amount: 0, enabled: false, isDefault: false },
        { currency: 'COP', amount: 0, enabled: false, isDefault: false },
        { currency: 'MXN', amount: 0, enabled: false, isDefault: false },
        { currency: 'PEN', amount: 0, enabled: false, isDefault: false },
      ],
    },
    annual: {
      enabled: false,
      remotePlanIdSandbox: null,
      remotePlanIdProduction: null,
      syncStatus: 'NOT_SYNCED',
      lastSyncedAt: null,
      lastError: null,
      currencies: [
        { currency: 'ARS', amount: 100000, enabled: false, isDefault: true },
        { currency: 'BRL', amount: 0, enabled: false, isDefault: false },
        { currency: 'CLP', amount: 0, enabled: false, isDefault: false },
        { currency: 'COP', amount: 0, enabled: false, isDefault: false },
        { currency: 'MXN', amount: 0, enabled: false, isDefault: false },
        { currency: 'PEN', amount: 0, enabled: false, isDefault: false },
      ],
    },
  };
}

test('sanitizeRebillApiError keeps the public message', () => {
  assert.deepEqual(
    sanitizeRebillApiError(JSON.stringify({ statusCode: 401, message: 'Invalid API key' })),
    {
      raw: JSON.stringify({ statusCode: 401, message: 'Invalid API key' }),
      message: 'Invalid API key',
      code: '401',
      traceId: null,
      validationErrors: null,
      body: {
        statusCode: 401,
        message: 'Invalid API key',
      },
      bodyPreview: null,
    },
  );
});

test('mapRebill statuses normalizes subscription and payment states', () => {
  assert.equal(mapRebillSubscriptionStatus('active'), 'ACTIVE');
  assert.equal(mapRebillSubscriptionStatus('paused'), 'PAUSED');
  assert.equal(mapRebillSubscriptionStatus('retrying'), 'PAST_DUE');
  assert.equal(mapRebillSubscriptionStatus('processing'), 'PENDING_PAYMENT');
  assert.equal(mapRebillPaymentStatus('approved'), 'ACTIVE');
  assert.equal(mapRebillPaymentStatus('rejected'), 'PAYMENT_FAILED');
});

test('getSubscription uses the Rebill subscription endpoint', async () => {
  const previousEnabled = env.REBILL_ENABLED;
  const previousSecretKey = env.REBILL_SECRET_KEY;
  const previousApiBaseUrl = env.REBILL_API_BASE_URL;
  const originalFetch = global.fetch;
  let requestedUrl: string | null = null;
  let requestedMethod: string | null = null;

  env.REBILL_ENABLED = true;
  env.REBILL_SECRET_KEY = 'sk_test_ok';
  env.REBILL_API_BASE_URL = 'https://api.rebill.com/v3';
  global.fetch = (async (input, init) => {
    requestedUrl = String(input);
    requestedMethod = init?.method ?? 'GET';
    return new Response(JSON.stringify({ id: 'sub_test_123', status: 'active' }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  }) as typeof global.fetch;

  try {
    const response = await getSubscription('sub_test_123');
    assert.equal(requestedUrl, 'https://api.rebill.com/v3/subscriptions/sub_test_123');
    assert.equal(requestedMethod, 'GET');
    assert.equal(response.id, 'sub_test_123');
  } finally {
    global.fetch = originalFetch;
    env.REBILL_ENABLED = previousEnabled;
    env.REBILL_SECRET_KEY = previousSecretKey;
    env.REBILL_API_BASE_URL = previousApiBaseUrl;
  }
});

test('patchSubscription sends a paused status payload', async () => {
  const previousEnabled = env.REBILL_ENABLED;
  const previousSecretKey = env.REBILL_SECRET_KEY;
  const previousApiBaseUrl = env.REBILL_API_BASE_URL;
  const originalFetch = global.fetch;
  let requestedUrl: string | null = null;
  let requestedMethod: string | null = null;
  let requestedBody: string | null = null;

  env.REBILL_ENABLED = true;
  env.REBILL_SECRET_KEY = 'sk_test_ok';
  env.REBILL_API_BASE_URL = 'https://api.rebill.com/v3';
  global.fetch = (async (input, init) => {
    requestedUrl = String(input);
    requestedMethod = init?.method ?? 'GET';
    requestedBody = typeof init?.body === 'string' ? init.body : null;
    return new Response(JSON.stringify({ id: 'sub_test_123', status: 'paused' }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  }) as typeof global.fetch;

  try {
    await patchSubscription('sub_test_123', { status: 'paused' });
    assert.equal(requestedUrl, 'https://api.rebill.com/v3/subscriptions/sub_test_123');
    assert.equal(requestedMethod, 'PATCH');
    assert.equal(requestedBody, JSON.stringify({ status: 'paused' }));
  } finally {
    global.fetch = originalFetch;
    env.REBILL_ENABLED = previousEnabled;
    env.REBILL_SECRET_KEY = previousSecretKey;
    env.REBILL_API_BASE_URL = previousApiBaseUrl;
  }
});

test('patchSubscription sends cancelled and active status payloads', async () => {
  const previousEnabled = env.REBILL_ENABLED;
  const previousSecretKey = env.REBILL_SECRET_KEY;
  const previousApiBaseUrl = env.REBILL_API_BASE_URL;
  const originalFetch = global.fetch;
  const bodies: string[] = [];

  env.REBILL_ENABLED = true;
  env.REBILL_SECRET_KEY = 'sk_test_ok';
  env.REBILL_API_BASE_URL = 'https://api.rebill.com/v3';
  global.fetch = (async (_input, init) => {
    if (typeof init?.body === 'string') {
      bodies.push(init.body);
    }

    return new Response(JSON.stringify({ id: 'sub_test_123', status: 'active' }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  }) as typeof global.fetch;

  try {
    await patchSubscription('sub_test_123', { status: 'cancelled' });
    await patchSubscription('sub_test_123', { status: 'active' });
    assert.deepEqual(bodies, [
      JSON.stringify({ status: 'cancelled' }),
      JSON.stringify({ status: 'active' }),
    ]);
  } finally {
    global.fetch = originalFetch;
    env.REBILL_ENABLED = previousEnabled;
    env.REBILL_SECRET_KEY = previousSecretKey;
    env.REBILL_API_BASE_URL = previousApiBaseUrl;
  }
});

test('patchSubscriptionPlan sends the new plan payload', async () => {
  const previousEnabled = env.REBILL_ENABLED;
  const previousSecretKey = env.REBILL_SECRET_KEY;
  const previousApiBaseUrl = env.REBILL_API_BASE_URL;
  const originalFetch = global.fetch;
  let requestedUrl: string | null = null;
  let requestedMethod: string | null = null;
  let requestedBody: string | null = null;

  env.REBILL_ENABLED = true;
  env.REBILL_SECRET_KEY = 'sk_test_ok';
  env.REBILL_API_BASE_URL = 'https://api.rebill.com/v3';
  global.fetch = (async (input, init) => {
    requestedUrl = String(input);
    requestedMethod = init?.method ?? 'GET';
    requestedBody = typeof init?.body === 'string' ? init.body : null;
    return new Response(JSON.stringify({ id: 'sub_test_123', status: 'active', plan: { id: 'pln_new_123' } }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  }) as typeof global.fetch;

  try {
    await patchSubscriptionPlan('sub_test_123', { planId: 'pln_new_123' });
    assert.equal(requestedUrl, 'https://api.rebill.com/v3/subscriptions/sub_test_123/plan');
    assert.equal(requestedMethod, 'PATCH');
    assert.equal(requestedBody, JSON.stringify({ planId: 'pln_new_123' }));
  } finally {
    global.fetch = originalFetch;
    env.REBILL_ENABLED = previousEnabled;
    env.REBILL_SECRET_KEY = previousSecretKey;
    env.REBILL_API_BASE_URL = previousApiBaseUrl;
  }
});

test('Rebill subscription requests sanitize 400 401 and 404 errors', async () => {
  const previousEnabled = env.REBILL_ENABLED;
  const previousSecretKey = env.REBILL_SECRET_KEY;
  const previousApiBaseUrl = env.REBILL_API_BASE_URL;
  const originalFetch = global.fetch;
  const statuses = [400, 401, 404];
  let call = 0;

  env.REBILL_ENABLED = true;
  env.REBILL_SECRET_KEY = 'sk_test_ok';
  env.REBILL_API_BASE_URL = 'https://api.rebill.com/v3';
  global.fetch = (async () => {
    const status = statuses[call++] ?? 500;
    return new Response(JSON.stringify({ statusCode: status, message: `error_${status}` }), {
      status,
      headers: { 'Content-Type': 'application/json' },
    });
  }) as typeof global.fetch;

  try {
    await assert.rejects(() => patchSubscription('sub_test_123', { status: 'paused' }), /error_400/);
    await assert.rejects(() => getSubscription('sub_test_123'), /error_401/);
    await assert.rejects(() => patchSubscriptionPlan('sub_test_123', { planId: 'pln_new_123' }), /error_404/);
  } finally {
    global.fetch = originalFetch;
    env.REBILL_ENABLED = previousEnabled;
    env.REBILL_SECRET_KEY = previousSecretKey;
    env.REBILL_API_BASE_URL = previousApiBaseUrl;
  }
});

test('normalizeRebillSubscriptionState maps Rebill lifecycle states', () => {
  assert.equal(normalizeRebillSubscriptionState({ remote: { id: 'sub_1', status: 'active' } }).internalStatus, 'ACTIVE');
  assert.equal(normalizeRebillSubscriptionState({ remote: { id: 'sub_1', status: 'paused' } }).internalStatus, 'PAUSED');
  assert.equal(normalizeRebillSubscriptionState({ remote: { id: 'sub_1', status: 'retrying' } }).internalStatus, 'PAST_DUE');
  assert.equal(normalizeRebillSubscriptionState({ remote: { id: 'sub_1', status: 'defaulted' } }).internalStatus, 'SUSPENDED');
  assert.equal(normalizeRebillSubscriptionState({ remote: { id: 'sub_1', status: 'cancelled' } }).internalStatus, 'CANCELLED');
  assert.equal(normalizeRebillSubscriptionState({ remote: { id: 'sub_1', status: 'finished' } }).internalStatus, 'CANCELLED');
  assert.equal(
    normalizeRebillSubscriptionState({ remote: { id: 'sub_1', status: 'processing' }, currentStatus: 'ACTIVE' }).internalStatus,
    'ACTIVE',
  );
  assert.equal(
    normalizeRebillSubscriptionState({ remote: { id: 'sub_1', status: 'processing' } }).internalStatus,
    'PENDING_ACTIVATION',
  );
});

test('validateRebillConnection refuses disabled provider without calling fetch', async () => {
  const previousEnabled = env.REBILL_ENABLED;
  const previousSecretKey = env.REBILL_SECRET_KEY;
  const previousPublicKey = env.REBILL_PUBLIC_KEY;
  const previousWebhookSecret = env.REBILL_WEBHOOK_SECRET;
  const previousWebhookUrl = env.REBILL_WEBHOOK_URL;
  const originalFetch = global.fetch;
  let fetchCalled = false;

  env.REBILL_ENABLED = false;
  env.REBILL_SECRET_KEY = 'sk_test_disabled';
  env.REBILL_PUBLIC_KEY = 'pk_test_disabled';
  env.REBILL_WEBHOOK_SECRET = 'whsec_disabled';
  env.REBILL_WEBHOOK_URL = 'https://api.example.com/rebill/webhook';
  global.fetch = (async () => {
    fetchCalled = true;
    throw new Error('fetch should not be called');
  }) as typeof global.fetch;

  try {
    await assert.rejects(() => validateRebillConnection(), /deshabilitado/i);
    assert.equal(fetchCalled, false);
  } finally {
    global.fetch = originalFetch;
    env.REBILL_ENABLED = previousEnabled;
    env.REBILL_SECRET_KEY = previousSecretKey;
    env.REBILL_PUBLIC_KEY = previousPublicKey;
    env.REBILL_WEBHOOK_SECRET = previousWebhookSecret;
    env.REBILL_WEBHOOK_URL = previousWebhookUrl;
  }
});

test('validateRebillConnection refuses missing key without calling fetch', async () => {
  const previousEnabled = env.REBILL_ENABLED;
  const previousSecretKey = env.REBILL_SECRET_KEY;
  const previousPublicKey = env.REBILL_PUBLIC_KEY;
  const previousWebhookSecret = env.REBILL_WEBHOOK_SECRET;
  const previousWebhookUrl = env.REBILL_WEBHOOK_URL;
  const originalFetch = global.fetch;
  let fetchCalled = false;

  env.REBILL_ENABLED = true;
  env.REBILL_SECRET_KEY = undefined;
  env.REBILL_PUBLIC_KEY = 'pk_test_missing';
  env.REBILL_WEBHOOK_SECRET = 'whsec_missing';
  env.REBILL_WEBHOOK_URL = 'https://api.example.com/rebill/webhook';
  global.fetch = (async () => {
    fetchCalled = true;
    throw new Error('fetch should not be called');
  }) as typeof global.fetch;

  try {
    await assert.rejects(() => validateRebillConnection(), /Falta REBILL_SECRET_KEY/i);
    assert.equal(fetchCalled, false);
  } finally {
    global.fetch = originalFetch;
    env.REBILL_ENABLED = previousEnabled;
    env.REBILL_SECRET_KEY = previousSecretKey;
    env.REBILL_PUBLIC_KEY = previousPublicKey;
    env.REBILL_WEBHOOK_SECRET = previousWebhookSecret;
    env.REBILL_WEBHOOK_URL = previousWebhookUrl;
  }
});

test('validateRebillConnection uses organizations/me on the configured v3 API base', async () => {
  const previousEnabled = env.REBILL_ENABLED;
  const previousSecretKey = env.REBILL_SECRET_KEY;
  const previousPublicKey = env.REBILL_PUBLIC_KEY;
  const previousWebhookUrl = env.REBILL_WEBHOOK_URL;
  const previousApiBaseUrl = env.REBILL_API_BASE_URL;
  const originalFetch = global.fetch;
  let requestedUrl: string | null = null;

  env.REBILL_ENABLED = true;
  env.REBILL_SECRET_KEY = 'sk_test_ok';
  env.REBILL_PUBLIC_KEY = 'pk_test_ok';
  env.REBILL_WEBHOOK_URL = 'https://api.example.com/rebill/webhook';
  env.REBILL_API_BASE_URL = 'https://api.rebill.com/v3';
  global.fetch = (async (input) => {
    requestedUrl = String(input);
    return new Response(JSON.stringify({
      id: 'test_org_123',
      name: 'Barberos Sandbox',
      alias: 'barberos-sandbox',
      status: 'active',
      environment: 'sandbox',
    }), { status: 200, headers: { 'Content-Type': 'application/json' } });
  }) as typeof global.fetch;

  try {
    const result = await validateRebillConnection();
    assert.equal(requestedUrl, 'https://api.rebill.com/v3/organizations/me');
    assert.equal(result.organization.id, 'test_org_123');
    assert.equal(result.organization.environment, 'sandbox');
  } finally {
    global.fetch = originalFetch;
    env.REBILL_ENABLED = previousEnabled;
    env.REBILL_SECRET_KEY = previousSecretKey;
    env.REBILL_PUBLIC_KEY = previousPublicKey;
    env.REBILL_WEBHOOK_URL = previousWebhookUrl;
    env.REBILL_API_BASE_URL = previousApiBaseUrl;
  }
});

test('validateRebillPlanConfig accepts at least one active default currency', () => {
  assert.doesNotThrow(() => validateRebillPlanConfig(buildConfig()));
});

test('validateRebillPlanConfig rejects enabled cycle without active currency', () => {
  const config = buildConfig();
  config.monthly.currencies = config.monthly.currencies.map((entry) => ({ ...entry, enabled: false, isDefault: false }));

  assert.throws(() => validateRebillPlanConfig(config), /activá al menos una moneda/i);
});

test('validateRebillPlanConfig rejects active currency with non-positive amount', () => {
  const config = buildConfig();
  config.monthly.currencies[0] = { ...config.monthly.currencies[0], amount: 0 };

  assert.throws(() => validateRebillPlanConfig(config), /importe mayor a cero/i);
});
