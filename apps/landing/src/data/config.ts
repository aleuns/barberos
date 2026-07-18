export const productName = 'TurnoGestor';

type BrowserLocationLike = {
  protocol: string;
  hostname: string;
};

function getBrowserLocation(): BrowserLocationLike | null {
  if (typeof window === 'undefined') {
    return null;
  }

  return window.location;
}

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

export function resolveBrowserLocalOrigin(location: BrowserLocationLike | null, port: number) {
  if (!location) {
    return null;
  }

  const { protocol, hostname } = location;
  const isLoopbackHost = ['localhost', '127.0.0.1', '::1'].includes(hostname);
  const isPrivateHost = /^(10\.|127\.|172\.(1[6-9]|2\d|3[0-1])\.|192\.168\.)/.test(hostname);

  if (!isLoopbackHost && !isPrivateHost) {
    return null;
  }

  return `${protocol}//${hostname}:${port}`;
}

export function resolveLandingApiUrl(options?: {
  location?: BrowserLocationLike | null;
  configuredUrl?: string | null;
  configuredPublicUrl?: string | null;
  isDev?: boolean;
}) {
  const browserLocalUrl = resolveBrowserLocalOrigin(options?.location ?? getBrowserLocation(), 4000);
  if (browserLocalUrl) {
    return `${browserLocalUrl}/api`;
  }

  const configuredPublicUrl = normalizeUrl(options?.configuredPublicUrl);
  if (configuredPublicUrl) {
    return configuredPublicUrl;
  }

  const configuredUrl = normalizeUrl(options?.configuredUrl);

  if (configuredUrl && isAbsoluteUrl(configuredUrl)) {
    return configuredUrl;
  }

  if (options?.isDev ?? import.meta.env.DEV) {
    return 'http://localhost:4000/api';
  }

  return 'https://api.turnogestor.com/api';
}

export function resolveMarketingBaseUrl(options?: {
  configuredUrl?: string | null;
  isDev?: boolean;
}) {
  const configuredUrl = normalizeUrl(options?.configuredUrl);

  if (configuredUrl) {
    return configuredUrl;
  }

  if (options?.isDev ?? import.meta.env.DEV) {
    return 'http://localhost:5175';
  }

  return 'https://turnogestor.com';
}

export function resolveAppPublicUrl(options?: {
  location?: BrowserLocationLike | null;
  configuredUrl?: string | null;
  isDev?: boolean;
}) {
  const browserLocalUrl = resolveBrowserLocalOrigin(options?.location ?? getBrowserLocation(), 5174);
  if (browserLocalUrl) {
    return browserLocalUrl;
  }

  const configuredUrl = options?.configuredUrl?.trim().replace(/\/+$/, '');

  if (configuredUrl) {
    return configuredUrl;
  }

  if (options?.isDev ?? import.meta.env.DEV) {
    return 'http://localhost:5174';
  }

  return 'https://app.turnogestor.com';
}

export function resolveMarketingHostContext(hostname?: string | null) {
  const normalizedHostname = hostname?.trim().toLowerCase().replace(/:\d+$/, '') ?? '';

  if (!normalizedHostname) {
    return 'main' as const;
  }

  if (normalizedHostname === 'turnosalon.com' || normalizedHostname === 'www.turnosalon.com') {
    return 'salon' as const;
  }

  if (normalizedHostname === 'turnoconsulta.com' || normalizedHostname === 'www.turnoconsulta.com') {
    return 'consulta' as const;
  }

  return 'main' as const;
}

export function buildCanonicalUrl(path = '/') {
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  return `${marketingBaseUrl}${normalizedPath === '/' ? '/' : normalizedPath}`;
}

export function buildRegisterUrl(params?: ConstructorParameters<typeof URLSearchParams>[0]) {
  const url = new URL(appRegisterUrl);

  if (params) {
    url.search = new URLSearchParams(params).toString();
  }

  return url.toString();
}

export const marketingBaseUrl = resolveMarketingBaseUrl({
  configuredUrl: (import.meta.env.VITE_MARKETING_BASE_URL as string | undefined)
    ?? (import.meta.env.VITE_MARKETING_SITE_URL as string | undefined),
});
export const appBaseUrl = resolveAppPublicUrl({
  configuredUrl: import.meta.env.VITE_APP_PUBLIC_URL as string | undefined,
});
export const apiBaseUrl = resolveLandingApiUrl({
  configuredPublicUrl: import.meta.env.VITE_API_PUBLIC_URL as string | undefined,
  configuredUrl: import.meta.env.VITE_API_URL as string | undefined,
});
export const appPublicUrl = appBaseUrl;
export const landingApiUrl = apiBaseUrl;

export const appLoginUrl = `${appBaseUrl}/login`;
export const appRegisterUrl = `${appBaseUrl}/register`;
export const contactEmail = 'info@turnogestor.com';
export const contactWhatsapp = '5492915044843';
export const shareText = 'Conocé TurnoGestor, un sistema online para turnos, caja, ventas, inventario y operación por sucursal.';

export const navigationLinks = [
  { label: 'Especialidades', href: '/especialidades' },
  { label: 'Funciones', href: '/#funciones' },
  { label: 'Reportes', href: '/#reportes' },
  { label: 'Planes', href: '/#planes' },
  { label: 'Opiniones', href: '/#opiniones' },
  { label: 'Contacto', href: '/#contacto' },
] as const;
