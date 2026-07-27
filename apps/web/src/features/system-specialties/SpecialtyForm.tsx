import { SpecialtyContentEditor } from './SpecialtyContentEditor';
import { SpecialtyFaqEditor } from './SpecialtyFaqEditor';
import type { SpecialtyAreaItem, SpecialtyFormValues } from './types';

type SpecialtyFormProps = {
  mode: 'create' | 'edit' | 'duplicate';
  values: SpecialtyFormValues;
  errors: Partial<Record<keyof SpecialtyFormValues, string>>;
  areas: SpecialtyAreaItem[];
  saving: boolean;
  onChange: (patch: Partial<SpecialtyFormValues>) => void;
  onCancel: () => void;
  onSubmit: () => void;
};

export function SpecialtyForm({ mode, values, errors, areas, saving, onChange, onCancel, onSubmit }: SpecialtyFormProps) {
  return (
    <section className="rounded-[2rem] border border-stone-200 bg-white p-5 shadow-sm">
      <div className="flex flex-col gap-2 md:flex-row md:items-start md:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-copper">Especialidad</p>
          <h2 className="text-2xl font-semibold text-ink">
            {mode === 'create' ? 'Nueva especialidad' : mode === 'duplicate' ? 'Duplicar especialidad' : 'Editar especialidad'}
          </h2>
        </div>
        <button type="button" onClick={onCancel} className="rounded-2xl border border-stone-300 px-4 py-2 text-sm font-semibold text-stone-700">
          Cancelar
        </button>
      </div>

      <div className="mt-5 grid gap-5">
        <section className="grid gap-4 rounded-3xl border border-stone-200 bg-stone-50 p-4">
          <h3 className="text-lg font-semibold text-ink">1. Identidad</h3>
          <div className="grid gap-4 md:grid-cols-2">
            <label className="grid gap-1 text-sm text-stone-700">
              <span>Área</span>
              <select value={values.areaId} onChange={(event) => onChange({ areaId: event.target.value })} className="rounded-2xl border border-stone-300 bg-white px-3 py-2">
                <option value="">Seleccionar área</option>
                {areas.map((area) => <option key={area.id} value={area.id}>{area.name}</option>)}
              </select>
              {errors.areaId ? <span className="text-xs text-rose-700">{errors.areaId}</span> : null}
            </label>
            <label className="grid gap-1 text-sm text-stone-700">
              <span>Estado</span>
              <select value={values.status} onChange={(event) => onChange({ status: event.target.value as SpecialtyFormValues['status'] })} className="rounded-2xl border border-stone-300 bg-white px-3 py-2">
                <option value="ACTIVE">ACTIVE</option>
                <option value="INACTIVE">INACTIVE</option>
              </select>
            </label>
            <label className="grid gap-1 text-sm text-stone-700">
              <span>Nombre</span>
              <input value={values.name} onChange={(event) => onChange({ name: event.target.value })} className="rounded-2xl border border-stone-300 bg-white px-3 py-2" />
              {errors.name ? <span className="text-xs text-rose-700">{errors.name}</span> : null}
            </label>
            <label className="grid gap-1 text-sm text-stone-700">
              <span>Nombre plural</span>
              <input value={values.pluralName} onChange={(event) => onChange({ pluralName: event.target.value })} className="rounded-2xl border border-stone-300 bg-white px-3 py-2" />
            </label>
            <label className="grid gap-1 text-sm text-stone-700">
              <span>Slug</span>
              <input value={values.slug} onChange={(event) => onChange({ slug: event.target.value })} className="rounded-2xl border border-stone-300 bg-white px-3 py-2" />
              {errors.slug ? <span className="text-xs text-rose-700">{errors.slug}</span> : null}
            </label>
            <label className="grid gap-1 text-sm text-stone-700">
              <span>Aliases</span>
              <input value={values.aliases} onChange={(event) => onChange({ aliases: event.target.value })} placeholder="Separados por coma" className="rounded-2xl border border-stone-300 bg-white px-3 py-2" />
            </label>
            <label className="grid gap-1 text-sm text-stone-700">
              <span>Orden</span>
              <input value={values.displayOrder} onChange={(event) => onChange({ displayOrder: event.target.value })} inputMode="numeric" className="rounded-2xl border border-stone-300 bg-white px-3 py-2" />
            </label>
          </div>
        </section>

        <details className="group rounded-3xl border border-stone-200 bg-stone-50 p-4">
          <summary className="cursor-pointer text-lg font-semibold text-ink">SEO avanzado</summary>
          <div className="grid gap-4 md:grid-cols-2">
            <label className="grid gap-1 text-sm text-stone-700 md:col-span-2">
              <span>SEO title</span>
              <input value={values.seoTitle} onChange={(event) => onChange({ seoTitle: event.target.value })} className="rounded-2xl border border-stone-300 bg-white px-3 py-2" />
            </label>
            <label className="grid gap-1 text-sm text-stone-700 md:col-span-2">
              <span>SEO description</span>
              <textarea value={values.seoDescription} onChange={(event) => onChange({ seoDescription: event.target.value })} rows={3} className="rounded-2xl border border-stone-300 bg-white px-3 py-2" />
            </label>
            <label className="grid gap-1 text-sm text-stone-700">
              <span>Canonical path</span>
              <input value={values.canonicalPath} onChange={(event) => onChange({ canonicalPath: event.target.value })} className="rounded-2xl border border-stone-300 bg-white px-3 py-2" />
            </label>
            <label className="grid gap-1 text-sm text-stone-700">
              <span>Sitemap priority</span>
              <input value={values.sitemapPriority} onChange={(event) => onChange({ sitemapPriority: event.target.value })} className="rounded-2xl border border-stone-300 bg-white px-3 py-2" />
            </label>
            <label className="grid gap-1 text-sm text-stone-700">
              <span>Sitemap changefreq</span>
              <input value={values.sitemapChangefreq} onChange={(event) => onChange({ sitemapChangefreq: event.target.value })} className="rounded-2xl border border-stone-300 bg-white px-3 py-2" />
            </label>
          </div>
        </details>

        <details className="rounded-3xl border border-stone-200 bg-stone-50 p-4">
          <summary className="cursor-pointer text-lg font-semibold text-ink">Contenido comercial y hero</summary>
          <div className="grid gap-4 md:grid-cols-2">
            <label className="grid gap-1 text-sm text-stone-700">
              <span>Hero title</span>
              <input value={values.heroTitle} onChange={(event) => onChange({ heroTitle: event.target.value })} className="rounded-2xl border border-stone-300 bg-white px-3 py-2" />
            </label>
            <label className="grid gap-1 text-sm text-stone-700">
              <span>Hero subtitle</span>
              <input value={values.heroSubtitle} onChange={(event) => onChange({ heroSubtitle: event.target.value })} className="rounded-2xl border border-stone-300 bg-white px-3 py-2" />
            </label>
            <label className="grid gap-1 text-sm text-stone-700 md:col-span-2">
              <span>Positioning</span>
              <textarea value={values.positioning} onChange={(event) => onChange({ positioning: event.target.value })} rows={3} className="rounded-2xl border border-stone-300 bg-white px-3 py-2" />
            </label>
          </div>
        </details>

        <details className="rounded-3xl border border-stone-200 bg-stone-50 p-4">
          <summary className="cursor-pointer text-lg font-semibold text-ink">Personalización avanzada</summary>
          <div className="mt-4">
          <SpecialtyContentEditor
            painPoints={values.painPoints}
            adaptedFeatures={values.adaptedFeatures}
            exampleServices={values.exampleServices}
            serviceCategories={values.serviceCategories}
            onChange={onChange}
          />
          </div>
        </details>

        <details className="rounded-3xl border border-stone-200 bg-stone-50 p-4">
          <summary className="cursor-pointer text-lg font-semibold text-ink">FAQ</summary>
          <div className="mt-4">
          <SpecialtyFaqEditor items={values.faqItems} onChange={(faqItems) => onChange({ faqItems })} />
          </div>
        </details>

        <details className="rounded-3xl border border-stone-200 bg-stone-50 p-4">
          <summary className="cursor-pointer text-lg font-semibold text-ink">CTA y adquisición</summary>
          <div className="grid gap-4 md:grid-cols-2">
            <label className="grid gap-1 text-sm text-stone-700">
              <span>Recommended plan</span>
              <select value={values.recommendedPlan} onChange={(event) => onChange({ recommendedPlan: event.target.value as SpecialtyFormValues['recommendedPlan'] })} className="rounded-2xl border border-stone-300 bg-white px-3 py-2">
                <option value="INITIAL">INITIAL</option>
                <option value="PROFESSIONAL">PROFESSIONAL</option>
                <option value="MULTI_BRANCH">MULTI_BRANCH</option>
              </select>
            </label>
            <label className="grid gap-1 text-sm text-stone-700">
              <span>Benefit code</span>
              <input value={values.benefitCode} onChange={(event) => onChange({ benefitCode: event.target.value })} className="rounded-2xl border border-stone-300 bg-white px-3 py-2" />
            </label>
            <label className="grid gap-1 text-sm text-stone-700">
              <span>Campaign code</span>
              <input value={values.campaignCode} onChange={(event) => onChange({ campaignCode: event.target.value })} className="rounded-2xl border border-stone-300 bg-white px-3 py-2" />
            </label>
            <label className="grid gap-1 text-sm text-stone-700">
              <span>Primary CTA label</span>
              <input value={values.primaryCtaLabel} onChange={(event) => onChange({ primaryCtaLabel: event.target.value })} className="rounded-2xl border border-stone-300 bg-white px-3 py-2" />
            </label>
            <label className="grid gap-1 text-sm text-stone-700">
              <span>Secondary CTA label</span>
              <input value={values.secondaryCtaLabel} onChange={(event) => onChange({ secondaryCtaLabel: event.target.value })} className="rounded-2xl border border-stone-300 bg-white px-3 py-2" />
            </label>
          </div>
        </details>
      </div>

      <div className="sticky bottom-0 -mx-5 mt-5 flex justify-end border-t border-stone-200 bg-white px-5 py-4">
        <button type="button" onClick={onSubmit} disabled={saving} className="rounded-2xl bg-stone-950 px-5 py-3 text-sm font-semibold text-white disabled:opacity-60">
          {saving ? 'Guardando...' : mode === 'create' ? 'Crear especialidad' : mode === 'duplicate' ? 'Guardar duplicado' : 'Guardar cambios'}
        </button>
      </div>
    </section>
  );
}