export const productName = 'BarberOS Fashion';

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
  isDev?: boolean;
}) {
  const browserLocalUrl = resolveBrowserLocalOrigin(options?.location ?? getBrowserLocation(), 4000);
  if (browserLocalUrl) {
    return `${browserLocalUrl}/api`;
  }

  const configuredUrl = options?.configuredUrl?.trim().replace(/\/+$/, '');

  if (configuredUrl) {
    return configuredUrl;
  }

  if (options?.isDev ?? import.meta.env.DEV) {
    return 'http://localhost:4000/api';
  }

  return 'https://api.barberos.fashion/api';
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

  return 'https://app.barberos.fashion';
}

export const appPublicUrl = resolveAppPublicUrl({
  configuredUrl: import.meta.env.VITE_APP_PUBLIC_URL as string | undefined,
});
export const landingApiUrl = resolveLandingApiUrl({
  configuredUrl: import.meta.env.VITE_API_URL as string | undefined,
});

export const appLoginUrl = `${appPublicUrl}/login`;
export const appRegisterUrl = `${appPublicUrl}/register`;
export const contactEmail = 'info@barberos.fashion';
export const contactWhatsapp = '5492915044843';
export const shareText = 'Conoce Barber Manager, un sistema online para turnos, caja, ventas, inventario y operación por sucursal.';

export const navigationLinks = [
  { label: 'Especialidades', href: '/especialidades' },
  { label: 'Funciones', href: '/#funciones' },
  { label: 'Reportes', href: '/#reportes' },
  { label: 'Planes', href: '/#planes' },
  { label: 'Opiniones', href: '/#opiniones' },
  { label: 'Contacto', href: '/#contacto' },
] as const;
