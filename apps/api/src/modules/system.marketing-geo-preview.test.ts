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
};

const previewProvinceSlugs = [
  'ciudad-autonoma-de-buenos-aires',
  'buenos-aires',
  'cordoba',
  'santa-fe',
  'mendoza',
];

const previewCitySlugs = [
  'buenos-aires',
  'la-plata',
  'cordoba',
  'rosario',
  'mendoza',
];

async function cleanupPreviewGeoRecords() {
  await prisma.marketingOutreachQueueItem.deleteMany({
    where: {
      city: {
        slug: { in: previewCitySlugs },
      },
    },
  });
  await prisma.marketingProspect.deleteMany({
    where: {
      geoCity: {
        slug: { in: previewCitySlugs },
      },
    },
  });
  await prisma.marketingDiscoveryRun.deleteMany({
    where: {
      city: {
        slug: { in: previewCitySlugs },
      },
    },
  });
  await prisma.geoCity.deleteMany({
    where: {
      slug: { in: previewCitySlugs },
      province: {
        slug: { in: previewProvinceSlugs },
      },
    },
  });
  await prisma.geoProvince.deleteMany({
    where: {
      slug: { in: previewProvinceSlugs },
    },
  });
}

async function createFixture(): Promise<Fixture> {
  const suffix = `system-marketing-geo-preview-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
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
        twoFactorMethod: 'TOTP',
        twoFactorEnabledAt: new Date(),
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

  return {
    superadminId: superadmin.id,
    superadminEmail: superadmin.email,
    ownerId: owner.id,
    ownerEmail: owner.email,
  };
}

async function cleanupFixture(fixture: Fixture) {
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

test.beforeEach(async () => {
  await cleanupPreviewGeoRecords();
});

test.after(async () => {
  await cleanupPreviewGeoRecords();
  await prisma.$disconnect();
});

test('SUPERADMIN puede bootstrapear un set minimo de ciudades para preview sin duplicados ni reset implicito', async () => {
  const app = await buildServer();
  const fixture = await createFixture();

  try {
    const firstResponse = await app.inject({
      method: 'POST',
      url: '/api/system/marketing/geo/preview/bootstrap',
      headers: authHeader(app, {
        id: fixture.superadminId,
        email: fixture.superadminEmail,
        platformRole: 'SUPERADMIN',
      }),
      payload: {},
    });

    assert.equal(firstResponse.statusCode, 200);
    const firstBody = firstResponse.json();
    assert.equal(firstBody.summary.provincesCreated, 5);
    assert.equal(firstBody.summary.citiesCreated, 5);
    assert.equal(firstBody.items.length, 5);
    assert.equal(firstBody.items.every((item: { eligibleForLaunch: boolean }) => item.eligibleForLaunch), true);

    const buenosAiresCity = await prisma.geoCity.findFirstOrThrow({
      where: {
        slug: 'buenos-aires',
        province: {
          slug: 'ciudad-autonoma-de-buenos-aires',
        },
      },
    });

    await prisma.geoCity.update({
      where: { id: buenosAiresCity.id },
      data: {
        discoveryStatus: 'IMPORTED',
        discoveryRunCount: 3,
      },
    });

    const secondResponse = await app.inject({
      method: 'POST',
      url: '/api/system/marketing/geo/preview/bootstrap',
      headers: authHeader(app, {
        id: fixture.superadminId,
        email: fixture.superadminEmail,
        platformRole: 'SUPERADMIN',
      }),
      payload: {},
    });

    assert.equal(secondResponse.statusCode, 200);
    const secondBody = secondResponse.json();
    assert.equal(secondBody.summary.provincesCreated, 0);
    assert.equal(secondBody.summary.citiesCreated, 0);
    assert.equal(secondBody.summary.provincesUpdated, 5);
    assert.equal(secondBody.summary.citiesUpdated, 5);

    const persistedCity = await prisma.geoCity.findUniqueOrThrow({
      where: { id: buenosAiresCity.id },
      select: {
        discoveryStatus: true,
        discoveryRunCount: true,
      },
    });

    assert.equal(persistedCity.discoveryStatus, 'IMPORTED');
    assert.equal(persistedCity.discoveryRunCount, 3);
  } finally {
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('no-superadmin no puede bootstrapear ciudades preview', async () => {
  const app = await buildServer();
  const fixture = await createFixture();

  try {
    const response = await app.inject({
      method: 'POST',
      url: '/api/system/marketing/geo/preview/bootstrap',
      headers: authHeader(app, {
        id: fixture.ownerId,
        email: fixture.ownerEmail,
      }),
      payload: {},
    });

    assert.equal(response.statusCode, 403);
  } finally {
    await cleanupFixture(fixture);
    await app.close();
  }
});