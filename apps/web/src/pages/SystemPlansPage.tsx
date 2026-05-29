import { DEFAULT_BILLING_CURRENCY, accountPlanFeatures, type AccountFeature, type AccountPlan } from '@barberos/shared';
import { useEffect, useState } from 'react';
import { api } from '../lib/api';
import { humanizeApiError } from '../lib/humanizeApiError';
import { SystemPageHeader, SystemSectionNav } from './SystemShared';

const planModuleOptions = [
  { code: 'DASHBOARD', label: 'Dashboard' },
  { code: 'AGENDA', label: 'Agenda' },
  { code: 'CLIENTES', label: 'Clientes' },
  { code: 'VENTAS', label: 'Ventas' },
  { code: 'COMPRAS', label: 'Compras' },
  { code: 'INVENTARIO', label: 'Inventario' },
] as const;

const planCapabilityOptions = [
  { code: 'LANDING', label: 'Landing pública' },
  { code: 'PUBLIC_BOOKING', label: 'Reservas públicas' },
  { code: 'MULTI_BRANCH', label: 'Multi sucursal' },
] as const;

const accountFeatureLabels: Record<AccountFeature, string> = {
  ADVANCED_INVENTORY: 'Inventario avanzado',
  PURCHASING: 'Compras',
  CUSTOM_BRANDING: 'Branding personalizado',
  PUBLIC_BOOKING: 'Reservas públicas',
  MULTI_BRANCH: 'Multi sucursal',
  ACCOUNT_LANDING: 'Landing pública',
  PROFESSIONAL_SERVICE_ASSIGNMENT: 'Asignación profesional',
  MULTI_BRANCH_LANDING: 'Landing multi sucursal',
};

const accountFeatureFallbackByPlan: Record<AccountPlan, readonly AccountFeature[]> = accountPlanFeatures;

type PlanCatalogFeatureCode = (typeof planModuleOptions)[number]['code'] | (typeof planCapabilityOptions)[number]['code'];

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

type RebillCurrencyConfig = {
  currency: 'ARS' | 'BRL' | 'CLP' | 'COP' | 'MXN' | 'PEN';
  amount: number;
  enabled: boolean;
  isDefault: boolean;
};

type RebillCycleConfig = {
  enabled: boolean;
  remotePlanIdSandbox: string | null;
  remotePlanIdProduction: string | null;
  syncStatus: 'NOT_SYNCED' | 'SYNCED' | 'ERROR';
  lastSyncedAt: string | null;
  lastError: string | null;
  currencies: RebillCurrencyConfig[];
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
  featuresJson: unknown;
  rebill: {
    monthly: RebillCycleConfig;
    annual: RebillCycleConfig;
  };
};

type RebillCurrencyDraft = {
  currency: RebillCurrencyConfig['currency'];
  amount: string;
  enabled: boolean;
  isDefault: boolean;
};

type RebillCycleDraft = {
  enabled: boolean;
  remotePlanIdSandbox: string | null;
  remotePlanIdProduction: string | null;
  syncStatus: RebillCycleConfig['syncStatus'];
  lastSyncedAt: string | null;
  lastError: string | null;
  currencies: RebillCurrencyDraft[];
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
  features: string[];
  rebill: {
    monthly: RebillCycleDraft;
    annual: RebillCycleDraft;
  };
};

function parseStoredFeatures(value: unknown) {
  if (!Array.isArray(value)) {
    return [] as string[];
  }

  return value.filter((entry): entry is string => typeof entry === 'string');
}

function buildInitialFeatureSet(item: PlanItem) {
  const stored = new Set(parseStoredFeatures(item.featuresJson));
  const fallbackAccountFeatures = new Set(accountFeatureFallbackByPlan[item.code]);

  if (stored.has('LANDING') || fallbackAccountFeatures.has('ACCOUNT_LANDING') || fallbackAccountFeatures.has('MULTI_BRANCH_LANDING')) {
    stored.add('LANDING');
  }

  if (fallbackAccountFeatures.has('PUBLIC_BOOKING')) {
    stored.add('PUBLIC_BOOKING');
  }

  if (fallbackAccountFeatures.has('MULTI_BRANCH')) {
    stored.add('MULTI_BRANCH');
  }

  return [...stored];
}

