import assert from 'node:assert/strict';
import test from 'node:test';
import bcrypt from 'bcryptjs';
import { applyTestEnvOverrides } from '../scripts/test-env';

applyTestEnvOverrides();

let buildServer: typeof import('../server').buildServer;
let prisma: typeof import('../lib/prisma').prisma;
let env: typeof import('../lib/env').env;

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
  process.env.MERCADOPAGO_BACK_URL = 'http://localhost:5174/payment/mercadopago/return';
  process.env.MERCADOPAGO_NOTIFICATION_URL = 'http://localhost:4000/api/payments/mercado-pago/webhook';

  if (!buildServer || !prisma || !env) {
    ({ buildServer } = await import('../server'));
    ({ prisma } = await import('../lib/prisma'));
    ({ env } = await import('../lib/env'));
  }

  env.MERCADOPAGO_ENV = 'sandbox';
  env.MERCADOPAGO_ACCESS_TOKEN = 'TEST-ACCESS-TOKEN';
  env.MERCADOPAGO_PUBLIC_KEY = 'TEST-PUBLIC-KEY';
  env.MERCADOPAGO_BACK_URL = 'http://localhost:5174/payment/mercadopago/return';
  env.MERCADOPAGO_NOTIFICATION_URL = 'http://localhost:4000/api/payments/mercado-pago/webhook';
});

test.after(async () => {
  await prisma?.$disconnect();
});

async function createFixture(input?: { plan?: 'INITIAL' | 'PROFESSIONAL' | 'MULTI_BRANCH'; providerReferenceId?: string | null }): Promise<Fixture> {
  const suffix = `recurring-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const passwordHash = await bcrypt.hash('Segura1234!Aa', 10);
  const plan = input?.plan ?? 'PROFESSIONAL';
  const providerReferenceId = input?.providerReferenceId ?? 'pre_active';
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
      countryCode: 'AR',
      branding: { create: { businessName: `Cuenta ${suffix}` } },
      subscription: {
        create: {
          plan,
          countryCode: 'AR',
          status: plan === 'INITIAL' ? 'TRIAL' : 'ACTIVE',
          provider: plan === 'INITIAL' ? null : 'MERCADO_PAGO',
          externalReference,
          providerReferenceType: providerReferenceId ? 'PREAPPROVAL' : null,
          providerReferenceId,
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

  globalThis.fetch = async (input) => {
    const url = String(input);
    if (url === 'https://api.mercadopago.com/preapproval') {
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
      },
    });

    assert.equal(response.statusCode, 200);
    const body = response.json();
    assert.equal(body.checkoutUrl, 'https://www.mercadopago.com/subscriptions/checkout?preapproval_id=pre_123');
    assert.equal(body.subscription.plan, 'MULTI_BRANCH');
    assert.equal(body.subscription.providerReferenceType, 'PREAPPROVAL');
    assert.equal(body.subscription.providerReferenceId, 'pre_123');
    assert.equal(body.subscription.status, 'PENDING_PAYMENT');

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

test('POST /api/payments/mercado-pago/recurring-subscriptions rechaza una segunda suscripcion activa para el mismo plan', async () => {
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

    assert.equal(response.statusCode, 409);
  } finally {
    await cleanupFixture(fixture);
    await app.close();
  }
});
