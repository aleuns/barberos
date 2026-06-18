import process from 'node:process';
import { PrismaClient } from '@prisma/client';
import { resolveCityEligibility, resolveMarketingMarketTier } from '../services/geo-market.service';

const prisma = new PrismaClient();

type GeoRefProvince = {
  id?: string;
  nombre: string;
};

type GeoRefCity = {
  id?: string;
  nombre: string;
  provincia?: {
    id?: string;
    nombre: string;
  };
  centroide?: {
    lat?: number;
    lon?: number;
  };
};

function slugify(value: string) {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

async function fetchJson<T>(url: string): Promise<T> {
  const response = await fetch(url, {
    headers: {
      Accept: 'application/json',
    },
  });

  if (!response.ok) {
    throw new Error(`GeoRef respondió ${response.status} para ${url}`);
  }

  return response.json() as Promise<T>;
}

async function loadProvinces() {
  const payload = await fetchJson<{ provincias: GeoRefProvince[] }>('https://infra.datos.gob.ar/georef/provincias.json');
  return payload.provincias;
}

async function loadCities() {
  const payload = await fetchJson<{ localidades: GeoRefCity[] }>('https://infra.datos.gob.ar/georef/localidades.json');
  return payload.localidades;
}

async function main() {
  console.log('Importando provincias y localidades argentinas desde GeoRef...');

  const [provinces, cities] = await Promise.all([loadProvinces(), loadCities()]);
  const provinceByGeorefId = new Map<string, string>();
  let importedProvinces = 0;

  for (const province of provinces) {
    const record = await prisma.geoProvince.upsert({
      where: {
        slug: slugify(province.nombre),
      },
      update: {
        name: province.nombre,
        georefId: province.id ?? null,
        countryCode: 'AR',
      },
      create: {
        name: province.nombre,
        slug: slugify(province.nombre),
        georefId: province.id ?? null,
        countryCode: 'AR',
      },
      select: {
        id: true,
      },
    });

    if (province.id) {
      provinceByGeorefId.set(province.id, record.id);
    }

    importedProvinces += 1;
  }

  let importedCities = 0;
  let skippedCities = 0;

  for (const city of cities) {
    const provinceName = city.provincia?.nombre?.trim();
    const provinceGeorefId = city.provincia?.id?.trim();
    const provinceId = (provinceGeorefId ? provinceByGeorefId.get(provinceGeorefId) : null)
      ?? (provinceName
        ? await prisma.geoProvince.findUnique({
          where: { slug: slugify(provinceName) },
          select: { id: true },
        }).then((record) => record?.id ?? null)
        : null);

    if (!provinceId) {
      skippedCities += 1;
      continue;
    }

    const population = null;
    await prisma.geoCity.upsert({
      where: {
        provinceId_slug: {
          provinceId,
          slug: slugify(city.nombre),
        },
      },
      update: {
        name: city.nombre,
        countryCode: 'AR',
        georefId: city.id ?? null,
        population,
        populationYear: null,
        populationSource: null,
        eligibleForLaunch: resolveCityEligibility(population),
        marketTier: resolveMarketingMarketTier(population),
        latitude: city.centroide?.lat ?? null,
        longitude: city.centroide?.lon ?? null,
      },
      create: {
        provinceId,
        name: city.nombre,
        slug: slugify(city.nombre),
        countryCode: 'AR',
        georefId: city.id ?? null,
        population,
        populationYear: null,
        populationSource: null,
        eligibleForLaunch: resolveCityEligibility(population),
        marketTier: resolveMarketingMarketTier(population),
        latitude: city.centroide?.lat ?? null,
        longitude: city.centroide?.lon ?? null,
      },
    });
    importedCities += 1;
  }

  console.log(`Provincias sincronizadas: ${importedProvinces}`);
  console.log(`Localidades sincronizadas: ${importedCities}`);
  console.log(`Localidades omitidas sin provincia resoluble: ${skippedCities}`);
}

void main()
  .catch((error) => {
    console.error(error instanceof Error ? error.message : 'No pudimos importar la geografía argentina.');
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });