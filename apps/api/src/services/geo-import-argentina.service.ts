import { Prisma, type GeoCity, type GeoProvince } from '@prisma/client';
import { read, utils } from 'xlsx';
import { prisma } from '../lib/prisma';
import { resolveCityEligibility, resolveMarketingMarketTier } from './geo-market.service';

const DEFAULT_MIN_POPULATION = 10_000;
const DEFAULT_COUNTRY_CODE = 'AR';
const POPULATION_YEAR = 2022;
const POPULATION_SOURCE = 'INDEC_REDATAM_CPV2022';
const CATALOG_SOURCE = 'INDEC_CODIGOS_LOCALIDADES_2022';

type GeoRefProvince = {
  id?: string;
  nombre: string;
};

type GeoRefCensusLocality = {
  id?: string;
  nombre: string;
  provincia?: {
    id?: string;
    nombre: string;
  };
  departamento?: {
    id?: string;
    nombre: string;
  };
  municipio?: {
    id?: string;
    nombre: string;
  };
  centroide?: {
    lat?: number;
    lon?: number;
  };
};

type ArgentinaLocalityCatalogRow = {
  jurisdictionCode: string;
  jurisdictionName: string;
  departmentCode: string;
  departmentName: string;
  localityCode: string;
  localityName: string;
  governmentLocalCode: string;
  governmentLocalName: string;
};

type ArgentinaPopulationRow = {
  label: string;
  population: number;
};

export type ArgentinaGeoImportInput = {
  dryRun?: boolean;
  minPopulation?: number;
  resetOperationalStatuses?: boolean;
  sampleSize?: number;
};

export type ArgentinaGeoImportSummary = {
  dryRun: boolean;
  minPopulation: number;
  resetOperationalStatuses: boolean;
  provincesDiscovered: number;
  provincesCreated: number;
  provincesUpdated: number;
  citiesDiscovered: number;
  citiesCreated: number;
  citiesUpdated: number;
  citiesSkippedMissingProvince: number;
  catalogMatched: number;
  catalogAmbiguous: number;
  catalogMissing: number;
  populationMatched: number;
  populationAmbiguous: number;
  populationMissing: number;
  eligibleCities: number;
};

export type ArgentinaGeoImportSampleCity = {
  province: string;
  city: string;
  georefId: string | null;
  indecCode: string | null;
  population: number | null;
  eligibleForLaunch: boolean;
  marketTier: ReturnType<typeof resolveMarketingMarketTier>;
  existing: boolean;
};

export type ArgentinaGeoImportResult = {
  summary: ArgentinaGeoImportSummary;
  sampleCities: ArgentinaGeoImportSampleCity[];
};

export type ArgentinaGeoImportDependencies = {
  loadGeoRefProvinces: () => Promise<GeoRefProvince[]>;
  loadGeoRefCensusLocalities: () => Promise<GeoRefCensusLocality[]>;
  loadLocalityCatalog: () => Promise<ArgentinaLocalityCatalogRow[]>;
  loadPopulationRows: () => Promise<ArgentinaPopulationRow[]>;
};

type PreparedCatalogRow = ArgentinaLocalityCatalogRow & {
  provinceKey: string;
  cityKey: string;
  departmentKey: string;
  municipalityKey: string;
  populationLookupKey: string;
};

type PreparedLocality = {
  source: GeoRefCensusLocality;
  sourceKey: string;
  provinceName: string;
  provinceKey: string;
  provinceGeorefId: string | null;
  cityName: string;
  citySlug: string;
  cityKey: string;
  departmentKey: string;
  municipalityKey: string;
  georefId: string | null;
  latitude: number | null;
  longitude: number | null;
};

