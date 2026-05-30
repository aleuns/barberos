export function resolveMarketingSiteOriginFallback(currentOrigin: string) {
  const url = new URL(currentOrigin);

  if (url.hostname.startsWith('app.')) {
    url.hostname = url.hostname.slice(4);
  }

  return url.origin.replace(/\/+$/, '');
}

export function getMarketingSiteOrigin() {
  const configuredOrigin = (import.meta.env.VITE_MARKETING_SITE_URL as string | undefined)?.trim().replace(/\/+$/, '');

  if (configuredOrigin) {
    return configuredOrigin;
  }

  if (import.meta.env.DEV) {
    return 'http://localhost:5175';
  }

  return resolveMarketingSiteOriginFallback(window.location.origin);
}

export function buildMarketingSiteUrl(path: string) {
  const origin = getMarketingSiteOrigin();
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  return `${origin}${normalizedPath}`;
}