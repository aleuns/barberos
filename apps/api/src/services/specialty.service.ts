import { AccountPlan, Prisma, SpecialtyStatus } from '@prisma/client';
import { prisma } from '../lib/prisma';

type DbClient = Prisma.TransactionClient | typeof prisma;

export type SpecialtyAreaSeed = {
  slug: string;
  name: string;
  description?: string | null;
  displayOrder: number;
  status?: SpecialtyStatus;
};

export type SpecialtySeed = {
  areaSlug: string;
  slug: string;
  name: string;
  pluralName?: string | null;
  aliases?: string[];
  displayOrder: number;
  status?: SpecialtyStatus;
  recommendedPlan?: AccountPlan;
  benefitCode?: string;
  campaignCode?: string | null;
  canonicalPath?: string | null;
};

const specialtyAreasSeed: SpecialtyAreaSeed[] = [
  { slug: 'estetica-y-bienestar', name: 'Estética y bienestar', displayOrder: 10 },
  { slug: 'salud', name: 'Salud', displayOrder: 20 },
  { slug: 'salud-mental', name: 'Salud mental', displayOrder: 30 },
  { slug: 'legal', name: 'Legal', displayOrder: 40 },
  { slug: 'rehabilitacion', name: 'Rehabilitación', displayOrder: 50 },
];

