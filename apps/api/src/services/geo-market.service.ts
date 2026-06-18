import { MarketingCityDiscoveryStatus, MarketingCityOutreachStatus, MarketingMarketTier, Prisma } from '@prisma/client';
import { prisma } from '../lib/prisma';

const MIN_ELIGIBLE_POPULATION = 10_000;

export function resolveMarketingMarketTier(population?: number | null) {
  if (!population || population < MIN_ELIGIBLE_POPULATION) {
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

export function resolveCityEligibility(population?: number | null) {
  return typeof population === 'number' && population >= MIN_ELIGIBLE_POPULATION;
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
  return prisma.geoProvince.findMany({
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
}

export async function listGeoCities(input: {
  provinceId?: string;
  eligibleOnly?: boolean;
  discoveryStatus?: MarketingCityDiscoveryStatus;
  outreachStatus?: MarketingCityOutreachStatus;
  search?: string;
  take?: number;
}) {
  return prisma.geoCity.findMany({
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