function sortFeatures(features: string[]) {
  const preferredOrder = [...planModuleOptions.map((item) => item.code), ...planCapabilityOptions.map((item) => item.code)];
  return [...features].sort((left, right) => {
    const leftIndex = preferredOrder.indexOf(left as PlanCatalogFeatureCode);
    const rightIndex = preferredOrder.indexOf(right as PlanCatalogFeatureCode);

    if (leftIndex === -1 && rightIndex === -1) {
      return left.localeCompare(right);
    }

    if (leftIndex === -1) {
      return 1;
    }

    if (rightIndex === -1) {
      return -1;
    }

    return leftIndex - rightIndex;
  });
}

function featureLabel(feature: string) {
  const moduleOption = planModuleOptions.find((item) => item.code === feature);
  if (moduleOption) {
    return moduleOption.label;
  }

  const capabilityOption = planCapabilityOptions.find((item) => item.code === feature);
  if (capabilityOption) {
    return capabilityOption.label;
  }

  if (feature in accountFeatureLabels) {
    return accountFeatureLabels[feature as AccountFeature];
  }

  return feature;
}

function buildRebillCycleDraft(cycle: RebillCycleConfig): RebillCycleDraft {
  return {
    enabled: cycle.enabled,
    remotePlanIdSandbox: cycle.remotePlanIdSandbox,
    remotePlanIdProduction: cycle.remotePlanIdProduction,
    syncStatus: cycle.syncStatus,
    lastSyncedAt: cycle.lastSyncedAt,
    lastError: cycle.lastError,
    currencies: cycle.currencies.map((entry) => ({
      currency: entry.currency,
      amount: String(entry.amount ?? 0),
      enabled: entry.enabled,
      isDefault: entry.isDefault,
    })),
  };
}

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
    features: sortFeatures(buildInitialFeatureSet(item)),
    rebill: {
      monthly: buildRebillCycleDraft(item.rebill.monthly),
      annual: buildRebillCycleDraft(item.rebill.annual),
    },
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

function formatSyncStatus(status: RebillCycleConfig['syncStatus']) {
  switch (status) {
    case 'SYNCED':
      return 'Sincronizado';
    case 'ERROR':
      return 'Error';
    default:
      return 'Pendiente';
  }
}

function buildRebillPayload(cycle: RebillCycleDraft): RebillCycleConfig {
  return {
    enabled: cycle.enabled,
    remotePlanIdSandbox: cycle.remotePlanIdSandbox,
    remotePlanIdProduction: cycle.remotePlanIdProduction,
    syncStatus: cycle.syncStatus,
    lastSyncedAt: cycle.lastSyncedAt,
    lastError: cycle.lastError,
    currencies: cycle.currencies.map((entry) => ({
      currency: entry.currency,
      amount: Number(entry.amount || 0),
      enabled: entry.enabled,
      isDefault: entry.isDefault,
    })),
  };
}

