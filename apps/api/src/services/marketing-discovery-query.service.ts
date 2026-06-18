import { readFile } from 'node:fs/promises';
import path from 'node:path';

export type MarketingDiscoveryBusinessType =
  | 'HAIR_SALON'
  | 'BARBERSHOP'
  | 'BEAUTY_CENTER'
  | 'NAILS'
  | 'COSMETICS_STORE'
  | 'BEAUTY_SUPPLIER'
  | 'TRAINING_ACADEMY'
  | 'MIXED_BEAUTY'
  | 'UNKNOWN_BEAUTY_RELATED';

type DiscoveryConfigTerm = {
  businessType: MarketingDiscoveryBusinessType;
  queries: string[];
};

export type MarketingDiscoveryQueryConfig = {
  source: 'GOOGLE_PLACES';
  countryCode: 'AR';
  terms: DiscoveryConfigTerm[];
};

export type BuiltDiscoveryQuery = {
  businessType: MarketingDiscoveryBusinessType;
  term: string;
  textQuery: string;
};

let cachedConfig: MarketingDiscoveryQueryConfig | null = null;

async function loadQueryConfigFile() {
  const fileCandidates = [
    path.resolve(process.cwd(), 'src/modules/system/marketing-discovery/google-places-beauty-ar.json'),
    path.resolve(__dirname, '../modules/system/marketing-discovery/google-places-beauty-ar.json'),
  ];

  let lastError: unknown;
  for (const filePath of fileCandidates) {
    try {
      const fileContents = await readFile(filePath, 'utf8');
      return JSON.parse(fileContents) as MarketingDiscoveryQueryConfig;
    } catch (error) {
      lastError = error;
    }
  }

  throw lastError instanceof Error ? lastError : new Error('No pudimos leer la configuración fija de discovery.');
}

export async function getMarketingDiscoveryQueryConfig() {
  if (!cachedConfig) {
    cachedConfig = await loadQueryConfigFile();
  }

  return cachedConfig;
}

export async function buildDiscoveryQueries(input: { cityName: string; provinceName: string }) {
  const config = await getMarketingDiscoveryQueryConfig();

  return config.terms.flatMap((termGroup) => termGroup.queries.map((term) => ({
    businessType: termGroup.businessType,
    term,
    textQuery: `${term} ${input.cityName} ${input.provinceName}`.trim(),
  })));
}