const specialtySeed: SpecialtySeed[] = [
  { areaSlug: 'estetica-y-bienestar', slug: 'peluqueria', name: 'Peluquería', displayOrder: 10 },
  { areaSlug: 'estetica-y-bienestar', slug: 'barberia', name: 'Barbería', displayOrder: 20 },
  { areaSlug: 'estetica-y-bienestar', slug: 'manicuria-y-unas', name: 'Manicuría y uñas', displayOrder: 30 },
  { areaSlug: 'estetica-y-bienestar', slug: 'pedicuria', name: 'Pedicuría', displayOrder: 40 },
  { areaSlug: 'estetica-y-bienestar', slug: 'pestanas-y-cejas', name: 'Pestañas y cejas', displayOrder: 50 },
  { areaSlug: 'estetica-y-bienestar', slug: 'depilacion-con-cera', name: 'Depilación con cera', displayOrder: 60 },
  { areaSlug: 'estetica-y-bienestar', slug: 'depilacion-laser', name: 'Depilación láser', displayOrder: 70 },
  { areaSlug: 'estetica-y-bienestar', slug: 'masajes', name: 'Masajes', displayOrder: 80 },
  { areaSlug: 'estetica-y-bienestar', slug: 'estetica', name: 'Estética', displayOrder: 90 },
  { areaSlug: 'estetica-y-bienestar', slug: 'cosmetologia', name: 'Cosmetología', displayOrder: 100 },
  { areaSlug: 'estetica-y-bienestar', slug: 'spa', name: 'Spa', displayOrder: 110 },
  { areaSlug: 'estetica-y-bienestar', slug: 'tatuajes-y-piercing', name: 'Tatuajes y piercing', displayOrder: 120 },

  { areaSlug: 'salud', slug: 'medicina-general', name: 'Medicina general', displayOrder: 10 },
  { areaSlug: 'salud', slug: 'pediatria', name: 'Pediatría', displayOrder: 20 },
  { areaSlug: 'salud', slug: 'odontologia', name: 'Odontología', displayOrder: 30 },
  { areaSlug: 'salud', slug: 'dermatologia', name: 'Dermatología', displayOrder: 40 },
  { areaSlug: 'salud', slug: 'nutricion', name: 'Nutrición', displayOrder: 50 },
  { areaSlug: 'salud', slug: 'ginecologia', name: 'Ginecología', displayOrder: 60 },
  { areaSlug: 'salud', slug: 'kinesiologia', name: 'Kinesiología', displayOrder: 70 },
  { areaSlug: 'salud', slug: 'veterinaria', name: 'Veterinaria', displayOrder: 80 },
  { areaSlug: 'salud', slug: 'obstetricia', name: 'Obstetricia', displayOrder: 90 },
  { areaSlug: 'salud', slug: 'cardiologia', name: 'Cardiología', displayOrder: 100 },
  { areaSlug: 'salud', slug: 'endocrinologia', name: 'Endocrinología', displayOrder: 110 },
  { areaSlug: 'salud', slug: 'gastroenterologia', name: 'Gastroenterología', displayOrder: 120 },
  { areaSlug: 'salud', slug: 'neurologia', name: 'Neurología', displayOrder: 130 },
  { areaSlug: 'salud', slug: 'neumonologia', name: 'Neumonología', displayOrder: 140 },
  { areaSlug: 'salud', slug: 'traumatologia', name: 'Traumatología', displayOrder: 150 },
  { areaSlug: 'salud', slug: 'urologia', name: 'Urología', displayOrder: 160 },
  { areaSlug: 'salud', slug: 'oftalmologia', name: 'Oftalmología', displayOrder: 170 },
  { areaSlug: 'salud', slug: 'otorrinolaringologia', name: 'Otorrinolaringología', displayOrder: 180 },
  { areaSlug: 'salud', slug: 'reumatologia', name: 'Reumatología', displayOrder: 190 },
  { areaSlug: 'salud', slug: 'alergologia', name: 'Alergología', displayOrder: 200 },
  { areaSlug: 'salud', slug: 'nefrologia', name: 'Nefrología', displayOrder: 210 },
  { areaSlug: 'salud', slug: 'hematologia', name: 'Hematología', displayOrder: 220 },
  { areaSlug: 'salud', slug: 'oncologia', name: 'Oncología', displayOrder: 230 },
  { areaSlug: 'salud', slug: 'geriatria', name: 'Geriatría', displayOrder: 240 },
  { areaSlug: 'salud', slug: 'enfermeria', name: 'Enfermería', displayOrder: 250 },
  { areaSlug: 'salud', slug: 'vacunatorio', name: 'Vacunatorio', displayOrder: 260 },
  { areaSlug: 'salud', slug: 'periodoncia', name: 'Periodoncia', displayOrder: 270 },
  { areaSlug: 'salud', slug: 'medicina-alternativa', name: 'Medicina alternativa', displayOrder: 280 },
  { areaSlug: 'salud', slug: 'diagnostico-por-imagenes', name: 'Diagnóstico por imágenes', displayOrder: 290 },

  { areaSlug: 'salud-mental', slug: 'psicologia', name: 'Psicología', displayOrder: 10 },
  { areaSlug: 'salud-mental', slug: 'psiquiatria', name: 'Psiquiatría', displayOrder: 20 },
  { areaSlug: 'salud-mental', slug: 'terapia-de-pareja-y-familiar', name: 'Terapia de pareja y familiar', displayOrder: 30 },
  { areaSlug: 'salud-mental', slug: 'psicopedagogia', name: 'Psicopedagogía', displayOrder: 40 },
  { areaSlug: 'salud-mental', slug: 'orientacion-vocacional', name: 'Orientación vocacional', displayOrder: 50 },
  { areaSlug: 'salud-mental', slug: 'coaching-y-acompanamiento', name: 'Coaching y acompañamiento', displayOrder: 60 },

  { areaSlug: 'legal', slug: 'abogado-penalista', name: 'Abogado penalista', displayOrder: 10 },
  { areaSlug: 'legal', slug: 'abogado-civilista', name: 'Abogado civilista', displayOrder: 20 },
  { areaSlug: 'legal', slug: 'abogado-laboralista', name: 'Abogado laboralista', displayOrder: 30 },
  { areaSlug: 'legal', slug: 'abogado-de-familia', name: 'Abogado de familia', displayOrder: 40 },
  { areaSlug: 'legal', slug: 'abogado-de-divorcios', name: 'Abogado de divorcios', displayOrder: 50 },
  { areaSlug: 'legal', slug: 'abogado-de-sucesiones', name: 'Abogado de sucesiones', displayOrder: 60 },
  { areaSlug: 'legal', slug: 'abogado-comercial', name: 'Abogado comercial', displayOrder: 70 },
  { areaSlug: 'legal', slug: 'abogado-de-accidentes', name: 'Abogado de accidentes', displayOrder: 80 },
  { areaSlug: 'legal', slug: 'mediador', name: 'Mediador', displayOrder: 90 },

  { areaSlug: 'rehabilitacion', slug: 'fonoaudiologia', name: 'Fonoaudiología', displayOrder: 10 },
  { areaSlug: 'rehabilitacion', slug: 'terapia-ocupacional', name: 'Terapia ocupacional', displayOrder: 20 },
  { areaSlug: 'rehabilitacion', slug: 'podologia', name: 'Podología', displayOrder: 30 },
];

type SpecialtyAreaWithCount = Prisma.SpecialtyAreaGetPayload<{
  include: { _count: { select: { specialties: true } } };
}>;

