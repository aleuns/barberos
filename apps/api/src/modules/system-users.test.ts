import assert from 'node:assert/strict';
import test from 'node:test';
import bcrypt from 'bcryptjs';
import { buildServer } from '../server';
import { prisma } from '../lib/prisma';

type Fixture = {
  superadminId: string;
  superadminEmail: string;
  plainUserId: string;
  plainUserEmail: string;
  ownerId: string;
  ownerEmail: string;
  adminId: string;
  adminEmail: string;
  barberId: string;
  barberEmail: string;
  cashierId: string;
  cashierEmail: string;
  stockId: string;
  stockEmail: string;
  inactiveUserId: string;
  inactiveUserEmail: string;
  primaryAccountId: string;
  secondaryAccountId: string;
  primaryBarberiaId: string;
  secondaryBarberiaId: string;
  primarySucursalId: string;
  secondarySucursalId: string;
  linkedBarberProfileId: string;
};

async function createFixture(): Promise<Fixture> {
  const suffix = `system-users-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const passwordHash = await bcrypt.hash('Segura1234!Aa', 10);

  const [
    superadmin,
    plainUser,
    owner,
    admin,
    barber,
    cashier,
    stock,
    inactiveUser,
    secondaryOwner,
  ] = await Promise.all([
    prisma.usuario.create({
      data: {
        nombre: 'Super',
        apellido: 'Admin',
        email: `superadmin-${suffix}@example.com`,
        passwordHash,
        platformRole: 'SUPERADMIN',
        twoFactorEnabled: true,
        twoFactorMethod: 'TOTP',
        twoFactorEnabledAt: new Date(),
      },
    }),
    prisma.usuario.create({
      data: {
        nombre: 'Busqueda',
        apellido: 'Especial',
        email: `busqueda-${suffix}@example.com`,
        passwordHash,
      },
    }),
    prisma.usuario.create({
      data: {
        nombre: 'Owner',
        apellido: 'Principal',
        email: `owner-${suffix}@example.com`,
        passwordHash,
      },
    }),
    prisma.usuario.create({
      data: {
        nombre: 'Admin',
        apellido: 'Principal',
        email: `admin-${suffix}@example.com`,
        passwordHash,
      },
    }),
    prisma.usuario.create({
      data: {
        nombre: 'Barbero',
        apellido: 'Vinculado',
        email: `barber-${suffix}@example.com`,
        passwordHash,
      },
    }),
    prisma.usuario.create({
      data: {
        nombre: 'Caja',
        apellido: 'Operativa',
        email: `cashier-${suffix}@example.com`,
        passwordHash,
      },
    }),
    prisma.usuario.create({
      data: {
        nombre: 'Stock',
        apellido: 'Operativo',
        email: `stock-${suffix}@example.com`,
        passwordHash,
      },
    }),
    prisma.usuario.create({
      data: {
        nombre: 'Inactivo',
        apellido: 'Global',
        email: `inactive-${suffix}@example.com`,
        passwordHash,
        activo: false,
      },
    }),
    prisma.usuario.create({
      data: {
        nombre: 'Owner',
        apellido: 'Secundario',
        email: `owner-secondary-${suffix}@example.com`,
        passwordHash,
      },
    }),
  ]);

  const primaryAccount = await prisma.cuenta.create({
    data: {
      ownerId: owner.id,
      plan: 'PROFESSIONAL',
      businessName: `Cuenta principal ${suffix}`,
      countryCode: 'AR',
      slug: `cuenta-principal-${suffix}`,
      subscription: {
        create: {
          plan: 'PROFESSIONAL',
          countryCode: 'AR',
          status: 'ACTIVE',
          provider: 'MANUAL',
          externalReference: `primary-${suffix}`,
        },
      },
    },
  });

  const secondaryAccount = await prisma.cuenta.create({
    data: {
      ownerId: secondaryOwner.id,
      plan: 'INITIAL',
      businessName: `Cuenta secundaria ${suffix}`,
      countryCode: 'AR',
      slug: `cuenta-secundaria-${suffix}`,
      subscription: {
        create: {
          plan: 'INITIAL',
          countryCode: 'AR',
          status: 'ACTIVE',
          provider: 'MANUAL',
          externalReference: `secondary-${suffix}`,
        },
      },
    },
  });

  const primaryBarberia = await prisma.barberia.create({
    data: {
      cuentaId: primaryAccount.id,
      nombre: `Atlas Barber Club ${suffix}`,
      pais: 'Argentina',
    },
  });
  const secondaryBarberia = await prisma.barberia.create({
    data: {
      cuentaId: secondaryAccount.id,
      nombre: `North Barber Studio ${suffix}`,
      pais: 'Argentina',
    },
  });

  const primarySucursal = await prisma.sucursal.create({
    data: {
      barberiaId: primaryBarberia.id,
      nombre: 'Sucursal principal',
    },
  });
  const secondarySucursal = await prisma.sucursal.create({
    data: {
      barberiaId: secondaryBarberia.id,
      nombre: 'Sucursal secundaria',
    },
  });

  await prisma.usuarioBarberia.createMany({
    data: [
      { usuarioId: owner.id, barberiaId: primaryBarberia.id, rol: 'OWNER', activo: true },
      { usuarioId: admin.id, barberiaId: primaryBarberia.id, rol: 'ADMIN', activo: true },
      { usuarioId: barber.id, barberiaId: primaryBarberia.id, rol: 'BARBERO', activo: true },
      { usuarioId: barber.id, barberiaId: secondaryBarberia.id, rol: 'BARBERO', activo: true },
      { usuarioId: cashier.id, barberiaId: primaryBarberia.id, rol: 'CAJERO', activo: true },
      { usuarioId: stock.id, barberiaId: primaryBarberia.id, rol: 'STOCK', activo: true },
      { usuarioId: inactiveUser.id, barberiaId: primaryBarberia.id, rol: 'ADMIN', activo: false },
      { usuarioId: secondaryOwner.id, barberiaId: secondaryBarberia.id, rol: 'OWNER', activo: true },
    ],
  });

  const linkedBarberProfile = await prisma.barbero.create({
    data: {
      usuarioId: barber.id,
      cuentaId: primaryAccount.id,
      barberiaId: primaryBarberia.id,
      sucursalId: primarySucursal.id,
      nombre: 'Perfil',
      apellido: 'Vinculado',
      telefono: '5491111111111',
      email: `perfil-${suffix}@example.com`,
    },
  });

  await prisma.authChallenge.create({
    data: {
      userId: barber.id,
      type: 'LOGIN_EMAIL',
      codeHash: 'hash',
      expiresAt: new Date(Date.now() + 60 * 60 * 1000),
    },
  });

  return {
    superadminId: superadmin.id,
    superadminEmail: superadmin.email,
    plainUserId: plainUser.id,
    plainUserEmail: plainUser.email,
    ownerId: owner.id,
    ownerEmail: owner.email,
    adminId: admin.id,
    adminEmail: admin.email,
    barberId: barber.id,
    barberEmail: barber.email,
    cashierId: cashier.id,
    cashierEmail: cashier.email,
    stockId: stock.id,
    stockEmail: stock.email,
    inactiveUserId: inactiveUser.id,
    inactiveUserEmail: inactiveUser.email,
    primaryAccountId: primaryAccount.id,
    secondaryAccountId: secondaryAccount.id,
    primaryBarberiaId: primaryBarberia.id,
    secondaryBarberiaId: secondaryBarberia.id,
    primarySucursalId: primarySucursal.id,
    secondarySucursalId: secondarySucursal.id,
    linkedBarberProfileId: linkedBarberProfile.id,
  };
}

async function cleanupFixture(fixture: Fixture) {
  await prisma.technicalAuditLog.deleteMany({
    where: {
      OR: [
        { actorUserId: fixture.superadminId },
        { entityId: { in: [fixture.superadminId, fixture.plainUserId, fixture.ownerId, fixture.adminId, fixture.barberId, fixture.cashierId, fixture.stockId, fixture.inactiveUserId, fixture.primaryAccountId, fixture.secondaryAccountId] } },
      ],
    },
  });
  await prisma.authChallenge.deleteMany({ where: { userId: fixture.barberId } });
  await prisma.usuarioBarberia.deleteMany({ where: { barberiaId: { in: [fixture.primaryBarberiaId, fixture.secondaryBarberiaId] } } });
  await prisma.barbero.deleteMany({ where: { id: fixture.linkedBarberProfileId } });
  await prisma.sucursal.deleteMany({ where: { id: { in: [fixture.primarySucursalId, fixture.secondarySucursalId] } } });
  await prisma.barberia.deleteMany({ where: { id: { in: [fixture.primaryBarberiaId, fixture.secondaryBarberiaId] } } });
  await prisma.accountSubscription.deleteMany({ where: { accountId: { in: [fixture.primaryAccountId, fixture.secondaryAccountId] } } });
  await prisma.cuenta.deleteMany({ where: { id: { in: [fixture.primaryAccountId, fixture.secondaryAccountId] } } });
  await prisma.usuario.deleteMany({ where: { id: { in: [fixture.superadminId, fixture.plainUserId, fixture.ownerId, fixture.adminId, fixture.barberId, fixture.cashierId, fixture.stockId, fixture.inactiveUserId] } } });
}

function authHeader(app: Awaited<ReturnType<typeof buildServer>>, input: {
  id: string;
  email: string;
  platformRole?: 'USER' | 'SUPERADMIN';
  barberiaId?: string;
  sucursalId?: string | null;
}) {
  const token = app.jwt.sign({
    sub: input.id,
    email: input.email,
    platformRole: input.platformRole ?? 'USER',
    barberiaId: input.barberiaId,
    sucursalId: input.sucursalId,
  });

  return { authorization: `Bearer ${token}` };
}

test('SUPERADMIN lista usuarios globales', async () => {
  const app = await buildServer();
  const fixture = await createFixture();

  try {
    const response = await app.inject({
      method: 'GET',
      url: '/api/system/users',
      headers: authHeader(app, {
        id: fixture.superadminId,
        email: fixture.superadminEmail,
        platformRole: 'SUPERADMIN',
      }),
    });

    assert.equal(response.statusCode, 200);
    const body = response.json() as {
      items: Array<{ id: string; membershipsCount: number }>;
      total: number;
      page: number;
      pageSize: number;
      summary: { totalUsers: number };
    };
    assert.ok(body.items.some((item) => item.id === fixture.barberId));
    assert.ok(body.items.some((item) => item.id === fixture.plainUserId));
    assert.equal(body.page, 1);
    assert.equal(body.pageSize, 25);
    assert.ok(body.total >= body.items.length);
    assert.equal(body.summary.totalUsers, body.total);
  } finally {
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('usuario no superadmin no puede listar global', async () => {
  const app = await buildServer();
  const fixture = await createFixture();

  try {
    const response = await app.inject({
      method: 'GET',
      url: '/api/system/users',
      headers: authHeader(app, {
        id: fixture.plainUserId,
        email: fixture.plainUserEmail,
      }),
    });

    assert.equal(response.statusCode, 403);
  } finally {
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('Owner, Admin, Barbero, Cajero y Stock reciben 403 en la vista global', async () => {
  const app = await buildServer();
  const fixture = await createFixture();
  const cases = [
    { id: fixture.ownerId, email: fixture.ownerEmail, barberiaId: fixture.primaryBarberiaId, sucursalId: fixture.primarySucursalId },
    { id: fixture.adminId, email: fixture.adminEmail, barberiaId: fixture.primaryBarberiaId, sucursalId: fixture.primarySucursalId },
    { id: fixture.barberId, email: fixture.barberEmail, barberiaId: fixture.primaryBarberiaId, sucursalId: fixture.primarySucursalId },
    { id: fixture.cashierId, email: fixture.cashierEmail, barberiaId: fixture.primaryBarberiaId, sucursalId: fixture.primarySucursalId },
    { id: fixture.stockId, email: fixture.stockEmail, barberiaId: fixture.primaryBarberiaId, sucursalId: fixture.primarySucursalId },
  ];

  try {
    for (const current of cases) {
      const response = await app.inject({
        method: 'GET',
        url: '/api/system/users',
        headers: authHeader(app, current),
      });

      assert.equal(response.statusCode, 403);
    }
  } finally {
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('filtro por email o nombre funciona', async () => {
  const app = await buildServer();
  const fixture = await createFixture();

  try {
    const response = await app.inject({
      method: 'GET',
      url: `/api/system/users?q=${encodeURIComponent('Busqueda Especial')}`,
      headers: authHeader(app, {
        id: fixture.superadminId,
        email: fixture.superadminEmail,
        platformRole: 'SUPERADMIN',
      }),
    });

    assert.equal(response.statusCode, 200);
    const body = response.json() as { items: Array<{ id: string }> };
    assert.deepEqual(body.items.map((item) => item.id), [fixture.plainUserId]);
  } finally {
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('filtro por role funciona', async () => {
  const app = await buildServer();
  const fixture = await createFixture();

  try {
    const response = await app.inject({
      method: 'GET',
      url: '/api/system/users?role=BARBERO',
      headers: authHeader(app, {
        id: fixture.superadminId,
        email: fixture.superadminEmail,
        platformRole: 'SUPERADMIN',
      }),
    });

    assert.equal(response.statusCode, 200);
    const body = response.json() as { items: Array<{ id: string; memberships: Array<{ role: string }> }> };
    assert.ok(body.items.every((item) => item.memberships.every((membership) => membership.role === 'BARBERO')));
    assert.ok(body.items.some((item) => item.id === fixture.barberId));
  } finally {
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('filtro por platformRole funciona', async () => {
  const app = await buildServer();
  const fixture = await createFixture();

  try {
    const response = await app.inject({
      method: 'GET',
      url: '/api/system/users?platformRole=SUPERADMIN',
      headers: authHeader(app, {
        id: fixture.superadminId,
        email: fixture.superadminEmail,
        platformRole: 'SUPERADMIN',
      }),
    });

    assert.equal(response.statusCode, 200);
    const body = response.json() as { items: Array<{ id: string; platformRole: string }> };
    assert.equal(body.items.length, 1);
    assert.equal(body.items[0]?.id, fixture.superadminId);
    assert.equal(body.items[0]?.platformRole, 'SUPERADMIN');
  } finally {
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('la respuesta incluye memberships', async () => {
  const app = await buildServer();
  const fixture = await createFixture();

  try {
    const response = await app.inject({
      method: 'GET',
      url: `/api/system/users?q=${encodeURIComponent(fixture.ownerEmail)}`,
      headers: authHeader(app, {
        id: fixture.superadminId,
        email: fixture.superadminEmail,
        platformRole: 'SUPERADMIN',
      }),
    });

    assert.equal(response.statusCode, 200);
    const body = response.json() as {
      items: Array<{
        id: string;
        membershipsCount: number;
        memberships: Array<{ barberiaId: string; barberiaName: string; role: string; active: boolean; accountPlan: string | null }>;
      }>;
    };
    const ownerRow = body.items.find((item) => item.id === fixture.ownerId);
    assert.ok(ownerRow);
    assert.equal(ownerRow?.membershipsCount, 1);
    assert.equal(ownerRow?.memberships[0]?.barberiaId, fixture.primaryBarberiaId);
    assert.equal(ownerRow?.memberships[0]?.role, 'OWNER');
    assert.equal(ownerRow?.memberships[0]?.active, true);
    assert.equal(ownerRow?.memberships[0]?.accountPlan, 'PROFESSIONAL');
  } finally {
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('la respuesta incluye barberProfile cuando existe', async () => {
  const app = await buildServer();
  const fixture = await createFixture();

  try {
    const response = await app.inject({
      method: 'GET',
      url: `/api/system/users?q=${encodeURIComponent(fixture.barberEmail)}`,
      headers: authHeader(app, {
        id: fixture.superadminId,
        email: fixture.superadminEmail,
        platformRole: 'SUPERADMIN',
      }),
    });

    assert.equal(response.statusCode, 200);
    const body = response.json() as { items: Array<{ id: string; memberships: Array<{ barberiaId: string; barberProfile: { id: string; name: string } | null }> }> };
    const barberRow = body.items.find((item) => item.id === fixture.barberId);
    assert.ok(barberRow);
    const linkedMembership = barberRow?.memberships.find((membership) => membership.barberiaId === fixture.primaryBarberiaId);
    assert.deepEqual(linkedMembership?.barberProfile, {
      id: fixture.linkedBarberProfileId,
      name: 'Perfil Vinculado',
    });
  } finally {
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('no devuelve password hash ni datos sensibles', async () => {
  const app = await buildServer();
  const fixture = await createFixture();

  try {
    const response = await app.inject({
      method: 'GET',
      url: `/api/system/users/${fixture.barberId}`,
      headers: authHeader(app, {
        id: fixture.superadminId,
        email: fixture.superadminEmail,
        platformRole: 'SUPERADMIN',
      }),
    });

    assert.equal(response.statusCode, 200);
    const body = response.json() as Record<string, unknown>;
    assert.equal('passwordHash' in body, false);
    assert.equal('twoFactorSecretCiphertext' in body, false);
    assert.equal('twoFactorRecoveryCodesJson' in body, false);
    assert.equal('emailVerificationHash' in body, false);
  } finally {
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('detalle de usuario devuelve memberships y registra auditoría de lectura', async () => {
  const app = await buildServer();
  const fixture = await createFixture();

  try {
    const response = await app.inject({
      method: 'GET',
      url: `/api/system/users/${fixture.barberId}`,
      headers: authHeader(app, {
        id: fixture.superadminId,
        email: fixture.superadminEmail,
        platformRole: 'SUPERADMIN',
      }),
    });

    assert.equal(response.statusCode, 200);
    const body = response.json() as {
      id: string;
      memberships: Array<{ barberiaId: string; role: string; barberProfile: { id: string; name: string } | null }>;
    };
    assert.equal(body.id, fixture.barberId);
    assert.equal(body.memberships.length, 2);
    assert.ok(body.memberships.some((membership) => membership.role === 'BARBERO'));

    const auditEntry = await prisma.technicalAuditLog.findFirst({
      where: {
        actorUserId: fixture.superadminId,
        action: 'SYSTEM_USER_DETAIL_VIEWED',
        entityId: fixture.barberId,
      },
    });
    assert.ok(auditEntry);
  } finally {
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('detalle de usuario inexistente devuelve 404', async () => {
  const app = await buildServer();
  const fixture = await createFixture();

  try {
    const response = await app.inject({
      method: 'GET',
      url: '/api/system/users/usuario-inexistente',
      headers: authHeader(app, {
        id: fixture.superadminId,
        email: fixture.superadminEmail,
        platformRole: 'SUPERADMIN',
      }),
    });

    assert.equal(response.statusCode, 404);
  } finally {
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('paginación devuelve total, page, pageSize e items', async () => {
  const app = await buildServer();
  const fixture = await createFixture();

  try {
    const response = await app.inject({
      method: 'GET',
      url: '/api/system/users?page=2&pageSize=2',
      headers: authHeader(app, {
        id: fixture.superadminId,
        email: fixture.superadminEmail,
        platformRole: 'SUPERADMIN',
      }),
    });

    assert.equal(response.statusCode, 200);
    const body = response.json() as { items: unknown[]; total: number; page: number; pageSize: number };
    assert.equal(body.page, 2);
    assert.equal(body.pageSize, 2);
    assert.ok(Array.isArray(body.items));
    assert.ok(body.total >= body.items.length);
  } finally {
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('filtros por barberia, accountId, plan, active y hasBarberProfile funcionan', async () => {
  const app = await buildServer();
  const fixture = await createFixture();

  try {
    const response = await app.inject({
      method: 'GET',
      url: `/api/system/users?barberiaId=${fixture.primaryBarberiaId}&accountId=${fixture.primaryAccountId}&plan=PROFESSIONAL&active=false&hasBarberProfile=false`,
      headers: authHeader(app, {
        id: fixture.superadminId,
        email: fixture.superadminEmail,
        platformRole: 'SUPERADMIN',
      }),
    });

    assert.equal(response.statusCode, 200);
    const body = response.json() as { items: Array<{ id: string; active: boolean }> };
    assert.deepEqual(body.items.map((item) => item.id), [fixture.inactiveUserId]);
    assert.equal(body.items[0]?.active, false);
  } finally {
    await cleanupFixture(fixture);
    await app.close();
  }
});