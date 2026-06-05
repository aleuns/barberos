import assert from 'node:assert/strict';
import test from 'node:test';
import bcrypt from 'bcryptjs';
import type { PlatformRole } from '@prisma/client';
import { buildServer } from '../server';
import { prisma } from '../lib/prisma';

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
  await prisma.accountAccessOverlay.deleteMany({ where: { accountId: { in: [fixture.primary.accountId, fixture.secondary.accountId] } } });
  await prisma.benefitAssignment.deleteMany({ where: { accountId: { in: [fixture.primary.accountId, fixture.secondary.accountId] } } });
  await prisma.benefitTemplate.deleteMany({ where: { createdByUserId: { in: [fixture.primary.ownerId, fixture.secondary.ownerId] } } });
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

async function getMembershipId(usuarioId: string, barberiaId: string) {
  const membership = await prisma.usuarioBarberia.findUniqueOrThrow({
    where: {
      usuarioId_barberiaId: {
        usuarioId,
        barberiaId,
      },
    },
    select: { id: true },
  });

  return membership.id;
}

async function setInitialTrialPlan(accountId: string) {
  await prisma.cuenta.update({
    where: { id: accountId },
    data: { plan: 'INITIAL' },
  });

  await prisma.accountSubscription.updateMany({
    where: { accountId },
    data: {
      plan: 'INITIAL',
      status: 'TRIAL',
    },
  });
}

