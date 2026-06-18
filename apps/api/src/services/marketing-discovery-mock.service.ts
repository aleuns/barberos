import { createHash } from 'node:crypto';
import type { BuiltDiscoveryQuery } from './marketing-discovery-query.service';

export type MarketingDiscoveryCandidate = {
  sourceExternalId: string;
  businessName: string;
  businessType: string;
  address: string | null;
  phone: string | null;
  whatsapp: string | null;
  email: string | null;
  instagram: string | null;
  website: string | null;
  sourceUrl: string | null;
  latitude: number | null;
  longitude: number | null;
  rating: number | null;
  reviewsCount: number | null;
};

function buildStableSuffix(value: string) {
  return createHash('sha1').update(value).digest('hex').slice(0, 10);
}

export async function runMockMarketingDiscovery(input: {
  cityName: string;
  provinceName: string;
  latitude?: number | null;
  longitude?: number | null;
  queries: BuiltDiscoveryQuery[];
}) {
  const candidates: MarketingDiscoveryCandidate[] = [];

  for (const [index, query] of input.queries.entries()) {
    const suffix = buildStableSuffix(`${query.textQuery}-${index}`);
    const baseLatitude = input.latitude ?? -34.6037;
    const baseLongitude = input.longitude ?? -58.3816;

    candidates.push({
      sourceExternalId: `mock-place-${suffix}`,
      businessName: `${query.term} ${input.cityName} Studio ${index + 1}`,
      businessType: query.businessType,
      address: `${input.cityName}, ${input.provinceName}`,
      phone: `54911${String(index + 1).padStart(8, '0')}`,
      whatsapp: `54911${String(index + 1).padStart(8, '0')}`,
      email: `contacto-${suffix}@example.com`,
      instagram: `@${query.term.replace(/\s+/g, '').toLowerCase()}_${suffix.slice(0, 5)}`,
      website: `https://${suffix}.barberos-fashion-prospect.test`,
      sourceUrl: `https://maps.google.com/?q=${encodeURIComponent(query.textQuery)}`,
      latitude: Number((baseLatitude + index * 0.001).toFixed(6)),
      longitude: Number((baseLongitude + index * 0.001).toFixed(6)),
      rating: 4.2,
      reviewsCount: 12 + index,
    });

    candidates.push({
      sourceExternalId: `mock-place-nocontact-${suffix}`,
      businessName: `${query.term} ${input.cityName} Sin Contacto ${index + 1}`,
      businessType: query.businessType,
      address: `${input.cityName}, ${input.provinceName}`,
      phone: null,
      whatsapp: null,
      email: null,
      instagram: null,
      website: null,
      sourceUrl: `https://maps.google.com/?q=${encodeURIComponent(`${query.textQuery} sin contacto`)}`,
      latitude: Number((baseLatitude + index * 0.0015).toFixed(6)),
      longitude: Number((baseLongitude + index * 0.0015).toFixed(6)),
      rating: null,
      reviewsCount: null,
    });
  }

  return candidates;
}