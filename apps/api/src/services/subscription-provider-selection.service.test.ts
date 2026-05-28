import assert from 'node:assert/strict';
import test from 'node:test';
import { env } from '../lib/env';
import { systemSettingsService } from './system-settings.service';
import { prisma } from '../lib/prisma';
import {
  buildSubscriptionProviderSelectionContext,
  defaultSubscriptionProviderPolicy,
  getAccountSubscriptionProviderOverride,
  getSubscriptionProviderPolicy,
  resolveSubscriptionProviderForAccount,
  resolveSubscriptionProviderSelection,
  setAccountSubscriptionProviderOverride,
  subscriptionProviderOverrideKeyPrefix,
  subscriptionProviderPolicySettingKey,
  type SubscriptionProviderSelectionInput,
  updateSubscriptionProviderPolicy,
} from './subscription-provider-selection.service';

async function cleanupProviderSelectionSettings() {
  await prisma.systemSetting.deleteMany({
    where: {
      OR: [
        { key: subscriptionProviderPolicySettingKey },
        { key: { startsWith: subscriptionProviderOverrideKeyPrefix } },
        { key: { startsWith: 'rebill.plan.' } },
        { key: { startsWith: 'rebill.' } },
        { key: { startsWith: 'mercadopago.' } },
      ],
    },
  });
  await prisma.systemSecret.deleteMany({
    where: {
      OR: [
        { key: { in: ['rebill.secret_key', 'rebill.public_key', 'rebill.webhook_secret'] } },
        { key: { in: ['mercadopago.access_token', 'mercadopago.public_key'] } },
      ],
    },
  });
  await prisma.technicalAuditLog.deleteMany({ where: { entityType: 'SystemSetting' } });
  await prisma.technicalAuditLog.deleteMany({ where: { entityType: 'SystemSecret' } });
}

const previousEncryptionKey = env.SYSTEM_SECRET_ENCRYPTION_KEY;
const previousRuntimeEnv = {
  REBILL_ENABLED: env.REBILL_ENABLED,
  REBILL_ENV: env.REBILL_ENV,
  REBILL_API_BASE_URL: env.REBILL_API_BASE_URL,
  REBILL_CHECKOUT_BASE_URL: env.REBILL_CHECKOUT_BASE_URL,
  REBILL_SECRET_KEY: env.REBILL_SECRET_KEY,
  REBILL_PUBLIC_KEY: env.REBILL_PUBLIC_KEY,
  REBILL_WEBHOOK_SECRET: env.REBILL_WEBHOOK_SECRET,
  REBILL_WEBHOOK_URL: env.REBILL_WEBHOOK_URL,
  ALLOW_REBILL_PLAN_SYNC: env.ALLOW_REBILL_PLAN_SYNC,
  MERCADOPAGO_ENV: env.MERCADOPAGO_ENV,
  MERCADOPAGO_ACCESS_TOKEN: env.MERCADOPAGO_ACCESS_TOKEN,
  MERCADOPAGO_PUBLIC_KEY: env.MERCADOPAGO_PUBLIC_KEY,
  MERCADOPAGO_CLIENT_SECRET: env.MERCADOPAGO_CLIENT_SECRET,
  MERCADOPAGO_WEBHOOK_SECRET: env.MERCADOPAGO_WEBHOOK_SECRET,
  MERCADOPAGO_SELLER_USER_ID: env.MERCADOPAGO_SELLER_USER_ID,
  MERCADOPAGO_BACK_URL: env.MERCADOPAGO_BACK_URL,
  MERCADOPAGO_ENABLED_COUNTRIES: env.MERCADOPAGO_ENABLED_COUNTRIES,
  MERCADOPAGO_SUCCESS_URL: env.MERCADOPAGO_SUCCESS_URL,
  MERCADOPAGO_PENDING_URL: env.MERCADOPAGO_PENDING_URL,
  MERCADOPAGO_FAILURE_URL: env.MERCADOPAGO_FAILURE_URL,
  MERCADOPAGO_NOTIFICATION_URL: env.MERCADOPAGO_NOTIFICATION_URL,
};

