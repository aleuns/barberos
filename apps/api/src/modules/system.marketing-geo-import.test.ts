import assert from 'node:assert/strict';
import test from 'node:test';
import bcrypt from 'bcryptjs';
import { Prisma } from '@prisma/client';
import { utils, write } from 'xlsx';
import { buildServer } from '../server';
import { prisma } from '../lib/prisma';

type Fixture = {
  superadminId: string;
  superadminEmail: string;
  ownerId: string;
  ownerEmail: string;
};

async function createFixture(): Promise<Fixture> {
  const suffix = `system-marketing-geo-import-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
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

function buildLocalityCatalogWorkbook() {
  const worksheet = utils.json_to_sheet([
    {
      'Código de jurisdicción': '02',
      'Jurisdicción': 'Ciudad Autonoma de Buenos Aires',
      'Código de departamento': '02007',
      'Departamento': 'Comuna 1',
      'Código de localidad': '02007010',
      'Localidad': 'CABA - Comuna 1',
      'Código  de gobierno Local': '022007',
      'Gobierno local': 'Comuna 1',
    },
    {
      'Código de jurisdicción': '06',
      'Jurisdicción': 'Buenos Aires',
      'Código de departamento': '06441',
      'Departamento': 'La Plata',
      'Código de localidad': '06441010',
      'Localidad': 'La Plata',
      'Código  de gobierno Local': '060441',
      'Gobierno local': 'La Plata',
    },
  ]);
  const workbook = utils.book_new();
  utils.book_append_sheet(workbook, worksheet, 'Sheet1');
  return Buffer.from(write(workbook, { type: 'buffer', bookType: 'xlsx' }));
}

function createFetchStub() {
  const workbookBuffer = buildLocalityCatalogWorkbook();
  const populationOutput = `<!DOCTYPE html><html><body><table>
<tr><td class="c1">&nbsp;</td><td class="c1">Ciudad de Buenos Aires</td><td class="c4">130 145</td></tr>
<tr><td class="c1">&nbsp;</td><td class="c1">La Plata</td><td class="c4">755 568</td></tr>
</table></body></html>`;

  return async function fetchStub(input: string | URL | Request, init?: RequestInit) {
    const url = typeof input === 'string'
      ? input
      : input instanceof URL
        ? input.toString()
        : input.url;

    if (url === 'https://infra.datos.gob.ar/georef/provincias.json') {
      return new Response(JSON.stringify({
        provincias: [
          { id: '02', nombre: 'Ciudad Autonoma de Buenos Aires' },
          { id: '06', nombre: 'Buenos Aires' },
        ],
      }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    }

    if (url === 'https://infra.datos.gob.ar/georef/localidades_censales.json') {
      return new Response(JSON.stringify({
        localidades_censales: [
          {
            id: '02007010',
            nombre: 'CABA - Comuna 1',
            provincia: { id: '02', nombre: 'Ciudad Autonoma de Buenos Aires' },
            departamento: { id: '02007', nombre: 'Comuna 1' },
            municipio: { id: '022007', nombre: 'Comuna 1' },
            centroide: { lat: -34.61, lon: -58.37 },
          },
          {
            id: '06441010',
            nombre: 'La Plata',
            provincia: { id: '06', nombre: 'Buenos Aires' },
            departamento: { id: '06441', nombre: 'La Plata' },
            municipio: { id: '060441', nombre: 'La Plata' },
            centroide: { lat: -34.92, lon: -57.95 },
          },
        ],
      }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    }

    if (url === 'https://redatam.indec.gob.ar/redarg/CENSOS/CPV2022/Docs/c2022_codigos_localidades.xlsx') {
      return new Response(workbookBuffer, {
        status: 200,
        headers: { 'content-type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' },
      });
    }

    if (url === 'https://redatam.indec.gob.ar/binarg/RpWebStats.exe/CmdSet?') {
      assert.equal(init?.method, 'POST');
      return new Response('<html><body><iframe src="/tempo/population-output.htm"></iframe></body></html>', {
        status: 200,
        headers: { 'content-type': 'text/html; charset=utf-8' },
      });
    }

    if (url === 'https://redatam.indec.gob.ar/tempo/population-output.htm') {
      return new Response(populationOutput, {
        status: 200,
        headers: { 'content-type': 'text/html; charset=utf-8' },
      });
    }

    throw new Error(`Unexpected fetch URL in test: ${url}`);
  };
}

test.after(async () => {
  await prisma.$disconnect();
});

test('SUPERADMIN puede ejecutar dry run del importador real de Argentina', async () => {
  const app = await buildServer();
  const fixture = await createFixture();
  const originalFetch = globalThis.fetch;
  globalThis.fetch = createFetchStub() as typeof fetch;

  try {
    const response = await app.inject({
      method: 'POST',
      url: '/api/system/marketing/geo/import-argentina',
      headers: authHeader(app, {
        id: fixture.superadminId,
        email: fixture.superadminEmail,
        platformRole: 'SUPERADMIN',
      }),
      payload: {
        dryRun: true,
        minPopulation: 10000,
        resetOperationalStatuses: false,
        sampleSize: 10,
      },
    });

    assert.equal(response.statusCode, 200);

    const body = response.json();
    assert.equal(body.summary.dryRun, true);
    assert.equal(body.summary.provincesDiscovered, 2);
    assert.equal(body.summary.populationMatched + body.summary.populationAmbiguous + body.summary.populationMissing, 2);
    assert.equal(body.sampleCities.length, 2);
    assert.equal(body.sampleCities.some((item: { city: string }) => item.city === 'La Plata'), true);
  } finally {
    globalThis.fetch = originalFetch;
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('no-superadmin no puede ejecutar el importador real de Argentina', async () => {
  const app = await buildServer();
  const fixture = await createFixture();

  try {
    const response = await app.inject({
      method: 'POST',
      url: '/api/system/marketing/geo/import-argentina',
      headers: authHeader(app, {
        id: fixture.ownerId,
        email: fixture.ownerEmail,
      }),
      payload: {
        dryRun: true,
      },
    });

    assert.equal(response.statusCode, 403);
  } finally {
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('SUPERADMIN recibe un error explicito si la base geografica no fue desplegada', async () => {
  const app = await buildServer();
  const fixture = await createFixture();
  const originalFindMany = prisma.geoProvince.findMany.bind(prisma.geoProvince);

  try {
    (prisma.geoProvince as any).findMany = async () => {
      throw new Prisma.PrismaClientKnownRequestError(
        'The table `public.GeoProvince` does not exist in the current database.',
        {
          code: 'P2021',
          clientVersion: 'test',
          meta: { modelName: 'GeoProvince', table: 'public.GeoProvince' },
        },
      );
    };

    const response = await app.inject({
      method: 'POST',
      url: '/api/system/marketing/geo/import-argentina',
      headers: authHeader(app, {
        id: fixture.superadminId,
        email: fixture.superadminEmail,
        platformRole: 'SUPERADMIN',
      }),
      payload: {
        dryRun: true,
        minPopulation: 10000,
        resetOperationalStatuses: false,
        sampleSize: 10,
      },
    });

    assert.equal(response.statusCode, 503);

    const body = response.json();
    assert.equal(body.error, 'GEO_MARKET_STORAGE_UNAVAILABLE');
    assert.match(body.message, /20260618110000_add_marketing_geo_foundation/);
  } finally {
    (prisma.geoProvince as any).findMany = originalFindMany;
    await cleanupFixture(fixture);
    await app.close();
  }
});