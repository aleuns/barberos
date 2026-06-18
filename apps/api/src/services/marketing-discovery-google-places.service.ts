import { env } from '../lib/env';
import type { BuiltDiscoveryQuery } from './marketing-discovery-query.service';
import type { MarketingDiscoveryCandidate } from './marketing-discovery-mock.service';

type GooglePlacesTextSearchPlace = {
  id?: string;
  displayName?: {
    text?: string;
  };
  formattedAddress?: string;
  internationalPhoneNumber?: string;
  nationalPhoneNumber?: string;
  websiteUri?: string;
  googleMapsUri?: string;
  location?: {
    latitude?: number;
    longitude?: number;
  };
  rating?: number;
  userRatingCount?: number;
  primaryTypeDisplayName?: {
    text?: string;
  };
};

type GooglePlacesTextSearchResponse = {
  places?: GooglePlacesTextSearchPlace[];
};

function getGooglePlacesApiKey() {
  if (!env.GOOGLE_PLACES_API_KEY) {
    throw new Error('Falta GOOGLE_PLACES_API_KEY para usar el provider real de discovery.');
  }

  return env.GOOGLE_PLACES_API_KEY;
}

function mapGooglePlaceToCandidate(place: GooglePlacesTextSearchPlace, query: BuiltDiscoveryQuery): MarketingDiscoveryCandidate | null {
  const businessName = place.displayName?.text?.trim();
  const sourceExternalId = place.id?.trim();

  if (!businessName || !sourceExternalId) {
    return null;
  }

  return {
    sourceExternalId,
    businessName,
    businessType: query.businessType,
    address: place.formattedAddress?.trim() || null,
    phone: place.internationalPhoneNumber?.trim() || place.nationalPhoneNumber?.trim() || null,
    whatsapp: place.internationalPhoneNumber?.trim() || place.nationalPhoneNumber?.trim() || null,
    email: null,
    instagram: null,
    website: place.websiteUri?.trim() || null,
    sourceUrl: place.googleMapsUri?.trim() || null,
    latitude: typeof place.location?.latitude === 'number' ? place.location.latitude : null,
    longitude: typeof place.location?.longitude === 'number' ? place.location.longitude : null,
    rating: typeof place.rating === 'number' ? place.rating : null,
    reviewsCount: typeof place.userRatingCount === 'number' ? place.userRatingCount : null,
  };
}

export async function runGooglePlacesMarketingDiscovery(input: {
  cityName: string;
  provinceName: string;
  queries: BuiltDiscoveryQuery[];
}) {
  const apiKey = getGooglePlacesApiKey();
  const candidates: MarketingDiscoveryCandidate[] = [];

  for (const query of input.queries) {
    const response = await fetch(`${env.GOOGLE_PLACES_BASE_URL}/places:searchText`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Goog-Api-Key': apiKey,
        'X-Goog-FieldMask': [
          'places.id',
          'places.displayName',
          'places.formattedAddress',
          'places.internationalPhoneNumber',
          'places.nationalPhoneNumber',
          'places.websiteUri',
          'places.googleMapsUri',
          'places.location',
          'places.rating',
          'places.userRatingCount',
        ].join(','),
      },
      body: JSON.stringify({
        textQuery: query.textQuery,
        languageCode: 'es-AR',
        regionCode: 'AR',
        pageSize: 20,
      }),
    });

    const raw = await response.text();
    const payload = raw ? JSON.parse(raw) as GooglePlacesTextSearchResponse : {};

    if (!response.ok) {
      throw new Error(`GOOGLE_PLACES_REQUEST_FAILED:${response.status}`);
    }

    for (const place of payload.places ?? []) {
      const candidate = mapGooglePlaceToCandidate(place, query);
      if (candidate) {
        candidates.push(candidate);
      }
    }
  }

  return candidates;
}