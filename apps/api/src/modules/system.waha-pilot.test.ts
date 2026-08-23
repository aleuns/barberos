import assert from 'node:assert/strict';
import test from 'node:test';
import bcrypt from 'bcryptjs';
import { buildServer } from '../server';
import { prisma } from '../lib/prisma';
import { env } from '../lib/env';

type Fixture = {
  superadminId: string;
  superadminEmail: string;
  ownerId: string;
  ownerEmail: string;
};

const previousEncryptionKey = env.SYSTEM_SECRET_ENCRYPTION_KEY;
env.SYSTEM_SECRET_ENCRYPTION_KEY = previousEncryptionKey ?? 'test-system-waha-pilot-encryption-key-123456';

const SESSION_PREFIX = 'sesion-waha-pilot-route-test-';

async function createFixture(): Promise<Fixture> {
  const suffix = `system-waha-pilot-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const passwordHash = await bcrypt.hash('Segura1234!Aa', 10);

  const [superadmin, owner] = await Promise.all([
    prisma.usuario.create({
      data: {
        nombre: 'Super',
        apellido: 'Admin',
        email: `superadmin-${suffix}@example.com`,
        passwordHash,
        platformRole: 'SUPERADMIN',
        twoFactorEnabled: true,
      },
    }),
    prisma.usuario.create({
      data: {
        nombre: 'Owner',
        apellido: 'System',
        email: `owner-${suffix}@example.com`,
        passwordHash,
      },
    }),
  ]);

  return {
    superadminId: superadmin.id,
    superadminEmail: superadmin.email,
    ownerId: owner.id,
    ownerEmail: owner.email,
  };
}

async function cleanupFixture(fixture: Fixture) {
  await prisma.technicalAuditLog.deleteMany({
    where: { actorUserId: { in: [fixture.superadminId, fixture.ownerId] } },
  });
  await prisma.whatsAppChannel.deleteMany({
    where: {
      wahaSessionId: { startsWith: SESSION_PREFIX },
    },
  });
  await prisma.usuario.deleteMany({ where: { id: { in: [fixture.superadminId, fixture.ownerId] } } });
}

function authHeader(app: Awaited<ReturnType<typeof buildServer>>, input: { id: string; email: string; platformRole?: 'USER' | 'SUPERADMIN' }) {
  const token = app.jwt.sign({
    sub: input.id,
    email: input.email,
    platformRole: input.platformRole ?? 'USER',
  });

  return { authorization: `Bearer ${token}` };
}

test.after(async () => {
  env.SYSTEM_SECRET_ENCRYPTION_KEY = previousEncryptionKey;
  await prisma.$disconnect();
});

test('POST /api/system/communications/whatsapp/channels/waha requiere auth (401 sin token)', async () => {
  const app = await buildServer();

  try {
    const response = await app.inject({
      method: 'POST',
      url: '/api/system/communications/whatsapp/channels/waha',
      payload: { wahaSessionId: `${SESSION_PREFIX}sin-token` },
    });

    assert.equal(response.statusCode, 401);
  } finally {
    await app.close();
  }
});

test('POST /api/system/communications/whatsapp/channels/waha es solo SUPERADMIN (403 para owner)', async () => {
  const app = await buildServer();
  const fixture = await createFixture();

  try {
    const response = await app.inject({
      method: 'POST',
      url: '/api/system/communications/whatsapp/channels/waha',
      headers: authHeader(app, {
        id: fixture.ownerId,
        email: fixture.ownerEmail,
      }),
      payload: { wahaSessionId: `${SESSION_PREFIX}owner` },
    });

    assert.equal(response.statusCode, 403);
  } finally {
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('POST /api/system/communications/whatsapp/channels/waha devuelve 400 sin wahaSessionId', async () => {
  const app = await buildServer();
  const fixture = await createFixture();

  try {
    const response = await app.inject({
      method: 'POST',
      url: '/api/system/communications/whatsapp/channels/waha',
      headers: authHeader(app, {
        id: fixture.superadminId,
        email: fixture.superadminEmail,
        platformRole: 'SUPERADMIN',
      }),
      payload: {},
    });

    assert.equal(response.statusCode, 400);
    const body = response.json();
    assert.equal(body.ok, false);
    assert.equal(body.code, 'WAHA_CHANNEL_SESSION_ID_REQUIRED');
  } finally {
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('POST /api/system/communications/whatsapp/channels/waha devuelve 400 con wahaSessionId vacío', async () => {
  const app = await buildServer();
  const fixture = await createFixture();

  try {
    const response = await app.inject({
      method: 'POST',
      url: '/api/system/communications/whatsapp/channels/waha',
      headers: authHeader(app, {
        id: fixture.superadminId,
        email: fixture.superadminEmail,
        platformRole: 'SUPERADMIN',
      }),
      payload: { wahaSessionId: '   ' },
    });

    assert.equal(response.statusCode, 400);
    const body = response.json();
    assert.equal(body.ok, false);
    assert.equal(body.code, 'WAHA_CHANNEL_SESSION_ID_REQUIRED');
  } finally {
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('POST /api/system/communications/whatsapp/channels/waha devuelve 400 para wahaSessionId duplicado', async () => {
  const app = await buildServer();
  const fixture = await createFixture();
  const sessionId = `${SESSION_PREFIX}duplicado-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

  await prisma.whatsAppChannel.create({
    data: {
      ownerType: 'ACCOUNT',
      useCase: 'TENANT_BOOKING',
      provider: 'WAHA',
      status: 'NO_CONECTADO',
      wahaSessionId: sessionId,
    },
  });

  try {
    const response = await app.inject({
      method: 'POST',
      url: '/api/system/communications/whatsapp/channels/waha',
      headers: authHeader(app, {
        id: fixture.superadminId,
        email: fixture.superadminEmail,
        platformRole: 'SUPERADMIN',
      }),
      payload: { wahaSessionId: sessionId },
    });

    assert.equal(response.statusCode, 400);
    const body = response.json();
    assert.equal(body.ok, false);
    assert.equal(body.code, 'WAHA_CHANNEL_DUPLICATE_SESSION_ID');
  } finally {
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('POST /api/system/communications/whatsapp/channels/waha crea canal WAHA enmascarado y lo persiste con audit', async () => {
  const app = await buildServer();
  const fixture = await createFixture();
  const sessionId = `${SESSION_PREFIX}valida-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

  try {
    const response = await app.inject({
      method: 'POST',
      url: '/api/system/communications/whatsapp/channels/waha',
      headers: authHeader(app, {
        id: fixture.superadminId,
        email: fixture.superadminEmail,
        platformRole: 'SUPERADMIN',
      }),
      payload: {
        wahaSessionId: sessionId,
        displayPhoneNumber: '+54 9 291 4444509',
      },
    });

    assert.equal(response.statusCode, 201);
    const body = response.json();
    assert.equal(body.ok, true);
    assert.equal(typeof body.channel.id, 'string');
    assert.equal(body.channel.provider, 'WAHA');
    assert.equal(body.channel.status, 'NO_CONECTADO');
    assert.equal(body.channel.ownerType, 'ACCOUNT');
    assert.equal(body.channel.useCase, 'TENANT_BOOKING');
    assert.equal(body.channel.phoneNumberIdMasked, null);
    assert.equal(body.channel.wabaIdMasked, null);
    assert.equal(body.channel.displayPhoneNumber, '+54 9 291 4444509');
    assert.equal(body.channel.hasStoredAccessToken, false);
    assert.equal(body.channel.usesLegacyFallback, false);

    const persisted = await prisma.whatsAppChannel.findFirst({
      where: { wahaSessionId: sessionId },
    });
    assert.ok(persisted, 'debería existir el canal persistido');
    assert.equal(persisted?.provider, 'WAHA');
    assert.equal(persisted?.status, 'NO_CONECTADO');
    assert.equal(persisted?.ownerType, 'ACCOUNT');
    assert.equal(persisted?.phoneNumberId, null);
    assert.equal(persisted?.wahaSessionId, sessionId);

    const audit = await prisma.technicalAuditLog.findFirst({
      where: { actorUserId: fixture.superadminId, action: 'WAHA_CHANNEL_CREATED' },
    });
    assert.ok(audit, 'debería existir audit log WAHA_CHANNEL_CREATED');
    assert.equal(audit?.entityType, 'WhatsAppChannel');
    assert.equal(audit?.entityId, persisted?.id);
  } finally {
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('POST /api/system/communications/whatsapp/channels/waha acepta ownerType PLATFORM y useCase explícito', async () => {
  const app = await buildServer();
  const fixture = await createFixture();
  const sessionId = `${SESSION_PREFIX}plataforma-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

  try {
    const response = await app.inject({
      method: 'POST',
      url: '/api/system/communications/whatsapp/channels/waha',
      headers: authHeader(app, {
        id: fixture.superadminId,
        email: fixture.superadminEmail,
        platformRole: 'SUPERADMIN',
      }),
      payload: {
        wahaSessionId: sessionId,
        ownerType: 'PLATFORM',
        useCase: 'PLATFORM_COMMERCIAL',
      },
    });

    assert.equal(response.statusCode, 201);
    const body = response.json();
    assert.equal(body.ok, true);
    assert.equal(body.channel.ownerType, 'PLATFORM');
    assert.equal(body.channel.useCase, 'PLATFORM_COMMERCIAL');

    const persisted = await prisma.whatsAppChannel.findFirst({
      where: { wahaSessionId: sessionId },
    });
    assert.equal(persisted?.ownerType, 'PLATFORM');
    assert.equal(persisted?.useCase, 'PLATFORM_COMMERCIAL');
  } finally {
    await cleanupFixture(fixture);
    await app.close();
  }
});
