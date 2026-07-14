import assert from 'node:assert/strict';
import test from 'node:test';
import bcrypt from 'bcryptjs';
import { buildServer } from '../server';
import { prisma } from '../lib/prisma';
import { ensureSpecialtiesSeeded } from '../services/specialty.service';

type Fixture = {
  superadminId: string;
  superadminEmail: string;
  userId: string;
  userEmail: string;
  areaSlugs: string[];
  specialtySlugs: string[];
};

async function createFixture(): Promise<Fixture> {
  const suffix = `specialties-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const passwordHash = await bcrypt.hash('Segura1234!Aa', 10);

  const [superadmin, user] = await Promise.all([
    prisma.usuario.create({
      data: {
        nombre: 'Superadmin',
        apellido: suffix,
        email: `superadmin-${suffix}@example.com`,
        passwordHash,
        platformRole: 'SUPERADMIN',
        twoFactorEnabled: true,
      },
    }),
    prisma.usuario.create({
      data: {
        nombre: 'Usuario',
        apellido: suffix,
        email: `user-${suffix}@example.com`,
        passwordHash,
      },
    }),
  ]);

  return {
    superadminId: superadmin.id,
    superadminEmail: superadmin.email,
    userId: user.id,
    userEmail: user.email,
    areaSlugs: [],
    specialtySlugs: [],
  };
}

async function cleanupFixture(fixture: Fixture) {
  if (fixture.specialtySlugs.length > 0) {
    await prisma.specialty.deleteMany({ where: { slug: { in: fixture.specialtySlugs } } });
  }
  if (fixture.areaSlugs.length > 0) {
    await prisma.specialtyArea.deleteMany({ where: { slug: { in: fixture.areaSlugs } } });
  }
  await prisma.usuario.deleteMany({ where: { id: { in: [fixture.superadminId, fixture.userId] } } });
}

function authHeader(app: Awaited<ReturnType<typeof buildServer>>, input: { id: string; email: string; platformRole?: 'USER' | 'SUPERADMIN' }) {
  const token = app.jwt.sign({
    sub: input.id,
    email: input.email,
    platformRole: input.platformRole,
  });

  return { authorization: `Bearer ${token}` };
}

test('superadmin lista áreas de especialidades', async () => {
  const app = await buildServer();
  const fixture = await createFixture();

  try {
    const response = await app.inject({
      method: 'GET',
      url: '/api/system/specialty-areas',
      headers: authHeader(app, {
        id: fixture.superadminId,
        email: fixture.superadminEmail,
        platformRole: 'SUPERADMIN',
      }),
    });

    assert.equal(response.statusCode, 200);
    const body = response.json();
    assert.ok(Array.isArray(body.items));
    assert.ok(body.items.some((item: { slug: string }) => item.slug === 'estetica-y-bienestar'));
    assert.ok(body.items.some((item: { slug: string }) => item.slug === 'salud'));
  } finally {
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('no superadmin no accede a áreas de especialidades', async () => {
  const app = await buildServer();
  const fixture = await createFixture();

  try {
    const response = await app.inject({
      method: 'GET',
      url: '/api/system/specialty-areas',
      headers: authHeader(app, {
        id: fixture.userId,
        email: fixture.userEmail,
        platformRole: 'USER',
      }),
    });

    assert.equal(response.statusCode, 403);
  } finally {
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('crear área normaliza slug', async () => {
  const app = await buildServer();
  const fixture = await createFixture();

  try {
    const response = await app.inject({
      method: 'POST',
      url: '/api/system/specialty-areas',
      headers: authHeader(app, {
        id: fixture.superadminId,
        email: fixture.superadminEmail,
        platformRole: 'SUPERADMIN',
      }),
      payload: {
        slug: ' Estética & Bienestar VIP ',
        name: 'Estética VIP',
      },
    });

    assert.equal(response.statusCode, 201);
    const body = response.json();
    fixture.areaSlugs.push(body.item.slug);
    assert.equal(body.item.slug, 'estetica-bienestar-vip');
  } finally {
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('crear especialidad autocompleta defaults comerciales y de SEO', async () => {
  const app = await buildServer();
  const fixture = await createFixture();

  try {
    const area = await prisma.specialtyArea.findUnique({ where: { slug: 'salud' } });
    assert.ok(area);

    const response = await app.inject({
      method: 'POST',
      url: '/api/system/specialties',
      headers: authHeader(app, {
        id: fixture.superadminId,
        email: fixture.superadminEmail,
        platformRole: 'SUPERADMIN',
      }),
      payload: {
        areaId: area.id,
        slug: 'Kinesiología deportiva',
        name: 'Kinesiología deportiva',
      },
    });

    assert.equal(response.statusCode, 201);
    const body = response.json();
    fixture.specialtySlugs.push(body.item.slug);
    assert.equal(body.item.slug, 'kinesiologia-deportiva');
    assert.equal(body.item.campaignCode, 'SEO_KINESIOLOGIA_DEPORTIVA');
    assert.equal(body.item.canonicalPath, '/especialidades/kinesiologia-deportiva');
    assert.equal(body.item.benefitCode, 'LANDING30');
    assert.equal(body.item.recommendedPlan, 'PROFESSIONAL');
  } finally {
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('no permite slug duplicado en especialidades', async () => {
  const app = await buildServer();
  const fixture = await createFixture();

  try {
    const area = await prisma.specialtyArea.findUnique({ where: { slug: 'legal' } });
    assert.ok(area);
    const slug = `duplicada-${Date.now()}`;

    const first = await app.inject({
      method: 'POST',
      url: '/api/system/specialties',
      headers: authHeader(app, {
        id: fixture.superadminId,
        email: fixture.superadminEmail,
        platformRole: 'SUPERADMIN',
      }),
      payload: {
        areaId: area.id,
        slug,
        name: 'Especialidad duplicada 1',
      },
    });

    assert.equal(first.statusCode, 201);
    fixture.specialtySlugs.push(first.json().item.slug);

    const second = await app.inject({
      method: 'POST',
      url: '/api/system/specialties',
      headers: authHeader(app, {
        id: fixture.superadminId,
        email: fixture.superadminEmail,
        platformRole: 'SUPERADMIN',
      }),
      payload: {
        areaId: area.id,
        slug,
        name: 'Especialidad duplicada 2',
      },
    });

    assert.equal(second.statusCode, 409);
  } finally {
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('desactivar especialidad deja status INACTIVE', async () => {
  const app = await buildServer();
  const fixture = await createFixture();

  try {
    const area = await prisma.specialtyArea.findUnique({ where: { slug: 'rehabilitacion' } });
    assert.ok(area);

    const createResponse = await app.inject({
      method: 'POST',
      url: '/api/system/specialties',
      headers: authHeader(app, {
        id: fixture.superadminId,
        email: fixture.superadminEmail,
        platformRole: 'SUPERADMIN',
      }),
      payload: {
        areaId: area.id,
        slug: `fono-test-${Date.now()}`,
        name: 'Fono test',
      },
    });

    assert.equal(createResponse.statusCode, 201);
    const created = createResponse.json().item;
    fixture.specialtySlugs.push(created.slug);

    const patchResponse = await app.inject({
      method: 'PATCH',
      url: `/api/system/specialties/${created.id}`,
      headers: authHeader(app, {
        id: fixture.superadminId,
        email: fixture.superadminEmail,
        platformRole: 'SUPERADMIN',
      }),
      payload: {
        areaId: area.id,
        status: 'INACTIVE',
      },
    });

    assert.equal(patchResponse.statusCode, 200);
    assert.equal(patchResponse.json().item.status, 'INACTIVE');
  } finally {
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('seed idempotente no duplica áreas ni especialidades', async () => {
  const beforeAreas = await prisma.specialtyArea.count();
  const beforeSpecialties = await prisma.specialty.count();

  await ensureSpecialtiesSeeded(prisma);
  await ensureSpecialtiesSeeded(prisma);

  const afterAreas = await prisma.specialtyArea.count();
  const afterSpecialties = await prisma.specialty.count();

  assert.equal(afterAreas, beforeAreas);
  assert.equal(afterSpecialties, beforeSpecialties);
});