type SpecialtyWithArea = Prisma.SpecialtyGetPayload<{
  include: { area: true };
}>;

type PublicSpecialtyAreaWithSpecialties = Prisma.SpecialtyAreaGetPayload<{
  include: {
    specialties: true;
  };
}>;

type PublicSpecialtySitemapItem = Prisma.SpecialtyGetPayload<{
  select: {
    slug: true;
    canonicalPath: true;
    sitemapPriority: true;
    sitemapChangefreq: true;
    area: {
      select: {
        slug: true;
      };
    };
  };
}>;

export type PublicSpecialtyScope = {
  areaSlugs?: readonly string[];
};

export type ListSpecialtiesInput = {
  areaId?: string;
  status?: SpecialtyStatus;
  search?: string;
  incompleteOnly?: boolean;
};

export type CreateSpecialtyAreaInput = {
  slug: string;
  name: string;
  description?: string | null;
  status?: SpecialtyStatus;
  displayOrder?: number;
};

export type UpdateSpecialtyAreaInput = Partial<CreateSpecialtyAreaInput>;

export type CreateSpecialtyInput = {
  areaId: string;
  slug: string;
  name: string;
  pluralName?: string | null;
  aliasesJson?: Prisma.InputJsonValue | null;
  status?: SpecialtyStatus;
  displayOrder?: number;
  recommendedPlan?: AccountPlan | null;
  benefitCode?: string | null;
  campaignCode?: string | null;
  seoTitle?: string | null;
  seoDescription?: string | null;
  heroTitle?: string | null;
  heroSubtitle?: string | null;
  positioning?: string | null;
  painPointsJson?: Prisma.InputJsonValue | null;
  adaptedFeaturesJson?: Prisma.InputJsonValue | null;
  exampleServicesJson?: Prisma.InputJsonValue | null;
  serviceCategoriesJson?: Prisma.InputJsonValue | null;
  faqJson?: Prisma.InputJsonValue | null;
  canonicalPath?: string | null;
  sitemapPriority?: number | null;
  sitemapChangefreq?: string | null;
  primaryCtaLabel?: string | null;
  secondaryCtaLabel?: string | null;
};

export type UpdateSpecialtyInput = Partial<Omit<CreateSpecialtyInput, 'areaId' | 'slug' | 'name'>> & Pick<CreateSpecialtyInput, 'areaId'> & {
  slug?: string;
  name?: string;
};

function createNamedError(name: string, message: string) {
  const error = new Error(message);
  error.name = name;
  return error;
}

function normalizeNullableText(value: string | null | undefined) {
  const trimmed = value?.trim();
  return trimmed ? trimmed : null;
}

function normalizeJsonInput(value: Prisma.InputJsonValue | null | undefined) {
  if (value === undefined) {
    return undefined;
  }

  return value === null ? Prisma.JsonNull : value;
}

function hasStructuredContent(value: unknown) {
  if (Array.isArray(value)) {
    return value.length > 0;
  }

  if (value && typeof value === 'object') {
    return Object.keys(value as Record<string, unknown>).length > 0;
  }

  return false;
}

export function getSpecialtyIncompleteFields(item: {
  seoTitle: string | null;
  seoDescription: string | null;
  heroTitle: string | null;
  heroSubtitle: string | null;
  positioning: string | null;
  painPointsJson: unknown;
  adaptedFeaturesJson: unknown;
  exampleServicesJson: unknown;
  serviceCategoriesJson: unknown;
  faqJson: unknown;
  primaryCtaLabel: string | null;
  secondaryCtaLabel: string | null;
}) {
  const missing: string[] = [];

  if (!item.seoTitle?.trim()) missing.push('seoTitle');
  if (!item.seoDescription?.trim()) missing.push('seoDescription');
  if (!item.heroTitle?.trim()) missing.push('heroTitle');
  if (!item.heroSubtitle?.trim()) missing.push('heroSubtitle');
  if (!item.positioning?.trim()) missing.push('positioning');
  if (!hasStructuredContent(item.painPointsJson)) missing.push('painPoints');
  if (!hasStructuredContent(item.adaptedFeaturesJson)) missing.push('adaptedFeatures');
  if (!hasStructuredContent(item.exampleServicesJson)) missing.push('exampleServices');
  if (!hasStructuredContent(item.serviceCategoriesJson)) missing.push('serviceCategories');
  if (!hasStructuredContent(item.faqJson)) missing.push('faq');
  if (!item.primaryCtaLabel?.trim()) missing.push('primaryCtaLabel');
  if (!item.secondaryCtaLabel?.trim()) missing.push('secondaryCtaLabel');

  return missing;
}

