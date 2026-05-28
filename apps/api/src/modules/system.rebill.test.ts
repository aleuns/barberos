import assert from 'node:assert/strict';
import test from 'node:test';
import bcrypt from 'bcryptjs';
import { buildServer } from '../server';
import { prisma } from '../lib/prisma';

const rebillSecretKeys = [
  'rebill.secret_key',
  'rebill.public_key',
  'rebill.webhook_secret',
] as const;

const rebillSettingKeys = [
  'rebill.enabled',
  'rebill.env',
  'rebill.webhook_url',
  'rebill.allow_plan_sync',
  'rebill.last_error',
] as const;

type Fixture = {
  superadminId: string;
  superadminEmail: string;
  ownerId: string;
  ownerEmail: string;
  barberiaId: string;
  sucursalId: string;
  accountId: string;
};

async function createFixture(): Promise<Fixture> {
  const suffix = `system-rebill-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const passwordHash = await bcrypt.hash('Segura1234!Aa', 10);

  const [superadmin, owner] = await Promise.all([
    prisma.usuario.create({
      data: {
        nombre: 'Administrador',
        apellido: 'Sistema',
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

  await prisma.usuarioBarberia.create({
    data: {
      usuarioId: owner.id,
      barberiaId: barberia.id,
      rol: 'OWNER',
    },
  });

  return {
    superadminId: superadmin.id,
    superadminEmail: superadmin.email,
    ownerId: owner.id,
    ownerEmail: owner.email,
    barberiaId: barberia.id,
    sucursalId: sucursal.id,
    accountId: account.id,
  };
}

async function cleanupFixture(fixture: Fixture) {
  await prisma.technicalAuditLog.deleteMany({
    where: {
      OR: [
        { actorUserId: fixture.superadminId },
        { entityType: 'SystemSetting' },
        { entityType: 'SystemSecret' },
      ],
    },
  });
  await prisma.systemSecret.deleteMany({ where: { key: { in: [...rebillSecretKeys] } } });
  await prisma.systemSetting.deleteMany({ where: { key: { in: [...rebillSettingKeys] } } });
  await prisma.usuarioBarberia.deleteMany({ where: { barberiaId: fixture.barberiaId } });
  await prisma.sucursal.delete({ where: { id: fixture.sucursalId } });
  await prisma.barberia.delete({ where: { id: fixture.barberiaId } });
  await prisma.accountSubscription.deleteMany({ where: { accountId: fixture.accountId } });
  await prisma.cuenta.delete({ where: { id: fixture.accountId } });
  await prisma.usuario.deleteMany({ where: { id: { in: [fixture.superadminId, fixture.ownerId] } } });
}

function authHeader(app: Awaited<ReturnType<typeof buildServer>>, input: {
  id: string;
  email: string;
  barberiaId?: string;
  sucursalId?: string;
  platformRole?: 'USER' | 'SUPERADMIN';
}) {
  const token = app.jwt.sign({
    sub: input.id,
    email: input.email,
    barberiaId: input.barberiaId,
    sucursalId: input.sucursalId,
    platformRole: input.platformRole,
  });

  return { authorization: `Bearer ${token}` };
}

test('POST /api/system/rebill/test-connection requiere SUPERADMIN', async () => {
  const app = await buildServer();
  const fixture = await createFixture();

  try {
    const ownerResponse = await app.inject({
      method: 'POST',
      url: '/api/system/rebill/test-connection',
      headers: authHeader(app, {
        id: fixture.ownerId,
        email: fixture.ownerEmail,
        barberiaId: fixture.barberiaId,
        sucursalId: fixture.sucursalId,
        platformRole: 'USER',
      }),
    });

    assert.equal(ownerResponse.statusCode, 403);

    const superadminResponse = await app.inject({
      method: 'POST',
      url: '/api/system/rebill/test-connection',
      headers: authHeader(app, {
        id: fixture.superadminId,
        email: fixture.superadminEmail,
        platformRole: 'SUPERADMIN',
      }),
    });

    assert.notEqual(superadminResponse.statusCode, 403);
  } finally {
    await cleanupFixture(fixture);
    await app.close();
  }
});