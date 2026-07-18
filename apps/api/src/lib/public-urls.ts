import { env } from './env';

const DEFAULT_MARKETING_URL = 'https://turnogestor.com';
const DEFAULT_APP_URL = 'https://app.turnogestor.com';
const DEFAULT_API_URL = 'https://api.turnogestor.com';
const DEFAULT_CONTACT_EMAIL = 'info@turnogestor.com';

function normalizeUrl(value?: string | null) {
  const trimmed = value?.trim();

  if (!trimmed) {
    return null;
  }

  return trimmed.replace(/\/+$/, '');
}

export function getPublicMarketingUrl() {
  return normalizeUrl(
    env.PUBLIC_MARKETING_URL
    ?? process.env.PUBLIC_MARKETING_ORIGIN
    ?? process.env.PUBLIC_MARKETING_SITE_URL,
  ) ?? DEFAULT_MARKETING_URL;
}

export function getSitemapBaseUrl() {
  return normalizeUrl(env.SITEMAP_BASE_URL) ?? getPublicMarketingUrl();
}

export function getPublicAppUrl() {
  return normalizeUrl(env.WEB_ORIGIN) ?? DEFAULT_APP_URL;
}

export function getPublicApiUrl() {
  return normalizeUrl(env.API_PUBLIC_URL) ?? DEFAULT_API_URL;
}

export function getPublicContactEmail() {
  const configuredEmail = process.env.PUBLIC_CONTACT_EMAIL?.trim();
  return configuredEmail && configuredEmail.length > 0 ? configuredEmail : DEFAULT_CONTACT_EMAIL;
}