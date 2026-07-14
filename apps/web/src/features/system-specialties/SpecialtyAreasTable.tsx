import type { SpecialtyAreaItem } from './types';

type SpecialtyAreasTableProps = {
  items: SpecialtyAreaItem[];
  onCreate: () => void;
  onEdit: (item: SpecialtyAreaItem) => void;
  onToggleStatus: (item: SpecialtyAreaItem) => void;
  onViewSpecialties: (item: SpecialtyAreaItem) => void;
};

function statusBadge(status: SpecialtyAreaItem['status']) {
  return status === 'ACTIVE'
    ? 'rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-900'
    : 'rounded-full border border-stone-300 bg-stone-100 px-2.5 py-1 text-xs font-semibold text-stone-700';
}

export function SpecialtyAreasTable({ items, onCreate, onEdit, onToggleStatus, onViewSpecialties }: SpecialtyAreasTableProps) {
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

      <div className="mt-4 overflow-x-auto">
        <table className="min-w-full text-left text-sm">
          <thead className="text-xs uppercase tracking-[0.16em] text-stone-500">
            <tr>
              <th className="px-3 py-2">Orden</th>
              <th className="px-3 py-2">Nombre</th>
              <th className="px-3 py-2">Slug</th>
              <th className="px-3 py-2">Estado</th>
              <th className="px-3 py-2">Especialidades</th>
              <th className="px-3 py-2">Acciones</th>
            </tr>
          </thead>
          <tbody>
            {items.map((item) => (
              <tr key={item.id} className="border-t border-stone-200 align-top text-stone-700">
                <td className="px-3 py-3">{item.displayOrder}</td>
                <td className="px-3 py-3 font-semibold text-ink">{item.name}</td>
                <td className="px-3 py-3">{item.slug}</td>
                <td className="px-3 py-3"><span className={statusBadge(item.status)}>{item.status}</span></td>
                <td className="px-3 py-3">{item.specialtiesCount}</td>
                <td className="px-3 py-3">
                  <div className="flex flex-wrap gap-2">
                    <button type="button" onClick={() => onEdit(item)} className="rounded-2xl border border-stone-300 px-3 py-2 text-xs font-semibold text-stone-700">Editar</button>
                    <button type="button" onClick={() => onToggleStatus(item)} className="rounded-2xl border border-stone-300 px-3 py-2 text-xs font-semibold text-stone-700">{item.status === 'ACTIVE' ? 'Desactivar' : 'Activar'}</button>
                    <button type="button" onClick={() => onViewSpecialties(item)} className="rounded-2xl border border-stone-300 px-3 py-2 text-xs font-semibold text-stone-700">Ver especialidades</button>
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