import assert from 'node:assert/strict';
import test from 'node:test';
import { buildServer } from '../server';
import { prisma } from '../lib/prisma';

async function cleanupRegisterResult(ids: { userId?: string; accountId?: string } | null) {
  if (!ids) {
    return;
  }

  if (ids.accountId) {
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

    assert.equal(response.statusCode, 400);
    assert.match(response.body, /Falta completar el nombre comercial/);
  } finally {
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