function serializeSpecialtyArea(area: SpecialtyAreaWithCount) {
  return {
    id: area.id,
    slug: area.slug,
    name: area.name,
    description: area.description,
    status: area.status,
    displayOrder: area.displayOrder,
    createdAt: area.createdAt.toISOString(),
    updatedAt: area.updatedAt.toISOString(),
    specialtiesCount: area._count.specialties,
  };
}

function serializeSpecialty(item: SpecialtyWithArea) {
  const incompleteFields = getSpecialtyIncompleteFields(item);
  return {
    id: item.id,
    slug: item.slug,
    name: item.name,
    pluralName: item.pluralName,
    aliasesJson: item.aliasesJson,
    status: item.status,
    displayOrder: item.displayOrder,
    recommendedPlan: item.recommendedPlan,
    benefitCode: item.benefitCode,
    campaignCode: item.campaignCode,
    seoTitle: item.seoTitle,
    seoDescription: item.seoDescription,
    heroTitle: item.heroTitle,
    heroSubtitle: item.heroSubtitle,
    positioning: item.positioning,
    painPointsJson: item.painPointsJson,
    adaptedFeaturesJson: item.adaptedFeaturesJson,
    exampleServicesJson: item.exampleServicesJson,
    serviceCategoriesJson: item.serviceCategoriesJson,
    faqJson: item.faqJson,
    canonicalPath: item.canonicalPath,
    sitemapPriority: item.sitemapPriority,
    sitemapChangefreq: item.sitemapChangefreq,
    primaryCtaLabel: item.primaryCtaLabel,
    secondaryCtaLabel: item.secondaryCtaLabel,
    createdAt: item.createdAt.toISOString(),
    updatedAt: item.updatedAt.toISOString(),
    contentComplete: incompleteFields.length === 0,
    incompleteFields,
    area: {
      id: item.area.id,
      slug: item.area.slug,
      name: item.area.name,
      status: item.area.status,
      displayOrder: item.area.displayOrder,
    },
  };
}

function asStringArray(value: unknown) {
  if (!Array.isArray(value)) {
    return [] as string[];
  }

  return value.filter((item): item is string => typeof item === 'string' && item.trim().length > 0);
}

type PublicFaqItem = {
  question: string;
  answer: string;
};

function asFaqArray(value: unknown) {
  if (!Array.isArray(value)) {
    return [] as PublicFaqItem[];
  }

  return value.flatMap((item) => {
    if (!item || typeof item !== 'object') {
      return [];
    }

    const question = typeof (item as { question?: unknown }).question === 'string'
      ? (item as { question: string }).question.trim()
      : '';
    const answer = typeof (item as { answer?: unknown }).answer === 'string'
      ? (item as { answer: string }).answer.trim()
      : '';

    if (!question || !answer) {
      return [];
    }

    return [{ question, answer }];
  });
}

