import { type AccountPlan } from '@barberos/shared';
import { useEffect, useState } from 'react';
import { api } from '../lib/api';
import { humanizeApiError } from '../lib/humanizeApiError';
import { SystemPageHeader, SystemSectionNav } from './SystemShared';

type PlanPriceItem = {
  id: string | null;
  billingCycle: 'monthly' | 'annual';
  amount: number;
  currency: string;
  validFrom: string | null;
  validTo: string | null;
  createdAt: string | null;
  createdByUserId: string | null;
  source: 'database' | 'fallback';
};

type PlanItem = {
  id: string | null;
  code: AccountPlan;
  name: string;
  description: string | null;
  active: boolean;
  publiclyAvailable: boolean;
  sortOrder: number;
  currency: string;
  monthlyAmount: number;
  annualAmount: number;
  currentPrices: PlanPriceItem[];
  priceHistory: PlanPriceItem[];
  maxBranches: number | null;
  maxBarbers: number | null;
  maxUsers: number | null;
};

type PlanDraft = {
  name: string;
  description: string;
  monthlyAmount: string;
  annualAmount: string;
  currency: string;
  active: boolean;
  publiclyAvailable: boolean;
  sortOrder: string;
  maxBranches: string;
  maxBarbers: string;
  maxUsers: string;
};

function buildDraft(item: PlanItem): PlanDraft {
  return {
    name: item.name,
    description: item.description ?? '',
    monthlyAmount: String(item.monthlyAmount ?? 0),
    annualAmount: String(item.annualAmount ?? 0),
    currency: item.currency,
    active: item.active,
    publiclyAvailable: item.publiclyAvailable,
    sortOrder: String(item.sortOrder ?? 0),
    maxBranches: item.maxBranches == null ? '' : String(item.maxBranches),
    maxBarbers: item.maxBarbers == null ? '' : String(item.maxBarbers),
    maxUsers: item.maxUsers == null ? '' : String(item.maxUsers),
  };
}

function parseOptionalInteger(value: string) {
  const trimmed = value.trim();
  if (!trimmed) {
    return null;
  }

  const parsed = Number(trimmed);
  return Number.isInteger(parsed) ? parsed : null;
}

function formatCurrency(amount: number, currency: string) {
  return new Intl.NumberFormat('es-AR', {
    style: 'currency',
    currency,
    maximumFractionDigits: 0,
  }).format(amount);
}

