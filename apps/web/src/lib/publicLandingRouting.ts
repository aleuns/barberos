import { resolveLandingSlugFromHost } from './publicLanding';

const RESERVED_MARKETING_HOSTS = new Set([
  'turnogestor.com',
  'www.turnogestor.com',
  'turnosalon.com',
  'www.turnosalon.com',
  'turnoconsulta.com',
  'www.turnoconsulta.com',
  'barberos.fashion',
  'www.barberos.fashion',
  'app.turnogestor.com',
  'api.turnogestor.com',
  'app.barberos.fashion',
  'api.barberos.fashion',
]);

export function resolveHostLandingSlug(hostname?: string | null) {
  if (!hostname) {
    return null;
  }

  const normalizedHostname = hostname.trim().toLowerCase().replace(/:\d+$/, '');

  if (!normalizedHostname || RESERVED_MARKETING_HOSTS.has(normalizedHostname)) {
    return null;
  }

  for (const baseDomain of ['barberos.fashion', 'turnogestor.com', 'turnosalon.com', 'turnoconsulta.com']) {
    const slug = resolveLandingSlugFromHost(normalizedHostname, { baseDomain });
    if (slug) {
      return slug;
    }
  }

  return null;
}

export function resolvePublicLandingSlug(options: {
  propPublicSlug?: string | null;
  routePublicSlug?: string | null;
  hostname?: string | null;
}) {
  const propPublicSlug = options.propPublicSlug?.trim() || null;
  if (propPublicSlug) {
    return propPublicSlug;
  }

  const routePublicSlug = options.routePublicSlug?.trim() || null;
  if (routePublicSlug) {
    return routePublicSlug;
  }

  return resolveHostLandingSlug(options.hostname);
}