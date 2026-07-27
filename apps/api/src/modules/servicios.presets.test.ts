import assert from 'node:assert/strict';
import test from 'node:test';
import bcrypt from 'bcryptjs';
import { applyServicePresetResultSchema, resolveServicePreset } from '@barberos/shared';
import { prisma } from '../lib/prisma';
import { buildServer } from '../server';

type Fixture = {
  accountId: string;
  barberiaId: string;
  ownerId: string;
  ownerEmail: string;
};

async function createFixture(specialtySlug = 'barberia'): Promise<Fixture> {
  const suffix = `preset-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const specialty = await prisma.specialty.findUniqueOrThrow({
    where: { slug: specialtySlug },
  });
  const owner = await prisma.usuario.create({
    data: {
      nombre: 'Owner',
      apellido: suffix,
      email: `${suffix}@example.com`,
      passwordHash: await bcrypt.hash('secret123', 10),
    },
  });
  const account = await prisma.cuenta.create({
    data: {
      ownerId: owner.id,
      businessName: `Cuenta ${suffix}`,
      slug: `cuenta-${suffix}`,
      primarySpecialtyId: specialty.id,
    },
  });
  const barberia = await prisma.barberia.create({
    data: {
      cuentaId: account.id,
      nombre: `Sucursal operativa ${suffix}`,
      sucursales: {
        create: {
          nombre: 'Principal',
          activa: true,
        },
      },
      usuarios: {
        create: {
          usuarioId: owner.id,
          rol: 'OWNER',
        },
      },
    },
  });

  return {
    accountId: account.id,
    barberiaId: barberia.id,
    ownerId: owner.id,
    ownerEmail: owner.email,
  };
}

async function cleanupFixture(fixture: Fixture) {
  await prisma.barberia.delete({ where: { id: fixture.barberiaId } });
  await prisma.cuenta.delete({ where: { id: fixture.accountId } });
  await prisma.usuario.delete({ where: { id: fixture.ownerId } });
}

function authHeader(
  app: Awaited<ReturnType<typeof buildServer>>,
  fixture: Fixture,
) {
  const token = app.jwt.sign({
    sub: fixture.ownerId,
    email: fixture.ownerEmail,
    barberiaId: fixture.barberiaId,
  });
  return {
    authorization: `Bearer ${token}`,
    'content-type': 'application/json',
  };
}

async function applyBarberPreset(
  app: Awaited<ReturnType<typeof buildServer>>,
  fixture: Fixture,
) {
  return app.inject({
    method: 'POST',
    url: '/api/servicios/presets/aplicar',
    headers: authHeader(app, fixture),
    payload: {
      presetId: 'barberia-v2',
      presetVersion: 2,
      confirmed: true,
    },
  });
}

async function applyCurrentPreset(
  app: Awaited<ReturnType<typeof buildServer>>,
  fixture: Fixture,
  specialtySlug: string,
) {
  const specialty = await prisma.specialty.findUniqueOrThrow({
    where: { slug: specialtySlug },
    include: { area: true },
  });
  const preset = resolveServicePreset({
    areaSlug: specialty.area.slug,
    specialtySlug: specialty.slug,
  });

  return app.inject({
    method: 'POST',
    url: '/api/servicios/presets/aplicar',
    headers: authHeader(app, fixture),
    payload: {
      presetId: preset.id,
      presetVersion: preset.version,
      confirmed: true,
    },
  });
}

test('primer intento crea servicios y registra procedencia, cuenta y usuario', async () => {
  const app = await buildServer();
  const fixture = await createFixture();

  try {
    const unconfirmed = await app.inject({
      method: 'POST',
      url: '/api/servicios/presets/aplicar',
      headers: authHeader(app, fixture),
      payload: {
        presetId: 'barberia-v2',
        presetVersion: 2,
        confirmed: false,
      },
    });
    assert.equal(unconfirmed.statusCode, 422);
    assert.equal(await prisma.servicePresetApplication.count({
      where: { barberiaId: fixture.barberiaId },
    }), 0);

    const response = await applyBarberPreset(app, fixture);
    assert.equal(response.statusCode, 201);
    const result = applyServicePresetResultSchema.parse(response.json());
    assert.deepEqual(result.counts, { created: 6, existing: 0, skipped: 0 });
    assert.equal(result.application.accountId, fixture.accountId);
    assert.equal(result.application.confirmedByUserId, fixture.ownerId);

    const application = await prisma.servicePresetApplication.findUniqueOrThrow({
      where: { id: result.application.id },
      include: { items: true },
    });
    assert.equal(application.presetId, 'barberia-v2');
    assert.equal(application.presetVersion, 2);
    assert.equal(application.items.every((item) => item.outcome === 'CREATED' && item.serviceId), true);

    const services = await prisma.servicio.findMany({
      where: { barberiaId: fixture.barberiaId },
      orderBy: { presetSourceKey: 'asc' },
    });
    assert.deepEqual(
      services.map((service) => service.presetSourceKey),
      [
        'barberia-v2:arreglo-de-barba',
        'barberia-v2:corte-clasico',
        'barberia-v2:corte-fade',
        'barberia-v2:corte-y-barba',
        'barberia-v2:lavado-y-peinado',
        'barberia-v2:perfilado-de-barba',
      ],
    );
    assert.equal(services.every((service) => service.precio === 0), true);
    assert.deepEqual(new Set(services.map((service) => service.categoria)), new Set(['Cortes', 'Barba', 'Combos', 'Tratamientos']));
  } finally {
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('reintento no duplica y registra los servicios como existentes', async () => {
  const app = await buildServer();
  const fixture = await createFixture();

  try {
    assert.equal((await applyBarberPreset(app, fixture)).statusCode, 201);
    const retry = await applyBarberPreset(app, fixture);
    assert.equal(retry.statusCode, 201);
    const result = applyServicePresetResultSchema.parse(retry.json());
    assert.deepEqual(result.counts, { created: 0, existing: 6, skipped: 0 });
    assert.equal(await prisma.servicio.count({ where: { barberiaId: fixture.barberiaId } }), 6);
    assert.equal(await prisma.servicePresetApplication.count({ where: { barberiaId: fixture.barberiaId } }), 2);
  } finally {
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('aplicación conserva trazabilidad entre barberia-v1 y barberia-v2', async () => {
  const app = await buildServer();
  const fixture = await createFixture();

  try {
    await prisma.servicePresetApplication.create({
      data: {
        barberiaId: fixture.barberiaId,
        accountId: fixture.accountId,
        presetId: 'barberia-v1',
        presetVersion: 1,
        areaSlug: 'estetica-y-bienestar',
        specialtySlug: 'barberia',
        confirmedByUserId: fixture.ownerId,
      },
    });

    const response = await applyBarberPreset(app, fixture);
    assert.equal(response.statusCode, 201);
    const applications = await prisma.servicePresetApplication.findMany({
      where: { barberiaId: fixture.barberiaId },
      select: { presetId: true, presetVersion: true },
    });
    assert.deepEqual(
      applications
        .map((application) => `${application.presetId}:${application.presetVersion}`)
        .sort(),
      ['barberia-v1:1', 'barberia-v2:2'],
    );
  } finally {
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('preset legacy sin categoría usa fallback seguro y precio cero', async () => {
  const app = await buildServer();
  const fixture = await createFixture('spa');

  try {
    const response = await applyCurrentPreset(app, fixture, 'spa');
    assert.equal(response.statusCode, 201);
    const service = await prisma.servicio.findFirstOrThrow({
      where: { barberiaId: fixture.barberiaId },
    });
    assert.equal(service.categoria, 'Servicios sugeridos');
    assert.equal(service.precio, 0);
  } finally {
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('aplicación parcial conserva el servicio manual y crea sólo lo faltante', async () => {
  const app = await buildServer();
  const fixture = await createFixture();

  try {
    const manualService = await prisma.servicio.create({
      data: {
        barberiaId: fixture.barberiaId,
        nombre: '  Córte clásico  ',
        categoria: 'Manual',
        duracionMinutos: 45,
        precio: 12345,
      },
    });
    const response = await applyBarberPreset(app, fixture);
    const result = applyServicePresetResultSchema.parse(response.json());
    assert.deepEqual(result.counts, { created: 5, existing: 0, skipped: 1 });
    assert.equal(result.skipped[0]?.serviceId, manualService.id);

    const preserved = await prisma.servicio.findUniqueOrThrow({ where: { id: manualService.id } });
    assert.equal(preserved.duracionMinutos, 45);
    assert.equal(preserved.precio, 12345);
    assert.equal(preserved.presetSourceKey, null);
  } finally {
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('cambio de especialidad conserva servicios previos y agrega el nuevo preset', async () => {
  const app = await buildServer();
  const fixture = await createFixture();

  try {
    const first = applyServicePresetResultSchema.parse((await applyBarberPreset(app, fixture)).json());
    assert.equal(first.counts.created, 6);

    const psychology = await prisma.specialty.findUniqueOrThrow({ where: { slug: 'psicologia' } });
    await prisma.cuenta.update({
      where: { id: fixture.accountId },
      data: { primarySpecialtyId: psychology.id },
    });
    const psychologyWithArea = await prisma.specialty.findUniqueOrThrow({
      where: { id: psychology.id },
      include: { area: true },
    });
    const nextPreset = resolveServicePreset({
      areaSlug: psychologyWithArea.area.slug,
      specialtySlug: psychology.slug,
    });
    const response = await app.inject({
      method: 'POST',
      url: '/api/servicios/presets/aplicar',
      headers: authHeader(app, fixture),
      payload: {
        presetId: nextPreset.id,
        presetVersion: nextPreset.version,
        confirmed: true,
      },
    });
    assert.equal(response.statusCode, 201);
    const second = applyServicePresetResultSchema.parse(response.json());
    assert.equal(second.counts.created, 2);
    assert.equal(await prisma.servicio.count({ where: { barberiaId: fixture.barberiaId } }), 8);
    assert.deepEqual(
      (await prisma.servicePresetApplication.findMany({
        where: { barberiaId: fixture.barberiaId },
        orderBy: { confirmedAt: 'asc' },
      })).map((application) => application.presetId),
      ['barberia-v2', nextPreset.id],
    );
  } finally {
    await cleanupFixture(fixture);
    await app.close();
  }
});
