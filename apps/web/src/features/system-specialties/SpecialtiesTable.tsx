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

      <div className="mt-4 overflow-x-auto">
        <table className="min-w-full text-left text-sm">
          <thead className="text-xs uppercase tracking-[0.16em] text-stone-500">
            <tr>
              <th className="px-3 py-2">Orden</th>
              <th className="px-3 py-2">Especialidad</th>
              <th className="px-3 py-2">Área</th>
              <th className="px-3 py-2">Slug</th>
              <th className="px-3 py-2">Estado</th>
              <th className="px-3 py-2">Campaign</th>
              <th className="px-3 py-2">Canonical</th>
              <th className="px-3 py-2">Acciones</th>
            </tr>
          </thead>
          <tbody>
            {items.map((item) => (
              <tr key={item.id} className="border-t border-stone-200 align-top text-stone-700">
                <td className="px-3 py-3">{item.displayOrder}</td>
                <td className="px-3 py-3">
                  <div className="font-semibold text-ink">{item.name}</div>
                  {!item.contentComplete ? <div className="mt-1 text-xs text-amber-700">Incompleto: {item.incompleteFields.join(', ')}</div> : null}
                </td>
                <td className="px-3 py-3">{item.area.name}</td>
                <td className="px-3 py-3">{item.slug}</td>
                <td className="px-3 py-3"><span className={statusBadge(item.status)}>{item.status}</span></td>
                <td className="px-3 py-3">{item.campaignCode ?? 'Sin code'}</td>
                <td className="px-3 py-3">{item.canonicalPath ?? 'Sin canonical'}</td>
                <td className="px-3 py-3">
                  <div className="flex flex-wrap gap-2">
                    <button type="button" onClick={() => onEdit(item)} className="rounded-2xl border border-stone-300 px-3 py-2 text-xs font-semibold text-stone-700">Editar</button>
                    <button type="button" onClick={() => onDuplicate(item)} className="rounded-2xl border border-stone-300 px-3 py-2 text-xs font-semibold text-stone-700">Duplicar</button>
                    <button type="button" onClick={() => onToggleStatus(item)} className="rounded-2xl border border-stone-300 px-3 py-2 text-xs font-semibold text-stone-700">{item.status === 'ACTIVE' ? 'Desactivar' : 'Activar'}</button>
                    <button type="button" onClick={() => onPreview(item)} className="rounded-2xl border border-stone-300 px-3 py-2 text-xs font-semibold text-stone-700">Vista previa</button>
                    <button type="button" onClick={() => onCopyFutureUrl(item)} className="rounded-2xl border border-stone-300 px-3 py-2 text-xs font-semibold text-stone-700">Copiar URL de especialidad</button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}