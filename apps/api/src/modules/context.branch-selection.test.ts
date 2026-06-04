import assert from 'node:assert/strict';
import test from 'node:test';
import bcrypt from 'bcryptjs';
import { buildServer } from '../server';
import { prisma } from '../lib/prisma';

type Fixture = {
  superadminId: string;
  superadminEmail: string;
  ownerId: string;
  ownerEmail: string;
  barberId: string;
  barberEmail: string;
  barberiaId: string;
  sucursalAId: string;
  sucursalBId: string;
  secondaryBarberiaId: string;
  secondarySucursalId: string;
  accountId: string;
  password: string;
};

async function createFixture(): Promise<Fixture> {
  const suffix = `branch-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const password = 'Segura1234!Aa';
  const passwordHash = await bcrypt.hash(password, 10);

  const [superadmin, owner, barber] = await Promise.all([
    prisma.usuario.create({
      data: {
        nombre: 'Administrador',
        apellido: 'Sistema',
        email: `superadmin-${suffix}@example.com`,
        passwordHash,
        platformRole: 'SUPERADMIN',
        twoFactorEnabled: true,
        twoFactorMethod: 'EMAIL',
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
    prisma.usuario.create({
      data: {
        nombre: 'Barbero',
        apellido: suffix,
        email: `barber-${suffix}@example.com`,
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

  const secondaryBarberia = await prisma.barberia.create({
    data: {
      cuentaId: account.id,
      nombre: `Barberia secundaria ${suffix}`,
      pais: 'Argentina',
    },
  });

  await prisma.usuarioBarberia.createMany({
    data: [
      {
        usuarioId: owner.id,
        barberiaId: barberia.id,
        rol: 'OWNER',
      },
      {
        usuarioId: owner.id,
        barberiaId: secondaryBarberia.id,
        rol: 'OWNER',
      },
      {
        usuarioId: barber.id,
        barberiaId: barberia.id,
        rol: 'BARBERO',
      },
      {
        usuarioId: barber.id,
        barberiaId: secondaryBarberia.id,
        rol: 'BARBERO',
      },
    ],
  });

  const [sucursalA, sucursalB, secondarySucursal] = await Promise.all([
    prisma.sucursal.create({
      data: {
        barberiaId: barberia.id,
        nombre: `Sucursal A ${suffix}`,
      },
    }),
    prisma.sucursal.create({
      data: {
        barberiaId: barberia.id,
        nombre: `Sucursal B ${suffix}`,
      },
    }),
    prisma.sucursal.create({
      data: {
        barberiaId: secondaryBarberia.id,
        nombre: `Sucursal secundaria ${suffix}`,
      },
    }),
  ]);

  return {
    superadminId: superadmin.id,
    superadminEmail: superadmin.email,
    ownerId: owner.id,
    ownerEmail: owner.email,
    barberId: barber.id,
    barberEmail: barber.email,
    barberiaId: barberia.id,
    sucursalAId: sucursalA.id,
    sucursalBId: sucursalB.id,
    secondaryBarberiaId: secondaryBarberia.id,
    secondarySucursalId: secondarySucursal.id,
    accountId: account.id,
    password,
  };
}

async function cleanupFixture(fixture: Fixture) {
  await prisma.usuarioBarberia.deleteMany({ where: { barberiaId: { in: [fixture.barberiaId, fixture.secondaryBarberiaId] } } });
  await prisma.cliente.deleteMany({ where: { barberiaId: { in: [fixture.barberiaId, fixture.secondaryBarberiaId] } } });
  await prisma.sucursal.deleteMany({ where: { barberiaId: { in: [fixture.barberiaId, fixture.secondaryBarberiaId] } } });
  await prisma.barberia.deleteMany({ where: { id: { in: [fixture.barberiaId, fixture.secondaryBarberiaId] } } });
  await prisma.accountSubscription.deleteMany({ where: { accountId: fixture.accountId } });
  await prisma.cuenta.delete({ where: { id: fixture.accountId } });
  await prisma.usuario.deleteMany({ where: { id: { in: [fixture.superadminId, fixture.ownerId, fixture.barberId] } } });
}

function authHeader(
  app: Awaited<ReturnType<typeof buildServer>>,
  input: {
    id: string;
    email: string;
    barberiaId: string;
    sucursalId?: string | null;
    platformRole?: 'USER' | 'SUPERADMIN';
    impersonation?: {
      active: boolean;
      targetAccountId: string;
      targetBarberiaId: string;
      targetOwnerUserId: string;
      targetBusinessName?: string | null;
      sourceBarberiaId?: string | null;
      sourceSucursalId?: string | null;
    } | null;
  },
) {
  const token = app.jwt.sign({
    sub: input.id,
    email: input.email,
    barberiaId: input.barberiaId,
    sucursalId: input.sucursalId,
    platformRole: input.platformRole ?? 'USER',
    impersonation: input.impersonation ?? null,
  });

  return { authorization: `Bearer ${token}` };
}

test('superadmin impersonation keeps owner context when selecting another branch', async () => {
  const app = await buildServer();
  const fixture = await createFixture();

  try {
    const response = await app.inject({
      method: 'POST',
      url: '/api/sucursales/seleccionar',
      payload: { sucursalId: fixture.sucursalBId },
      headers: authHeader(app, {
        id: fixture.superadminId,
        email: fixture.superadminEmail,
        barberiaId: fixture.barberiaId,
        sucursalId: fixture.sucursalAId,
        platformRole: 'SUPERADMIN',
        impersonation: {
          active: true,
          targetAccountId: fixture.accountId,
          targetBarberiaId: fixture.barberiaId,
          targetOwnerUserId: fixture.ownerId,
          targetBusinessName: 'Cuenta impersonada',
          sourceBarberiaId: null,
          sourceSucursalId: null,
        },
      }),
    });

    assert.equal(response.statusCode, 200);
    const body = response.json();
    const payload = app.jwt.verify(body.token) as {
      sucursalId?: string | null;
      impersonation?: {
        active?: boolean;
        targetBarberiaId?: string;
      } | null;
    };

    assert.equal(payload.sucursalId, fixture.sucursalBId);
    assert.equal(payload.impersonation?.active, true);
    assert.equal(payload.impersonation?.targetBarberiaId, fixture.barberiaId);
  } finally {
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('barbero can switch active barberia when linked to multiple barberias', async () => {
  const app = await buildServer();
  const fixture = await createFixture();

  try {
    const response = await app.inject({
      method: 'POST',
      url: '/api/barberias/seleccionar',
      payload: { barberiaId: fixture.secondaryBarberiaId },
      headers: authHeader(app, {
        id: fixture.barberId,
        email: fixture.barberEmail,
        barberiaId: fixture.barberiaId,
        sucursalId: fixture.sucursalAId,
      }),
    });

    assert.equal(response.statusCode, 200);
    const body = response.json();
    assert.equal(body.activeBarberiaId, fixture.secondaryBarberiaId);
    assert.equal(body.activeSucursalId, fixture.secondarySucursalId);

    const payload = app.jwt.verify(body.token) as {
      barberiaId?: string;
      sucursalId?: string | null;
      platformRole?: 'USER' | 'SUPERADMIN';
    };

    assert.equal(payload.barberiaId, fixture.secondaryBarberiaId);
    assert.equal(payload.sucursalId, fixture.secondarySucursalId);
    assert.equal(payload.platformRole, 'USER');
  } finally {
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('owner can select null activeSucursalId as all sucursales and reads still work', async () => {
  const app = await buildServer();
  const fixture = await createFixture();

  try {
    const selectResponse = await app.inject({
      method: 'POST',
      url: '/api/sucursales/seleccionar',
      payload: { sucursalId: null },
      headers: authHeader(app, {
        id: fixture.ownerId,
        email: fixture.ownerEmail,
        barberiaId: fixture.barberiaId,
        sucursalId: fixture.sucursalAId,
      }),
    });

    assert.equal(selectResponse.statusCode, 200);
    const selectBody = selectResponse.json();
    assert.equal(selectBody.activeSucursalId, null);
    assert.equal(selectBody.allSucursales, true);

    const [clientesResponse, dashboardResponse] = await Promise.all([
      app.inject({
        method: 'GET',
        url: '/api/clientes',
        headers: { authorization: `Bearer ${selectBody.token}` },
      }),
      app.inject({
        method: 'GET',
        url: '/api/dashboard',
        headers: { authorization: `Bearer ${selectBody.token}` },
      }),
    ]);

    assert.equal(clientesResponse.statusCode, 200);
    assert.equal(dashboardResponse.statusCode, 200);
  } finally {
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('superadmin can select null activeSucursalId as all sucursales', async () => {
  const app = await buildServer();
  const fixture = await createFixture();

  try {
    const response = await app.inject({
      method: 'POST',
      url: '/api/sucursales/seleccionar',
      payload: { sucursalId: null },
      headers: authHeader(app, {
        id: fixture.superadminId,
        email: fixture.superadminEmail,
        barberiaId: fixture.barberiaId,
        sucursalId: fixture.sucursalAId,
        platformRole: 'SUPERADMIN',
      }),
    });

    assert.equal(response.statusCode, 200);
    const body = response.json();
    assert.equal(body.activeSucursalId, null);
    assert.equal(body.allSucursales, true);
  } finally {
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('sensitive mutations reject null activeSucursalId when a concrete branch is required', async () => {
  const app = await buildServer();
  const fixture = await createFixture();

  try {
    const selectResponse = await app.inject({
      method: 'POST',
      url: '/api/sucursales/seleccionar',
      payload: { sucursalId: null },
      headers: authHeader(app, {
        id: fixture.ownerId,
        email: fixture.ownerEmail,
        barberiaId: fixture.barberiaId,
        sucursalId: fixture.sucursalAId,
      }),
    });

    const body = selectResponse.json();
    const createClienteResponse = await app.inject({
      method: 'POST',
      url: '/api/clientes',
      headers: { authorization: `Bearer ${body.token}` },
      payload: {
        nombre: 'Juan',
        apellido: 'Perez',
        telefono: '5491112345678',
        email: 'juan@example.com',
      },
    });

    assert.equal(createClienteResponse.statusCode, 400);
    assert.match(createClienteResponse.json().message, /sucursal concreta/i);
  } finally {
    await cleanupFixture(fixture);
    await app.close();
  }
});
