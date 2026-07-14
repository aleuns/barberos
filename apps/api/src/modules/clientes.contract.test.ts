import assert from 'node:assert/strict';
import test from 'node:test';
import bcrypt from 'bcryptjs';
import { buildServer } from '../server';
import { prisma } from '../lib/prisma';
import { ensurePlanCatalogSeeded } from '../services/plan-catalog.service';

type Fixture = {
  accountId: string;
  ownerId: string;
  ownerEmail: string;
  barberiaId: string;
  sucursalId: string;
};

async function createFixture(): Promise<Fixture> {
  const suffix = `clientes-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  await ensurePlanCatalogSeeded(prisma);
  const passwordHash = await bcrypt.hash('secret123', 10);
  const owner = await prisma.usuario.create({
    data: {
      nombre: 'Owner',
      apellido: suffix,
      email: `owner-${suffix}@example.com`,
      passwordHash,
    },
  });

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

  const sucursal = await prisma.sucursal.findFirstOrThrow({
    where: { barberiaId: barberia.id },
  });

  return {
    accountId: account.id,
    ownerId: owner.id,
    ownerEmail: owner.email,
    barberiaId: barberia.id,
    sucursalId: sucursal.id,
  };
}

async function cleanupFixture(fixture: Fixture) {
  await prisma.cliente.deleteMany({ where: { barberiaId: fixture.barberiaId } });
  await prisma.usuarioBarberia.deleteMany({ where: { barberiaId: fixture.barberiaId } });
  await prisma.sucursal.deleteMany({ where: { barberiaId: fixture.barberiaId } });
  await prisma.barberia.deleteMany({ where: { id: fixture.barberiaId } });
  await prisma.accountSubscription.deleteMany({ where: { accountId: fixture.accountId } });
  await prisma.cuenta.deleteMany({ where: { id: fixture.accountId } });
  await prisma.usuario.deleteMany({ where: { id: fixture.ownerId } });
}

function authHeader(app: Awaited<ReturnType<typeof buildServer>>, fixture: Fixture) {
  const token = app.jwt.sign({
    sub: fixture.ownerId,
    email: fixture.ownerEmail,
    barberiaId: fixture.barberiaId,
    sucursalId: fixture.sucursalId,
  });

  return {
    authorization: `Bearer ${token}`,
    'content-type': 'application/json',
  };
}

test('POST /api/clientes requires a valid email and search finds it', async () => {
  const fixture = await createFixture();
  const app = await buildServer();

  try {
    const createResponse = await app.inject({
      method: 'POST',
      url: '/api/clientes',
      headers: authHeader(app, fixture),
      payload: {
        nombre: 'Lucia',
        apellido: 'Gomez',
        telefono: '1122334455',
        email: 'lucia.gomez@example.com',
      },
    });

    assert.equal(createResponse.statusCode, 201);
    const createdCustomer = createResponse.json() as { id: string; email: string | null };
    assert.equal(createdCustomer.email, 'lucia.gomez@example.com');

    const searchResponse = await app.inject({
      method: 'GET',
      url: '/api/clientes?search=lucia.gomez@example.com',
      headers: authHeader(app, fixture),
    });

    assert.equal(searchResponse.statusCode, 200);
    const customers = searchResponse.json() as Array<{ id: string; email: string | null }>;
    assert.ok(customers.some((customer) => customer.id === createdCustomer.id && customer.email === 'lucia.gomez@example.com'));
  } finally {
    await app.close();
    await cleanupFixture(fixture);
  }
});

test('POST /api/clientes rejects missing or invalid email', async () => {
  const fixture = await createFixture();
  const app = await buildServer();

  try {
    const missingEmailResponse = await app.inject({
      method: 'POST',
      url: '/api/clientes',
      headers: authHeader(app, fixture),
      payload: {
        nombre: 'Ana',
        apellido: 'Lopez',
        telefono: '1199988877',
      },
    });

    assert.equal(missingEmailResponse.statusCode, 422);

    const invalidEmailResponse = await app.inject({
      method: 'POST',
      url: '/api/clientes',
      headers: authHeader(app, fixture),
      payload: {
        nombre: 'Ana',
        apellido: 'Lopez',
        telefono: '1199988877',
        email: 'correo-invalido',
      },
    });

    assert.equal(invalidEmailResponse.statusCode, 422);
  } finally {
    await app.close();
    await cleanupFixture(fixture);
  }
});