function escapeXml(value: string) {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function serializePublicSpecialtyCard(item: Prisma.SpecialtyGetPayload<Record<string, never>>) {
  return {
    id: item.id,
    areaId: item.areaId,
    slug: item.slug,
    name: item.name,
    pluralName: item.pluralName,
    status: item.status,
    summary: item.seoDescription ?? item.positioning ?? null,
    heroTitle: item.heroTitle,
    canonicalPath: item.canonicalPath,
    displayOrder: item.displayOrder,
  };
}

function serializePublicSpecialtyArea(area: PublicSpecialtyAreaWithSpecialties) {
  return {
    id: area.id,
    slug: area.slug,
    name: area.name,
    description: area.description,
    displayOrder: area.displayOrder,
    specialties: area.specialties.map(serializePublicSpecialtyCard),
  };
}

function serializePublicSpecialtyDetail(item: SpecialtyWithArea) {
  return {
    id: item.id,
    slug: item.slug,
    name: item.name,
    pluralName: item.pluralName,
    aliases: asStringArray(item.aliasesJson),
    seoTitle: item.seoTitle,
    seoDescription: item.seoDescription,
    heroTitle: item.heroTitle,
    heroSubtitle: item.heroSubtitle,
    positioning: item.positioning,
    painPoints: asStringArray(item.painPointsJson),
    adaptedFeatures: asStringArray(item.adaptedFeaturesJson),
    exampleServices: asStringArray(item.exampleServicesJson),
    serviceCategories: asStringArray(item.serviceCategoriesJson),
    recommendedPlan: item.recommendedPlan,
    benefitCode: item.benefitCode,
    campaignCode: item.campaignCode ?? buildSpecialtyCampaignCode(item.slug),
    primaryCtaLabel: item.primaryCtaLabel,
    secondaryCtaLabel: item.secondaryCtaLabel,
    canonicalPath: item.canonicalPath ?? buildSpecialtyCanonicalPath(item.slug),
    sitemapPriority: item.sitemapPriority,
    sitemapChangefreq: item.sitemapChangefreq,
    faq: asFaqArray(item.faqJson),
    area: {
      id: item.area.id,
      slug: item.area.slug,
      name: item.area.name,
      description: item.area.description,
      displayOrder: item.area.displayOrder,
    },
  };
}

export function normalizeSpecialtySlug(value: string) {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export function buildSpecialtyCampaignCode(slug: string) {
  return `SEO_${normalizeSpecialtySlug(slug).replace(/-/g, '_').toUpperCase()}`;
}

export function buildSpecialtyCanonicalPath(slug: string) {
  return `/especialidades/${normalizeSpecialtySlug(slug)}`;
}

export function buildPublicSitemapXml(items: Array<{
  canonicalPath: string | null;
  slug: string;
  sitemapPriority: number | null;
  sitemapChangefreq: string | null;
}>, siteOrigin = 'https://barberos.fashion') {
  const normalizedOrigin = siteOrigin.replace(/\/+$/, '');
  const urls = [
    { loc: `${normalizedOrigin}/`, priority: '1.0', changefreq: 'daily' },
    { loc: `${normalizedOrigin}/especialidades`, priority: '0.9', changefreq: 'weekly' },
    ...items.map((item) => ({
      loc: `${normalizedOrigin}${item.canonicalPath ?? buildSpecialtyCanonicalPath(item.slug)}`,
      priority: item.sitemapPriority == null ? null : item.sitemapPriority.toFixed(1),
      changefreq: item.sitemapChangefreq ?? null,
    })),
  ];

  const body = urls.map((item) => {
    const priorityLine = item.priority ? `    <priority>${escapeXml(item.priority)}</priority>\n` : '';
    const changefreqLine = item.changefreq ? `    <changefreq>${escapeXml(item.changefreq)}</changefreq>\n` : '';
    return [
      '  <url>',
      `    <loc>${escapeXml(item.loc)}</loc>`,
      priorityLine.trimEnd(),
      changefreqLine.trimEnd(),
      '  </url>',
    ].filter(Boolean).join('\n');
  }).join('\n');

  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    body,
    '</urlset>',
  ].join('\n');
}

export async function ensureSpecialtiesSeeded(db: DbClient = prisma) {
  for (const area of specialtyAreasSeed) {
    await db.specialtyArea.upsert({
      where: { slug: area.slug },
      update: {
        name: area.name,
        description: area.description ?? null,
        displayOrder: area.displayOrder,
        status: area.status ?? SpecialtyStatus.ACTIVE,
      },
      create: {
        slug: area.slug,
        name: area.name,
        description: area.description ?? null,
        displayOrder: area.displayOrder,
        status: area.status ?? SpecialtyStatus.ACTIVE,
      },
    });
  }

  const areas = await db.specialtyArea.findMany({
    where: { slug: { in: specialtyAreasSeed.map((item) => item.slug) } },
    select: { id: true, slug: true },
  });
  const areaIdBySlug = new Map(areas.map((item) => [item.slug, item.id]));

  for (const specialty of specialtySeed) {
    const areaId = areaIdBySlug.get(specialty.areaSlug);
    if (!areaId) {
      throw new Error(`No encontramos el área seed ${specialty.areaSlug}.`);
    }

    const normalizedSlug = normalizeSpecialtySlug(specialty.slug);
    await db.specialty.upsert({
      where: { slug: normalizedSlug },
      update: {
        areaId,
        name: specialty.name,
        pluralName: specialty.pluralName ?? null,
        aliasesJson: specialty.aliases ? specialty.aliases : Prisma.JsonNull,
        displayOrder: specialty.displayOrder,
        status: specialty.status ?? SpecialtyStatus.ACTIVE,
        recommendedPlan: specialty.recommendedPlan ?? AccountPlan.PROFESSIONAL,
        benefitCode: specialty.benefitCode ?? 'LANDING30',
        campaignCode: specialty.campaignCode ?? buildSpecialtyCampaignCode(normalizedSlug),
        canonicalPath: specialty.canonicalPath ?? buildSpecialtyCanonicalPath(normalizedSlug),
      },
      create: {
        areaId,
        slug: normalizedSlug,
        name: specialty.name,
        pluralName: specialty.pluralName ?? null,
        aliasesJson: specialty.aliases ? specialty.aliases : undefined,
        displayOrder: specialty.displayOrder,
        status: specialty.status ?? SpecialtyStatus.ACTIVE,
        recommendedPlan: specialty.recommendedPlan ?? AccountPlan.PROFESSIONAL,
        benefitCode: specialty.benefitCode ?? 'LANDING30',
        campaignCode: specialty.campaignCode ?? buildSpecialtyCampaignCode(normalizedSlug),
        canonicalPath: specialty.canonicalPath ?? buildSpecialtyCanonicalPath(normalizedSlug),
      },
    });
  }
}

export async function listSpecialtyAreas(db: DbClient = prisma) {
  const items = await db.specialtyArea.findMany({
    include: { _count: { select: { specialties: true } } },
    orderBy: [
      { displayOrder: 'asc' },
      { name: 'asc' },
    ],
  });

  return items.map(serializeSpecialtyArea);
}

export async function createSpecialtyArea(input: CreateSpecialtyAreaInput, db: DbClient = prisma) {
  const slug = normalizeSpecialtySlug(input.slug);
  try {
    const saved = await db.specialtyArea.create({
      data: {
        slug,
        name: input.name.trim(),
        description: normalizeNullableText(input.description),
        status: input.status ?? SpecialtyStatus.ACTIVE,
        displayOrder: input.displayOrder ?? 0,
      },
      include: { _count: { select: { specialties: true } } },
    });
    return serializeSpecialtyArea(saved);
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      throw createNamedError('SPECIALTY_AREA_SLUG_CONFLICT', 'Ya existe un área con ese slug.');
    }
    throw error;
  }
}

