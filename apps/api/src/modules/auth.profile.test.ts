import assert from 'node:assert/strict';
import test from 'node:test';
import bcrypt from 'bcryptjs';
import { applyTestEnvOverrides } from '../scripts/test-env';

applyTestEnvOverrides();

let buildServer: typeof import('../server').buildServer;
let prisma: typeof import('../lib/prisma').prisma;

type Fixture = {
  userId: string;
  email: string;
  password: string;
};

async function createFixture(): Promise<Fixture> {
  const suffix = `auth-profile-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const password = 'Segura1234!Aa';
  const passwordHash = await bcrypt.hash(password, 10);

  const user = await prisma.usuario.create({
    data: {
      nombre: 'Perfil',
      apellido: suffix,
      email: `${suffix}@example.com`,
      passwordHash,
      emailVerifiedAt: new Date(),
    },
  });

  return {
    userId: user.id,
    email: user.email,
    password,
  };
}

async function cleanupFixture(fixture: Fixture) {
  await prisma.technicalAuditLog.deleteMany({ where: { actorUserId: fixture.userId } });
  await prisma.authChallenge.deleteMany({ where: { userId: fixture.userId } });
  await prisma.trustedDevice.deleteMany({ where: { userId: fixture.userId } });
  await prisma.usuario.delete({ where: { id: fixture.userId } });
}

function authHeader(app: Awaited<ReturnType<typeof buildServer>>, input: { id: string; email: string }) {
  const token = app.jwt.sign({
    sub: input.id,
    email: input.email,
  });

  return { authorization: `Bearer ${token}` };
}

test.before(async () => {
  ({ buildServer } = await import('../server'));
  ({ prisma } = await import('../lib/prisma'));
});

test('auth password change updates the stored hash for the authenticated user', async () => {
  const app = await buildServer();
  const fixture = await createFixture();

  try {
    const response = await app.inject({
      method: 'POST',
      url: '/api/auth/password/change',
      headers: authHeader(app, { id: fixture.userId, email: fixture.email }),
      payload: {
        currentPassword: fixture.password,
        newPassword: 'NuevaClave123!Aa',
      },
    });

    assert.equal(response.statusCode, 200);
    assert.equal(response.json().ok, true);

    const updatedUser = await prisma.usuario.findUniqueOrThrow({
      where: { id: fixture.userId },
      select: { passwordHash: true },
    });

    assert.equal(await bcrypt.compare('NuevaClave123!Aa', updatedUser.passwordHash), true);
    assert.equal(await bcrypt.compare(fixture.password, updatedUser.passwordHash), false);
  } finally {
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('auth phone verification start persists pending phone verification status', async () => {
  const app = await buildServer();
  const fixture = await createFixture();

  try {
    const startResponse = await app.inject({
      method: 'POST',
      url: '/api/auth/phone-verification/start',
      headers: authHeader(app, { id: fixture.userId, email: fixture.email }),
      payload: {
        phone: '5491122334455',
      },
    });

    assert.equal(startResponse.statusCode, 200);
    const startBody = startResponse.json();
    assert.equal(startBody.requested, true);
    assert.equal(startBody.phone, '5491122334455');
    assert.equal(startBody.verificationAvailable, false);
    assert.equal(startBody.security.phoneVerificationPending, true);

    const statusResponse = await app.inject({
      method: 'GET',
      url: '/api/auth/security',
      headers: authHeader(app, { id: fixture.userId, email: fixture.email }),
    });

    assert.equal(statusResponse.statusCode, 200);
    const statusBody = statusResponse.json();
    assert.equal(statusBody.phone, '5491122334455');
    assert.equal(statusBody.phoneVerified, false);
    assert.equal(statusBody.phoneVerificationPending, true);
    assert.notEqual(statusBody.phoneVerificationRequestedAt, null);
  } finally {
    await cleanupFixture(fixture);
    await app.close();
  }
});