function formatDate(value: string | null) {
  if (!value) {
    return 'Sin fecha';
  }

  return new Intl.DateTimeFormat('es-AR', {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(new Date(value));
}

export function SystemPlansPage() {
  const [items, setItems] = useState<PlanItem[]>([]);
  const [drafts, setDrafts] = useState<Record<AccountPlan, PlanDraft>>({} as Record<AccountPlan, PlanDraft>);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [savingCode, setSavingCode] = useState<AccountPlan | null>(null);
  const [importingEnv, setImportingEnv] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  async function loadPlans() {
    setLoading(true);
    setLoadError(null);

    try {
      const { data } = await api.get<{ items: PlanItem[] }>('/system/plans');
      setItems(data.items);
      setDrafts(data.items.reduce((accumulator, item) => {
        accumulator[item.code] = buildDraft(item);
        return accumulator;
      }, {} as Record<AccountPlan, PlanDraft>));
    } catch (error) {
      setLoadError(humanizeApiError(error, { fallback: 'No pudimos cargar la configuración de planes.' }));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadPlans();
  }, []);

  function updateDraft(code: AccountPlan, patch: Partial<PlanDraft>) {
    setDrafts((current) => ({
      ...current,
      [code]: {
        ...current[code],
        ...patch,
      },
    }));
  }

  async function savePlan(code: AccountPlan) {
    const draft = drafts[code];
    if (!draft) {
      return;
    }

    try {
      setSavingCode(code);
      setStatusMessage(null);
      const { data } = await api.put<{ item: PlanItem }>(`/system/plans/${code}`, {
        name: draft.name.trim(),
        description: draft.description.trim() || null,
        monthlyAmount: Number(draft.monthlyAmount),
        annualAmount: Number(draft.annualAmount),
        currency: draft.currency.trim().toUpperCase(),
        active: draft.active,
        publiclyAvailable: draft.publiclyAvailable,
        sortOrder: Number(draft.sortOrder),
        maxBranches: parseOptionalInteger(draft.maxBranches),
        maxBarbers: parseOptionalInteger(draft.maxBarbers),
        maxUsers: parseOptionalInteger(draft.maxUsers),
      });

      setItems((current) => current.map((item) => (item.code === code ? data.item : item)));
      setDrafts((current) => ({
        ...current,
        [code]: buildDraft(data.item),
      }));
      setStatusMessage(`Plan ${data.item.name} actualizado. El nuevo valor mensual ya queda como fuente operativa.`);
    } catch (error) {
      setStatusMessage(humanizeApiError(error, { fallback: 'No pudimos guardar el plan.' }));
    } finally {
      setSavingCode(null);
    }
  }

  async function importFromEnv() {
    const hasDatabasePrices = items.some((item) => item.priceHistory.some((price) => price.source === 'database'));
    const replaceExisting = hasDatabasePrices
      ? window.confirm('Ya existen precios persistidos en DB. ¿Querés reemplazarlos explícitamente con los valores actuales de .env?')
      : false;

    if (hasDatabasePrices && !replaceExisting) {
      setStatusMessage('Importación cancelada. Los precios vigentes en DB no fueron reemplazados.');
      return;
    }

    try {
      setImportingEnv(true);
      setStatusMessage(null);
      const { data } = await api.post<{ ok: boolean; items: PlanItem[]; message?: string }>('/system/plans/import-env', { replaceExisting });
      setItems(data.items);
      setDrafts(data.items.reduce((accumulator, item) => {
        accumulator[item.code] = buildDraft(item);
        return accumulator;
      }, {} as Record<AccountPlan, PlanDraft>));
      setStatusMessage(data.ok ? 'Precios de planes importados desde .env a DB. La fuente operativa ya quedó persistida.' : data.message ?? 'No se pudo importar desde .env.');
    } catch (error) {
      setStatusMessage(humanizeApiError(error, { fallback: 'No pudimos importar los precios desde .env.' }));
    } finally {
      setImportingEnv(false);
    }
  }

  if (loading) {
    return <div className="grid gap-6"><SystemPageHeader title="Planes" description="Catálogo comercial del sistema y valor operativo vigente por plan." /><SystemSectionNav section="configuration" /><div className="rounded-3xl border border-stone-200 bg-white p-6 text-sm text-stone-500">Cargando catálogo de planes...</div></div>;
  }

  return (
    <div className="grid gap-6">
      <SystemPageHeader title="Planes" description="Gestioná el catálogo comercial del sistema desde una única fuente operativa. Los cobros y altas nuevas deben salir de este catálogo, no de variables de entorno." />
      <SystemSectionNav section="configuration" />

      <section className="rounded-[2rem] border border-stone-200 bg-white p-6 shadow-sm">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
          <div>
            <h2 className="text-lg font-semibold text-ink">Fuente de verdad operativa</h2>
            <p className="mt-2 max-w-3xl text-sm leading-6 text-stone-600">
              Este módulo edita el catálogo persistido en DB. Si la tabla todavía no existe o está vacía, el backend puede caer a env/default como compatibilidad,
              pero el objetivo operativo es administrar desde acá los valores mensuales y anuales vigentes.
            </p>
          </div>
          <div className="flex flex-col items-stretch gap-3 lg:items-end">
            <button
              type="button"
              onClick={() => void importFromEnv()}
              disabled={importingEnv}
              className="rounded-2xl border border-stone-300 bg-white px-4 py-3 text-sm font-semibold text-stone-800 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {importingEnv ? 'Importando desde .env...' : 'Importar precios desde .env'}
            </button>
            {statusMessage ? (
              <div className="max-w-md rounded-2xl border border-stone-300 bg-stone-50 px-4 py-3 text-sm text-stone-700">
                {statusMessage}
              </div>
            ) : null}
          </div>
        </div>
        <div className="mt-4 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          Cada plan conserva dos valores vigentes, uno mensual y otro anual, con historial de cambios por ciclo. La importación desde .env sirve sólo para migrar o realinear los fallbacks build-time con DB.
        </div>
      </section>

      {loadError ? (
        <div className="rounded-3xl border border-rose-200 bg-rose-50 px-5 py-4 text-sm text-rose-900">{loadError}</div>
      ) : null}

      <div className="grid gap-6 xl:grid-cols-3">
        {items.map((item) => {
          const draft = drafts[item.code];
          if (!draft) {
            return null;
          }

          return (
            <article key={item.code} className="rounded-[2rem] border border-stone-200 bg-white p-6 shadow-sm">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-[0.24em] text-copper">{item.code}</p>
                  <h2 className="mt-2 text-2xl font-semibold text-ink">{item.name}</h2>
                  <p className="mt-2 text-sm text-stone-500">
                    Mensual vigente desde {formatDate(item.currentPrices.find((price) => price.billingCycle === 'monthly')?.validFrom ?? null)}
                  </p>
                </div>
                <div className="grid gap-2 text-right">
                  <span className="rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs font-semibold uppercase tracking-[0.18em] text-emerald-900">
                    Mensual {formatCurrency(item.monthlyAmount, item.currency)}
                  </span>
                  <span className="rounded-full border border-copper/20 bg-copper/10 px-3 py-1 text-xs font-semibold uppercase tracking-[0.18em] text-copper">
                    Anual {formatCurrency(item.annualAmount, item.currency)}
                  </span>
                </div>
              </div>

              <div className="mt-5 grid gap-4">
                <label className="grid gap-2 text-sm font-medium text-stone-700">
                  Nombre
                  <input value={draft.name} onChange={(event) => updateDraft(item.code, { name: event.target.value })} className="rounded-2xl border border-stone-300 px-4 py-3 text-sm text-ink outline-none" />
                </label>

                <label className="grid gap-2 text-sm font-medium text-stone-700">
                  Descripción
                  <textarea value={draft.description} onChange={(event) => updateDraft(item.code, { description: event.target.value })} rows={4} className="rounded-2xl border border-stone-300 px-4 py-3 text-sm text-ink outline-none" />
                </label>

                <div className="grid gap-4 md:grid-cols-2">
                  <label className="grid gap-2 text-sm font-medium text-stone-700">
                    Precio mensual
                    <input value={draft.monthlyAmount} onChange={(event) => updateDraft(item.code, { monthlyAmount: event.target.value })} inputMode="numeric" className="rounded-2xl border border-stone-300 px-4 py-3 text-sm text-ink outline-none" />
                  </label>
                  <label className="grid gap-2 text-sm font-medium text-stone-700">
                    Precio anual
                    <input value={draft.annualAmount} onChange={(event) => updateDraft(item.code, { annualAmount: event.target.value })} inputMode="numeric" className="rounded-2xl border border-stone-300 px-4 py-3 text-sm text-ink outline-none" />
                  </label>
                </div>

                <div className="grid gap-4 md:grid-cols-2">
                  <label className="grid gap-2 text-sm font-medium text-stone-700">
                    Moneda
                    <input value={draft.currency} onChange={(event) => updateDraft(item.code, { currency: event.target.value.toUpperCase() })} maxLength={3} className="rounded-2xl border border-stone-300 px-4 py-3 text-sm uppercase text-ink outline-none" />
                  </label>
                  <label className="grid gap-2 text-sm font-medium text-stone-700">
                    Orden
                    <input value={draft.sortOrder} onChange={(event) => updateDraft(item.code, { sortOrder: event.target.value })} inputMode="numeric" className="rounded-2xl border border-stone-300 px-4 py-3 text-sm text-ink outline-none" />
                  </label>
                </div>

                <div className="rounded-3xl border border-stone-200 bg-stone-50 p-4">
                  <p className="text-xs font-semibold uppercase tracking-[0.18em] text-stone-500">Historial reciente</p>
                  <div className="mt-3 space-y-3">
                    {item.priceHistory.slice(0, 6).map((price) => (
                      <div key={`${price.billingCycle}-${price.id ?? price.validFrom ?? 'fallback'}`} className="flex items-center justify-between gap-4 rounded-2xl border border-stone-200 bg-white px-4 py-3 text-sm text-stone-700">
                        <div>
                          <p className="font-semibold text-ink">
                            {price.billingCycle === 'monthly' ? 'Mensual' : 'Anual'} · {formatCurrency(price.amount, price.currency)}
                          </p>
                          <p className="mt-1 text-xs text-stone-500">
                            Desde {formatDate(price.validFrom)}{price.validTo ? ` · Hasta ${formatDate(price.validTo)}` : ' · Vigente'}
                          </p>
                        </div>
                        <span className={price.source === 'database'
                          ? 'rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.18em] text-emerald-900'
                          : 'rounded-full border border-amber-200 bg-amber-50 px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.18em] text-amber-900'}>
                          {price.source === 'database' ? 'DB' : 'Fallback'}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="grid gap-4 md:grid-cols-2">
                  <div className="grid grid-cols-2 gap-3 rounded-2xl border border-stone-200 bg-stone-50 p-4 text-sm text-stone-700">
                    <label className="flex items-center gap-2">
                      <input type="checkbox" checked={draft.active} onChange={(event) => updateDraft(item.code, { active: event.target.checked })} />
                      Activo
                    </label>
                    <label className="flex items-center gap-2">
                      <input type="checkbox" checked={draft.publiclyAvailable} onChange={(event) => updateDraft(item.code, { publiclyAvailable: event.target.checked })} />
                      Público
                    </label>
                  </div>
                </div>

                <div className="grid gap-3 md:grid-cols-3">
                  <label className="grid min-w-0 gap-1.5 text-xs font-semibold uppercase tracking-[0.12em] text-stone-600">
                    Máx. sucursales
                    <input value={draft.maxBranches} onChange={(event) => updateDraft(item.code, { maxBranches: event.target.value })} inputMode="numeric" placeholder="Sin límite" className="w-full rounded-2xl border border-stone-300 px-3 py-2 text-sm font-medium normal-case tracking-normal text-ink outline-none" />
                  </label>
                  <label className="grid min-w-0 gap-1.5 text-xs font-semibold uppercase tracking-[0.12em] text-stone-600">
                    Máx. barberos
                    <input value={draft.maxBarbers} onChange={(event) => updateDraft(item.code, { maxBarbers: event.target.value })} inputMode="numeric" placeholder="Sin límite" className="w-full rounded-2xl border border-stone-300 px-3 py-2 text-sm font-medium normal-case tracking-normal text-ink outline-none" />
                  </label>
                  <label className="grid min-w-0 gap-1.5 text-xs font-semibold uppercase tracking-[0.12em] text-stone-600">
                    Máx. usuarios
                    <input value={draft.maxUsers} onChange={(event) => updateDraft(item.code, { maxUsers: event.target.value })} inputMode="numeric" placeholder="Sin límite" className="w-full rounded-2xl border border-stone-300 px-3 py-2 text-sm font-medium normal-case tracking-normal text-ink outline-none" />
                  </label>
                </div>
              </div>

              <div className="mt-6 flex items-center justify-between gap-4 border-t border-stone-200 pt-4">
                <p className="text-xs uppercase tracking-[0.18em] text-stone-500">PlanCatalog: {item.id ?? 'fallback'}</p>
                <button
                  type="button"
                  onClick={() => void savePlan(item.code)}
                  disabled={savingCode === item.code}
                  className="rounded-2xl bg-stone-950 px-4 py-3 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {savingCode === item.code ? 'Guardando...' : 'Guardar cambios'}
                </button>
              </div>
            </article>
          );
        })}
      </div>
    </div>
  );
}