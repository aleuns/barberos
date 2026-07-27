import { useEffect, useMemo, useState } from 'react';
import { api } from '../lib/api';
import { humanizeApiError } from '../lib/humanizeApiError';
import { SystemBreadcrumb, SystemPageHeader, SystemSectionNav } from './SystemShared';

type SystemServicePresetItem = {
  specialty: {
    slug: string;
    name: string;
    areaSlug: string;
    areaName: string;
  };
  preset: {
    id: string;
    source: 'SPECIALTY' | 'AREA_FALLBACK' | 'GENERAL_FALLBACK';
    services: Array<{
      key: string;
      name: string;
      category: string;
      durationMinutes: number;
      price: 0;
    }>;
  };
};

const sourceLabels: Record<SystemServicePresetItem['preset']['source'], string> = {
  SPECIALTY: 'Preset específico',
  AREA_FALLBACK: 'Fallback del área',
  GENERAL_FALLBACK: 'Sin preset específico',
};

export function SystemServicePresetsPage() {
  const [items, setItems] = useState<SystemServicePresetItem[]>([]);
  const [selectedSlug, setSelectedSlug] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError('');

    void api.get<{ items: SystemServicePresetItem[] }>('/system/service-presets')
      .then(({ data }) => {
        if (cancelled) return;
        setItems(data.items);
        setSelectedSlug((current) => current || data.items.find((item) => item.preset.services.length > 0)?.specialty.slug || data.items[0]?.specialty.slug || '');
      })
      .catch((loadError) => {
        if (!cancelled) {
          setError(humanizeApiError(loadError, { fallback: 'No pudimos cargar los presets de servicios.' }));
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, []);

  const selected = items.find((item) => item.specialty.slug === selectedSlug) ?? null;
  const categories = useMemo(() => {
    const grouped = new Map<string, SystemServicePresetItem['preset']['services']>();
    for (const service of selected?.preset.services ?? []) {
      grouped.set(service.category, [...(grouped.get(service.category) ?? []), service]);
    }
    return [...grouped.entries()];
  }, [selected]);

  return (
    <div className="space-y-6">
      <SystemBreadcrumb items={['Superadmin', 'Configuraciones', 'Presets de servicios']} />
      <SystemPageHeader title="Presets de servicios" description="Servicios sugeridos que se ofrecen durante el onboarding según la especialidad de la cuenta." />
      <SystemSectionNav section="configuration" />

      <div className="border-l-4 border-amber-500 bg-amber-50 px-5 py-4 text-sm leading-6 text-amber-950">
        <p className="font-semibold">Estos presets se usan como ayuda inicial durante el onboarding.</p>
        <p>Los cambios no modifican cuentas existentes ni servicios ya creados. Sólo afectan nuevas cuentas o futuras aplicaciones manuales del preset.</p>
        <p className="mt-2 text-amber-800">Vista sólo lectura: la edición requiere persistencia propia del catálogo y una migración autorizada.</p>
      </div>

      {loading ? <p className="text-sm text-stone-500">Cargando presets...</p> : null}
      {error ? <p className="text-sm text-red-600">{error}</p> : null}

      {!loading && !error ? (
        <div className="grid min-w-0 gap-6 xl:grid-cols-[minmax(18rem,0.85fr)_minmax(0,1.6fr)]">
          <div className="min-w-0 overflow-hidden border border-stone-200 bg-white">
            <div className="border-b border-stone-200 px-4 py-3">
              <h2 className="font-display text-2xl text-ink">Especialidades</h2>
              <p className="mt-1 text-xs text-stone-500">{items.length} especialidades activas</p>
            </div>
            <div className="max-h-[65vh] overflow-y-auto">
              {items.map((item) => {
                const active = item.specialty.slug === selectedSlug;
                return (
                  <button
                    key={item.specialty.slug}
                    type="button"
                    className={`flex w-full items-center justify-between gap-4 border-b border-stone-100 px-4 py-3 text-left ${active ? 'bg-stone-950 text-white' : 'bg-white text-stone-800 hover:bg-stone-50'}`}
                    onClick={() => setSelectedSlug(item.specialty.slug)}
                  >
                    <span className="min-w-0">
                      <span className="block truncate font-semibold">{item.specialty.name}</span>
                      <span className={`block truncate text-xs ${active ? 'text-stone-300' : 'text-stone-500'}`}>{item.specialty.areaName}</span>
                    </span>
                    <span className={`shrink-0 text-xs font-semibold ${active ? 'text-stone-200' : item.preset.services.length > 0 ? 'text-emerald-700' : 'text-stone-400'}`}>
                      {item.preset.services.length > 0 ? `${item.preset.services.length} servicios` : 'Sin preset'}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="min-w-0 border border-stone-200 bg-white p-5 sm:p-6">
            {selected ? (
              <div className="space-y-6">
                <div className="flex flex-col gap-3 border-b border-stone-200 pb-5 sm:flex-row sm:items-start sm:justify-between">
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-[0.18em] text-copper">{selected.specialty.areaName}</p>
                    <h2 className="mt-1 font-display text-3xl text-ink">{selected.specialty.name}</h2>
                    <p className="mt-1 text-sm text-stone-500">{sourceLabels[selected.preset.source]} · {selected.preset.id}</p>
                  </div>
                  <span className={`w-fit px-3 py-1 text-xs font-semibold ${selected.preset.services.length > 0 ? 'bg-emerald-50 text-emerald-800' : 'bg-stone-100 text-stone-600'}`}>
                    {selected.preset.services.length > 0 ? 'Activo' : 'Sin servicios'}
                  </span>
                </div>

                {categories.length > 0 ? categories.map(([category, services]) => (
                  <section key={category}>
                    <h3 className="font-display text-xl text-ink">{category}</h3>
                    <div className="mt-2 overflow-x-auto">
                      <table className="w-full min-w-[34rem] text-left text-sm">
                        <thead className="border-b border-stone-200 text-xs uppercase tracking-[0.12em] text-stone-500">
                          <tr><th className="py-2 pr-4">Servicio</th><th className="py-2 pr-4">Duración</th><th className="py-2">Precio inicial</th></tr>
                        </thead>
                        <tbody>
                          {services.map((service) => (
                            <tr key={service.key} className="border-b border-stone-100">
                              <td className="py-3 pr-4"><span className="font-medium text-stone-900">{service.name}</span><span className="mt-1 block font-mono text-xs text-stone-400">{service.key}</span></td>
                              <td className="py-3 pr-4 text-stone-600">{service.durationMinutes} min</td>
                              <td className="py-3 text-stone-600">Sin precio</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </section>
                )) : (
                  <p className="bg-stone-50 p-4 text-sm text-stone-600">Esta especialidad todavía no tiene servicios sugeridos específicos.</p>
                )}
              </div>
            ) : <p className="text-sm text-stone-500">Seleccioná una especialidad para ver su preset.</p>}
          </div>
        </div>
      ) : null}
    </div>
  );
}