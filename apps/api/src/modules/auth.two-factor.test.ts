import assert from 'node:assert/strict';
import test from 'node:test';
import bcrypt from 'bcryptjs';
import { applyTestEnvOverrides } from '../scripts/test-env';

applyTestEnvOverrides();

let buildServer: typeof import('../server').buildServer;
let env: typeof import('../lib/env').env;
let prisma: typeof import('../lib/prisma').prisma;
let encryptText: typeof import('../lib/two-factor').encryptText;
let generateTotpCode: typeof import('../lib/two-factor').generateTotpCode;
let hashOpaqueToken: typeof import('../lib/two-factor').hashOpaqueToken;
let secretService: typeof import('../services/secret.service').secretService;
let systemSettingsService: typeof import('../services/system-settings.service').systemSettingsService;

type Fixture = {
  userId: string;
  email: string;
  password: string;
  barberiaId: string;
  sucursalId: string;
  accountId: string;
};

async function createFixture(): Promise<Fixture> {
  const suffix = `2fa-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const password = 'Segura1234!Aa';
  const passwordHash = await bcrypt.hash(password, 10);

  const user = await prisma.usuario.create({
    data: {
      nombre: 'Owner',
      apellido: suffix,
      email: `owner-${suffix}@example.com`,
      passwordHash,
      emailVerifiedAt: new Date(),
    },
  });

  const account = await prisma.cuenta.create({
    data: {
      ownerId: user.id,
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
      sucursales: {
        create: {
          nombre: 'Sucursal Principal',
          activa: true,
        },
      },
    },
  });

  await prisma.usuarioBarberia.create({
    data: {
      usuarioId: user.id,
      barberiaId: barberia.id,
      rol: 'OWNER',
    },
  });

  const sucursal = await prisma.sucursal.findFirstOrThrow({ where: { barberiaId: barberia.id } });

  return {
    userId: user.id,
    email: user.email,
    password,
    barberiaId: barberia.id,
    sucursalId: sucursal.id,
    accountId: account.id,
  };
}

async function cleanupFixture(fixture: Fixture) {
  await prisma.technicalAuditLog.deleteMany({ where: { actorUserId: fixture.userId } });
  await prisma.trustedDevice.deleteMany({ where: { userId: fixture.userId } });
  await prisma.authChallenge.deleteMany({ where: { userId: fixture.userId } });
  await prisma.usuarioBarberia.deleteMany({ where: { barberiaId: fixture.barberiaId } });
  await prisma.barberia.delete({ where: { id: fixture.barberiaId } });
  await prisma.accountSubscription.deleteMany({ where: { accountId: fixture.accountId } });
  await prisma.cuenta.delete({ where: { id: fixture.accountId } });
  await prisma.usuario.delete({ where: { id: fixture.userId } });
}

async function createSuperadminFixture() {
  const suffix = `superadmin-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const password = 'Segura1234!Aa';
  const passwordHash = await bcrypt.hash(password, 10);

  const user = await prisma.usuario.create({
    data: {
      nombre: 'Super',
      apellido: 'Admin',
      email: `${suffix}@example.com`,
      passwordHash,
      emailVerifiedAt: new Date(),
      platformRole: 'SUPERADMIN',
    },
  });

  return {
    userId: user.id,
    email: user.email,
    password,
  };
}

async function cleanupSuperadminFixture(fixture: { userId: string }) {
  await prisma.technicalAuditLog.deleteMany({ where: { actorUserId: fixture.userId } });
  await prisma.trustedDevice.deleteMany({ where: { userId: fixture.userId } });
  await prisma.authChallenge.deleteMany({ where: { userId: fixture.userId } });
  await prisma.usuario.delete({ where: { id: fixture.userId } });
}

async function cleanupSmtpConfig() {
  await prisma.systemSecret.deleteMany({ where: { key: { in: ['smtp.user', 'smtp.pass'] } } });
  await prisma.systemSetting.deleteMany({ where: { key: { in: ['smtp.host', 'smtp.port', 'smtp.secure', 'smtp.from', 'smtp.reply_to', 'smtp.last_error'] } } });
}

async function configureSmtpForTest(actorUserId: string) {
  await cleanupSmtpConfig();

  await systemSettingsService.setSetting({
    key: 'smtp.host',
    value: 'smtp.test.local',
    category: 'communications',
    environment: 'global',
    updatedByUserId: actorUserId,
  });
  await systemSettingsService.setSetting({
    key: 'smtp.port',
    value: '587',
    category: 'communications',
    environment: 'global',
    updatedByUserId: actorUserId,
  });
  await systemSettingsService.setSetting({
    key: 'smtp.secure',
    value: 'false',
    category: 'communications',
    environment: 'global',
    updatedByUserId: actorUserId,
  });
  await systemSettingsService.setSetting({
    key: 'smtp.from',
    value: 'Barberos Test <no-reply@example.com>',
    category: 'communications',
    environment: 'global',
    updatedByUserId: actorUserId,
  });
  await systemSettingsService.setSetting({
    key: 'smtp.reply_to',
    value: 'support@example.com',
    category: 'communications',
    environment: 'global',
    updatedByUserId: actorUserId,
  });
  await secretService.setSecret({
    key: 'smtp.user',
    value: 'tester@example.com',
    category: 'communications',
    environment: 'global',
    updatedByUserId: actorUserId,
  });
  await secretService.setSecret({
    key: 'smtp.pass',
    value: 'smtp-test-password',
    category: 'communications',
    environment: 'global',
    updatedByUserId: actorUserId,
  });
}