function slugify(value: string) {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function normalizeLabel(value?: string | null) {
  return slugify(value ?? '');
}

function decodeHtmlEntities(value: string) {
  return value.replace(/&(#x?[0-9a-fA-F]+|[a-zA-Z]+);/g, (match, entity) => {
    if (entity.startsWith('#x')) {
      return String.fromCodePoint(Number.parseInt(entity.slice(2), 16));
    }

    if (entity.startsWith('#')) {
      return String.fromCodePoint(Number.parseInt(entity.slice(1), 10));
    }

    switch (entity) {
      case 'amp': return '&';
      case 'apos': return "'";
      case 'quot': return '"';
      case 'lt': return '<';
      case 'gt': return '>';
      case 'nbsp': return ' ';
      case 'Aacute': return 'A';
      case 'aacute': return 'a';
      case 'Eacute': return 'E';
      case 'eacute': return 'e';
      case 'Iacute': return 'I';
      case 'iacute': return 'i';
      case 'Oacute': return 'O';
      case 'oacute': return 'o';
      case 'Uacute': return 'U';
      case 'uacute': return 'u';
      case 'Ntilde': return 'N';
      case 'ntilde': return 'n';
      case 'uuml': return 'u';
      default: return match;
    }
  }).replace(/\s+/g, ' ').trim();
}

function parsePopulation(value: string) {
  const normalized = value.replace(/[^0-9-]+/g, '');
  if (!normalized) {
    return null;
  }

  const parsed = Number.parseInt(normalized, 10);
  return Number.isFinite(parsed) ? parsed : null;
}

function toTrimmedString(value: unknown) {
  return typeof value === 'string' ? value.trim() : '';
}

function buildPopulationLookupKey(row: Pick<ArgentinaLocalityCatalogRow, 'jurisdictionCode' | 'localityName'>) {
  if (row.jurisdictionCode === '02' && /^caba\s*-\s*comuna\s+\d+$/i.test(row.localityName.trim())) {
    return normalizeLabel('Ciudad de Buenos Aires');
  }

  return normalizeLabel(row.localityName);
}

function buildCatalogRowsByKey(rows: PreparedCatalogRow[]) {
  const map = new Map<string, PreparedCatalogRow[]>();

  for (const row of rows) {
    const key = `${row.provinceKey}|${row.cityKey}`;
    const current = map.get(key) ?? [];
    current.push(row);
    map.set(key, current);
  }

  return map;
}

function pickCatalogRow(candidates: PreparedCatalogRow[], locality: PreparedLocality) {
  if (candidates.length <= 1) {
    return candidates[0] ?? null;
  }

  const municipalityMatches = candidates.filter((candidate) => candidate.municipalityKey && candidate.municipalityKey === locality.municipalityKey);
  if (municipalityMatches.length === 1) {
    return municipalityMatches[0];
  }

  const departmentMatches = candidates.filter((candidate) => candidate.departmentKey && candidate.departmentKey === locality.departmentKey);
  if (departmentMatches.length === 1) {
    return departmentMatches[0];
  }

  return null;
}

function prepareCatalogRow(row: ArgentinaLocalityCatalogRow): PreparedCatalogRow {
  return {
    ...row,
    provinceKey: normalizeLabel(row.jurisdictionName),
    cityKey: normalizeLabel(row.localityName),
    departmentKey: normalizeLabel(row.departmentName),
    municipalityKey: normalizeLabel(row.governmentLocalName),
    populationLookupKey: buildPopulationLookupKey(row),
  };
}

function prepareLocality(source: GeoRefCensusLocality): PreparedLocality | null {
  const provinceName = source.provincia?.nombre?.trim();
  const cityName = source.nombre?.trim();

  if (!provinceName || !cityName) {
    return null;
  }

  return {
    source,
    sourceKey: [
      normalizeLabel(provinceName),
      normalizeLabel(cityName),
      normalizeLabel(source.departamento?.nombre?.trim() || ''),
      normalizeLabel(source.municipio?.nombre?.trim() || ''),
      source.id?.trim() || '',
    ].join('|'),
    provinceName,
    provinceKey: normalizeLabel(provinceName),
    provinceGeorefId: source.provincia?.id?.trim() || null,
    cityName,
    citySlug: slugify(cityName),
    cityKey: normalizeLabel(cityName),
    departmentKey: normalizeLabel(source.departamento?.nombre?.trim() || ''),
    municipalityKey: normalizeLabel(source.municipio?.nombre?.trim() || ''),
    georefId: source.id?.trim() || null,
    latitude: typeof source.centroide?.lat === 'number' ? source.centroide.lat : null,
    longitude: typeof source.centroide?.lon === 'number' ? source.centroide.lon : null,
  };
}

function buildResolvedLocalitySlugMap(localities: PreparedLocality[]) {
  const grouped = new Map<string, PreparedLocality[]>();

  for (const locality of localities) {
    const key = `${locality.provinceKey}|${locality.citySlug}`;
    const current = grouped.get(key) ?? [];
    current.push(locality);
    grouped.set(key, current);
  }

  const resolved = new Map<string, string>();

  for (const group of grouped.values()) {
    if (group.length === 1) {
      resolved.set(group[0].sourceKey, group[0].citySlug);
      continue;
    }

    const usedSlugs = new Set<string>();
    const sortedGroup = [...group].sort((left, right) => left.sourceKey.localeCompare(right.sourceKey));

    for (const locality of sortedGroup) {
      const candidateSlugs = [
        locality.departmentKey ? `${locality.citySlug}-${locality.departmentKey}` : '',
        locality.municipalityKey ? `${locality.citySlug}-${locality.municipalityKey}` : '',
        locality.departmentKey || locality.municipalityKey
          ? `${locality.citySlug}-${locality.departmentKey || 'sin-departamento'}-${locality.municipalityKey || 'sin-municipio'}`
          : '',
        locality.georefId ? `${locality.citySlug}-${locality.georefId}` : '',
      ].filter(Boolean);

      let slug = candidateSlugs.find((candidate) => !usedSlugs.has(candidate)) ?? `${locality.citySlug}-${usedSlugs.size + 1}`;
      while (usedSlugs.has(slug)) {
        slug = `${slug}-${usedSlugs.size + 1}`;
      }

      usedSlugs.add(slug);
      resolved.set(locality.sourceKey, slug);
    }
  }

  return resolved;
}

function buildUniquePopulationMap(rows: ArgentinaPopulationRow[]) {
  const counts = new Map<string, number>();
  const populationByKey = new Map<string, number>();

  for (const row of rows) {
    const key = normalizeLabel(row.label);
    if (!key) {
      continue;
    }

    counts.set(key, (counts.get(key) ?? 0) + 1);
    populationByKey.set(key, row.population);
  }

  const unique = new Map<string, number>();
  const ambiguous = new Set<string>();

  for (const [key, count] of counts.entries()) {
    if (count === 1) {
      unique.set(key, populationByKey.get(key) ?? 0);
    } else {
      ambiguous.add(key);
    }
  }

  return { unique, ambiguous };
}

async function fetchJson<T>(url: string): Promise<T> {
  const response = await fetch(url, {
    headers: {
      Accept: 'application/json',
    },
  });

  if (!response.ok) {
    throw new Error(`No pudimos obtener ${url}: ${response.status}`);
  }

  return response.json() as Promise<T>;
}

async function fetchBuffer(url: string) {
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`No pudimos obtener ${url}: ${response.status}`);
  }

  return Buffer.from(await response.arrayBuffer());
}