export async function updateSpecialtyArea(id: string, input: UpdateSpecialtyAreaInput, db: DbClient = prisma) {
  const existing = await db.specialtyArea.findUnique({ where: { id }, include: { _count: { select: { specialties: true } } } });
  if (!existing) {
    throw createNamedError('SPECIALTY_AREA_NOT_FOUND', 'No encontramos el área solicitada.');
  }

  try {
    const saved = await db.specialtyArea.update({
      where: { id },
      data: {
        slug: input.slug === undefined ? undefined : normalizeSpecialtySlug(input.slug),
        name: input.name === undefined ? undefined : input.name.trim(),
        description: input.description === undefined ? undefined : normalizeNullableText(input.description),
        status: input.status ?? undefined,
        displayOrder: input.displayOrder ?? undefined,
      },
      include: { _count: { select: { specialties: true } } },
    });
    return serializeSpecialtyArea(saved);
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      throw createNamedError('SPECIALTY_AREA_SLUG_CONFLICT', 'Ya existe un área con ese slug.');
    }
    throw error;
  }
}

export async function listSpecialties(input: ListSpecialtiesInput, db: DbClient = prisma) {
  const items = await db.specialty.findMany({
    where: {
      areaId: input.areaId,
      status: input.status,
      OR: input.search
        ? [
            { name: { contains: input.search, mode: 'insensitive' } },
            { slug: { contains: input.search, mode: 'insensitive' } },
          ]
        : undefined,
    },
    include: { area: true },
    orderBy: [
      { displayOrder: 'asc' },
      { name: 'asc' },
    ],
  });

  const serialized = items.map(serializeSpecialty);
  return input.incompleteOnly ? serialized.filter((item) => !item.contentComplete) : serialized;
}

export async function getSpecialtyById(id: string, db: DbClient = prisma) {
  const item = await db.specialty.findUnique({ where: { id }, include: { area: true } });
  if (!item) {
    throw createNamedError('SPECIALTY_NOT_FOUND', 'No encontramos la especialidad solicitada.');
  }
  return serializeSpecialty(item);
}

