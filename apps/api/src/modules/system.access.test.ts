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
  adminId: string;
  adminEmail: string;
  barberId: string;
  barberEmail: string;
  barberiaId: string;
  accountId: string;
  password: string;
};

async function createFixture(): Promise<Fixture> {
  const suffix = `system-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const password = 'Segura1234!Aa';
  const passwordHash = await bcrypt.hash(password, 10);

  const [superadmin, owner, admin, barber] = await Promise.all([
    prisma.usuario.create({
      data: {
        nombre: 'Administrador',
        apellido: 'Sistema',
        email: `superadmin-${suffix}@example.com`,
        passwordHash,
        platformRole: 'SUPERADMIN',
      },
    }),
    prisma.usuario.create({ data: { nombre: 'Owner', apellido: suffix, email: `owner-${suffix}@example.com`, passwordHash } }),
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
    adminId: admin.id,
    adminEmail: admin.email,
    barberId: barber.id,
    barberEmail: barber.email,
    barberiaId: barberia.id,
    accountId: account.id,
    password,
  };
}

async function cleanupFixture(fixture: Fixture) {
  await prisma.usuarioBarberia.deleteMany({ where: { barberiaId: fixture.barberiaId } });
  await prisma.barberia.delete({ where: { id: fixture.barberiaId } });
  await prisma.accountSubscription.deleteMany({ where: { accountId: fixture.accountId } });
  await prisma.cuenta.delete({ where: { id: fixture.accountId } });
  await prisma.usuario.deleteMany({ where: { id: { in: [fixture.superadminId, fixture.ownerId, fixture.adminId, fixture.barberId] } } });
}

function authHeader(app: Awaited<ReturnType<typeof buildServer>>, input: { id: string; email: string; barberiaId?: string; platformRole?: 'USER' | 'SUPERADMIN' }) {
  const token = app.jwt.sign({
    sub: input.id,
    email: input.email,
    barberiaId: input.barberiaId,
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