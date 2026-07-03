import assert from 'node:assert/strict';
import test from 'node:test';
import bcrypt from 'bcryptjs';
import { buildServer } from '../server';
import { prisma } from '../lib/prisma';
import { removeUpload } from '../lib/uploads';
import { getLandingAssistantPlatformConfig, landingAssistantConfigSettingKey } from '../services/landing-assistant-config.service';

type Fixture = {
  superadminId: string;
  superadminEmail: string;
  userId: string;
  userEmail: string;
  ownerId: string;
  ownerEmail: string;
  accountId: string;
  barberiaId: string;
};

async function createFixture(): Promise<Fixture> {
  const suffix = `landing-assistant-assets-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const passwordHash = await bcrypt.hash('Segura1234!Aa', 10);

  const [superadmin, user, owner] = await Promise.all([
    prisma.usuario.create({
      data: {
        nombre: 'Super',
        apellido: suffix,
        email: `superadmin-${suffix}@example.com`,
        passwordHash,
      },
    }),
    prisma.usuario.create({
      data: {
        nombre: 'User',
        apellido: suffix,
        email: `user-${suffix}@example.com`,
        passwordHash,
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
          externalReference: `subscription-${suffix}`,
        },
      },
    },
  });

  const barberia = await prisma.barberia.create({
    data: {
      cuentaId: account.id,
      nombre: `Barberia ${suffix}`,
      pais: 'Argentina',
      activa: true,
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
      usuarioId: owner.id,
      barberiaId: barberia.id,
      rol: 'OWNER',
    },
  });

  return {
    superadminId: superadmin.id,
    superadminEmail: superadmin.email,
    userId: user.id,
    userEmail: user.email,
    ownerId: owner.id,
    ownerEmail: owner.email,
    accountId: account.id,
    barberiaId: barberia.id,
  };
}

async function cleanupFixture(fixture: Fixture) {
  const currentConfig = await getLandingAssistantPlatformConfig();
  await Promise.all(Object.values(currentConfig.assets).map((value) => removeUpload(value)));
  await prisma.systemSetting.deleteMany({ where: { key: landingAssistantConfigSettingKey, environment: 'global' } });
  await prisma.usuarioBarberia.deleteMany({ where: { barberiaId: fixture.barberiaId } });
  await prisma.sucursal.deleteMany({ where: { barberiaId: fixture.barberiaId } });
  await prisma.landingConfig.deleteMany({ where: { barberiaId: fixture.barberiaId } });
  await prisma.barberia.deleteMany({ where: { id: fixture.barberiaId } });
  await prisma.accountSubscription.deleteMany({ where: { accountId: fixture.accountId } });
  await prisma.cuenta.deleteMany({ where: { id: fixture.accountId } });
  await prisma.usuario.deleteMany({ where: { id: { in: [fixture.superadminId, fixture.userId, fixture.ownerId] } } });
}

function authHeader(app: Awaited<ReturnType<typeof buildServer>>, input: { id: string; email: string; platformRole?: 'USER' | 'SUPERADMIN' }) {
  const token = app.jwt.sign({
    sub: input.id,
    email: input.email,
    platformRole: input.platformRole ?? 'USER',
  });

  return { authorization: `Bearer ${token}` };
}

function buildMultipartPayload(input: { fileName: string; contentType: string; content: Buffer }) {
  const boundary = `----copilot-${Date.now()}-${Math.random().toString(16).slice(2)}`;
  const header = Buffer.from(
    `--${boundary}\r\nContent-Disposition: form-data; name="photo"; filename="${input.fileName}"\r\nContent-Type: ${input.contentType}\r\n\r\n`,
    'utf8',
  );
  const footer = Buffer.from(`\r\n--${boundary}--\r\n`, 'utf8');

  return {
    payload: Buffer.concat([header, input.content, footer]),
    headers: {
      'content-type': `multipart/form-data; boundary=${boundary}`,
    },
  };
}

test('superadmin puede subir asset global del asistente y actualiza la configuración', async () => {
  const app = await buildServer();
  const fixture = await createFixture();

  try {
    const multipart = buildMultipartPayload({
      fileName: 'greeting.gif',
      contentType: 'image/gif',
      content: Buffer.from('GIF89a'),
    });

    const response = await app.inject({
      method: 'POST',
      url: '/api/system/landing-assistant/assets/GREETING',
      headers: {
        ...authHeader(app, { id: fixture.superadminId, email: fixture.superadminEmail, platformRole: 'SUPERADMIN' }),
        ...multipart.headers,
      },
      payload: multipart.payload,
    });

    assert.equal(response.statusCode, 201);
    const body = response.json() as { imageUrl: string; config: { assets: Record<string, string | null> } };
    assert.match(body.imageUrl, /^\/uploads\/system\/landing-assistant\/GREETING-/);
    assert.equal(body.config.assets.GREETING, body.imageUrl);

    const savedConfig = await getLandingAssistantPlatformConfig();
    assert.equal(savedConfig.assets.GREETING, body.imageUrl);
  } finally {
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('usuario no superadmin no puede subir asset global del asistente', async () => {
  const app = await buildServer();
  const fixture = await createFixture();

  try {
    const multipart = buildMultipartPayload({
      fileName: 'greeting.gif',
      contentType: 'image/gif',
      content: Buffer.from('GIF89a'),
    });

    const response = await app.inject({
      method: 'POST',
      url: '/api/system/landing-assistant/assets/GREETING',
      headers: {
        ...authHeader(app, { id: fixture.userId, email: fixture.userEmail, platformRole: 'USER' }),
        ...multipart.headers,
      },
      payload: multipart.payload,
    });

    assert.equal(response.statusCode, 403);
  } finally {
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('rechaza tipo inválido para asset global del asistente', async () => {
  const app = await buildServer();
  const fixture = await createFixture();

  try {
    const multipart = buildMultipartPayload({
      fileName: 'greeting.svg',
      contentType: 'image/svg+xml',
      content: Buffer.from('<svg></svg>'),
    });

    const response = await app.inject({
      method: 'POST',
      url: '/api/system/landing-assistant/assets/GREETING',
      headers: {
        ...authHeader(app, { id: fixture.superadminId, email: fixture.superadminEmail, platformRole: 'SUPERADMIN' }),
        ...multipart.headers,
      },
      payload: multipart.payload,
    });

    assert.equal(response.statusCode, 400);
    const savedConfig = await getLandingAssistantPlatformConfig();
    assert.equal(savedConfig.assets.GREETING, null);
  } finally {
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('rechaza archivo demasiado grande para asset global del asistente', async () => {
  const app = await buildServer();
  const fixture = await createFixture();

  try {
    const multipart = buildMultipartPayload({
      fileName: 'big.gif',
      contentType: 'image/gif',
      content: Buffer.alloc(Math.floor(3.2 * 1024 * 1024) + 1, 'a'),
    });

    const response = await app.inject({
      method: 'POST',
      url: '/api/system/landing-assistant/assets/GREETING',
      headers: {
        ...authHeader(app, { id: fixture.superadminId, email: fixture.superadminEmail, platformRole: 'SUPERADMIN' }),
        ...multipart.headers,
      },
      payload: multipart.payload,
    });

    assert.ok(response.statusCode >= 400);
    const savedConfig = await getLandingAssistantPlatformConfig();
    assert.equal(savedConfig.assets.GREETING, null);
  } finally {
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('subir asset global no modifica configuración de barberías', async () => {
  const app = await buildServer();
  const fixture = await createFixture();

  try {
    const beforeCount = await prisma.landingConfig.count({ where: { barberiaId: fixture.barberiaId } });
    assert.equal(beforeCount, 0);

    const multipart = buildMultipartPayload({
      fileName: 'resting.webp',
      contentType: 'image/webp',
      content: Buffer.from('RIFFxxxxWEBP', 'utf8'),
    });

    const response = await app.inject({
      method: 'POST',
      url: '/api/system/landing-assistant/assets/RESTING',
      headers: {
        ...authHeader(app, { id: fixture.superadminId, email: fixture.superadminEmail, platformRole: 'SUPERADMIN' }),
        ...multipart.headers,
      },
      payload: multipart.payload,
    });

    assert.equal(response.statusCode, 201);
    const afterCount = await prisma.landingConfig.count({ where: { barberiaId: fixture.barberiaId } });
    assert.equal(afterCount, 0);
  } finally {
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('al quitar asset global vuelve a fallback y deja la URL en null', async () => {
  const app = await buildServer();
  const fixture = await createFixture();

  try {
    const multipart = buildMultipartPayload({
      fileName: 'success.png',
      contentType: 'image/png',
      content: Buffer.from('png-data', 'utf8'),
    });

    const uploadResponse = await app.inject({
      method: 'POST',
      url: '/api/system/landing-assistant/assets/SUCCESS',
      headers: {
        ...authHeader(app, { id: fixture.superadminId, email: fixture.superadminEmail, platformRole: 'SUPERADMIN' }),
        ...multipart.headers,
      },
      payload: multipart.payload,
    });

    assert.equal(uploadResponse.statusCode, 201);

    const removeResponse = await app.inject({
      method: 'DELETE',
      url: '/api/system/landing-assistant/assets/SUCCESS',
      headers: authHeader(app, { id: fixture.superadminId, email: fixture.superadminEmail, platformRole: 'SUPERADMIN' }),
    });

    assert.equal(removeResponse.statusCode, 200);
    const body = removeResponse.json() as { config: { assets: Record<string, string | null> } };
    assert.equal(body.config.assets.SUCCESS, null);

    const savedConfig = await getLandingAssistantPlatformConfig();
    assert.equal(savedConfig.assets.SUCCESS, null);
  } finally {
    await cleanupFixture(fixture);
    await app.close();
  }
});