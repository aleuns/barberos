const DEFAULT_MARKETING_SITE_ORIGIN = 'https://turnogestor.com';
const DEFAULT_APP_ORIGIN = 'https://app.turnogestor.com';
const DEFAULT_API_ORIGIN = 'https://api.turnogestor.com/api';

function normalizeUrl(value?: string | null) {
  const trimmed = value?.trim();

  if (!trimmed) {
    return null;
  }

  return trimmed.replace(/\/+$/, '');
}

function isAbsoluteUrl(value?: string | null) {
  if (!value) {
    return false;
  }

  try {
    new URL(value);
    return true;
  } catch {
    return false;
  }
}

export function resolveMarketingSiteOriginFallback(currentOrigin: string) {
  const url = new URL(currentOrigin);
  const normalizedHostname = url.hostname.toLowerCase();

  if (normalizedHostname === 'barberos.fashion' || normalizedHostname === 'app.barberos.fashion') {
    return DEFAULT_MARKETING_SITE_ORIGIN;
  }

  if (normalizedHostname === 'app.turnogestor.com') {
    return DEFAULT_MARKETING_SITE_ORIGIN;
  }

  if (url.hostname.startsWith('app.')) {
    url.hostname = url.hostname.slice(4);
  }

  return url.origin.replace(/\/+$/, '');
}

export function getMarketingSiteOrigin() {
  const configuredOrigin = normalizeUrl(
    (import.meta.env.VITE_MARKETING_BASE_URL as string | undefined)
    ?? (import.meta.env.VITE_MARKETING_SITE_URL as string | undefined),
  );

  if (configuredOrigin) {
    return configuredOrigin;
  }

  if (import.meta.env.DEV) {
    return 'http://localhost:5175';
  }

  return resolveMarketingSiteOriginFallback(window.location.origin);
}

export function getAppOrigin() {
  const configuredOrigin = normalizeUrl(import.meta.env.VITE_APP_PUBLIC_URL as string | undefined);

  if (configuredOrigin) {
    return configuredOrigin;
  }

  if (typeof window !== 'undefined' && window.location.hostname === 'app.barberos.fashion') {
    return DEFAULT_APP_ORIGIN;
  }

  if (typeof window !== 'undefined' && window.location.hostname === 'app.turnogestor.com') {
    return window.location.origin.replace(/\/+$/, '');
  }

  return DEFAULT_APP_ORIGIN;
}

export function getApiOrigin() {
  const configuredPublicUrl = normalizeUrl(import.meta.env.VITE_API_PUBLIC_URL as string | undefined);
  if (configuredPublicUrl) {
    return configuredPublicUrl;
  }

  const configuredApiUrl = normalizeUrl(import.meta.env.VITE_API_URL as string | undefined);
  if (configuredApiUrl && isAbsoluteUrl(configuredApiUrl)) {
    return configuredApiUrl;
  }

  if (typeof window !== 'undefined') {
    const host = window.location.hostname.toLowerCase();
    if (host === 'app.barberos.fashion' || host === 'app.turnogestor.com') {
      return DEFAULT_API_ORIGIN;
    }

    if (host.startsWith('app.')) {
      return `${window.location.protocol}//api.${host.slice(4)}/api`;
    }
  }

  return DEFAULT_API_ORIGIN;
}

export const marketingSiteOrigin = getMarketingSiteOrigin();
export const appOrigin = getAppOrigin();
export const apiOrigin = getApiOrigin();

export function buildMarketingSiteUrl(path: string) {
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  return `${marketingSiteOrigin}${normalizedPath}`;
}

export function buildPublicReferralUrl(code: string) {
  return buildMarketingSiteUrl(`/r/${encodeURIComponent(code.trim())}`);
}

export function buildPublicWidgetUrl(code: string) {
  return buildMarketingSiteUrl(`/widgets/referral?code=${encodeURIComponent(code.trim())}`);
}