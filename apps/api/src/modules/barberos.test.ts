import assert from 'node:assert/strict';
import test from 'node:test';
import bcrypt from 'bcryptjs';
import { buildServer } from '../server';
import { prisma } from '../lib/prisma';

type Fixture = {
  ownerId: string;
  ownerEmail: string;
  barberUserId: string;
  barberUserEmail: string;
  barberiaId: string;
  sucursalId: string;
  accountId: string;
};

async function createFixture(): Promise<Fixture> {
  const suffix = `barberos-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const passwordHash = await bcrypt.hash('secret123', 10);

  const [owner, barberUser] = await Promise.all([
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
        email: `barbero-${suffix}@example.com`,
        passwordHash,
      },
    }),
  ]);

  const account = await prisma.cuenta.create({
    data: {
      ownerId: owner.id,
      plan: 'PROFESSIONAL',
      businessName: `Cuenta ${suffix}`,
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
          nombre: 'Sucursal principal',
          activa: true,
        },
      },
    },
  });

  const sucursal = await prisma.sucursal.findFirstOrThrow({
    where: { barberiaId: barberia.id },
  });

  await prisma.usuarioBarberia.createMany({
    data: [
      { usuarioId: owner.id, barberiaId: barberia.id, rol: 'OWNER', activo: true },
      { usuarioId: barberUser.id, barberiaId: barberia.id, rol: 'BARBERO', activo: true },
    ],
  });

  return {
    ownerId: owner.id,
    ownerEmail: owner.email,
    barberUserId: barberUser.id,
    barberUserEmail: barberUser.email,
    barberiaId: barberia.id,
    sucursalId: sucursal.id,
    accountId: account.id,
  };
}

async function cleanupFixture(fixture: Fixture) {
  await prisma.usuarioBarberia.deleteMany({ where: { barberiaId: fixture.barberiaId } });
  await prisma.barbero.deleteMany({ where: { barberiaId: fixture.barberiaId } });
  await prisma.sucursal.deleteMany({ where: { barberiaId: fixture.barberiaId } });
  await prisma.barberia.deleteMany({ where: { id: fixture.barberiaId } });
  await prisma.accountSubscription.deleteMany({ where: { accountId: fixture.accountId } });
  await prisma.cuenta.deleteMany({ where: { id: fixture.accountId } });
  await prisma.usuario.deleteMany({ where: { id: { in: [fixture.ownerId, fixture.barberUserId] } } });
}

function authHeader(app: Awaited<ReturnType<typeof buildServer>>, input: {
  id: string;
  email: string;
  barberiaId: string;
  sucursalId?: string | null;
}) {
  const token = app.jwt.sign({
    sub: input.id,
    email: input.email,
    barberiaId: input.barberiaId,
    sucursalId: input.sucursalId,
  });

  return { authorization: `Bearer ${token}` };
}

test('BARBERO autenticado resuelve su perfil por usuarioId explícito', async () => {
  const app = await buildServer();
  const fixture = await createFixture();

  try {
    const linkedBarber = await prisma.barbero.create({
      data: {
        barberiaId: fixture.barberiaId,
        sucursalId: fixture.sucursalId,
        usuarioId: fixture.barberUserId,
        nombre: 'Perfil',
        apellido: 'Explicit',
        telefono: '123456789',
        email: null,
      },
    });

    const response = await app.inject({
      method: 'GET',
      url: '/api/barberos',
      headers: authHeader(app, {
        id: fixture.barberUserId,
        email: fixture.barberUserEmail,
        barberiaId: fixture.barberiaId,
        sucursalId: fixture.sucursalId,
      }),
    });

    assert.equal(response.statusCode, 200);
    const body = response.json() as Array<{ id: string; nombre: string; apellido: string }>;
    assert.equal(body.length, 1);
    assert.equal(body[0]?.id, linkedBarber.id);
    assert.equal(body[0]?.nombre, 'Perfil');
    assert.equal(body[0]?.apellido, 'Explicit');
  } finally {
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('crear barbero no vincula usuario por coincidencia de email si no hay vínculo explícito', async () => {
  const app = await buildServer();
  const fixture = await createFixture();

  try {
    const response = await app.inject({
      method: 'POST',
      url: '/api/barberos',
      headers: authHeader(app, {
        id: fixture.ownerId,
        email: fixture.ownerEmail,
        barberiaId: fixture.barberiaId,
        sucursalId: fixture.sucursalId,
      }),
      payload: {
        nombre: 'Nuevo',
        apellido: 'Profesional',
        telefono: '123456789',
        email: fixture.barberUserEmail,
        colorCalendario: '#a95d2d',
        porcentajeComision: 20,
      },
    });

    assert.equal(response.statusCode, 201);
    assert.equal(response.json().usuarioId, null);
  } finally {
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('editar barbero no vincula usuario por coincidencia de email si no hay vínculo explícito', async () => {
  const app = await buildServer();
  const fixture = await createFixture();

  try {
    const barber = await prisma.barbero.create({
      data: {
        barberiaId: fixture.barberiaId,
        sucursalId: fixture.sucursalId,
        nombre: 'Editar',
        apellido: 'Profesional',
        telefono: '123456789',
        email: null,
      },
    });

    const response = await app.inject({
      method: 'PUT',
      url: `/api/barberos/${barber.id}`,
      headers: authHeader(app, {
        id: fixture.ownerId,
        email: fixture.ownerEmail,
        barberiaId: fixture.barberiaId,
        sucursalId: fixture.sucursalId,
      }),
      payload: {
        nombre: 'Editar',
        apellido: 'Profesional',
        telefono: '123456789',
        email: fixture.barberUserEmail,
        colorCalendario: '#a95d2d',
        porcentajeComision: 25,
      },
    });

    assert.equal(response.statusCode, 200);

    const updated = await prisma.barbero.findUniqueOrThrow({
      where: { id: barber.id },
      select: { usuarioId: true, email: true },
    });

    assert.equal(updated.usuarioId, null);
    assert.equal(updated.email, fixture.barberUserEmail);
  } finally {
    await cleanupFixture(fixture);
    await app.close();
  }
});