function buildSpecialtyPersistenceData(input: CreateSpecialtyInput | UpdateSpecialtyInput, mode: 'create' | 'update') {
  const slug = input.slug === undefined ? undefined : normalizeSpecialtySlug(input.slug);
  const normalizedName = input.name === undefined ? undefined : input.name.trim();
  const normalizedCampaignCode = normalizeNullableText(input.campaignCode ?? undefined) ?? (slug ? buildSpecialtyCampaignCode(slug) : undefined);
  const normalizedCanonicalPath = normalizeNullableText(input.canonicalPath ?? undefined) ?? (slug ? buildSpecialtyCanonicalPath(slug) : undefined);

  return {
    areaId: input.areaId,
    slug,
    name: normalizedName,
    pluralName: input.pluralName === undefined ? undefined : normalizeNullableText(input.pluralName),
    aliasesJson: normalizeJsonInput(input.aliasesJson),
    status: input.status ?? (mode === 'create' ? SpecialtyStatus.ACTIVE : undefined),
    displayOrder: input.displayOrder ?? (mode === 'create' ? 0 : undefined),
    recommendedPlan: input.recommendedPlan === undefined ? (mode === 'create' ? AccountPlan.PROFESSIONAL : undefined) : input.recommendedPlan,
    benefitCode: input.benefitCode === undefined ? (mode === 'create' ? 'LANDING30' : undefined) : normalizeNullableText(input.benefitCode) ?? 'LANDING30',
    campaignCode: normalizedCampaignCode,
    seoTitle: input.seoTitle === undefined ? undefined : normalizeNullableText(input.seoTitle),
    seoDescription: input.seoDescription === undefined ? undefined : normalizeNullableText(input.seoDescription),
    heroTitle: input.heroTitle === undefined ? undefined : normalizeNullableText(input.heroTitle),
    heroSubtitle: input.heroSubtitle === undefined ? undefined : normalizeNullableText(input.heroSubtitle),
    positioning: input.positioning === undefined ? undefined : normalizeNullableText(input.positioning),
    painPointsJson: normalizeJsonInput(input.painPointsJson),
    adaptedFeaturesJson: normalizeJsonInput(input.adaptedFeaturesJson),
    exampleServicesJson: normalizeJsonInput(input.exampleServicesJson),
    serviceCategoriesJson: normalizeJsonInput(input.serviceCategoriesJson),
    faqJson: normalizeJsonInput(input.faqJson),
    canonicalPath: normalizedCanonicalPath,
    sitemapPriority: input.sitemapPriority === undefined ? undefined : input.sitemapPriority,
    sitemapChangefreq: input.sitemapChangefreq === undefined ? undefined : normalizeNullableText(input.sitemapChangefreq),
    primaryCtaLabel: input.primaryCtaLabel === undefined ? undefined : normalizeNullableText(input.primaryCtaLabel),
    secondaryCtaLabel: input.secondaryCtaLabel === undefined ? undefined : normalizeNullableText(input.secondaryCtaLabel),
  };
}

async function assertAreaExists(areaId: string, db: DbClient) {
  const area = await db.specialtyArea.findUnique({ where: { id: areaId }, select: { id: true } });
  if (!area) {
    throw createNamedError('SPECIALTY_AREA_NOT_FOUND', 'No encontramos el área seleccionada.');
  }
}

export async function createSpecialty(input: CreateSpecialtyInput, db: DbClient = prisma) {
  await assertAreaExists(input.areaId, db);

  const data = buildSpecialtyPersistenceData(input, 'create');

  try {
    const saved = await db.specialty.create({
      data: {
        areaId: data.areaId,
        slug: data.slug!,
        name: data.name!,
        pluralName: data.pluralName,
        aliasesJson: data.aliasesJson,
        status: data.status!,
        displayOrder: data.displayOrder!,
        recommendedPlan: data.recommendedPlan,
        benefitCode: data.benefitCode!,
        campaignCode: data.campaignCode ?? null,
        seoTitle: data.seoTitle,
        seoDescription: data.seoDescription,
        heroTitle: data.heroTitle,
        heroSubtitle: data.heroSubtitle,
        positioning: data.positioning,
        painPointsJson: data.painPointsJson,
        adaptedFeaturesJson: data.adaptedFeaturesJson,
        exampleServicesJson: data.exampleServicesJson,
        serviceCategoriesJson: data.serviceCategoriesJson,
        faqJson: data.faqJson,
        canonicalPath: data.canonicalPath ?? null,
        sitemapPriority: data.sitemapPriority,
        sitemapChangefreq: data.sitemapChangefreq,
        primaryCtaLabel: data.primaryCtaLabel,
        secondaryCtaLabel: data.secondaryCtaLabel,
      },
      include: { area: true },
    });
    return serializeSpecialty(saved);
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      throw createNamedError('SPECIALTY_SLUG_CONFLICT', 'Ya existe una especialidad con ese slug.');
    }
    throw error;
  }
}

