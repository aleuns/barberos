import assert from 'node:assert/strict';
import test from 'node:test';
import bcrypt from 'bcryptjs';
import { applyTestEnvOverrides } from '../scripts/test-env';

applyTestEnvOverrides();

let buildServer: typeof import('../server').buildServer;
let prisma: typeof import('../lib/prisma').prisma;
let env: typeof import('../lib/env').env;
let systemSettingsService: typeof import('../services/system-settings.service').systemSettingsService;
let reconcilePendingRebillSubscriptions: typeof import('../services/rebill-subscriptions.service').reconcilePendingRebillSubscriptions;

type Fixture = {
  userId: string;
  email: string;
  accountId: string;
  barberiaId: string;
  subscriptionId: string;
  externalReference: string;
};

test.beforeEach(async () => {
  process.env.REBILL_ENABLED = 'true';
  process.env.REBILL_ENV = 'sandbox';
  process.env.REBILL_API_BASE_URL = 'https://api.rebill.com/v3';
  process.env.REBILL_CHECKOUT_BASE_URL = 'https://pay.rebill.com/barberos-sandbox';
  process.env.REBILL_SECRET_KEY = 'TEST-REBILL-SECRET';
  process.env.REBILL_WEBHOOK_URL = 'https://api.barberos.fashion/api/payments/rebill/webhook';

  if (!buildServer || !prisma || !env) {
    ({ buildServer } = await import('../server'));
    ({ prisma } = await import('../lib/prisma'));
    ({ env } = await import('../lib/env'));
    ({ systemSettingsService } = await import('../services/system-settings.service'));
    ({ reconcilePendingRebillSubscriptions } = await import('../services/rebill-subscriptions.service'));
  }

  env.REBILL_ENABLED = true;
  env.REBILL_ENV = 'sandbox';
  env.REBILL_API_BASE_URL = 'https://api.rebill.com/v3';
  env.REBILL_CHECKOUT_BASE_URL = 'https://pay.rebill.com/barberos-sandbox';
  env.REBILL_SECRET_KEY = 'TEST-REBILL-SECRET';
  env.REBILL_WEBHOOK_URL = 'https://api.barberos.fashion/api/payments/rebill/webhook';
});

test.after(async () => {
  await prisma?.$disconnect();
});

