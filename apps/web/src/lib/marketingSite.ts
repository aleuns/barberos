export function getMarketingSiteOrigin() {
  const configuredOrigin = (import.meta.env.VITE_MARKETING_SITE_URL as string | undefined)?.trim().replace(/\/+$/, '');

  if (configuredOrigin) {
    return configuredOrigin;
  }

  if (import.meta.env.DEV) {
    return 'http://localhost:5175';
  }

  return window.location.origin.replace(/\/+$/, '');
}

export function buildMarketingSiteUrl(path: string) {
  const origin = getMarketingSiteOrigin();
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  return `${origin}${normalizedPath}`;
}