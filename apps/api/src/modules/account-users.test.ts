import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import test from 'node:test';
import bcrypt from 'bcryptjs';
import type { PlatformRole } from '@prisma/client';
import { buildServer } from '../server';
import { prisma } from '../lib/prisma';
import { systemSettingsService } from '../services/system-settings.service';

type Fixture = {
  primary: {
    accountId: string;
    barberiaId: string;
    sucursalId: string;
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
  };
  secondary: {
    accountId: string;
    barberiaId: string;
    ownerId: string;
    ownerEmail: string;
    sharedUserId: string;
    sharedUserEmail: string;
  };
  superadmin: {
    id: string;
    email: string;
  };
};

async function createUser(input: { nombre: string; apellido: string; email: string; passwordHash: string; platformRole?: PlatformRole }) {
  return prisma.usuario.create({
    data: {
      nombre: input.nombre,
      apellido: input.apellido,
      email: input.email,
      passwordHash: input.passwordHash,
      platformRole: input.platformRole ?? 'USER',
    },
  });
}

async function createFixture(): Promise<Fixture> {
  const suffix = `account-users-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const passwordHash = await bcrypt.hash('secret123', 10);

  const [primaryOwner, primaryAdmin, primaryBarber, primaryCashier, primaryStock, secondaryOwner, sharedUser, superadmin] = await Promise.all([
    createUser({ nombre: 'Owner', apellido: suffix, email: `owner-${suffix}@example.com`, passwordHash }),
    createUser({ nombre: 'Admin', apellido: suffix, email: `admin-${suffix}@example.com`, passwordHash }),
    createUser({ nombre: 'Barber', apellido: suffix, email: `barber-${suffix}@example.com`, passwordHash }),
    createUser({ nombre: 'Cashier', apellido: suffix, email: `cashier-${suffix}@example.com`, passwordHash }),
    createUser({ nombre: 'Stock', apellido: suffix, email: `stock-${suffix}@example.com`, passwordHash }),
    createUser({ nombre: 'OtherOwner', apellido: suffix, email: `owner-other-${suffix}@example.com`, passwordHash }),
    createUser({ nombre: 'Shared', apellido: suffix, email: `shared-${suffix}@example.com`, passwordHash }),
    createUser({ nombre: 'Super', apellido: suffix, email: `superadmin-${suffix}@example.com`, passwordHash, platformRole: 'SUPERADMIN' }),
  ]);

  const primaryAccount = await prisma.cuenta.create({
    data: {
      ownerId: primaryOwner.id,
      plan: 'MULTI_BRANCH',
      businessName: `Cuenta primaria ${suffix}`,
      countryCode: 'AR',
      slug: `cuenta-primaria-${suffix}`,
      subscription: {
        create: {
          plan: 'MULTI_BRANCH',
          countryCode: 'AR',
          status: 'ACTIVE',
          provider: 'MANUAL',
          externalReference: `ext-primary-${suffix}`,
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
          externalReference: `ext-secondary-${suffix}`,
        },
      },
    },
  });

  const [primaryBarberia, secondaryBarberia] = await Promise.all([
    prisma.barberia.create({
      data: {
        cuentaId: primaryAccount.id,
        nombre: `Barberia primaria ${suffix}`,
        pais: 'Argentina',
        sucursales: {
          create: {
            nombre: 'Sucursal primaria',
            activa: true,
          },
        },
      },
    }),
    prisma.barberia.create({
      data: {
        cuentaId: secondaryAccount.id,
        nombre: `Barberia secundaria ${suffix}`,
        pais: 'Argentina',
        sucursales: {
          create: {
            nombre: 'Sucursal secundaria',
            activa: true,
          },
        },
      },
    }),
  ]);

  await Promise.all([
    systemSettingsService.setSetting({ key: 'smtp.host', value: 'smtp.test.local', category: 'smtp', environment: 'global', updatedByUserId: primaryOwner.id }),
    systemSettingsService.setSetting({ key: 'smtp.port', value: '587', category: 'smtp', environment: 'global', updatedByUserId: primaryOwner.id }),
    systemSettingsService.setSetting({ key: 'smtp.secure', value: 'false', category: 'smtp', environment: 'global', updatedByUserId: primaryOwner.id }),
    systemSettingsService.setSetting({ key: 'smtp.from', value: 'Barberos Test <no-reply@example.com>', category: 'smtp', environment: 'global', updatedByUserId: primaryOwner.id }),
  ]);

  await prisma.usuarioBarberia.createMany({
    data: [
      { usuarioId: primaryOwner.id, barberiaId: primaryBarberia.id, rol: 'OWNER', activo: true },
      { usuarioId: primaryAdmin.id, barberiaId: primaryBarberia.id, rol: 'ADMIN', activo: true },
      { usuarioId: primaryBarber.id, barberiaId: primaryBarberia.id, rol: 'BARBERO', activo: true },
      { usuarioId: primaryCashier.id, barberiaId: primaryBarberia.id, rol: 'CAJERO', activo: true },
      { usuarioId: primaryStock.id, barberiaId: primaryBarberia.id, rol: 'STOCK', activo: true },
      { usuarioId: secondaryOwner.id, barberiaId: secondaryBarberia.id, rol: 'OWNER', activo: true },
      { usuarioId: sharedUser.id, barberiaId: secondaryBarberia.id, rol: 'CAJERO', activo: true },
    ],
  });

  const primarySucursal = await prisma.sucursal.findFirstOrThrow({
    where: { barberiaId: primaryBarberia.id },
  });

  return {
    primary: {
      accountId: primaryAccount.id,
      barberiaId: primaryBarberia.id,
      sucursalId: primarySucursal.id,
      ownerId: primaryOwner.id,
      ownerEmail: primaryOwner.email,
      adminId: primaryAdmin.id,
      adminEmail: primaryAdmin.email,
      barberId: primaryBarber.id,
      barberEmail: primaryBarber.email,
      cashierId: primaryCashier.id,
      cashierEmail: primaryCashier.email,
      stockId: primaryStock.id,
      stockEmail: primaryStock.email,
    },
    secondary: {
      accountId: secondaryAccount.id,
      barberiaId: secondaryBarberia.id,
      ownerId: secondaryOwner.id,
      ownerEmail: secondaryOwner.email,
      sharedUserId: sharedUser.id,
      sharedUserEmail: sharedUser.email,
    },
    superadmin: {
      id: superadmin.id,
      email: superadmin.email,
    },
  };
}

async function cleanupFixture(fixture: Fixture) {
  await Promise.all([
    systemSettingsService.deleteSetting('smtp.host', 'global', fixture.primary.ownerId),
    systemSettingsService.deleteSetting('smtp.port', 'global', fixture.primary.ownerId),
    systemSettingsService.deleteSetting('smtp.secure', 'global', fixture.primary.ownerId),
    systemSettingsService.deleteSetting('smtp.from', 'global', fixture.primary.ownerId),
  ]);
  await prisma.technicalAuditLog.deleteMany({
    where: {
      actorUserId: {
        in: [
          fixture.primary.ownerId,
          fixture.primary.adminId,
          fixture.primary.barberId,
          fixture.primary.cashierId,
          fixture.primary.stockId,
          fixture.secondary.ownerId,
          fixture.superadmin.id,
        ],
      },
    },
  });
  await prisma.usuarioBarberia.deleteMany({
    where: {
      barberiaId: {
        in: [fixture.primary.barberiaId, fixture.secondary.barberiaId],
      },
    },
  });
  await prisma.barberia.deleteMany({
    where: {
      id: {
        in: [fixture.primary.barberiaId, fixture.secondary.barberiaId],
      },
    },
  });
  await prisma.accountSubscription.deleteMany({
    where: {
      accountId: {
        in: [fixture.primary.accountId, fixture.secondary.accountId],
      },
    },
  });
  await prisma.cuenta.deleteMany({
    where: {
      id: {
        in: [fixture.primary.accountId, fixture.secondary.accountId],
      },
    },
  });
  await prisma.usuario.deleteMany({
    where: {
      id: {
        in: [
          fixture.primary.ownerId,
          fixture.primary.adminId,
          fixture.primary.barberId,
          fixture.primary.cashierId,
          fixture.primary.stockId,
          fixture.secondary.ownerId,
          fixture.secondary.sharedUserId,
          fixture.superadmin.id,
        ],
      },
    },
  });
}

function authHeader(app: Awaited<ReturnType<typeof buildServer>>, userId: string, email: string, barberiaId: string) {
  const token = app.jwt.sign({ sub: userId, email, barberiaId });
  return { authorization: `Bearer ${token}` };
}

test('OWNER y ADMIN listan sólo usuarios de su barbería activa', async () => {
  const app = await buildServer();
  const fixture = await createFixture();

  try {
    const [ownerResponse, adminResponse] = await Promise.all([
      app.inject({
        method: 'GET',
        url: '/api/account/users',
        headers: authHeader(app, fixture.primary.ownerId, fixture.primary.ownerEmail, fixture.primary.barberiaId),
      }),
      app.inject({
        method: 'GET',
        url: '/api/account/users',
        headers: authHeader(app, fixture.primary.adminId, fixture.primary.adminEmail, fixture.primary.barberiaId),
      }),
    ]);

    assert.equal(ownerResponse.statusCode, 200);
    assert.equal(adminResponse.statusCode, 200);

    const ownerBody = ownerResponse.json() as Array<{ email: string }>;
    const adminBody = adminResponse.json() as Array<{ email: string }>;
    assert.equal(ownerBody.length, 5);
    assert.equal(adminBody.length, 5);
    assert.ok(ownerBody.every((item) => item.email !== fixture.secondary.ownerEmail && item.email !== fixture.secondary.sharedUserEmail));
    assert.ok(adminBody.every((item) => item.email !== fixture.secondary.ownerEmail && item.email !== fixture.secondary.sharedUserEmail));
  } finally {
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('BARBERO, CAJERO y STOCK no pueden acceder al módulo de usuarios de cuenta', async () => {
  const app = await buildServer();
  const fixture = await createFixture();

  try {
    const responses = await Promise.all([
      app.inject({
        method: 'GET',
        url: '/api/account/users',
        headers: authHeader(app, fixture.primary.barberId, fixture.primary.barberEmail, fixture.primary.barberiaId),
      }),
      app.inject({
        method: 'GET',
        url: '/api/account/users',
        headers: authHeader(app, fixture.primary.cashierId, fixture.primary.cashierEmail, fixture.primary.barberiaId),
      }),
      app.inject({
        method: 'GET',
        url: '/api/account/users',
        headers: authHeader(app, fixture.primary.stockId, fixture.primary.stockEmail, fixture.primary.barberiaId),
      }),
    ]);

    for (const response of responses) {
      assert.equal(response.statusCode, 403);
    }
  } finally {
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('crear usuario nuevo genera Usuario y UsuarioBarberia en la barbería activa', async () => {
  const app = await buildServer();
  const fixture = await createFixture();
  const email = `nuevo-${Date.now()}@example.com`;

  try {
    const createResponse = await app.inject({
      method: 'POST',
      url: '/api/account/users',
      headers: authHeader(app, fixture.primary.ownerId, fixture.primary.ownerEmail, fixture.primary.barberiaId),
      payload: {
        nombre: 'Nuevo',
        apellido: 'Usuario',
        email,
        rol: 'CAJERO',
        password: 'temporal123',
      },
    });

    assert.equal(createResponse.statusCode, 201);
    const body = createResponse.json() as { linkedExistingUser: boolean; user: { id: string; rol: string } };
    assert.equal(body.linkedExistingUser, false);
    assert.equal(body.user.rol, 'CAJERO');

    const createdUser = await prisma.usuario.findFirstOrThrow({
      where: { email },
    });
    const membership = await prisma.usuarioBarberia.findUniqueOrThrow({
      where: {
        usuarioId_barberiaId: {
          usuarioId: createdUser.id,
          barberiaId: fixture.primary.barberiaId,
        },
      },
    });

    assert.equal(createdUser.platformRole, 'USER');
    assert.equal(membership.rol, 'CAJERO');
    assert.equal(membership.activo, true);
  } finally {
    await prisma.usuarioBarberia.deleteMany({ where: { barberiaId: fixture.primary.barberiaId, usuario: { email } } });
    await prisma.usuario.deleteMany({ where: { email } });
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('crear con email existente crea sólo la membership y no duplica usuarios', async () => {
  const app = await buildServer();
  const fixture = await createFixture();

  try {
    const beforeCount = await prisma.usuario.count({
      where: { email: fixture.secondary.sharedUserEmail },
    });

    const createResponse = await app.inject({
      method: 'POST',
      url: '/api/account/users',
      headers: authHeader(app, fixture.primary.ownerId, fixture.primary.ownerEmail, fixture.primary.barberiaId),
      payload: {
        nombre: 'No importa',
        apellido: 'No importa',
        email: fixture.secondary.sharedUserEmail,
        rol: 'STOCK',
      },
    });

    assert.equal(createResponse.statusCode, 201);
    const body = createResponse.json() as { linkedExistingUser: boolean; user: { id: string; rol: string } };
    assert.equal(body.linkedExistingUser, true);
    assert.equal(body.user.rol, 'STOCK');

    const afterCount = await prisma.usuario.count({
      where: { email: fixture.secondary.sharedUserEmail },
    });
    const primaryMembership = await prisma.usuarioBarberia.findUniqueOrThrow({
      where: {
        usuarioId_barberiaId: {
          usuarioId: fixture.secondary.sharedUserId,
          barberiaId: fixture.primary.barberiaId,
        },
      },
    });

    assert.equal(beforeCount, 1);
    assert.equal(afterCount, 1);
    assert.equal(primaryMembership.rol, 'STOCK');

    const duplicateResponse = await app.inject({
      method: 'POST',
      url: '/api/account/users',
      headers: authHeader(app, fixture.primary.ownerId, fixture.primary.ownerEmail, fixture.primary.barberiaId),
      payload: {
        nombre: 'No importa',
        apellido: 'No importa',
        email: fixture.secondary.sharedUserEmail,
        rol: 'STOCK',
      },
    });

    assert.equal(duplicateResponse.statusCode, 409);
  } finally {
    await prisma.usuarioBarberia.deleteMany({
      where: {
        barberiaId: fixture.primary.barberiaId,
        usuarioId: fixture.secondary.sharedUserId,
      },
    });
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('crear usuario BARBERO vincula un barbero existente por email en la barbería activa', async () => {
  const app = await buildServer();
  const fixture = await createFixture();
  const email = `linked-barber-${Date.now()}@example.com`;

  try {
    const barbero = await prisma.barbero.create({
      data: {
        barberiaId: fixture.primary.barberiaId,
        sucursalId: fixture.primary.sucursalId,
        nombre: 'Perfil',
        apellido: 'Vinculado',
        telefono: '123456789',
        email,
      },
    });

    const createResponse = await app.inject({
      method: 'POST',
      url: '/api/account/users',
      headers: authHeader(app, fixture.primary.ownerId, fixture.primary.ownerEmail, fixture.primary.barberiaId),
      payload: {
        nombre: 'Barbero',
        apellido: 'Usuario',
        email,
        rol: 'BARBERO',
        password: 'temporal123',
      },
    });

    assert.equal(createResponse.statusCode, 201);

    const body = createResponse.json() as { user: { id: string; rol: string } };
    const updatedBarbero = await prisma.barbero.findUniqueOrThrow({
      where: { id: barbero.id },
      select: { usuarioId: true },
    });

    assert.equal(body.user.rol, 'BARBERO');
    assert.equal(updatedBarbero.usuarioId, body.user.id);
  } finally {
    await prisma.barbero.deleteMany({
      where: {
        barberiaId: fixture.primary.barberiaId,
        email,
      },
    });
    await prisma.usuarioBarberia.deleteMany({
      where: {
        barberiaId: fixture.primary.barberiaId,
        usuario: { email },
      },
    });
    await prisma.usuario.deleteMany({ where: { email } });
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('no permite asociar usuarios SUPERADMIN ni enviar platformRole desde cuenta', async () => {
  const app = await buildServer();
  const fixture = await createFixture();

  try {
    const superadminResponse = await app.inject({
      method: 'POST',
      url: '/api/account/users',
      headers: authHeader(app, fixture.primary.ownerId, fixture.primary.ownerEmail, fixture.primary.barberiaId),
      payload: {
        nombre: 'Super',
        apellido: 'Admin',
        email: fixture.superadmin.email,
        rol: 'ADMIN',
      },
    });

    assert.equal(superadminResponse.statusCode, 403);

    const strictBodyResponse = await app.inject({
      method: 'POST',
      url: '/api/account/users',
      headers: authHeader(app, fixture.primary.ownerId, fixture.primary.ownerEmail, fixture.primary.barberiaId),
      payload: {
        nombre: 'Nuevo',
        apellido: 'Usuario',
        email: `strict-${Date.now()}@example.com`,
        rol: 'ADMIN',
        password: 'temporal123',
        platformRole: 'SUPERADMIN',
      },
    });

    assert.equal(strictBodyResponse.statusCode, 422);
  } finally {
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('no permite desactivar el último OWNER activo de la barbería', async () => {
  const app = await buildServer();
  const fixture = await createFixture();

  try {
    const response = await app.inject({
      method: 'PATCH',
      url: `/api/account/users/${fixture.primary.ownerId}/status`,
      headers: authHeader(app, fixture.primary.ownerId, fixture.primary.ownerEmail, fixture.primary.barberiaId),
      payload: { activo: false },
    });

    assert.equal(response.statusCode, 409);

    const membership = await prisma.usuarioBarberia.findUniqueOrThrow({
      where: {
        usuarioId_barberiaId: {
          usuarioId: fixture.primary.ownerId,
          barberiaId: fixture.primary.barberiaId,
        },
      },
    });
    assert.equal(membership.activo, true);
  } finally {
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('cambiar rol afecta sólo la membership de la barbería activa', async () => {
  const app = await buildServer();
  const fixture = await createFixture();

  try {
    await prisma.usuarioBarberia.create({
      data: {
        usuarioId: fixture.primary.adminId,
        barberiaId: fixture.secondary.barberiaId,
        rol: 'CAJERO',
        activo: true,
      },
    });

    const response = await app.inject({
      method: 'PATCH',
      url: `/api/account/users/${fixture.primary.adminId}/role`,
      headers: authHeader(app, fixture.primary.ownerId, fixture.primary.ownerEmail, fixture.primary.barberiaId),
      payload: { rol: 'STOCK' },
    });

    assert.equal(response.statusCode, 200);

    const primaryMembership = await prisma.usuarioBarberia.findUniqueOrThrow({
      where: {
        usuarioId_barberiaId: {
          usuarioId: fixture.primary.adminId,
          barberiaId: fixture.primary.barberiaId,
        },
      },
    });
    const secondaryMembership = await prisma.usuarioBarberia.findUniqueOrThrow({
      where: {
        usuarioId_barberiaId: {
          usuarioId: fixture.primary.adminId,
          barberiaId: fixture.secondary.barberiaId,
        },
      },
    });

    assert.equal(primaryMembership.rol, 'STOCK');
    assert.equal(secondaryMembership.rol, 'CAJERO');
  } finally {
    await prisma.usuarioBarberia.deleteMany({
      where: {
        usuarioId: fixture.primary.adminId,
        barberiaId: fixture.secondary.barberiaId,
      },
    });
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('reenviar activacion actualiza el estado de verificacion pendiente del usuario', async () => {
  const app = await buildServer();
  const fixture = await createFixture();

  try {
    const response = await app.inject({
      method: 'POST',
      url: `/api/account/users/${fixture.primary.adminId}/send-activation`,
      headers: authHeader(app, fixture.primary.ownerId, fixture.primary.ownerEmail, fixture.primary.barberiaId),
    });

    assert.equal(response.statusCode, 200);

    const updatedUser = await prisma.usuario.findUniqueOrThrow({
      where: { id: fixture.primary.adminId },
      select: {
        emailVerificationHash: true,
        emailVerificationSentAt: true,
        emailVerificationExpiresAt: true,
      },
    });

    assert.ok(updatedUser.emailVerificationHash);
    assert.ok(updatedUser.emailVerificationSentAt);
    assert.ok(updatedUser.emailVerificationExpiresAt);
  } finally {
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('resetear contraseña invalida la clave actual y deja setup pendiente', async () => {
  const app = await buildServer();
  const fixture = await createFixture();

  try {
    const beforeReset = await prisma.usuario.findUniqueOrThrow({
      where: { id: fixture.primary.adminId },
      select: { passwordHash: true },
    });

    const response = await app.inject({
      method: 'POST',
      url: `/api/account/users/${fixture.primary.adminId}/reset-password`,
      headers: authHeader(app, fixture.primary.ownerId, fixture.primary.ownerEmail, fixture.primary.barberiaId),
    });

    assert.equal(response.statusCode, 200);

    const updatedUser = await prisma.usuario.findUniqueOrThrow({
      where: { id: fixture.primary.adminId },
      select: {
        passwordHash: true,
        emailVerificationHash: true,
        emailVerificationSentAt: true,
      },
    });

    assert.notEqual(updatedUser.passwordHash, beforeReset.passwordHash);
    assert.equal(await bcrypt.compare('secret123', updatedUser.passwordHash), false);
    assert.ok(updatedUser.emailVerificationHash);
    assert.ok(updatedUser.emailVerificationSentAt);
  } finally {
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('completar setup de acceso define nueva contraseña y verifica el email', async () => {
  const app = await buildServer();
  const fixture = await createFixture();
  const email = `setup-${Date.now()}@example.com`;
  const rawToken = crypto.randomBytes(24).toString('hex');
  const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
  const passwordHash = await bcrypt.hash('inicial123', 10);

  try {
    const user = await prisma.usuario.create({
      data: {
        nombre: 'Setup',
        apellido: 'Pending',
        email,
        passwordHash,
        platformRole: 'USER',
        emailVerificationHash: tokenHash,
        emailVerificationSentAt: new Date(),
        emailVerificationExpiresAt: new Date(Date.now() + 1000 * 60 * 30),
      },
    });

    const response = await app.inject({
      method: 'POST',
      url: '/api/auth/access/setup/complete',
      payload: {
        token: rawToken,
        password: 'nuevaClave123',
      },
    });

    assert.equal(response.statusCode, 200);

    const updatedUser = await prisma.usuario.findUniqueOrThrow({
      where: { id: user.id },
      select: {
        passwordHash: true,
        emailVerifiedAt: true,
        emailVerificationHash: true,
        emailVerificationExpiresAt: true,
      },
    });

    assert.equal(await bcrypt.compare('nuevaClave123', updatedUser.passwordHash), true);
    assert.ok(updatedUser.emailVerifiedAt);
    assert.equal(updatedUser.emailVerificationHash, null);
    assert.equal(updatedUser.emailVerificationExpiresAt, null);
  } finally {
    await prisma.usuario.deleteMany({ where: { email } });
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('detalle de usuario permite vincular y desvincular barbero explicitamente', async () => {
  const app = await buildServer();
  const fixture = await createFixture();
  const email = `link-${Date.now()}@example.com`;
  const passwordHash = await bcrypt.hash('secret123', 10);

  try {
    const user = await prisma.usuario.create({
      data: {
        nombre: 'Link',
        apellido: 'Target',
        email,
        passwordHash,
        platformRole: 'USER',
      },
    });

    await prisma.usuarioBarberia.create({
      data: {
        usuarioId: user.id,
        barberiaId: fixture.primary.barberiaId,
        rol: 'BARBERO',
        activo: true,
      },
    });

    const barbero = await prisma.barbero.create({
      data: {
        barberiaId: fixture.primary.barberiaId,
        sucursalId: fixture.primary.sucursalId,
        nombre: 'Perfil',
        apellido: 'Manual',
        telefono: '123456789',
        email: `perfil-${Date.now()}@example.com`,
      },
    });

    const linkResponse = await app.inject({
      method: 'PATCH',
      url: `/api/account/users/${user.id}/barbero-link`,
      headers: authHeader(app, fixture.primary.ownerId, fixture.primary.ownerEmail, fixture.primary.barberiaId),
      payload: {
        barberoId: barbero.id,
      },
    });

    assert.equal(linkResponse.statusCode, 200);

    const linkedBarbero = await prisma.barbero.findUniqueOrThrow({
      where: { id: barbero.id },
      select: { usuarioId: true },
    });
    assert.equal(linkedBarbero.usuarioId, user.id);

    const unlinkResponse = await app.inject({
      method: 'PATCH',
      url: `/api/account/users/${user.id}/barbero-link`,
      headers: authHeader(app, fixture.primary.ownerId, fixture.primary.ownerEmail, fixture.primary.barberiaId),
      payload: {
        barberoId: null,
      },
    });

    assert.equal(unlinkResponse.statusCode, 200);

    const unlinkedBarbero = await prisma.barbero.findUniqueOrThrow({
      where: { id: barbero.id },
      select: { usuarioId: true },
    });
    assert.equal(unlinkedBarbero.usuarioId, null);
  } finally {
    await prisma.barbero.deleteMany({ where: { barberiaId: fixture.primary.barberiaId, email: { contains: 'perfil-' } } });
    await prisma.usuarioBarberia.deleteMany({ where: { barberiaId: fixture.primary.barberiaId, usuario: { email } } });
    await prisma.usuario.deleteMany({ where: { email } });
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('crear acceso para un barbero existente lo vincula y envia activacion', async () => {
  const app = await buildServer();
  const fixture = await createFixture();
  const email = `existing-barber-${Date.now()}@example.com`;

  try {
    const barbero = await prisma.barbero.create({
      data: {
        barberiaId: fixture.primary.barberiaId,
        sucursalId: fixture.primary.sucursalId,
        nombre: 'Existente',
        apellido: 'Acceso',
        telefono: '123456789',
        email,
      },
    });

    const response = await app.inject({
      method: 'POST',
      url: `/api/barberos/${barbero.id}/access`,
      headers: authHeader(app, fixture.primary.ownerId, fixture.primary.ownerEmail, fixture.primary.barberiaId),
      payload: {
        sendActivationEmail: true,
      },
    });

    assert.equal(response.statusCode, 200);

    const updatedBarbero = await prisma.barbero.findUniqueOrThrow({
      where: { id: barbero.id },
      select: { usuarioId: true },
    });
    assert.ok(updatedBarbero.usuarioId);

    const membership = await prisma.usuarioBarberia.findUniqueOrThrow({
      where: {
        usuarioId_barberiaId: {
          usuarioId: updatedBarbero.usuarioId!,
          barberiaId: fixture.primary.barberiaId,
        },
      },
    });
    assert.equal(membership.rol, 'BARBERO');

    const createdUser = await prisma.usuario.findUniqueOrThrow({
      where: { id: updatedBarbero.usuarioId! },
      select: { emailVerificationSentAt: true },
    });
    assert.ok(createdUser.emailVerificationSentAt);
  } finally {
    await prisma.usuarioBarberia.deleteMany({ where: { barberiaId: fixture.primary.barberiaId, usuario: { email } } });
    await prisma.usuario.deleteMany({ where: { email } });
    await prisma.barbero.deleteMany({ where: { barberiaId: fixture.primary.barberiaId, email } });
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('crear barbero con acceso genera usuario BARBERO y activacion pendiente', async () => {
  const app = await buildServer();
  const fixture = await createFixture();
  const email = `barbero-alta-${Date.now()}@example.com`;

  try {
    const response = await app.inject({
      method: 'POST',
      url: '/api/barberos',
      headers: authHeader(app, fixture.primary.ownerId, fixture.primary.ownerEmail, fixture.primary.barberiaId),
      payload: {
        nombre: 'Alta',
        apellido: 'ConAcceso',
        telefono: '123456789',
        email,
        colorCalendario: '#a95d2d',
        porcentajeComision: 20,
        createUserAccess: true,
        sendActivationEmail: true,
      },
    });

    assert.equal(response.statusCode, 201);
    const body = response.json() as { id: string; usuarioId: string | null; accessCreated: boolean; activationEmailSent: boolean };
    assert.equal(body.accessCreated, true);
    assert.equal(body.activationEmailSent, true);
    assert.ok(body.usuarioId);

    const membership = await prisma.usuarioBarberia.findUniqueOrThrow({
      where: {
        usuarioId_barberiaId: {
          usuarioId: body.usuarioId!,
          barberiaId: fixture.primary.barberiaId,
        },
      },
    });
    assert.equal(membership.rol, 'BARBERO');

    const user = await prisma.usuario.findUniqueOrThrow({
      where: { id: body.usuarioId! },
      select: { emailVerificationSentAt: true },
    });
    assert.ok(user.emailVerificationSentAt);
  } finally {
    await prisma.usuarioBarberia.deleteMany({ where: { barberiaId: fixture.primary.barberiaId, usuario: { email } } });
    await prisma.usuario.deleteMany({ where: { email } });
    await prisma.barbero.deleteMany({ where: { barberiaId: fixture.primary.barberiaId, email } });
    await cleanupFixture(fixture);
    await app.close();
  }
});