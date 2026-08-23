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

const originalWahaApiUrl = env.WAHA_API_URL;
const originalWahaApiKey = env.WAHA_API_KEY;
const originalFetch = globalThis.fetch;

const previousEncryptionKey = env.SYSTEM_SECRET_ENCRYPTION_KEY;
env.SYSTEM_SECRET_ENCRYPTION_KEY = previousEncryptionKey ?? 'test-system-waha-session-encryption-key-123456';

async function createFixture(): Promise<Fixture> {
  const suffix = `system-waha-session-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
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
      OR: [
        { id: { startsWith: 'waha-session-test-' } },
        { wahaSessionId: { startsWith: 'sesion-waha-session-test-' } },
      ],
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

function restoreWahaEnv() {
  env.WAHA_API_URL = originalWahaApiUrl;
  env.WAHA_API_KEY = originalWahaApiKey;
  globalThis.fetch = originalFetch;
}

test.after(async () => {
  restoreWahaEnv();
  env.SYSTEM_SECRET_ENCRYPTION_KEY = previousEncryptionKey;
  await prisma.$disconnect();
});

test('POST /api/system/communications/whatsapp/channels/:channelId/waha/start requiere auth (401 sin token)', async () => {
  const app = await buildServer();

  try {
    const response = await app.inject({
      method: 'POST',
      url: '/api/system/communications/whatsapp/channels/ch-unknown/waha/start',
    });

    assert.equal(response.statusCode, 401);
  } finally {
    await app.close();
  }
});

test('POST /api/system/communications/whatsapp/channels/:channelId/waha/start es solo SUPERADMIN (403 para owner)', async () => {
  const app = await buildServer();
  const fixture = await createFixture();

  try {
    const response = await app.inject({
      method: 'POST',
      url: '/api/system/communications/whatsapp/channels/ch-unknown/waha/start',
      headers: authHeader(app, {
        id: fixture.ownerId,
        email: fixture.ownerEmail,
      }),
    });

    assert.equal(response.statusCode, 403);
  } finally {
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('POST /api/system/communications/whatsapp/channels/:channelId/waha/start devuelve 404 para canal inexistente', async () => {
  const app = await buildServer();
  const fixture = await createFixture();
  env.WAHA_API_URL = 'http://waha.local:3000';

  try {
    const response = await app.inject({
      method: 'POST',
      url: '/api/system/communications/whatsapp/channels/ch-inexistente/waha/start',
      headers: authHeader(app, {
        id: fixture.superadminId,
        email: fixture.superadminEmail,
        platformRole: 'SUPERADMIN',
      }),
    });

    assert.equal(response.statusCode, 404);
    assert.equal(response.json().code, 'WHATSAPP_CHANNEL_NOT_FOUND');
  } finally {
    restoreWahaEnv();
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('POST /api/system/communications/whatsapp/channels/:channelId/waha/start devuelve 503 sin configuración WAHA', async () => {
  const app = await buildServer();
  const fixture = await createFixture();
  env.WAHA_API_URL = undefined;
  env.WAHA_API_KEY = undefined;

  try {
    const response = await app.inject({
      method: 'POST',
      url: '/api/system/communications/whatsapp/channels/ch-unknown/waha/start',
      headers: authHeader(app, {
        id: fixture.superadminId,
        email: fixture.superadminEmail,
        platformRole: 'SUPERADMIN',
      }),
    });

    assert.equal(response.statusCode, 503);
    assert.equal(response.json().code, 'WAHA_MISSING_CONFIGURATION');
  } finally {
    restoreWahaEnv();
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('POST /api/system/communications/whatsapp/channels/:channelId/waha/start devuelve 400 para canal no-WAHA', async () => {
  const app = await buildServer();
  const fixture = await createFixture();
  env.WAHA_API_URL = 'http://waha.local:3000';

  const channel = await prisma.whatsAppChannel.create({
    data: {
      id: `waha-session-test-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      ownerType: 'ACCOUNT',
      useCase: 'TENANT_BOOKING',
      provider: 'META_CLOUD',
      status: 'CONECTADO',
    },
  });

  try {
    const response = await app.inject({
      method: 'POST',
      url: `/api/system/communications/whatsapp/channels/${channel.id}/waha/start`,
      headers: authHeader(app, {
        id: fixture.superadminId,
        email: fixture.superadminEmail,
        platformRole: 'SUPERADMIN',
      }),
    });

    assert.equal(response.statusCode, 400);
    assert.equal(response.json().code, 'WHATSAPP_CHANNEL_WRONG_PROVIDER');
  } finally {
    restoreWahaEnv();
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('POST /api/system/communications/whatsapp/channels/:channelId/waha/start inicia sesión y persiste estado WORKING', async () => {
  const app = await buildServer();
  const fixture = await createFixture();
  env.WAHA_API_URL = 'http://waha.local:3000';
  env.WAHA_API_KEY = 'test-waha-session-key';

  const channel = await prisma.whatsAppChannel.create({
    data: {
      id: `waha-session-test-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      ownerType: 'ACCOUNT',
      useCase: 'TENANT_BOOKING',
      provider: 'WAHA',
      status: 'NO_CONECTADO',
      wahaSessionId: `sesion-waha-session-test-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    },
  });

  globalThis.fetch = (async () => new Response(JSON.stringify({ status: 'WORKING', id: 'inst-waha-1' }), {
    status: 200,
    headers: { 'content-type': 'application/json' },
  })) as typeof fetch;

  try {
    const response = await app.inject({
      method: 'POST',
      url: `/api/system/communications/whatsapp/channels/${channel.id}/waha/start`,
      headers: authHeader(app, {
        id: fixture.superadminId,
        email: fixture.superadminEmail,
        platformRole: 'SUPERADMIN',
      }),
    });

    assert.equal(response.statusCode, 200);
    const body = response.json();
    assert.equal(body.ok, true);
    assert.equal(body.channel.status, 'CONECTADO');
    assert.equal(body.session.state, 'WORKING');
    assert.equal(body.session.instanceId, 'inst-waha-1');

    const persisted = await prisma.whatsAppChannel.findUnique({ where: { id: channel.id } });
    assert.equal(persisted?.status, 'CONECTADO');
    assert.equal(persisted?.wahaSessionState, 'WORKING');
    assert.equal(persisted?.wahaInstanceId, 'inst-waha-1');
    assert.ok(persisted?.connectedAt);

    const audit = await prisma.technicalAuditLog.findFirst({
      where: { actorUserId: fixture.superadminId, action: 'WAHA_SESSION_STARTED' },
    });
    assert.ok(audit, 'debería existir audit log WAHA_SESSION_STARTED');
  } finally {
    restoreWahaEnv();
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('GET /api/system/communications/whatsapp/channels/:channelId/waha/qr devuelve el QR como data URL', async () => {
  const app = await buildServer();
  const fixture = await createFixture();
  env.WAHA_API_URL = 'http://waha.local:3000';

  const channel = await prisma.whatsAppChannel.create({
    data: {
      id: `waha-session-test-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      ownerType: 'ACCOUNT',
      useCase: 'TENANT_BOOKING',
      provider: 'WAHA',
      status: 'NO_CONECTADO',
      wahaSessionId: `sesion-waha-session-test-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    },
  });

  globalThis.fetch = (async () => new Response(JSON.stringify({ qr: 'data:image/png;base64,QUJD' }), {
    status: 200,
    headers: { 'content-type': 'application/json' },
  })) as typeof fetch;

  try {
    const response = await app.inject({
      method: 'GET',
      url: `/api/system/communications/whatsapp/channels/${channel.id}/waha/qr`,
      headers: authHeader(app, {
        id: fixture.superadminId,
        email: fixture.superadminEmail,
        platformRole: 'SUPERADMIN',
      }),
    });

    assert.equal(response.statusCode, 200);
    const body = response.json();
    assert.equal(body.ok, true);
    assert.equal(body.qrDataUrl, 'data:image/png;base64,QUJD');
    assert.equal(body.session, channel.wahaSessionId);

    const persisted = await prisma.whatsAppChannel.findUnique({ where: { id: channel.id } });
    assert.equal(persisted?.wahaSessionState, null, 'el QR no debe persistirse en DB');
  } finally {
    restoreWahaEnv();
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('GET /api/system/communications/whatsapp/channels/:channelId/waha/status devuelve estado normalizado', async () => {
  const app = await buildServer();
  const fixture = await createFixture();
  env.WAHA_API_URL = 'http://waha.local:3000';

  const channel = await prisma.whatsAppChannel.create({
    data: {
      id: `waha-session-test-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      ownerType: 'ACCOUNT',
      useCase: 'TENANT_BOOKING',
      provider: 'WAHA',
      status: 'CONECTADO',
      wahaSessionId: `sesion-waha-session-test-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    },
  });

  globalThis.fetch = (async () => new Response(JSON.stringify({ id: 'inst-waha-1', status: 'WORKING', me: { id: '5491112345678', name: 'Barber' } }), {
    status: 200,
    headers: { 'content-type': 'application/json' },
  })) as typeof fetch;

  try {
    const response = await app.inject({
      method: 'GET',
      url: `/api/system/communications/whatsapp/channels/${channel.id}/waha/status`,
      headers: authHeader(app, {
        id: fixture.superadminId,
        email: fixture.superadminEmail,
        platformRole: 'SUPERADMIN',
      }),
    });

    assert.equal(response.statusCode, 200);
    const body = response.json();
    assert.equal(body.ok, true);
    assert.equal(body.status, 'WORKING');
    assert.equal(body.instanceId, 'inst-waha-1');
    assert.equal(body.phone, '5491112345678');
    assert.deepEqual(body.me, { id: '5491112345678', name: 'Barber' });
  } finally {
    restoreWahaEnv();
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('POST /api/system/communications/whatsapp/channels/:channelId/waha/stop detiene sesión y actualiza canal a DESCONECTADO', async () => {
  const app = await buildServer();
  const fixture = await createFixture();
  env.WAHA_API_URL = 'http://waha.local:3000';

  const channel = await prisma.whatsAppChannel.create({
    data: {
      id: `waha-session-test-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      ownerType: 'ACCOUNT',
      useCase: 'TENANT_BOOKING',
      provider: 'WAHA',
      status: 'CONECTADO',
      connectedAt: new Date(),
      wahaSessionId: `sesion-waha-session-test-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    },
  });

  globalThis.fetch = (async () => new Response('ok', { status: 200 })) as typeof fetch;

  try {
    const response = await app.inject({
      method: 'POST',
      url: `/api/system/communications/whatsapp/channels/${channel.id}/waha/stop`,
      headers: authHeader(app, {
        id: fixture.superadminId,
        email: fixture.superadminEmail,
        platformRole: 'SUPERADMIN',
      }),
    });

    assert.equal(response.statusCode, 200);
    const body = response.json();
    assert.equal(body.ok, true);
    assert.equal(body.channel.status, 'DESCONECTADO');
    assert.equal(body.session.state, 'STOPPED');

    const persisted = await prisma.whatsAppChannel.findUnique({ where: { id: channel.id } });
    assert.equal(persisted?.status, 'DESCONECTADO');
    assert.equal(persisted?.wahaSessionState, 'STOPPED');
    assert.ok(persisted?.disconnectedAt);

    const audit = await prisma.technicalAuditLog.findFirst({
      where: { actorUserId: fixture.superadminId, action: 'WAHA_SESSION_STOPPED' },
    });
    assert.ok(audit, 'debería existir audit log WAHA_SESSION_STOPPED');
  } finally {
    restoreWahaEnv();
    await cleanupFixture(fixture);
    await app.close();
  }
});
