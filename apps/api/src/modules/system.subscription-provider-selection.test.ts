import assert from 'node:assert/strict';
import test from 'node:test';
import bcrypt from 'bcryptjs';
import { buildServer } from '../server';
import { prisma } from '../lib/prisma';
import { systemSettingsService } from '../services/system-settings.service';
import {
  getAccountSubscriptionProviderOverride,
  getSubscriptionProviderPolicy,
  subscriptionProviderOverrideKeyPrefix,
  subscriptionProviderPolicySettingKey,
} from '../services/subscription-provider-selection.service';

type Fixture = {
  superadminId: string;
  superadminEmail: string;
  ownerId: string;
  ownerEmail: string;
  accountId: string;
  password: string;
};

async function cleanupProviderSelectionSettings() {
  await prisma.systemSetting.deleteMany({
    where: {
      OR: [
        { key: subscriptionProviderPolicySettingKey },
        { key: { startsWith: subscriptionProviderOverrideKeyPrefix } },
      ],
    },
  });
  await prisma.technicalAuditLog.deleteMany({
    where: {
      OR: [
        { action: 'SUBSCRIPTION_PROVIDER_POLICY_UPDATED' },
        { action: 'SUBSCRIPTION_PROVIDER_OVERRIDE_UPDATED' },
        { action: 'SUBSCRIPTION_PROVIDER_OVERRIDE_CLEARED' },
      ],
    },
  });
}

