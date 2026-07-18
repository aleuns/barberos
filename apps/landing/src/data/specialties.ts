import { buildCommercialRegisterHref } from './register';
import { landingApiUrl, marketingSiteId } from './config';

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

const prioritizedSpecialtySlugsBySite = {
  main: [
    'peluqueria',
    'psicologia',
    'kinesiologia',
    'barberia',
    'estetica',
    'fonoaudiologia',
    'masajes',
    'manicuria-y-unas',
  ],
  salon: [
    'peluqueria',
    'barberia',
    'manicuria-y-unas',
    'depilacion-con-cera',
    'pestanas-y-cejas',
    'estetica',
    'masajes',
    'spa',
  ],
  consulta: [
    'psicologia',
    'kinesiologia',
    'fonoaudiologia',
    'terapia-ocupacional',
    'terapia-de-pareja-y-familiar',
    'psicopedagogia',
    'orientacion-vocacional',
    'podologia',
  ],
} as const;

export const prioritizedSpecialtySlugs = prioritizedSpecialtySlugsBySite[marketingSiteId];

function buildCampaignFallback(slug: string) {
  return `SEO_${slug.replace(/-/g, '_').toUpperCase()}`;
}

export async function fetchPublicSpecialtyAreas() {
  const query = new URLSearchParams({ site: marketingSiteId });
  const response = await fetch(`${landingApiUrl}/public/specialty-areas?${query.toString()}`);
  if (!response.ok) {
    throw new Error('No pudimos cargar las especialidades públicas.');
  }

  const payload = await response.json() as { items?: PublicSpecialtyArea[] };
  return payload.items ?? [];
}

export async function fetchPublicSpecialtyBySlug(slug: string) {
  const query = new URLSearchParams({ site: marketingSiteId });
  const response = await fetch(`${landingApiUrl}/public/specialties/${encodeURIComponent(slug)}?${query.toString()}`);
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
  return buildCommercialRegisterHref({
    plan: 'PROFESSIONAL',
    benefitCode: specialty.benefitCode || 'LANDING30',
    campaignCode: specialty.campaignCode || buildCampaignFallback(specialty.slug),
    specialtySlug: specialty.slug,
  });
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