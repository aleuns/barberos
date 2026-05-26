import { NavLink } from 'react-router-dom';

export function SystemPageHeader({ title, description }: { title: string; description: string }) {
  return (
    <div>
      <p className="text-sm uppercase tracking-[0.2em] text-copper">Superadmin</p>
      <h1 className="font-display text-4xl text-ink">{title}</h1>
      <p className="mt-2 max-w-3xl text-sm leading-7 text-stone-600">{description}</p>
    </div>
  );
}

export function SystemSectionNav() {
  const links = [
    { to: '/app/sistema/estado', label: 'Estado' },
    { to: '/app/sistema/cuentas', label: 'Cuentas' },
    { to: '/app/sistema/planes', label: 'Planes' },
    { to: '/app/sistema/variables-entorno', label: 'Variables de Entorno' },
    { to: '/app/sistema/backups', label: 'Backups' },
    { to: '/app/sistema/alertas', label: 'Alertas' },
    { to: '/app/sistema/referidos', label: 'Referidos' },
    { to: '/app/sistema/auditoria', label: 'Auditoría técnica' },
    { to: '/app/sistema/versiones', label: 'Versiones' },
  ];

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