function resetRuntimeEnvForTests() {
  env.REBILL_ENABLED = false;
  env.REBILL_ENV = 'sandbox';
  env.REBILL_API_BASE_URL = 'https://api.rebill.com/v3';
  env.REBILL_CHECKOUT_BASE_URL = undefined;
  env.REBILL_SECRET_KEY = undefined;
  env.REBILL_PUBLIC_KEY = undefined;
  env.REBILL_WEBHOOK_SECRET = undefined;
  env.REBILL_WEBHOOK_URL = undefined;
  env.ALLOW_REBILL_PLAN_SYNC = false;
  env.MERCADOPAGO_ENV = 'sandbox';
  env.MERCADOPAGO_ACCESS_TOKEN = undefined;
  env.MERCADOPAGO_PUBLIC_KEY = undefined;
  env.MERCADOPAGO_CLIENT_SECRET = undefined;
  env.MERCADOPAGO_WEBHOOK_SECRET = undefined;
  env.MERCADOPAGO_SELLER_USER_ID = undefined;
  env.MERCADOPAGO_BACK_URL = undefined;
  env.MERCADOPAGO_ENABLED_COUNTRIES = undefined;
  env.MERCADOPAGO_SUCCESS_URL = '';
  env.MERCADOPAGO_PENDING_URL = '';
  env.MERCADOPAGO_FAILURE_URL = '';
  env.MERCADOPAGO_NOTIFICATION_URL = undefined;
}

test.beforeEach(async () => {
  env.SYSTEM_SECRET_ENCRYPTION_KEY = 'test-provider-selection-encryption-key-123456';
  resetRuntimeEnvForTests();
  await cleanupProviderSelectionSettings();
});

test.after(async () => {
  env.SYSTEM_SECRET_ENCRYPTION_KEY = previousEncryptionKey;
  env.REBILL_ENABLED = previousRuntimeEnv.REBILL_ENABLED;
  env.REBILL_ENV = previousRuntimeEnv.REBILL_ENV;
  env.REBILL_API_BASE_URL = previousRuntimeEnv.REBILL_API_BASE_URL;
  env.REBILL_CHECKOUT_BASE_URL = previousRuntimeEnv.REBILL_CHECKOUT_BASE_URL;
  env.REBILL_SECRET_KEY = previousRuntimeEnv.REBILL_SECRET_KEY;
  env.REBILL_PUBLIC_KEY = previousRuntimeEnv.REBILL_PUBLIC_KEY;
  env.REBILL_WEBHOOK_SECRET = previousRuntimeEnv.REBILL_WEBHOOK_SECRET;
  env.REBILL_WEBHOOK_URL = previousRuntimeEnv.REBILL_WEBHOOK_URL;
  env.ALLOW_REBILL_PLAN_SYNC = previousRuntimeEnv.ALLOW_REBILL_PLAN_SYNC;
  env.MERCADOPAGO_ENV = previousRuntimeEnv.MERCADOPAGO_ENV;
  env.MERCADOPAGO_ACCESS_TOKEN = previousRuntimeEnv.MERCADOPAGO_ACCESS_TOKEN;
  env.MERCADOPAGO_PUBLIC_KEY = previousRuntimeEnv.MERCADOPAGO_PUBLIC_KEY;
  env.MERCADOPAGO_CLIENT_SECRET = previousRuntimeEnv.MERCADOPAGO_CLIENT_SECRET;
  env.MERCADOPAGO_WEBHOOK_SECRET = previousRuntimeEnv.MERCADOPAGO_WEBHOOK_SECRET;
  env.MERCADOPAGO_SELLER_USER_ID = previousRuntimeEnv.MERCADOPAGO_SELLER_USER_ID;
  env.MERCADOPAGO_BACK_URL = previousRuntimeEnv.MERCADOPAGO_BACK_URL;
  env.MERCADOPAGO_ENABLED_COUNTRIES = previousRuntimeEnv.MERCADOPAGO_ENABLED_COUNTRIES;
  env.MERCADOPAGO_SUCCESS_URL = previousRuntimeEnv.MERCADOPAGO_SUCCESS_URL;
  env.MERCADOPAGO_PENDING_URL = previousRuntimeEnv.MERCADOPAGO_PENDING_URL;
  env.MERCADOPAGO_FAILURE_URL = previousRuntimeEnv.MERCADOPAGO_FAILURE_URL;
  env.MERCADOPAGO_NOTIFICATION_URL = previousRuntimeEnv.MERCADOPAGO_NOTIFICATION_URL;
  await cleanupProviderSelectionSettings();
  await prisma.$disconnect();
});

