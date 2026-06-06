import { Link } from 'react-router-dom';
import { SystemPageHeader, SystemSectionNav } from './SystemShared';

export function SystemSecurityPage() {
  return (
    <div className="space-y-6">
      <SystemPageHeader
        title="Seguridad"
        description="Concentrá aquí endurecimiento operativo, trazabilidad y accesos. Las políticas funcionales de comunicación viven ahora en Motor de Mensajería."
      />
      <SystemSectionNav section="configuration" />

      <div className="grid gap-4 md:grid-cols-2">
        <section className="rounded-3xl border border-stone-200 bg-white p-6 shadow-sm">
          <p className="text-xs uppercase tracking-[0.18em] text-stone-500">Reorganización aplicada</p>
          <h2 className="mt-2 font-display text-3xl text-ink">Políticas funcionales fuera de Seguridad</h2>
          <p className="mt-3 text-sm text-stone-600">Canales, casos de uso, templates y eventos funcionales de comunicación se administran desde Motor de Mensajería para no mezclar seguridad con operación conversacional.</p>
          <Link to="/app/sistema/configuraciones/mensajeria" className="mt-5 inline-flex rounded-2xl bg-stone-950 px-4 py-2 text-sm font-semibold text-white">
            Ir a Motor de Mensajería
          </Link>
        </section>

        <section className="rounded-3xl border border-stone-200 bg-white p-6 shadow-sm">
          <p className="text-xs uppercase tracking-[0.18em] text-stone-500">Infraestructura técnica</p>
          <h2 className="mt-2 font-display text-3xl text-ink">Variables y auditoría</h2>
          <p className="mt-3 text-sm text-stone-600">Los tokens, secrets, SMTP, WhatsApp técnico, servidor, Mercado Pago y Rebill siguen en Variables de entorno. La trazabilidad de cambios críticos queda en Auditoría técnica.</p>
          <div className="mt-5 flex flex-wrap gap-3">
            <Link to="/app/sistema/configuraciones/variables-entorno" className="rounded-2xl border border-stone-300 px-4 py-2 text-sm font-semibold text-stone-700">
              Ver Variables de entorno
            </Link>
            <Link to="/app/sistema/configuraciones/auditoria-tecnica" className="rounded-2xl border border-stone-300 px-4 py-2 text-sm font-semibold text-stone-700">
              Ver Auditoría técnica
            </Link>
          </div>
        </section>
      </div>
    </div>
  );
}