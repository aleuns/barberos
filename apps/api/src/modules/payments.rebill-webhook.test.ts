import assert from 'node:assert/strict';
import test from 'node:test';
import bcrypt from 'bcryptjs';
import { applyTestEnvOverrides } from '../scripts/test-env';

applyTestEnvOverrides();

let buildServer: typeof import('../server').buildServer;
let prisma: typeof import('../lib/prisma').prisma;
let env: typeof import('../lib/env').env;
let systemSettingsService: typeof import('../services/system-settings.service').systemSettingsService;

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

async function createFixture(input?: {
  currentPlan?: 'INITIAL' | 'PROFESSIONAL' | 'MULTI_BRANCH';
  subscriptionPlan?: 'INITIAL' | 'PROFESSIONAL' | 'MULTI_BRANCH';
  status?: 'TRIAL' | 'PENDING_PAYMENT' | 'PENDING_ACTIVATION' | 'ACTIVE' | 'PAUSED' | 'PAST_DUE' | 'GRACE_PERIOD' | 'PAYMENT_FAILED' | 'SUSPENDED' | 'CANCELLED';
  providerReferenceId?: string | null;
  providerPaymentId?: string | null;
}): Promise<Fixture> {
  const suffix = `rebill-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const passwordHash = await bcrypt.hash('Segura1234!Aa', 10);
  const currentPlan = input?.currentPlan ?? 'PROFESSIONAL';
  const subscriptionPlan = input?.subscriptionPlan ?? 'MULTI_BRANCH';
  const status = input?.status ?? 'PENDING_PAYMENT';
  const email = `owner-${suffix}@example.com`;

  const user = await prisma.usuario.create({
    data: {
      nombre: 'Owner',
      apellido: 'Rebill',
      email,
      passwordHash,
    },
  });

  const externalReference = `acct-${suffix}`;
  const account = await prisma.cuenta.create({
    data: {
      ownerId: user.id,
      plan: currentPlan,
      businessName: `Cuenta ${suffix}`,
      slug: `cuenta-${suffix}`,
      countryCode: 'AR',
      branding: { create: { businessName: `Cuenta ${suffix}` } },
      subscription: {
        create: {
          plan: subscriptionPlan,
          countryCode: 'AR',
          status,
          provider: 'REBILL',
          externalReference,
          providerReferenceType: input?.providerReferenceId ? 'REBILL_SUBSCRIPTION' : null,
          providerReferenceId: input?.providerReferenceId ?? null,
          providerPaymentId: input?.providerPaymentId ?? null,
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
  await prisma.usuarioBarberia.deleteMany({ where: { barberiaId: fixture.barberiaId } });
  await prisma.sucursal.deleteMany({ where: { barberiaId: fixture.barberiaId } });
  await prisma.barberia.deleteMany({ where: { id: fixture.barberiaId } });
  await prisma.accountBranding.deleteMany({ where: { accountId: fixture.accountId } });
  await prisma.accountSubscription.deleteMany({ where: { accountId: fixture.accountId } });
  await prisma.cuenta.deleteMany({ where: { id: fixture.accountId } });
  await prisma.usuario.deleteMany({ where: { id: fixture.userId } });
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
          { currency: 'ARS', amount: input.monthlyAmount ?? 45000, enabled: true, isDefault: true },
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

test('POST /api/payments/rebill/webhook maneja payload invalido de forma controlada', async () => {
  const app = await buildServer();

  try {
    const response = await app.inject({
      method: 'POST',
      url: '/api/payments/rebill/webhook',
      payload: {
        metadata: {
          secret: 'do-not-store',
        },
      },
    });

    assert.equal(response.statusCode, 200);
    assert.deepEqual(response.json(), { ok: true });

    const event = await prisma.paymentWebhookEvent.findFirst({
      where: { provider: 'REBILL' },
      orderBy: { createdAt: 'desc' },
    });

    assert.ok(event);
    assert.equal(event?.eventType, null);
    assert.ok(event?.processedAt);
  } finally {
    await prisma.paymentWebhookEvent.deleteMany({ where: { provider: 'REBILL', accountId: null } });
    await app.close();
  }
});

test('POST /api/payments/rebill/webhook registra nueva suscripcion', async () => {
  const app = await buildServer();
  const fixture = await createFixture();

  try {
    const response = await app.inject({
      method: 'POST',
      url: '/api/payments/rebill/webhook',
      payload: {
        webhook: {
          logId: 'rebill-sub-created-1',
          event: 'subscription.created',
        },
        data: {
          subscription: {
            id: 'sub_created_1',
            status: 'processing',
            externalReference: fixture.externalReference,
            metadata: {
              accountId: fixture.accountId,
            },
          },
        },
      },
    });

    assert.equal(response.statusCode, 200);

    const webhookEvent = await prisma.paymentWebhookEvent.findFirstOrThrow({
      where: {
        provider: 'REBILL',
        requestId: 'rebill-sub-created-1',
      },
    });
    const subscription = await prisma.accountSubscription.findUniqueOrThrow({ where: { accountId: fixture.accountId } });

    assert.equal(webhookEvent.eventType, 'subscription.created');
    assert.equal(webhookEvent.resourceType, 'subscription');
    assert.equal(webhookEvent.resourceId, 'sub_created_1');
    assert.equal(webhookEvent.accountId, fixture.accountId);
    assert.equal(subscription.providerReferenceId, 'sub_created_1');
    assert.equal(subscription.status, 'PENDING_PAYMENT');
  } finally {
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('POST /api/payments/rebill/webhook con pago pending no activa', async () => {
  const app = await buildServer();
  const fixture = await createFixture();

  try {
    const response = await app.inject({
      method: 'POST',
      url: '/api/payments/rebill/webhook',
      payload: {
        webhook: {
          logId: 'rebill-payment-pending-1',
          event: 'payment.updated',
        },
        data: {
          payment: {
            id: 'pay_pending_1',
            status: 'pending',
            amount: 60000,
            currency: 'ARS',
            subscriptionId: 'sub_pending_1',
            externalReference: fixture.externalReference,
            metadata: {
              accountId: fixture.accountId,
            },
          },
        },
      },
    });

    assert.equal(response.statusCode, 200);

    const subscription = await prisma.accountSubscription.findUniqueOrThrow({ where: { accountId: fixture.accountId } });
    const account = await prisma.cuenta.findUniqueOrThrow({ where: { id: fixture.accountId } });

    assert.equal(subscription.status, 'PENDING_PAYMENT');
    assert.equal(subscription.activatedAt, null);
    assert.equal(subscription.providerPaymentId, 'pay_pending_1');
    assert.equal(account.plan, 'PROFESSIONAL');
  } finally {
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('POST /api/payments/rebill/webhook con pago approved activa la cuenta', async () => {
  const app = await buildServer();
  const fixture = await createFixture();
  const originalFetch = globalThis.fetch;

  globalThis.fetch = async (input) => {
    const url = String(input);
    if (url === 'https://api.rebill.com/v3/payments/pay_approved_1') {
      return jsonResponse({
        id: 'pay_approved_1',
        status: 'approved',
        amount: 60000,
        currency: 'ARS',
        subscriptionId: 'sub_live_1',
        externalReference: fixture.externalReference,
        paidAt: '2026-05-28T15:00:00.000Z',
        metadata: {
          accountId: fixture.accountId,
        },
      });
    }

    throw new Error(`Unexpected fetch URL: ${url}`);
  };

  try {
    const response = await app.inject({
      method: 'POST',
      url: '/api/payments/rebill/webhook',
      payload: {
        webhook: {
          logId: 'rebill-payment-approved-1',
          event: 'payment.updated',
        },
        data: {
          payment: {
            id: 'pay_approved_1',
            status: 'approved',
            metadata: {
              accountId: fixture.accountId,
            },
          },
        },
      },
    });

    assert.equal(response.statusCode, 200);

    const subscription = await prisma.accountSubscription.findUniqueOrThrow({ where: { accountId: fixture.accountId } });
    const account = await prisma.cuenta.findUniqueOrThrow({ where: { id: fixture.accountId } });
    const changes = await prisma.accountSubscriptionChange.findMany({ where: { accountId: fixture.accountId } });

    assert.equal(subscription.status, 'ACTIVE');
    assert.equal(subscription.providerPaymentId, 'pay_approved_1');
    assert.equal(subscription.providerReferenceId, 'sub_live_1');
    assert.ok(subscription.activatedAt);
    assert.equal(account.plan, 'MULTI_BRANCH');
    assert.equal(changes.length, 1);
    assert.equal(changes[0]?.type, 'PAYMENT_APPROVED');
  } finally {
    globalThis.fetch = originalFetch;
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('POST /api/payments/rebill/webhook con pago failed no activa', async () => {
  const app = await buildServer();
  const fixture = await createFixture();

  try {
    const response = await app.inject({
      method: 'POST',
      url: '/api/payments/rebill/webhook',
      payload: {
        webhook: {
          logId: 'rebill-payment-failed-1',
          event: 'payment.updated',
        },
        data: {
          payment: {
            id: 'pay_failed_1',
            status: 'rejected',
            subscriptionId: 'sub_failed_1',
            externalReference: fixture.externalReference,
            metadata: {
              accountId: fixture.accountId,
            },
          },
        },
      },
    });

    assert.equal(response.statusCode, 200);

    const subscription = await prisma.accountSubscription.findUniqueOrThrow({ where: { accountId: fixture.accountId } });
    const account = await prisma.cuenta.findUniqueOrThrow({ where: { id: fixture.accountId } });
    const changes = await prisma.accountSubscriptionChange.findMany({ where: { accountId: fixture.accountId } });

    assert.equal(subscription.status, 'PAYMENT_FAILED');
    assert.equal(subscription.activatedAt, null);
    assert.equal(account.plan, 'PROFESSIONAL');
    assert.equal(changes.length, 1);
    assert.equal(changes[0]?.type, 'PAYMENT_FAILED');
  } finally {
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('POST /api/payments/rebill/webhook con suscripcion active activa la cuenta', async () => {
  const app = await buildServer();
  const fixture = await createFixture();
  const originalFetch = globalThis.fetch;

  globalThis.fetch = async (input) => {
    const url = String(input);
    if (url === 'https://api.rebill.com/v3/subscriptions/sub_active_1') {
      return jsonResponse({
        id: 'sub_active_1',
        status: 'active',
        externalReference: fixture.externalReference,
        updatedAt: '2026-05-28T16:00:00.000Z',
        metadata: {
          accountId: fixture.accountId,
        },
      });
    }

    throw new Error(`Unexpected fetch URL: ${url}`);
  };

  try {
    const response = await app.inject({
      method: 'POST',
      url: '/api/payments/rebill/webhook',
      payload: {
        webhook: {
          logId: 'rebill-sub-active-1',
          event: 'subscription.updated',
        },
        data: {
          subscription: {
            id: 'sub_active_1',
            status: 'active',
            metadata: {
              accountId: fixture.accountId,
            },
          },
        },
      },
    });

    assert.equal(response.statusCode, 200);

    const subscription = await prisma.accountSubscription.findUniqueOrThrow({ where: { accountId: fixture.accountId } });
    const account = await prisma.cuenta.findUniqueOrThrow({ where: { id: fixture.accountId } });
    const changes = await prisma.accountSubscriptionChange.findMany({ where: { accountId: fixture.accountId } });

    assert.equal(subscription.status, 'ACTIVE');
    assert.equal(subscription.providerReferenceId, 'sub_active_1');
    assert.equal(account.plan, 'MULTI_BRANCH');
    assert.equal(changes.length, 1);
    assert.equal(changes[0]?.type, 'WEBHOOK_SYNC');
  } finally {
    globalThis.fetch = originalFetch;
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('POST /api/payments/rebill/webhook con subscription.updated confirma cambio de plan remoto e ignora duplicados', async () => {
  const app = await buildServer();
  const fixture = await createFixture({
    currentPlan: 'PROFESSIONAL',
    subscriptionPlan: 'PROFESSIONAL',
    status: 'ACTIVE',
    providerReferenceId: 'sub_plan_change_1',
  });
  const originalFetch = globalThis.fetch;
  let fetchCalls = 0;

  await setRebillPlanConfigForTest({
    plan: 'MULTI_BRANCH',
    remotePlanIdSandbox: 'remote_plan_multi_branch_monthly',
    monthlyAmount: 45000,
  });

  await prisma.accountSubscription.update({
    where: { accountId: fixture.accountId },
    data: {
      changeStatus: 'UPGRADE_PENDING',
      pendingPlan: 'MULTI_BRANCH',
      lastProviderStatus: 'upgrade_pending',
    },
  });

  await prisma.accountSubscriptionChange.create({
    data: {
      accountId: fixture.accountId,
      subscriptionId: fixture.subscriptionId,
      type: 'UPGRADE',
      status: 'UPGRADE_PENDING',
      fromPlan: 'PROFESSIONAL',
      toPlan: 'MULTI_BRANCH',
      fromProviderReferenceId: 'sub_plan_change_1',
      toProviderReferenceId: 'sub_plan_change_1',
      note: 'rebill_plan_switch_immediate_requested',
    },
  });

  globalThis.fetch = async (input) => {
    const url = String(input);
    if (url === 'https://api.rebill.com/v3/subscriptions/sub_plan_change_1') {
      fetchCalls += 1;
      return jsonResponse({
        id: 'sub_plan_change_1',
        status: 'active',
        statusDetail: 'active',
        externalReference: fixture.externalReference,
        updatedAt: '2026-05-28T16:30:00.000Z',
        amount: 45000,
        currency: 'ARS',
        plan: {
          id: 'remote_plan_multi_branch_monthly',
          title: 'Multi Sucursal mensual',
        },
        metadata: {
          accountId: fixture.accountId,
          secret: 'should-not-leak',
          apiKey: 'should-not-leak',
        },
      });
    }

    throw new Error(`Unexpected fetch URL: ${url}`);
  };

  try {
    const payload = {
      webhook: {
        logId: 'rebill-plan-change-1',
        event: 'subscription.updated',
      },
      data: {
        subscription: {
          id: 'sub_plan_change_1',
          status: 'active',
          externalReference: fixture.externalReference,
          plan: {
            id: 'remote_plan_multi_branch_monthly',
          },
          metadata: {
            accountId: fixture.accountId,
          },
        },
      },
    };

    const first = await app.inject({ method: 'POST', url: '/api/payments/rebill/webhook', payload });
    const second = await app.inject({ method: 'POST', url: '/api/payments/rebill/webhook', payload });

    assert.equal(first.statusCode, 200);
    assert.equal(second.statusCode, 200);
    assert.equal(fetchCalls, 2);

    const subscription = await prisma.accountSubscription.findUniqueOrThrow({ where: { accountId: fixture.accountId } });
    const account = await prisma.cuenta.findUniqueOrThrow({ where: { id: fixture.accountId } });
    const webhookEvents = await prisma.paymentWebhookEvent.findMany({
      where: {
        provider: 'REBILL',
        requestId: 'rebill-plan-change-1',
      },
    });
    const changes = await prisma.accountSubscriptionChange.findMany({
      where: { accountId: fixture.accountId },
      orderBy: { createdAt: 'asc' },
    });

    assert.equal(subscription.plan, 'MULTI_BRANCH');
    assert.equal(subscription.status, 'ACTIVE');
    assert.equal(subscription.providerReferenceId, 'sub_plan_change_1');
    assert.equal(subscription.changeStatus, 'NONE');
    assert.equal(subscription.pendingPlan, null);
    assert.equal(account.plan, 'MULTI_BRANCH');

    assert.equal(webhookEvents.length, 1);
    assert.equal(webhookEvents[0]?.eventType, 'subscription.updated');
    assert.equal(webhookEvents[0]?.resourceType, 'subscription');
    assert.equal(webhookEvents[0]?.resourceId, 'sub_plan_change_1');
    assert.equal(webhookEvents[0]?.accountId, fixture.accountId);
    assert.equal(webhookEvents[0]?.subscriptionId, fixture.subscriptionId);
    const serializedPayload = JSON.stringify(webhookEvents[0]?.payloadJson ?? null);
    assert.doesNotMatch(serializedPayload, /should-not-leak/);
    assert.doesNotMatch(serializedPayload, /secret/i);
    assert.doesNotMatch(serializedPayload, /apiKey/i);

    assert.equal(changes.length, 2);
    assert.equal(changes[0]?.type, 'UPGRADE');
    assert.equal(changes[1]?.type, 'WEBHOOK_SYNC');
    assert.equal(changes[1]?.fromPlan, 'PROFESSIONAL');
    assert.equal(changes[1]?.toPlan, 'MULTI_BRANCH');
    assert.equal(changes[1]?.toProviderReferenceId, 'sub_plan_change_1');
    assert.equal(changes[1]?.note, 'rebill_subscription_active');
  } finally {
    globalThis.fetch = originalFetch;
    await clearRebillPlanConfigForTest('MULTI_BRANCH');
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('POST /api/payments/rebill/webhook confirma downgrade programado pendiente e ignora duplicados', async () => {
  const app = await buildServer();
  const fixture = await createFixture({
    currentPlan: 'MULTI_BRANCH',
    subscriptionPlan: 'MULTI_BRANCH',
    status: 'ACTIVE',
    providerReferenceId: 'sub_plan_downgrade_1',
  });
  const originalFetch = globalThis.fetch;
  let fetchCalls = 0;

  await setRebillPlanConfigForTest({
    plan: 'PROFESSIONAL',
    remotePlanIdSandbox: 'remote_plan_professional_monthly',
    monthlyAmount: 30000,
  });

  await prisma.accountSubscription.update({
    where: { accountId: fixture.accountId },
    data: {
      changeStatus: 'DOWNGRADE_SCHEDULED',
      pendingPlan: 'PROFESSIONAL',
      lastProviderStatus: 'rebill_scheduled_downgrade_execution_requested',
      changeEffectiveAt: null,
    },
  });

  await prisma.accountSubscriptionChange.create({
    data: {
      accountId: fixture.accountId,
      subscriptionId: fixture.subscriptionId,
      type: 'DOWNGRADE',
      status: 'DOWNGRADE_SCHEDULED',
      fromPlan: 'MULTI_BRANCH',
      toPlan: 'PROFESSIONAL',
      fromProviderReferenceId: 'sub_plan_downgrade_1',
      toProviderReferenceId: 'sub_plan_downgrade_1',
      note: 'rebill_downgrade_period_end_requested',
    },
  });

  globalThis.fetch = async (input) => {
    const url = String(input);
    if (url === 'https://api.rebill.com/v3/subscriptions/sub_plan_downgrade_1') {
      fetchCalls += 1;
      return jsonResponse({
        id: 'sub_plan_downgrade_1',
        status: 'active',
        statusDetail: 'active',
        externalReference: fixture.externalReference,
        updatedAt: '2026-05-28T16:40:00.000Z',
        amount: 30000,
        currency: 'ARS',
        plan: {
          id: 'remote_plan_professional_monthly',
          title: 'Professional mensual',
        },
        metadata: {
          accountId: fixture.accountId,
        },
      });
    }

    throw new Error(`Unexpected fetch URL: ${url}`);
  };

  try {
    const payload = {
      webhook: {
        logId: 'rebill-downgrade-webhook-1',
        event: 'subscription.updated',
      },
      data: {
        subscription: {
          id: 'sub_plan_downgrade_1',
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

    const first = await app.inject({ method: 'POST', url: '/api/payments/rebill/webhook', payload });
    const second = await app.inject({ method: 'POST', url: '/api/payments/rebill/webhook', payload });

    assert.equal(first.statusCode, 200);
    assert.equal(second.statusCode, 200);
    assert.equal(fetchCalls, 2);

    const subscription = await prisma.accountSubscription.findUniqueOrThrow({ where: { accountId: fixture.accountId } });
    const account = await prisma.cuenta.findUniqueOrThrow({ where: { id: fixture.accountId } });
    const webhookEvents = await prisma.paymentWebhookEvent.findMany({
      where: { provider: 'REBILL', requestId: 'rebill-downgrade-webhook-1' },
    });
    const changes = await prisma.accountSubscriptionChange.findMany({ where: { accountId: fixture.accountId }, orderBy: { createdAt: 'asc' } });

    assert.equal(subscription.plan, 'PROFESSIONAL');
    assert.equal(subscription.status, 'ACTIVE');
    assert.equal(subscription.providerReferenceId, 'sub_plan_downgrade_1');
    assert.equal(subscription.changeStatus, 'NONE');
    assert.equal(subscription.pendingPlan, null);
    assert.equal(account.plan, 'PROFESSIONAL');
    assert.equal(webhookEvents.length, 1);
    assert.equal(changes.length, 2);
    assert.equal(changes[0]?.type, 'DOWNGRADE');
    assert.equal(changes[1]?.type, 'WEBHOOK_SYNC');
    assert.equal(changes[1]?.fromPlan, 'MULTI_BRANCH');
    assert.equal(changes[1]?.toPlan, 'PROFESSIONAL');
  } finally {
    globalThis.fetch = originalFetch;
    await clearRebillPlanConfigForTest('PROFESSIONAL');
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('POST /api/payments/rebill/webhook es idempotente ante duplicados', async () => {
  const app = await buildServer();
  const fixture = await createFixture();
  const originalFetch = globalThis.fetch;

  globalThis.fetch = async (input) => {
    const url = String(input);
    if (url === 'https://api.rebill.com/v3/payments/pay_dup_1') {
      return jsonResponse({
        id: 'pay_dup_1',
        status: 'approved',
        amount: 60000,
        currency: 'ARS',
        subscriptionId: 'sub_dup_1',
        externalReference: fixture.externalReference,
        metadata: {
          accountId: fixture.accountId,
        },
      });
    }

    throw new Error(`Unexpected fetch URL: ${url}`);
  };

  try {
    const payload = {
      webhook: {
        logId: 'rebill-dup-1',
        event: 'payment.updated',
      },
      data: {
        payment: {
          id: 'pay_dup_1',
          status: 'approved',
          metadata: {
            accountId: fixture.accountId,
          },
        },
      },
    };

    const first = await app.inject({ method: 'POST', url: '/api/payments/rebill/webhook', payload });
    const second = await app.inject({ method: 'POST', url: '/api/payments/rebill/webhook', payload });

    assert.equal(first.statusCode, 200);
    assert.equal(second.statusCode, 200);

    const events = await prisma.paymentWebhookEvent.findMany({
      where: {
        provider: 'REBILL',
        requestId: 'rebill-dup-1',
      },
    });
    const changes = await prisma.accountSubscriptionChange.findMany({ where: { accountId: fixture.accountId } });

    assert.equal(events.length, 1);
    assert.equal(changes.length, 1);
  } finally {
    globalThis.fetch = originalFetch;
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('POST /api/payments/rebill/webhook registra evento sin cuenta y responde 200', async () => {
  const app = await buildServer();
  const originalFetch = globalThis.fetch;

  globalThis.fetch = async (input) => {
    const url = String(input);
    if (url === 'https://api.rebill.com/v3/payments/pay_unknown_1') {
      return jsonResponse({
        id: 'pay_unknown_1',
        status: 'approved',
        amount: 60000,
        currency: 'ARS',
        externalReference: 'unknown-external-reference',
      });
    }

    throw new Error(`Unexpected fetch URL: ${url}`);
  };

  try {
    const response = await app.inject({
      method: 'POST',
      url: '/api/payments/rebill/webhook',
      payload: {
        webhook: {
          logId: 'rebill-unknown-1',
          event: 'payment.updated',
        },
        data: {
          payment: {
            id: 'pay_unknown_1',
            status: 'approved',
          },
        },
      },
    });

    assert.equal(response.statusCode, 200);

    const webhookEvent = await prisma.paymentWebhookEvent.findFirstOrThrow({
      where: {
        provider: 'REBILL',
        requestId: 'rebill-unknown-1',
      },
    });

    assert.equal(webhookEvent.accountId, null);
    assert.equal(webhookEvent.subscriptionId, null);
    assert.ok(webhookEvent.processedAt);
  } finally {
    globalThis.fetch = originalFetch;
    await prisma.paymentWebhookEvent.deleteMany({
      where: {
        provider: 'REBILL',
        requestId: 'rebill-unknown-1',
      },
    });
    await app.close();
  }
});

test('POST /api/payments/rebill/webhook no expone secrets en payload persistido', async () => {
  const app = await buildServer();
  const fixture = await createFixture();

  try {
    const response = await app.inject({
      method: 'POST',
      url: '/api/payments/rebill/webhook',
      payload: {
        webhook: {
          logId: 'rebill-secret-1',
          event: 'subscription.updated',
        },
        data: {
          subscription: {
            id: 'sub_secret_1',
            status: 'processing',
            externalReference: fixture.externalReference,
            metadata: {
              accountId: fixture.accountId,
              secret: 'should-not-leak',
              apiKey: 'should-not-leak',
            },
          },
        },
      },
    });

    assert.equal(response.statusCode, 200);

    const webhookEvent = await prisma.paymentWebhookEvent.findFirstOrThrow({
      where: {
        provider: 'REBILL',
        requestId: 'rebill-secret-1',
      },
    });
    const payloadJson = webhookEvent.payloadJson as Record<string, unknown>;
    const data = payloadJson.data as Record<string, unknown>;
    const metadata = data.metadata as Record<string, unknown>;

    assert.equal(metadata.secret, '***');
    assert.equal(metadata.apiKey, '***');
  } finally {
    await cleanupFixture(fixture);
    await app.close();
  }
});