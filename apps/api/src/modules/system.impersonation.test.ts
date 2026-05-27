import assert from 'node:assert/strict';
import test from 'node:test';
import bcrypt from 'bcryptjs';
import { buildServer } from '../server';
import { env } from '../lib/env';
import { prisma } from '../lib/prisma';

async function createFixture() {
  const suffix = `system-imp-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const password = 'Segura1234!Aa';
  const passwordHash = await bcrypt.hash(password, 10);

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
      plan: 'INITIAL',
      businessName: `Cuenta ${suffix}`,
      phone: '5491111111111',
      countryCode: 'AR',
      slug: `cuenta-${suffix}`,
    },
  });

  return { superadmin, owner, account };
}

async function cleanupFixture(fixture: Awaited<ReturnType<typeof createFixture>>) {
  await prisma.technicalAuditLog.deleteMany({ where: { entityId: fixture.account.id } });
  await prisma.cuenta.deleteMany({ where: { id: fixture.account.id } });
  await prisma.usuario.deleteMany({ where: { id: { in: [fixture.superadmin.id, fixture.owner.id] } } });
}

function authHeader(app: Awaited<ReturnType<typeof buildServer>>, input: { id: string; email: string }) {
  const token = app.jwt.sign({
    sub: input.id,
    email: input.email,
    platformRole: 'SUPERADMIN',
  });

  return { authorization: `Bearer ${token}` };
}

test('superadmin can start impersonation for an account without active barberias', async () => {
  if (!env.LOCAL_DISABLE_SUPERADMIN_2FA_RESTRICTION) {
    return;
  }

  const app = await buildServer();
  const fixture = await createFixture();

  try {
    const response = await app.inject({
      method: 'POST',
      url: `/api/system/accounts/${fixture.account.id}/impersonation/start`,
      headers: authHeader(app, {
        id: fixture.superadmin.id,
        email: fixture.superadmin.email,
      }),
    });

    assert.equal(response.statusCode, 200);
    const body = response.json();
    assert.equal(body.activeBarberiaId, null);
    assert.equal(body.impersonation.active, true);
    assert.equal(body.impersonation.targetAccountId, fixture.account.id);
    assert.equal(body.account?.id, fixture.account.id);
  } finally {
    await cleanupFixture(fixture);
    await app.close();
  }
});