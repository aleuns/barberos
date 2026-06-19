import { MarketingCityDiscoveryStatus, MarketingCityOutreachStatus, MarketingMarketTier, Prisma } from '@prisma/client';
import { prisma } from '../lib/prisma';

const MIN_ELIGIBLE_POPULATION = 10_000;
let geoMarketStorageWarningLogged = false;

type PreviewGeoSeed = {
  province: {
    code: string;
    name: string;
    slug: string;
  };
  city: {
    name: string;
    slug: string;
    latitude: number;
    longitude: number;
    population: number;
    populationYear: number;
    populationSource: string;
  };
};

const PREVIEW_GEO_SEEDS: PreviewGeoSeed[] = [
  {
    province: {
      code: 'C',
      name: 'Ciudad Autonoma de Buenos Aires',
      slug: 'ciudad-autonoma-de-buenos-aires',
    },
    city: {
      name: 'Buenos Aires',
      slug: 'buenos-aires',
      latitude: -34.6037,
      longitude: -58.3816,
      population: 3121707,
      populationYear: 2022,
      populationSource: 'PREVIEW_MANUAL',
    },
  },
  {
    province: {
      code: 'B',
      name: 'Buenos Aires',
      slug: 'buenos-aires',
    },
    city: {
      name: 'La Plata',
      slug: 'la-plata',
      latitude: -34.9205,
      longitude: -57.9536,
      population: 755568,
      populationYear: 2022,
      populationSource: 'PREVIEW_MANUAL',
    },
  },
  {
    province: {
      code: 'X',
      name: 'Cordoba',
      slug: 'cordoba',
    },
    city: {
      name: 'Cordoba',
      slug: 'cordoba',
      latitude: -31.4201,
      longitude: -64.1888,
      population: 1565112,
      populationYear: 2022,
      populationSource: 'PREVIEW_MANUAL',
    },
  },
  {
    province: {
      code: 'S',
      name: 'Santa Fe',
      slug: 'santa-fe',
    },
    city: {
      name: 'Rosario',
      slug: 'rosario',
      latitude: -32.9442,
      longitude: -60.6505,
      population: 1345623,
      populationYear: 2022,
      populationSource: 'PREVIEW_MANUAL',
    },
  },
  {
    province: {
      code: 'M',
      name: 'Mendoza',
      slug: 'mendoza',
    },
    city: {
      name: 'Mendoza',
      slug: 'mendoza',
      latitude: -32.8895,
      longitude: -68.8458,
      population: 115041,
      populationYear: 2022,
      populationSource: 'PREVIEW_MANUAL',
    },
  },
];

export function resolveMarketingMarketTier(population?: number | null, minEligiblePopulation = MIN_ELIGIBLE_POPULATION) {
  if (!population || population < minEligiblePopulation) {
    return MarketingMarketTier.MICRO;
  }

  if (population < 50_000) {
    return MarketingMarketTier.SMALL;
  }

  if (population < 250_000) {
    return MarketingMarketTier.MEDIUM;
  }

  if (population < 1_000_000) {
    return MarketingMarketTier.LARGE;
  }

  return MarketingMarketTier.STRATEGIC;
}

export function resolveCityEligibility(population?: number | null, minEligiblePopulation = MIN_ELIGIBLE_POPULATION) {
  return typeof population === 'number' && population >= minEligiblePopulation;
}

export function isGeoMarketStorageUnavailable(error: unknown) {
  if (!(error instanceof Prisma.PrismaClientKnownRequestError) || !['P2021', 'P2022'].includes(error.code)) {
    return false;
  }

  if (typeof error.meta?.modelName === 'string') {
    return ['GeoProvince', 'GeoCity'].includes(error.meta.modelName);
  }

  return /GeoProvince|GeoCity/.test(error.message);
}

function logGeoMarketStorageWarning() {
  if (geoMarketStorageWarningLogged) {
    return;
  }

  geoMarketStorageWarningLogged = true;
  console.warn('[geo-market] Geographic storage is unavailable. Returning empty geo lists until the database schema is updated.');
}

export function buildGeoCityWhere(input: {
  provinceId?: string;
  eligibleOnly?: boolean;
  discoveryStatus?: MarketingCityDiscoveryStatus;
  outreachStatus?: MarketingCityOutreachStatus;
  search?: string;
}): Prisma.GeoCityWhereInput {
  const search = input.search?.trim();

  return {
    provinceId: input.provinceId,
    eligibleForLaunch: input.eligibleOnly ? true : undefined,
    discoveryStatus: input.discoveryStatus,
    outreachStatus: input.outreachStatus,
    ...(search
      ? {
        OR: [
          { name: { contains: search, mode: 'insensitive' } },
          { slug: { contains: search, mode: 'insensitive' } },
          { province: { name: { contains: search, mode: 'insensitive' } } },
        ],
      }
      : {}),
  };
}

export async function listGeoProvinces() {
  try {
    return await prisma.geoProvince.findMany({
      include: {
        _count: {
          select: {
            cities: true,
          },
        },
      },
      orderBy: [
        { name: 'asc' },
      ],
    });
  } catch (error) {
    if (isGeoMarketStorageUnavailable(error)) {
      logGeoMarketStorageWarning();
      return [];
    }

    throw error;
  }
}

