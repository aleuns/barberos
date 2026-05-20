import { resolveLandingSlugFromHost } from './publicLanding';

export function resolveHostLandingSlug(hostname?: string | null) {
  if (!hostname) {
    return null;
  }

  return resolveLandingSlugFromHost(hostname);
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