import assert from 'node:assert/strict';
import test from 'node:test';
import bcrypt from 'bcryptjs';
import { buildServer } from '../server';
import { prisma } from '../lib/prisma';
import { ensureReferralCodeForAccount } from '../services/referral.service';

type Fixture = {
  suffix: string;
  superadminId: string;
  superadminEmail: string;
  ownerId: string;
  ownerEmail: string;
  ownerBarberiaId: string;
  accountIds: string[];
};

async function createFixture(): Promise<Fixture> {
  const suffix = `platform-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const passwordHash = await bcrypt.hash('Segura1234!Aa', 10);
  const now = new Date();

  const [superadmin, owner] = await Promise.all([
    prisma.usuario.create({
      data: {
        nombre: 'Administrador',
        apellido: 'Sistema',
        email: `superadmin-${suffix}@example.com`,
        passwordHash,
        platformRole: 'SUPERADMIN',
        twoFactorEnabled: true,
        twoFactorMethod: 'EMAIL',
        twoFactorEnabledAt: now,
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

  const activeAccount = await prisma.cuenta.create({
    data: {
      ownerId: owner.id,
      plan: 'PROFESSIONAL',
      businessName: `Activa ${suffix}`,
      phone: '5491111111111',
      countryCode: 'AR',
      slug: `activa-${suffix}`,
      subscription: {
        create: {
          plan: 'PROFESSIONAL',
          countryCode: 'AR',
          status: 'ACTIVE',
          provider: 'MANUAL',
          externalReference: `ext-active-${suffix}`,
          recurringAmount: 12000,
          recurringCurrency: 'ARS',
          recurringInterval: 1,
          recurringIntervalUnit: 'month',
          planPriceAtSubscription: 12000,
          planCurrencyAtSubscription: 'ARS',
        },
      },
    },
    include: { subscription: true },
  });

  const ownerBarberia = await prisma.barberia.create({
    data: {
      cuentaId: activeAccount.id,
      nombre: `Barberia ${suffix}`,
      pais: 'Argentina',
    },
  });

  await prisma.usuarioBarberia.create({
    data: {
      usuarioId: owner.id,
      barberiaId: ownerBarberia.id,
      rol: 'OWNER',
    },
  });

  const ownerSucursal = await prisma.sucursal.create({
    data: {
      barberiaId: ownerBarberia.id,
      nombre: `Sucursal ${suffix}`,
      direccion: 'Calle 123',
    },
  });

  const ownerCliente = await prisma.cliente.create({
    data: {
      cuentaId: activeAccount.id,
      barberiaId: ownerBarberia.id,
      sucursalId: ownerSucursal.id,
      nombre: 'Cliente',
      apellido: suffix,
      telefono: `54911${Date.now().toString().slice(-8)}`,
    },
  });

  const ownerBarberoProfile = await prisma.barbero.create({
    data: {
      cuentaId: activeAccount.id,
      barberiaId: ownerBarberia.id,
      sucursalId: ownerSucursal.id,
      usuarioId: owner.id,
      nombre: owner.nombre,
      apellido: owner.apellido,
      telefono: '5491111111115',
      activo: true,
    },
  });

  const ownerServicio = await prisma.servicio.create({
    data: {
      barberiaId: ownerBarberia.id,
      nombre: `Corte ${suffix}`,
      categoria: 'Cabello',
      duracionMinutos: 45,
      precio: 9000,
    },
  });

  const fixtureDate = new Date(now.getTime() - 2 * 24 * 60 * 60 * 1000);

  await prisma.turno.create({
    data: {
      barberiaId: ownerBarberia.id,
      sucursalId: ownerSucursal.id,
      clienteId: ownerCliente.id,
      barberoId: ownerBarberoProfile.id,
      servicioId: ownerServicio.id,
      fecha: fixtureDate,
      horaInicio: '10:00',
      horaFin: '10:45',
    },
  });

  await prisma.venta.create({
    data: {
      barberiaId: ownerBarberia.id,
      sucursalId: ownerSucursal.id,
      clienteId: ownerCliente.id,
      barberoId: ownerBarberoProfile.id,
      fecha: fixtureDate,
      estado: 'COBRADA',
      subtotal: 9000,
      total: 9000,
      saldoPendiente: 0,
      medioPago: 'EFECTIVO',
    },
  });

  await prisma.turno.create({
    data: {
      barberiaId: ownerBarberia.id,
      sucursalId: ownerSucursal.id,
      clienteId: ownerCliente.id,
      barberoId: ownerBarberoProfile.id,
      servicioId: ownerServicio.id,
      fecha: fixtureDate,
      horaInicio: '11:00',
      horaFin: '11:45',
      source: 'PUBLIC_LANDING',
      estado: 'PENDIENTE',
    },
  });

  const pendingOwner = await prisma.usuario.create({
    data: {
      nombre: 'Pendiente',
      apellido: suffix,
      email: `pending-${suffix}@example.com`,
      passwordHash,
    },
  });

  const pendingAccount = await prisma.cuenta.create({
    data: {
      ownerId: pendingOwner.id,
      plan: 'PROFESSIONAL',
      businessName: `Pendiente ${suffix}`,
      phone: '5491111111112',
      countryCode: 'AR',
      slug: `pending-${suffix}`,
      subscription: {
        create: {
          plan: 'PROFESSIONAL',
          countryCode: 'AR',
          status: 'PENDING_PAYMENT',
          provider: 'MANUAL',
          externalReference: `ext-pending-${suffix}`,
          recurringAmount: 10000,
          recurringCurrency: 'ARS',
          recurringInterval: 1,
          recurringIntervalUnit: 'month',
          planPriceAtSubscription: 10000,
          planCurrencyAtSubscription: 'ARS',
          nextBillingAt: now,
        },
      },
    },
    include: { subscription: true },
  });

  const failedOwner = await prisma.usuario.create({
    data: {
      nombre: 'Fallida',
      apellido: suffix,
      email: `failed-${suffix}@example.com`,
      passwordHash,
    },
  });

  const failedAccount = await prisma.cuenta.create({
    data: {
      ownerId: failedOwner.id,
      plan: 'MULTI_BRANCH',
      businessName: `Fallida ${suffix}`,
      phone: '5491111111113',
      countryCode: 'AR',
      slug: `failed-${suffix}`,
      subscription: {
        create: {
          plan: 'MULTI_BRANCH',
          countryCode: 'AR',
          status: 'PAYMENT_FAILED',
          provider: 'MANUAL',
          externalReference: `ext-failed-${suffix}`,
          recurringAmount: 30000,
          recurringCurrency: 'ARS',
          recurringInterval: 1,
          recurringIntervalUnit: 'month',
          planPriceAtSubscription: 30000,
          planCurrencyAtSubscription: 'ARS',
          lastPaymentStatus: 'cc_rejected_other_reason',
        },
      },
    },
    include: { subscription: true },
  });

  const cancelledOwner = await prisma.usuario.create({
    data: {
      nombre: 'Cancelada',
      apellido: suffix,
      email: `cancelled-${suffix}@example.com`,
      passwordHash,
    },
  });

  const cancelledAccount = await prisma.cuenta.create({
    data: {
      ownerId: cancelledOwner.id,
      plan: 'INITIAL',
      businessName: `Cancelada ${suffix}`,
      phone: '5491111111114',
      countryCode: 'AR',
      slug: `cancelled-${suffix}`,
      isActive: false,
      subscription: {
        create: {
          plan: 'INITIAL',
          countryCode: 'AR',
          status: 'CANCELLED',
          provider: null,
          externalReference: `ext-cancelled-${suffix}`,
          cancelledAt: now,
        },
      },
    },
    include: { subscription: true },
  });

  const referralCode = await prisma.referralCode.create({
    data: {
      referrerId: (await ensureReferralCodeForAccount(activeAccount.id)).referrerId,
      accountId: activeAccount.id,
      code: `REF-${suffix.toUpperCase()}`,
      active: true,
    },
  });

  const awardedReferral = await prisma.referral.create({
    data: {
      referralCodeId: referralCode.id,
      referrerId: referralCode.referrerId,
      referrerAccountId: activeAccount.id,
      referredAccountId: failedAccount.id,
      status: 'POINTS_AWARDED',
      initialPlan: 'MULTI_BRANCH',
      awardedPlan: 'MULTI_BRANCH',
      referrerAwardedPoints: 120,
      referredAwardedPoints: 80,
      registeredAt: new Date(now.getTime() - 6 * 24 * 60 * 60 * 1000),
      activatedAt: new Date(now.getTime() - 2 * 24 * 60 * 60 * 1000),
      referrerPointsAwardedAt: new Date(now.getTime() - 2 * 24 * 60 * 60 * 1000),
      referredPointsAwardedAt: new Date(now.getTime() - 2 * 24 * 60 * 60 * 1000),
    },
  });

  await prisma.referral.create({
    data: {
      referralCodeId: referralCode.id,
      referrerId: referralCode.referrerId,
      referrerAccountId: activeAccount.id,
      referredAccountId: pendingAccount.id,
      status: 'PENDING',
      initialPlan: 'PROFESSIONAL',
      registeredAt: new Date(now.getTime() - 3 * 24 * 60 * 60 * 1000),
    },
  });

  await prisma.referralPointLedger.createMany({
    data: [
      {
        accountId: activeAccount.id,
        referralId: awardedReferral.id,
        type: 'REFERRER_REWARD',
        points: 120,
        description: `Referral reward ${suffix}`,
        createdAt: new Date(now.getTime() - 2 * 24 * 60 * 60 * 1000),
      },
      {
        accountId: failedAccount.id,
        referralId: awardedReferral.id,
        type: 'REFERRED_WELCOME_REWARD',
        points: 80,
        description: `Welcome reward ${suffix}`,
        createdAt: new Date(now.getTime() - 2 * 24 * 60 * 60 * 1000),
      },
    ],
  });

  await prisma.accountSubscriptionChange.createMany({
    data: [
      {
        accountId: activeAccount.id,
        subscriptionId: activeAccount.subscription!.id,
        type: 'PAYMENT_APPROVED',
        fromPlan: 'PROFESSIONAL',
        toPlan: 'PROFESSIONAL',
        createdAt: now,
        processedAt: now,
      },
      {
        accountId: failedAccount.id,
        subscriptionId: failedAccount.subscription!.id,
        type: 'PAYMENT_FAILED',
        fromPlan: 'MULTI_BRANCH',
        toPlan: 'MULTI_BRANCH',
        createdAt: now,
        processedAt: now,
      },
    ],
  });

  await prisma.subscriptionEvent.createMany({
    data: [
      {
        accountId: activeAccount.id,
        subscriptionId: activeAccount.subscription!.id,
        eventType: 'PLAN_UPGRADED',
        fromPlanCode: 'INITIAL',
        toPlanCode: 'PROFESSIONAL',
        createdAt: now,
      },
      {
        accountId: failedAccount.id,
        subscriptionId: failedAccount.subscription!.id,
        eventType: 'PLAN_DOWNGRADED_SCHEDULED',
        fromPlanCode: 'MULTI_BRANCH',
        toPlanCode: 'PROFESSIONAL',
        createdAt: now,
      },
      {
        accountId: activeAccount.id,
        subscriptionId: activeAccount.subscription!.id,
        eventType: 'PLAN_REACTIVATED',
        fromPlanCode: 'PROFESSIONAL',
        toPlanCode: 'PROFESSIONAL',
        createdAt: now,
      },
    ],
  });

  await prisma.technicalAuditLog.create({
    data: {
      actorUserId: superadmin.id,
      action: 'ERROR_PLATFORM_SAMPLE',
      entityType: 'Cuenta',
      entityId: activeAccount.id,
    },
  });

  await prisma.paymentWebhookEvent.create({
    data: {
      provider: 'MERCADO_PAGO',
      eventType: 'payment.updated',
      action: 'webhook.created',
      resourceType: 'payment',
      resourceId: `webhook-${suffix}`,
      accountId: failedAccount.id,
      subscriptionId: failedAccount.subscription!.id,
      createdAt: now,
    },
  });

  await prisma.backupRun.create({
    data: {
      status: 'FAILED',
      startedAt: now,
      finishedAt: now,
      destination: `risk-test-${suffix}`,
      errorMessage: `Backup failed ${suffix}`,
    },
  });

  return {
    suffix,
    superadminId: superadmin.id,
    superadminEmail: superadmin.email,
    ownerId: owner.id,
    ownerEmail: owner.email,
    ownerBarberiaId: ownerBarberia.id,
    accountIds: [activeAccount.id, pendingAccount.id, failedAccount.id, cancelledAccount.id],
  };
}

async function cleanupFixture(fixture: Fixture) {
  await prisma.backupRun.deleteMany({ where: { destination: { contains: fixture.suffix } } });
  await prisma.referralPointLedger.deleteMany({ where: { description: { contains: fixture.suffix } } });
  await prisma.referral.deleteMany({ where: { OR: [{ referrerAccountId: { in: fixture.accountIds } }, { referredAccountId: { in: fixture.accountIds } }] } });
  await prisma.referralCode.deleteMany({ where: { code: { contains: fixture.suffix.toUpperCase() } } });
  await prisma.turno.deleteMany({ where: { barberiaId: fixture.ownerBarberiaId } });
  await prisma.venta.deleteMany({ where: { barberiaId: fixture.ownerBarberiaId } });
  await prisma.servicio.deleteMany({ where: { barberiaId: fixture.ownerBarberiaId } });
  await prisma.barbero.deleteMany({ where: { barberiaId: fixture.ownerBarberiaId } });
  await prisma.cliente.deleteMany({ where: { barberiaId: fixture.ownerBarberiaId } });
  await prisma.sucursal.deleteMany({ where: { barberiaId: fixture.ownerBarberiaId } });
  await prisma.subscriptionEvent.deleteMany({ where: { accountId: { in: fixture.accountIds } } });
  await prisma.accountSubscriptionChange.deleteMany({ where: { accountId: { in: fixture.accountIds } } });
  await prisma.paymentWebhookEvent.deleteMany({ where: { accountId: { in: fixture.accountIds } } });
  await prisma.technicalAuditLog.deleteMany({ where: { OR: [{ actorUserId: fixture.superadminId }, { entityId: { in: fixture.accountIds } }] } });
  await prisma.usuarioBarberia.deleteMany({ where: { barberiaId: fixture.ownerBarberiaId } });
  await prisma.barberia.deleteMany({ where: { id: fixture.ownerBarberiaId } });
  await prisma.accountSubscription.deleteMany({ where: { accountId: { in: fixture.accountIds } } });
  await prisma.cuenta.deleteMany({ where: { id: { in: fixture.accountIds } } });
  await prisma.usuario.deleteMany({ where: { email: { contains: 'platform-' } } });
  await prisma.usuario.deleteMany({ where: { email: { contains: 'pending-' } } });
  await prisma.usuario.deleteMany({ where: { email: { contains: 'failed-' } } });
  await prisma.usuario.deleteMany({ where: { email: { contains: 'cancelled-' } } });
  await prisma.usuario.deleteMany({ where: { id: fixture.superadminId } });
}

function authHeader(app: Awaited<ReturnType<typeof buildServer>>, input: { id: string; email: string; platformRole: 'USER' | 'SUPERADMIN'; barberiaId?: string }) {
  const token = app.jwt.sign({
    sub: input.id,
    email: input.email,
    barberiaId: input.barberiaId,
    platformRole: input.platformRole,
  });

  return { authorization: `Bearer ${token}` };
}

test('platform dashboard endpoints require superadmin', async () => {
  const app = await buildServer();
  const fixture = await createFixture();

  try {
    const [summaryResponse, risksResponse, accountsResponse, referralsResponse, performanceResponse] = await Promise.all([
      app.inject({
        method: 'GET',
        url: '/api/platform/dashboard/summary',
        headers: authHeader(app, {
          id: fixture.ownerId,
          email: fixture.ownerEmail,
          barberiaId: fixture.ownerBarberiaId,
          platformRole: 'USER',
        }),
      }),
      app.inject({
        method: 'GET',
        url: '/api/platform/risks/summary',
        headers: authHeader(app, {
          id: fixture.ownerId,
          email: fixture.ownerEmail,
          barberiaId: fixture.ownerBarberiaId,
          platformRole: 'USER',
        }),
      }),
      app.inject({
        method: 'GET',
        url: '/api/platform/accounts/summary',
        headers: authHeader(app, {
          id: fixture.ownerId,
          email: fixture.ownerEmail,
          barberiaId: fixture.ownerBarberiaId,
          platformRole: 'USER',
        }),
      }),
      app.inject({
        method: 'GET',
        url: '/api/platform/referrals/summary',
        headers: authHeader(app, {
          id: fixture.ownerId,
          email: fixture.ownerEmail,
          barberiaId: fixture.ownerBarberiaId,
          platformRole: 'USER',
        }),
      }),
      app.inject({
        method: 'GET',
        url: '/api/platform/barbershops/performance',
        headers: authHeader(app, {
          id: fixture.ownerId,
          email: fixture.ownerEmail,
          barberiaId: fixture.ownerBarberiaId,
          platformRole: 'USER',
        }),
      }),
    ]);

    assert.equal(summaryResponse.statusCode, 403);
    assert.equal(risksResponse.statusCode, 403);
  assert.equal(accountsResponse.statusCode, 403);
    assert.equal(referralsResponse.statusCode, 403);
    assert.equal(performanceResponse.statusCode, 403);
  } finally {
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('platform dashboard endpoints return aggregated superadmin metrics', async () => {
  const app = await buildServer();
  const fixture = await createFixture();

  try {
    const headers = authHeader(app, {
      id: fixture.superadminId,
      email: fixture.superadminEmail,
      platformRole: 'SUPERADMIN',
    });

    const [summaryResponse, revenueResponse, subscriptionsResponse, risksResponse, accountsResponse, referralsResponse, performanceResponse] = await Promise.all([
      app.inject({ method: 'GET', url: '/api/platform/dashboard/summary', headers }),
      app.inject({ method: 'GET', url: '/api/platform/revenue/monthly', headers }),
      app.inject({ method: 'GET', url: '/api/platform/subscriptions/summary', headers }),
      app.inject({ method: 'GET', url: '/api/platform/risks/summary', headers }),
      app.inject({ method: 'GET', url: '/api/platform/accounts/summary', headers }),
      app.inject({ method: 'GET', url: '/api/platform/referrals/summary', headers }),
      app.inject({ method: 'GET', url: '/api/platform/barbershops/performance', headers }),
    ]);

    assert.equal(summaryResponse.statusCode, 200);
    assert.equal(revenueResponse.statusCode, 200);
    assert.equal(subscriptionsResponse.statusCode, 200);
    assert.equal(risksResponse.statusCode, 200);
    assert.equal(accountsResponse.statusCode, 200);
    assert.equal(referralsResponse.statusCode, 200);
    assert.equal(performanceResponse.statusCode, 200);

    const risks = risksResponse.json();
    assert.equal(typeof risks.summary.critical, 'number');
    assert.equal(typeof risks.summary.high, 'number');
    assert.equal(typeof risks.summary.delinquentAccounts, 'number');
    assert.equal(typeof risks.summary.failedPayments, 'number');
    assert.equal(typeof risks.summary.technicalAlerts, 'number');
    assert.ok(Array.isArray(risks.items));
    assert.equal(typeof risks.countsByType, 'object');

    const accounts = accountsResponse.json();
    assert.equal(typeof accounts.summary.total, 'number');
    assert.equal(typeof accounts.summary.active, 'number');
    assert.equal(typeof accounts.summary.newThisMonth, 'number');
    assert.equal(typeof accounts.summary.inactiveRecent, 'number');
    assert.equal(typeof accounts.summary.highRisk, 'number');
    assert.ok(Array.isArray(accounts.byPlan));
    assert.ok(Array.isArray(accounts.bySubscriptionStatus));
    assert.ok(Array.isArray(accounts.monthlySignups));
    assert.ok(Array.isArray(accounts.monthlyCancellations));

    const referrals = referralsResponse.json();
    assert.equal(typeof referrals.summary.totalReferrers, 'number');
    assert.equal(typeof referrals.summary.activeReferrers, 'number');
    assert.equal(typeof referrals.summary.invitedRegistered, 'number');
    assert.equal(typeof referrals.summary.invitedConverted, 'number');
    assert.equal(typeof referrals.summary.conversionRate, 'number');
    assert.equal(typeof referrals.summary.pointsAccumulated, 'number');
    assert.equal(typeof referrals.summary.rewardsGranted, 'number');
    assert.equal(typeof referrals.summary.saasGeneratedAmount, 'number');
    assert.ok(Array.isArray(referrals.referralsByPlan));
    assert.ok(Array.isArray(referrals.conversionsByMonth));
    assert.ok(Array.isArray(referrals.ranking));

    const performance = performanceResponse.json();
    assert.equal(typeof performance.summary.activeWithUsage, 'number');
    assert.equal(typeof performance.summary.inactiveAccounts, 'number');
    assert.equal(typeof performance.summary.appointmentsCount, 'number');
    assert.equal(typeof performance.summary.salesCount, 'number');
    assert.equal(typeof performance.summary.operationalAmount, 'number');
    assert.ok(Array.isArray(performance.items));
    if (performance.items.length > 0) {
      assert.equal(typeof performance.items[0].accountId, 'string');
      assert.equal(typeof performance.items[0].businessName, 'string');
      assert.equal(typeof performance.items[0].activeUsers, 'number');
      assert.equal(typeof performance.items[0].activeBarbers, 'number');
      assert.equal(typeof performance.items[0].appointmentsCount, 'number');
      assert.equal(typeof performance.items[0].salesCount, 'number');
      assert.equal(typeof performance.items[0].operationalAmount, 'number');
      assert.equal(typeof performance.items[0].publicBookingsCount, 'number');
      assert.equal(typeof performance.items[0].suggestedRisk, 'string');
    }
    const ownerPerformance = performance.items.find((item: { accountId: string }) => item.accountId === fixture.accountIds[0]);
    assert.ok(ownerPerformance);
    assert.equal(ownerPerformance.publicBookingsCount, 1);
  } finally {
    await cleanupFixture(fixture);
    await app.close();
  }
});