async function fetchText(url: string, init?: RequestInit) {
  const response = await fetch(url, init);
  if (!response.ok) {
    throw new Error(`No pudimos obtener ${url}: ${response.status}`);
  }

  return response.text();
}

async function loadGeoRefProvincesDefault() {
  const payload = await fetchJson<{ provincias: GeoRefProvince[] }>('https://infra.datos.gob.ar/georef/provincias.json');
  return payload.provincias;
}

async function loadGeoRefCensusLocalitiesDefault() {
  const payload = await fetchJson<{ localidades_censales: GeoRefCensusLocality[] }>('https://infra.datos.gob.ar/georef/localidades_censales.json');
  return payload.localidades_censales;
}

async function loadLocalityCatalogDefault() {
  const buffer = await fetchBuffer('https://redatam.indec.gob.ar/redarg/CENSOS/CPV2022/Docs/c2022_codigos_localidades.xlsx');
  const workbook = read(buffer, { type: 'buffer' });
  const sheet = workbook.Sheets[workbook.SheetNames[0]];
  const rows = utils.sheet_to_json<Record<string, unknown>>(sheet, {
    defval: '',
  });

  return rows.map((row) => ({
    jurisdictionCode: toTrimmedString(row['Código de jurisdicción']),
    jurisdictionName: toTrimmedString(row['Jurisdicción']),
    departmentCode: toTrimmedString(row['Código de departamento']),
    departmentName: toTrimmedString(row['Departamento']),
    localityCode: toTrimmedString(row['Código de localidad']),
    localityName: toTrimmedString(row['Localidad']),
    governmentLocalCode: toTrimmedString(row['Código  de gobierno Local'] || row['Código de gobierno Local']),
    governmentLocalName: toTrimmedString(row['Gobierno local']),
  })).filter((row) => row.jurisdictionName && row.localityName);
}