export async function listGeoCities(input: {
  provinceId?: string;
  eligibleOnly?: boolean;
  discoveryStatus?: MarketingCityDiscoveryStatus;
  outreachStatus?: MarketingCityOutreachStatus;
  search?: string;
  take?: number;
}) {
  try {
    return await prisma.geoCity.findMany({
      where: buildGeoCityWhere(input),
      include: {
        province: {
          select: {
            id: true,
            name: true,
            slug: true,
            code: true,
            countryCode: true,
          },
        },
      },
      orderBy: [
        { eligibleForLaunch: 'desc' },
        { population: 'desc' },
        { province: { name: 'asc' } },
        { name: 'asc' },
      ],
      take: input.take ?? 200,
    });
  } catch (error) {
    if (isGeoMarketStorageUnavailable(error)) {
      logGeoMarketStorageWarning();
      return [];
    }

    throw error;
  }
}

export async function bootstrapPreviewGeoMarket(input?: { resetOperationalStatuses?: boolean }) {
  const resetOperationalStatuses = input?.resetOperationalStatuses === true;
  let provincesCreated = 0;
  let provincesUpdated = 0;
  let citiesCreated = 0;
  let citiesUpdated = 0;
  const cityIds: string[] = [];

  for (const seed of PREVIEW_GEO_SEEDS) {
    const existingProvince = await prisma.geoProvince.findUnique({
      where: { slug: seed.province.slug },
      select: { id: true },
    });

    const province = existingProvince
      ? await prisma.geoProvince.update({
        where: { id: existingProvince.id },
        data: {
          countryCode: 'AR',
          code: seed.province.code,
          name: seed.province.name,
        },
        select: { id: true },
      })
      : await prisma.geoProvince.create({
        data: {
          countryCode: 'AR',
          code: seed.province.code,
          name: seed.province.name,
          slug: seed.province.slug,
        },
        select: { id: true },
      });

    if (existingProvince) {
      provincesUpdated += 1;
    } else {
      provincesCreated += 1;
    }

    const existingCity = await prisma.geoCity.findUnique({
      where: {
        provinceId_slug: {
          provinceId: province.id,
          slug: seed.city.slug,
        },
      },
      select: {
        id: true,
      },
    });

    const cityData: Prisma.GeoCityUncheckedCreateInput = {
      provinceId: province.id,
      countryCode: 'AR',
      name: seed.city.name,
      slug: seed.city.slug,
      population: seed.city.population,
      populationYear: seed.city.populationYear,
      populationSource: seed.city.populationSource,
      eligibleForLaunch: resolveCityEligibility(seed.city.population),
      marketTier: resolveMarketingMarketTier(seed.city.population),
      latitude: seed.city.latitude,
      longitude: seed.city.longitude,
    };

    const city = existingCity
      ? await prisma.geoCity.update({
        where: { id: existingCity.id },
        data: {
          countryCode: cityData.countryCode,
          name: cityData.name,
          population: cityData.population,
          populationYear: cityData.populationYear,
          populationSource: cityData.populationSource,
          eligibleForLaunch: cityData.eligibleForLaunch,
          marketTier: cityData.marketTier,
          latitude: cityData.latitude,
          longitude: cityData.longitude,
          ...(resetOperationalStatuses
            ? {
              discoveryStatus: MarketingCityDiscoveryStatus.NOT_DISCOVERED,
              discoveredAt: null,
              discoveryForcedAt: null,
              discoveryRunCount: 0,
              outreachStatus: MarketingCityOutreachStatus.NOT_STARTED,
              outreachStartedAt: null,
              outreachExhaustedAt: null,
            }
            : {}),
        },
        select: { id: true },
      })
      : await prisma.geoCity.create({
        data: cityData,
        select: { id: true },
      });

    if (existingCity) {
      citiesUpdated += 1;
    } else {
      citiesCreated += 1;
    }

    cityIds.push(city.id);
  }

  const items = await prisma.geoCity.findMany({
    where: {
      id: { in: cityIds },
    },
    include: {
      province: {
        select: {
          id: true,
          name: true,
          slug: true,
          code: true,
          countryCode: true,
        },
      },
    },
    orderBy: [
      { population: 'desc' },
      { name: 'asc' },
    ],
  });

  return {
    summary: {
      provincesCreated,
      provincesUpdated,
      citiesCreated,
      citiesUpdated,
      resetOperationalStatuses,
    },
    items,
  };
}

export async function findNextEligibleGeoCity() {
  return prisma.geoCity.findFirst({
    where: {
      eligibleForLaunch: true,
      discoveryStatus: MarketingCityDiscoveryStatus.NOT_DISCOVERED,
    },
    include: {
      province: {
        select: {
          id: true,
          name: true,
          slug: true,
        },
      },
    },
    orderBy: [
      { population: 'desc' },
      { province: { name: 'asc' } },
      { name: 'asc' },
    ],
  });
}