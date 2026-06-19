import assert from 'node:assert/strict';
import test from 'node:test';
import { prisma } from '../lib/prisma';
import { importArgentinaGeoMarket, type ArgentinaGeoImportDependencies } from './geo-import-argentina.service';

const testProvinceSlugs = [
  'ciudad-autonoma-de-buenos-aires',
  'buenos-aires',
];

const testCitySlugs = [
  'caba-comuna-1',
  'berisso',
  'la-plata',
  'colpes-ambato',
  'colpes-poman',
];

const deps: ArgentinaGeoImportDependencies = {
  async loadGeoRefProvinces() {
    return [
      { id: '02', nombre: 'Ciudad Autonoma de Buenos Aires' },
      { id: '06', nombre: 'Buenos Aires' },
    ];
  },
  async loadGeoRefCensusLocalities() {
    return [
      {
        id: '02007010',
        nombre: 'CABA - Comuna 1',
        provincia: { id: '02', nombre: 'Ciudad Autonoma de Buenos Aires' },
        departamento: { id: '02007', nombre: 'Comuna 1' },
        municipio: { id: '022007', nombre: 'Comuna 1' },
        centroide: { lat: -34.61, lon: -58.37 },
      },
      {
        id: '06098010',
        nombre: 'Berisso',
        provincia: { id: '06', nombre: 'Buenos Aires' },
        departamento: { id: '06098', nombre: 'Berisso' },
        municipio: { id: '060098', nombre: 'Berisso' },
        centroide: { lat: -34.89, lon: -57.88 },
      },
      {
        id: '06441010',
        nombre: 'La Plata',
        provincia: { id: '06', nombre: 'Buenos Aires' },
        departamento: { id: '06441', nombre: 'La Plata' },
        municipio: { id: '060441', nombre: 'La Plata' },
        centroide: { lat: -34.92, lon: -57.95 },
      },
    ];
  },
  async loadLocalityCatalog() {
    return [
      {
        jurisdictionCode: '02',
        jurisdictionName: 'Ciudad Autonoma de Buenos Aires',
        departmentCode: '02007',
        departmentName: 'Comuna 1',
        localityCode: '02007010',
        localityName: 'CABA - Comuna 1',
        governmentLocalCode: '022007',
        governmentLocalName: 'Comuna 1',
      },
      {
        jurisdictionCode: '06',
        jurisdictionName: 'Buenos Aires',
        departmentCode: '06098',
        departmentName: 'Berisso',
        localityCode: '06098010',
        localityName: 'Berisso',
        governmentLocalCode: '060098',
        governmentLocalName: 'Berisso',
      },
      {
        jurisdictionCode: '06',
        jurisdictionName: 'Buenos Aires',
        departmentCode: '06441',
        departmentName: 'La Plata',
        localityCode: '06441010',
        localityName: 'La Plata',
        governmentLocalCode: '060441',
        governmentLocalName: 'La Plata',
      },
    ];
  },
  async loadPopulationRows() {
    return [
      { label: 'Ciudad de Buenos Aires', population: 130145 },
      { label: 'Ciudad de Buenos Aires', population: 107498 },
      { label: 'Berisso', population: 101263 },
      { label: 'La Plata', population: 755568 },
    ];
  },
};

async function cleanupGeoImportFixtures() {
  await prisma.geoCity.deleteMany({
    where: {
      slug: { in: testCitySlugs },
      province: {
        slug: { in: testProvinceSlugs },
      },
    },
  });

  await prisma.geoProvince.deleteMany({
    where: {
      slug: { in: testProvinceSlugs },
    },
  });
}

test.beforeEach(async () => {
  await cleanupGeoImportFixtures();
});

test.after(async () => {
  await cleanupGeoImportFixtures();
  await prisma.$disconnect();
});

test('dry run releva ciudades sin escribir y marca solo matches de poblacion confiables', async () => {
  const result = await importArgentinaGeoMarket({
    dryRun: true,
    minPopulation: 10_000,
    sampleSize: 10,
  }, deps);

  assert.equal(result.summary.dryRun, true);
  assert.equal(result.summary.citiesCreated, 3);
  assert.equal(result.summary.populationMatched, 2);
  assert.equal(result.summary.populationAmbiguous, 1);

  const persisted = await prisma.geoCity.count({
    where: {
      slug: { in: testCitySlugs },
    },
  });

  assert.equal(persisted, 0);
});

test('import real crea ciudades, es idempotente y preserva estados si no se pide reset', async () => {
  const first = await importArgentinaGeoMarket({
    dryRun: false,
    minPopulation: 10_000,
    resetOperationalStatuses: false,
    sampleSize: 10,
  }, deps);

  assert.equal(first.summary.citiesCreated, 3);

  const createdBerisso = await prisma.geoCity.findFirstOrThrow({
    where: {
      slug: 'berisso',
      province: { slug: 'buenos-aires' },
    },
    select: {
      id: true,
      indecCode: true,
      population: true,
      eligibleForLaunch: true,
    },
  });

  assert.equal(createdBerisso.indecCode, '06098010');
  assert.equal(createdBerisso.population, 101263);
  assert.equal(createdBerisso.eligibleForLaunch, true);

  const createdCaba = await prisma.geoCity.findFirstOrThrow({
    where: {
      slug: 'caba-comuna-1',
      province: { slug: 'ciudad-autonoma-de-buenos-aires' },
    },
    select: {
      id: true,
      population: true,
      discoveryStatus: true,
      discoveryRunCount: true,
    },
  });

  assert.equal(createdCaba.population, null);

  await prisma.geoCity.update({
    where: { id: createdCaba.id },
    data: {
      discoveryStatus: 'IMPORTED',
      discoveryRunCount: 4,
    },
  });

  const second = await importArgentinaGeoMarket({
    dryRun: false,
    minPopulation: 10_000,
    resetOperationalStatuses: false,
    sampleSize: 10,
  }, deps);

  assert.equal(second.summary.citiesCreated, 0);
  assert.equal(second.summary.citiesUpdated, 3);

  const persistedCaba = await prisma.geoCity.findUniqueOrThrow({
    where: { id: createdCaba.id },
    select: {
      discoveryStatus: true,
      discoveryRunCount: true,
    },
  });

  assert.equal(persistedCaba.discoveryStatus, 'IMPORTED');
  assert.equal(persistedCaba.discoveryRunCount, 4);
});

test('import real desambigua localidades repetidas dentro de la misma provincia', async () => {
  const duplicateDeps: ArgentinaGeoImportDependencies = {
    async loadGeoRefProvinces() {
      return [
        { id: '10', nombre: 'Catamarca' },
      ];
    },
    async loadGeoRefCensusLocalities() {
      return [
        {
          id: '10007020',
          nombre: 'Colpes',
          provincia: { id: '10', nombre: 'Catamarca' },
          departamento: { id: '10007', nombre: 'Ambato' },
          municipio: { id: '100007', nombre: 'La Puerta' },
          centroide: { lat: -28.02, lon: -65.88 },
        },
        {
          id: '10084030',
          nombre: 'Colpes',
          provincia: { id: '10', nombre: 'Catamarca' },
          departamento: { id: '10084', nombre: 'Poman' },
          municipio: { id: '100084', nombre: 'Saujil' },
          centroide: { lat: -28.31, lon: -66.21 },
        },
      ];
    },
    async loadLocalityCatalog() {
      return [
        {
          jurisdictionCode: '10',
          jurisdictionName: 'Catamarca',
          departmentCode: '10007',
          departmentName: 'Ambato',
          localityCode: '10007020',
          localityName: 'Colpes',
          governmentLocalCode: '100007',
          governmentLocalName: 'La Puerta',
        },
        {
          jurisdictionCode: '10',
          jurisdictionName: 'Catamarca',
          departmentCode: '10084',
          departmentName: 'Poman',
          localityCode: '10084030',
          localityName: 'Colpes',
          governmentLocalCode: '100084',
          governmentLocalName: 'Saujil',
        },
      ];
    },
    async loadPopulationRows() {
      return [
        { label: 'Colpes', population: 1200 },
        { label: 'Colpes', population: 1400 },
      ];
    },
  };

  const result = await importArgentinaGeoMarket({
    dryRun: false,
    minPopulation: 10_000,
    resetOperationalStatuses: false,
    sampleSize: 10,
  }, duplicateDeps);

  assert.equal(result.summary.citiesCreated, 2);

  const persisted = await prisma.geoCity.findMany({
    where: {
      name: 'Colpes',
      province: { slug: 'catamarca' },
    },
    select: {
      georefId: true,
      slug: true,
    },
    orderBy: {
      slug: 'asc',
    },
  });

  assert.equal(persisted.length, 2);
  assert.deepEqual(persisted.map((item) => item.slug), ['colpes-ambato', 'colpes-poman']);
  assert.deepEqual(persisted.map((item) => item.georefId), ['10007020', '10084030']);
});