async function loadPopulationRowsDefault() {
  const body = new URLSearchParams({
    MAIN: 'WebServerMain.inl',
    BASE: 'CPV2022',
    LANG: 'ESP',
    CODIGO: 'XXUSUARIOXX',
    ITEM: 'PROGVIVPART',
    MODE: 'RUN',
    CMDSET: 'RUNDEF\nTABLE PERSONA AS FREQUENCY OF VIVIENDA.CODLOC',
  });

  const outputPage = await fetchText('https://redatam.indec.gob.ar/binarg/RpWebStats.exe/CmdSet?', {
    method: 'POST',
    headers: {
      'content-type': 'application/x-www-form-urlencoded',
    },
    body,
  });

  const iframeMatch = outputPage.match(/iframe\s+src=['"]([^'"]+)['"]/i);
  if (!iframeMatch) {
    throw new Error('No pudimos resolver la salida temporal de REDATAM para población por localidad.');
  }

  const iframeUrl = new URL(iframeMatch[1], 'https://redatam.indec.gob.ar').toString();
  const tableHtml = await fetchText(iframeUrl);
  const rowRegex = /<tr>\s*<td class="c1">(?:&nbsp;|\s| )*<\/td>\s*<td class="c1">(.*?)<\/td>\s*<td class="c4">\s*([^<]+?)\s*<\/td>/gsi;
  const rows: ArgentinaPopulationRow[] = [];

  for (const match of tableHtml.matchAll(rowRegex)) {
    const label = decodeHtmlEntities(match[1].replace(/<[^>]+>/g, ' '));
    const population = parsePopulation(match[2]);
    if (!label || population == null) {
      continue;
    }

    rows.push({ label, population });
  }

  return rows;
}

const defaultDependencies: ArgentinaGeoImportDependencies = {
  loadGeoRefProvinces: loadGeoRefProvincesDefault,
  loadGeoRefCensusLocalities: loadGeoRefCensusLocalitiesDefault,
  loadLocalityCatalog: loadLocalityCatalogDefault,
  loadPopulationRows: loadPopulationRowsDefault,
};