async function grantMultiOverlay(input: { accountId: string; actorUserId: string; permanent?: boolean; endsAt?: Date | null }) {
  const template = await prisma.benefitTemplate.create({
    data: {
      code: `USERS_MULTI_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      name: 'Overlay Multi Users',
      accessStatus: 'ACTIVE',
      effectivePlan: 'MULTI_BRANCH',
      allowsPermanent: true,
      createdByUserId: input.actorUserId,
      updatedByUserId: input.actorUserId,
    },
  });

  return prisma.benefitAssignment.create({
    data: {
      templateId: template.id,
      accountId: input.accountId,
      grantedByUserId: input.actorUserId,
      permanent: input.permanent ?? false,
      endsAt: input.endsAt ?? null,
      accessOverlay: {
        create: {
          accountId: input.accountId,
          displayName: 'Overlay Multi Users',
          reasonCode: template.code,
          accessStatus: 'ACTIVE',
          effectivePlan: 'MULTI_BRANCH',
          permanent: input.permanent ?? false,
          endsAt: input.endsAt ?? null,
        },
      },
    },
    include: {
      accessOverlay: true,
    },
  });
}

async function createBarberProfile(input: {
  barberiaId: string;
  sucursalId: string;
  nombre: string;
  apellido: string;
  email?: string | null;
  usuarioId?: string | null;
}) {
  return prisma.barbero.create({
    data: {
      barberiaId: input.barberiaId,
      sucursalId: input.sucursalId,
      nombre: input.nombre,
      apellido: input.apellido,
      telefono: '123456789',
      email: input.email ?? null,
      usuarioId: input.usuarioId ?? null,
    },
  });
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

    const ownerBody = ownerResponse.json() as { items: Array<{ email: string; id: string; userId: string; role: string }> };
    const adminBody = adminResponse.json() as { items: Array<{ email: string; id: string; userId: string; role: string }> };
    assert.equal(ownerBody.items.length, 5);
    assert.equal(adminBody.items.length, 5);
    assert.ok(ownerBody.items.every((item) => item.email !== fixture.secondary.ownerEmail && item.email !== fixture.secondary.sharedUserEmail));
    assert.ok(adminBody.items.every((item) => item.email !== fixture.secondary.ownerEmail && item.email !== fixture.secondary.sharedUserEmail));
    assert.ok(ownerBody.items.every((item) => item.id && item.userId && item.role));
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
      assert.equal(response.json().message, 'No tenés permisos para administrar usuarios.');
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
        name: 'Nuevo Usuario',
        email,
        role: 'CAJERO',
      },
    });

    assert.equal(createResponse.statusCode, 201);
    const body = createResponse.json() as { linkedExistingUser: boolean; item: { id: string; userId: string; role: string; active: boolean } };
    assert.equal(body.linkedExistingUser, false);
    assert.equal(body.item.role, 'CAJERO');
    assert.equal(body.item.active, true);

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
        name: 'No importa',
        email: fixture.secondary.sharedUserEmail,
        role: 'STOCK',
      },
    });

    assert.equal(createResponse.statusCode, 201);
    const body = createResponse.json() as { linkedExistingUser: boolean; item: { userId: string; role: string } };
    assert.equal(body.linkedExistingUser, true);
    assert.equal(body.item.role, 'STOCK');
    assert.equal(body.item.userId, fixture.secondary.sharedUserId);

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
        name: 'No importa',
        email: fixture.secondary.sharedUserEmail,
        role: 'STOCK',
      },
    });

    assert.equal(duplicateResponse.statusCode, 409);
    assert.equal(duplicateResponse.json().message, 'Ese usuario ya pertenece a esta cuenta.');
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

test('no permite asociar usuarios SUPERADMIN ni enviar platformRole desde cuenta', async () => {
  const app = await buildServer();
  const fixture = await createFixture();

  try {
    const superadminResponse = await app.inject({
      method: 'POST',
      url: '/api/account/users',
      headers: authHeader(app, fixture.primary.ownerId, fixture.primary.ownerEmail, fixture.primary.barberiaId),
      payload: {
        name: 'Super Admin',
        email: fixture.superadmin.email,
        role: 'ADMIN',
      },
    });

    assert.equal(superadminResponse.statusCode, 403);
    assert.equal(superadminResponse.json().message, 'Los roles de plataforma sólo pueden ser gestionados por Superadmin.');

    const strictBodyResponse = await app.inject({
      method: 'POST',
      url: '/api/account/users',
      headers: authHeader(app, fixture.primary.ownerId, fixture.primary.ownerEmail, fixture.primary.barberiaId),
      payload: {
        name: 'Nuevo Usuario',
        email: `strict-${Date.now()}@example.com`,
        role: 'ADMIN',
        platformRole: 'SUPERADMIN',
      },
    });

    assert.equal(strictBodyResponse.statusCode, 422);
  } finally {
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('ADMIN no puede asignar el rol OWNER', async () => {
  const app = await buildServer();
  const fixture = await createFixture();

  try {
    const createResponse = await app.inject({
      method: 'POST',
      url: '/api/account/users',
      headers: authHeader(app, fixture.primary.adminId, fixture.primary.adminEmail, fixture.primary.barberiaId),
      payload: {
        name: 'Otro Owner',
        email: `owner-${Date.now()}@example.com`,
        role: 'OWNER',
      },
    });

    assert.equal(createResponse.statusCode, 403);
    assert.equal(createResponse.json().message, 'Sólo un Owner puede asignar el rol Owner.');
  } finally {
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('no permite desactivar el último OWNER activo de la barbería', async () => {
  const app = await buildServer();
  const fixture = await createFixture();

  try {
    const membershipId = await getMembershipId(fixture.primary.ownerId, fixture.primary.barberiaId);
    const response = await app.inject({
      method: 'PATCH',
      url: `/api/account/users/${membershipId}/status`,
      headers: authHeader(app, fixture.primary.ownerId, fixture.primary.ownerEmail, fixture.primary.barberiaId),
      payload: { active: false },
    });

    assert.equal(response.statusCode, 409);
    assert.equal(response.json().message, 'No se puede desactivar el último Owner activo de la cuenta.');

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

    const primaryMembershipId = await getMembershipId(fixture.primary.adminId, fixture.primary.barberiaId);

    const response = await app.inject({
      method: 'PATCH',
      url: `/api/account/users/${primaryMembershipId}/role`,
      headers: authHeader(app, fixture.primary.ownerId, fixture.primary.ownerEmail, fixture.primary.barberiaId),
      payload: { role: 'STOCK' },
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

test('no permite dejar la cuenta sin Owner activo por cambio de rol', async () => {
  const app = await buildServer();
  const fixture = await createFixture();

  try {
    const membershipId = await getMembershipId(fixture.primary.ownerId, fixture.primary.barberiaId);
    const response = await app.inject({
      method: 'PATCH',
      url: `/api/account/users/${membershipId}/role`,
      headers: authHeader(app, fixture.primary.ownerId, fixture.primary.ownerEmail, fixture.primary.barberiaId),
      payload: { role: 'ADMIN' },
    });

    assert.equal(response.statusCode, 409);
    assert.equal(response.json().message, 'No se puede dejar la cuenta sin Owner activo.');
  } finally {
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('no permite administrar usuarios de otra cuenta', async () => {
  const app = await buildServer();
  const fixture = await createFixture();

  try {
    const foreignMembershipId = await getMembershipId(fixture.secondary.ownerId, fixture.secondary.barberiaId);
    const response = await app.inject({
      method: 'PATCH',
      url: `/api/account/users/${foreignMembershipId}/status`,
      headers: authHeader(app, fixture.primary.ownerId, fixture.primary.ownerEmail, fixture.primary.barberiaId),
      payload: { active: false },
    });

    assert.equal(response.statusCode, 403);
    assert.equal(response.json().message, 'No podés administrar usuarios de otra cuenta.');
  } finally {
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('actualizar usuario permite cambiar apellido y email sin romper la membership', async () => {
  const app = await buildServer();
  const fixture = await createFixture();
  const membershipId = await getMembershipId(fixture.primary.adminId, fixture.primary.barberiaId);
  const nextEmail = `admin-updated-${Date.now()}@example.com`;

  try {
    const response = await app.inject({
      method: 'PATCH',
      url: `/api/account/users/${membershipId}`,
      headers: authHeader(app, fixture.primary.ownerId, fixture.primary.ownerEmail, fixture.primary.barberiaId),
      payload: {
        name: 'Admin Actualizado',
        apellido: 'Cuenta',
        email: nextEmail,
      },
    });

    assert.equal(response.statusCode, 200);
    const body = response.json() as { email: string; apellido: string; userId: string };
    assert.equal(body.email, nextEmail);
    assert.equal(body.apellido, 'Cuenta');

    const updatedUser = await prisma.usuario.findUniqueOrThrow({
      where: { id: fixture.primary.adminId },
      select: { email: true, apellido: true },
    });
    const membership = await prisma.usuarioBarberia.findUniqueOrThrow({
      where: {
        usuarioId_barberiaId: {
          usuarioId: fixture.primary.adminId,
          barberiaId: fixture.primary.barberiaId,
        },
      },
      select: { id: true, rol: true },
    });

    assert.equal(updatedUser.email, nextEmail);
    assert.equal(updatedUser.apellido, 'Cuenta');
    assert.equal(membership.id, membershipId);
    assert.equal(membership.rol, 'ADMIN');
  } finally {
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('actualizar usuario rechaza emails duplicados', async () => {
  const app = await buildServer();
  const fixture = await createFixture();
  const membershipId = await getMembershipId(fixture.primary.adminId, fixture.primary.barberiaId);

  try {
    const response = await app.inject({
      method: 'PATCH',
      url: `/api/account/users/${membershipId}`,
      headers: authHeader(app, fixture.primary.ownerId, fixture.primary.ownerEmail, fixture.primary.barberiaId),
      payload: {
        email: fixture.primary.ownerEmail,
      },
    });

    assert.equal(response.statusCode, 409);
    assert.equal(response.json().message, 'Ya existe otro usuario con ese email.');
  } finally {
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('OWNER vincula usuario BARBERO con barbero de su barbería', async () => {
  const app = await buildServer();
  const fixture = await createFixture();

  try {
    const membershipId = await getMembershipId(fixture.primary.barberId, fixture.primary.barberiaId);
    const barber = await createBarberProfile({
      barberiaId: fixture.primary.barberiaId,
      sucursalId: fixture.primary.sucursalId,
      nombre: 'Perfil',
      apellido: 'Owner',
    });

    const response = await app.inject({
      method: 'POST',
      url: `/api/account/users/${membershipId}/link-barber`,
      headers: authHeader(app, fixture.primary.ownerId, fixture.primary.ownerEmail, fixture.primary.barberiaId),
      payload: { barberId: barber.id },
    });

    assert.equal(response.statusCode, 200);
    assert.equal(response.json().item.barberProfile.name, 'Perfil Owner');

    const activeAccess = await prisma.barberAccess.findFirst({
      where: {
        barberId: barber.id,
        userId: fixture.primary.barberId,
        status: 'ACTIVE',
      },
      select: { id: true },
    });
    assert.ok(activeAccess);
  } finally {
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('ADMIN vincula usuario BARBERO con barbero de su barbería', async () => {
  const app = await buildServer();
  const fixture = await createFixture();
  const email = `barbero-link-admin-${Date.now()}@example.com`;
  const passwordHash = await bcrypt.hash('secret123', 10);

  try {
    const linkedUser = await prisma.usuario.create({
      data: {
        nombre: 'Barbero',
        apellido: 'AdminLink',
        email,
        passwordHash,
      },
    });

    await prisma.usuarioBarberia.create({
      data: {
        usuarioId: linkedUser.id,
        barberiaId: fixture.primary.barberiaId,
        rol: 'BARBERO',
        activo: true,
      },
    });

    const membershipId = await getMembershipId(linkedUser.id, fixture.primary.barberiaId);
    const barber = await createBarberProfile({
      barberiaId: fixture.primary.barberiaId,
      sucursalId: fixture.primary.sucursalId,
      nombre: 'Perfil',
      apellido: 'Admin',
    });

    const response = await app.inject({
      method: 'POST',
      url: `/api/account/users/${membershipId}/link-barber`,
      headers: authHeader(app, fixture.primary.adminId, fixture.primary.adminEmail, fixture.primary.barberiaId),
      payload: { barberId: barber.id },
    });

    assert.equal(response.statusCode, 200);
    assert.equal(response.json().item.barberProfile.name, 'Perfil Admin');
  } finally {
    await prisma.usuarioBarberia.deleteMany({ where: { usuario: { email } } });
    await prisma.usuario.deleteMany({ where: { email } });
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('BARBERO no puede vincular usuarios con barberos', async () => {
  const app = await buildServer();
  const fixture = await createFixture();

  try {
    const membershipId = await getMembershipId(fixture.primary.barberId, fixture.primary.barberiaId);
    const barber = await createBarberProfile({
      barberiaId: fixture.primary.barberiaId,
      sucursalId: fixture.primary.sucursalId,
      nombre: 'Perfil',
      apellido: 'Barbero',
    });

    const response = await app.inject({
      method: 'POST',
      url: `/api/account/users/${membershipId}/link-barber`,
      headers: authHeader(app, fixture.primary.barberId, fixture.primary.barberEmail, fixture.primary.barberiaId),
      payload: { barberId: barber.id },
    });

    assert.equal(response.statusCode, 403);
  } finally {
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('CAJERO no puede vincular usuarios con barberos', async () => {
  const app = await buildServer();
  const fixture = await createFixture();

  try {
    const membershipId = await getMembershipId(fixture.primary.barberId, fixture.primary.barberiaId);
    const barber = await createBarberProfile({
      barberiaId: fixture.primary.barberiaId,
      sucursalId: fixture.primary.sucursalId,
      nombre: 'Perfil',
      apellido: 'Cajero',
    });

    const response = await app.inject({
      method: 'POST',
      url: `/api/account/users/${membershipId}/link-barber`,
      headers: authHeader(app, fixture.primary.cashierId, fixture.primary.cashierEmail, fixture.primary.barberiaId),
      payload: { barberId: barber.id },
    });

    assert.equal(response.statusCode, 403);
  } finally {
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('STOCK no puede vincular usuarios con barberos', async () => {
  const app = await buildServer();
  const fixture = await createFixture();

  try {
    const membershipId = await getMembershipId(fixture.primary.barberId, fixture.primary.barberiaId);
    const barber = await createBarberProfile({
      barberiaId: fixture.primary.barberiaId,
      sucursalId: fixture.primary.sucursalId,
      nombre: 'Perfil',
      apellido: 'Stock',
    });

    const response = await app.inject({
      method: 'POST',
      url: `/api/account/users/${membershipId}/link-barber`,
      headers: authHeader(app, fixture.primary.stockId, fixture.primary.stockEmail, fixture.primary.barberiaId),
      payload: { barberId: barber.id },
    });

    assert.equal(response.statusCode, 403);
  } finally {
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('no permite vincular usuario de otra barbería', async () => {
  const app = await buildServer();
  const fixture = await createFixture();
  const secondarySucursal = await prisma.sucursal.findFirstOrThrow({ where: { barberiaId: fixture.secondary.barberiaId } });

  try {
    const foreignMembershipId = await getMembershipId(fixture.secondary.sharedUserId, fixture.secondary.barberiaId);
    const barber = await createBarberProfile({
      barberiaId: fixture.primary.barberiaId,
      sucursalId: fixture.primary.sucursalId,
      nombre: 'Perfil',
      apellido: 'Propio',
    });

    const response = await app.inject({
      method: 'POST',
      url: `/api/account/users/${foreignMembershipId}/link-barber`,
      headers: authHeader(app, fixture.primary.ownerId, fixture.primary.ownerEmail, fixture.primary.barberiaId),
      payload: { barberId: barber.id },
    });

    assert.equal(response.statusCode, 403);
    assert.equal(response.json().message, 'No podés administrar usuarios de otra cuenta.');
    assert.ok(secondarySucursal.id);
  } finally {
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('no permite vincular barbero de otra barbería', async () => {
  const app = await buildServer();
  const fixture = await createFixture();
  const secondarySucursal = await prisma.sucursal.findFirstOrThrow({ where: { barberiaId: fixture.secondary.barberiaId } });

  try {
    const membershipId = await getMembershipId(fixture.primary.barberId, fixture.primary.barberiaId);
    const foreignBarber = await createBarberProfile({
      barberiaId: fixture.secondary.barberiaId,
      sucursalId: secondarySucursal.id,
      nombre: 'Perfil',
      apellido: 'Ajeno',
    });

    const response = await app.inject({
      method: 'POST',
      url: `/api/account/users/${membershipId}/link-barber`,
      headers: authHeader(app, fixture.primary.ownerId, fixture.primary.ownerEmail, fixture.primary.barberiaId),
      payload: { barberId: foreignBarber.id },
    });

    assert.equal(response.statusCode, 404);
    assert.equal(response.json().message, 'Barbero no encontrado en la barbería activa.');
  } finally {
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('no permite vincular usuario sin rol BARBERO', async () => {
  const app = await buildServer();
  const fixture = await createFixture();

  try {
    const membershipId = await getMembershipId(fixture.primary.adminId, fixture.primary.barberiaId);
    const barber = await createBarberProfile({
      barberiaId: fixture.primary.barberiaId,
      sucursalId: fixture.primary.sucursalId,
      nombre: 'Perfil',
      apellido: 'Admin',
    });

    const response = await app.inject({
      method: 'POST',
      url: `/api/account/users/${membershipId}/link-barber`,
      headers: authHeader(app, fixture.primary.ownerId, fixture.primary.ownerEmail, fixture.primary.barberiaId),
      payload: { barberId: barber.id },
    });

    assert.equal(response.statusCode, 409);
    assert.equal(response.json().message, 'Sólo podés vincular usuarios con rol Barbero.');
  } finally {
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('no permite que un barbero tenga dos usuarios', async () => {
  const app = await buildServer();
  const fixture = await createFixture();
  const email = `barbero-extra-${Date.now()}@example.com`;
  const passwordHash = await bcrypt.hash('secret123', 10);

  try {
    const linkedUser = await prisma.usuario.create({
      data: {
        nombre: 'Segundo',
        apellido: 'Barbero',
        email,
        passwordHash,
      },
    });

    await prisma.usuarioBarberia.create({
      data: {
        usuarioId: linkedUser.id,
        barberiaId: fixture.primary.barberiaId,
        rol: 'BARBERO',
        activo: true,
      },
    });

    const firstMembershipId = await getMembershipId(fixture.primary.barberId, fixture.primary.barberiaId);
    const secondMembershipId = await getMembershipId(linkedUser.id, fixture.primary.barberiaId);
    const barber = await createBarberProfile({
      barberiaId: fixture.primary.barberiaId,
      sucursalId: fixture.primary.sucursalId,
      nombre: 'Perfil',
      apellido: 'Unico',
    });

    const firstLink = await app.inject({
      method: 'POST',
      url: `/api/account/users/${firstMembershipId}/link-barber`,
      headers: authHeader(app, fixture.primary.ownerId, fixture.primary.ownerEmail, fixture.primary.barberiaId),
      payload: { barberId: barber.id },
    });
    assert.equal(firstLink.statusCode, 200);

    const secondLink = await app.inject({
      method: 'POST',
      url: `/api/account/users/${secondMembershipId}/link-barber`,
      headers: authHeader(app, fixture.primary.ownerId, fixture.primary.ownerEmail, fixture.primary.barberiaId),
      payload: { barberId: barber.id },
    });

    assert.equal(secondLink.statusCode, 409);
    assert.equal(secondLink.json().message, 'El barbero ya tiene un usuario asociado.');
  } finally {
    await prisma.usuarioBarberia.deleteMany({ where: { usuario: { email } } });
    await prisma.usuario.deleteMany({ where: { email } });
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('no permite que un usuario esté vinculado a dos barberos', async () => {
  const app = await buildServer();
  const fixture = await createFixture();

  try {
    const membershipId = await getMembershipId(fixture.primary.barberId, fixture.primary.barberiaId);
    const firstBarber = await createBarberProfile({
      barberiaId: fixture.primary.barberiaId,
      sucursalId: fixture.primary.sucursalId,
      nombre: 'Perfil',
      apellido: 'Uno',
    });
    const secondBarber = await createBarberProfile({
      barberiaId: fixture.primary.barberiaId,
      sucursalId: fixture.primary.sucursalId,
      nombre: 'Perfil',
      apellido: 'Dos',
    });

    const firstLink = await app.inject({
      method: 'POST',
      url: `/api/account/users/${membershipId}/link-barber`,
      headers: authHeader(app, fixture.primary.ownerId, fixture.primary.ownerEmail, fixture.primary.barberiaId),
      payload: { barberId: firstBarber.id },
    });
    assert.equal(firstLink.statusCode, 200);

    const secondLink = await app.inject({
      method: 'POST',
      url: `/api/account/users/${membershipId}/link-barber`,
      headers: authHeader(app, fixture.primary.ownerId, fixture.primary.ownerEmail, fixture.primary.barberiaId),
      payload: { barberId: secondBarber.id },
    });

    assert.equal(secondLink.statusCode, 409);
    assert.equal(secondLink.json().message, 'El usuario ya está asociado a otro barbero.');
  } finally {
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('desvincular revoca el acceso profesional activo', async () => {
  const app = await buildServer();
  const fixture = await createFixture();

  try {
    const membershipId = await getMembershipId(fixture.primary.barberId, fixture.primary.barberiaId);
    const barber = await createBarberProfile({
      barberiaId: fixture.primary.barberiaId,
      sucursalId: fixture.primary.sucursalId,
      nombre: 'Perfil',
      apellido: 'Delete',
    });

    const linkResponse = await app.inject({
      method: 'POST',
      url: `/api/account/users/${membershipId}/link-barber`,
      headers: authHeader(app, fixture.primary.ownerId, fixture.primary.ownerEmail, fixture.primary.barberiaId),
      payload: { barberId: barber.id },
    });
    assert.equal(linkResponse.statusCode, 200);

    const unlinkResponse = await app.inject({
      method: 'DELETE',
      url: `/api/account/users/${membershipId}/link-barber`,
      headers: authHeader(app, fixture.primary.ownerId, fixture.primary.ownerEmail, fixture.primary.barberiaId),
    });

    assert.equal(unlinkResponse.statusCode, 200);
    assert.equal(unlinkResponse.json().item.barberProfile, null);

    const activeAccess = await prisma.barberAccess.findFirst({
      where: {
        barberId: barber.id,
        userId: fixture.primary.barberId,
        status: 'ACTIVE',
      },
      select: { id: true },
    });
    const revokedAccess = await prisma.barberAccess.findFirst({
      where: {
        barberId: barber.id,
        userId: fixture.primary.barberId,
        status: 'REVOKED',
      },
      select: { id: true, revokeReason: true },
    });

    assert.equal(activeAccess, null);
    assert.ok(revokedAccess);
    assert.equal(revokedAccess?.revokeReason, 'ACCOUNT_USER_BARBER_UNLINKED');
  } finally {
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('el listado de account users devuelve barberProfile cuando existe', async () => {
  const app = await buildServer();
  const fixture = await createFixture();

  try {
    const membershipId = await getMembershipId(fixture.primary.barberId, fixture.primary.barberiaId);
    const barber = await createBarberProfile({
      barberiaId: fixture.primary.barberiaId,
      sucursalId: fixture.primary.sucursalId,
      nombre: 'Perfil',
      apellido: 'Listado',
    });

    const linkResponse = await app.inject({
      method: 'POST',
      url: `/api/account/users/${membershipId}/link-barber`,
      headers: authHeader(app, fixture.primary.ownerId, fixture.primary.ownerEmail, fixture.primary.barberiaId),
      payload: { barberId: barber.id },
    });
    assert.equal(linkResponse.statusCode, 200);

    const listResponse = await app.inject({
      method: 'GET',
      url: '/api/account/users',
      headers: authHeader(app, fixture.primary.ownerId, fixture.primary.ownerEmail, fixture.primary.barberiaId),
    });

    assert.equal(listResponse.statusCode, 200);
    const body = listResponse.json() as { items: Array<{ userId: string; barberProfile: { id: string; name: string } | null }> };
    const linkedItem = body.items.find((item) => item.userId === fixture.primary.barberId);
    assert.ok(linkedItem);
    assert.deepEqual(linkedItem?.barberProfile, { id: barber.id, name: 'Perfil Listado' });
  } finally {
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('bloquea cambiar rol de BARBERO a otro rol si sigue vinculado a un barbero', async () => {
  const app = await buildServer();
  const fixture = await createFixture();

  try {
    const membershipId = await getMembershipId(fixture.primary.barberId, fixture.primary.barberiaId);
    const barber = await createBarberProfile({
      barberiaId: fixture.primary.barberiaId,
      sucursalId: fixture.primary.sucursalId,
      nombre: 'Perfil',
      apellido: 'Rol',
    });

    const linkResponse = await app.inject({
      method: 'POST',
      url: `/api/account/users/${membershipId}/link-barber`,
      headers: authHeader(app, fixture.primary.ownerId, fixture.primary.ownerEmail, fixture.primary.barberiaId),
      payload: { barberId: barber.id },
    });
    assert.equal(linkResponse.statusCode, 200);

    const roleResponse = await app.inject({
      method: 'PATCH',
      url: `/api/account/users/${membershipId}/role`,
      headers: authHeader(app, fixture.primary.ownerId, fixture.primary.ownerEmail, fixture.primary.barberiaId),
      payload: { role: 'ADMIN' },
    });

    assert.equal(roleResponse.statusCode, 409);
    assert.equal(roleResponse.json().message, 'Desvinculá el perfil de barbero antes de cambiar el rol del usuario.');
  } finally {
    await cleanupFixture(fixture);
    await app.close();
  }
});