async function createAccountFixture(input?: {
  countryCode?: string;
  plan?: 'INITIAL' | 'PROFESSIONAL' | 'MULTI_BRANCH';
  subscription?: {
    plan?: 'INITIAL' | 'PROFESSIONAL' | 'MULTI_BRANCH';
    countryCode?: string;
    status?: string;
    provider?: 'MERCADO_PAGO' | 'REBILL' | 'MANUAL' | null;
    recurringCurrency?: string | null;
  } | null;
}) {
  const token = Math.random().toString(36).slice(2, 10);
  const user = await prisma.usuario.create({
    data: {
      nombre: 'Test',
      apellido: 'ProviderSelection',
      email: `provider-selection-${token}@example.com`,
      passwordHash: 'hash',
    },
  });

  const account = await prisma.cuenta.create({
    data: {
      ownerId: user.id,
      plan: input?.plan ?? 'PROFESSIONAL',
      businessName: `Provider Selection ${token}`,
      countryCode: input?.countryCode ?? 'AR',
      slug: `provider-selection-${token}`,
    },
  });

  const subscriptionInput = input?.subscription === undefined
    ? {
        plan: input?.plan ?? 'PROFESSIONAL',
        countryCode: input?.countryCode ?? 'AR',
        status: 'TRIAL',
        provider: null,
        recurringCurrency: null,
      }
    : input.subscription;

  if (subscriptionInput) {
    await prisma.accountSubscription.create({
      data: {
        accountId: account.id,
        plan: subscriptionInput.plan ?? input?.plan ?? 'PROFESSIONAL',
        countryCode: subscriptionInput.countryCode ?? input?.countryCode ?? 'AR',
        status: subscriptionInput.status as any,
        provider: subscriptionInput.provider ?? null,
        externalReference: `sub-ext-${token}`,
        recurringCurrency: subscriptionInput.recurringCurrency ?? null,
      },
    });
  }

  return { userId: user.id, accountId: account.id };
}

async function cleanupAccountFixture(accountId: string, userId: string) {
  await prisma.accountSubscriptionChange.deleteMany({ where: { accountId } });
  await prisma.paymentWebhookEvent.deleteMany({ where: { accountId } });
  await prisma.subscriptionEvent.deleteMany({ where: { accountId } });
  await prisma.accountSubscription.deleteMany({ where: { accountId } });
  await prisma.cuenta.delete({ where: { id: accountId } });
  await prisma.usuario.delete({ where: { id: userId } });
}

async function configureMercadoPagoRuntime() {
  env.MERCADOPAGO_ENV = 'sandbox';
  env.MERCADOPAGO_ACCESS_TOKEN = 'APP_USR-prod-token-12345678';
  env.MERCADOPAGO_PUBLIC_KEY = 'APP_USR-public-key-12345678';
  env.MERCADOPAGO_SELLER_USER_ID = '123456';
  env.MERCADOPAGO_BACK_URL = 'https://api.barber.test/api/payments/mercado-pago/return';
  env.MERCADOPAGO_SUCCESS_URL = 'https://app.barber.test/payment/success';
  env.MERCADOPAGO_FAILURE_URL = 'https://app.barber.test/payment/failure';
  env.MERCADOPAGO_PENDING_URL = 'https://app.barber.test/payment/pending';
  env.MERCADOPAGO_ENABLED_COUNTRIES = 'AR,UY,CL';
}

async function configureRebillRuntime() {
  env.REBILL_ENABLED = true;
  env.REBILL_ENV = 'sandbox';
  env.REBILL_API_BASE_URL = 'https://api.rebill.com/v3';
  env.REBILL_CHECKOUT_BASE_URL = 'https://pay.rebill.com/barberos-sandbox';
  env.REBILL_SECRET_KEY = 'sk_test_rebill_12345678';
  env.REBILL_PUBLIC_KEY = 'pk_test_rebill_12345678';
  env.REBILL_WEBHOOK_URL = 'https://api.barber.test/api/payments/rebill/webhook';
}