export async function importArgentinaGeoMarket(input: ArgentinaGeoImportInput = {}, deps: ArgentinaGeoImportDependencies = defaultDependencies): Promise<ArgentinaGeoImportResult> {
  const dryRun = input.dryRun !== false;
  const minPopulation = input.minPopulation ?? DEFAULT_MIN_POPULATION;
  const resetOperationalStatuses = input.resetOperationalStatuses === true;
  const sampleSize = input.sampleSize ?? 15;

  const [sourceProvinces, sourceLocalities, catalogRows, populationRows, existingProvinces, existingCities] = await Promise.all([
    deps.loadGeoRefProvinces(),
    deps.loadGeoRefCensusLocalities(),
    deps.loadLocalityCatalog(),
    deps.loadPopulationRows(),
    prisma.geoProvince.findMany({
      select: {
        id: true,
        slug: true,
      },
    }),
    prisma.geoCity.findMany({
      select: {
        id: true,
        slug: true,
        georefId: true,
        provinceId: true,
        discoveryStatus: true,
        discoveryRunCount: true,
        outreachStatus: true,
        province: {
          select: {
            slug: true,
          },
        },
      },
    }),
  ]);

  const existingProvinceBySlug = new Map(existingProvinces.map((province) => [province.slug, province]));
  const existingCityByKey = new Map(existingCities.map((city) => [`${city.province.slug}|${city.slug}`, city]));
  const existingCityByGeorefId = new Map(existingCities.filter((city) => city.georefId).map((city) => [city.georefId as string, city]));

  const preparedCatalog = catalogRows.map(prepareCatalogRow);
  const catalogRowsByKey = buildCatalogRowsByKey(preparedCatalog);
  const provinceCodeByKey = new Map<string, string>();
  for (const row of preparedCatalog) {
    if (row.jurisdictionCode && !provinceCodeByKey.has(row.provinceKey)) {
      provinceCodeByKey.set(row.provinceKey, row.jurisdictionCode);
    }
  }

  const populationLookup = buildUniquePopulationMap(populationRows);
  const provinceByKey = new Map(sourceProvinces.map((province) => [normalizeLabel(province.nombre), province]));
  const preparedLocalities = sourceLocalities.map(prepareLocality).filter((item): item is PreparedLocality => item != null);
  const resolvedLocalitySlugBySourceKey = buildResolvedLocalitySlugMap(preparedLocalities);

  let provincesCreated = 0;
  let provincesUpdated = 0;
  let citiesCreated = 0;
  let citiesUpdated = 0;
  let citiesSkippedMissingProvince = 0;
  let catalogMatched = 0;
  let catalogAmbiguous = 0;
  let catalogMissing = 0;
  let populationMatched = 0;
  let populationAmbiguous = 0;
  let populationMissing = 0;

  const provinceIdBySlug = new Map<string, string>();
  const sampleCities: ArgentinaGeoImportSampleCity[] = [];

  for (const locality of preparedLocalities) {

    const sourceProvince = provinceByKey.get(locality.provinceKey);
    if (!sourceProvince) {
      citiesSkippedMissingProvince += 1;
      continue;
    }

    const provinceSlug = slugify(sourceProvince.nombre);
    const existingProvince = existingProvinceBySlug.get(provinceSlug) ?? null;
    const catalogCandidates = catalogRowsByKey.get(`${locality.provinceKey}|${locality.cityKey}`) ?? [];
    const catalogRow = pickCatalogRow(catalogCandidates, locality);

    if (catalogCandidates.length === 0) {
      catalogMissing += 1;
    } else if (catalogRow) {
      catalogMatched += 1;
    } else {
      catalogAmbiguous += 1;
    }

    let population: number | null = null;
    if (catalogRow) {
      if (populationLookup.unique.has(catalogRow.populationLookupKey)) {
        population = populationLookup.unique.get(catalogRow.populationLookupKey) ?? null;
        populationMatched += population == null ? 0 : 1;
      } else if (populationLookup.ambiguous.has(catalogRow.populationLookupKey)) {
        populationAmbiguous += 1;
      } else {
        populationMissing += 1;
      }
    } else {
      populationMissing += 1;
    }

    const eligibleForLaunch = resolveCityEligibility(population, minPopulation);
    const marketTier = resolveMarketingMarketTier(population, minPopulation);
    const resolvedCitySlug = resolvedLocalitySlugBySourceKey.get(locality.sourceKey) ?? locality.citySlug;
    const existingCity = (locality.georefId ? existingCityByGeorefId.get(locality.georefId) : null)
      ?? existingCityByKey.get(`${provinceSlug}|${resolvedCitySlug}`)
      ?? null;

    if (!existingProvince) {
      provincesCreated += 1;
    } else {
      provincesUpdated += 1;
    }

    if (!existingCity) {
      citiesCreated += 1;
    } else {
      citiesUpdated += 1;
    }

    if (sampleCities.length < sampleSize) {
      sampleCities.push({
        province: locality.provinceName,
        city: locality.cityName,
        georefId: locality.georefId,
        indecCode: catalogRow?.localityCode ?? null,
        population,
        eligibleForLaunch,
        marketTier,
        existing: existingCity != null,
      });
    }

    if (dryRun) {
      continue;
    }

    try {
      let provinceId = provinceIdBySlug.get(provinceSlug) ?? existingProvince?.id;

      if (!provinceId) {
        const createdProvince = await prisma.geoProvince.create({
          data: {
            countryCode: DEFAULT_COUNTRY_CODE,
            code: provinceCodeByKey.get(locality.provinceKey) ?? null,
            name: sourceProvince.nombre,
            slug: provinceSlug,
            georefId: sourceProvince.id?.trim() || locality.provinceGeorefId,
          },
          select: { id: true },
        });
        provinceId = createdProvince.id;
      } else {
        await prisma.geoProvince.update({
          where: { id: provinceId },
          data: {
            countryCode: DEFAULT_COUNTRY_CODE,
            code: provinceCodeByKey.get(locality.provinceKey) ?? null,
            name: sourceProvince.nombre,
            georefId: sourceProvince.id?.trim() || locality.provinceGeorefId,
          },
        });
      }

      provinceIdBySlug.set(provinceSlug, provinceId);

      const cityData: Prisma.GeoCityUncheckedCreateInput = {
        provinceId,
        countryCode: DEFAULT_COUNTRY_CODE,
        name: locality.cityName,
        slug: resolvedCitySlug,
        georefId: locality.georefId,
        indecCode: catalogRow?.localityCode ?? null,
        population,
        populationYear: population == null ? null : POPULATION_YEAR,
        populationSource: population == null ? null : POPULATION_SOURCE,
        eligibleForLaunch,
        marketTier,
        latitude: locality.latitude,
        longitude: locality.longitude,
      };

      if (!existingCity) {
        await prisma.geoCity.create({
          data: cityData,
        });
      } else {
        await prisma.geoCity.update({
          where: { id: existingCity.id },
          data: {
            countryCode: cityData.countryCode,
            name: cityData.name,
            slug: cityData.slug,
            georefId: cityData.georefId,
            indecCode: cityData.indecCode,
            population: cityData.population,
            populationYear: cityData.populationYear,
            populationSource: cityData.populationSource,
            eligibleForLaunch: cityData.eligibleForLaunch,
            marketTier: cityData.marketTier,
            latitude: cityData.latitude,
            longitude: cityData.longitude,
            ...(resetOperationalStatuses
              ? {
                discoveryStatus: 'NOT_DISCOVERED',
                discoveredAt: null,
                discoveryForcedAt: null,
                discoveryRunCount: 0,
                outreachStatus: 'NOT_STARTED',
                outreachStartedAt: null,
                outreachExhaustedAt: null,
              }
              : {}),
          },
        });
      }
    } catch (error) {
      const detail = error instanceof Error ? error.message : 'UNKNOWN_ERROR';
      throw new Error(`Fallo importando ${locality.provinceName} / ${locality.cityName} (${locality.georefId || 'sin-georef'}) con slug ${resolvedCitySlug}: ${detail}`);
    }
  }

  const summary: ArgentinaGeoImportSummary = {
    dryRun,
    minPopulation,
    resetOperationalStatuses,
    provincesDiscovered: sourceProvinces.length,
    provincesCreated,
    provincesUpdated,
    citiesDiscovered: sourceLocalities.length,
    citiesCreated,
    citiesUpdated,
    citiesSkippedMissingProvince,
    catalogMatched,
    catalogAmbiguous,
    catalogMissing,
    populationMatched,
    populationAmbiguous,
    populationMissing,
    eligibleCities: sampleCities.filter((city) => city.eligibleForLaunch).length,
  };

  return {
    summary,
    sampleCities,
  };
}