import { NavLink } from 'react-router-dom';

export const systemDashboardLinks = [
  { to: '/app/sistema/dashboard/resumen-ejecutivo', label: 'Resumen ejecutivo' },
  { to: '/app/sistema/dashboard/ventas-saas', label: 'Ventas SaaS' },
  { to: '/app/sistema/dashboard/suscripciones', label: 'Suscripciones' },
  { to: '/app/sistema/dashboard/cuentas', label: 'Cuentas' },
  { to: '/app/sistema/dashboard/performance-barberias', label: 'Performance de barberías' },
  { to: '/app/sistema/dashboard/referidos', label: 'Referidos' },
  { to: '/app/sistema/dashboard/riesgos', label: 'Riesgos' },
] as const;

export const systemConfigurationLinks = [
  { to: '/app/sistema/configuraciones/planes', label: 'Planes' },
  { to: '/app/sistema/configuraciones/providers-saas', label: 'Providers SaaS' },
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

export function SystemSectionNav({ section }: { section?: 'dashboard' | 'configuration' }) {
  const groupLinks = [
    { to: '/app/sistema/dashboard/resumen-ejecutivo', label: 'Dashboard' },
    { to: '/app/sistema/configuraciones/planes', label: 'Configuraciones' },
  ] as const;
  const links = section === 'dashboard'
    ? systemDashboardLinks
    : section === 'configuration'
      ? systemConfigurationLinks
      : [];

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-3">
        {groupLinks.map((link) => (
          <NavLink
            key={link.to}
            to={link.to}
            className={({ isActive }) => isActive
              ? 'rounded-2xl bg-stone-950 px-4 py-2 text-sm font-semibold text-white'
              : 'rounded-2xl border border-stone-300 bg-white px-4 py-2 text-sm font-semibold text-stone-700'}
          >
            {link.label}
          </NavLink>
        ))}
      </div>
      {links.length > 0 ? (
        <div className="flex flex-wrap gap-3">
          {links.map((link) => (
            <NavLink
              key={link.to}
              to={link.to}
              className={({ isActive }) => isActive
                ? 'rounded-2xl bg-stone-950 px-4 py-2 text-sm font-semibold text-white'
                : 'rounded-2xl border border-stone-300 bg-white px-4 py-2 text-sm font-semibold text-stone-700'}
            >
              {link.label}
            </NavLink>
          ))}
        </div>
      ) : null}
    </div>
  );
}

export function SystemStandaloneNav() {
  const links = [
    { to: '/app/sistema/dashboard/resumen-ejecutivo', label: 'Dashboard' },
    { to: '/app/sistema/dashboard/cuentas', label: 'Cuentas' },
    { to: '/app/sistema/dashboard/referidos', label: 'Referidos' },
    { to: '/app/sistema/notificaciones', label: 'Notificaciones' },
    { to: '/app/sistema/configuraciones/planes', label: 'Configuraciones' },
  ] as const;

  return (
    <div className="flex flex-wrap gap-3">
      {links.map((link) => (
        <NavLink
          key={link.to}
          to={link.to}
          className={({ isActive }) => isActive
            ? 'rounded-2xl bg-stone-950 px-4 py-2 text-sm font-semibold text-white'
            : 'rounded-2xl border border-stone-300 bg-white px-4 py-2 text-sm font-semibold text-stone-700'}
        >
          {link.label}
        </NavLink>
      ))}
    </div>
  );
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