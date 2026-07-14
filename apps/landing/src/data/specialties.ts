import { buildCommercialRegisterHref } from './register';
import { landingApiUrl } from './config';

export type PublicSpecialtyCard = {
  id: string;
  areaId: string;
  slug: string;
  name: string;
  pluralName: string | null;
  status: 'ACTIVE' | 'INACTIVE';
  summary: string | null;
  heroTitle: string | null;
  canonicalPath: string | null;
  displayOrder: number;
};

export type PublicSpecialtyArea = {
  id: string;
  slug: string;
  name: string;
  description: string | null;
  displayOrder: number;
  specialties: PublicSpecialtyCard[];
};

export type PublicSpecialtyFaqItem = {
  question: string;
  answer: string;
};

export type PublicSpecialtyDetail = {
  id: string;
  slug: string;
  name: string;
  pluralName: string | null;
  aliases: string[];
  seoTitle: string | null;
  seoDescription: string | null;
  heroTitle: string | null;
  heroSubtitle: string | null;
  positioning: string | null;
  painPoints: string[];
  adaptedFeatures: string[];
  exampleServices: string[];
  serviceCategories: string[];
  recommendedPlan: string | null;
  benefitCode: string;
  campaignCode: string | null;
  primaryCtaLabel: string | null;
  secondaryCtaLabel: string | null;
  canonicalPath: string | null;
  sitemapPriority: number | null;
  sitemapChangefreq: string | null;
  faq: PublicSpecialtyFaqItem[];
  area: {
    id: string;
    slug: string;
    name: string;
    description: string | null;
    displayOrder: number;
  };
};

export const prioritizedSpecialtySlugs = [
  'peluqueria',
  'barberia',
  'manicuria-y-unas',
  'depilacion-con-cera',
  'pestanas-y-cejas',
  'estetica',
  'masajes',
  'spa',
] as const;

function buildCampaignFallback(slug: string) {
  return `SEO_${slug.replace(/-/g, '_').toUpperCase()}`;
}

export async function fetchPublicSpecialtyAreas() {
  const response = await fetch(`${landingApiUrl}/public/specialty-areas`);
  if (!response.ok) {
    throw new Error('No pudimos cargar las especialidades públicas.');
  }

  const payload = await response.json() as { items?: PublicSpecialtyArea[] };
  return payload.items ?? [];
}

export async function fetchPublicSpecialtyBySlug(slug: string) {
  const response = await fetch(`${landingApiUrl}/public/specialties/${encodeURIComponent(slug)}`);
  if (response.status === 404) {
    return null;
  }

  if (!response.ok) {
    throw new Error('No pudimos cargar la especialidad pública.');
  }

  const payload = await response.json() as { specialty?: PublicSpecialtyDetail };
  return payload.specialty ?? null;
}

export function buildSpecialtyRegisterHref(specialty: Pick<PublicSpecialtyDetail, 'slug' | 'benefitCode' | 'campaignCode'>) {
  const href = buildCommercialRegisterHref({
    plan: 'PROFESSIONAL',
    benefitCode: specialty.benefitCode || 'LANDING30',
    campaignCode: specialty.campaignCode || buildCampaignFallback(specialty.slug),
  });
  const url = new URL(href);
  url.searchParams.set('specialty', specialty.slug);
  return url.toString();
}

export function pickFeaturedSpecialties(areas: PublicSpecialtyArea[]) {
  const rank = new Map<string, number>(prioritizedSpecialtySlugs.map((slug, index) => [slug, index]));
  const all = areas.flatMap((area) => area.specialties);
  return [...all]
    .sort((left, right) => {
      const leftRank = rank.get(left.slug) ?? Number.MAX_SAFE_INTEGER;
      const rightRank = rank.get(right.slug) ?? Number.MAX_SAFE_INTEGER;
      if (leftRank !== rightRank) {
        return leftRank - rightRank;
      }

      if (left.displayOrder !== right.displayOrder) {
        return left.displayOrder - right.displayOrder;
      }

      return left.name.localeCompare(right.name);
    })
    .slice(0, 8);
}

export function buildSpecialtySitemapEntries(areas: PublicSpecialtyArea[]) {
  return areas
    .flatMap((area) => area.specialties)
    .map((specialty) => ({
      slug: specialty.slug,
      canonicalPath: specialty.canonicalPath || `/especialidades/${specialty.slug}`,
    }));
}