import assert from 'node:assert/strict';
import test from 'node:test';
import { buildServer } from '../server';
import { prisma } from '../lib/prisma';

type Fixture = {
  areaIds: string[];
  specialtyIds: string[];
  activeAreaSlug: string;
  activeSpecialtySlug: string;
  inactiveSpecialtySlug: string;
  inactiveAreaSlug: string;
  inactiveAreaSpecialtySlug: string;
};

async function createFixture(): Promise<Fixture> {
  const suffix = `public-specialties-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

  const activeArea = await prisma.specialtyArea.create({
    data: {
      slug: `public-area-${suffix}`,
      name: `Área pública ${suffix}`,
      description: 'Área pública para especialidades activas.',
      status: 'ACTIVE',
      displayOrder: 1,
    },
  });

  const inactiveArea = await prisma.specialtyArea.create({
    data: {
      slug: `public-area-inactive-${suffix}`,
      name: `Área inactiva ${suffix}`,
      description: 'Área inactiva.',
      status: 'INACTIVE',
      displayOrder: 2,
    },
  });

  const activeSpecialty = await prisma.specialty.create({
    data: {
      areaId: activeArea.id,
      slug: `depilacion-cera-${suffix}`,
      name: 'Depilación con cera premium',
      pluralName: 'centros de depilación con cera',
      status: 'ACTIVE',
      displayOrder: 1,
      recommendedPlan: 'PROFESSIONAL',
      benefitCode: 'LANDING30',
      campaignCode: 'SEO_DEPILACION_CERA',
      seoTitle: 'Depilación con cera | Barberos.Fashion',
      seoDescription: 'Agenda y operación para centros de depilación con cera.',
      heroTitle: 'La agenda para depilación con cera',
      heroSubtitle: 'Turnos, profesionales y clientes sin doble carga.',
      positioning: 'Operación simple para cabinas, tiempos y seguimiento.',
      painPointsJson: ['Huecos en agenda', 'Confirmaciones manuales'],
      adaptedFeaturesJson: ['Agenda por profesional', 'Clientes frecuentes'],
      exampleServicesJson: ['Piernas completas', 'Cavado', 'Axilas'],
      serviceCategoriesJson: ['Depilación facial', 'Depilación corporal'],
      faqJson: [{ question: '¿Sirve para varias cabinas?', answer: 'Sí, podés separar profesionales y disponibilidad.' }],
      canonicalPath: '/especialidades/depilacion-cera',
      sitemapPriority: 0.8,
      sitemapChangefreq: 'weekly',
      primaryCtaLabel: 'Empezar gratis',
      secondaryCtaLabel: 'Ver planes',
    },
  });

  const inactiveSpecialty = await prisma.specialty.create({
    data: {
      areaId: activeArea.id,
      slug: `especialidad-inactiva-${suffix}`,
      name: 'Especialidad inactiva',
      status: 'INACTIVE',
      displayOrder: 2,
      benefitCode: 'LANDING30',
    },
  });

  const inactiveAreaSpecialty = await prisma.specialty.create({
    data: {
      areaId: inactiveArea.id,
      slug: `especialidad-area-inactiva-${suffix}`,
      name: 'Especialidad bajo área inactiva',
      status: 'ACTIVE',
      displayOrder: 1,
      benefitCode: 'LANDING30',
    },
  });

  return {
    areaIds: [activeArea.id, inactiveArea.id],
    specialtyIds: [activeSpecialty.id, inactiveSpecialty.id, inactiveAreaSpecialty.id],
    activeAreaSlug: activeArea.slug,
    activeSpecialtySlug: activeSpecialty.slug,
    inactiveSpecialtySlug: inactiveSpecialty.slug,
    inactiveAreaSlug: inactiveArea.slug,
    inactiveAreaSpecialtySlug: inactiveAreaSpecialty.slug,
  };
}

async function cleanupFixture(fixture: Fixture) {
  await prisma.specialty.deleteMany({ where: { id: { in: fixture.specialtyIds } } });
  await prisma.specialtyArea.deleteMany({ where: { id: { in: fixture.areaIds } } });
}

test('GET /api/public/specialty-areas devuelve sólo áreas activas con especialidades activas', async () => {
  const app = await buildServer();
  const fixture = await createFixture();

  try {
    const response = await app.inject({ method: 'GET', url: '/api/public/specialty-areas' });

    assert.equal(response.statusCode, 200);
    const body = response.json() as { items: Array<{ slug: string; specialties: Array<{ slug: string }> }> };
    assert.equal(body.items.some((item) => item.slug === fixture.activeAreaSlug), true);
    assert.equal(body.items.some((item) => item.slug === fixture.inactiveAreaSlug), false);
    const area = body.items.find((item) => item.slug === fixture.activeAreaSlug);
    assert.ok(area);
    assert.deepEqual(area.specialties.map((item) => item.slug), [fixture.activeSpecialtySlug]);
  } finally {
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('GET /api/public/specialties/:slug devuelve una especialidad activa con SEO, FAQ y CTA data', async () => {
  const app = await buildServer();
  const fixture = await createFixture();

  try {
    const response = await app.inject({ method: 'GET', url: `/api/public/specialties/${fixture.activeSpecialtySlug}` });

    assert.equal(response.statusCode, 200);
    const body = response.json() as {
      specialty: {
        slug: string;
        campaignCode: string;
        benefitCode: string;
        canonicalPath: string;
        faq: Array<{ question: string; answer: string }>;
        seoTitle: string;
        seoDescription: string;
      };
    };
    assert.equal(body.specialty.slug, fixture.activeSpecialtySlug);
    assert.equal(body.specialty.campaignCode, 'SEO_DEPILACION_CERA');
    assert.equal(body.specialty.benefitCode, 'LANDING30');
    assert.equal(body.specialty.canonicalPath, '/especialidades/depilacion-cera');
    assert.equal(body.specialty.faq.length, 1);
    assert.equal(body.specialty.seoTitle, 'Depilación con cera | Barberos.Fashion');
    assert.equal(body.specialty.seoDescription, 'Agenda y operación para centros de depilación con cera.');
  } finally {
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('GET /api/public/specialties/:slug devuelve 404 si la especialidad está inactiva', async () => {
  const app = await buildServer();
  const fixture = await createFixture();

  try {
    const response = await app.inject({ method: 'GET', url: `/api/public/specialties/${fixture.inactiveSpecialtySlug}` });
    assert.equal(response.statusCode, 404);
  } finally {
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('GET /api/public/specialties/:slug devuelve 404 si el área está inactiva', async () => {
  const app = await buildServer();
  const fixture = await createFixture();

  try {
    const response = await app.inject({ method: 'GET', url: `/api/public/specialties/${fixture.inactiveAreaSpecialtySlug}` });
    assert.equal(response.statusCode, 404);
  } finally {
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('GET /api/public/specialties/:slug devuelve 404 si el slug es de un área', async () => {
  const app = await buildServer();
  const fixture = await createFixture();

  try {
    const response = await app.inject({ method: 'GET', url: `/api/public/specialties/${fixture.activeAreaSlug}` });
    assert.equal(response.statusCode, 404);
  } finally {
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('GET /api/public/sitemap.xml incluye home, hub y especialidades activas, y excluye áreas o inactivas', async () => {
  const app = await buildServer();
  const fixture = await createFixture();

  try {
    const response = await app.inject({ method: 'GET', url: '/api/public/sitemap.xml' });

    assert.equal(response.statusCode, 200);
    assert.match(response.headers['content-type'] ?? '', /application\/xml/);
    assert.match(response.body, /<\?xml version="1\.0" encoding="UTF-8"\?>/);
    assert.match(response.body, /<urlset xmlns="http:\/\/www\.sitemaps\.org\/schemas\/sitemap\/0\.9">/);
    assert.match(response.body, /<loc>https:\/\/barberos\.fashion\/<\/loc>/);
    assert.match(response.body, /<loc>https:\/\/barberos\.fashion\/especialidades<\/loc>/);
    assert.match(response.body, /<loc>https:\/\/barberos\.fashion\/especialidades\/depilacion-cera<\/loc>/);
    assert.doesNotMatch(response.body, new RegExp(`/especialidades/${fixture.inactiveSpecialtySlug}`));
    assert.doesNotMatch(response.body, new RegExp(`/especialidades/${fixture.inactiveAreaSlug}`));
    assert.doesNotMatch(response.body, new RegExp(`/especialidades/${fixture.inactiveAreaSpecialtySlug}`));
  } finally {
    await cleanupFixture(fixture);
    await app.close();
  }
});