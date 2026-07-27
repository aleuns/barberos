import type { SpecialtyAreaItem } from './types';

type SpecialtyAreasTableProps = {
  items: SpecialtyAreaItem[];
  selectedId: string | null;
  onCreate: () => void;
  onSelect: (item: SpecialtyAreaItem) => void;
  onEdit: (item: SpecialtyAreaItem) => void;
  onToggleStatus: (item: SpecialtyAreaItem) => void;
  onViewSpecialties: (item: SpecialtyAreaItem) => void;
};

function statusBadge(status: SpecialtyAreaItem['status']) {
  return status === 'ACTIVE'
    ? 'rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-900'
    : 'rounded-full border border-stone-300 bg-stone-100 px-2.5 py-1 text-xs font-semibold text-stone-700';
}

export function SpecialtyAreasTable({ items, selectedId, onCreate, onSelect, onEdit, onToggleStatus, onViewSpecialties }: SpecialtyAreasTableProps) {
  return (
    <section className="rounded-[2rem] border border-stone-200 bg-white p-5 shadow-sm">
      <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-copper">Configuraciones</p>
          <h2 className="text-2xl font-semibold text-ink">Áreas</h2>
        </div>
        <button type="button" onClick={onCreate} className="rounded-2xl bg-stone-950 px-4 py-3 text-sm font-semibold text-white">
          Crear área
        </button>
      </div>

      <div className="mt-4 grid max-h-[32rem] gap-2 overflow-y-auto pr-1" role="list" aria-label="Áreas configuradas">
        {items.map((item) => (
          <article
            key={item.id}
            className={`grid min-w-0 gap-3 rounded-2xl border p-4 transition-colors ${selectedId === item.id ? 'border-stone-900 bg-stone-50' : 'border-stone-200'}`}
          >
            <button type="button" onClick={() => onSelect(item)} className="min-w-0 text-left">
              <div className="flex min-w-0 items-start justify-between gap-3">
                <div className="min-w-0">
                  <h3 className="truncate font-semibold text-ink">{item.name}</h3>
                  <p className="hidden truncate text-xs text-stone-500 sm:block">{item.slug}</p>
                </div>
                <span className={statusBadge(item.status)}>{item.status}</span>
              </div>
              <p className="mt-2 text-sm text-stone-600">{item.specialtiesCount} especialidades</p>
            </button>

            <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
              <button type="button" onClick={() => onViewSpecialties(item)} className="col-span-2 min-w-0 rounded-xl bg-stone-950 px-3 py-2 text-xs font-semibold text-white sm:order-3 sm:ml-auto">Ver especialidades</button>
              <button type="button" onClick={() => onEdit(item)} className="min-w-0 rounded-xl border border-stone-300 px-2 py-2 text-xs font-semibold text-stone-700">Editar</button>
              <button type="button" onClick={() => onToggleStatus(item)} className="min-w-0 rounded-xl border border-stone-300 px-2 py-2 text-xs font-semibold text-stone-700">{item.status === 'ACTIVE' ? 'Desactivar' : 'Activar'}</button>
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}