async function configureRebillPlan(code: 'PROFESSIONAL' | 'MULTI_BRANCH', currency: 'ARS' | 'BRL' | 'CLP' | 'COP' | 'MXN' | 'PEN', remotePlanId = 'remote_plan_default') {
  const disabledCurrencies = ['ARS', 'BRL', 'CLP', 'COP', 'MXN', 'PEN']
    .filter((item) => item !== currency)
    .map((item) => ({ currency: item, amount: 0, enabled: false, isDefault: false }));

  await systemSettingsService.setSetting({
    key: `rebill.plan.${code}`,
    value: 'v1',
    category: 'payments.rebill.plans',
    metadataJson: {
      monthly: {
        enabled: true,
        remotePlanIdSandbox: remotePlanId,
        remotePlanIdProduction: null,
        syncStatus: 'SYNCED',
        lastSyncedAt: null,
        lastError: null,
        currencies: [
          { currency, amount: 10000, enabled: true, isDefault: true },
          ...disabledCurrencies,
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
          { currency, amount: 0, enabled: false, isDefault: true },
          ...disabledCurrencies,
        ],
      },
    } as any,
  });
}

function buildInput(overrides: Partial<SubscriptionProviderSelectionInput> = {}): SubscriptionProviderSelectionInput {
  return {
    countryCode: 'AR',
    currency: 'ARS',
    plan: 'PROFESSIONAL',
    billingCycle: 'monthly',
    existingProvider: null,
    accountOverrideProvider: null,
    enabledProviders: {
      mercadoPago: true,
      rebill: true,
      manual: true,
    },
    configuredProviders: {
      mercadoPago: true,
      rebill: true,
    },
    remotePlans: {
      rebillRemotePlanId: 'remote_plan_professional_monthly',
    },
    ...overrides,
  };
}

test('cuenta existente MP conserva MP aunque país sea BR', () => {
  const result = resolveSubscriptionProviderSelection(buildInput({
    countryCode: 'BR',
    currency: 'BRL',
    existingProvider: 'MERCADO_PAGO',
  }));

  assert.deepEqual({
    decision: result.decision,
    provider: result.provider,
    reason: result.reason,
  }, {
    decision: 'SELECTED',
    provider: 'MERCADO_PAGO',
    reason: 'EXISTING_PROVIDER',
  });
});

test('cuenta existente Rebill conserva Rebill aunque país sea AR', () => {
  const result = resolveSubscriptionProviderSelection(buildInput({
    countryCode: 'AR',
    existingProvider: 'REBILL',
  }));

  assert.equal(result.decision, 'SELECTED');
  assert.equal(result.provider, 'REBILL');
  assert.equal(result.reason, 'EXISTING_PROVIDER');
});

test('override a Rebill gana sobre país si Rebill está disponible', () => {
  const result = resolveSubscriptionProviderSelection(buildInput({
    countryCode: 'AR',
    accountOverrideProvider: 'REBILL',
  }));

  assert.equal(result.decision, 'SELECTED');
  assert.equal(result.provider, 'REBILL');
  assert.equal(result.reason, 'ACCOUNT_OVERRIDE');
});

test('override a MP gana si país soporta MP', () => {
  const result = resolveSubscriptionProviderSelection(buildInput({
    countryCode: 'CL',
    currency: 'CLP',
    accountOverrideProvider: 'MERCADO_PAGO',
  }));

  assert.equal(result.decision, 'SELECTED');
  assert.equal(result.provider, 'MERCADO_PAGO');
  assert.equal(result.reason, 'ACCOUNT_OVERRIDE');
});

test('override a MP bloquea si país no soporta MP', () => {
  const result = resolveSubscriptionProviderSelection(buildInput({
    countryCode: 'BR',
    currency: 'BRL',
    accountOverrideProvider: 'MERCADO_PAGO',
  }));

  assert.equal(result.decision, 'BLOCKED');
  assert.equal(result.provider, 'MERCADO_PAGO');
  assert.equal(result.reason, 'UNSUPPORTED_COUNTRY');
  assert.match(result.message, /override/i);
  assert.match(result.message, /Mercado Pago/i);
});

