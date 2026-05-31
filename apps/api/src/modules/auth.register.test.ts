import assert from 'node:assert/strict';
import test from 'node:test';
import { buildServer } from '../server';
import { prisma } from '../lib/prisma';
import { ensureReferralCodeForAccount } from '../services/referral.service';

async function createExistingPendingAccount(email: string) {
  const user = await prisma.usuario.create({
    data: {
      nombre: 'Pending',
      apellido: 'Owner',
      email,
      passwordHash: 'secret',
    },
  });

  const account = await prisma.cuenta.create({
    data: {
      ownerId: user.id,
      plan: 'PROFESSIONAL',
      businessName: 'Cuenta pendiente',
      phone: '29044843',
      countryCode: 'AR',
      slug: `cuenta-pendiente-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      branding: {
        create: {
          businessName: 'Cuenta pendiente',
        },
      },
      subscription: {
        create: {
          plan: 'PROFESSIONAL',
          countryCode: 'AR',
          status: 'CANCELLED',
          provider: 'MERCADO_PAGO',
          externalReference: `ext-pending-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
          activatedAt: null,
        },
      },
    },
  });

  return { userId: user.id, accountId: account.id };
}

async function cleanupRegisterResult(ids: { userId?: string; accountId?: string } | null) {
  if (!ids) {
    return;
  }

  if (ids.accountId) {
    await prisma.referralPointLedger.deleteMany({ where: { accountId: ids.accountId } });
    await prisma.referral.deleteMany({ where: { OR: [{ referrerAccountId: ids.accountId }, { referredAccountId: ids.accountId }] } });
    await prisma.referralCode.deleteMany({ where: { accountId: ids.accountId } });
    await prisma.accountSubscription.deleteMany({ where: { accountId: ids.accountId } });
    await prisma.accountBranding.deleteMany({ where: { accountId: ids.accountId } });
    await prisma.cuenta.deleteMany({ where: { id: ids.accountId } });
  }

  if (ids.userId) {
    await prisma.usuario.deleteMany({ where: { id: ids.userId } });
  }
}

for (const plan of ['multi_branch', 'multi_branch_monthly', 'multi_branch_annual'] as const) {
  test(`register accepts ${plan} for AR and creates pending payment`, async () => {
    const app = await buildServer();
    const email = `register-${plan}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@example.com`;
    let createdIds: { userId?: string; accountId?: string } | null = null;

    try {
      const response = await app.inject({
        method: 'POST',
        url: '/api/auth/register',
        payload: {
          nombre: 'Alejandro',
          apellido: 'Moreno',
          email,
          telefono: '29044843',
          businessName: `Cuenta ${plan}`,
          countryCode: 'AR',
          plan,
          password: 'secret123',
        },
      });

      assert.equal(response.statusCode, 201);
      const body = response.json();
      createdIds = { userId: body.user?.id, accountId: body.account?.id };

      assert.equal(body.account.plan, 'MULTI_BRANCH');
      assert.equal(body.account.countryCode, 'AR');
      assert.equal(body.account.subscription.status, 'PENDING_PAYMENT');
      assert.equal(body.account.subscription.provider, 'MERCADO_PAGO');
      assert.equal(body.accessDecision.canAccessDashboard, false);
      assert.equal(body.accessDecision.redirectTo, '/payment/pending');
    } finally {
      await cleanupRegisterResult(createdIds);
      await app.close();
    }
  });
}

test('register returns a controlled validation error when business name is missing', async () => {
  const app = await buildServer();

  try {
    const response = await app.inject({
      method: 'POST',
      url: '/api/auth/register',
      payload: {
        nombre: 'Alejandro',
        apellido: 'Moreno',
        email: `register-invalid-${Date.now()}@example.com`,
        telefono: '29044843',
        businessName: '',
        countryCode: 'argentina',
        plan: 'multi_branch',
        password: 'secret123',
      },
    });

    assert.equal(response.statusCode, 422);
    assert.match(response.body, /Falta completar el nombre comercial/);
  } finally {
    await app.close();
  }
});

test('register returns semantic error when email belongs to a pending payment account', async () => {
  const app = await buildServer();
  const email = `register-existing-pending-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@example.com`;
  const existingIds = await createExistingPendingAccount(email);

  try {
    const response = await app.inject({
      method: 'POST',
      url: '/api/auth/register',
      payload: {
        nombre: 'Alejandro',
        apellido: 'Moreno',
        email,
        telefono: '29044843',
        businessName: 'Cuenta Nueva',
        countryCode: 'AR',
        plan: 'multi_branch_monthly',
        password: 'secret123',
      },
    });

    assert.equal(response.statusCode, 409);
    const body = response.json();
    assert.equal(body.code, 'EXISTING_PENDING_PAYMENT_ACCOUNT');
    assert.equal(body.message, 'Ya tenés una cuenta creada con este email. Ingresá para continuar con el pago.');
    assert.equal(body.loginUrl, '/login');
    assert.equal(body.loginEmail, email);
  } finally {
    await cleanupRegisterResult(existingIds);
    await app.close();
  }
});

