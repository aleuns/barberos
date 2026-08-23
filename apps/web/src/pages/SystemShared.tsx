import { NavLink } from 'react-router-dom';

type SystemConfigurationLink = {
  readonly to: string;
  readonly label: string;
  readonly sidebarLabel?: string;
};

export const systemDashboardLinks = [
  { to: '/app/sistema/dashboard/resumen-ejecutivo', label: 'Resumen ejecutivo' },
  { to: '/app/sistema/dashboard/ventas-saas', label: 'Ventas SaaS' },
  { to: '/app/sistema/dashboard/suscripciones', label: 'Suscripciones' },
  { to: '/app/sistema/dashboard/cuentas', label: 'Cuentas' },
  { to: '/app/sistema/dashboard/performance-barberias', label: 'Performance de barberías' },
  { to: '/app/sistema/dashboard/referidos', label: 'Referentes' },
  { to: '/app/sistema/dashboard/riesgos', label: 'Riesgos' },
] as const;

export const systemConfigurationLinks: readonly SystemConfigurationLink[] = [
  { to: '/app/sistema/configuraciones/planes', label: 'Planes' },
  { to: '/app/sistema/configuraciones/especialidades', label: 'Especialidades' },
  { to: '/app/sistema/configuraciones/presets-servicios', label: 'Presets de servicios', sidebarLabel: 'Presets' },
  { to: '/app/sistema/configuraciones/providers-saas', label: 'Providers SaaS' },
  { to: '/app/sistema/configuraciones/mensajeria', label: 'Motor de Mensajería', sidebarLabel: 'Mensajería' },
  { to: '/app/sistema/configuraciones/sesiones-whatsapp', label: 'Sesiones de WhatsApp' },
  { to: '/app/sistema/configuraciones/asistente-landing', label: 'Asistente de landing' },
  { to: '/app/sistema/configuraciones/variables-entorno', label: 'Variables de entorno' },
  { to: '/app/sistema/configuraciones/backups', label: 'Backups' },
  { to: '/app/sistema/configuraciones/auditoria-tecnica', label: 'Auditoría técnica' },
  { to: '/app/sistema/configuraciones/versiones', label: 'Versiones' },
  { to: '/app/sistema/configuraciones/seguridad', label: 'Seguridad' },
  { to: '/app/sistema/configuraciones/alertas-tecnicas', label: 'Alertas técnicas' },
] as const;

export function SystemPageHeader({ title, description }: { title: string; description: string }) {
  return (
    <div>
      <p className="text-sm uppercase tracking-[0.2em] text-copper">Superadmin</p>
      <h1 className="font-display text-4xl text-ink">{title}</h1>
      <p className="mt-2 max-w-3xl text-sm leading-7 text-stone-600">{description}</p>
    </div>
  );
}

export function SystemBreadcrumb({ items }: { items: string[] }) {
  return (
    <nav aria-label="Breadcrumb" className="flex flex-wrap items-center gap-2 text-xs font-semibold uppercase tracking-[0.18em] text-stone-500">
      {items.map((item, index) => (
        <span key={`${item}-${index}`} className="inline-flex items-center gap-2">
          {index > 0 ? <span className="text-stone-300">/</span> : null}
          <span className={index === items.length - 1 ? 'text-stone-900' : undefined}>{item}</span>
        </span>
      ))}
    </nav>
  );
}

export function SystemSectionNav({ section }: { section?: 'dashboard' | 'configuration' }) {
  const links = section === 'dashboard'
    ? systemDashboardLinks
    : section === 'configuration'
      ? systemConfigurationLinks
      : [];

  const navLabel = section === 'dashboard' ? 'Navegación de Dashboard' : 'Navegación de Configuraciones';

  return links.length > 0 ? (
    <nav aria-label={navLabel} className="overflow-x-auto" data-testid={section === 'configuration' ? 'system-configuration-nav' : 'system-dashboard-nav'}>
      <div className="flex min-w-max gap-2 pb-1">
        {links.map((link) => (
          <NavLink
            key={link.to}
            to={link.to}
            className={({ isActive }) => isActive
              ? 'whitespace-nowrap rounded-full bg-stone-950 px-4 py-2 text-sm font-semibold text-white'
              : 'whitespace-nowrap rounded-full border border-stone-300 bg-white px-4 py-2 text-sm font-semibold text-stone-700'}
          >
            {link.label}
          </NavLink>
        ))}
      </div>
    </nav>
  ) : null;
}

export function formatDateTime(value?: string | null) {
  if (!value) {
    return 'Sin datos';
  }

  return new Intl.DateTimeFormat('es-AR', {
    dateStyle: 'short',
    timeStyle: 'short',
  }).format(new Date(value));
}

export function toneClass(status: string) {
  switch (status) {
    case 'critical':
    case 'failed':
      return 'border-rose-300 bg-rose-50 text-rose-900';
    case 'warning':
    case 'running':
      return 'border-amber-300 bg-amber-50 text-amber-900';
    default:
      return 'border-emerald-300 bg-emerald-50 text-emerald-900';
  }
}