test.before(async () => {
  ({ buildServer } = await import('../server'));
  ({ env } = await import('../lib/env'));
  ({ prisma } = await import('../lib/prisma'));
  ({ encryptText, generateTotpCode, hashOpaqueToken } = await import('../lib/two-factor'));
  ({ secretService } = await import('../services/secret.service'));
  ({ systemSettingsService } = await import('../services/system-settings.service'));
});

test('login with email 2FA returns challenge and trusted device bypasses second factor later', async () => {
  const app = await buildServer();
  const fixture = await createFixture();
  const previousEncryptionKey = env.SYSTEM_SECRET_ENCRYPTION_KEY;
  env.SYSTEM_SECRET_ENCRYPTION_KEY = 'test-two-factor-encryption-key-123456';

  try {
    await configureSmtpForTest(fixture.userId);

    await prisma.usuario.update({
      where: { id: fixture.userId },
      data: {
        twoFactorEnabled: true,
        twoFactorMethod: 'EMAIL',
        twoFactorRecoveryCodesJson: [hashOpaqueToken('RECOVERY-ABCDE')],
        twoFactorEnabledAt: new Date(),
      },
    });

    const loginResponse = await app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: {
        email: fixture.email,
        password: fixture.password,
      },
    });

    assert.equal(loginResponse.statusCode, 200);
    const challengeBody = loginResponse.json();
    assert.equal(challengeBody.requiresTwoFactor, true);
    assert.equal(challengeBody.method, 'EMAIL');
    assert.ok(challengeBody.challengeId);

    const verifyResponse = await app.inject({
      method: 'POST',
      url: '/api/auth/2fa/verify',
      payload: {
        challengeId: challengeBody.challengeId,
        code: '000000',
        trustDevice: true,
        deviceLabel: 'MacBook de prueba',
      },
    });

    assert.equal(verifyResponse.statusCode, 400);

    const realCode = '654321';
    await prisma.authChallenge.update({
      where: { id: challengeBody.challengeId },
      data: { codeHash: hashOpaqueToken(realCode) },
    });

    const sessionResponse = await app.inject({
      method: 'POST',
      url: '/api/auth/2fa/verify',
      payload: {
        challengeId: challengeBody.challengeId,
        code: realCode,
        trustDevice: true,
        deviceLabel: 'MacBook de prueba',
      },
      headers: {
        'user-agent': 'node-test',
      },
    });

    assert.equal(sessionResponse.statusCode, 200);
    const sessionBody = sessionResponse.json();
    assert.ok(sessionBody.token);
    assert.ok(sessionBody.trustedDeviceToken);

    const bypassResponse = await app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: {
        email: fixture.email,
        password: fixture.password,
      },
      headers: {
        'x-trusted-device-token': sessionBody.trustedDeviceToken,
      },
    });

    assert.equal(bypassResponse.statusCode, 200);
    const bypassBody = bypassResponse.json();
    assert.ok(bypassBody.token);
    assert.equal(bypassBody.user.twoFactorEnabled, true);
  } finally {
    env.SYSTEM_SECRET_ENCRYPTION_KEY = previousEncryptionKey;
    await cleanupSmtpConfig();
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('totp setup from security can be confirmed and then requires authenticator code at login', async () => {
  const app = await buildServer();
  const fixture = await createFixture();
  const previousEncryptionKey = env.SYSTEM_SECRET_ENCRYPTION_KEY;
  env.SYSTEM_SECRET_ENCRYPTION_KEY = 'test-two-factor-encryption-key-123456';

  try {
    const loginResponse = await app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: {
        email: fixture.email,
        password: fixture.password,
      },
    });
    assert.equal(loginResponse.statusCode, 200);
    const loginBody = loginResponse.json();
    const token = loginBody.token as string;

    const startResponse = await app.inject({
      method: 'POST',
      url: '/api/auth/2fa/setup/totp/start',
      headers: {
        authorization: `Bearer ${token}`,
      },
    });

    assert.equal(startResponse.statusCode, 200);
    const startBody = startResponse.json();
    assert.ok(startBody.challengeId);
    assert.ok(startBody.manualEntryKey);

    const code = generateTotpCode(startBody.manualEntryKey);
    const confirmResponse = await app.inject({
      method: 'POST',
      url: '/api/auth/2fa/setup/totp/confirm',
      headers: {
        authorization: `Bearer ${token}`,
      },
      payload: {
        challengeId: startBody.challengeId,
        code,
      },
    });

    assert.equal(confirmResponse.statusCode, 200);
    const confirmBody = confirmResponse.json();
    assert.equal(confirmBody.enabled, true);
    assert.equal(confirmBody.method, 'TOTP');
    assert.equal(confirmBody.recoveryCodes.length, 8);

    const secondLoginResponse = await app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: {
        email: fixture.email,
        password: fixture.password,
      },
    });

    assert.equal(secondLoginResponse.statusCode, 200);
    const challengeBody = secondLoginResponse.json();
    assert.equal(challengeBody.requiresTwoFactor, true);
    assert.equal(challengeBody.method, 'TOTP');

    const verifyResponse = await app.inject({
      method: 'POST',
      url: '/api/auth/2fa/verify',
      payload: {
        challengeId: challengeBody.challengeId,
        code: generateTotpCode(startBody.manualEntryKey),
      },
    });

    assert.equal(verifyResponse.statusCode, 200);
    const verifiedSession = verifyResponse.json();
    assert.ok(verifiedSession.token);
    assert.equal(verifiedSession.user.twoFactorMethod, 'TOTP');
  } finally {
    env.SYSTEM_SECRET_ENCRYPTION_KEY = previousEncryptionKey;
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('superadmin without 2FA receives restricted bootstrap session until activating second factor', async () => {
  const app = await buildServer();
  const fixture = await createSuperadminFixture();
  const previousValue = env.LOCAL_DISABLE_SUPERADMIN_2FA_RESTRICTION;
  const previousEncryptionKey = env.SYSTEM_SECRET_ENCRYPTION_KEY;

  env.LOCAL_DISABLE_SUPERADMIN_2FA_RESTRICTION = false;
  env.SYSTEM_SECRET_ENCRYPTION_KEY = 'test-two-factor-encryption-key-123456';

  try {
    const loginResponse = await app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: {
        email: fixture.email,
        password: fixture.password,
      },
    });

    assert.equal(loginResponse.statusCode, 200);
    const loginBody = loginResponse.json();
    assert.ok(loginBody.token);
    assert.equal(loginBody.securitySetupRequired, true);
    assert.equal(loginBody.user.platformRole, 'SUPERADMIN');

    const blockedSystemResponse = await app.inject({
      method: 'GET',
      url: '/api/system/health',
      headers: {
        authorization: `Bearer ${loginBody.token}`,
      },
    });

    assert.equal(blockedSystemResponse.statusCode, 403);
    assert.equal(blockedSystemResponse.json().code, 'SUPERADMIN_2FA_SETUP_REQUIRED');

    const securityStatusResponse = await app.inject({
      method: 'GET',
      url: '/api/auth/security',
      headers: {
        authorization: `Bearer ${loginBody.token}`,
      },
    });

    assert.equal(securityStatusResponse.statusCode, 200);

    const startTotpResponse = await app.inject({
      method: 'POST',
      url: '/api/auth/2fa/setup/totp/start',
      headers: {
        authorization: `Bearer ${loginBody.token}`,
      },
    });

    assert.equal(startTotpResponse.statusCode, 200);
    assert.ok(startTotpResponse.json().challengeId);
  } finally {
    env.LOCAL_DISABLE_SUPERADMIN_2FA_RESTRICTION = previousValue;
    env.SYSTEM_SECRET_ENCRYPTION_KEY = previousEncryptionKey;
    await cleanupSuperadminFixture(fixture);
    await app.close();
  }
});

test('development flag can disable superadmin 2FA bootstrap restriction locally', async () => {
  const app = await buildServer();
  const fixture = await createSuperadminFixture();
  const previousValue = env.LOCAL_DISABLE_SUPERADMIN_2FA_RESTRICTION;

  env.LOCAL_DISABLE_SUPERADMIN_2FA_RESTRICTION = true;

  try {
    const loginResponse = await app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: {
        email: fixture.email,
        password: fixture.password,
      },
    });

    assert.equal(loginResponse.statusCode, 200);
    const loginBody = loginResponse.json();
    assert.ok(loginBody.token);
    assert.equal(loginBody.securitySetupRequired, false);
    assert.equal(loginBody.localSuperadminTwoFactorBypassEnabled, true);

    const systemResponse = await app.inject({
      method: 'GET',
      url: '/api/system/health',
      headers: {
        authorization: `Bearer ${loginBody.token}`,
      },
    });

    assert.equal(systemResponse.statusCode, 200);
  } finally {
    env.LOCAL_DISABLE_SUPERADMIN_2FA_RESTRICTION = previousValue;
    await cleanupSuperadminFixture(fixture);
    await app.close();
  }
});