async function createFixture(input: {
  plan?: 'INITIAL' | 'PROFESSIONAL' | 'MULTI_BRANCH';
  subscriptionPlan?: 'INITIAL' | 'PROFESSIONAL' | 'MULTI_BRANCH';
  status?: 'TRIAL' | 'PENDING_PAYMENT' | 'PENDING_ACTIVATION' | 'ACTIVE' | 'PAUSED' | 'PAST_DUE' | 'GRACE_PERIOD' | 'PAYMENT_FAILED' | 'SUSPENDED' | 'CANCELLED';
  providerReferenceId?: string | null;
} = {}): Promise<Fixture> {
  const suffix = `rebill-subscription-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const passwordHash = await bcrypt.hash('Segura1234!Aa', 10);
  const email = `owner-${suffix}@example.com`;
  const plan = input.plan ?? 'PROFESSIONAL';
  const subscriptionPlan = input.subscriptionPlan ?? plan;

  const user = await prisma.usuario.create({
    data: {
      nombre: 'Owner',
      apellido: 'Rebill Subscription',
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
      countryCode: 'AR',
      branding: { create: { businessName: `Cuenta ${suffix}` } },
      subscription: {
        create: {
          plan: subscriptionPlan,
          countryCode: 'AR',
          status: input.status ?? 'ACTIVE',
          provider: 'REBILL',
          externalReference,
          providerReferenceType: input.providerReferenceId ? 'REBILL_SUBSCRIPTION' : null,
          providerReferenceId: input.providerReferenceId ?? null,
        },
      },
    },
    include: {
      subscription: true,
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
  });

  return {
    userId: user.id,
    email,
    accountId: account.id,
    barberiaId: barberia.id,
    subscriptionId: account.subscription!.id,
    externalReference,
  };
}

async function cleanupFixture(fixture: Fixture) {
  await prisma.appNotification.deleteMany({ where: { cuentaId: fixture.accountId } });
  await prisma.paymentWebhookEvent.deleteMany({ where: { accountId: fixture.accountId } });
  await prisma.accountSubscriptionChange.deleteMany({ where: { accountId: fixture.accountId } });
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

async function setRebillPlanConfigForTest(input: {
  plan: 'INITIAL' | 'PROFESSIONAL' | 'MULTI_BRANCH';
  remotePlanIdSandbox: string;
  monthlyAmount?: number;
}) {
  await systemSettingsService.setSetting({
    key: `rebill.plan.${input.plan}`,
    value: 'v1',
    category: 'payments.rebill.plans',
    metadataJson: {
      monthly: {
        enabled: true,
        remotePlanIdSandbox: input.remotePlanIdSandbox,
        remotePlanIdProduction: null,
        syncStatus: 'SYNCED',
        lastSyncedAt: '2026-05-28T10:00:00.000Z',
        lastError: null,
        currencies: [
          { currency: 'ARS', amount: input.monthlyAmount ?? 30000, enabled: true, isDefault: true },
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
          { currency: 'ARS', amount: 0, enabled: false, isDefault: true },
          { currency: 'BRL', amount: 0, enabled: false, isDefault: false },
          { currency: 'CLP', amount: 0, enabled: false, isDefault: false },
          { currency: 'COP', amount: 0, enabled: false, isDefault: false },
          { currency: 'MXN', amount: 0, enabled: false, isDefault: false },
          { currency: 'PEN', amount: 0, enabled: false, isDefault: false },
        ],
      },
    },
  });
}

async function clearRebillPlanConfigForTest(plan: 'INITIAL' | 'PROFESSIONAL' | 'MULTI_BRANCH') {
  await prisma.systemSetting.deleteMany({ where: { key: `rebill.plan.${plan}`, environment: 'global' } });
}

test('POST /api/payments/subscription/cancel con mode=now registra intención Rebill y espera confirmación final por webhook', async () => {
  const app = await buildServer();
  const fixture = await createFixture({ providerReferenceId: 'sub_cancel_now_1' });
  const originalFetch = globalThis.fetch;
  let remoteStatus = 'active';
  const calls: Array<{ url: string; method: string }> = [];

  globalThis.fetch = async (input, init) => {
    const url = String(input);
    const method = init?.method ?? 'GET';
    calls.push({ url, method });

    if (url === 'https://api.rebill.com/v3/subscriptions/sub_cancel_now_1' && method === 'GET') {
      return jsonResponse({
        id: 'sub_cancel_now_1',
        status: remoteStatus,
        statusDetail: remoteStatus,
        externalReference: fixture.externalReference,
        updatedAt: '2026-05-28T12:00:00.000Z',
      });
    }

    if (url === 'https://api.rebill.com/v3/subscriptions/sub_cancel_now_1' && method === 'PATCH') {
      remoteStatus = 'cancelled';
      return jsonResponse({
        id: 'sub_cancel_now_1',
        status: 'cancelled',
        statusDetail: 'cancelled',
        externalReference: fixture.externalReference,
        updatedAt: '2026-05-28T12:01:00.000Z',
      });
    }

    throw new Error(`Unexpected fetch URL: ${url} ${method}`);
  };

  try {
    const cancelResponse = await app.inject({
      method: 'POST',
      url: '/api/payments/subscription/cancel',
      headers: authHeader(app, { id: fixture.userId, email: fixture.email }),
      payload: {
        accountId: fixture.accountId,
        mode: 'now',
      },
    });

    assert.equal(cancelResponse.statusCode, 202);

    const scheduled = await prisma.accountSubscription.findUniqueOrThrow({ where: { accountId: fixture.accountId } });
    const changes = await prisma.accountSubscriptionChange.findMany({ where: { accountId: fixture.accountId } });

    assert.equal(scheduled.status, 'ACTIVE');
    assert.equal(changes.length, 1);
    assert.equal(changes[0].type, 'CANCELLATION');
    assert.equal(changes[0].note, 'rebill_cancel_now_requested');
    assert.deepEqual(calls.map((item) => item.method), ['GET', 'PATCH']);

    const webhookResponse = await app.inject({
      method: 'POST',
      url: '/api/payments/rebill/webhook',
      payload: {
        webhook: {
          logId: 'rebill-cancel-now-1',
          event: 'subscription.updated',
        },
        data: {
          subscription: {
            id: 'sub_cancel_now_1',
            status: 'cancelled',
            externalReference: fixture.externalReference,
            metadata: {
              accountId: fixture.accountId,
            },
          },
        },
      },
    });

    assert.equal(webhookResponse.statusCode, 200);

    const cancelled = await prisma.accountSubscription.findUniqueOrThrow({ where: { accountId: fixture.accountId } });
    assert.equal(cancelled.status, 'CANCELLED');
  } finally {
    globalThis.fetch = originalFetch;
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('POST /api/payments/subscription/change-plan con Rebill pide PATCH /plan y confirma el plan final vía reconciliación', async () => {
  const app = await buildServer();
  const fixture = await createFixture({ plan: 'PROFESSIONAL', subscriptionPlan: 'PROFESSIONAL', providerReferenceId: 'sub_change_plan_1' });
  const originalFetch = globalThis.fetch;
  const calls: Array<{ url: string; method: string }> = [];
  let remotePlanId = 'remote_plan_professional_monthly';
  let remotePlanTitle = 'Professional mensual';
  let remoteAmount = 30000;

  await setRebillPlanConfigForTest({
    plan: 'MULTI_BRANCH',
    remotePlanIdSandbox: 'remote_plan_multi_branch_monthly',
    monthlyAmount: 45000,
  });

  globalThis.fetch = async (input, init) => {
    const url = String(input);
    const method = init?.method ?? 'GET';
    calls.push({ url, method });

    if (url === 'https://api.rebill.com/v3/subscriptions/sub_change_plan_1' && method === 'GET') {
      return jsonResponse({
        id: 'sub_change_plan_1',
        status: 'active',
        statusDetail: 'active',
        externalReference: fixture.externalReference,
        currency: 'ARS',
        amount: remoteAmount,
        plan: {
          id: remotePlanId,
          title: remotePlanTitle,
        },
        nextChargeDate: '2026-06-28T12:00:00.000Z',
        updatedAt: '2026-05-28T12:00:00.000Z',
      });
    }

    if (url === 'https://api.rebill.com/v3/subscriptions/sub_change_plan_1/plan' && method === 'PATCH') {
      remotePlanId = 'remote_plan_multi_branch_monthly';
      remotePlanTitle = 'Multi Sucursal mensual';
      remoteAmount = 45000;
      return jsonResponse({
        id: 'sub_change_plan_1',
        status: 'active',
        statusDetail: 'active',
        externalReference: fixture.externalReference,
        currency: 'ARS',
        amount: remoteAmount,
        plan: {
          id: remotePlanId,
          title: remotePlanTitle,
        },
        updatedAt: '2026-05-28T12:01:00.000Z',
      });
    }

    throw new Error(`Unexpected fetch URL: ${url} ${method}`);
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

    assert.equal(response.statusCode, 202);
    const body = response.json();
    assert.equal(body.providerRequestAccepted, true);
    assert.equal(body.confirmationMode, 'WEBHOOK_OR_RECONCILIATION');

    const pendingSubscription = await prisma.accountSubscription.findUniqueOrThrow({ where: { accountId: fixture.accountId } });
    const pendingChanges = await prisma.accountSubscriptionChange.findMany({ where: { accountId: fixture.accountId }, orderBy: { createdAt: 'asc' } });

    assert.equal(pendingSubscription.plan, 'PROFESSIONAL');
    assert.equal(pendingSubscription.changeStatus, 'UPGRADE_PENDING');
    assert.equal(pendingSubscription.pendingPlan, 'MULTI_BRANCH');
    assert.equal(pendingChanges.length, 1);
    assert.equal(pendingChanges[0].type, 'UPGRADE');
    assert.equal(pendingChanges[0].note, 'rebill_plan_switch_immediate_requested');
    assert.deepEqual(calls.map((item) => item.method), ['GET', 'PATCH']);

    calls.length = 0;

    const reconcileResponse = await app.inject({
      method: 'GET',
      url: '/api/payments/subscription',
      headers: authHeader(app, { id: fixture.userId, email: fixture.email }),
    });

    assert.equal(reconcileResponse.statusCode, 200);
    assert.deepEqual(calls.map((item) => item.method), ['GET']);

    const confirmedSubscription = await prisma.accountSubscription.findUniqueOrThrow({ where: { accountId: fixture.accountId } });
    const confirmedAccount = await prisma.cuenta.findUniqueOrThrow({ where: { id: fixture.accountId } });

    assert.equal(confirmedSubscription.plan, 'MULTI_BRANCH');
    assert.equal(confirmedSubscription.changeStatus, 'NONE');
    assert.equal(confirmedSubscription.pendingPlan, null);
    assert.equal(confirmedAccount.plan, 'MULTI_BRANCH');
  } finally {
    globalThis.fetch = originalFetch;
    await clearRebillPlanConfigForTest('MULTI_BRANCH');
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('POST /api/payments/subscription/change-plan con Rebill agenda downgrade local y ejecuta PATCH /plan al vencimiento', async () => {
  const app = await buildServer();
  const fixture = await createFixture({ plan: 'MULTI_BRANCH', subscriptionPlan: 'MULTI_BRANCH', providerReferenceId: 'sub_scheduled_downgrade_1' });
  const originalFetch = globalThis.fetch;
  const calls: Array<{ url: string; method: string }> = [];
  let remotePlanId = 'remote_plan_multi_branch_monthly';
  let remotePlanTitle = 'Multi Sucursal mensual';
  let remoteAmount = 45000;

  await setRebillPlanConfigForTest({
    plan: 'PROFESSIONAL',
    remotePlanIdSandbox: 'remote_plan_professional_monthly',
    monthlyAmount: 30000,
  });

  globalThis.fetch = async (input, init) => {
    const url = String(input);
    const method = init?.method ?? 'GET';
    calls.push({ url, method });

    if (url === 'https://api.rebill.com/v3/subscriptions/sub_scheduled_downgrade_1' && method === 'GET') {
      return jsonResponse({
        id: 'sub_scheduled_downgrade_1',
        status: 'active',
        statusDetail: 'active',
        externalReference: fixture.externalReference,
        currency: 'ARS',
        amount: remoteAmount,
        plan: {
          id: remotePlanId,
          title: remotePlanTitle,
        },
        nextChargeDate: '2026-06-28T12:00:00.000Z',
        updatedAt: '2026-05-28T12:00:00.000Z',
      });
    }

    if (url === 'https://api.rebill.com/v3/subscriptions/sub_scheduled_downgrade_1/plan' && method === 'PATCH') {
      remotePlanId = 'remote_plan_professional_monthly';
      remotePlanTitle = 'Professional mensual';
      remoteAmount = 30000;
      return jsonResponse({
        id: 'sub_scheduled_downgrade_1',
        status: 'active',
        statusDetail: 'active',
        externalReference: fixture.externalReference,
        currency: 'ARS',
        amount: remoteAmount,
        plan: {
          id: remotePlanId,
          title: remotePlanTitle,
        },
        updatedAt: '2026-06-28T12:01:00.000Z',
      });
    }

    throw new Error(`Unexpected fetch URL: ${url} ${method}`);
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
    const scheduled = await prisma.accountSubscription.findUniqueOrThrow({ where: { accountId: fixture.accountId } });
    const scheduledChanges = await prisma.accountSubscriptionChange.findMany({ where: { accountId: fixture.accountId }, orderBy: { createdAt: 'asc' } });

    assert.equal(scheduled.plan, 'MULTI_BRANCH');
    assert.equal(scheduled.changeStatus, 'DOWNGRADE_SCHEDULED');
    assert.equal(scheduled.pendingPlan, 'PROFESSIONAL');
    assert.ok(scheduled.changeEffectiveAt);
    assert.deepEqual(calls.map((item) => item.method), ['GET']);
    assert.equal(scheduledChanges.length, 1);
    assert.equal(scheduledChanges[0].type, 'DOWNGRADE');
    assert.equal(scheduledChanges[0].note, 'rebill_downgrade_period_end_requested');

    await prisma.accountSubscription.update({
      where: { accountId: fixture.accountId },
      data: {
        changeEffectiveAt: new Date(Date.now() - 60_000),
      },
    });

    calls.length = 0;

    const executeResponse = await app.inject({
      method: 'GET',
      url: '/api/payments/subscription',
      headers: authHeader(app, { id: fixture.userId, email: fixture.email }),
    });

    assert.equal(executeResponse.statusCode, 200);
    assert.deepEqual(calls.map((item) => item.method), ['GET', 'PATCH']);

    const pendingExecution = await prisma.accountSubscription.findUniqueOrThrow({ where: { accountId: fixture.accountId } });
    const scheduledChange = await prisma.accountSubscriptionChange.findFirstOrThrow({
      where: { accountId: fixture.accountId, note: 'rebill_downgrade_period_end_requested' },
      orderBy: { createdAt: 'desc' },
    });
    const executionPayload = scheduledChange.payloadJson as Record<string, unknown>;
    const executionRequest = executionPayload.request as Record<string, unknown>;
    const executionResponse = executionPayload.response as Record<string, unknown>;

    assert.equal(pendingExecution.plan, 'MULTI_BRANCH');
    assert.equal(pendingExecution.changeStatus, 'DOWNGRADE_SCHEDULED');
    assert.equal(pendingExecution.pendingPlan, 'PROFESSIONAL');
    assert.equal(pendingExecution.changeEffectiveAt, null);
    assert.equal(executionRequest.planId, 'remote_plan_professional_monthly');
    assert.equal((executionResponse.plan as Record<string, unknown>).id, 'remote_plan_professional_monthly');

    calls.length = 0;

    const webhookPayload = {
      webhook: {
        logId: 'rebill-scheduled-downgrade-1',
        event: 'subscription.updated',
      },
      data: {
        subscription: {
          id: 'sub_scheduled_downgrade_1',
          status: 'active',
          externalReference: fixture.externalReference,
          plan: {
            id: 'remote_plan_professional_monthly',
          },
          metadata: {
            accountId: fixture.accountId,
          },
        },
      },
    };

    const webhookFirst = await app.inject({ method: 'POST', url: '/api/payments/rebill/webhook', payload: webhookPayload });
    const webhookSecond = await app.inject({ method: 'POST', url: '/api/payments/rebill/webhook', payload: webhookPayload });

    assert.equal(webhookFirst.statusCode, 200);
    assert.equal(webhookSecond.statusCode, 200);
    assert.deepEqual(calls.map((item) => item.method), ['GET', 'GET']);

    const confirmed = await prisma.accountSubscription.findUniqueOrThrow({ where: { accountId: fixture.accountId } });
    const account = await prisma.cuenta.findUniqueOrThrow({ where: { id: fixture.accountId } });
    const webhookEvents = await prisma.paymentWebhookEvent.findMany({
      where: { provider: 'REBILL', requestId: 'rebill-scheduled-downgrade-1' },
    });
    const changes = await prisma.accountSubscriptionChange.findMany({ where: { accountId: fixture.accountId }, orderBy: { createdAt: 'asc' } });
    const reconciliationChange = changes.find((entry) => entry.note === 'reconciliation_sync');
    const webhookChange = changes.find((entry) => entry.note === 'rebill_subscription_active');

    assert.equal(confirmed.plan, 'PROFESSIONAL');
    assert.equal(confirmed.status, 'ACTIVE');
    assert.equal(confirmed.providerReferenceId, 'sub_scheduled_downgrade_1');
    assert.equal(confirmed.changeStatus, 'NONE');
    assert.equal(confirmed.pendingPlan, null);
    assert.equal(account.plan, 'PROFESSIONAL');
    assert.equal(webhookEvents.length, 1);
    assert.equal(changes.length, 3);
    assert.ok(reconciliationChange);
    assert.ok(webhookChange);
    assert.equal(webhookChange?.toPlan, 'PROFESSIONAL');
  } finally {
    globalThis.fetch = originalFetch;
    await clearRebillPlanConfigForTest('PROFESSIONAL');
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('POST /api/payments/subscription/cancel con mode=period_end no llama a Rebill y deja CANCELLATION_SCHEDULED local', async () => {
  const app = await buildServer();
  const fixture = await createFixture({ providerReferenceId: 'sub_cancel_period_end_1' });
  const originalFetch = globalThis.fetch;
  let fetchCalls = 0;

  globalThis.fetch = async () => {
    fetchCalls += 1;
    throw new Error('Rebill should not be called immediately for period_end cancellation');
  };

  try {
    const response = await app.inject({
      method: 'POST',
      url: '/api/payments/subscription/cancel',
      headers: authHeader(app, { id: fixture.userId, email: fixture.email }),
      payload: {
        accountId: fixture.accountId,
        mode: 'period_end',
      },
    });

    assert.equal(response.statusCode, 202);
    assert.equal(fetchCalls, 0);

    const subscription = await prisma.accountSubscription.findUniqueOrThrow({ where: { accountId: fixture.accountId } });
    const changes = await prisma.accountSubscriptionChange.findMany({ where: { accountId: fixture.accountId } });

    assert.equal(subscription.changeStatus, 'CANCELLATION_SCHEDULED');
    assert.equal(subscription.pendingPlan, 'INITIAL');
    assert.equal(subscription.cancelAtPeriodEnd, true);
    assert.equal(changes.length, 1);
    assert.equal(changes[0].note, 'rebill_cancel_period_end_requested');
  } finally {
    globalThis.fetch = originalFetch;
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('POST /api/payments/subscription/pause llama PATCH paused y no confirma PAUSED final sin webhook ni reconciliación', async () => {
  const app = await buildServer();
  const fixture = await createFixture({ providerReferenceId: 'sub_pause_1' });
  const originalFetch = globalThis.fetch;
  const calls: Array<{ url: string; method: string }> = [];

  globalThis.fetch = async (input, init) => {
    const url = String(input);
    const method = init?.method ?? 'GET';
    calls.push({ url, method });

    if (url === 'https://api.rebill.com/v3/subscriptions/sub_pause_1' && method === 'GET') {
      return jsonResponse({ id: 'sub_pause_1', status: 'active', statusDetail: 'active' });
    }

    if (url === 'https://api.rebill.com/v3/subscriptions/sub_pause_1' && method === 'PATCH') {
      return jsonResponse({ id: 'sub_pause_1', status: 'paused', statusDetail: 'paused' });
    }

    throw new Error(`Unexpected fetch URL: ${url} ${method}`);
  };

  try {
    const response = await app.inject({
      method: 'POST',
      url: '/api/payments/subscription/pause',
      headers: authHeader(app, { id: fixture.userId, email: fixture.email }),
      payload: {
        accountId: fixture.accountId,
      },
    });

    assert.equal(response.statusCode, 202);

    const subscription = await prisma.accountSubscription.findUniqueOrThrow({ where: { accountId: fixture.accountId } });
    const changes = await prisma.accountSubscriptionChange.findMany({ where: { accountId: fixture.accountId } });

    assert.equal(subscription.status, 'ACTIVE');
    assert.equal(subscription.changeStatus, 'PAUSE_SCHEDULED');
    assert.equal(changes.length, 1);
    assert.equal(changes[0].note, 'rebill_pause_requested');
    assert.deepEqual(calls.map((item) => item.method), ['GET', 'PATCH']);
  } finally {
    globalThis.fetch = originalFetch;
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('POST /api/payments/subscription/reactivate reactiva remoto desde paused', async () => {
  const app = await buildServer();
  const fixture = await createFixture({ providerReferenceId: 'sub_reactivate_paused_1', status: 'PAUSED' });
  const originalFetch = globalThis.fetch;
  const calls: Array<{ url: string; method: string }> = [];

  globalThis.fetch = async (input, init) => {
    const url = String(input);
    const method = init?.method ?? 'GET';
    calls.push({ url, method });

    if (url === 'https://api.rebill.com/v3/subscriptions/sub_reactivate_paused_1' && method === 'GET') {
      return jsonResponse({ id: 'sub_reactivate_paused_1', status: 'paused', statusDetail: 'paused' });
    }

    if (url === 'https://api.rebill.com/v3/subscriptions/sub_reactivate_paused_1' && method === 'PATCH') {
      return jsonResponse({ id: 'sub_reactivate_paused_1', status: 'active', statusDetail: 'active' });
    }

    throw new Error(`Unexpected fetch URL: ${url} ${method}`);
  };

  try {
    const response = await app.inject({
      method: 'POST',
      url: '/api/payments/subscription/reactivate',
      headers: authHeader(app, { id: fixture.userId, email: fixture.email }),
      payload: {
        accountId: fixture.accountId,
      },
    });

    assert.equal(response.statusCode, 200);

    const subscription = await prisma.accountSubscription.findUniqueOrThrow({ where: { accountId: fixture.accountId } });
    const changes = await prisma.accountSubscriptionChange.findMany({ where: { accountId: fixture.accountId } });

    assert.equal(subscription.status, 'PAUSED');
    assert.equal(subscription.changeStatus, 'REACTIVATION_PENDING');
    assert.equal(changes.length, 1);
    assert.equal(changes[0].type, 'REACTIVATION');
    assert.equal(changes[0].note, 'rebill_reactivation_requested');
    assert.deepEqual(calls.map((item) => item.method), ['GET', 'PATCH']);
  } finally {
    globalThis.fetch = originalFetch;
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('POST /api/payments/subscription/reactivate permite remote retrying -> active y rechaza cancelled', async () => {
  const app = await buildServer();
  const retryingFixture = await createFixture({ providerReferenceId: 'sub_retrying_1', status: 'PAST_DUE' });
  const cancelledFixture = await createFixture({ providerReferenceId: 'sub_cancelled_1', status: 'CANCELLED' });
  const originalFetch = globalThis.fetch;

  globalThis.fetch = async (input, init) => {
    const url = String(input);
    const method = init?.method ?? 'GET';

    if (url === 'https://api.rebill.com/v3/subscriptions/sub_retrying_1' && method === 'GET') {
      return jsonResponse({ id: 'sub_retrying_1', status: 'retrying', statusDetail: 'retrying' });
    }

    if (url === 'https://api.rebill.com/v3/subscriptions/sub_retrying_1' && method === 'PATCH') {
      return jsonResponse({ id: 'sub_retrying_1', status: 'active', statusDetail: 'active' });
    }

    if (url === 'https://api.rebill.com/v3/subscriptions/sub_cancelled_1' && method === 'GET') {
      return jsonResponse({ id: 'sub_cancelled_1', status: 'cancelled', statusDetail: 'cancelled' });
    }

    throw new Error(`Unexpected fetch URL: ${url} ${method}`);
  };

  try {
    const okResponse = await app.inject({
      method: 'POST',
      url: '/api/payments/subscription/reactivate',
      headers: authHeader(app, { id: retryingFixture.userId, email: retryingFixture.email }),
      payload: {
        accountId: retryingFixture.accountId,
      },
    });

    assert.equal(okResponse.statusCode, 200);

    const rejectedResponse = await app.inject({
      method: 'POST',
      url: '/api/payments/subscription/reactivate',
      headers: authHeader(app, { id: cancelledFixture.userId, email: cancelledFixture.email }),
      payload: {
        accountId: cancelledFixture.accountId,
      },
    });

    assert.equal(rejectedResponse.statusCode, 400);
    assert.match(rejectedResponse.body, /no puede reactivarse/i);
  } finally {
    globalThis.fetch = originalFetch;
    await cleanupFixture(retryingFixture);
    await cleanupFixture(cancelledFixture);
    await app.close();
  }
});

test('POST /api/payments/subscription/reactivate limpia cancelación programada local sin llamada remota', async () => {
  const app = await buildServer();
  const fixture = await createFixture({ providerReferenceId: 'sub_local_schedule_1' });
  const originalFetch = globalThis.fetch;
  let fetchCalls = 0;

  await prisma.accountSubscription.update({
    where: { accountId: fixture.accountId },
    data: {
      changeStatus: 'CANCELLATION_SCHEDULED',
      pendingPlan: 'INITIAL',
      cancelAtPeriodEnd: true,
      changeEffectiveAt: new Date(Date.now() + 86_400_000),
    },
  });

  globalThis.fetch = async () => {
    fetchCalls += 1;
    throw new Error('Remote Rebill call should not happen for local schedule cleanup');
  };

  try {
    const response = await app.inject({
      method: 'POST',
      url: '/api/payments/subscription/reactivate',
      headers: authHeader(app, { id: fixture.userId, email: fixture.email }),
      payload: {
        accountId: fixture.accountId,
      },
    });

    assert.equal(response.statusCode, 200);
    assert.equal(fetchCalls, 0);

    const subscription = await prisma.accountSubscription.findUniqueOrThrow({ where: { accountId: fixture.accountId } });
    assert.equal(subscription.changeStatus, 'NONE');
    assert.equal(subscription.cancelAtPeriodEnd, false);
  } finally {
    globalThis.fetch = originalFetch;
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('GET /api/payments/subscription reconcilia estado Rebill de forma segura', async () => {
  const app = await buildServer();
  const fixture = await createFixture({ providerReferenceId: 'sub_reconcile_1', status: 'ACTIVE' });
  const originalFetch = globalThis.fetch;
  let fetchCalls = 0;

  globalThis.fetch = async (input, init) => {
    const url = String(input);
    const method = init?.method ?? 'GET';

    if (url === 'https://api.rebill.com/v3/subscriptions/sub_reconcile_1' && method === 'GET') {
      fetchCalls += 1;
      return jsonResponse({
        id: 'sub_reconcile_1',
        status: 'paused',
        statusDetail: 'paused',
        nextChargeDate: '2026-06-28T12:00:00.000Z',
        updatedAt: '2026-05-28T13:00:00.000Z',
      });
    }

    throw new Error(`Unexpected fetch URL: ${url} ${method}`);
  };

  try {
    const response = await app.inject({
      method: 'GET',
      url: '/api/payments/subscription',
      headers: authHeader(app, { id: fixture.userId, email: fixture.email }),
    });

    assert.equal(response.statusCode, 200);
    assert.equal(fetchCalls, 1);

    const body = response.json();
    assert.equal(body.subscription.status, 'PAUSED');

    const subscription = await prisma.accountSubscription.findUniqueOrThrow({ where: { accountId: fixture.accountId } });
    assert.equal(subscription.status, 'PAUSED');
  } finally {
    globalThis.fetch = originalFetch;
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('reconcilePendingRebillSubscriptions confirma downgrade pendiente', async () => {
  const fixture = await createFixture({ plan: 'MULTI_BRANCH', subscriptionPlan: 'MULTI_BRANCH', providerReferenceId: 'sub_reconcile_downgrade_1', status: 'ACTIVE' });
  const originalFetch = globalThis.fetch;

  await setRebillPlanConfigForTest({ plan: 'PROFESSIONAL', remotePlanIdSandbox: 'remote_plan_professional_monthly', monthlyAmount: 30000 });
  await prisma.accountSubscription.update({
    where: { accountId: fixture.accountId },
    data: {
      changeStatus: 'DOWNGRADE_SCHEDULED',
      pendingPlan: 'PROFESSIONAL',
      changeEffectiveAt: null,
      lastProviderStatus: 'rebill_scheduled_downgrade_execution_requested',
    },
  });

  globalThis.fetch = async (input, init) => {
    const url = String(input);
    if (url === 'https://api.rebill.com/v3/subscriptions/sub_reconcile_downgrade_1' && (init?.method ?? 'GET') === 'GET') {
      return jsonResponse({
        id: 'sub_reconcile_downgrade_1',
        status: 'active',
        statusDetail: 'active',
        externalReference: fixture.externalReference,
        currency: 'ARS',
        amount: 30000,
        plan: { id: 'remote_plan_professional_monthly', title: 'Professional mensual' },
        updatedAt: '2026-05-28T18:00:00.000Z',
      });
    }

    throw new Error(`Unexpected fetch URL: ${url}`);
  };

  try {
    const result = await reconcilePendingRebillSubscriptions({ limit: 10, accountId: fixture.accountId });
    const subscription = await prisma.accountSubscription.findUniqueOrThrow({ where: { accountId: fixture.accountId } });
    const account = await prisma.cuenta.findUniqueOrThrow({ where: { id: fixture.accountId } });
    const changes = await prisma.accountSubscriptionChange.findMany({ where: { accountId: fixture.accountId } });

    assert.equal(result.scanned, 1);
    assert.equal(result.changed, 1);
    assert.equal(subscription.plan, 'PROFESSIONAL');
    assert.equal(subscription.changeStatus, 'NONE');
    assert.equal(subscription.pendingPlan, null);
    assert.equal(account.plan, 'PROFESSIONAL');
    assert.equal(changes.length, 1);
    assert.equal(changes[0].note, 'reconciliation_sync');
  } finally {
    globalThis.fetch = originalFetch;
    await clearRebillPlanConfigForTest('PROFESSIONAL');
    await cleanupFixture(fixture);
  }
});

test('reconcilePendingRebillSubscriptions confirma cancelación pendiente', async () => {
  const fixture = await createFixture({ plan: 'PROFESSIONAL', subscriptionPlan: 'PROFESSIONAL', providerReferenceId: 'sub_reconcile_cancel_1', status: 'ACTIVE' });
  const originalFetch = globalThis.fetch;

  await prisma.accountSubscription.update({
    where: { accountId: fixture.accountId },
    data: {
      changeStatus: 'CANCELLATION_SCHEDULED',
      pendingPlan: 'INITIAL',
      cancelAtPeriodEnd: true,
      lastProviderStatus: 'cancel_pending',
    },
  });

  globalThis.fetch = async (input, init) => {
    const url = String(input);
    if (url === 'https://api.rebill.com/v3/subscriptions/sub_reconcile_cancel_1' && (init?.method ?? 'GET') === 'GET') {
      return jsonResponse({
        id: 'sub_reconcile_cancel_1',
        status: 'cancelled',
        statusDetail: 'cancelled',
        externalReference: fixture.externalReference,
        updatedAt: '2026-05-28T18:05:00.000Z',
      });
    }

    throw new Error(`Unexpected fetch URL: ${url}`);
  };

  try {
    await reconcilePendingRebillSubscriptions({ limit: 10, accountId: fixture.accountId });
    const subscription = await prisma.accountSubscription.findUniqueOrThrow({ where: { accountId: fixture.accountId } });
    const changes = await prisma.accountSubscriptionChange.findMany({ where: { accountId: fixture.accountId } });

    assert.equal(subscription.status, 'CANCELLED');
    assert.equal(subscription.changeStatus, 'CANCELLED');
    assert.equal(subscription.pendingPlan, null);
    assert.equal(subscription.cancelAtPeriodEnd, false);
    assert.equal(changes.length, 1);
    assert.equal(changes[0].note, 'reconciliation_sync');
  } finally {
    globalThis.fetch = originalFetch;
    await cleanupFixture(fixture);
  }
});

test('reconcilePendingRebillSubscriptions confirma pausa pendiente', async () => {
  const fixture = await createFixture({ plan: 'PROFESSIONAL', subscriptionPlan: 'PROFESSIONAL', providerReferenceId: 'sub_reconcile_pause_1', status: 'ACTIVE' });
  const originalFetch = globalThis.fetch;

  await prisma.accountSubscription.update({
    where: { accountId: fixture.accountId },
    data: {
      changeStatus: 'PAUSE_SCHEDULED',
      lastProviderStatus: 'pause_requested',
    },
  });

  globalThis.fetch = async (input, init) => {
    const url = String(input);
    if (url === 'https://api.rebill.com/v3/subscriptions/sub_reconcile_pause_1' && (init?.method ?? 'GET') === 'GET') {
      return jsonResponse({
        id: 'sub_reconcile_pause_1',
        status: 'paused',
        statusDetail: 'paused',
        externalReference: fixture.externalReference,
        updatedAt: '2026-05-28T18:10:00.000Z',
      });
    }

    throw new Error(`Unexpected fetch URL: ${url}`);
  };

  try {
    await reconcilePendingRebillSubscriptions({ limit: 10, accountId: fixture.accountId });
    const subscription = await prisma.accountSubscription.findUniqueOrThrow({ where: { accountId: fixture.accountId } });
    const changes = await prisma.accountSubscriptionChange.findMany({ where: { accountId: fixture.accountId } });

    assert.equal(subscription.status, 'PAUSED');
    assert.equal(subscription.changeStatus, 'NONE');
    await reconcilePendingRebillSubscriptions({ limit: 10, accountId: fixture.accountId });
    assert.equal(changes[0].note, 'reconciliation_sync');
  } finally {
    globalThis.fetch = originalFetch;
    await cleanupFixture(fixture);
  }
});

test('reconcilePendingRebillSubscriptions confirma reactivación pendiente', async () => {
  const fixture = await createFixture({ plan: 'PROFESSIONAL', subscriptionPlan: 'PROFESSIONAL', providerReferenceId: 'sub_reconcile_reactivate_1', status: 'PAUSED' });
  const originalFetch = globalThis.fetch;

  await prisma.accountSubscription.update({
    where: { accountId: fixture.accountId },
    data: {
      changeStatus: 'REACTIVATION_PENDING',
      lastProviderStatus: 'reactivation_requested',
    },
  });

  globalThis.fetch = async (input, init) => {
    const url = String(input);
    if (url === 'https://api.rebill.com/v3/subscriptions/sub_reconcile_reactivate_1' && (init?.method ?? 'GET') === 'GET') {
      return jsonResponse({
        id: 'sub_reconcile_reactivate_1',
        status: 'active',
        statusDetail: 'active',
        externalReference: fixture.externalReference,
        updatedAt: '2026-05-28T18:15:00.000Z',
      });
    }

    throw new Error(`Unexpected fetch URL: ${url}`);
  };

  try {
    await reconcilePendingRebillSubscriptions({ limit: 10 });
    const subscription = await prisma.accountSubscription.findUniqueOrThrow({ where: { accountId: fixture.accountId } });
    const changes = await prisma.accountSubscriptionChange.findMany({ where: { accountId: fixture.accountId } });

    assert.equal(subscription.status, 'ACTIVE');
    assert.equal(subscription.changeStatus, 'NONE');
    assert.equal(changes.length, 1);
    assert.equal(changes[0].note, 'reconciliation_sync');
  } finally {
    globalThis.fetch = originalFetch;
    await cleanupFixture(fixture);
  }
});

test('reconcilePendingRebillSubscriptions conserva estado local ante processing remoto', async () => {
  const fixture = await createFixture({ plan: 'PROFESSIONAL', subscriptionPlan: 'PROFESSIONAL', providerReferenceId: 'sub_reconcile_processing_1', status: 'PAST_DUE' });
  const originalFetch = globalThis.fetch;

  await prisma.accountSubscription.update({
    where: { accountId: fixture.accountId },
    data: {
      lastProviderStatus: 'retrying',
    },
  });

  globalThis.fetch = async (input, init) => {
    const url = String(input);
    if (url === 'https://api.rebill.com/v3/subscriptions/sub_reconcile_processing_1' && (init?.method ?? 'GET') === 'GET') {
      return jsonResponse({
        id: 'sub_reconcile_processing_1',
        status: 'processing',
        statusDetail: 'processing',
        externalReference: fixture.externalReference,
        updatedAt: '2026-05-28T18:20:00.000Z',
      });
    }

    throw new Error(`Unexpected fetch URL: ${url}`);
  };

  try {
    await reconcilePendingRebillSubscriptions({ limit: 10 });
    const subscription = await prisma.accountSubscription.findUniqueOrThrow({ where: { accountId: fixture.accountId } });

    assert.equal(subscription.status, 'PAST_DUE');
    assert.equal(subscription.lastProviderStatus, 'processing');
  } finally {
    globalThis.fetch = originalFetch;
    await cleanupFixture(fixture);
  }
});

test('reconcilePendingRebillSubscriptions deja evento auditable si el plan remoto es desconocido', async () => {
  const fixture = await createFixture({ plan: 'MULTI_BRANCH', subscriptionPlan: 'MULTI_BRANCH', providerReferenceId: 'sub_reconcile_unknown_plan_1', status: 'ACTIVE' });
  const originalFetch = globalThis.fetch;

  await prisma.accountSubscription.update({
    where: { accountId: fixture.accountId },
    data: {
      changeStatus: 'DOWNGRADE_SCHEDULED',
      pendingPlan: 'PROFESSIONAL',
      lastProviderStatus: 'rebill_scheduled_downgrade_execution_requested',
    },
  });

  globalThis.fetch = async (input, init) => {
    const url = String(input);
    if (url === 'https://api.rebill.com/v3/subscriptions/sub_reconcile_unknown_plan_1' && (init?.method ?? 'GET') === 'GET') {
      return jsonResponse({
        id: 'sub_reconcile_unknown_plan_1',
        status: 'active',
        statusDetail: 'active',
        externalReference: fixture.externalReference,
        updatedAt: '2026-05-28T18:25:00.000Z',
        plan: { id: 'remote_plan_unknown_monthly', title: 'Unknown mensual' },
      });
    }

    throw new Error(`Unexpected fetch URL: ${url}`);
  };

  try {
    const result = await reconcilePendingRebillSubscriptions({ limit: 10, accountId: fixture.accountId });
    const subscription = await prisma.accountSubscription.findUniqueOrThrow({ where: { accountId: fixture.accountId } });
    const changes = await prisma.accountSubscriptionChange.findMany({ where: { accountId: fixture.accountId } });
    const payloadJson = changes[0].payloadJson as Record<string, unknown>;

    assert.equal(result.issues, 1);
    assert.equal(subscription.plan, 'MULTI_BRANCH');
    assert.equal(subscription.pendingPlan, 'PROFESSIONAL');
    assert.equal(subscription.lastProviderStatus, 'reconciliation_unknown_remote_plan');
    assert.equal(changes.length, 1);
    assert.equal(changes[0].note, 'reconciliation_sync');
    assert.equal(payloadJson.issue, 'UNKNOWN_REMOTE_PLAN');
  } finally {
    globalThis.fetch = originalFetch;
    await cleanupFixture(fixture);
  }
});

test('reconcilePendingRebillSubscriptions es idempotente sobre el mismo estado remoto', async () => {
  const fixture = await createFixture({ plan: 'PROFESSIONAL', subscriptionPlan: 'PROFESSIONAL', providerReferenceId: 'sub_reconcile_idempotent_1', status: 'PAST_DUE' });
  const originalFetch = globalThis.fetch;
  let fetchCalls = 0;

  await prisma.accountSubscription.update({
    where: { accountId: fixture.accountId },
    data: {
      lastProviderStatus: 'retrying',
    },
  });

  globalThis.fetch = async (input, init) => {
    const url = String(input);
    if (url === 'https://api.rebill.com/v3/subscriptions/sub_reconcile_idempotent_1' && (init?.method ?? 'GET') === 'GET') {
      fetchCalls += 1;
      return jsonResponse({
        id: 'sub_reconcile_idempotent_1',
        status: 'processing',
        statusDetail: 'processing',
        externalReference: fixture.externalReference,
        updatedAt: '2026-05-28T18:30:00.000Z',
      });
    }

    throw new Error(`Unexpected fetch URL: ${url}`);
  };

  try {
    const first = await reconcilePendingRebillSubscriptions({ limit: 10, accountId: fixture.accountId });
    const second = await reconcilePendingRebillSubscriptions({ limit: 10, accountId: fixture.accountId });
    const changes = await prisma.accountSubscriptionChange.findMany({ where: { accountId: fixture.accountId } });

    assert.equal(fetchCalls, 2);
    assert.equal(first.changed, 1);
    assert.equal(second.changed, 0);
    assert.equal(changes.length, 1);
    assert.equal(changes[0].note, 'reconciliation_sync');
  } finally {
    globalThis.fetch = originalFetch;
    await cleanupFixture(fixture);
  }
});

test('reconcilePendingRebillSubscriptions dry-run no persiste cambios locales ni AccountSubscriptionChange', async () => {
  const fixture = await createFixture({ plan: 'MULTI_BRANCH', subscriptionPlan: 'MULTI_BRANCH', providerReferenceId: 'sub_reconcile_dry_run_1', status: 'ACTIVE' });
  const originalFetch = globalThis.fetch;

  await setRebillPlanConfigForTest({ plan: 'PROFESSIONAL', remotePlanIdSandbox: 'remote_plan_professional_monthly', monthlyAmount: 30000 });
  await prisma.accountSubscription.update({
    where: { accountId: fixture.accountId },
    data: {
      changeStatus: 'DOWNGRADE_SCHEDULED',
      pendingPlan: 'PROFESSIONAL',
      lastProviderStatus: 'rebill_scheduled_downgrade_execution_requested',
    },
  });

  globalThis.fetch = async (input, init) => {
    const url = String(input);
    if (url === 'https://api.rebill.com/v3/subscriptions/sub_reconcile_dry_run_1' && (init?.method ?? 'GET') === 'GET') {
      return jsonResponse({
        id: 'sub_reconcile_dry_run_1',
        status: 'active',
        statusDetail: 'active',
        externalReference: fixture.externalReference,
        plan: { id: 'remote_plan_professional_monthly', title: 'Professional mensual' },
        updatedAt: '2026-05-28T18:35:00.000Z',
      });
    }

    throw new Error(`Unexpected fetch URL: ${url}`);
  };

  try {
    const result = await reconcilePendingRebillSubscriptions({ limit: 10, accountId: fixture.accountId, dryRun: true });
    const subscription = await prisma.accountSubscription.findUniqueOrThrow({ where: { accountId: fixture.accountId } });
    const changes = await prisma.accountSubscriptionChange.findMany({ where: { accountId: fixture.accountId } });

    assert.equal(result.dryRun, true);
    assert.equal(result.scanned, 1);
    assert.equal(result.changed, 1);
    assert.equal(subscription.plan, 'MULTI_BRANCH');
    assert.equal(subscription.changeStatus, 'DOWNGRADE_SCHEDULED');
    assert.equal(subscription.pendingPlan, 'PROFESSIONAL');
    assert.equal(changes.length, 0);
  } finally {
    globalThis.fetch = originalFetch;
    await clearRebillPlanConfigForTest('PROFESSIONAL');
    await cleanupFixture(fixture);
  }
});

test('reconcilePendingRebillSubscriptions tolera errores remotos parciales sin cortar el lote', async () => {
  const okFixture = await createFixture({ plan: 'PROFESSIONAL', subscriptionPlan: 'PROFESSIONAL', providerReferenceId: 'sub_reconcile_partial_ok_1', status: 'PAUSED' });
  const failedFixture = await createFixture({ plan: 'PROFESSIONAL', subscriptionPlan: 'PROFESSIONAL', providerReferenceId: 'sub_reconcile_partial_fail_1', status: 'PAST_DUE' });
  const originalFetch = globalThis.fetch;

  await prisma.accountSubscription.update({
    where: { accountId: okFixture.accountId },
    data: { changeStatus: 'REACTIVATION_PENDING', lastProviderStatus: 'reactivation_requested' },
  });
  await prisma.accountSubscription.update({
    where: { accountId: failedFixture.accountId },
    data: { lastProviderStatus: 'retrying' },
  });

  globalThis.fetch = async (input, init) => {
    const url = String(input);
    if (url === 'https://api.rebill.com/v3/subscriptions/sub_reconcile_partial_ok_1' && (init?.method ?? 'GET') === 'GET') {
      return jsonResponse({
        id: 'sub_reconcile_partial_ok_1',
        status: 'active',
        statusDetail: 'active',
        externalReference: okFixture.externalReference,
        updatedAt: '2026-05-28T18:40:00.000Z',
      });
    }

    if (url === 'https://api.rebill.com/v3/subscriptions/sub_reconcile_partial_fail_1' && (init?.method ?? 'GET') === 'GET') {
      throw new Error('rebill_remote_timeout');
    }

    throw new Error(`Unexpected fetch URL: ${url}`);
  };

  try {
    const result = await reconcilePendingRebillSubscriptions({
      limit: 10,
      accountIds: [okFixture.accountId, failedFixture.accountId],
    });
    const okSubscription = await prisma.accountSubscription.findUniqueOrThrow({ where: { accountId: okFixture.accountId } });
    const failedSubscription = await prisma.accountSubscription.findUniqueOrThrow({ where: { accountId: failedFixture.accountId } });

    assert.equal(result.candidates, 2);
    assert.equal(result.scanned, 2);
    assert.equal(result.changed, 1);
    assert.equal(result.unchanged, 0);
    assert.equal(result.failed, 1);
    assert.equal(okSubscription.status, 'ACTIVE');
    assert.equal(okSubscription.changeStatus, 'NONE');
    assert.equal(failedSubscription.status, 'PAST_DUE');
  } finally {
    globalThis.fetch = originalFetch;
    await cleanupFixture(okFixture);
    await cleanupFixture(failedFixture);
  }
});
