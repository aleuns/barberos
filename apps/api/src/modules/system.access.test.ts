import assert from 'node:assert/strict';
import test from 'node:test';
import bcrypt from 'bcryptjs';
import { buildServer } from '../server';
import { prisma } from '../lib/prisma';

type Fixture = {
  superadminId: string;
  superadminEmail: string;
  ownerId: string;
  ownerEmail: string;
  sourceOwnerId: string;
  adminId: string;
  adminEmail: string;
  barberId: string;
  barberEmail: string;
  barberiaId: string;
  sucursalId: string;
  accountId: string;
  sourceBarberiaId: string;
  sourceSucursalId: string;
  sourceAccountId: string;
  password: string;
};

async function createFixture(): Promise<Fixture> {
  const suffix = `system-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const password = 'Segura1234!Aa';
  const passwordHash = await bcrypt.hash(password, 10);

  const [superadmin, owner, sourceOwner, admin, barber] = await Promise.all([
    prisma.usuario.create({
      data: {
        nombre: 'Administrador',
        apellido: 'Sistema',
        email: `superadmin-${suffix}@example.com`,
        passwordHash,
        platformRole: 'SUPERADMIN',
        twoFactorEnabled: true,
      },
    }),
    prisma.usuario.create({ data: { nombre: 'Owner', apellido: suffix, email: `owner-${suffix}@example.com`, passwordHash } }),
    prisma.usuario.create({ data: { nombre: 'Owner Origen', apellido: suffix, email: `owner-source-${suffix}@example.com`, passwordHash } }),
    prisma.usuario.create({ data: { nombre: 'Admin', apellido: suffix, email: `admin-${suffix}@example.com`, passwordHash } }),
    prisma.usuario.create({ data: { nombre: 'Barbero', apellido: suffix, email: `barber-${suffix}@example.com`, passwordHash } }),
  ]);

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
          status: 'ACTIVE',
          provider: 'MANUAL',
          externalReference: `ext-${suffix}`,
        },
      },
    },
  });

  const barberia = await prisma.barberia.create({
    data: {
      cuentaId: account.id,
      nombre: `Barberia ${suffix}`,
      pais: 'Argentina',
    },
  });

  const sucursal = await prisma.sucursal.create({
    data: {
      barberiaId: barberia.id,
      nombre: `Sucursal ${suffix}`,
    },
  });

  await prisma.barbero.create({
    data: {
      cuentaId: account.id,
      barberiaId: barberia.id,
      sucursalId: sucursal.id,
      nombre: 'Barbero',
      apellido: suffix,
      telefono: '5491111111199',
      email: `barbero-prof-${suffix}@example.com`,
    },
  });

  const sourceAccount = await prisma.cuenta.create({
    data: {
      ownerId: sourceOwner.id,
      plan: 'INITIAL',
      businessName: `Cuenta origen ${suffix}`,
      phone: '5491111111112',
      countryCode: 'AR',
      slug: `cuenta-origen-${suffix}`,
    },
  });

  const sourceBarberia = await prisma.barberia.create({
    data: {
      cuentaId: sourceAccount.id,
      nombre: `Barberia origen ${suffix}`,
      pais: 'Argentina',
    },
  });

  const sourceSucursal = await prisma.sucursal.create({
    data: {
      barberiaId: sourceBarberia.id,
      nombre: `Sucursal origen ${suffix}`,
    },
  });

  await prisma.usuarioBarberia.createMany({
    data: [
      { usuarioId: owner.id, barberiaId: barberia.id, rol: 'OWNER' },
      { usuarioId: admin.id, barberiaId: barberia.id, rol: 'ADMIN' },
      { usuarioId: barber.id, barberiaId: barberia.id, rol: 'BARBERO' },
    ],
  });

  return {
    superadminId: superadmin.id,
    superadminEmail: superadmin.email,
    ownerId: owner.id,
    ownerEmail: owner.email,
    sourceOwnerId: sourceOwner.id,
    adminId: admin.id,
    adminEmail: admin.email,
    barberId: barber.id,
    barberEmail: barber.email,
    barberiaId: barberia.id,
    sucursalId: sucursal.id,
    accountId: account.id,
    sourceBarberiaId: sourceBarberia.id,
    sourceSucursalId: sourceSucursal.id,
    sourceAccountId: sourceAccount.id,
    password,
  };
}

async function cleanupFixture(fixture: Fixture) {
  await prisma.technicalAuditLog.deleteMany({
    where: {
      OR: [
        { actorUserId: fixture.superadminId },
        { entityId: { in: [fixture.accountId, fixture.sourceAccountId] } },
      ],
    },
  });
  await prisma.usuarioBarberia.deleteMany({ where: { barberiaId: fixture.barberiaId } });
  await prisma.barbero.deleteMany({ where: { barberiaId: fixture.barberiaId } });
  await prisma.sucursal.deleteMany({ where: { barberiaId: { in: [fixture.barberiaId, fixture.sourceBarberiaId] } } });
  await prisma.barberia.deleteMany({ where: { id: { in: [fixture.barberiaId, fixture.sourceBarberiaId] } } });
  await prisma.accountSubscription.deleteMany({ where: { accountId: { in: [fixture.accountId, fixture.sourceAccountId] } } });
  await prisma.cuenta.deleteMany({ where: { id: { in: [fixture.accountId, fixture.sourceAccountId] } } });
  await prisma.usuario.deleteMany({ where: { id: { in: [fixture.superadminId, fixture.ownerId, fixture.adminId, fixture.barberId] } } });
  await prisma.usuario.deleteMany({ where: { id: fixture.sourceOwnerId } });
}

function authHeader(app: Awaited<ReturnType<typeof buildServer>>, input: {
  id: string;
  email: string;
  barberiaId?: string;
  sucursalId?: string | null;
  allSucursales?: boolean;
  impersonation?: {
    active: boolean;
    targetAccountId: string;
    targetBarberiaId: string;
    targetOwnerUserId: string;
    targetBusinessName?: string | null;
    sourceBarberiaId?: string | null;
    sourceSucursalId?: string | null;
  } | null;
  platformRole?: 'USER' | 'SUPERADMIN';
}) {
  const token = app.jwt.sign({
    sub: input.id,
    email: input.email,
    barberiaId: input.barberiaId,
    sucursalId: input.sucursalId,
    allSucursales: input.allSucursales,
    impersonation: input.impersonation,
    platformRole: input.platformRole,
  });

  return { authorization: `Bearer ${token}` };
}

test('superadmin login returns platformRole and can access /api/system/health', async () => {
  const app = await buildServer();
  const fixture = await createFixture();

  try {
    const loginResponse = await app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: {
        email: fixture.superadminEmail,
        password: fixture.password,
      },
    });

    assert.equal(loginResponse.statusCode, 200);
    const body = loginResponse.json();
    assert.equal(body.user.platformRole, 'SUPERADMIN');

    const healthResponse = await app.inject({
      method: 'GET',
      url: '/api/system/health',
      headers: {
        authorization: `Bearer ${body.token}`,
      },
    });

    assert.equal(healthResponse.statusCode, 200);
  } finally {
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('superadmin can access /api/system/version with safe fallback metadata', async () => {
  const app = await buildServer();
  const fixture = await createFixture();

  try {
    const response = await app.inject({
      method: 'GET',
      url: '/api/system/version',
      headers: authHeader(app, {
        id: fixture.superadminId,
        email: fixture.superadminEmail,
        platformRole: 'SUPERADMIN',
      }),
    });

    assert.equal(response.statusCode, 200);

    const body = response.json();
    assert.equal(body.product, 'Barber Manager');
    assert.equal(body.environment, 'development');
    assert.equal(body.version, '0.7.0');
    assert.ok(typeof body.commitSha === 'string');
    assert.ok(body.commitSha.length > 0);
    assert.ok(typeof body.buildDate === 'string');
    assert.ok(typeof body.nodeVersion === 'string');
    assert.ok(typeof body.prismaClientVersion === 'string');
    assert.equal(body.components.api.version, '0.7.0');
    assert.equal(body.components.web.version, '0.7.0');
    assert.equal(body.components.landing.version, '0.7.0');
  } finally {
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('superadmin subscriptions list includes barber and user counts per account', async () => {
  const app = await buildServer();
  const fixture = await createFixture();

  try {
    const response = await app.inject({
      method: 'GET',
      url: '/api/system/subscriptions',
      headers: authHeader(app, {
        id: fixture.superadminId,
        email: fixture.superadminEmail,
        barberiaId: fixture.sourceBarberiaId,
        sucursalId: fixture.sourceSucursalId,
        platformRole: 'SUPERADMIN',
      }),
    });

    assert.equal(response.statusCode, 200);
    const body = response.json();
    const targetAccount = body.items.find((item: { accountId: string }) => item.accountId === fixture.accountId);

    assert.ok(targetAccount);
    assert.equal(targetAccount.barberCount, 1);
    assert.equal(targetAccount.userCount, 3);
  } finally {
    await cleanupFixture(fixture);
    await app.close();
  }
});

for (const role of ['OWNER', 'ADMIN', 'BARBERO'] as const) {
  test(`${role} cannot access /api/system/health`, async () => {
    const app = await buildServer();
    const fixture = await createFixture();

    try {
      const mapping = role === 'OWNER'
        ? { id: fixture.ownerId, email: fixture.ownerEmail }
        : role === 'ADMIN'
          ? { id: fixture.adminId, email: fixture.adminEmail }
          : { id: fixture.barberId, email: fixture.barberEmail };

      const response = await app.inject({
        method: 'GET',
        url: '/api/system/health',
        headers: authHeader(app, {
          ...mapping,
          barberiaId: fixture.barberiaId,
          platformRole: 'USER',
        }),
      });

      assert.equal(response.statusCode, 403);

      const versionResponse = await app.inject({
        method: 'GET',
        url: '/api/system/version',
        headers: authHeader(app, {
          ...mapping,
          barberiaId: fixture.barberiaId,
          platformRole: 'USER',
        }),
      });

      assert.equal(versionResponse.statusCode, 403);
    } finally {
      await cleanupFixture(fixture);
      await app.close();
    }
  });
}

test('only superadmin can start impersonation', async () => {
  const app = await buildServer();
  const fixture = await createFixture();

  try {
    const response = await app.inject({
      method: 'POST',
      url: `/api/system/accounts/${fixture.accountId}/impersonation/start`,
      headers: authHeader(app, {
        id: fixture.ownerId,
        email: fixture.ownerEmail,
        barberiaId: fixture.barberiaId,
        sucursalId: fixture.sucursalId,
        platformRole: 'USER',
      }),
    });

    assert.equal(response.statusCode, 403);
  } finally {
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('superadmin start and stop impersonation writes audit events and restores context', async () => {
  const app = await buildServer();
  const fixture = await createFixture();

  try {
    const startResponse = await app.inject({
      method: 'POST',
      url: `/api/system/accounts/${fixture.accountId}/impersonation/start`,
      headers: authHeader(app, {
        id: fixture.superadminId,
        email: fixture.superadminEmail,
        barberiaId: fixture.sourceBarberiaId,
        sucursalId: fixture.sourceSucursalId,
        platformRole: 'SUPERADMIN',
      }),
    });

    assert.equal(startResponse.statusCode, 200);
    const startBody = startResponse.json();
    assert.equal(startBody.activeBarberiaId, fixture.barberiaId);
    assert.equal(startBody.activeSucursalId, null);
    assert.equal(startBody.allSucursales, true);
    assert.equal(startBody.impersonation.active, true);
    assert.equal(startBody.impersonation.targetAccountId, fixture.accountId);

    const startedAudit = await prisma.technicalAuditLog.findFirst({
      where: {
        actorUserId: fixture.superadminId,
        action: 'SUPERADMIN_IMPERSONATION_STARTED',
        entityId: fixture.accountId,
      },
      orderBy: { createdAt: 'desc' },
    });

    assert.ok(startedAudit);

    const stopResponse = await app.inject({
      method: 'POST',
      url: '/api/system/impersonation/stop',
      headers: {
        authorization: `Bearer ${startBody.token}`,
      },
    });

    assert.equal(stopResponse.statusCode, 200);
    const stopBody = stopResponse.json();
    assert.equal(stopBody.impersonation, null);
    assert.equal(stopBody.activeBarberiaId, fixture.sourceBarberiaId);
    assert.equal(stopBody.activeSucursalId, fixture.sourceSucursalId);
    assert.equal(stopBody.allSucursales, false);

    const endedAudit = await prisma.technicalAuditLog.findFirst({
      where: {
        actorUserId: fixture.superadminId,
        action: 'SUPERADMIN_IMPERSONATION_ENDED',
        entityId: fixture.accountId,
      },
      orderBy: { createdAt: 'desc' },
    });

    assert.ok(endedAudit);
  } finally {
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('superadmin can deactivate, soft-delete and restore an account without touching provider flows', async () => {
  const app = await buildServer();
  const fixture = await createFixture();

  try {
    const deactivateResponse = await app.inject({
      method: 'POST',
      url: `/api/system/accounts/${fixture.accountId}/deactivate`,
      headers: authHeader(app, {
        id: fixture.superadminId,
        email: fixture.superadminEmail,
        barberiaId: fixture.sourceBarberiaId,
        sucursalId: fixture.sourceSucursalId,
        platformRole: 'SUPERADMIN',
      }),
      payload: {
        reason: 'Incumplimiento operativo validado por soporte.',
      },
    });

    assert.equal(deactivateResponse.statusCode, 200);
    assert.equal(deactivateResponse.json().isActive, false);

    const deactivatedAccount = await prisma.cuenta.findUniqueOrThrow({
      where: { id: fixture.accountId },
      include: { subscription: true },
    });

    assert.equal(deactivatedAccount.isActive, false);
    assert.equal(deactivatedAccount.deletedAt, null);
    assert.equal(deactivatedAccount.deletionReason, 'Incumplimiento operativo validado por soporte.');
    assert.equal(deactivatedAccount.subscription?.status, 'ACTIVE');

    const deactivatedAudit = await prisma.technicalAuditLog.findFirst({
      where: {
        actorUserId: fixture.superadminId,
        action: 'SYSTEM_ACCOUNT_DEACTIVATED',
        entityId: fixture.accountId,
      },
      orderBy: { createdAt: 'desc' },
    });

    assert.ok(deactivatedAudit);

    const deleteResponse = await app.inject({
      method: 'POST',
      url: `/api/system/accounts/${fixture.accountId}/soft-delete`,
      headers: authHeader(app, {
        id: fixture.superadminId,
        email: fixture.superadminEmail,
        barberiaId: fixture.sourceBarberiaId,
        sucursalId: fixture.sourceSucursalId,
        platformRole: 'SUPERADMIN',
      }),
      payload: {
        reason: 'Cuenta archivada por cierre confirmado del negocio.',
      },
    });

    assert.equal(deleteResponse.statusCode, 200);

    const deletedAccount = await prisma.cuenta.findUniqueOrThrow({
      where: { id: fixture.accountId },
      include: { subscription: true },
    });

    assert.equal(deletedAccount.isActive, false);
    assert.ok(deletedAccount.deletedAt instanceof Date);
    assert.equal(deletedAccount.deletedBy, fixture.superadminId);
    assert.equal(deletedAccount.deletionSource, 'SUPERADMIN');
    assert.equal(deletedAccount.deletionReason, 'Cuenta archivada por cierre confirmado del negocio.');
    assert.equal(deletedAccount.subscription?.status, 'ACTIVE');

    const deletedAudit = await prisma.technicalAuditLog.findFirst({
      where: {
        actorUserId: fixture.superadminId,
        action: 'SYSTEM_ACCOUNT_SOFT_DELETED',
        entityId: fixture.accountId,
      },
      orderBy: { createdAt: 'desc' },
    });

    assert.ok(deletedAudit);

    const restoreResponse = await app.inject({
      method: 'POST',
      url: `/api/system/accounts/${fixture.accountId}/restore`,
      headers: authHeader(app, {
        id: fixture.superadminId,
        email: fixture.superadminEmail,
        barberiaId: fixture.sourceBarberiaId,
        sucursalId: fixture.sourceSucursalId,
        platformRole: 'SUPERADMIN',
      }),
      payload: {
        restoreSubscription: false,
      },
    });

    assert.equal(restoreResponse.statusCode, 200);
    assert.equal(restoreResponse.json().isActive, true);

    const restoredAccount = await prisma.cuenta.findUniqueOrThrow({
      where: { id: fixture.accountId },
      include: { subscription: true },
    });

    assert.equal(restoredAccount.isActive, true);
    assert.equal(restoredAccount.deletedAt, null);
    assert.equal(restoredAccount.deletedBy, null);
    assert.equal(restoredAccount.deletionReason, null);
    assert.equal(restoredAccount.deletionRequestedAt, null);
    assert.equal(restoredAccount.deletionSource, null);
    assert.equal(restoredAccount.subscription?.status, 'ACTIVE');

    const restoredAudit = await prisma.technicalAuditLog.findFirst({
      where: {
        actorUserId: fixture.superadminId,
        action: 'SYSTEM_ACCOUNT_RESTORED',
        entityId: fixture.accountId,
      },
      orderBy: { createdAt: 'desc' },
    });

    assert.ok(restoredAudit);
  } finally {
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('superadmin cannot soft-delete an active account before deactivating it', async () => {
  const app = await buildServer();
  const fixture = await createFixture();

  try {
    const response = await app.inject({
      method: 'POST',
      url: `/api/system/accounts/${fixture.accountId}/soft-delete`,
      headers: authHeader(app, {
        id: fixture.superadminId,
        email: fixture.superadminEmail,
        barberiaId: fixture.sourceBarberiaId,
        sucursalId: fixture.sourceSucursalId,
        platformRole: 'SUPERADMIN',
      }),
      payload: {
        reason: 'No debería eliminarse sin desactivar primero.',
      },
    });

    assert.equal(response.statusCode, 400);
    assert.match(response.body, /Primero desactivá la cuenta/i);
  } finally {
    await cleanupFixture(fixture);
    await app.close();
  }
});