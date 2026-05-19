export const productName = 'Barber Manager';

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
