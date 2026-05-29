import { Link } from 'react-router-dom';
import { SystemBreadcrumb, SystemPageHeader, SystemSectionNav } from './SystemShared';

export function SystemPlaceholderPage({
  title,
  description,
  section,
  ctaLabel,
  ctaTo,
}: {
  title: string;
  description: string;
  section?: 'dashboard' | 'configuration';
  ctaLabel?: string;
  ctaTo?: string;
}) {
  return (
    <div className="space-y-6">
      <SystemBreadcrumb items={['Superadmin', section === 'dashboard' ? 'Dashboard' : section === 'configuration' ? 'Configuraciones' : 'Operación', title]} />
      <SystemPageHeader title={title} description={description} />
      {section ? <SystemSectionNav section={section} /> : null}
      <div className="rounded-3xl border border-stone-200 bg-white p-8 shadow-sm">
        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-copper">En preparación</p>
        <h2 className="mt-3 font-display text-3xl text-ink">Esta subventana queda preparada en la nueva navegación</h2>
        <p className="mt-3 max-w-3xl text-sm leading-7 text-stone-600">
          La estructura Superadmin ya quedó separada entre Dashboard de negocio y Configuraciones técnicas. Esta vista todavía no tiene un tablero específico implementado, pero ya tiene ruta estable y lugar reservado en navegación.
        </p>
        {ctaLabel && ctaTo ? (
          <Link to={ctaTo} className="mt-6 inline-flex rounded-2xl bg-stone-950 px-4 py-3 text-sm font-semibold text-white transition hover:bg-black">
            {ctaLabel}
          </Link>
        ) : null}
      </div>
    </div>
  );
}