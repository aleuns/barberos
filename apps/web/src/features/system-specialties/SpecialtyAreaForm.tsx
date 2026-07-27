import type { SpecialtyAreaFormValues } from './types';

type SpecialtyAreaFormProps = {
  mode: 'create' | 'edit';
  values: SpecialtyAreaFormValues;
  errors: Partial<Record<keyof SpecialtyAreaFormValues, string>>;
  saving: boolean;
  onChange: (patch: Partial<SpecialtyAreaFormValues>) => void;
  onCancel: () => void;
  onSubmit: () => void;
};

export function SpecialtyAreaForm({ mode, values, errors, saving, onChange, onCancel, onSubmit }: SpecialtyAreaFormProps) {
  return (
    <section className="rounded-[2rem] border border-stone-200 bg-white p-5 shadow-sm">
      <div className="flex flex-col gap-2 md:flex-row md:items-start md:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-copper">Área</p>
          <h2 className="text-2xl font-semibold text-ink">{mode === 'create' ? 'Nueva área' : 'Editar área'}</h2>
        </div>
        <button type="button" onClick={onCancel} className="rounded-2xl border border-stone-300 px-4 py-2 text-sm font-semibold text-stone-700">
          Cancelar
        </button>
      </div>

      <div className="mt-4 grid gap-4 md:grid-cols-2">
        <label className="grid gap-1 text-sm text-stone-700">
          <span>Nombre</span>
          <input value={values.name} onChange={(event) => onChange({ name: event.target.value })} className="rounded-2xl border border-stone-300 px-3 py-2" />
          {errors.name ? <span className="text-xs text-rose-700">{errors.name}</span> : null}
        </label>
        <label className="grid gap-1 text-sm text-stone-700">
          <span>Slug</span>
          <input value={values.slug} onChange={(event) => onChange({ slug: event.target.value })} className="rounded-2xl border border-stone-300 px-3 py-2" />
          {errors.slug ? <span className="text-xs text-rose-700">{errors.slug}</span> : null}
        </label>
        <label className="grid gap-1 text-sm text-stone-700 md:col-span-2">
          <span>Descripción</span>
          <textarea value={values.description} onChange={(event) => onChange({ description: event.target.value })} rows={3} className="rounded-2xl border border-stone-300 px-3 py-2" />
        </label>
        <label className="grid gap-1 text-sm text-stone-700">
          <span>Estado</span>
          <select value={values.status} onChange={(event) => onChange({ status: event.target.value as SpecialtyAreaFormValues['status'] })} className="rounded-2xl border border-stone-300 px-3 py-2">
            <option value="ACTIVE">ACTIVE</option>
            <option value="INACTIVE">INACTIVE</option>
          </select>
        </label>
        <label className="grid gap-1 text-sm text-stone-700">
          <span>Orden</span>
          <input value={values.displayOrder} onChange={(event) => onChange({ displayOrder: event.target.value })} inputMode="numeric" className="rounded-2xl border border-stone-300 px-3 py-2" />
        </label>
      </div>

      <div className="sticky bottom-0 -mx-5 mt-5 flex justify-end border-t border-stone-200 bg-white px-5 py-4">
        <button type="button" onClick={onSubmit} disabled={saving} className="rounded-2xl bg-stone-950 px-5 py-3 text-sm font-semibold text-white disabled:opacity-60">
          {saving ? 'Guardando...' : mode === 'create' ? 'Crear área' : 'Guardar área'}
        </button>
      </div>
    </section>
  );
}