for (const countryCode of ['argentina', 'Argentina', 'ARGENTINA', 'AR'] as const) {
  test(`register normalizes ${countryCode} to AR for paid plans`, async () => {
    const app = await buildServer();
    const email = `register-country-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@example.com`;
    let createdIds: { userId?: string; accountId?: string } | null = null;

    try {
      const response = await app.inject({
        method: 'POST',
        url: '/api/auth/register',
        payload: {
          nombre: 'Alejandro',
          apellido: 'Moreno',
          email,
          telefono: '29044843',
          businessName: `Cuenta ${countryCode}`,
          countryCode,
          plan: 'multi_branch_monthly',
          password: 'secret123',
        },
      });

      assert.equal(response.statusCode, 201);
      const body = response.json();
      createdIds = { userId: body.user?.id, accountId: body.account?.id };

      assert.equal(body.account.countryCode, 'AR');
      assert.equal(body.account.subscription.countryCode, 'AR');
      assert.equal(body.account.subscription.status, 'PENDING_PAYMENT');
      assert.equal(body.account.subscription.provider, 'MERCADO_PAGO');
    } finally {
      await cleanupRegisterResult(createdIds);
      await app.close();
    }
  });
}

test('register creates a 60-day initial trial with dashboard access', async () => {
  const app = await buildServer();
  const email = `register-initial-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@example.com`;
  let createdIds: { userId?: string; accountId?: string } | null = null;

  try {
    const before = Date.now();
    const response = await app.inject({
      method: 'POST',
      url: '/api/auth/register',
      payload: {
        nombre: 'Alejandro',
        apellido: 'Moreno',
        email,
        telefono: '29044843',
        businessName: 'Cuenta Trial',
        countryCode: 'AR',
        plan: 'INITIAL',
        password: 'secret123',
      },
    });
    const after = Date.now();

    assert.equal(response.statusCode, 201);
    const body = response.json();
    createdIds = { userId: body.user?.id, accountId: body.account?.id };

    assert.equal(body.account.plan, 'INITIAL');
    assert.equal(body.account.subscription.status, 'TRIAL');
    assert.equal(body.account.subscription.provider, null);
    assert.equal(body.accessDecision.canAccessDashboard, true);
    assert.equal(body.accessDecision.redirectTo, '/app');

    const nextBillingAt = Date.parse(body.account.subscription.nextBillingAt);
    const expectedMin = before + (59 * 24 * 60 * 60 * 1000);
    const expectedMax = after + (61 * 24 * 60 * 60 * 1000);
    assert.equal(Number.isNaN(nextBillingAt), false);
    assert.ok(nextBillingAt >= expectedMin);
    assert.ok(nextBillingAt <= expectedMax);
  } finally {
    await cleanupRegisterResult(createdIds);
    await app.close();
  }
});

test('register uses the larger FREE_DAYS referral benefit over the base trial', async () => {
  const app = await buildServer();
  const suffix = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const referrerEmail = `referrer-${suffix}@example.com`;
  const registerEmail = `register-referral-${suffix}@example.com`;
  let referrerIds: { userId?: string; accountId?: string } | null = null;
  let createdIds: { userId?: string; accountId?: string } | null = null;

  try {
    const referrerUser = await prisma.usuario.create({
      data: {
        nombre: 'Referrer',
        apellido: 'Test',
        email: referrerEmail,
        passwordHash: 'secret',
      },
    });

    const referrerAccount = await prisma.cuenta.create({
      data: {
        ownerId: referrerUser.id,
        plan: 'PROFESSIONAL',
        businessName: `Referrer ${suffix}`,
        countryCode: 'AR',
        slug: `referrer-${suffix}`,
        branding: { create: { businessName: `Referrer ${suffix}` } },
      },
    });

    referrerIds = { userId: referrerUser.id, accountId: referrerAccount.id };
    const referralCode = await ensureReferralCodeForAccount(referrerAccount.id);
    await prisma.referralCode.update({
      where: { id: referralCode.id },
      data: { freeDays: 90 },
    });

    const before = Date.now();
    const response = await app.inject({
      method: 'POST',
      url: '/api/auth/register',
      payload: {
        nombre: 'Alejandro',
        apellido: 'Moreno',
        email: registerEmail,
        telefono: '29044843',
        businessName: 'Cuenta Trial Referido',
        countryCode: 'AR',
        plan: 'INITIAL',
        password: 'secret123',
        referralCode: referralCode.code,
      },
    });
    const after = Date.now();

    assert.equal(response.statusCode, 201);
    const body = response.json();
    createdIds = { userId: body.user?.id, accountId: body.account?.id };

    const nextBillingAt = Date.parse(body.account.subscription.nextBillingAt);
    const expectedMin = before + (89 * 24 * 60 * 60 * 1000);
    const expectedMax = after + (91 * 24 * 60 * 60 * 1000);
    const referral = await prisma.referral.findUniqueOrThrow({ where: { referredAccountId: body.account.id } });
    const referrerLedger = await prisma.referralPointLedger.findMany({
      where: {
        accountId: referrerAccount.id,
        referralId: referral.id,
      },
    });

    assert.ok(nextBillingAt >= expectedMin);
    assert.ok(nextBillingAt <= expectedMax);
    assert.equal(referral.status, 'ACTIVE');
    assert.equal(referral.referrerAwardedPoints, 10);
    assert.equal(referral.referredAwardedPoints, 0);
    assert.equal(referrerLedger.length, 1);
    assert.equal(referrerLedger[0].event, 'ACCOUNT_CREATED');
    assert.equal(referrerLedger[0].points, 10);
  } finally {
    await cleanupRegisterResult(createdIds);
    await cleanupRegisterResult(referrerIds);
    await app.close();
  }
});