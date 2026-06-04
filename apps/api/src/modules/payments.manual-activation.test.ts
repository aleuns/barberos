import assert from 'node:assert/strict';
import test from 'node:test';
import bcrypt from 'bcryptjs';
import { buildServer } from '../server';
import { prisma } from '../lib/prisma';
import { ensureReferralCodeForAccount } from '../services/referral.service';

type Fixture = {
  superadminId: string;
  superadminEmail: string;
  secondSuperadminId: string;
  secondSuperadminEmail: string;
  inactiveSuperadminId: string;
  referrerUserId: string;
  referrerAccountId: string;
  referredUserId: string;
  referredAccountId: string;
  referralCode: string;
};

async function createFixture(): Promise<Fixture> {
  const suffix = `manual-activation-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const passwordHash = await bcrypt.hash('Segura1234!Aa', 10);

  const [superadmin, secondSuperadmin, inactiveSuperadmin, referrerUser, referredUser] = await Promise.all([
    prisma.usuario.create({
      data: {
        nombre: 'Super',
        apellido: 'Admin',
        email: `superadmin-${suffix}@example.com`,
        passwordHash,
        platformRole: 'SUPERADMIN',
        twoFactorEnabled: true,
        twoFactorEnabledAt: new Date(),
      },
    }),
    prisma.usuario.create({
      data: {
        nombre: 'Second',
        apellido: 'Superadmin',
        email: `second-superadmin-${suffix}@example.com`,
        passwordHash,
        platformRole: 'SUPERADMIN',
        twoFactorEnabled: true,
        twoFactorEnabledAt: new Date(),
      },
    }),
    prisma.usuario.create({
      data: {
        nombre: 'Inactive',
        apellido: 'Superadmin',
        email: `inactive-superadmin-${suffix}@example.com`,
        passwordHash,
        platformRole: 'SUPERADMIN',
        activo: false,
        twoFactorEnabled: true,
        twoFactorEnabledAt: new Date(),
      },
    }),
    prisma.usuario.create({
      data: {
        nombre: 'Owner',
        apellido: 'Referrer',
        email: `referrer-${suffix}@example.com`,
        passwordHash,
      },
    }),
    prisma.usuario.create({
      data: {
        nombre: 'Owner',
        apellido: 'Referred',
        email: `referred-${suffix}@example.com`,
        passwordHash,
      },
    }),
  ]);

  const referrerAccount = await prisma.cuenta.create({
    data: {
      ownerId: referrerUser.id,
      plan: 'PROFESSIONAL',
      businessName: `Referrer ${suffix}`,
      slug: `referrer-${suffix}`,
      countryCode: 'AR',
      branding: { create: { businessName: `Referrer ${suffix}` } },
      subscription: {
        create: {
          plan: 'PROFESSIONAL',
          countryCode: 'AR',
          status: 'ACTIVE',
          provider: 'MANUAL',
          externalReference: `referrer-${suffix}`,
        },
      },
    },
  });

  const referredAccount = await prisma.cuenta.create({
    data: {
      ownerId: referredUser.id,
      plan: 'PROFESSIONAL',
      businessName: `Referred ${suffix}`,
      slug: `referred-${suffix}`,
      countryCode: 'AR',
      branding: { create: { businessName: `Referred ${suffix}` } },
      subscription: {
        create: {
          plan: 'PROFESSIONAL',
          countryCode: 'AR',
          status: 'PENDING_PAYMENT',
          provider: 'MERCADO_PAGO',
          externalReference: `referred-${suffix}`,
        },
      },
    },
  });

  const code = await ensureReferralCodeForAccount(referrerAccount.id);
  await prisma.referral.create({
    data: {
      referralCodeId: code.id,
      referrerId: code.referrerId,
      referrerAccountId: referrerAccount.id,
      referredAccountId: referredAccount.id,
      initialPlan: 'PROFESSIONAL',
      status: 'PENDING',
    },
  });

  return {
    superadminId: superadmin.id,
    superadminEmail: superadmin.email,
    secondSuperadminId: secondSuperadmin.id,
    secondSuperadminEmail: secondSuperadmin.email,
    inactiveSuperadminId: inactiveSuperadmin.id,
    referrerUserId: referrerUser.id,
    referrerAccountId: referrerAccount.id,
    referredUserId: referredUser.id,
    referredAccountId: referredAccount.id,
    referralCode: code.code,
  };
}

async function cleanupFixture(fixture: Fixture) {
  await prisma.appNotification.deleteMany({ where: { cuentaId: fixture.referredAccountId } });
  await prisma.referralPointLedger.deleteMany({ where: { accountId: { in: [fixture.referrerAccountId, fixture.referredAccountId] } } });
  await prisma.referral.deleteMany({ where: { OR: [{ referrerAccountId: fixture.referrerAccountId }, { referredAccountId: fixture.referredAccountId }] } });
  await prisma.referralCode.deleteMany({ where: { accountId: fixture.referrerAccountId } });
  await prisma.accountBranding.deleteMany({ where: { accountId: { in: [fixture.referrerAccountId, fixture.referredAccountId] } } });
  await prisma.accountSubscription.deleteMany({ where: { accountId: { in: [fixture.referrerAccountId, fixture.referredAccountId] } } });
  await prisma.cuenta.deleteMany({ where: { id: { in: [fixture.referrerAccountId, fixture.referredAccountId] } } });
  await prisma.usuario.deleteMany({ where: { id: { in: [fixture.superadminId, fixture.secondSuperadminId, fixture.inactiveSuperadminId, fixture.referrerUserId, fixture.referredUserId] } } });
}

function authHeader(app: Awaited<ReturnType<typeof buildServer>>, input: { id: string; email: string; platformRole?: 'USER' | 'SUPERADMIN' }) {
  const token = app.jwt.sign({
    sub: input.id,
    email: input.email,
    platformRole: input.platformRole,
  });

  return { authorization: `Bearer ${token}` };
}

test('POST /api/admin/payments/accounts/:accountId/activate-manual activa la suscripción manual y acredita referidos una sola vez', async () => {
  const app = await buildServer();
  const fixture = await createFixture();
  const before = Date.now();

  try {
    const firstResponse = await app.inject({
      method: 'POST',
      url: `/api/admin/payments/accounts/${fixture.referredAccountId}/activate-manual`,
      payload: {
        periodDays: 14,
        note: 'campania-lanzamiento',
      },
      headers: authHeader(app, {
        id: fixture.superadminId,
        email: fixture.superadminEmail,
        platformRole: 'SUPERADMIN',
      }),
    });

    assert.equal(firstResponse.statusCode, 200);
    assert.equal(firstResponse.json().subscription.status, 'ACTIVE');
    assert.equal(firstResponse.json().subscription.provider, 'MANUAL');

    const secondResponse = await app.inject({
      method: 'POST',
      url: `/api/admin/payments/accounts/${fixture.referredAccountId}/activate-manual`,
      headers: authHeader(app, {
        id: fixture.superadminId,
        email: fixture.superadminEmail,
        platformRole: 'SUPERADMIN',
      }),
    });

    assert.equal(secondResponse.statusCode, 200);

    const referral = await prisma.referral.findUniqueOrThrow({ where: { referredAccountId: fixture.referredAccountId } });
    const ledger = await prisma.referralPointLedger.findMany({ where: { referralId: referral.id } });
    const subscription = await prisma.accountSubscription.findUniqueOrThrow({ where: { accountId: fixture.referredAccountId } });
    const notifications = await prisma.appNotification.findMany({
      where: {
        type: 'REFERRAL_ACCOUNT_CONVERTED',
        entityType: 'Referral',
        entityId: referral.id,
      },
      orderBy: { userId: 'asc' },
    });
    const nextBillingAt = subscription.nextBillingAt?.getTime() ?? 0;

    assert.equal(subscription.status, 'ACTIVE');
    assert.equal(subscription.provider, 'MANUAL');
    assert.ok(nextBillingAt >= before + (13 * 24 * 60 * 60 * 1000));
    assert.ok(nextBillingAt <= before + (15 * 24 * 60 * 60 * 1000));
    assert.equal(referral.status, 'POINTS_AWARDED');
    assert.equal(referral.referrerAwardedPoints, 100);
    assert.equal(referral.referredAwardedPoints, 0);
    assert.equal(ledger.length, 1);
    assert.equal(ledger[0].event, 'FIRST_PAYMENT_APPROVED');
    assert.equal(notifications.length, 2);
    assert.deepEqual(notifications.map((item) => item.userId).sort(), [fixture.secondSuperadminId, fixture.superadminId].sort());
    assert.equal(notifications.every((item) => item.barberiaId === null), true);
    assert.equal(notifications.every((item) => item.area === 'REFERRALS'), true);
    assert.equal(notifications.every((item) => item.targetUrl?.includes(`/app/sistema/referidos?tab=referrals&referralId=${referral.id}`)), true);

    const metadata = notifications[0]?.metadata as Record<string, unknown> | null;
    assert.equal(metadata?.event, 'REFERRAL_ACCOUNT_CONVERTED');
    assert.equal(metadata?.rewardEvent, 'FIRST_PAYMENT_APPROVED');
    assert.equal(metadata?.referredAccountId, fixture.referredAccountId);
    assert.equal(typeof metadata?.referredOwnerEmailMasked, 'string');

    const unreadCountResponse = await app.inject({
      method: 'GET',
      url: '/api/notifications/unread-count',
      headers: authHeader(app, {
        id: fixture.superadminId,
        email: fixture.superadminEmail,
        platformRole: 'SUPERADMIN',
      }),
    });

    assert.equal(unreadCountResponse.statusCode, 200);
    assert.equal(unreadCountResponse.json().total, 1);
    assert.equal(unreadCountResponse.json().byArea.referrals, 1);

    const listResponse = await app.inject({
      method: 'GET',
      url: '/api/notifications?limit=12&status=unread',
      headers: authHeader(app, {
        id: fixture.superadminId,
        email: fixture.superadminEmail,
        platformRole: 'SUPERADMIN',
      }),
    });

    assert.equal(listResponse.statusCode, 200);
    assert.equal(listResponse.json().length, 1);
    assert.equal(listResponse.json()[0].type, 'REFERRAL_ACCOUNT_CONVERTED');
    assert.equal(listResponse.json()[0].area, 'referrals');
  } finally {
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('POST /api/admin/payments/accounts/:accountId/activate-manual requiere SUPERADMIN', async () => {
  const app = await buildServer();
  const fixture = await createFixture();

  try {
    const response = await app.inject({
      method: 'POST',
      url: `/api/admin/payments/accounts/${fixture.referredAccountId}/activate-manual`,
      headers: authHeader(app, {
        id: fixture.referredUserId,
        email: `owner-no-superadmin-${Date.now()}@example.com`,
        platformRole: 'USER',
      }),
    });

    assert.equal(response.statusCode, 403);
  } finally {
    await cleanupFixture(fixture);
    await app.close();
  }
});