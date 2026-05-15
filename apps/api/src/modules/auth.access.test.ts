import assert from 'node:assert/strict';
import test from 'node:test';
import bcrypt from 'bcryptjs';
import { buildServer } from '../server';
import { prisma } from '../lib/prisma';

type SubscriptionStatus = 'PAST_DUE' | 'SUSPENDED' | 'CANCELLED';

async function createFixture(status: SubscriptionStatus) {
  const suffix = `${status.toLowerCase()}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const password = 'secret123';
  const passwordHash = await bcrypt.hash(password, 10);

  const owner = await prisma.usuario.create({
    data: {
      nombre: 'Owner',
      apellido: 'Test',
      email: `owner-${suffix}@example.com`,
      passwordHash,
    },
  });

  const account = await prisma.cuenta.create({
    data: {
      ownerId: owner.id,
      plan: 'PROFESSIONAL',
      businessName: `Cuenta ${suffix}`,
      phone: '5491111111111',
      countryCode: 'AR',
      slug: `cuenta-${suffix}`,
      subscription: {
        create: {
          plan: 'PROFESSIONAL',
          countryCode: 'AR',
          status,
          provider: 'MERCADO_PAGO',
          externalReference: `ext-${suffix}`,
        },
      },
    },
    include: { subscription: true },
  });

  const barberia = await prisma.barberia.create({
    data: {
      cuentaId: account.id,
      nombre: `Sucursal ${suffix}`,
      pais: 'Argentina',
    },
  });

  const barber = await prisma.usuario.create({
    data: {
      nombre: 'Barbero',
      apellido: 'Test',
      email: `barber-${suffix}@example.com`,
      passwordHash,
    },
  });

  await prisma.usuarioBarberia.createMany({
    data: [
      { usuarioId: owner.id, barberiaId: barberia.id, rol: 'OWNER' },
      { usuarioId: barber.id, barberiaId: barberia.id, rol: 'BARBERO' },
    ],
  });

  return {
    ownerEmail: owner.email,
    barberEmail: barber.email,
    password,
    ownerId: owner.id,
    barberId: barber.id,
    barberiaId: barberia.id,
    accountId: account.id,
  };
}

async function cleanupFixture(ids: { ownerId: string; barberId: string; barberiaId: string; accountId: string }) {
  await prisma.usuarioBarberia.deleteMany({ where: { barberiaId: ids.barberiaId } });
  await prisma.barberia.delete({ where: { id: ids.barberiaId } });
  await prisma.accountSubscription.deleteMany({ where: { accountId: ids.accountId } });
  await prisma.cuenta.delete({ where: { id: ids.accountId } });
  await prisma.usuario.deleteMany({ where: { id: { in: [ids.ownerId, ids.barberId] } } });
}

for (const status of ['PAST_DUE', 'SUSPENDED', 'CANCELLED'] as const) {
  test(`owner login returns access decision for ${status}`, async () => {
    const app = await buildServer();
    const fixture = await createFixture(status);

    try {
      const response = await app.inject({
        method: 'POST',
        url: '/api/auth/login',
        payload: {
          email: fixture.ownerEmail,
          password: fixture.password,
        },
      });

      assert.equal(response.statusCode, 200);
      const body = response.json();
      assert.equal(body.account.subscription.status, status);
      assert.equal(body.accessDecision.canAccessDashboard, false);
      assert.equal(body.accessDecision.status, status);
      assert.equal(body.accessDecision.redirectTo, status === 'SUSPENDED' ? '/payment/suspended' : status === 'CANCELLED' ? '/payment/cancelled' : '/payment/pending');
    } finally {
      await cleanupFixture(fixture);
      await app.close();
    }
  });

  test(`barber login returns access decision for ${status}`, async () => {
    const app = await buildServer();
    const fixture = await createFixture(status);

    try {
      const response = await app.inject({
        method: 'POST',
        url: '/api/auth/login',
        payload: {
          email: fixture.barberEmail,
          password: fixture.password,
        },
      });

      assert.equal(response.statusCode, 200);
      const body = response.json();
      assert.equal(body.account.subscription.status, status);
      assert.equal(body.accessDecision.canAccessDashboard, false);
      assert.equal(body.accessDecision.status, status);
      assert.equal(body.accessDecision.redirectTo, status === 'SUSPENDED' ? '/payment/suspended' : status === 'CANCELLED' ? '/payment/cancelled' : '/payment/pending');
    } finally {
      await cleanupFixture(fixture);
      await app.close();
    }
  });
}