async function createFixture(): Promise<Fixture> {
  const suffix = `system-provider-selection-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const password = 'Segura1234!Aa';
  const passwordHash = await bcrypt.hash(password, 10);

  const [superadmin, owner] = await Promise.all([
    prisma.usuario.create({
      data: {
        nombre: 'Super',
        apellido: 'Admin',
        email: `superadmin-${suffix}@example.com`,
        passwordHash,
        platformRole: 'SUPERADMIN',
      },
    }),
    prisma.usuario.create({
      data: {
        nombre: 'Owner',
        apellido: suffix,
        email: `owner-${suffix}@example.com`,
        passwordHash,
      },
    }),
  ]);

  const account = await prisma.cuenta.create({
    data: {
      ownerId: owner.id,
      plan: 'PROFESSIONAL',
      businessName: `Cuenta ${suffix}`,
      countryCode: 'AR',
      slug: `cuenta-${suffix}`,
      subscription: {
        create: {
          plan: 'PROFESSIONAL',
          countryCode: 'AR',
          status: 'TRIAL',
          provider: null,
          externalReference: `ext-${suffix}`,
        },
      },
    },
  });

  return {
    superadminId: superadmin.id,
    superadminEmail: superadmin.email,
    ownerId: owner.id,
    ownerEmail: owner.email,
    accountId: account.id,
    password,
  };
}

async function cleanupFixture(fixture: Fixture) {
  await prisma.technicalAuditLog.deleteMany({
    where: {
      OR: [
        { actorUserId: fixture.superadminId },
        { entityId: fixture.accountId },
      ],
    },
  });
  await prisma.accountSubscriptionChange.deleteMany({ where: { accountId: fixture.accountId } });
  await prisma.paymentWebhookEvent.deleteMany({ where: { accountId: fixture.accountId } });
  await prisma.subscriptionEvent.deleteMany({ where: { accountId: fixture.accountId } });
  await prisma.accountSubscription.deleteMany({ where: { accountId: fixture.accountId } });
  await prisma.cuenta.deleteMany({ where: { id: fixture.accountId } });
  await prisma.usuario.deleteMany({ where: { id: { in: [fixture.superadminId, fixture.ownerId] } } });
}

function authHeader(app: Awaited<ReturnType<typeof buildServer>>, input: { id: string; email: string; platformRole?: 'USER' | 'SUPERADMIN' }) {
  const token = app.jwt.sign({
    sub: input.id,
    email: input.email,
    platformRole: input.platformRole ?? 'USER',
  });

  return { authorization: `Bearer ${token}` };
}

test.beforeEach(async () => {
  await cleanupProviderSelectionSettings();
});

test.after(async () => {
  await cleanupProviderSelectionSettings();
  await prisma.$disconnect();
});

test('SUPERADMIN puede leer la policy global de provider SaaS', async () => {
  const app = await buildServer();
  const fixture = await createFixture();

  try {
    const response = await app.inject({
      method: 'GET',
      url: '/api/system/subscription-provider-policy',
      headers: authHeader(app, {
        id: fixture.superadminId,
        email: fixture.superadminEmail,
        platformRole: 'SUPERADMIN',
      }),
    });

    assert.equal(response.statusCode, 200);
    const body = response.json();
    assert.equal(body.policy.AR, 'MERCADO_PAGO');
    assert.equal(body.policy.BR, 'REBILL');
  } finally {
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('no-superadmin no puede modificar la policy global de provider SaaS', async () => {
  const app = await buildServer();
  const fixture = await createFixture();

  try {
    const response = await app.inject({
      method: 'PUT',
      url: '/api/system/subscription-provider-policy',
      headers: authHeader(app, {
        id: fixture.ownerId,
        email: fixture.ownerEmail,
      }),
      payload: {
        policy: {
          AR: 'MERCADO_PAGO',
          BR: 'MANUAL',
        },
      },
    });

    assert.equal(response.statusCode, 403);
  } finally {
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('update policy válida persiste en SystemSetting y audita el cambio', async () => {
  const app = await buildServer();
  const fixture = await createFixture();

  try {
    const response = await app.inject({
      method: 'PUT',
      url: '/api/system/subscription-provider-policy',
      headers: authHeader(app, {
        id: fixture.superadminId,
        email: fixture.superadminEmail,
        platformRole: 'SUPERADMIN',
      }),
      payload: {
        policy: {
          AR: 'MERCADO_PAGO',
          BR: 'MANUAL',
          CL: 'REBILL',
          CO: 'REBILL',
          MX: 'REBILL',
          PE: 'REBILL',
        },
      },
    });

    assert.equal(response.statusCode, 200);
    const policy = await getSubscriptionProviderPolicy();
    assert.equal(policy.BR, 'MANUAL');

    const auditEntry = await prisma.technicalAuditLog.findFirst({
      where: {
        actorUserId: fixture.superadminId,
        action: 'SUBSCRIPTION_PROVIDER_POLICY_UPDATED',
      },
      orderBy: { createdAt: 'desc' },
    });
    assert.ok(auditEntry);
    const metadata = auditEntry.metadataJson as Record<string, unknown>;
    assert.equal(metadata.source, 'SUPERADMIN_PROVIDER_SELECTION');
    assert.deepEqual(metadata.newValue, policy);
  } finally {
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('update policy inválida rechaza valores desconocidos', async () => {
  const app = await buildServer();
  const fixture = await createFixture();

  try {
    const response = await app.inject({
      method: 'PUT',
      url: '/api/system/subscription-provider-policy',
      headers: authHeader(app, {
        id: fixture.superadminId,
        email: fixture.superadminEmail,
        platformRole: 'SUPERADMIN',
      }),
      payload: {
        policy: {
          AR: 'FOO',
        },
      },
    });

    assert.equal(response.statusCode, 422);
  } finally {
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('set override persiste y clear override limpia', async () => {
  const app = await buildServer();
  const fixture = await createFixture();

  try {
    const setResponse = await app.inject({
      method: 'PUT',
      url: `/api/system/accounts/${fixture.accountId}/subscription-provider-override`,
      headers: authHeader(app, {
        id: fixture.superadminId,
        email: fixture.superadminEmail,
        platformRole: 'SUPERADMIN',
      }),
      payload: {
        provider: 'MANUAL',
      },
    });

    assert.equal(setResponse.statusCode, 200);
    assert.equal(await getAccountSubscriptionProviderOverride(fixture.accountId), 'MANUAL');

    const clearResponse = await app.inject({
      method: 'PUT',
      url: `/api/system/accounts/${fixture.accountId}/subscription-provider-override`,
      headers: authHeader(app, {
        id: fixture.superadminId,
        email: fixture.superadminEmail,
        platformRole: 'SUPERADMIN',
      }),
      payload: {
        provider: null,
      },
    });

    assert.equal(clearResponse.statusCode, 200);
    assert.equal(await getAccountSubscriptionProviderOverride(fixture.accountId), null);

    const auditEntries = await prisma.technicalAuditLog.findMany({
      where: {
        actorUserId: fixture.superadminId,
        entityId: fixture.accountId,
        action: { in: ['SUBSCRIPTION_PROVIDER_OVERRIDE_UPDATED', 'SUBSCRIPTION_PROVIDER_OVERRIDE_CLEARED'] },
      },
      orderBy: { createdAt: 'asc' },
    });
    assert.equal(auditEntries.length, 2);
    assert.equal((auditEntries[0].metadataJson as Record<string, unknown>).source, 'SUPERADMIN_PROVIDER_SELECTION');
    assert.equal((auditEntries[1].metadataJson as Record<string, unknown>).source, 'SUPERADMIN_PROVIDER_SELECTION');
  } finally {
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('preview no crea checkout ni side effects de pago', async () => {
  const app = await buildServer();
  const fixture = await createFixture();

  try {
    const beforeWebhookEvents = await prisma.paymentWebhookEvent.count({ where: { accountId: fixture.accountId } });
    const beforeChanges = await prisma.accountSubscriptionChange.count({ where: { accountId: fixture.accountId } });

    const response = await app.inject({
      method: 'POST',
      url: '/api/system/subscription-provider-selection/preview',
      headers: authHeader(app, {
        id: fixture.superadminId,
        email: fixture.superadminEmail,
        platformRole: 'SUPERADMIN',
      }),
      payload: {
        accountId: fixture.accountId,
        countryCode: 'AR',
        plan: 'PROFESSIONAL',
        billingCycle: 'monthly',
      },
    });

    assert.equal(response.statusCode, 200);
    const afterWebhookEvents = await prisma.paymentWebhookEvent.count({ where: { accountId: fixture.accountId } });
    const afterChanges = await prisma.accountSubscriptionChange.count({ where: { accountId: fixture.accountId } });
    assert.equal(afterWebhookEvents, beforeWebhookEvents);
    assert.equal(afterChanges, beforeChanges);
  } finally {
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('existingProvider gana sobre override en preview', async () => {
  const app = await buildServer();
  const fixture = await createFixture();

  try {
    await prisma.accountSubscription.update({
      where: { accountId: fixture.accountId },
      data: {
        status: 'ACTIVE',
        provider: 'MERCADO_PAGO',
      },
    });
    await systemSettingsService.setSetting({
      key: `${subscriptionProviderOverrideKeyPrefix}${fixture.accountId}`,
      value: 'REBILL',
      category: 'payments.subscription-provider-selection',
      updatedByUserId: fixture.superadminId,
    });

    const response = await app.inject({
      method: 'POST',
      url: '/api/system/subscription-provider-selection/preview',
      headers: authHeader(app, {
        id: fixture.superadminId,
        email: fixture.superadminEmail,
        platformRole: 'SUPERADMIN',
      }),
      payload: {
        accountId: fixture.accountId,
        countryCode: 'AR',
        plan: 'PROFESSIONAL',
        billingCycle: 'monthly',
      },
    });

    assert.equal(response.statusCode, 200);
    const body = response.json();
    assert.equal(body.provider, 'MERCADO_PAGO');
    assert.equal(body.reason, 'EXISTING_PROVIDER');
    assert.match(body.message, /conserva/i);
  } finally {
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('override gana sobre policy cuando no hay existingProvider', async () => {
  const app = await buildServer();
  const fixture = await createFixture();

  try {
    const response = await app.inject({
      method: 'PUT',
      url: `/api/system/accounts/${fixture.accountId}/subscription-provider-override`,
      headers: authHeader(app, {
        id: fixture.superadminId,
        email: fixture.superadminEmail,
        platformRole: 'SUPERADMIN',
      }),
      payload: {
        provider: 'MANUAL',
      },
    });

    assert.equal(response.statusCode, 200);

    const preview = await app.inject({
      method: 'POST',
      url: '/api/system/subscription-provider-selection/preview',
      headers: authHeader(app, {
        id: fixture.superadminId,
        email: fixture.superadminEmail,
        platformRole: 'SUPERADMIN',
      }),
      payload: {
        accountId: fixture.accountId,
        countryCode: 'AR',
        plan: 'PROFESSIONAL',
        billingCycle: 'monthly',
      },
    });

    assert.equal(preview.statusCode, 200);
    const body = preview.json();
    assert.equal(body.provider, 'MANUAL');
    assert.equal(body.reason, 'ACCOUNT_OVERRIDE');
    assert.match(body.message, /override/i);
  } finally {
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('país sin policy bloquea preview', async () => {
  const app = await buildServer();
  const fixture = await createFixture();

  try {
    const response = await app.inject({
      method: 'POST',
      url: '/api/system/subscription-provider-selection/preview',
      headers: authHeader(app, {
        id: fixture.superadminId,
        email: fixture.superadminEmail,
        platformRole: 'SUPERADMIN',
      }),
      payload: {
        countryCode: 'UY',
        plan: 'PROFESSIONAL',
        billingCycle: 'monthly',
      },
    });

    assert.equal(response.statusCode, 200);
    const body = response.json();
    assert.equal(body.decision, 'BLOCKED');
    assert.equal(body.code, 'PROVIDER_SELECTION_BLOCKED');
    assert.equal(body.reason, 'UNSUPPORTED_COUNTRY');
  } finally {
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('preview y checkout real comparten la misma decisión bloqueada para el mismo contexto', async () => {
  const app = await buildServer();
  const fixture = await createFixture();

  try {
    const previewResponse = await app.inject({
      method: 'POST',
      url: '/api/system/subscription-provider-selection/preview',
      headers: authHeader(app, {
        id: fixture.superadminId,
        email: fixture.superadminEmail,
        platformRole: 'SUPERADMIN',
      }),
      payload: {
        accountId: fixture.accountId,
        countryCode: 'UY',
        plan: 'PROFESSIONAL',
        billingCycle: 'monthly',
      },
    });

    const checkoutResponse = await app.inject({
      method: 'POST',
      url: '/api/payments/mercado-pago/subscriptions',
      headers: authHeader(app, {
        id: fixture.ownerId,
        email: fixture.ownerEmail,
      }),
      payload: {
        accountId: fixture.accountId,
        planId: 'professional_monthly',
        billingCycle: 'monthly',
        country: 'UY',
      },
    });

    assert.equal(previewResponse.statusCode, 200);
    assert.equal(checkoutResponse.statusCode, 409);

    const previewBody = previewResponse.json();
    const checkoutBody = checkoutResponse.json();

    assert.equal(previewBody.code, 'PROVIDER_SELECTION_BLOCKED');
    assert.equal(checkoutBody.code, 'PROVIDER_SELECTION_BLOCKED');
    assert.equal(previewBody.reason, checkoutBody.reason);
    assert.equal(previewBody.message, checkoutBody.message);
    assert.equal(previewBody.provider, checkoutBody.provider);
    assert.equal(previewBody.countryCode, checkoutBody.countryCode);
    assert.equal(previewBody.plan, checkoutBody.plan);
    assert.equal(previewBody.billingCycle, checkoutBody.billingCycle);
  } finally {
    await cleanupFixture(fixture);
    await app.close();
  }
});
