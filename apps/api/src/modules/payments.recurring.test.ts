import assert from 'node:assert/strict';
import test from 'node:test';
import bcrypt from 'bcryptjs';
import { applyTestEnvOverrides } from '../scripts/test-env';

applyTestEnvOverrides();

let buildServer: typeof import('../server').buildServer;
let prisma: typeof import('../lib/prisma').prisma;
let env: typeof import('../lib/env').env;
let systemSettingsService: typeof import('../services/system-settings.service').systemSettingsService;
let setAccountSubscriptionProviderOverride: typeof import('../services/subscription-provider-selection.service').setAccountSubscriptionProviderOverride;
let subscriptionProviderOverrideKeyPrefix: typeof import('../services/subscription-provider-selection.service').subscriptionProviderOverrideKeyPrefix;
let subscriptionProviderPolicySettingKey: typeof import('../services/subscription-provider-selection.service').subscriptionProviderPolicySettingKey;

type Fixture = {
  userId: string;
  email: string;
  accountId: string;
  barberiaId: string;
  sucursalId: string;
  subscriptionId: string;
  externalReference: string;
};

test.beforeEach(async () => {
  process.env.MERCADOPAGO_ENV = 'sandbox';
  process.env.MERCADOPAGO_ACCESS_TOKEN = 'TEST-ACCESS-TOKEN';
  process.env.MERCADOPAGO_PUBLIC_KEY = 'TEST-PUBLIC-KEY';
  process.env.MERCADOPAGO_BACK_URL = 'https://app.barber.test/payment/mercadopago/return';
  process.env.MERCADOPAGO_NOTIFICATION_URL = 'https://api.barber.test/api/payments/mercado-pago/webhook';
  process.env.MERCADOPAGO_SELLER_USER_ID = '123456';
  process.env.MERCADOPAGO_SUCCESS_URL = 'https://app.barber.test/payment/success';
  process.env.MERCADOPAGO_FAILURE_URL = 'https://app.barber.test/payment/failure';
  process.env.MERCADOPAGO_PENDING_URL = 'https://app.barber.test/payment/pending';
  process.env.MERCADOPAGO_ENABLED_COUNTRIES = 'AR,UY,CL';

  if (!buildServer || !prisma || !env || !systemSettingsService || !setAccountSubscriptionProviderOverride || !subscriptionProviderOverrideKeyPrefix || !subscriptionProviderPolicySettingKey) {
    ({ buildServer } = await import('../server'));
    ({ prisma } = await import('../lib/prisma'));
    ({ env } = await import('../lib/env'));
    ({ systemSettingsService } = await import('../services/system-settings.service'));
    ({
      setAccountSubscriptionProviderOverride,
      subscriptionProviderOverrideKeyPrefix,
      subscriptionProviderPolicySettingKey,
    } = await import('../services/subscription-provider-selection.service'));
  }

  env.MERCADOPAGO_ENV = 'sandbox';
  env.MERCADOPAGO_ACCESS_TOKEN = 'TEST-ACCESS-TOKEN';
  env.MERCADOPAGO_PUBLIC_KEY = 'TEST-PUBLIC-KEY';
  env.MERCADOPAGO_BACK_URL = 'https://app.barber.test/payment/mercadopago/return';
  env.MERCADOPAGO_NOTIFICATION_URL = 'https://api.barber.test/api/payments/mercado-pago/webhook';
  env.MERCADOPAGO_SELLER_USER_ID = '123456';
  env.MERCADOPAGO_SUCCESS_URL = 'https://app.barber.test/payment/success';
  env.MERCADOPAGO_FAILURE_URL = 'https://app.barber.test/payment/failure';
  env.MERCADOPAGO_PENDING_URL = 'https://app.barber.test/payment/pending';
  env.MERCADOPAGO_ENABLED_COUNTRIES = 'AR,UY,CL';
  env.MERCADOPAGO_HIGH_RISK_RETRY_COOLDOWN_HOURS = 24;
  env.MERCADOPAGO_RECURRING_CREATE_PENDING_ENABLED = false;
  env.REBILL_ENABLED = false;
  env.REBILL_ENV = 'sandbox';
  env.REBILL_API_BASE_URL = 'https://api.rebill.com/v3';
  env.REBILL_CHECKOUT_BASE_URL = '';
  env.REBILL_SECRET_KEY = undefined;
  env.REBILL_PUBLIC_KEY = undefined;
  env.REBILL_WEBHOOK_URL = undefined;

  await cleanupProviderSelectionSettings();
});

test.after(async () => {
  await cleanupProviderSelectionSettings();
  await prisma?.$disconnect();
});

async function cleanupProviderSelectionSettings() {
  if (!prisma) {
    return;
  }

  await prisma.systemSetting.deleteMany({
    where: {
      OR: [
        { key: subscriptionProviderPolicySettingKey ?? 'payments.subscriptionProviderPolicy' },
        { key: { startsWith: subscriptionProviderOverrideKeyPrefix ?? 'payments.subscriptionProviderOverride.' } },
        { key: { startsWith: 'rebill.plan.' } },
        { key: { startsWith: 'rebill.' } },
      ],
    },
  });
  await prisma.systemSecret.deleteMany({
    where: {
      key: {
        in: ['rebill.secret_key', 'rebill.public_key', 'rebill.webhook_secret'],
      },
    },
  });
}

function enableRebillRuntimeForTests() {
  env.REBILL_ENABLED = true;
  env.REBILL_ENV = 'sandbox';
  env.REBILL_API_BASE_URL = 'https://api.rebill.com/v3';
  env.REBILL_CHECKOUT_BASE_URL = 'https://pay.rebill.com/barberos-sandbox';
  env.REBILL_SECRET_KEY = 'TEST-REBILL-SECRET';
  env.REBILL_PUBLIC_KEY = 'TEST-REBILL-PUBLIC';
  env.REBILL_WEBHOOK_URL = 'https://api.barber.test/api/payments/rebill/webhook';
}

async function setRebillPlanConfigForTest(input: {
  plan: 'INITIAL' | 'PROFESSIONAL' | 'MULTI_BRANCH';
  currency: 'ARS' | 'BRL' | 'CLP' | 'COP' | 'MXN' | 'PEN';
  remotePlanIdSandbox?: string | null;
  monthlyAmount?: number;
}) {
  const otherCurrencies = ['ARS', 'BRL', 'CLP', 'COP', 'MXN', 'PEN']
    .filter((currency) => currency !== input.currency)
    .map((currency) => ({ currency, amount: 0, enabled: false, isDefault: false }));

  await systemSettingsService.setSetting({
    key: `rebill.plan.${input.plan}`,
    value: 'v1',
    category: 'payments.rebill.plans',
    metadataJson: {
      monthly: {
        enabled: true,
        remotePlanIdSandbox: input.remotePlanIdSandbox ?? null,
        remotePlanIdProduction: null,
        syncStatus: input.remotePlanIdSandbox ? 'SYNCED' : 'NOT_SYNCED',
        lastSyncedAt: input.remotePlanIdSandbox ? '2026-05-28T10:00:00.000Z' : null,
        lastError: null,
        currencies: [
          { currency: input.currency, amount: input.monthlyAmount ?? 30000, enabled: true, isDefault: true },
          ...otherCurrencies,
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
          { currency: input.currency, amount: 0, enabled: false, isDefault: true },
          ...otherCurrencies,
        ],
      },
    },
  });
}

