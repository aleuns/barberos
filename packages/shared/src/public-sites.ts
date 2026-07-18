export const PUBLIC_MARKETING_SITE_IDS = ['main', 'salon', 'consulta'] as const;

export type PublicMarketingSiteId = (typeof PUBLIC_MARKETING_SITE_IDS)[number];

export type PublicMarketingSite = {
  id: PublicMarketingSiteId;
  hostname: string;
  origin: string;
  productName: string;
  tagline: string;
  title: string;
  description: string;
  heroEyebrow: string;
  heroTitle: string;
  heroDescription: string;
  specialtyAreaSlugs: readonly string[] | null;
};

export const PUBLIC_MARKETING_SITES: Record<PublicMarketingSiteId, PublicMarketingSite> = {
  main: {
    id: 'main',
    hostname: 'turnogestor.com',
    origin: 'https://turnogestor.com',
    productName: 'TurnoGestor',
    tagline: 'Gestión por especialidad.',
    title: 'TurnoGestor | Turnos y gestión para profesionales',
    description: 'Una plataforma online para organizar turnos, profesionales, personas atendidas, servicios, cobros y operación por sucursal.',
    heroEyebrow: 'Una plataforma, múltiples especialidades',
    heroTitle: 'Tu actividad ordenada, en un solo sistema.',
    heroDescription: 'Turnos, profesionales, clientes o pacientes, servicios, cobros y reportes en una plataforma que se adapta a cada especialidad.',
    specialtyAreaSlugs: null,
  },
  salon: {
    id: 'salon',
    hostname: 'turnosalon.com',
    origin: 'https://turnosalon.com',
    productName: 'TurnoSalón',
    tagline: 'Para belleza y bienestar.',
    title: 'TurnoSalón | Gestión para salones, barberías y estética',
    description: 'Turnos, profesionales, clientes, ventas, caja, inventario y reportes para peluquerías, barberías, estética y bienestar.',
    heroEyebrow: 'Sistema online para salones, barberías y estética',
    heroTitle: 'Tu salón siempre ordenado, siempre bajo control.',
    heroDescription: 'Turnos, profesionales, clientes, ventas, caja, inventario y reportes en un solo sistema online.',
    specialtyAreaSlugs: ['estetica-y-bienestar'],
  },
  consulta: {
    id: 'consulta',
    hostname: 'turnoconsulta.com',
    origin: 'https://turnoconsulta.com',
    productName: 'TurnoConsulta',
    tagline: 'Para profesionales y centros.',
    title: 'TurnoConsulta | Agenda y gestión para profesionales',
    description: 'Agenda, profesionales, pacientes o clientes, servicios y seguimiento para salud, salud mental, rehabilitación y consultas profesionales.',
    heroEyebrow: 'Agenda y gestión para profesionales y centros',
    heroTitle: 'Tus consultas ordenadas, tu actividad bajo control.',
    heroDescription: 'Organizá agenda, profesionales, personas atendidas, servicios, cobros y seguimiento desde un único sistema online.',
    specialtyAreaSlugs: ['salud', 'salud-mental', 'rehabilitacion', 'legal'],
  },
};

export function normalizePublicHostname(value?: string | null) {
  const normalized = value?.trim().toLowerCase().replace(/\.$/, '') ?? '';
  if (!normalized) {
    return '';
  }

  if (normalized.startsWith('[')) {
    const closingBracket = normalized.indexOf(']');
    return closingBracket >= 0 ? normalized.slice(1, closingBracket) : normalized;
  }

  return normalized.replace(/:\d+$/, '');
}

export function findPublicMarketingSiteByHostname(hostname?: string | null) {
  const normalized = normalizePublicHostname(hostname);
  if (!normalized) {
    return null;
  }

  if (normalized === 'barberos.fashion' || normalized === 'www.barberos.fashion') {
    return PUBLIC_MARKETING_SITES.salon;
  }

  return Object.values(PUBLIC_MARKETING_SITES).find((site) => (
    normalized === site.hostname || normalized === `www.${site.hostname}`
  )) ?? null;
}

export function resolvePublicMarketingSite(hostname?: string | null) {
  return findPublicMarketingSiteByHostname(hostname) ?? PUBLIC_MARKETING_SITES.main;
}

export function resolvePublicMarketingSiteById(value?: string | null) {
  const normalized = value?.trim().toLowerCase() as PublicMarketingSiteId | undefined;
  return normalized && PUBLIC_MARKETING_SITE_IDS.includes(normalized)
    ? PUBLIC_MARKETING_SITES[normalized]
    : null;
}

export function resolvePublicMarketingSiteForArea(areaSlug?: string | null) {
  const normalized = areaSlug?.trim().toLowerCase() ?? '';
  return Object.values(PUBLIC_MARKETING_SITES).find((site) => (
    site.id !== 'main' && site.specialtyAreaSlugs?.includes(normalized)
  )) ?? PUBLIC_MARKETING_SITES.main;
}

export function publicMarketingSiteSupportsArea(site: PublicMarketingSite, areaSlug?: string | null) {
  if (site.specialtyAreaSlugs === null) {
    return true;
  }

  const normalized = areaSlug?.trim().toLowerCase() ?? '';
  return site.specialtyAreaSlugs.includes(normalized);
}

export function buildPublicMarketingUrl(site: PublicMarketingSite, path = '/') {
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  return `${site.origin}${normalizedPath === '/' ? '/' : normalizedPath}`;
}
