import assert from 'node:assert/strict';
import test from 'node:test';
import bcrypt from 'bcryptjs';
import { Prisma } from '@prisma/client';
import { hashOpaqueToken } from '../lib/two-factor';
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
  await prisma.phoneVerificationChallenge.deleteMany({ where: { userId: fixture.userId } });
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
    assert.equal(startBody.deliveryAvailable, false);
    assert.equal(startBody.security.phoneVerificationPending, true);
    assert.equal(startBody.security.phoneVerificationStatus, 'PENDING');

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
    assert.notEqual(statusBody.phoneVerificationExpiresAt, null);
    assert.equal(statusBody.phoneVerificationAttemptsRemaining, 5);
  } finally {
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('auth security degrades safely when phone verification challenge storage is unavailable', async () => {
  const app = await buildServer();
  const fixture = await createFixture();
  const originalFindFirst = prisma.phoneVerificationChallenge.findFirst.bind(prisma.phoneVerificationChallenge);

  try {
    (prisma.phoneVerificationChallenge as any).findFirst = async () => {
      throw new Prisma.PrismaClientKnownRequestError(
        'The table `public.PhoneVerificationChallenge` does not exist in the current database.',
        {
          code: 'P2021',
          clientVersion: 'test',
          meta: { modelName: 'PhoneVerificationChallenge', table: 'public.PhoneVerificationChallenge' },
        },
      );
    };

    const statusResponse = await app.inject({
      method: 'GET',
      url: '/api/auth/security',
      headers: authHeader(app, { id: fixture.userId, email: fixture.email }),
    });

    assert.equal(statusResponse.statusCode, 200);
    const statusBody = statusResponse.json();
    assert.equal(statusBody.email, fixture.email);
    assert.equal(statusBody.phoneVerificationPending, false);
    assert.equal(statusBody.phoneVerificationStatus, 'UNVERIFIED');
    assert.equal(statusBody.phoneVerificationExpiresAt, null);
  } finally {
    (prisma.phoneVerificationChallenge as any).findFirst = originalFindFirst;
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('auth phone verification confirm validates the code and marks the phone as verified', async () => {
  const app = await buildServer();
  const fixture = await createFixture();

  try {
    const startResponse = await app.inject({
      method: 'POST',
      url: '/api/me/phone-verification/start',
      headers: authHeader(app, { id: fixture.userId, email: fixture.email }),
      payload: {
        phone: '5491166677788',
      },
    });

    assert.equal(startResponse.statusCode, 200);

    const challenge = await prisma.phoneVerificationChallenge.findFirstOrThrow({
      where: { userId: fixture.userId, status: 'PENDING' },
      orderBy: { createdAt: 'desc' },
      select: { id: true },
    });

    await prisma.phoneVerificationChallenge.update({
      where: { id: challenge.id },
      data: { codeHash: hashOpaqueToken('123456') },
    });

    const confirmResponse = await app.inject({
      method: 'POST',
      url: '/api/me/phone-verification/confirm',
      headers: authHeader(app, { id: fixture.userId, email: fixture.email }),
      payload: {
        code: '123456',
      },
    });

    assert.equal(confirmResponse.statusCode, 200);
    const confirmBody = confirmResponse.json();
    assert.equal(confirmBody.verified, true);
    assert.equal(confirmBody.security.phoneVerified, true);
    assert.equal(confirmBody.security.phoneVerificationPending, false);
    assert.equal(confirmBody.security.phoneVerificationStatus, 'VERIFIED');

    const user = await prisma.usuario.findUniqueOrThrow({
      where: { id: fixture.userId },
      select: { phoneVerifiedAt: true },
    });
    assert.notEqual(user.phoneVerifiedAt, null);
  } finally {
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('auth phone verification resend enforces cooldown', async () => {
  const app = await buildServer();
  const fixture = await createFixture();

  try {
    const startResponse = await app.inject({
      method: 'POST',
      url: '/api/me/phone-verification/start',
      headers: authHeader(app, { id: fixture.userId, email: fixture.email }),
      payload: {
        phone: '5491111111111',
      },
    });

    assert.equal(startResponse.statusCode, 200);

    const resendResponse = await app.inject({
      method: 'POST',
      url: '/api/me/phone-verification/resend',
      headers: authHeader(app, { id: fixture.userId, email: fixture.email }),
      payload: {},
    });

    assert.equal(resendResponse.statusCode, 429);
    assert.match(resendResponse.json().message, /Esperá|Todavía no podés pedir/i);
  } finally {
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('auth phone verification blocks after too many invalid attempts', async () => {
  const app = await buildServer();
  const fixture = await createFixture();

  try {
    const startResponse = await app.inject({
      method: 'POST',
      url: '/api/me/phone-verification/start',
      headers: authHeader(app, { id: fixture.userId, email: fixture.email }),
      payload: {
        phone: '5491199999999',
      },
    });

    assert.equal(startResponse.statusCode, 200);

    for (let index = 0; index < 4; index += 1) {
      const response = await app.inject({
        method: 'POST',
        url: '/api/me/phone-verification/confirm',
        headers: authHeader(app, { id: fixture.userId, email: fixture.email }),
        payload: {
          code: '000000',
        },
      });

      assert.equal(response.statusCode, 400);
    }

    const blockedResponse = await app.inject({
      method: 'POST',
      url: '/api/me/phone-verification/confirm',
      headers: authHeader(app, { id: fixture.userId, email: fixture.email }),
      payload: {
        code: '000000',
      },
    });

    assert.equal(blockedResponse.statusCode, 429);
    assert.equal(blockedResponse.json().security.phoneVerificationStatus, 'BLOCKED');

    const challenge = await prisma.phoneVerificationChallenge.findFirstOrThrow({
      where: { userId: fixture.userId },
      orderBy: { createdAt: 'desc' },
      select: { status: true, attempts: true },
    });
    assert.equal(challenge.status, 'BLOCKED');
    assert.equal(challenge.attempts, 5);
  } finally {
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('auth phone verification start with a new phone cancels the previous pending challenge', async () => {
  const app = await buildServer();
  const fixture = await createFixture();

  try {
    const firstStart = await app.inject({
      method: 'POST',
      url: '/api/me/phone-verification/start',
      headers: authHeader(app, { id: fixture.userId, email: fixture.email }),
      payload: {
        phone: '5491100000001',
      },
    });

    assert.equal(firstStart.statusCode, 200);

    const secondStart = await app.inject({
      method: 'POST',
      url: '/api/me/phone-verification/start',
      headers: authHeader(app, { id: fixture.userId, email: fixture.email }),
      payload: {
        phone: '5491100000002',
      },
    });

    assert.equal(secondStart.statusCode, 200);
    assert.equal(secondStart.json().phone, '5491100000002');

    const challenges = await prisma.phoneVerificationChallenge.findMany({
      where: { userId: fixture.userId },
      orderBy: { createdAt: 'asc' },
      select: { phoneE164: true, status: true },
    });

    assert.equal(challenges.length, 2);
    assert.equal(challenges[0].phoneE164, '5491100000001');
    assert.equal(challenges[0].status, 'CANCELLED');
    assert.equal(challenges[1].phoneE164, '5491100000002');
    assert.equal(challenges[1].status, 'PENDING');
  } finally {
    await cleanupFixture(fixture);
    await app.close();
  }
});