async function createFixture(input?: {
  plan?: 'INITIAL' | 'PROFESSIONAL' | 'MULTI_BRANCH';
  provider?: 'MERCADO_PAGO' | 'REBILL' | 'MANUAL' | null;
  providerReferenceId?: string | null;
  countryCode?: string;
  status?: 'TRIAL' | 'PENDING_PAYMENT' | 'PENDING_ACTIVATION' | 'ACTIVE' | 'PAUSED' | 'PAST_DUE' | 'GRACE_PERIOD' | 'PAYMENT_FAILED' | 'SUSPENDED' | 'CANCELLED';
  checkoutUrl?: string | null;
  activatedAt?: Date | null;
}): Promise<Fixture> {
  const suffix = `recurring-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const passwordHash = await bcrypt.hash('Segura1234!Aa', 10);
  const plan = input?.plan ?? 'PROFESSIONAL';
  const provider = input?.provider === undefined ? (plan === 'INITIAL' ? null : 'MERCADO_PAGO') : input.provider;
  const providerReferenceId = input?.providerReferenceId === undefined
    ? provider === 'MERCADO_PAGO'
      ? 'pre_active'
      : provider === 'REBILL'
        ? 'sub_active'
        : null
    : input.providerReferenceId;
  const email = process.env.MERCADOPAGO_ENV === 'sandbox'
    ? `test_user_${suffix.replace(/[^a-z0-9]/gi, '').toLowerCase()}@testuser.com`
    : `owner-${suffix}@example.com`;

  const user = await prisma.usuario.create({
    data: {
      nombre: 'Owner',
      apellido: 'Recurring',
      email,
      passwordHash,
    },
  });

  const externalReference = `acct-${suffix}`;
  const account = await prisma.cuenta.create({
    data: {
      ownerId: user.id,
      plan,
      businessName: `Cuenta ${suffix}`,
      slug: `cuenta-${suffix}`,
      countryCode: input?.countryCode ?? 'AR',
      branding: { create: { businessName: `Cuenta ${suffix}` } },
      subscription: {
        create: {
          plan,
          countryCode: input?.countryCode ?? 'AR',
          status: input?.status ?? (plan === 'INITIAL' ? 'TRIAL' : 'ACTIVE'),
          provider,
          externalReference,
          providerReferenceType: providerReferenceId
            ? provider === 'REBILL'
              ? 'REBILL_SUBSCRIPTION'
              : provider === 'MERCADO_PAGO'
                ? 'PREAPPROVAL'
                : null
            : null,
          providerReferenceId,
          checkoutUrl: input?.checkoutUrl,
          activatedAt: input?.activatedAt ?? null,
        },
      },
    },
    include: {
      subscription: true,
      barberias: {
        include: {
          sucursales: true,
        },
      },
    },
  });

  const barberia = await prisma.barberia.create({
    data: {
      cuentaId: account.id,
      nombre: `Barberia ${suffix}`,
      sucursales: {
        create: {
          nombre: 'Casa Central',
        },
      },
      usuarios: {
        create: {
          usuarioId: user.id,
          rol: 'OWNER',
        },
      },
    },
    include: {
      sucursales: true,
    },
  });

  return {
    userId: user.id,
    email: user.email,
    accountId: account.id,
    barberiaId: barberia.id,
    sucursalId: barberia.sucursales[0].id,
    subscriptionId: account.subscription!.id,
    externalReference,
  };
}

async function cleanupFixture(fixture: Fixture) {
  await prisma.appNotification.deleteMany({ where: { cuentaId: fixture.accountId } });
  await prisma.paymentWebhookEvent.deleteMany({ where: { accountId: fixture.accountId } });
  await prisma.accountSubscriptionChange.deleteMany({ where: { accountId: fixture.accountId } });
  await prisma.technicalAuditLog.deleteMany({ where: { OR: [{ entityId: fixture.subscriptionId }, { entityId: fixture.accountId }] } });
  await prisma.usuarioBarberia.deleteMany({ where: { barberiaId: fixture.barberiaId } });
  await prisma.sucursal.deleteMany({ where: { barberiaId: fixture.barberiaId } });
  await prisma.barberia.deleteMany({ where: { id: fixture.barberiaId } });
  await prisma.accountBranding.deleteMany({ where: { accountId: fixture.accountId } });
  await prisma.accountSubscription.deleteMany({ where: { accountId: fixture.accountId } });
  await prisma.cuenta.deleteMany({ where: { id: fixture.accountId } });
  await prisma.usuario.deleteMany({ where: { id: fixture.userId } });
}

function authHeader(app: Awaited<ReturnType<typeof buildServer>>, input: { id: string; email: string }) {
  const token = app.jwt.sign({
    sub: input.id,
    email: input.email,
  });

  return { authorization: `Bearer ${token}` };
}

function jsonResponse(payload: unknown) {
  return new Response(JSON.stringify(payload), { status: 200, headers: { 'Content-Type': 'application/json' } });
}

test('POST /api/payments/mercado-pago/recurring-subscriptions crea una suscripción recurrente y persiste el preapproval', async () => {
  const app = await buildServer();
  const fixture = await createFixture();
  const originalFetch = globalThis.fetch;
  let preapprovalRequestBody: Record<string, unknown> | null = null;
  let preapprovalMeliSessionId: string | null = null;

  globalThis.fetch = async (input, init) => {
    const url = String(input);
    if (url === 'https://api.mercadopago.com/users/me') {
      return jsonResponse({
        id: 123456,
        nickname: 'TESTSELLER',
        email: 'seller@testuser.com',
        country_id: 'AR',
      });
    }

    if (url === 'https://api.mercadopago.com/preapproval') {
      preapprovalRequestBody = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
      preapprovalMeliSessionId = new Headers(init?.headers).get('x-meli-session-id');
      return new Response(JSON.stringify({
        id: 'pre_123',
        status: 'pending',
        init_point: 'https://www.mercadopago.com/subscriptions/checkout?preapproval_id=pre_123',
        sandbox_init_point: 'https://sandbox.mercadopago.com/subscriptions/checkout?preapproval_id=pre_123',
        next_payment_date: '2026-06-22T10:00:00.000-03:00',
        auto_recurring: {
          frequency: 1,
          frequency_type: 'months',
          transaction_amount: 60000,
          currency_id: 'ARS',
        },
      }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }

    throw new Error(`Unexpected fetch URL: ${url}`);
  };

  try {
    const response = await app.inject({
      method: 'POST',
      url: '/api/payments/mercado-pago/recurring-subscriptions',
      headers: authHeader(app, {
        id: fixture.userId,
        email: fixture.email,
      }),
      payload: {
        accountId: fixture.accountId,
        planId: 'multi_branch_monthly',
        billingCycle: 'monthly',
        country: 'AR',
        deviceSessionId: 'device-session-123456',
      },
    });

    assert.equal(response.statusCode, 200);
    const body = response.json();
    assert.equal(body.checkoutUrl, 'https://www.mercadopago.com/subscriptions/checkout?preapproval_id=pre_123');
    assert.equal(body.subscription.plan, 'MULTI_BRANCH');
    assert.equal(body.subscription.providerReferenceType, 'PREAPPROVAL');
    assert.equal(body.subscription.providerReferenceId, 'pre_123');
    assert.equal(body.subscription.status, 'PENDING_PAYMENT');
    assert.equal(preapprovalRequestBody?.['payer_email'], fixture.email);
    assert.equal(preapprovalRequestBody?.['back_url'], 'https://app.barber.test/payment/mercadopago/return');
    assert.equal(typeof preapprovalRequestBody?.['back_url'], 'string');
    assert.deepEqual(Object.keys(preapprovalRequestBody ?? {}).sort(), ['auto_recurring', 'back_url', 'external_reference', 'metadata', 'payer_email', 'reason']);
    assert.equal('notification_url' in (preapprovalRequestBody ?? {}), false);
    assert.equal(preapprovalRequestBody?.['external_reference'], fixture.externalReference);
    assert.deepEqual(preapprovalRequestBody?.['metadata'], {
      accountId: fixture.accountId,
      subscriptionId: fixture.subscriptionId,
      planId: 'multi_branch_monthly',
      billingCycle: 'monthly',
      provider: 'MERCADO_PAGO',
      source: 'saas_subscription',
      environment: 'sandbox',
    });
    assert.equal('email' in ((preapprovalRequestBody?.['metadata'] as Record<string, unknown>) ?? {}), false);
    assert.equal('phone' in ((preapprovalRequestBody?.['metadata'] as Record<string, unknown>) ?? {}), false);
    assert.equal('address' in ((preapprovalRequestBody?.['metadata'] as Record<string, unknown>) ?? {}), false);
    assert.equal('cuit' in ((preapprovalRequestBody?.['metadata'] as Record<string, unknown>) ?? {}), false);
    assert.equal('status' in (preapprovalRequestBody ?? {}), false);
    assert.equal(preapprovalMeliSessionId, 'device-session-123456');

    const subscription = await prisma.accountSubscription.findUniqueOrThrow({ where: { accountId: fixture.accountId } });
    const account = await prisma.cuenta.findUniqueOrThrow({ where: { id: fixture.accountId } });
    assert.equal(subscription.plan, 'MULTI_BRANCH');
    assert.equal(subscription.providerReferenceType, 'PREAPPROVAL');
    assert.equal(subscription.providerReferenceId, 'pre_123');
    assert.equal(subscription.recurringAmount, 60000);
    assert.equal(account.plan, 'PROFESSIONAL');
  } finally {
    globalThis.fetch = originalFetch;
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('POST /api/payments/mercado-pago/recurring-subscriptions mantiene deviceSessionId opcional', async () => {
  const app = await buildServer();
  const fixture = await createFixture();
  const originalFetch = globalThis.fetch;
  let preapprovalRequestBody: Record<string, unknown> | null = null;
  let preapprovalMeliSessionId: string | null = null;

  globalThis.fetch = async (input, init) => {
    const url = String(input);
    if (url === 'https://api.mercadopago.com/users/me') {
      return jsonResponse({
        id: 123456,
        nickname: 'TESTSELLER',
        email: 'seller@testuser.com',
        country_id: 'AR',
      });
    }

    if (url === 'https://api.mercadopago.com/preapproval') {
      preapprovalRequestBody = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
      preapprovalMeliSessionId = new Headers(init?.headers).get('x-meli-session-id');
      return jsonResponse({
        id: 'pre_without_device',
        status: 'pending',
        init_point: 'https://www.mercadopago.com/subscriptions/checkout?preapproval_id=pre_without_device',
        sandbox_init_point: 'https://sandbox.mercadopago.com/subscriptions/checkout?preapproval_id=pre_without_device',
        next_payment_date: '2026-06-22T10:00:00.000-03:00',
        auto_recurring: {
          frequency: 1,
          frequency_type: 'months',
          transaction_amount: 60000,
          currency_id: 'ARS',
        },
      });
    }

    throw new Error(`Unexpected fetch URL: ${url}`);
  };

  try {
    const response = await app.inject({
      method: 'POST',
      url: '/api/payments/mercado-pago/recurring-subscriptions',
      headers: authHeader(app, {
        id: fixture.userId,
        email: fixture.email,
      }),
      payload: {
        accountId: fixture.accountId,
        planId: 'multi_branch_monthly',
        billingCycle: 'monthly',
        country: 'AR',
      },
    });

    assert.equal(response.statusCode, 200);
    assert.equal(preapprovalMeliSessionId, null);
    assert.equal(preapprovalRequestBody?.['external_reference'], fixture.externalReference);
    assert.deepEqual(preapprovalRequestBody?.['metadata'], {
      accountId: fixture.accountId,
      subscriptionId: fixture.subscriptionId,
      planId: 'multi_branch_monthly',
      billingCycle: 'monthly',
      provider: 'MERCADO_PAGO',
      source: 'saas_subscription',
      environment: 'sandbox',
    });
  } finally {
    globalThis.fetch = originalFetch;
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('POST /api/payments/mercado-pago/recurring-subscriptions bloquea reintentos inmediatos por cc_rejected_high_risk', async () => {
  const app = await buildServer();
  const fixture = await createFixture({ plan: 'PROFESSIONAL', provider: 'MERCADO_PAGO', providerReferenceId: 'pre_risk', status: 'PENDING_PAYMENT' });
  const lastPaymentAt = new Date(Date.now() - (60 * 60 * 1000));
  const expectedRetryAvailableAt = new Date(lastPaymentAt.getTime() + (24 * 60 * 60 * 1000)).toISOString();

  await prisma.accountSubscription.update({
    where: { accountId: fixture.accountId },
    data: {
      checkoutUrl: null,
      lastProviderStatus: 'rejected',
      lastPaymentStatus: 'cc_rejected_high_risk',
      lastPaymentAt,
    },
  });

  try {
    const response = await app.inject({
      method: 'POST',
      url: '/api/payments/mercado-pago/recurring-subscriptions',
      headers: authHeader(app, { id: fixture.userId, email: fixture.email }),
      payload: {
        accountId: fixture.accountId,
        planId: 'professional_monthly',
        billingCycle: 'monthly',
        country: 'AR',
      },
    });

    assert.equal(response.statusCode, 429);
    const body = response.json();
    assert.match(body.message, /validación de seguridad/i);
    assert.equal(body.subscription.paymentRetryBlockedReason, 'cc_rejected_high_risk');
    assert.equal(body.subscription.paymentRetryBlockedUntil, expectedRetryAvailableAt);
  } finally {
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('POST /api/payments/mercado-pago/recurring-subscriptions crea un nuevo preapproval si la suscripción inicial quedó cancelada antes de activarse y no hay cooldown', async () => {
  const app = await buildServer();
  const fixture = await createFixture({
    plan: 'PROFESSIONAL',
    provider: 'MERCADO_PAGO',
    providerReferenceId: null,
    checkoutUrl: null,
    status: 'CANCELLED',
    activatedAt: null,
  });
  const originalFetch = globalThis.fetch;
  let preapprovalCalls = 0;

  globalThis.fetch = async (input) => {
    const url = String(input);
    if (url === 'https://api.mercadopago.com/users/me') {
      return jsonResponse({
        id: 123456,
        nickname: 'TESTSELLER',
        email: 'seller@testuser.com',
        country_id: 'AR',
      });
    }

    if (url === 'https://api.mercadopago.com/preapproval') {
      preapprovalCalls += 1;
      return jsonResponse({
        id: 'pre_retry_cancelled',
        status: 'pending',
        init_point: 'https://www.mercadopago.com/subscriptions/checkout?preapproval_id=pre_retry_cancelled',
        sandbox_init_point: 'https://sandbox.mercadopago.com/subscriptions/checkout?preapproval_id=pre_retry_cancelled',
        next_payment_date: '2026-06-22T10:00:00.000-03:00',
        auto_recurring: {
          frequency: 1,
          frequency_type: 'months',
          transaction_amount: 40000,
          currency_id: 'ARS',
        },
      });
    }

    throw new Error(`Unexpected fetch URL: ${url}`);
  };

  try {
    const response = await app.inject({
      method: 'POST',
      url: '/api/payments/mercado-pago/recurring-subscriptions',
      headers: authHeader(app, { id: fixture.userId, email: fixture.email }),
      payload: {
        accountId: fixture.accountId,
        planId: 'professional_monthly',
        billingCycle: 'monthly',
        country: 'AR',
      },
    });

    assert.equal(response.statusCode, 200);
    assert.equal(preapprovalCalls, 1);
    const body = response.json();
    assert.equal(body.checkoutUrl, 'https://www.mercadopago.com/subscriptions/checkout?preapproval_id=pre_retry_cancelled');

    const subscription = await prisma.accountSubscription.findUniqueOrThrow({ where: { accountId: fixture.accountId } });
    assert.equal(subscription.providerReferenceId, 'pre_retry_cancelled');
    assert.equal(subscription.activatedAt, null);
  } finally {
    globalThis.fetch = originalFetch;
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('POST /api/payments/mercado-pago/recurring-subscriptions agrega status pending al preapproval si el feature flag está activo', async () => {
  const app = await buildServer();
  const fixture = await createFixture();
  const originalFetch = globalThis.fetch;
  let preapprovalRequestBody: Record<string, unknown> | null = null;
  env.MERCADOPAGO_RECURRING_CREATE_PENDING_ENABLED = true;

  globalThis.fetch = async (input, init) => {
    const url = String(input);
    if (url === 'https://api.mercadopago.com/users/me') {
      return jsonResponse({
        id: 123456,
        nickname: 'TESTSELLER',
        email: 'seller@testuser.com',
        country_id: 'AR',
      });
    }

    if (url === 'https://api.mercadopago.com/preapproval') {
      preapprovalRequestBody = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
      return new Response(JSON.stringify({
        id: 'pre_pending_flag',
        status: 'pending',
        init_point: 'https://www.mercadopago.com/subscriptions/checkout?preapproval_id=pre_pending_flag',
        sandbox_init_point: 'https://sandbox.mercadopago.com/subscriptions/checkout?preapproval_id=pre_pending_flag',
        next_payment_date: '2026-06-22T10:00:00.000-03:00',
        auto_recurring: {
          frequency: 1,
          frequency_type: 'months',
          transaction_amount: 60000,
          currency_id: 'ARS',
        },
      }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }

    throw new Error(`Unexpected fetch URL: ${url}`);
  };

  try {
    const response = await app.inject({
      method: 'POST',
      url: '/api/payments/mercado-pago/recurring-subscriptions',
      headers: authHeader(app, { id: fixture.userId, email: fixture.email }),
      payload: {
        accountId: fixture.accountId,
        planId: 'multi_branch_monthly',
        billingCycle: 'monthly',
        country: 'AR',
      },
    });

    assert.equal(response.statusCode, 200);
    assert.equal(preapprovalRequestBody?.['status'], 'pending');
  } finally {
    env.MERCADOPAGO_RECURRING_CREATE_PENDING_ENABLED = false;
    globalThis.fetch = originalFetch;
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('POST /api/payments/mercado-pago/recurring-subscriptions envía back_url exactamente como viene configurada', async () => {
  const app = await buildServer();
  const fixture = await createFixture();
  const originalFetch = globalThis.fetch;
  const previousBackUrl = env.MERCADOPAGO_BACK_URL;
  process.env.MERCADOPAGO_BACK_URL = 'https://barberos.fashion';
  env.MERCADOPAGO_BACK_URL = 'https://barberos.fashion';
  let preapprovalRequestBody: Record<string, unknown> | null = null;

  globalThis.fetch = async (input, init) => {
    const url = String(input);
    if (url === 'https://api.mercadopago.com/users/me') {
      return jsonResponse({
        id: 123456,
        nickname: 'TESTSELLER',
        email: 'seller@testuser.com',
        country_id: 'AR',
      });
    }

    if (url === 'https://api.mercadopago.com/preapproval') {
      preapprovalRequestBody = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
      return jsonResponse({
        id: 'pre_root_back_url',
        status: 'pending',
        init_point: 'https://www.mercadopago.com/subscriptions/checkout?preapproval_id=pre_root_back_url',
        sandbox_init_point: 'https://sandbox.mercadopago.com/subscriptions/checkout?preapproval_id=pre_root_back_url',
        next_payment_date: '2026-06-22T10:00:00.000-03:00',
        auto_recurring: {
          frequency: 1,
          frequency_type: 'months',
          transaction_amount: 60000,
          currency_id: 'ARS',
        },
      });
    }

    throw new Error(`Unexpected fetch URL: ${url}`);
  };

  try {
    const response = await app.inject({
      method: 'POST',
      url: '/api/payments/mercado-pago/recurring-subscriptions',
      headers: authHeader(app, {
        id: fixture.userId,
        email: fixture.email,
      }),
      payload: {
        accountId: fixture.accountId,
        planId: 'multi_branch_monthly',
        billingCycle: 'monthly',
        country: 'AR',
      },
    });

    assert.equal(response.statusCode, 200);
    assert.equal(preapprovalRequestBody?.['back_url'], 'https://barberos.fashion');
  } finally {
    process.env.MERCADOPAGO_BACK_URL = previousBackUrl ?? '';
    env.MERCADOPAGO_BACK_URL = previousBackUrl;
    globalThis.fetch = originalFetch;
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('POST /api/payments/mercado-pago/recurring-subscriptions devuelve un mensaje preciso si Mercado Pago rechaza back_url', async () => {
  const app = await buildServer();
  const fixture = await createFixture();
  const originalFetch = globalThis.fetch;

  globalThis.fetch = async (input) => {
    const url = String(input);
    if (url === 'https://api.mercadopago.com/users/me') {
      return jsonResponse({
        id: 123456,
        nickname: 'TESTSELLER',
        email: 'seller@testuser.com',
        country_id: 'AR',
      });
    }

    if (url === 'https://api.mercadopago.com/preapproval') {
      return new Response(JSON.stringify({
        message: 'Invalid value for back_url, must be a valid URL',
        status: 400,
      }), {
        status: 400,
        headers: {
          'Content-Type': 'application/json',
          'x-request-id': 'req_back_url_123',
        },
      });
    }

    throw new Error(`Unexpected fetch URL: ${url}`);
  };

  try {
    const response = await app.inject({
      method: 'POST',
      url: '/api/payments/mercado-pago/recurring-subscriptions',
      headers: authHeader(app, {
        id: fixture.userId,
        email: fixture.email,
      }),
      payload: {
        accountId: fixture.accountId,
        planId: 'multi_branch_monthly',
        billingCycle: 'monthly',
        country: 'AR',
      },
    });

    assert.equal(response.statusCode, 202);
    const body = response.json();
    assert.equal(body.message, 'Mercado Pago rechazó la URL de retorno configurada. Revisá mercadopago.back_url.');
    assert.equal(body.debug.rejectedField, 'back_url');
    assert.equal(body.debug.errorRequestId, 'req_back_url_123');

    const subscription = await prisma.accountSubscription.findUniqueOrThrow({ where: { accountId: fixture.accountId } });
    assert.equal(subscription.lastProviderStatus, 'Mercado Pago rechazó la URL de retorno configurada. Revisá mercadopago.back_url.');
  } finally {
    globalThis.fetch = originalFetch;
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('GET /api/payments/mercado-pago/return-status parsea preapproval_id y devuelve pending sin sesion', async () => {
  const app = await buildServer();
  const fixture = await createFixture();
  const originalFetch = globalThis.fetch;

  await prisma.accountSubscription.update({
    where: { accountId: fixture.accountId },
    data: {
      status: 'PENDING_PAYMENT',
      provider: 'MERCADO_PAGO',
      providerReferenceType: 'PREAPPROVAL',
      providerReferenceId: 'pre_return_pending',
      checkoutUrl: 'https://www.mercadopago.com/subscriptions/checkout?preapproval_id=pre_return_pending',
      lastProviderStatus: 'pending',
    },
  });

  globalThis.fetch = async (input) => {
    const url = String(input);
    if (url === 'https://api.mercadopago.com/preapproval/pre_return_pending') {
      return jsonResponse({
        id: 'pre_return_pending',
        status: 'pending',
        external_reference: fixture.externalReference,
        init_point: 'https://www.mercadopago.com/subscriptions/checkout?preapproval_id=pre_return_pending',
        next_payment_date: '2026-06-22T10:00:00.000-03:00',
        auto_recurring: {
          frequency: 1,
          frequency_type: 'months',
          transaction_amount: 30000,
          currency_id: 'ARS',
        },
      });
    }

    throw new Error(`Unexpected fetch URL: ${url}`);
  };

  try {
    const response = await app.inject({
      method: 'GET',
      url: '/api/payments/mercado-pago/return-status?preapproval_id=pre_return_pending&status=pending',
    });

    assert.equal(response.statusCode, 200);
    const body = response.json();
    assert.equal(body.status, 'pending');
    assert.equal(body.subscriptionStatus, 'PENDING_PAYMENT');
    assert.equal(body.accountStatus, 'ACTIVE');
    assert.equal(body.loginUrl, 'http://localhost:5174/login');
  } finally {
    globalThis.fetch = originalFetch;
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('GET /api/payments/mercado-pago/return-status approved activa la suscripcion y la cuenta', async () => {
  const app = await buildServer();
  const fixture = await createFixture();
  const originalFetch = globalThis.fetch;

  await prisma.accountSubscription.update({
    where: { accountId: fixture.accountId },
    data: {
      plan: 'MULTI_BRANCH',
      status: 'PENDING_PAYMENT',
      provider: 'MERCADO_PAGO',
      providerReferenceType: 'PREAPPROVAL',
      providerReferenceId: 'pre_return_approved',
      lastProviderStatus: 'pending',
      recurringAmount: 60000,
      recurringCurrency: 'ARS',
      recurringInterval: 1,
      recurringIntervalUnit: 'months',
    },
  });

  globalThis.fetch = async (input) => {
    const url = String(input);
    if (url === 'https://api.mercadopago.com/preapproval/pre_return_approved') {
      return jsonResponse({
        id: 'pre_return_approved',
        status: 'authorized',
        external_reference: fixture.externalReference,
        next_payment_date: '2026-06-22T10:00:00.000-03:00',
        last_modified: '2026-05-22T10:00:00.000-03:00',
        auto_recurring: {
          frequency: 1,
          frequency_type: 'months',
          transaction_amount: 60000,
          currency_id: 'ARS',
        },
      });
    }

    throw new Error(`Unexpected fetch URL: ${url}`);
  };

  try {
    const response = await app.inject({
      method: 'GET',
      url: '/api/payments/mercado-pago/return-status?preapproval_id=pre_return_approved',
    });

    assert.equal(response.statusCode, 200);
    const body = response.json();
    assert.equal(body.status, 'approved');
    assert.equal(body.subscriptionStatus, 'ACTIVE');

    const subscription = await prisma.accountSubscription.findUniqueOrThrow({ where: { accountId: fixture.accountId } });
    const account = await prisma.cuenta.findUniqueOrThrow({ where: { id: fixture.accountId } });
    assert.equal(subscription.status, 'ACTIVE');
    assert.equal(subscription.providerReferenceId, 'pre_return_approved');
    assert.equal(account.plan, 'MULTI_BRANCH');
  } finally {
    globalThis.fetch = originalFetch;
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('GET /api/payments/mercado-pago/return-status devuelve unknown si no encuentra una suscripcion', async () => {
  const app = await buildServer();

  try {
    const response = await app.inject({
      method: 'GET',
      url: '/api/payments/mercado-pago/return-status?external_reference=no-existe',
    });

    assert.equal(response.statusCode, 200);
    const body = response.json();
    assert.equal(body.status, 'unknown');
    assert.equal(body.subscriptionStatus, null);
    assert.equal(body.accountStatus, null);
  } finally {
    await app.close();
  }
});

test('POST /api/payments/mercado-pago/recurring-subscriptions reutiliza el mismo checkoutUrl si ya existe un preapproval pendiente', async () => {
  const app = await buildServer();
  const fixture = await createFixture({ plan: 'PROFESSIONAL', provider: null, providerReferenceId: null, status: 'TRIAL' });
  const originalFetch = globalThis.fetch;
  let preapprovalPostCalls = 0;

  globalThis.fetch = async (input, init) => {
    const url = String(input);
    if (url === 'https://api.mercadopago.com/users/me') {
      return jsonResponse({
        id: 123456,
        nickname: 'TESTSELLER',
        email: 'seller@testuser.com',
        country_id: 'AR',
      });
    }

    if (url === 'https://api.mercadopago.com/preapproval' && (init?.method ?? 'POST') === 'POST') {
      preapprovalPostCalls += 1;
      return jsonResponse({
        id: 'pre_reused',
        status: 'pending',
        init_point: 'https://www.mercadopago.com/subscriptions/checkout?preapproval_id=pre_reused',
        sandbox_init_point: 'https://sandbox.mercadopago.com/subscriptions/checkout?preapproval_id=pre_reused',
        next_payment_date: '2026-06-22T10:00:00.000-03:00',
        auto_recurring: {
          frequency: 1,
          frequency_type: 'months',
          transaction_amount: 30000,
          currency_id: 'ARS',
        },
      });
    }

    if (url === 'https://api.mercadopago.com/preapproval/pre_reused') {
      return jsonResponse({
        id: 'pre_reused',
        status: 'pending',
        external_reference: fixture.externalReference,
        init_point: 'https://www.mercadopago.com/subscriptions/checkout?preapproval_id=pre_reused',
        next_payment_date: '2026-06-22T10:00:00.000-03:00',
        auto_recurring: {
          frequency: 1,
          frequency_type: 'months',
          transaction_amount: 30000,
          currency_id: 'ARS',
        },
      });
    }

    throw new Error(`Unexpected fetch URL: ${url}`);
  };

  try {
    const firstResponse = await app.inject({
      method: 'POST',
      url: '/api/payments/mercado-pago/recurring-subscriptions',
      headers: authHeader(app, { id: fixture.userId, email: fixture.email }),
      payload: {
        accountId: fixture.accountId,
        planId: 'professional_monthly',
        billingCycle: 'monthly',
        country: 'AR',
      },
    });

    assert.equal(firstResponse.statusCode, 200);
    assert.equal(firstResponse.json().checkoutUrl, 'https://www.mercadopago.com/subscriptions/checkout?preapproval_id=pre_reused');

    const secondResponse = await app.inject({
      method: 'POST',
      url: '/api/payments/mercado-pago/recurring-subscriptions',
      headers: authHeader(app, { id: fixture.userId, email: fixture.email }),
      payload: {
        accountId: fixture.accountId,
        planId: 'professional_monthly',
        billingCycle: 'monthly',
        country: 'AR',
      },
    });

    assert.equal(secondResponse.statusCode, 200);
    const body = secondResponse.json();
    assert.equal(body.checkoutUrl, 'https://www.mercadopago.com/subscriptions/checkout?preapproval_id=pre_reused');
    assert.equal(body.subscription.providerReferenceId, 'pre_reused');
    assert.equal(preapprovalPostCalls, 1);
  } finally {
    globalThis.fetch = originalFetch;
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('POST /api/payments/mercado-pago/recurring-subscriptions crea un nuevo preapproval si PENDING_PAYMENT no tiene providerReferenceId ni checkoutUrl', async () => {
  const app = await buildServer();
  const fixture = await createFixture({ plan: 'PROFESSIONAL', provider: 'MERCADO_PAGO', providerReferenceId: null, status: 'PENDING_PAYMENT' });
  const originalFetch = globalThis.fetch;
  let preapprovalPostCalls = 0;

  await prisma.accountSubscription.update({
    where: { accountId: fixture.accountId },
    data: {
      provider: 'MERCADO_PAGO',
      providerReferenceType: 'PREAPPROVAL',
      providerReferenceId: null,
      checkoutUrl: null,
      lastProviderStatus: 'Invalid value for back_url, must be a valid URL',
    },
  });

  globalThis.fetch = async (input, init) => {
    const url = String(input);
    if (url === 'https://api.mercadopago.com/users/me') {
      return jsonResponse({
        id: 123456,
        nickname: 'TESTSELLER',
        email: 'seller@testuser.com',
        country_id: 'AR',
      });
    }

    if (url === 'https://api.mercadopago.com/preapproval' && (init?.method ?? 'POST') === 'POST') {
      preapprovalPostCalls += 1;
      return jsonResponse({
        id: 'pre_new_from_incomplete',
        status: 'pending',
        init_point: 'https://www.mercadopago.com/subscriptions/checkout?preapproval_id=pre_new_from_incomplete',
        sandbox_init_point: 'https://sandbox.mercadopago.com/subscriptions/checkout?preapproval_id=pre_new_from_incomplete',
        next_payment_date: '2026-06-22T10:00:00.000-03:00',
        auto_recurring: {
          frequency: 1,
          frequency_type: 'months',
          transaction_amount: 30000,
          currency_id: 'ARS',
        },
      });
    }

    throw new Error(`Unexpected fetch URL: ${url}`);
  };

  try {
    const response = await app.inject({
      method: 'POST',
      url: '/api/payments/mercado-pago/recurring-subscriptions',
      headers: authHeader(app, { id: fixture.userId, email: fixture.email }),
      payload: {
        accountId: fixture.accountId,
        planId: 'professional_monthly',
        billingCycle: 'monthly',
        country: 'AR',
      },
    });

    assert.equal(response.statusCode, 200);
    const body = response.json();
    assert.equal(body.checkoutUrl, 'https://www.mercadopago.com/subscriptions/checkout?preapproval_id=pre_new_from_incomplete');
    assert.equal(body.subscription.providerReferenceId, 'pre_new_from_incomplete');
    assert.equal(preapprovalPostCalls, 1);

    const subscription = await prisma.accountSubscription.findUniqueOrThrow({ where: { accountId: fixture.accountId } });
    assert.equal(subscription.providerReferenceId, 'pre_new_from_incomplete');
    assert.equal(subscription.checkoutUrl, 'https://www.mercadopago.com/subscriptions/checkout?preapproval_id=pre_new_from_incomplete');
    assert.equal(subscription.lastProviderStatus, 'Suscripción pendiente incompleta recuperada; se generó un nuevo checkout.');
  } finally {
    globalThis.fetch = originalFetch;
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('POST /api/payments/mercado-pago/recurring-subscriptions recupera por sync si hay providerReferenceId pero falta checkoutUrl', async () => {
  const app = await buildServer();
  const fixture = await createFixture({ plan: 'PROFESSIONAL', provider: 'MERCADO_PAGO', providerReferenceId: 'pre_recover_only_sync', status: 'PENDING_PAYMENT' });
  const originalFetch = globalThis.fetch;
  let preapprovalPostCalls = 0;

  await prisma.accountSubscription.update({
    where: { accountId: fixture.accountId },
    data: {
      provider: 'MERCADO_PAGO',
      providerReferenceType: 'PREAPPROVAL',
      providerReferenceId: 'pre_recover_only_sync',
      checkoutUrl: null,
      lastProviderStatus: 'pending',
    },
  });

  globalThis.fetch = async (input, init) => {
    const url = String(input);
    if (url === 'https://api.mercadopago.com/preapproval/pre_recover_only_sync') {
      return jsonResponse({
        id: 'pre_recover_only_sync',
        status: 'pending',
        external_reference: fixture.externalReference,
        init_point: 'https://www.mercadopago.com/subscriptions/checkout?preapproval_id=pre_recover_only_sync',
        next_payment_date: '2026-06-22T10:00:00.000-03:00',
        auto_recurring: {
          frequency: 1,
          frequency_type: 'months',
          transaction_amount: 30000,
          currency_id: 'ARS',
        },
      });
    }

    if (url === 'https://api.mercadopago.com/preapproval' && (init?.method ?? 'POST') === 'POST') {
      preapprovalPostCalls += 1;
      return jsonResponse({ id: 'unexpected_new_preapproval' });
    }

    throw new Error(`Unexpected fetch URL: ${url}`);
  };

  try {
    const response = await app.inject({
      method: 'POST',
      url: '/api/payments/mercado-pago/recurring-subscriptions',
      headers: authHeader(app, { id: fixture.userId, email: fixture.email }),
      payload: {
        accountId: fixture.accountId,
        planId: 'professional_monthly',
        billingCycle: 'monthly',
        country: 'AR',
      },
    });

    assert.equal(response.statusCode, 200);
    const body = response.json();
    assert.equal(body.checkoutUrl, 'https://www.mercadopago.com/subscriptions/checkout?preapproval_id=pre_recover_only_sync');
    assert.equal(body.subscription.providerReferenceId, 'pre_recover_only_sync');
    assert.equal(preapprovalPostCalls, 0);
    assert.equal(body.message, 'Ya existe una suscripción pendiente para este plan. Reutilizá el checkout existente.');
  } finally {
    globalThis.fetch = originalFetch;
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('POST /api/payments/mercado-pago/recurring-subscriptions bloquea montos ARS menores a 15 antes de llamar a Mercado Pago', async () => {
  const app = await buildServer();
  const fixture = await createFixture({
    plan: 'INITIAL',
    provider: null,
    providerReferenceId: null,
    status: 'TRIAL',
  });
  const originalFetch = globalThis.fetch;
  let preapprovalCalls = 0;
  let createdPlanPriceId: string | null = null;

  const planCatalog = await prisma.planCatalog.upsert({
    where: { code: 'PROFESSIONAL' },
    update: {},
    create: {
      code: 'PROFESSIONAL',
      name: 'Profesional',
      description: 'Plan operativo principal para una barberia con modulos comerciales.',
      currency: 'ARS',
      active: true,
      publiclyAvailable: true,
      sortOrder: 20,
      maxBranches: 1,
      featuresJson: ['AGENDA', 'CLIENTES', 'VENTAS', 'COMPRAS', 'INVENTARIO', 'LANDING'],
    },
  });

  const createdPlanPrice = await prisma.planPrice.create({
    data: {
      planId: planCatalog.id,
      billingCycle: 'MONTHLY',
      amount: 10,
      currency: 'ARS',
      validFrom: new Date(),
    },
  });
  createdPlanPriceId = createdPlanPrice.id;

  globalThis.fetch = async (input) => {
    const url = String(input);

    if (url === 'https://api.mercadopago.com/users/me') {
      return jsonResponse({
        id: 123456,
        nickname: 'TESTSELLER',
        email: 'seller@testuser.com',
        country_id: 'AR',
      });
    }

    if (url === 'https://api.mercadopago.com/preapproval') {
      preapprovalCalls += 1;
      throw new Error('Mercado Pago no debería crear /preapproval cuando el monto está debajo del mínimo local');
    }

    throw new Error(`Unexpected fetch URL: ${url}`);
  };

  try {
    const response = await app.inject({
      method: 'POST',
      url: '/api/payments/mercado-pago/recurring-subscriptions',
      headers: authHeader(app, {
        id: fixture.userId,
        email: fixture.email,
      }),
      payload: {
        accountId: fixture.accountId,
        planId: 'professional_monthly',
        billingCycle: 'monthly',
        country: 'AR',
      },
    });

    assert.equal(response.statusCode, 400);
    const body = response.json();
    assert.equal(body.code, 'MERCADOPAGO_RECURRING_CONFIGURATION_ERROR');
    assert.equal(body.reason, 'INVALID_RECURRING_AMOUNT');
    assert.equal(body.provider, 'MERCADO_PAGO');
    assert.match(body.message, /transaction_amount >= 15 ARS/i);
    assert.equal(preapprovalCalls, 0);
  } finally {
    if (createdPlanPriceId) {
      await prisma.planPrice.delete({ where: { id: createdPlanPriceId } });
    }
    globalThis.fetch = originalFetch;
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('POST /api/payments/mercado-pago/recurring-subscriptions permite montos ARS iguales a 15', async () => {
  const app = await buildServer();
  const fixture = await createFixture({
    plan: 'INITIAL',
    provider: null,
    providerReferenceId: null,
    status: 'TRIAL',
  });
  const originalFetch = globalThis.fetch;
  let preapprovalCalls = 0;
  let createdPlanPriceId: string | null = null;

  const planCatalog = await prisma.planCatalog.upsert({
    where: { code: 'PROFESSIONAL' },
    update: {},
    create: {
      code: 'PROFESSIONAL',
      name: 'Profesional',
      description: 'Plan operativo principal para una barberia con modulos comerciales.',
      currency: 'ARS',
      active: true,
      publiclyAvailable: true,
      sortOrder: 20,
      maxBranches: 1,
      featuresJson: ['AGENDA', 'CLIENTES', 'VENTAS', 'COMPRAS', 'INVENTARIO', 'LANDING'],
    },
  });

  const createdPlanPrice = await prisma.planPrice.create({
    data: {
      planId: planCatalog.id,
      billingCycle: 'MONTHLY',
      amount: 15,
      currency: 'ARS',
      validFrom: new Date(),
    },
  });
  createdPlanPriceId = createdPlanPrice.id;

  globalThis.fetch = async (input) => {
    const url = String(input);

    if (url === 'https://api.mercadopago.com/users/me') {
      return jsonResponse({
        id: 123456,
        nickname: 'TESTSELLER',
        email: 'seller@testuser.com',
        country_id: 'AR',
      });
    }

    if (url === 'https://api.mercadopago.com/preapproval') {
      preapprovalCalls += 1;
      return jsonResponse({
        id: 'pre_min_ars_ok',
        status: 'pending',
        init_point: 'https://www.mercadopago.com/subscriptions/checkout?preapproval_id=pre_min_ars_ok',
        sandbox_init_point: 'https://sandbox.mercadopago.com/subscriptions/checkout?preapproval_id=pre_min_ars_ok',
        auto_recurring: {
          frequency: 1,
          frequency_type: 'months',
          transaction_amount: 15,
          currency_id: 'ARS',
        },
      });
    }

    throw new Error(`Unexpected fetch URL: ${url}`);
  };

  try {
    const response = await app.inject({
      method: 'POST',
      url: '/api/payments/mercado-pago/recurring-subscriptions',
      headers: authHeader(app, {
        id: fixture.userId,
        email: fixture.email,
      }),
      payload: {
        accountId: fixture.accountId,
        planId: 'professional_monthly',
        billingCycle: 'monthly',
        country: 'AR',
      },
    });

    assert.equal(response.statusCode, 200);
    assert.equal(preapprovalCalls, 1);
  } finally {
    if (createdPlanPriceId) {
      await prisma.planPrice.delete({ where: { id: createdPlanPriceId } });
    }
    globalThis.fetch = originalFetch;
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('POST /api/payments/mercado-pago/recurring-subscriptions bloquea payer email faltante', async () => {
  const app = await buildServer();
  const fixture = await createFixture({ plan: 'PROFESSIONAL', provider: null, providerReferenceId: null, status: 'TRIAL' });
  const originalFetch = globalThis.fetch;
  let preapprovalCalls = 0;

  await prisma.usuario.update({
    where: { id: fixture.userId },
    data: { email: '' },
  });

  globalThis.fetch = async (input) => {
    const url = String(input);

    if (url === 'https://api.mercadopago.com/preapproval') {
      preapprovalCalls += 1;
      throw new Error('Mercado Pago no debería recibir preapproval sin payer_email');
    }

    if (url === 'https://api.mercadopago.com/users/me') {
      return jsonResponse({ id: 123456, nickname: 'TESTSELLER', email: 'seller@testuser.com', country_id: 'AR' });
    }

    throw new Error(`Unexpected fetch URL: ${url}`);
  };

  try {
    const response = await app.inject({
      method: 'POST',
      url: '/api/payments/mercado-pago/recurring-subscriptions',
      headers: authHeader(app, { id: fixture.userId, email: '' }),
      payload: {
        accountId: fixture.accountId,
        planId: 'professional_monthly',
        billingCycle: 'monthly',
        country: 'AR',
      },
    });

    assert.equal(response.statusCode, 400);
    const body = response.json();
    assert.equal(body.reason, 'INVALID_PAYER_EMAIL');
    assert.equal(preapprovalCalls, 0);
  } finally {
    globalThis.fetch = originalFetch;
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('POST /api/payments/mercado-pago/recurring-subscriptions bloquea payer email inválido', async () => {
  const app = await buildServer();
  const fixture = await createFixture({ plan: 'PROFESSIONAL', provider: null, providerReferenceId: null, status: 'TRIAL' });
  const originalFetch = globalThis.fetch;
  let preapprovalCalls = 0;

  await prisma.usuario.update({
    where: { id: fixture.userId },
    data: { email: 'owner-invalido' },
  });

  globalThis.fetch = async (input) => {
    const url = String(input);

    if (url === 'https://api.mercadopago.com/preapproval') {
      preapprovalCalls += 1;
      throw new Error('Mercado Pago no debería recibir preapproval con payer_email inválido');
    }

    if (url === 'https://api.mercadopago.com/users/me') {
      return jsonResponse({ id: 123456, nickname: 'TESTSELLER', email: 'seller@testuser.com', country_id: 'AR' });
    }

    throw new Error(`Unexpected fetch URL: ${url}`);
  };

  try {
    const response = await app.inject({
      method: 'POST',
      url: '/api/payments/mercado-pago/recurring-subscriptions',
      headers: authHeader(app, { id: fixture.userId, email: 'owner-invalido' }),
      payload: {
        accountId: fixture.accountId,
        planId: 'professional_monthly',
        billingCycle: 'monthly',
        country: 'AR',
      },
    });

    assert.equal(response.statusCode, 400);
    const body = response.json();
    assert.equal(body.reason, 'INVALID_PAYER_EMAIL');
    assert.equal(preapprovalCalls, 0);
  } finally {
    globalThis.fetch = originalFetch;
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('POST /api/payments/mercado-pago/recurring-subscriptions bloquea back_url no absoluto', async () => {
  const app = await buildServer();
  const fixture = await createFixture({ plan: 'PROFESSIONAL', provider: null, providerReferenceId: null, status: 'TRIAL' });
  const originalFetch = globalThis.fetch;
  const previousBackUrl = env.MERCADOPAGO_BACK_URL;
  let preapprovalCalls = 0;

  process.env.MERCADOPAGO_BACK_URL = 'app.barber.test/payment/no-existe';
  env.MERCADOPAGO_BACK_URL = 'app.barber.test/payment/no-existe';

  globalThis.fetch = async (input) => {
    const url = String(input);

    if (url === 'https://api.mercadopago.com/preapproval') {
      preapprovalCalls += 1;
      throw new Error('Mercado Pago no debería recibir preapproval con back_url inválido');
    }

    if (url === 'https://api.mercadopago.com/users/me') {
      return jsonResponse({ id: 123456, nickname: 'TESTSELLER', email: 'seller@testuser.com', country_id: 'AR' });
    }

    throw new Error(`Unexpected fetch URL: ${url}`);
  };

  try {
    const response = await app.inject({
      method: 'POST',
      url: '/api/payments/mercado-pago/recurring-subscriptions',
      headers: authHeader(app, { id: fixture.userId, email: fixture.email }),
      payload: {
        accountId: fixture.accountId,
        planId: 'professional_monthly',
        billingCycle: 'monthly',
        country: 'AR',
      },
    });

    assert.equal(response.statusCode, 400);
    const body = response.json();
    assert.equal(body.reason, 'INVALID_BACK_URL');
    assert.match(body.message, /back_url absoluto/i);
    assert.equal(preapprovalCalls, 0);
  } finally {
    process.env.MERCADOPAGO_BACK_URL = previousBackUrl ?? '';
    env.MERCADOPAGO_BACK_URL = previousBackUrl;
    globalThis.fetch = originalFetch;
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('POST /api/payments/mercado-pago/subscriptions con AR nuevo sigue Mercado Pago', async () => {
  const app = await buildServer();
  const fixture = await createFixture({ plan: 'PROFESSIONAL', provider: null, providerReferenceId: null, status: 'TRIAL' });
  const originalFetch = globalThis.fetch;
  const calls: string[] = [];

  globalThis.fetch = async (input) => {
    const url = String(input);
    calls.push(url);

    if (url === 'https://api.mercadopago.com/checkout/preferences') {
      return jsonResponse({
        id: 'pref_ar_new',
        init_point: 'https://www.mercadopago.com/checkout/v1/redirect?pref_id=pref_ar_new',
        sandbox_init_point: 'https://sandbox.mercadopago.com/checkout/v1/redirect?pref_id=pref_ar_new',
      });
    }

    throw new Error(`Unexpected fetch URL: ${url}`);
  };

  try {
    const response = await app.inject({
      method: 'POST',
      url: '/api/payments/mercado-pago/subscriptions',
      headers: authHeader(app, { id: fixture.userId, email: fixture.email }),
      payload: {
        accountId: fixture.accountId,
        planId: 'professional_monthly',
        billingCycle: 'monthly',
        country: 'AR',
      },
    });

    assert.equal(response.statusCode, 200);
    const subscription = await prisma.accountSubscription.findUniqueOrThrow({ where: { accountId: fixture.accountId } });
    assert.equal(subscription.provider, 'MERCADO_PAGO');
    assert.equal(subscription.providerReferenceId, 'pref_ar_new');
    assert.equal(calls.filter((url) => url === 'https://api.mercadopago.com/checkout/preferences').length, 1);
  } finally {
    globalThis.fetch = originalFetch;
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('POST /api/payments/mercado-pago/subscriptions con BR nuevo usa Rebill', async () => {
  enableRebillRuntimeForTests();
  await setRebillPlanConfigForTest({ plan: 'PROFESSIONAL', currency: 'BRL', remotePlanIdSandbox: 'rebill_professional_brl' });

  const app = await buildServer();
  const fixture = await createFixture({ plan: 'PROFESSIONAL', provider: null, providerReferenceId: null, status: 'TRIAL', countryCode: 'BR' });
  const originalFetch = globalThis.fetch;
  const calls: string[] = [];

  globalThis.fetch = async (input, init) => {
    const url = String(input);
    calls.push(`${init?.method ?? 'GET'} ${url}`);

    if (url === 'https://api.rebill.com/v3/payment-links' && (init?.method ?? 'POST') === 'POST') {
      return jsonResponse({
        id: 'rebill_link_br_1',
        url: 'https://pay.rebill.com/barberos-sandbox/link/rebill_link_br_1',
        status: 'pending',
      });
    }

    throw new Error(`Unexpected fetch URL: ${url}`);
  };

  try {
    const response = await app.inject({
      method: 'POST',
      url: '/api/payments/mercado-pago/subscriptions',
      headers: authHeader(app, { id: fixture.userId, email: fixture.email }),
      payload: {
        accountId: fixture.accountId,
        planId: 'professional_monthly',
        billingCycle: 'monthly',
        country: 'BR',
      },
    });

    assert.equal(response.statusCode, 200);
    const body = response.json();
    assert.equal(body.checkoutUrl, 'https://pay.rebill.com/barberos-sandbox/link/rebill_link_br_1');

    const subscription = await prisma.accountSubscription.findUniqueOrThrow({ where: { accountId: fixture.accountId } });
    assert.equal(subscription.provider, 'REBILL');
    assert.equal(subscription.providerPaymentId, 'rebill_link_br_1');
    assert.equal(subscription.providerReferenceId, null);
    assert.equal(subscription.checkoutUrl, 'https://pay.rebill.com/barberos-sandbox/link/rebill_link_br_1');
    assert.equal(calls.length, 1);
    assert.equal(calls[0], 'POST https://api.rebill.com/v3/payment-links');
  } finally {
    globalThis.fetch = originalFetch;
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('POST /api/payments/mercado-pago/subscriptions con BR sin remotePlanId bloquea y no crea checkout', async () => {
  enableRebillRuntimeForTests();
  await setRebillPlanConfigForTest({ plan: 'PROFESSIONAL', currency: 'BRL', remotePlanIdSandbox: null });

  const app = await buildServer();
  const fixture = await createFixture({ plan: 'PROFESSIONAL', provider: null, providerReferenceId: null, status: 'TRIAL', countryCode: 'BR' });
  const originalFetch = globalThis.fetch;
  let fetchCalls = 0;

  globalThis.fetch = async () => {
    fetchCalls += 1;
    throw new Error('No provider call should happen when selection is blocked');
  };

  try {
    const response = await app.inject({
      method: 'POST',
      url: '/api/payments/mercado-pago/subscriptions',
      headers: authHeader(app, { id: fixture.userId, email: fixture.email }),
      payload: {
        accountId: fixture.accountId,
        planId: 'professional_monthly',
        billingCycle: 'monthly',
        country: 'BR',
      },
    });

    assert.equal(response.statusCode, 409);
    const body = response.json();
    assert.equal(body.code, 'PROVIDER_SELECTION_BLOCKED');
    assert.equal(body.reason, 'MISSING_REMOTE_PLAN');
    assert.equal(body.provider, 'REBILL');
    assert.match(body.message, /remotePlanId/i);
    assert.equal(fetchCalls, 0);

    const subscription = await prisma.accountSubscription.findUniqueOrThrow({ where: { accountId: fixture.accountId } });
    assert.equal(subscription.provider, null);
    assert.equal(subscription.checkoutUrl, null);
    assert.equal(subscription.providerPaymentId, null);
  } finally {
    globalThis.fetch = originalFetch;
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('POST /api/payments/mercado-pago/subscriptions con Rebill disabled bloquea', async () => {
  await setRebillPlanConfigForTest({ plan: 'PROFESSIONAL', currency: 'BRL', remotePlanIdSandbox: 'rebill_professional_disabled_brl' });
  await systemSettingsService.setSetting({
    key: 'rebill.enabled',
    value: 'false',
    category: 'payments.rebill',
  });
  const app = await buildServer();
  const fixture = await createFixture({ plan: 'PROFESSIONAL', provider: null, providerReferenceId: null, status: 'TRIAL', countryCode: 'BR' });
  const originalFetch = globalThis.fetch;
  let fetchCalls = 0;

  globalThis.fetch = async () => {
    fetchCalls += 1;
    throw new Error('No provider call should happen when Rebill is disabled');
  };

  try {
    const response = await app.inject({
      method: 'POST',
      url: '/api/payments/mercado-pago/subscriptions',
      headers: authHeader(app, { id: fixture.userId, email: fixture.email }),
      payload: {
        accountId: fixture.accountId,
        planId: 'professional_monthly',
        billingCycle: 'monthly',
        country: 'BR',
      },
    });

    assert.equal(response.statusCode, 409);
    const body = response.json();
    assert.equal(body.code, 'PROVIDER_SELECTION_BLOCKED');
    assert.equal(body.reason, 'PROVIDER_DISABLED');
    assert.equal(body.provider, 'REBILL');
    assert.equal(fetchCalls, 0);
  } finally {
    globalThis.fetch = originalFetch;
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('POST /api/payments/mercado-pago/subscriptions conserva Mercado Pago existente aunque país sea BR', async () => {
  enableRebillRuntimeForTests();
  await setRebillPlanConfigForTest({ plan: 'PROFESSIONAL', currency: 'BRL', remotePlanIdSandbox: 'rebill_professional_brl_keep_mp' });

  const app = await buildServer();
  const fixture = await createFixture({ plan: 'PROFESSIONAL', provider: 'MERCADO_PAGO', providerReferenceId: 'pre_current', status: 'ACTIVE', countryCode: 'AR' });
  const originalFetch = globalThis.fetch;
  const calls: string[] = [];

  globalThis.fetch = async (input, init) => {
    const url = String(input);
    calls.push(`${init?.method ?? 'GET'} ${url}`);

    if (url === 'https://api.mercadopago.com/checkout/preferences' && (init?.method ?? 'POST') === 'POST') {
      return jsonResponse({
        id: 'pref_keep_mp',
        init_point: 'https://www.mercadopago.com/checkout/v1/redirect?pref_id=pref_keep_mp',
        sandbox_init_point: 'https://sandbox.mercadopago.com/checkout/v1/redirect?pref_id=pref_keep_mp',
      });
    }

    throw new Error(`Unexpected fetch URL: ${url}`);
  };

  try {
    const response = await app.inject({
      method: 'POST',
      url: '/api/payments/mercado-pago/subscriptions',
      headers: authHeader(app, { id: fixture.userId, email: fixture.email }),
      payload: {
        accountId: fixture.accountId,
        planId: 'professional_monthly',
        billingCycle: 'monthly',
        country: 'BR',
      },
    });

    assert.equal(response.statusCode, 202);
    const subscription = await prisma.accountSubscription.findUniqueOrThrow({ where: { accountId: fixture.accountId } });
    assert.equal(subscription.provider, 'MERCADO_PAGO');
    assert.ok(calls.every((entry) => !entry.includes('api.rebill.com')));
  } finally {
    globalThis.fetch = originalFetch;
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('POST /api/payments/mercado-pago/subscriptions conserva Rebill existente aunque país sea AR', async () => {
  enableRebillRuntimeForTests();
  await setRebillPlanConfigForTest({ plan: 'PROFESSIONAL', currency: 'ARS', remotePlanIdSandbox: 'rebill_professional_ars_keep' });

  const app = await buildServer();
  const fixture = await createFixture({ plan: 'PROFESSIONAL', provider: 'REBILL', providerReferenceId: 'sub_current', status: 'ACTIVE', countryCode: 'AR' });
  const originalFetch = globalThis.fetch;
  const calls: string[] = [];

  globalThis.fetch = async (input, init) => {
    const url = String(input);
    calls.push(`${init?.method ?? 'GET'} ${url}`);

    if (url === 'https://api.rebill.com/v3/payment-links' && (init?.method ?? 'POST') === 'POST') {
      return jsonResponse({
        id: 'rebill_link_keep_ars',
        url: 'https://pay.rebill.com/barberos-sandbox/link/rebill_link_keep_ars',
        status: 'pending',
      });
    }

    throw new Error(`Unexpected fetch URL: ${url}`);
  };

  try {
    const response = await app.inject({
      method: 'POST',
      url: '/api/payments/mercado-pago/subscriptions',
      headers: authHeader(app, { id: fixture.userId, email: fixture.email }),
      payload: {
        accountId: fixture.accountId,
        planId: 'professional_monthly',
        billingCycle: 'monthly',
        country: 'AR',
      },
    });

    assert.equal(response.statusCode, 200);
    const subscription = await prisma.accountSubscription.findUniqueOrThrow({ where: { accountId: fixture.accountId } });
    assert.equal(subscription.provider, 'REBILL');
    assert.ok(calls.some((entry) => entry === 'POST https://api.rebill.com/v3/payment-links'));
    assert.ok(calls.every((entry) => !entry.includes('api.mercadopago.com')));
  } finally {
    globalThis.fetch = originalFetch;
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('POST /api/payments/mercado-pago/subscriptions usa override a Rebill si no hay existingProvider', async () => {
  enableRebillRuntimeForTests();
  await setRebillPlanConfigForTest({ plan: 'PROFESSIONAL', currency: 'ARS', remotePlanIdSandbox: 'rebill_professional_override_ars' });

  const app = await buildServer();
  const fixture = await createFixture({ plan: 'PROFESSIONAL', provider: null, providerReferenceId: null, status: 'TRIAL', countryCode: 'AR' });
  const originalFetch = globalThis.fetch;
  const calls: string[] = [];

  await setAccountSubscriptionProviderOverride(fixture.accountId, 'REBILL');

  globalThis.fetch = async (input, init) => {
    const url = String(input);
    calls.push(`${init?.method ?? 'GET'} ${url}`);

    if (url === 'https://api.rebill.com/v3/payment-links' && (init?.method ?? 'POST') === 'POST') {
      return jsonResponse({
        id: 'rebill_link_override_1',
        url: 'https://pay.rebill.com/barberos-sandbox/link/rebill_link_override_1',
        status: 'pending',
      });
    }

    throw new Error(`Unexpected fetch URL: ${url}`);
  };

  try {
    const response = await app.inject({
      method: 'POST',
      url: '/api/payments/mercado-pago/subscriptions',
      headers: authHeader(app, { id: fixture.userId, email: fixture.email }),
      payload: {
        accountId: fixture.accountId,
        planId: 'professional_monthly',
        billingCycle: 'monthly',
        country: 'AR',
      },
    });

    assert.equal(response.statusCode, 200);
    const subscription = await prisma.accountSubscription.findUniqueOrThrow({ where: { accountId: fixture.accountId } });
    assert.equal(subscription.provider, 'REBILL');
    assert.ok(calls.some((entry) => entry === 'POST https://api.rebill.com/v3/payment-links'));
  } finally {
    globalThis.fetch = originalFetch;
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('POST /api/payments/mercado-pago/webhook sincroniza preapproval y activa el plan contratado', async () => {
  const app = await buildServer();
  const fixture = await createFixture();
  const originalFetch = globalThis.fetch;

  await prisma.accountSubscription.update({
    where: { accountId: fixture.accountId },
    data: {
      plan: 'MULTI_BRANCH',
      status: 'PENDING_PAYMENT',
      provider: 'MERCADO_PAGO',
      providerReferenceType: 'PREAPPROVAL',
      providerReferenceId: 'pre_123',
      recurringAmount: 60000,
      recurringCurrency: 'ARS',
      recurringInterval: 1,
      recurringIntervalUnit: 'months',
    },
  });

  globalThis.fetch = async (input) => {
    const url = String(input);
    if (url === 'https://api.mercadopago.com/preapproval/pre_123') {
      return new Response(JSON.stringify({
        id: 'pre_123',
        status: 'authorized',
        external_reference: fixture.externalReference,
        next_payment_date: '2026-06-22T10:00:00.000-03:00',
        last_modified: '2026-05-22T10:00:00.000-03:00',
        auto_recurring: {
          frequency: 1,
          frequency_type: 'months',
          transaction_amount: 60000,
          currency_id: 'ARS',
        },
      }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }

    throw new Error(`Unexpected fetch URL: ${url}`);
  };

  try {
    const response = await app.inject({
      method: 'POST',
      url: '/api/payments/mercado-pago/webhook',
      payload: {
        type: 'preapproval',
        action: 'updated',
        data: { id: 'pre_123' },
      },
    });

    assert.equal(response.statusCode, 200);
    assert.deepEqual(response.json(), { ok: true });

    const subscription = await prisma.accountSubscription.findUniqueOrThrow({ where: { accountId: fixture.accountId } });
    const account = await prisma.cuenta.findUniqueOrThrow({ where: { id: fixture.accountId } });
    const webhookEvents = await prisma.paymentWebhookEvent.findMany({ where: { accountId: fixture.accountId } });

    assert.equal(subscription.status, 'ACTIVE');
    assert.equal(subscription.providerReferenceType, 'PREAPPROVAL');
    assert.equal(subscription.providerReferenceId, 'pre_123');
    assert.equal(account.plan, 'MULTI_BRANCH');
    assert.equal(webhookEvents.length, 1);
    assert.equal(webhookEvents[0].resourceType, 'preapproval');
    assert.ok(webhookEvents[0].processedAt);
  } finally {
    globalThis.fetch = originalFetch;
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('POST /api/payments/subscription/change-plan programa un upgrade sin cambiar el plan hasta la confirmacion', async () => {
  const app = await buildServer();
  const fixture = await createFixture({ plan: 'PROFESSIONAL', providerReferenceId: 'pre_current' });
  const originalFetch = globalThis.fetch;

  globalThis.fetch = async (input, init) => {
    const url = String(input);
    if (url === 'https://api.mercadopago.com/preapproval' && init?.method === 'POST') {
      return jsonResponse({
        id: 'pre_upgrade',
        status: 'pending',
        init_point: 'https://www.mercadopago.com/subscriptions/checkout?preapproval_id=pre_upgrade',
        sandbox_init_point: 'https://sandbox.mercadopago.com/subscriptions/checkout?preapproval_id=pre_upgrade',
        next_payment_date: '2026-06-22T10:00:00.000-03:00',
        auto_recurring: {
          frequency: 1,
          frequency_type: 'months',
          transaction_amount: 60000,
          currency_id: 'ARS',
        },
      });
    }

    throw new Error(`Unexpected fetch URL: ${url}`);
  };

  try {
    const response = await app.inject({
      method: 'POST',
      url: '/api/payments/subscription/change-plan',
      headers: authHeader(app, { id: fixture.userId, email: fixture.email }),
      payload: {
        accountId: fixture.accountId,
        targetPlan: 'MULTI_BRANCH',
        billingCycle: 'monthly',
        country: 'AR',
      },
    });

    assert.equal(response.statusCode, 200);
    const body = response.json();
    assert.equal(body.checkoutUrl, 'https://www.mercadopago.com/subscriptions/checkout?preapproval_id=pre_upgrade');

    const subscription = await prisma.accountSubscription.findUniqueOrThrow({ where: { accountId: fixture.accountId } });
    const account = await prisma.cuenta.findUniqueOrThrow({ where: { id: fixture.accountId } });
    const changes = await prisma.accountSubscriptionChange.findMany({ where: { accountId: fixture.accountId } });

    assert.equal(account.plan, 'PROFESSIONAL');
    assert.equal(subscription.plan, 'PROFESSIONAL');
    assert.equal(subscription.changeStatus, 'UPGRADE_PENDING');
    assert.equal(subscription.pendingPlan, 'MULTI_BRANCH');
    assert.equal(changes.length, 1);
    assert.equal(changes[0].type, 'UPGRADE');
  } finally {
    globalThis.fetch = originalFetch;
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('POST /api/payments/subscription/change-plan programa un downgrade para el siguiente ciclo', async () => {
  const app = await buildServer();
  const fixture = await createFixture({ plan: 'MULTI_BRANCH', providerReferenceId: 'pre_multi' });
  const originalFetch = globalThis.fetch;

  globalThis.fetch = async (input, init) => {
    const url = String(input);
    if (url === 'https://api.mercadopago.com/preapproval/pre_multi' && init?.method === 'PUT') {
      return jsonResponse({
        id: 'pre_multi',
        status: 'authorized',
        external_reference: fixture.externalReference,
        next_payment_date: '2026-06-22T10:00:00.000-03:00',
        auto_recurring: {
          frequency: 1,
          frequency_type: 'months',
          transaction_amount: 50000,
          currency_id: 'ARS',
        },
      });
    }

    throw new Error(`Unexpected fetch URL: ${url}`);
  };

  try {
    const response = await app.inject({
      method: 'POST',
      url: '/api/payments/subscription/change-plan',
      headers: authHeader(app, { id: fixture.userId, email: fixture.email }),
      payload: {
        accountId: fixture.accountId,
        targetPlan: 'PROFESSIONAL',
        billingCycle: 'monthly',
        country: 'AR',
      },
    });

    assert.equal(response.statusCode, 202);
    const subscription = await prisma.accountSubscription.findUniqueOrThrow({ where: { accountId: fixture.accountId } });
    const account = await prisma.cuenta.findUniqueOrThrow({ where: { id: fixture.accountId } });

    assert.equal(account.plan, 'MULTI_BRANCH');
    assert.equal(subscription.changeStatus, 'DOWNGRADE_SCHEDULED');
    assert.equal(subscription.pendingPlan, 'PROFESSIONAL');
    assert.ok(subscription.changeEffectiveAt);
  } finally {
    globalThis.fetch = originalFetch;
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('POST /api/payments/subscription/cancel cancela la renovacion y mantiene acceso hasta el fin del periodo', async () => {
  const app = await buildServer();
  const fixture = await createFixture({ plan: 'PROFESSIONAL', providerReferenceId: 'pre_cancel' });
  const originalFetch = globalThis.fetch;

  globalThis.fetch = async (input, init) => {
    const url = String(input);
    if (url === 'https://api.mercadopago.com/preapproval/pre_cancel' && init?.method === 'PUT') {
      return jsonResponse({
        id: 'pre_cancel',
        status: 'cancelled',
        external_reference: fixture.externalReference,
        last_modified: '2026-05-22T10:00:00.000-03:00',
      });
    }

    throw new Error(`Unexpected fetch URL: ${url}`);
  };

  try {
    const cancelResponse = await app.inject({
      method: 'POST',
      url: '/api/payments/subscription/cancel',
      headers: authHeader(app, { id: fixture.userId, email: fixture.email }),
      payload: {
        accountId: fixture.accountId,
      },
    });

    assert.equal(cancelResponse.statusCode, 202);

    const scheduled = await prisma.accountSubscription.findUniqueOrThrow({ where: { accountId: fixture.accountId } });
    assert.equal(scheduled.changeStatus, 'CANCELLATION_SCHEDULED');
    assert.equal(scheduled.pendingPlan, 'INITIAL');

    await prisma.accountSubscription.update({
      where: { accountId: fixture.accountId },
      data: {
        changeEffectiveAt: new Date(Date.now() - 60_000),
      },
    });

    const meResponse = await app.inject({
      method: 'GET',
      url: '/api/auth/me',
      headers: authHeader(app, { id: fixture.userId, email: fixture.email }),
    });

    assert.equal(meResponse.statusCode, 200);
    const body = meResponse.json();
    assert.equal(body.account.plan, 'INITIAL');
    assert.equal(body.account.subscription.status, 'TRIAL');
    assert.equal(body.account.subscription.changeStatus, 'CANCELLED');
  } finally {
    globalThis.fetch = originalFetch;
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('GET /api/payments/subscription/history devuelve los cambios mas recientes de la cuenta', async () => {
  const app = await buildServer();
  const fixture = await createFixture({ plan: 'PROFESSIONAL', providerReferenceId: 'pre_history' });

  try {
    await prisma.accountSubscriptionChange.createMany({
      data: [
        {
          accountId: fixture.accountId,
          subscriptionId: fixture.subscriptionId,
          type: 'UPGRADE',
          status: 'UPGRADE_PENDING',
          fromPlan: 'PROFESSIONAL',
          toPlan: 'MULTI_BRANCH',
          note: 'upgrade_requested',
        },
        {
          accountId: fixture.accountId,
          subscriptionId: fixture.subscriptionId,
          type: 'PAYMENT_APPROVED',
          fromPlan: 'PROFESSIONAL',
          toPlan: 'PROFESSIONAL',
          note: 'mercadopago_authorized_payment_approved',
          processedAt: new Date(),
        },
      ],
    });

    const response = await app.inject({
      method: 'GET',
      url: '/api/payments/subscription/history',
      headers: authHeader(app, { id: fixture.userId, email: fixture.email }),
    });

    assert.equal(response.statusCode, 200);
    const body = response.json();
    assert.equal(body.accountId, fixture.accountId);
    assert.equal(body.changes.length, 2);
    assert.deepEqual(body.changes.map((item: { type: string }) => item.type).sort(), ['PAYMENT_APPROVED', 'UPGRADE']);
  } finally {
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('POST /api/payments/mercado-pago/webhook es idempotente ante duplicados del mismo preapproval', async () => {
  const app = await buildServer();
  const fixture = await createFixture({ plan: 'MULTI_BRANCH', providerReferenceId: 'pre_dup' });
  const originalFetch = globalThis.fetch;

  globalThis.fetch = async (input) => {
    const url = String(input);
    if (url === 'https://api.mercadopago.com/preapproval/pre_dup') {
      return jsonResponse({
        id: 'pre_dup',
        status: 'authorized',
        external_reference: fixture.externalReference,
        next_payment_date: '2026-06-22T10:00:00.000-03:00',
        auto_recurring: {
          frequency: 1,
          frequency_type: 'months',
          transaction_amount: 60000,
          currency_id: 'ARS',
        },
      });
    }

    throw new Error(`Unexpected fetch URL: ${url}`);
  };

  try {
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const response = await app.inject({
        method: 'POST',
        url: '/api/payments/mercado-pago/webhook',
        payload: {
          type: 'preapproval',
          action: 'updated',
          data: { id: 'pre_dup' },
        },
      });

      assert.equal(response.statusCode, 200);
    }

    const subscription = await prisma.accountSubscription.findUniqueOrThrow({ where: { accountId: fixture.accountId } });
    const account = await prisma.cuenta.findUniqueOrThrow({ where: { id: fixture.accountId } });

    assert.equal(subscription.providerReferenceId, 'pre_dup');
    assert.equal(subscription.status, 'ACTIVE');
    assert.equal(account.plan, 'MULTI_BRANCH');
  } finally {
    globalThis.fetch = originalFetch;
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('POST /api/payments/mercado-pago/webhook sincroniza cobro recurrente aprobado y rechazado', async () => {
  const app = await buildServer();
  const fixture = await createFixture({ plan: 'PROFESSIONAL', providerReferenceId: 'pre_payments' });
  const originalFetch = globalThis.fetch;

  globalThis.fetch = async (input) => {
    const url = String(input);
    if (url === 'https://api.mercadopago.com/preapproval/pre_payments') {
      return jsonResponse({
        id: 'pre_payments',
        status: 'authorized',
        external_reference: fixture.externalReference,
        next_payment_date: '2026-06-22T10:00:00.000-03:00',
        auto_recurring: {
          frequency: 1,
          frequency_type: 'months',
          transaction_amount: 50000,
          currency_id: 'ARS',
        },
      });
    }

    if (url === 'https://api.mercadopago.com/authorized_payments/pay_ok') {
      return jsonResponse({
        id: 'pay_ok',
        status: 'approved',
        status_detail: 'accredited',
        external_reference: fixture.externalReference,
        preapproval_id: 'pre_payments',
        date_created: '2026-05-22T10:00:00.000-03:00',
        date_last_updated: '2026-05-22T10:01:00.000-03:00',
      });
    }

    if (url === 'https://api.mercadopago.com/authorized_payments/pay_fail') {
      return jsonResponse({
        id: 'pay_fail',
        status: 'rejected',
        status_detail: 'cc_rejected_other_reason',
        external_reference: fixture.externalReference,
        preapproval_id: 'pre_payments',
        date_created: '2026-05-22T10:00:00.000-03:00',
        date_last_updated: '2026-05-22T10:01:00.000-03:00',
      });
    }

    throw new Error(`Unexpected fetch URL: ${url}`);
  };

  try {
    const approvedResponse = await app.inject({
      method: 'POST',
      url: '/api/payments/mercado-pago/webhook',
      payload: {
        type: 'authorized_payment',
        action: 'updated',
        data: { id: 'pay_ok' },
      },
    });

    assert.equal(approvedResponse.statusCode, 200);
    let subscription = await prisma.accountSubscription.findUniqueOrThrow({ where: { accountId: fixture.accountId } });
    let notifications = await prisma.appNotification.findMany({
      where: { cuentaId: fixture.accountId },
      orderBy: [{ createdAt: 'asc' }],
    });
    assert.equal(subscription.status, 'ACTIVE');
    assert.equal(subscription.lastPaymentStatus, 'accredited');
    assert.equal(notifications.length, 1);
    assert.equal(notifications[0].type, 'PAYMENT_APPROVED');
    assert.equal(notifications[0].severity, 'SUCCESS');
    assert.equal(notifications[0].area, 'PAYMENTS');

    const rejectedResponse = await app.inject({
      method: 'POST',
      url: '/api/payments/mercado-pago/webhook',
      payload: {
        type: 'authorized_payment',
        action: 'updated',
        data: { id: 'pay_fail' },
      },
    });

    assert.equal(rejectedResponse.statusCode, 200);
    subscription = await prisma.accountSubscription.findUniqueOrThrow({ where: { accountId: fixture.accountId } });
    notifications = await prisma.appNotification.findMany({
      where: { cuentaId: fixture.accountId },
      orderBy: [{ createdAt: 'asc' }],
    });
    assert.equal(subscription.status, 'PAYMENT_FAILED');
    assert.equal(subscription.lastPaymentStatus, 'cc_rejected_other_reason');
    assert.equal(notifications.length, 2);
    assert.equal(notifications[1].type, 'SUBSCRIPTION_PAST_DUE');
    assert.equal(notifications[1].severity, 'WARNING');
    assert.equal(notifications[1].area, 'SUBSCRIPTIONS');
  } finally {
    globalThis.fetch = originalFetch;
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('POST /api/payments/mercado-pago/recurring-subscriptions devuelve el estado activo y no pide pagar nuevamente', async () => {
  const app = await buildServer();
  const fixture = await createFixture({ plan: 'PROFESSIONAL', providerReferenceId: 'pre_same_plan' });

  try {
    const response = await app.inject({
      method: 'POST',
      url: '/api/payments/mercado-pago/recurring-subscriptions',
      headers: authHeader(app, { id: fixture.userId, email: fixture.email }),
      payload: {
        accountId: fixture.accountId,
        planId: 'professional_monthly',
        billingCycle: 'monthly',
        country: 'AR',
      },
    });

    assert.equal(response.statusCode, 200);
    const body = response.json();
    assert.equal(body.checkoutUrl, null);
    assert.equal(body.subscription.status, 'ACTIVE');
  } finally {
    await cleanupFixture(fixture);
    await app.close();
  }
});