export async function updateSpecialty(id: string, input: UpdateSpecialtyInput, db: DbClient = prisma) {
  const existing = await db.specialty.findUnique({ where: { id }, include: { area: true } });
  if (!existing) {
    throw createNamedError('SPECIALTY_NOT_FOUND', 'No encontramos la especialidad solicitada.');
  }

  await assertAreaExists(input.areaId, db);
  const data = buildSpecialtyPersistenceData(input, 'update');

  try {
    const saved = await db.specialty.update({
      where: { id },
      data: {
        areaId: data.areaId,
        slug: data.slug,
        name: data.name,
        pluralName: data.pluralName,
        aliasesJson: data.aliasesJson,
        status: data.status,
        displayOrder: data.displayOrder,
        recommendedPlan: data.recommendedPlan,
        benefitCode: data.benefitCode,
        campaignCode: data.campaignCode,
        seoTitle: data.seoTitle,
        seoDescription: data.seoDescription,
        heroTitle: data.heroTitle,
        heroSubtitle: data.heroSubtitle,
        positioning: data.positioning,
        painPointsJson: data.painPointsJson,
        adaptedFeaturesJson: data.adaptedFeaturesJson,
        exampleServicesJson: data.exampleServicesJson,
        serviceCategoriesJson: data.serviceCategoriesJson,
        faqJson: data.faqJson,
        canonicalPath: data.canonicalPath,
        sitemapPriority: data.sitemapPriority,
        sitemapChangefreq: data.sitemapChangefreq,
        primaryCtaLabel: data.primaryCtaLabel,
        secondaryCtaLabel: data.secondaryCtaLabel,
      },
      include: { area: true },
    });
    return serializeSpecialty(saved);
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      throw createNamedError('SPECIALTY_SLUG_CONFLICT', 'Ya existe una especialidad con ese slug.');
    }
    throw error;
  }
}

export async function listPublicSpecialtyAreas(
  scope: PublicSpecialtyScope = {},
  db: DbClient = prisma,
) {
  const items = await db.specialtyArea.findMany({
    where: {
      status: SpecialtyStatus.ACTIVE,
      ...(scope.areaSlugs === undefined ? {} : { slug: { in: [...scope.areaSlugs] } }),
      specialties: {
        some: {
          status: SpecialtyStatus.ACTIVE,
        },
      },
    },
    include: {
      specialties: {
        where: { status: SpecialtyStatus.ACTIVE },
        include: { area: true },
        orderBy: [
          { displayOrder: 'asc' },
          { name: 'asc' },
        ],
      },
    },
    orderBy: [
      { displayOrder: 'asc' },
      { name: 'asc' },
    ],
  });

  return items.map(serializePublicSpecialtyArea);
}

export async function getPublicSpecialtyBySlug(
  slug: string,
  scope: PublicSpecialtyScope = {},
  db: DbClient = prisma,
) {
  const normalizedSlug = normalizeSpecialtySlug(slug);
  const item = await db.specialty.findFirst({
    where: {
      slug: normalizedSlug,
      status: SpecialtyStatus.ACTIVE,
      area: {
        status: SpecialtyStatus.ACTIVE,
        ...(scope.areaSlugs === undefined ? {} : { slug: { in: [...scope.areaSlugs] } }),
      },
    },
    include: { area: true },
  });

  if (!item) {
    return null;
  }

  return serializePublicSpecialtyDetail(item);
}

export async function listPublicSpecialtySitemapItems(
  scope: PublicSpecialtyScope = {},
  db: DbClient = prisma,
) {
  const items = await db.specialty.findMany({
    where: {
      status: SpecialtyStatus.ACTIVE,
      area: {
        status: SpecialtyStatus.ACTIVE,
        ...(scope.areaSlugs === undefined ? {} : { slug: { in: [...scope.areaSlugs] } }),
      },
    },
    select: {
      slug: true,
      canonicalPath: true,
      sitemapPriority: true,
      sitemapChangefreq: true,
      area: {
        select: {
          slug: true,
        },
      },
    },
    orderBy: [
      { displayOrder: 'asc' },
      { name: 'asc' },
    ],
  });

  return items.map((item: PublicSpecialtySitemapItem) => ({
    slug: item.slug,
    areaSlug: item.area.slug,
    canonicalPath: item.canonicalPath,
    sitemapPriority: item.sitemapPriority,
    sitemapChangefreq: item.sitemapChangefreq,
  }));
}