test('AR sin override selecciona MP', () => {
  const result = resolveSubscriptionProviderSelection(buildInput({
    countryCode: 'AR',
    currency: 'ARS',
  }));

  assert.equal(result.decision, 'SELECTED');
  assert.equal(result.provider, 'MERCADO_PAGO');
  assert.equal(result.reason, 'COUNTRY_DEFAULT');
});

test('BR CL CO MX PE sin override seleccionan Rebill', () => {
  const cases = [
    ['BR', 'BRL'],
    ['CL', 'CLP'],
    ['CO', 'COP'],
    ['MX', 'MXN'],
    ['PE', 'PEN'],
  ] as const;

  for (const [countryCode, currency] of cases) {
    const result = resolveSubscriptionProviderSelection(buildInput({ countryCode, currency }));
    assert.equal(result.decision, 'SELECTED');
    assert.equal(result.provider, 'REBILL');
    assert.equal(result.reason, 'COUNTRY_DEFAULT');
  }
});

test('Rebill disabled bloquea', () => {
  const result = resolveSubscriptionProviderSelection(buildInput({
    countryCode: 'BR',
    currency: 'BRL',
    enabledProviders: {
      mercadoPago: true,
      rebill: false,
      manual: true,
    },
  }));

  assert.equal(result.decision, 'BLOCKED');
  assert.equal(result.provider, 'REBILL');
  assert.equal(result.reason, 'PROVIDER_DISABLED');
  assert.match(result.message, /policy/i);
  assert.match(result.message, /Rebill/i);
});

test('Rebill sin remotePlanId bloquea', () => {
  const result = resolveSubscriptionProviderSelection(buildInput({
    countryCode: 'BR',
    currency: 'BRL',
    remotePlans: {
      rebillRemotePlanId: null,
    },
  }));

  assert.equal(result.decision, 'BLOCKED');
  assert.equal(result.provider, 'REBILL');
  assert.equal(result.reason, 'MISSING_REMOTE_PLAN');
  assert.match(result.message, /remotePlanId/i);
});

test('MP disabled bloquea', () => {
  const result = resolveSubscriptionProviderSelection(buildInput({
    countryCode: 'AR',
    enabledProviders: {
      mercadoPago: false,
      rebill: true,
      manual: true,
    },
  }));

  assert.equal(result.decision, 'BLOCKED');
  assert.equal(result.provider, 'MERCADO_PAGO');
  assert.equal(result.reason, 'PROVIDER_DISABLED');
  assert.match(result.message, /Mercado Pago/i);
});

test('país desconocido no selecciona silenciosamente', () => {
  const result = resolveSubscriptionProviderSelection(buildInput({
    countryCode: 'US',
    currency: 'USD',
  }));

  assert.equal(result.decision, 'BLOCKED');
  assert.equal(result.provider, null);
  assert.equal(result.reason, 'UNSUPPORTED_COUNTRY');
});

test('bloquea si falta configuración local de Rebill', () => {
  const result = resolveSubscriptionProviderSelection(buildInput({
    countryCode: 'MX',
    currency: 'MXN',
    configuredProviders: {
      mercadoPago: true,
      rebill: false,
    },
  }));

  assert.equal(result.decision, 'BLOCKED');
  assert.equal(result.reason, 'MISSING_PROVIDER_CONFIG');
});

test('bloquea si falta configuración local de Mercado Pago', () => {
  const result = resolveSubscriptionProviderSelection(buildInput({
    countryCode: 'AR',
    configuredProviders: {
      mercadoPago: false,
      rebill: true,
    },
  }));

  assert.equal(result.decision, 'BLOCKED');
  assert.equal(result.reason, 'MISSING_PROVIDER_CONFIG');
});

