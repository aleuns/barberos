import assert from 'node:assert/strict';
import test from 'node:test';
import bcrypt from 'bcryptjs';
import { Prisma } from '@prisma/client';
import { buildServer } from '../server';
import { prisma } from '../lib/prisma';

type SubscriptionStatus = 'PAST_DUE' | 'SUSPENDED' | 'CANCELLED' | 'TRIAL' | 'PENDING_PAYMENT';

async function createFixture(status: SubscriptionStatus | 'ACTIVE', options?: { nextBillingAt?: Date | null; gracePeriodEndsAt?: Date | null; provider?: 'MERCADO_PAGO' | 'MANUAL' | null; activatedAt?: Date | null }) {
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
          provider: options?.provider ?? 'MERCADO_PAGO',
          externalReference: `ext-${suffix}`,
          activatedAt: options?.activatedAt ?? null,
          nextBillingAt: options?.nextBillingAt ?? null,
          gracePeriodEndsAt: options?.gracePeriodEndsAt ?? null,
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

function missingAccountSubscriptionColumnError() {
  return new Prisma.PrismaClientKnownRequestError(
    'The column `AccountSubscription.changeStatus` does not exist in the current database.',
    {
      code: 'P2022',
      clientVersion: 'test',
      meta: { modelName: 'AccountSubscription', column: 'AccountSubscription.changeStatus' },
    },
  );
}

function missingCuentaDeletedAtColumnError() {
  return new Prisma.PrismaClientKnownRequestError(
    'The column `Cuenta.deletedAt` does not exist in the current database.',
    {
      code: 'P2022',
      clientVersion: 'test',
      meta: { modelName: 'Usuario', column: 'Cuenta.deletedAt' },
    },
  );
}

test('owner login keeps dashboard access during grace period inferred from dates', async () => {
  const app = await buildServer();
  const now = new Date();
  const fixture = await createFixture('ACTIVE', {
    nextBillingAt: new Date(now.getTime() - 24 * 60 * 60 * 1000),
    gracePeriodEndsAt: new Date(now.getTime() + 24 * 60 * 60 * 1000),
  });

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
    assert.equal(body.account.subscription.status, 'GRACE_PERIOD');
    assert.equal(body.accessDecision.canAccessDashboard, true);
    assert.equal(body.accessDecision.status, 'GRACE_PERIOD');
    assert.equal(body.accessDecision.redirectTo, '/app');
  } finally {
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('owner login requires payment when next billing and grace period are expired', async () => {
  const app = await buildServer();
  const now = new Date();
  const fixture = await createFixture('ACTIVE', {
    nextBillingAt: new Date(now.getTime() - 10 * 24 * 60 * 60 * 1000),
    gracePeriodEndsAt: new Date(now.getTime() - 2 * 24 * 60 * 60 * 1000),
  });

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
    assert.equal(body.account.subscription.status, 'PAST_DUE');
    assert.equal(body.accessDecision.canAccessDashboard, false);
    assert.equal(body.accessDecision.status, 'PAST_DUE');
    assert.equal(body.accessDecision.redirectTo, '/payment/pending');
  } finally {
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('owner login requires payment when the trial end date is expired', async () => {
  const app = await buildServer();
  const now = new Date();
  const fixture = await createFixture('TRIAL', {
    nextBillingAt: new Date(now.getTime() - 2 * 24 * 60 * 60 * 1000),
    gracePeriodEndsAt: null,
    provider: null,
  });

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
    assert.equal(body.account.subscription.status, 'PENDING_PAYMENT');
    assert.equal(body.accessDecision.canAccessDashboard, false);
    assert.equal(body.accessDecision.status, 'PENDING_PAYMENT');
    assert.equal(body.accessDecision.redirectTo, '/payment/pending');
  } finally {
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('owner login allows dashboard when a Superadmin access overlay is active', async () => {
  const app = await buildServer();
  const startsAt = new Date(Date.now() - 60 * 1000);
  const endsAt = new Date(Date.now() + 24 * 60 * 60 * 1000);
  const fixture = await createFixture('PENDING_PAYMENT', {
    provider: 'MERCADO_PAGO',
  });

  const template = await prisma.benefitTemplate.create({
    data: {
      code: `ACCESS_${Date.now()}`,
      name: 'Acceso cortesía Sprint 4A',
      accessStatus: 'ACTIVE',
      allowsPermanent: false,
      defaultDurationDays: 15,
    },
  });

  await prisma.benefitAssignment.create({
    data: {
      templateId: template.id,
      accountId: fixture.accountId,
      startsAt,
      endsAt,
      grantedByUserId: fixture.ownerId,
      accessOverlay: {
        create: {
          accountId: fixture.accountId,
          displayName: template.name,
          reasonCode: template.code,
          accessStatus: 'ACTIVE',
          startsAt,
          endsAt,
        },
      },
    },
  });

  try {
    await prisma.accountAccessOverlay.updateMany({
      where: { accountId: fixture.accountId },
      data: {
        effectivePlan: 'MULTI_BRANCH',
      },
    });

    await prisma.accountSubscription.updateMany({
      where: { accountId: fixture.accountId },
      data: {
        providerReferenceId: `preapproval-${fixture.accountId}`,
      },
    });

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
    assert.equal(body.account.subscription.status, 'PENDING_PAYMENT');
    assert.equal(body.accessDecision.canAccessDashboard, true);
    assert.equal(body.accessDecision.status, 'ACTIVE');
    assert.equal(body.accessDecision.reason, 'ACCESS_OVERLAY');
    assert.equal(body.accessDecision.redirectTo, '/app');
    assert.equal(body.account.realPlan, 'PROFESSIONAL');
    assert.equal(body.account.effectivePlan, 'MULTI_BRANCH');
    assert.equal(body.account.accessSource, 'ACCESS_OVERLAY');
    assert.equal(body.account.canConfigureLanding, true);
    assert.equal(body.account.canConfigurePublicBooking, true);
    assert.equal(body.account.subscription.providerReferenceId, `preapproval-${fixture.accountId}`);
    assert.equal(body.account.effectiveFeatures.includes('ACCOUNT_LANDING'), true);
    assert.equal(body.account.effectiveFeatures.includes('PUBLIC_BOOKING'), true);
    assert.deepEqual(body.accessDecision.accessOverlay, {
      status: 'ACTIVE',
      displayName: template.name,
      reasonCode: template.code,
      effectivePlan: 'MULTI_BRANCH',
      startsAt: startsAt.toISOString(),
      endsAt: endsAt.toISOString(),
      permanent: false,
    });
    assert.deepEqual(body.account.activeOverlay, {
      status: 'ACTIVE',
      displayName: template.name,
      reasonCode: template.code,
      effectivePlan: 'MULTI_BRANCH',
      startsAt: startsAt.toISOString(),
      endsAt: endsAt.toISOString(),
      permanent: false,
    });
  } finally {
    await prisma.benefitTemplate.delete({ where: { id: template.id } });
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('auth/me conserva landing y reservas públicas cuando el PlanCatalog persistido de Multi Sucursal usa features legacy', async () => {
  const app = await buildServer();
  const startsAt = new Date(Date.now() - 60 * 1000);
  const endsAt = new Date(Date.now() + 24 * 60 * 60 * 1000);
  const fixture = await createFixture('PENDING_PAYMENT', {
    provider: 'MERCADO_PAGO',
  });
  const originalPlanCatalog = await prisma.planCatalog.findUniqueOrThrow({
    where: { code: 'MULTI_BRANCH' },
    select: { featuresJson: true },
  });

  const template = await prisma.benefitTemplate.create({
    data: {
      code: `ACCESS_LEGACY_${Date.now()}`,
      name: 'Acceso Free a Multisucursal',
      accessStatus: 'ACTIVE',
      allowsPermanent: false,
      defaultDurationDays: 15,
    },
  });

  await prisma.planCatalog.update({
    where: { code: 'MULTI_BRANCH' },
    data: {
      featuresJson: ['DASHBOARD', 'AGENDA', 'CLIENTES', 'VENTAS', 'COMPRAS', 'INVENTARIO', 'LANDING', 'PUBLIC_BOOKING', 'MULTI_BRANCH'],
    },
  });

  await prisma.benefitAssignment.create({
    data: {
      templateId: template.id,
      accountId: fixture.accountId,
      startsAt,
      endsAt,
      grantedByUserId: fixture.ownerId,
      accessOverlay: {
        create: {
          accountId: fixture.accountId,
          displayName: template.name,
          reasonCode: template.code,
          accessStatus: 'ACTIVE',
          startsAt,
          endsAt,
          effectivePlan: 'MULTI_BRANCH',
        },
      },
    },
  });

  try {
    await prisma.accountSubscription.updateMany({
      where: { accountId: fixture.accountId },
      data: {
        providerReferenceId: `preapproval-${fixture.accountId}`,
      },
    });

    const loginResponse = await app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: {
        email: fixture.ownerEmail,
        password: fixture.password,
      },
    });

    assert.equal(loginResponse.statusCode, 200);
    const loginBody = loginResponse.json() as { token: string };

    const meResponse = await app.inject({
      method: 'GET',
      url: '/api/auth/me',
      headers: {
        authorization: `Bearer ${loginBody.token}`,
      },
    });

    assert.equal(meResponse.statusCode, 200);
    const body = meResponse.json();
    assert.equal(body.account.plan, 'PROFESSIONAL');
    assert.equal(body.account.effectivePlan, 'MULTI_BRANCH');
    assert.equal(body.account.accessSource, 'ACCESS_OVERLAY');
    assert.equal(body.account.activeOverlay?.displayName, 'Acceso Free a Multisucursal');
    assert.equal(body.account.canConfigureLanding, true);
    assert.equal(body.account.canConfigurePublicBooking, true);
    assert.equal(body.account.effectiveFeatures.includes('ACCOUNT_LANDING'), true);
    assert.equal(body.account.effectiveFeatures.includes('PUBLIC_BOOKING'), true);
  } finally {
    await prisma.planCatalog.update({
      where: { code: 'MULTI_BRANCH' },
      data: { featuresJson: originalPlanCatalog.featuresJson as Prisma.InputJsonValue },
    });
    await prisma.benefitTemplate.delete({ where: { id: template.id } });
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('owner login ignores expired access overlays and keeps payment pending redirect', async () => {
  const app = await buildServer();
  const startsAt = new Date(Date.now() - 3 * 24 * 60 * 60 * 1000);
  const endsAt = new Date(Date.now() - 24 * 60 * 60 * 1000);
  const fixture = await createFixture('PENDING_PAYMENT', {
    provider: 'MERCADO_PAGO',
  });

  const template = await prisma.benefitTemplate.create({
    data: {
      code: `ACCESS_EXPIRED_${Date.now()}`,
      name: 'Acceso vencido Sprint 4A.1',
      accessStatus: 'ACTIVE',
      allowsPermanent: false,
      defaultDurationDays: 7,
    },
  });

  await prisma.benefitAssignment.create({
    data: {
      templateId: template.id,
      accountId: fixture.accountId,
      startsAt,
      endsAt,
      grantedByUserId: fixture.ownerId,
      accessOverlay: {
        create: {
          accountId: fixture.accountId,
          displayName: template.name,
          reasonCode: template.code,
          accessStatus: 'ACTIVE',
          startsAt,
          endsAt,
        },
      },
    },
  });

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
    assert.equal(body.account.subscription.status, 'PENDING_PAYMENT');
    assert.equal(body.accessDecision.canAccessDashboard, false);
    assert.equal(body.accessDecision.status, 'PENDING_PAYMENT');
    assert.equal(body.accessDecision.reason, 'PAYMENT_REQUIRED');
    assert.equal(body.accessDecision.redirectTo, '/payment/pending');
    assert.equal(body.accessDecision.accessOverlay, undefined);
  } finally {
    await prisma.benefitTemplate.delete({ where: { id: template.id } });
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('owner login blocks dashboard when account is inactive even if an access overlay is active', async () => {
  const app = await buildServer();
  const startsAt = new Date(Date.now() - 60 * 1000);
  const endsAt = new Date(Date.now() + 24 * 60 * 60 * 1000);
  const fixture = await createFixture('PENDING_PAYMENT', {
    provider: 'MERCADO_PAGO',
  });

  const template = await prisma.benefitTemplate.create({
    data: {
      code: `ACCESS_INACTIVE_${Date.now()}`,
      name: 'Acceso bloqueado por estado administrativo',
      accessStatus: 'ACTIVE',
      allowsPermanent: false,
      defaultDurationDays: 15,
    },
  });

  await prisma.benefitAssignment.create({
    data: {
      templateId: template.id,
      accountId: fixture.accountId,
      startsAt,
      endsAt,
      grantedByUserId: fixture.ownerId,
      accessOverlay: {
        create: {
          accountId: fixture.accountId,
          displayName: template.name,
          reasonCode: template.code,
          accessStatus: 'ACTIVE',
          startsAt,
          endsAt,
        },
      },
    },
  });

  await prisma.cuenta.update({
    where: { id: fixture.accountId },
    data: {
      isActive: false,
      deletionReason: 'Desactivada por Superadmin para limpieza operativa',
    },
  });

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
    assert.equal(body.accessDecision.canAccessDashboard, false);
    assert.equal(body.accessDecision.status, 'SUSPENDED');
    assert.equal(body.accessDecision.reason, 'ACCOUNT_INACTIVE');
    assert.equal(body.accessDecision.redirectTo, '/payment/suspended');
    assert.equal(body.accessDecision.accessOverlay, undefined);
  } finally {
    await prisma.benefitTemplate.delete({ where: { id: template.id } });
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('owner login blocks dashboard when account is soft deleted even if an access overlay is active', async () => {
  const app = await buildServer();
  const startsAt = new Date(Date.now() - 60 * 1000);
  const endsAt = new Date(Date.now() + 24 * 60 * 60 * 1000);
  const fixture = await createFixture('PENDING_PAYMENT', {
    provider: 'MERCADO_PAGO',
  });

  const template = await prisma.benefitTemplate.create({
    data: {
      code: `ACCESS_DELETED_${Date.now()}`,
      name: 'Acceso bloqueado por cuenta eliminada',
      accessStatus: 'ACTIVE',
      allowsPermanent: false,
      defaultDurationDays: 15,
    },
  });

  await prisma.benefitAssignment.create({
    data: {
      templateId: template.id,
      accountId: fixture.accountId,
      startsAt,
      endsAt,
      grantedByUserId: fixture.ownerId,
      accessOverlay: {
        create: {
          accountId: fixture.accountId,
          displayName: template.name,
          reasonCode: template.code,
          accessStatus: 'ACTIVE',
          startsAt,
          endsAt,
        },
      },
    },
  });

  await prisma.cuenta.update({
    where: { id: fixture.accountId },
    data: {
      isActive: false,
      deletedAt: new Date(),
      deletedBy: fixture.ownerId,
      deletionReason: 'Eliminada por Superadmin para limpieza operativa',
      deletionRequestedAt: new Date(),
      deletionSource: 'SUPERADMIN',
    },
  });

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
    assert.equal(body.accessDecision.canAccessDashboard, false);
    assert.equal(body.accessDecision.status, 'SUSPENDED');
    assert.equal(body.accessDecision.reason, 'ACCOUNT_DELETED');
    assert.equal(body.accessDecision.redirectTo, '/payment/suspended');
    assert.equal(body.accessDecision.accessOverlay, undefined);
  } finally {
    await prisma.benefitTemplate.delete({ where: { id: template.id } });
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('owner login redirects to payment pending when subscription was cancelled before activation', async () => {
  const app = await buildServer();
  const fixture = await createFixture('CANCELLED', { activatedAt: null });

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
    assert.equal(body.account.subscription.status, 'CANCELLED');
    assert.equal(body.accessDecision.canAccessDashboard, false);
    assert.equal(body.accessDecision.redirectTo, '/payment/pending');
  } finally {
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('owner login redirects to payment cancelled when subscription was cancelled after activation', async () => {
  const app = await buildServer();
  const fixture = await createFixture('CANCELLED', { activatedAt: new Date('2026-05-01T10:00:00.000Z') });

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
    assert.equal(body.account.subscription.status, 'CANCELLED');
    assert.equal(body.accessDecision.canAccessDashboard, false);
    assert.equal(body.accessDecision.redirectTo, '/payment/cancelled');
  } finally {
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('owner login degrades safely when subscription columns are missing', async () => {
  const app = await buildServer();
  const fixture = await createFixture('ACTIVE');
  const originalFindUnique = prisma.usuario.findUnique.bind(prisma.usuario);

  try {
    (prisma.usuario as any).findUnique = async (args: any) => {
      if (args?.select?.ownedAccount?.include?.subscription) {
        throw missingAccountSubscriptionColumnError();
      }

      return originalFindUnique(args);
    };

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
    assert.equal(body.account.subscription, null);
    assert.equal(body.accessDecision.canAccessDashboard, true);
    assert.equal(body.accessDecision.status, 'ACTIVE');
    assert.equal(body.accessDecision.redirectTo, '/app');
  } finally {
    (prisma.usuario as any).findUnique = originalFindUnique;
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('owner login degrades safely when subscription storage is behind during session serialization', async () => {
  const app = await buildServer();
  const fixture = await createFixture('ACTIVE');
  const originalCuentaFindUnique = prisma.cuenta.findUnique.bind(prisma.cuenta);

  try {
    (prisma.cuenta as any).findUnique = async (args: any) => {
      if (args?.include?.subscription) {
        throw missingAccountSubscriptionColumnError();
      }

      return originalCuentaFindUnique(args);
    };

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
    assert.equal(body.account.subscription.status, 'ACTIVE');
    assert.equal(body.accessDecision.canAccessDashboard, true);
    assert.equal(body.accessDecision.status, 'ACTIVE');
    assert.equal(body.accessDecision.redirectTo, '/app');
  } finally {
    (prisma.cuenta as any).findUnique = originalCuentaFindUnique;
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('owner login degrades safely when account columns are missing', async () => {
  const app = await buildServer();
  const fixture = await createFixture('ACTIVE');
  const originalFindUnique = prisma.usuario.findUnique.bind(prisma.usuario);

  try {
    (prisma.usuario as any).findUnique = async (args: any) => {
      if (args?.select?.ownedAccount?.include?.subscription) {
        throw missingCuentaDeletedAtColumnError();
      }

      if (args?.select?.ownedAccount?.include?.branding) {
        throw missingCuentaDeletedAtColumnError();
      }

      return originalFindUnique(args);
    };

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
    assert.equal(body.account, null);
    assert.deepEqual(body.barberias.map((item: { id: string }) => item.id), [fixture.barberiaId]);
    assert.equal(body.accessDecision.canAccessDashboard, true);
    assert.equal(body.accessDecision.status, 'LEGACY');
    assert.equal(body.accessDecision.redirectTo, '/app');
  } finally {
    (prisma.usuario as any).findUnique = originalFindUnique;
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('owner login degrades safely when usuario phone column is missing', async () => {
  const app = await buildServer();
  const fixture = await createFixture('ACTIVE');
  const originalFindUnique = prisma.usuario.findUnique.bind(prisma.usuario);

  try {
    (prisma.usuario as any).findUnique = async (args: any) => {
      if (!args?.select) {
        throw new Prisma.PrismaClientKnownRequestError(
          'The column `Usuario.phone` does not exist in the current database.',
          {
            code: 'P2022',
            clientVersion: 'test',
            meta: { modelName: 'Usuario', column: 'Usuario.phone' },
          },
        );
      }

      return originalFindUnique(args);
    };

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
    assert.equal(body.account.subscription.status, 'ACTIVE');
    assert.equal(body.accessDecision.canAccessDashboard, true);
    assert.equal(body.accessDecision.status, 'ACTIVE');
  } finally {
    (prisma.usuario as any).findUnique = originalFindUnique;
    await cleanupFixture(fixture);
    await app.close();
  }
});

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
      assert.equal(body.accessDecision.redirectTo, status === 'SUSPENDED' ? '/payment/suspended' : status === 'CANCELLED' ? '/payment/pending' : '/payment/pending');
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
      assert.equal(body.accessDecision.redirectTo, status === 'SUSPENDED' ? '/payment/suspended' : status === 'CANCELLED' ? '/payment/pending' : '/payment/pending');
    } finally {
      await cleanupFixture(fixture);
      await app.close();
    }
  });
}