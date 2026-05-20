export {
  RESERVED_PUBLIC_SUBDOMAINS,
  buildPublicLandingUrl,
  isReservedPublicSubdomain,
  resolveLandingSlugFromHost,
  validateLandingSlug,
} from '@barberia/shared';

export function shouldUseSubdomainLandingPreview(hostname?: string | null) {
  if (!hostname) {
    return false;
  }

  const normalizedHostname = hostname.trim().toLowerCase().replace(/:\d+$/, '');
  return normalizedHostname !== 'localhost' && normalizedHostname !== '127.0.0.1';
}