test('no hace llamadas HTTP remotas', () => {
  const originalFetch = globalThis.fetch;
  let calls = 0;

  globalThis.fetch = (async () => {
    calls += 1;
    throw new Error('fetch should not be called');
  }) as typeof globalThis.fetch;

  try {
    const result = resolveSubscriptionProviderSelection(buildInput({
      countryCode: 'BR',
      currency: 'BRL',
    }));

    assert.equal(result.decision, 'SELECTED');
    assert.equal(result.provider, 'REBILL');
    assert.equal(calls, 0);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('policy default se devuelve si no hay configuración persistida', async () => {
  const policy = await getSubscriptionProviderPolicy();

  assert.deepEqual(policy, defaultSubscriptionProviderPolicy);
});

test('policy custom se lee correctamente', async () => {
  await updateSubscriptionProviderPolicy({
    AR: 'MERCADO_PAGO',
    BR: 'MANUAL',
  });

  const policy = await getSubscriptionProviderPolicy();

  assert.equal(policy.AR, 'MERCADO_PAGO');
  assert.equal(policy.BR, 'MANUAL');
  assert.equal(policy.CL, 'REBILL');
  assert.equal(policy.CO, 'REBILL');
});

test('policy inválida se rechaza', async () => {
  await assert.rejects(
    () => updateSubscriptionProviderPolicy({ AR: 'STRIPE' as any }),
    /no admite el provider/i,
  );

  await assert.rejects(
    () => updateSubscriptionProviderPolicy({ US: 'REBILL' as any }),
    /no admite el país/i,
  );
});

test('override por cuenta se guarda', async () => {
  const result = await setAccountSubscriptionProviderOverride('acct_test_1', 'REBILL');
  const persisted = await getAccountSubscriptionProviderOverride('acct_test_1');

  assert.equal(result, 'REBILL');
  assert.equal(persisted, 'REBILL');
});

test('override por cuenta se limpia con null', async () => {
  await setAccountSubscriptionProviderOverride('acct_test_2', 'MERCADO_PAGO');
  const cleared = await setAccountSubscriptionProviderOverride('acct_test_2', null);
  const persisted = await getAccountSubscriptionProviderOverride('acct_test_2');

  assert.equal(cleared, null);
  assert.equal(persisted, null);
});

test('override inválido se rechaza', async () => {
  await assert.rejects(
    () => setAccountSubscriptionProviderOverride('acct_test_3', 'STRIPE' as any),
    /no admite el valor/i,
  );
});

test('existingProvider sigue teniendo prioridad conceptual sobre override y policy país', async () => {
  await updateSubscriptionProviderPolicy({ AR: 'REBILL' });
  await setAccountSubscriptionProviderOverride('acct_test_4', 'REBILL');

  const accountOverrideProvider = await getAccountSubscriptionProviderOverride('acct_test_4');
  const result = resolveSubscriptionProviderSelection(buildInput({
    accountId: 'acct_test_4',
    countryCode: 'AR',
    currency: 'ARS',
    existingProvider: 'MERCADO_PAGO',
    accountOverrideProvider,
    remotePlans: { rebillRemotePlanId: 'remote_plan_professional_monthly' },
  }));

  assert.equal(result.decision, 'SELECTED');
  assert.equal(result.provider, 'MERCADO_PAGO');
  assert.equal(result.reason, 'EXISTING_PROVIDER');
});

test('buildSubscriptionProviderSelectionContext arma contexto real con override y policy persistida', async () => {
  await configureMercadoPagoRuntime();
  await configureRebillRuntime();
  await configureRebillPlan('PROFESSIONAL', 'BRL', 'remote_plan_professional_brl');
  await updateSubscriptionProviderPolicy({ BR: 'REBILL' });
  const fixture = await createAccountFixture({ countryCode: 'BR', subscription: { status: 'TRIAL', provider: null } });
  await setAccountSubscriptionProviderOverride(fixture.accountId, 'REBILL');

  try {
    const context = await buildSubscriptionProviderSelectionContext({
      accountId: fixture.accountId,
      billingCycle: 'monthly',
      plan: 'PROFESSIONAL',
    });

    assert.equal(context.accountId, fixture.accountId);
    assert.equal(context.countryCode, 'BR');
    assert.equal(context.currency, 'BRL');
    assert.equal(context.accountOverrideProvider, 'REBILL');
    assert.equal(context.countryPolicyProvider, 'REBILL');
    assert.equal(context.remotePlans?.rebillRemotePlanId, 'remote_plan_professional_brl');
  } finally {
    await cleanupAccountFixture(fixture.accountId, fixture.userId);
  }
});

test('cuenta existente MP conserva MP aunque policy diga Rebill', async () => {
  await configureMercadoPagoRuntime();
  await configureRebillRuntime();
  await configureRebillPlan('PROFESSIONAL', 'BRL', 'remote_plan_professional_brl');
  await updateSubscriptionProviderPolicy({ BR: 'REBILL' });
  const fixture = await createAccountFixture({
    countryCode: 'BR',
    subscription: {
      status: 'ACTIVE',
      provider: 'MERCADO_PAGO',
      countryCode: 'BR',
      recurringCurrency: 'BRL',
    },
  });

  try {
    const result = await resolveSubscriptionProviderForAccount({
      accountId: fixture.accountId,
      billingCycle: 'monthly',
      plan: 'PROFESSIONAL',
    });

    assert.equal(result.decision, 'SELECTED');
    assert.equal(result.provider, 'MERCADO_PAGO');
    assert.equal(result.reason, 'EXISTING_PROVIDER');
  } finally {
    await cleanupAccountFixture(fixture.accountId, fixture.userId);
  }
});

test('cuenta existente Rebill conserva Rebill aunque country sea AR', async () => {
  await configureMercadoPagoRuntime();
  await configureRebillRuntime();
  await configureRebillPlan('PROFESSIONAL', 'ARS', 'remote_plan_professional_ars');
  const fixture = await createAccountFixture({
    countryCode: 'AR',
    subscription: {
      status: 'ACTIVE',
      provider: 'REBILL',
      countryCode: 'AR',
      recurringCurrency: 'ARS',
    },
  });

  try {
    const result = await resolveSubscriptionProviderForAccount({
      accountId: fixture.accountId,
      billingCycle: 'monthly',
      plan: 'PROFESSIONAL',
    });

    assert.equal(result.decision, 'SELECTED');
    assert.equal(result.provider, 'REBILL');
    assert.equal(result.reason, 'EXISTING_PROVIDER');
  } finally {
    await cleanupAccountFixture(fixture.accountId, fixture.userId);
  }
});

test('override por cuenta a Rebill se aplica si no hay provider existente', async () => {
  await configureMercadoPagoRuntime();
  await configureRebillRuntime();
  await configureRebillPlan('PROFESSIONAL', 'BRL', 'remote_plan_professional_brl');
  const fixture = await createAccountFixture({ countryCode: 'BR', subscription: { status: 'TRIAL', provider: null } });
  await setAccountSubscriptionProviderOverride(fixture.accountId, 'REBILL');

  try {
    const result = await resolveSubscriptionProviderForAccount({
      accountId: fixture.accountId,
      billingCycle: 'monthly',
      plan: 'PROFESSIONAL',
    });

    assert.equal(result.decision, 'SELECTED');
    assert.equal(result.provider, 'REBILL');
    assert.equal(result.reason, 'ACCOUNT_OVERRIDE');
  } finally {
    await cleanupAccountFixture(fixture.accountId, fixture.userId);
  }
});

test('policy AR devuelve MP', async () => {
  await configureMercadoPagoRuntime();
  const fixture = await createAccountFixture({ countryCode: 'AR', subscription: { status: 'TRIAL', provider: null } });

  try {
    const result = await resolveSubscriptionProviderForAccount({
      accountId: fixture.accountId,
      billingCycle: 'monthly',
      plan: 'PROFESSIONAL',
    });

    assert.equal(result.decision, 'SELECTED');
    assert.equal(result.provider, 'MERCADO_PAGO');
    assert.equal(result.reason, 'COUNTRY_DEFAULT');
  } finally {
    await cleanupAccountFixture(fixture.accountId, fixture.userId);
  }
});

test('policy BR devuelve Rebill', async () => {
  await configureMercadoPagoRuntime();
  await configureRebillRuntime();
  await configureRebillPlan('PROFESSIONAL', 'BRL', 'remote_plan_professional_brl');
  const fixture = await createAccountFixture({ countryCode: 'BR', subscription: { status: 'TRIAL', provider: null } });

  try {
    const result = await resolveSubscriptionProviderForAccount({
      accountId: fixture.accountId,
      billingCycle: 'monthly',
      plan: 'PROFESSIONAL',
    });

    assert.equal(result.decision, 'SELECTED');
    assert.equal(result.provider, 'REBILL');
    assert.equal(result.reason, 'COUNTRY_DEFAULT');
  } finally {
    await cleanupAccountFixture(fixture.accountId, fixture.userId);
  }
});

test('Rebill sin remotePlanId devuelve BLOCKED', async () => {
  await configureMercadoPagoRuntime();
  await configureRebillRuntime();
  await configureRebillPlan('PROFESSIONAL', 'BRL', null as any);
  const fixture = await createAccountFixture({ countryCode: 'BR', subscription: { status: 'TRIAL', provider: null } });

  try {
    const result = await resolveSubscriptionProviderForAccount({
      accountId: fixture.accountId,
      billingCycle: 'monthly',
      plan: 'PROFESSIONAL',
    });

    assert.equal(result.decision, 'BLOCKED');
    assert.equal(result.reason, 'MISSING_REMOTE_PLAN');
  } finally {
    await cleanupAccountFixture(fixture.accountId, fixture.userId);
  }
});

test('Rebill disabled devuelve BLOCKED', async () => {
  await configureMercadoPagoRuntime();
  await configureRebillPlan('PROFESSIONAL', 'BRL', 'remote_plan_professional_brl');
  const fixture = await createAccountFixture({ countryCode: 'BR', subscription: { status: 'TRIAL', provider: null } });

  try {
    const result = await resolveSubscriptionProviderForAccount({
      accountId: fixture.accountId,
      billingCycle: 'monthly',
      plan: 'PROFESSIONAL',
    });

    assert.equal(result.decision, 'BLOCKED');
    assert.equal(result.reason, 'PROVIDER_DISABLED');
  } finally {
    await cleanupAccountFixture(fixture.accountId, fixture.userId);
  }
});

test('país desconocido devuelve BLOCKED', async () => {
  await configureMercadoPagoRuntime();
  const fixture = await createAccountFixture({ countryCode: 'US', subscription: { status: 'TRIAL', provider: null } });

  try {
    const result = await resolveSubscriptionProviderForAccount({
      accountId: fixture.accountId,
      billingCycle: 'monthly',
      plan: 'PROFESSIONAL',
    });

    assert.equal(result.decision, 'BLOCKED');
    assert.equal(result.reason, 'UNSUPPORTED_COUNTRY');
  } finally {
    await cleanupAccountFixture(fixture.accountId, fixture.userId);
  }
});

test('context builder y resolvedor no crean PaymentWebhookEvent ni AccountSubscriptionChange ni checkout', async () => {
  await configureMercadoPagoRuntime();
  await configureRebillRuntime();
  await configureRebillPlan('PROFESSIONAL', 'BRL', 'remote_plan_professional_brl');
  const fixture = await createAccountFixture({ countryCode: 'BR', subscription: { status: 'TRIAL', provider: null } });

  try {
    const beforeWebhookEvents = await prisma.paymentWebhookEvent.count({ where: { accountId: fixture.accountId } });
    const beforeChanges = await prisma.accountSubscriptionChange.count({ where: { accountId: fixture.accountId } });
    const beforeSubscription = await prisma.accountSubscription.findUniqueOrThrow({ where: { accountId: fixture.accountId } });

    const context = await buildSubscriptionProviderSelectionContext({
      accountId: fixture.accountId,
      billingCycle: 'monthly',
      plan: 'PROFESSIONAL',
    });
    const result = await resolveSubscriptionProviderForAccount({
      accountId: fixture.accountId,
      billingCycle: 'monthly',
      plan: 'PROFESSIONAL',
    });

    const afterWebhookEvents = await prisma.paymentWebhookEvent.count({ where: { accountId: fixture.accountId } });
    const afterChanges = await prisma.accountSubscriptionChange.count({ where: { accountId: fixture.accountId } });
    const afterSubscription = await prisma.accountSubscription.findUniqueOrThrow({ where: { accountId: fixture.accountId } });

    assert.equal(context.remotePlans?.rebillRemotePlanId, 'remote_plan_professional_brl');
    assert.equal(result.provider, 'REBILL');
    assert.equal(beforeWebhookEvents, afterWebhookEvents);
    assert.equal(beforeChanges, afterChanges);
    assert.equal(beforeSubscription.checkoutUrl, afterSubscription.checkoutUrl);
    assert.equal(afterSubscription.provider, null);
  } finally {
    await cleanupAccountFixture(fixture.accountId, fixture.userId);
  }
});