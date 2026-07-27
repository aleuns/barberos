import type { SpecialtyAreaItem, SpecialtyFilters, SpecialtyItem } from './types';

type SpecialtiesTableProps = {
  items: SpecialtyItem[];
  areas: SpecialtyAreaItem[];
  filters: SpecialtyFilters;
  onFiltersChange: (patch: Partial<SpecialtyFilters>) => void;
  onCreate: () => void;
  onEdit: (item: SpecialtyItem) => void;
  onDuplicate: (item: SpecialtyItem) => void;
  onToggleStatus: (item: SpecialtyItem) => void;
  onPreview: (item: SpecialtyItem) => void;
  onCopyFutureUrl: (item: SpecialtyItem) => void;
};

function statusBadge(status: SpecialtyItem['status']) {
  return status === 'ACTIVE'
    ? 'rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-900'
    : 'rounded-full border border-stone-300 bg-stone-100 px-2.5 py-1 text-xs font-semibold text-stone-700';
}

export function SpecialtiesTable({ items, areas, filters, onFiltersChange, onCreate, onEdit, onDuplicate, onToggleStatus, onPreview, onCopyFutureUrl }: SpecialtiesTableProps) {
  return (
    <section className="rounded-[2rem] border border-stone-200 bg-white p-5 shadow-sm">
      <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-copper">Especialidades</p>
          <h2 className="text-2xl font-semibold text-ink">ABM SEO/comercial</h2>
        </div>
        <button type="button" onClick={onCreate} className="rounded-2xl bg-stone-950 px-4 py-3 text-sm font-semibold text-white">
          Nueva especialidad
        </button>
      </div>

      <div className="mt-4 grid gap-3 md:grid-cols-4">
        <label className="grid gap-1 text-sm text-stone-700">
          <span>Área</span>
          <select value={filters.areaId} onChange={(event) => onFiltersChange({ areaId: event.target.value })} className="rounded-2xl border border-stone-300 px-3 py-2">
            <option value="">Todas</option>
            {areas.map((area) => <option key={area.id} value={area.id}>{area.name}</option>)}
          </select>
        </label>
        <label className="grid gap-1 text-sm text-stone-700">
          <span>Estado</span>
          <select value={filters.status} onChange={(event) => onFiltersChange({ status: event.target.value as SpecialtyFilters['status'] })} className="rounded-2xl border border-stone-300 px-3 py-2">
            <option value="">Todos</option>
            <option value="ACTIVE">ACTIVE</option>
            <option value="INACTIVE">INACTIVE</option>
          </select>
        </label>
        <label className="grid gap-1 text-sm text-stone-700 md:col-span-2">
          <span>Búsqueda</span>
          <input value={filters.search} onChange={(event) => onFiltersChange({ search: event.target.value })} placeholder="Nombre o slug" className="rounded-2xl border border-stone-300 px-3 py-2" />
        </label>
      </div>

      <label className="mt-3 inline-flex items-center gap-2 text-sm text-stone-700">
        <input type="checkbox" checked={filters.incompleteOnly} onChange={(event) => onFiltersChange({ incompleteOnly: event.target.checked })} />
        Mostrar sólo contenido incompleto
      </label>

      <div className="mt-3 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
        INACTIVE no se publicará ni se indexará cuando la landing de especialidades se habilite en la fase siguiente.
      </div>

      <div className="mt-4 grid gap-3">
        {items.map((item) => (
          <article key={item.id} className="min-w-0 rounded-2xl border border-stone-200 p-4">
            <div className="flex min-w-0 items-start justify-between gap-3">
              <div className="min-w-0">
                <h3 className="truncate font-semibold text-ink">{item.name}</h3>
                <p className="truncate text-xs text-stone-500">{item.area.name} · {item.slug}</p>
                {!item.contentComplete ? <p className="mt-1 text-xs text-amber-700">Contenido incompleto</p> : null}
              </div>
              <span className={statusBadge(item.status)}>{item.status}</span>
            </div>

            <div className="mt-3 grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
              <button type="button" onClick={() => onPreview(item)} className="col-span-2 min-w-0 rounded-xl bg-stone-950 px-2 py-2 text-xs font-semibold text-white sm:col-span-1">Ver detalle</button>
              <button type="button" onClick={() => onEdit(item)} className="min-w-0 rounded-xl border border-stone-300 px-2 py-2 text-xs font-semibold text-stone-700">Editar</button>
              <button type="button" onClick={() => onDuplicate(item)} className="min-w-0 rounded-xl border border-stone-300 px-2 py-2 text-xs font-semibold text-stone-700">Duplicar</button>
              <button type="button" onClick={() => onToggleStatus(item)} className="min-w-0 rounded-xl border border-stone-300 px-2 py-2 text-xs font-semibold text-stone-700">{item.status === 'ACTIVE' ? 'Desactivar' : 'Activar'}</button>
              <button type="button" onClick={() => onCopyFutureUrl(item)} className="min-w-0 rounded-xl border border-stone-300 px-2 py-2 text-xs font-semibold text-stone-700">Copiar URL</button>
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}