export function SystemPlansPage() {
  const [items, setItems] = useState<PlanItem[]>([]);
  const [drafts, setDrafts] = useState<Record<AccountPlan, PlanDraft>>({} as Record<AccountPlan, PlanDraft>);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [savingCode, setSavingCode] = useState<AccountPlan | null>(null);
  const [syncingKey, setSyncingKey] = useState<string | null>(null);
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

  function updateRebillCycle(code: AccountPlan, billingCycle: 'monthly' | 'annual', patch: Partial<RebillCycleDraft>) {
    setDrafts((current) => ({
      ...current,
      [code]: {
        ...current[code],
        rebill: {
          ...current[code].rebill,
          [billingCycle]: {
            ...current[code].rebill[billingCycle],
            ...patch,
          },
        },
      },
    }));
  }

  function updateRebillCurrency(code: AccountPlan, billingCycle: 'monthly' | 'annual', currency: RebillCurrencyDraft['currency'], patch: Partial<RebillCurrencyDraft>) {
    setDrafts((current) => ({
      ...current,
      [code]: {
        ...current[code],
        rebill: {
          ...current[code].rebill,
          [billingCycle]: {
            ...current[code].rebill[billingCycle],
            currencies: current[code].rebill[billingCycle].currencies.map((entry) => entry.currency === currency ? { ...entry, ...patch } : { ...entry, ...(patch.isDefault ? { isDefault: false } : {}) }),
          },
        },
      },
    }));
  }

  function toggleFeature(code: AccountPlan, feature: string, enabled: boolean) {
    setDrafts((current) => {
      const nextFeatures = enabled
        ? sortFeatures([...current[code].features, feature])
        : current[code].features.filter((entry) => entry !== feature);

      return {
        ...current,
        [code]: {
          ...current[code],
          features: nextFeatures,
        },
      };
    });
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
        featuresJson: draft.features,
        rebill: {
          monthly: buildRebillPayload(draft.rebill.monthly),
          annual: buildRebillPayload(draft.rebill.annual),
        },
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

  async function syncRebill(code: AccountPlan, billingCycle: 'monthly' | 'annual') {
    try {
      setSyncingKey(`${code}-${billingCycle}`);
      setStatusMessage(null);
      const { data } = await api.post<{ ok: boolean; result?: { remotePlanId: string }; message?: string }>(`/system/plans/${code}/rebill/sync`, { billingCycle });
      await loadPlans();
      setStatusMessage(data.ok ? `Rebill ${billingCycle === 'monthly' ? 'mensual' : 'anual'} sincronizado. Plan remoto: ${data.result?.remotePlanId ?? 'sin id'}.` : data.message ?? 'No se pudo sincronizar con Rebill.');
    } catch (error) {
      setStatusMessage(humanizeApiError(error, { fallback: 'No pudimos sincronizar el plan con Rebill.' }));
    } finally {
      setSyncingKey(null);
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
      <SystemPageHeader title="Planes" description="Gestioná el catálogo comercial del sistema desde una única fuente operativa. Dashboard muestra métricas; Configuraciones > Planes administra precios, límites, módulos y features." />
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

      <div className="rounded-3xl border border-stone-200 bg-white px-5 py-4 text-sm text-stone-700 shadow-sm">
        Pricing comercial operativo actual: Argentina / {DEFAULT_BILLING_CURRENCY} / pesos argentinos. La configuración multi-moneda de Rebill se mantiene disponible para preparación y sincronización futura.
      </div>

      <div className="grid gap-6 xl:grid-cols-3">
        {items.map((item) => {
          const draft = drafts[item.code];
          if (!draft) {
            return null;
          }

          const enabledModules = planModuleOptions.filter((option) => draft.features.includes(option.code));
          const enabledCapabilities = planCapabilityOptions.filter((option) => draft.features.includes(option.code));
          const enabledFeatureLabels = sortFeatures(draft.features).map(featureLabel);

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

                <div className="grid gap-4 lg:grid-cols-3">
                  <div className="rounded-3xl border border-stone-200 bg-stone-50 p-4">
                    <p className="text-xs font-semibold uppercase tracking-[0.18em] text-stone-500">Landing pública</p>
                    <p className="mt-2 text-lg font-semibold text-ink">{draft.features.includes('LANDING') ? 'Habilitada' : 'No habilitada'}</p>
                    <p className="mt-1 text-sm text-stone-600">Define si el plan ofrece presencia pública y experiencia de landing.</p>
                  </div>
                  <div className="rounded-3xl border border-stone-200 bg-stone-50 p-4">
                    <p className="text-xs font-semibold uppercase tracking-[0.18em] text-stone-500">Reservas públicas</p>
                    <p className="mt-2 text-lg font-semibold text-ink">{draft.features.includes('PUBLIC_BOOKING') ? 'Habilitadas' : 'No habilitadas'}</p>
                    <p className="mt-1 text-sm text-stone-600">Separa la capacidad de turnos públicos del resto del catálogo comercial.</p>
                  </div>
                  <div className="rounded-3xl border border-stone-200 bg-stone-50 p-4">
                    <p className="text-xs font-semibold uppercase tracking-[0.18em] text-stone-500">Módulos visibles</p>
                    <p className="mt-2 text-lg font-semibold text-ink">{enabledModules.length}</p>
                    <p className="mt-1 text-sm text-stone-600">Módulos comerciales actualmente catalogados para este plan.</p>
                  </div>
                </div>

                <div className="rounded-3xl border border-stone-200 bg-stone-50 p-4">
                  <div className="flex flex-col gap-2 md:flex-row md:items-center md:justify-between">
                    <div>
                      <p className="text-xs font-semibold uppercase tracking-[0.18em] text-stone-500">Módulos y features incluidas</p>
                      <p className="mt-1 text-sm text-stone-600">Acá queda preparada la configuración comercial del plan: módulos disponibles, landing pública, reservas públicas y otras capacidades.</p>
                    </div>
                    <div className="text-xs uppercase tracking-[0.16em] text-stone-500">Fuente persistida en PlanCatalog</div>
                  </div>

                  <div className="mt-4 grid gap-4 lg:grid-cols-2">
                    <div className="rounded-2xl border border-stone-200 bg-white p-4">
                      <p className="text-xs font-semibold uppercase tracking-[0.16em] text-stone-500">Módulos disponibles por plan</p>
                      <div className="mt-3 grid gap-2">
                        {planModuleOptions.map((option) => (
                          <label key={option.code} className="flex items-center gap-3 text-sm text-stone-700">
                            <input
                              type="checkbox"
                              checked={draft.features.includes(option.code)}
                              onChange={(event) => toggleFeature(item.code, option.code, event.target.checked)}
                            />
                            {option.label}
                          </label>
                        ))}
                      </div>
                    </div>

                    <div className="rounded-2xl border border-stone-200 bg-white p-4">
                      <p className="text-xs font-semibold uppercase tracking-[0.16em] text-stone-500">Features comerciales</p>
                      <div className="mt-3 grid gap-2">
                        {planCapabilityOptions.map((option) => (
                          <label key={option.code} className="flex items-center gap-3 text-sm text-stone-700">
                            <input
                              type="checkbox"
                              checked={draft.features.includes(option.code)}
                              onChange={(event) => toggleFeature(item.code, option.code, event.target.checked)}
                            />
                            {option.label}
                          </label>
                        ))}
                      </div>
                    </div>
                  </div>

                  <div className="mt-4 grid gap-3">
                    <div>
                      <p className="text-xs font-semibold uppercase tracking-[0.16em] text-stone-500">Features incluidas</p>
                      <div className="mt-2 flex flex-wrap gap-2">
                        {enabledFeatureLabels.length > 0 ? enabledFeatureLabels.map((label) => (
                          <span key={label} className="rounded-full border border-stone-300 bg-white px-3 py-1 text-xs font-semibold text-stone-700">{label}</span>
                        )) : <span className="text-sm text-stone-500">Sin features catalogadas.</span>}
                      </div>
                    </div>
                    <div>
                      <p className="text-xs font-semibold uppercase tracking-[0.16em] text-stone-500">Resumen operativo</p>
                      <p className="mt-2 text-sm text-stone-600">
                        Módulos: {enabledModules.length > 0 ? enabledModules.map((option) => option.label).join(', ') : 'Sin módulos definidos'}.
                        {' '}Capabilities: {enabledCapabilities.length > 0 ? enabledCapabilities.map((option) => option.label).join(', ') : 'Sin capabilities definidas'}.
                      </p>
                    </div>
                  </div>
                </div>

                <div className="rounded-3xl border border-stone-200 bg-stone-50 p-4">
                  <div className="flex flex-col gap-2 md:flex-row md:items-center md:justify-between">
                    <div>
                      <p className="text-xs font-semibold uppercase tracking-[0.18em] text-stone-500">Proveedor Rebill</p>
                      <p className="mt-1 text-sm text-stone-600">Configurá los precios multi-moneda por ciclo y sincronizalos explícitamente con Rebill. Esto no cambia el pricing comercial común del sistema, que hoy opera por defecto en {DEFAULT_BILLING_CURRENCY}.</p>
                    </div>
                    <div className="rounded-full border border-stone-300 bg-white px-3 py-1 text-xs font-semibold uppercase tracking-[0.16em] text-stone-700">
                      Mercado Pago sigue tomando el pricing común de este plan
                    </div>
                  </div>

                  <div className="mt-4 grid gap-4 xl:grid-cols-2">
                    {(['monthly', 'annual'] as const).map((billingCycle) => {
                      const rebillCycle = draft.rebill[billingCycle];
                      const syncing = syncingKey === `${item.code}-${billingCycle}`;
                      return (
                        <div key={billingCycle} className="rounded-3xl border border-stone-200 bg-white p-4">
                          <div className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
                            <div>
                              <p className="text-sm font-semibold text-ink">{billingCycle === 'monthly' ? 'Rebill mensual' : 'Rebill anual'}</p>
                              <p className="mt-1 text-xs text-stone-500">Estado: {formatSyncStatus(rebillCycle.syncStatus)}{rebillCycle.lastSyncedAt ? ` · ${formatDate(rebillCycle.lastSyncedAt)}` : ''}</p>
                              {rebillCycle.lastError ? <p className="mt-1 text-xs text-rose-700">{rebillCycle.lastError}</p> : null}
                            </div>
                            <div className="flex items-center gap-3">
                              <label className="flex items-center gap-2 text-sm text-stone-700">
                                <input type="checkbox" checked={rebillCycle.enabled} onChange={(event) => updateRebillCycle(item.code, billingCycle, { enabled: event.target.checked })} />
                                Habilitado
                              </label>
                              <button
                                type="button"
                                onClick={() => void syncRebill(item.code, billingCycle)}
                                disabled={syncing}
                                className="rounded-2xl border border-stone-300 px-3 py-2 text-xs font-semibold text-stone-800 disabled:cursor-not-allowed disabled:opacity-60"
                              >
                                {syncing ? 'Sincronizando...' : 'Sync Rebill'}
                              </button>
                            </div>
                          </div>

                          <div className="mt-4 grid gap-3 md:grid-cols-2">
                            <div className="rounded-2xl border border-stone-200 bg-stone-50 px-3 py-3 text-xs text-stone-600">
                              <p className="font-semibold uppercase tracking-[0.12em] text-stone-500">Sandbox</p>
                              <p className="mt-1 break-all">{rebillCycle.remotePlanIdSandbox ?? 'Sin plan remoto'}</p>
                            </div>
                            <div className="rounded-2xl border border-stone-200 bg-stone-50 px-3 py-3 text-xs text-stone-600">
                              <p className="font-semibold uppercase tracking-[0.12em] text-stone-500">Producción</p>
                              <p className="mt-1 break-all">{rebillCycle.remotePlanIdProduction ?? 'Sin plan remoto'}</p>
                            </div>
                          </div>

                          <div className="mt-4 grid gap-3">
                            {rebillCycle.currencies.map((currencyEntry) => (
                              <div key={`${billingCycle}-${currencyEntry.currency}`} className="grid gap-3 rounded-2xl border border-stone-200 bg-stone-50 px-3 py-3 md:grid-cols-[0.8fr_1.2fr_auto_auto] md:items-center">
                                <div>
                                  <p className="text-sm font-semibold text-ink">{currencyEntry.currency}</p>
                                </div>
                                <input
                                  value={currencyEntry.amount}
                                  onChange={(event) => updateRebillCurrency(item.code, billingCycle, currencyEntry.currency, { amount: event.target.value })}
                                  inputMode="decimal"
                                  className="rounded-2xl border border-stone-300 bg-white px-4 py-3 text-sm text-ink outline-none"
                                  placeholder="Importe"
                                />
                                <label className="flex items-center gap-2 text-sm text-stone-700">
                                  <input
                                    type="checkbox"
                                    checked={currencyEntry.enabled}
                                    onChange={(event) => updateRebillCurrency(item.code, billingCycle, currencyEntry.currency, { enabled: event.target.checked })}
                                  />
                                  Activa
                                </label>
                                <label className="flex items-center gap-2 text-sm text-stone-700">
                                  <input
                                    type="radio"
                                    name={`${item.code}-${billingCycle}-rebill-default`}
                                    checked={currencyEntry.isDefault}
                                    onChange={() => updateRebillCurrency(item.code, billingCycle, currencyEntry.currency, { isDefault: true })}
                                  />
                                  Default
                                </label>
                              </div>
                            ))}
                          </div>
                        </div>
                      );
                    })}
                  </div>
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