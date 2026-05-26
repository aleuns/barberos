export const productName = 'Barber Manager';

function resolveBrowserLocalApiUrl() {
  if (typeof window === 'undefined') {
    return null;
  }

  const { protocol, hostname } = window.location;
  const isLoopbackHost = ['localhost', '127.0.0.1', '::1'].includes(hostname);
  const isPrivateHost = /^(10\.|127\.|172\.(1[6-9]|2\d|3[0-1])\.|192\.168\.)/.test(hostname);

  if (!isLoopbackHost && !isPrivateHost) {
    return null;
  }

  return `${protocol}//${hostname}:4000/api`;
}

function resolveLandingApiUrl() {
  const browserLocalUrl = resolveBrowserLocalApiUrl();
  if (browserLocalUrl) {
    return browserLocalUrl;
  }

  const configuredUrl = (import.meta.env.VITE_API_URL as string | undefined)?.trim().replace(/\/+$/, '');

  if (configuredUrl) {
    return configuredUrl;
  }

  if (import.meta.env.DEV) {
    return 'http://localhost:4000/api';
  }

  return 'https://app.barberos.fashion/api';
}

function resolveAppPublicUrl() {
  const configuredUrl = (import.meta.env.VITE_APP_PUBLIC_URL as string | undefined)?.trim().replace(/\/+$/, '');

  if (configuredUrl) {
    return configuredUrl;
  }

  if (import.meta.env.DEV) {
    return 'http://localhost:5174';
  }

  return 'https://app.barberos.fashion';
}

const appPublicUrl = resolveAppPublicUrl();
export const landingApiUrl = resolveLandingApiUrl();

export const appLoginUrl = `${appPublicUrl}/login`;
export const appRegisterUrl = `${appPublicUrl}/register`;
export const contactEmail = 'info@barberos.fashion';
export const contactWhatsapp = '5492915044843';
export const shareText = 'Conoce Barber Manager, un sistema online para turnos, caja, ventas, inventario y operación por sucursal.';

export const navigationLinks = [
  { label: 'Funciones', href: '#funciones' },
  { label: 'Reportes', href: '#reportes' },
  { label: 'Planes', href: '#planes' },
  { label: 'Opiniones', href: '#opiniones' },
  { label: 'Contacto', href: '#contacto' },
] as const;
