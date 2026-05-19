type ReportFiltersValue = {
  period: string;
  scope: string;
  entity: string;
};

type ReportFiltersProps = {
  value: ReportFiltersValue;
  onChange: (value: ReportFiltersValue) => void;
  disableEntity?: boolean;
};

export function ReportFilters({ value, onChange, disableEntity = false }: ReportFiltersProps) {
  return (
    <div className="grid gap-3 rounded-3xl border border-stone-200 bg-white p-4 shadow-sm md:grid-cols-3">
      <label className="text-sm text-stone-700">
        <span className="mb-2 block text-xs font-semibold uppercase tracking-[0.16em] text-stone-500">Período</span>
        <select className="w-full rounded-2xl border border-stone-300 px-4 py-3" value={value.period} onChange={(event) => onChange({ ...value, period: event.target.value })}>
          <option value="today">Hoy</option>
          <option value="week">Últimos 7 días</option>
          <option value="month">Este mes</option>
          <option value="quarter">Trimestre</option>
        </select>
      </label>
      <label className="text-sm text-stone-700">
        <span className="mb-2 block text-xs font-semibold uppercase tracking-[0.16em] text-stone-500">Sucursal</span>
        <select className="w-full rounded-2xl border border-stone-300 px-4 py-3" value={value.scope} onChange={(event) => onChange({ ...value, scope: event.target.value })}>
          <option value="active">Sucursal activa</option>
          <option value="all">Toda la cuenta</option>
        </select>
      </label>
      <label className="text-sm text-stone-700">
        <span className="mb-2 block text-xs font-semibold uppercase tracking-[0.16em] text-stone-500">Entidad</span>
        <select className="w-full rounded-2xl border border-stone-300 px-4 py-3 disabled:bg-stone-100" disabled={disableEntity} value={value.entity} onChange={(event) => onChange({ ...value, entity: event.target.value })}>
          <option value="all">Todas</option>
          <option value="mine">Solo lo mío</option>
          <option value="team">Equipo</option>
        </select>
      </label>
    </div>
  );
}