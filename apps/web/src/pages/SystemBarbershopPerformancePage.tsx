import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api } from '../lib/api';
import { humanizeApiError } from '../lib/humanizeApiError';
import { SystemPageHeader, SystemSectionNav } from './SystemShared';

type AccountPlan = 'INITIAL' | 'PROFESSIONAL' | 'MULTI_BRANCH';
type RiskLevel = 'low' | 'medium' | 'high';
type SortKey = 'appointmentsCount' | 'salesCount' | 'operationalAmount' | 'lastAccessAt' | 'suggestedRisk';

type PerformanceRow = {
  accountId: string;
  businessName: string;
  plan: AccountPlan;
  subscriptionStatus: string | null;
  lastAccessAt: string | null;
  activeUsers: number;
  activeBarbers: number;
  appointmentsCount: number;
  publicBookingsCount: number;
  salesCount: number;
  operationalAmount: number;
  newClientsCount: number;
  suggestedRisk: RiskLevel;
};

type PerformanceResponse = {
  generatedAt: string;
  period: {
    from: string;
    to: string;
  };
  summary: {
    activeWithUsage: number;
    inactiveAccounts: number;
    appointmentsCount: number;
    salesCount: number;
    operationalAmount: number;
    accounts: number;
  };
  items: PerformanceRow[];
};

function formatDateInput(value: Date) {
  return value.toISOString().slice(0, 10);
}

function defaultRange() {
  const today = new Date();
  const from = new Date(today.getTime() - 29 * 24 * 60 * 60 * 1000);

  return {
    from: formatDateInput(from),
    to: formatDateInput(today),
  };
}

function formatDateTime(value: string | null) {
  if (!value) {
    return 'Sin fuente disponible';
  }

  return new Intl.DateTimeFormat('es-AR', {
    dateStyle: 'short',
    timeStyle: 'short',
  }).format(new Date(value));
}

function formatCurrency(amount: number) {
  return new Intl.NumberFormat('es-AR', {
    style: 'currency',
    currency: 'ARS',
    maximumFractionDigits: 0,
  }).format(amount / 100);
}

function planLabel(plan: AccountPlan) {
  switch (plan) {
    case 'INITIAL':
      return 'Trial 60 días';
    case 'PROFESSIONAL':
      return 'Profesional';
    case 'MULTI_BRANCH':
      return 'Multi Sucursal';
    default:
      return plan;
  }
}

function riskTone(risk: RiskLevel) {
  switch (risk) {
    case 'high':
      return 'border-rose-300 bg-rose-50 text-rose-900';
    case 'medium':
      return 'border-amber-300 bg-amber-50 text-amber-900';
    case 'low':
    default:
      return 'border-emerald-300 bg-emerald-50 text-emerald-900';
  }
}

function riskLabel(risk: RiskLevel) {
  switch (risk) {
    case 'high':
      return 'High';
    case 'medium':
      return 'Medium';
    case 'low':
    default:
      return 'Low';
  }
}

function riskRank(risk: RiskLevel) {
  switch (risk) {
    case 'high':
      return 3;
    case 'medium':
      return 2;
    case 'low':
    default:
      return 1;
  }
}

function nextDirection(currentSortKey: SortKey, currentDirection: 'asc' | 'desc', targetKey: SortKey) {
  if (currentSortKey !== targetKey) {
    return 'desc';
  }

  return currentDirection === 'desc' ? 'asc' : 'desc';
}

export function SystemBarbershopPerformancePage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [data, setData] = useState<PerformanceResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const defaultFilters = useMemo(() => defaultRange(), []);
  const from = searchParams.get('from') ?? defaultFilters.from;
  const to = searchParams.get('to') ?? defaultFilters.to;
  const search = searchParams.get('search') ?? '';
  const accountIdFilter = searchParams.get('accountId') ?? '';
  const planFilter = searchParams.get('plan') ?? 'ALL';
  const riskFilter = searchParams.get('risk') ?? 'ALL';
  const subscriptionStatusFilter = searchParams.get('status') ?? 'ALL';
  const sortBy = (searchParams.get('sortBy') as SortKey | null) ?? 'appointmentsCount';
  const sortDirection = searchParams.get('sortDirection') === 'asc' ? 'asc' : 'desc';

  function updateParams(updates: Record<string, string | null>) {
    const next = new URLSearchParams(searchParams);
    Object.entries(updates).forEach(([key, value]) => {
      if (!value || value === 'ALL') {
        next.delete(key);
      } else {
        next.set(key, value);
      }
    });
    setSearchParams(next, { replace: true });
  }

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);

    void api.get<PerformanceResponse>('/platform/barbershops/performance', {
      params: {
        from,
        to,
      },
    })
      .then((response) => {
        if (!active) {
          return;
        }

        setData(response.data);
      })
      .catch((loadError) => {
        if (!active) {
          return;
        }

        setError(humanizeApiError(loadError, { fallback: 'No pudimos cargar la performance de barberías.' }));
      })
      .finally(() => {
        if (active) {
          setLoading(false);
        }
      });

    return () => {
      active = false;
    };
  }, [from, to]);

  const highRiskCount = useMemo(() => (data?.items ?? []).filter((item) => item.suggestedRisk === 'high').length, [data]);
  const subscriptionStatusOptions = useMemo(() => Array.from(new Set((data?.items ?? []).map((item) => item.subscriptionStatus).filter((value): value is string => Boolean(value)))).sort(), [data]);

  const filteredItems = useMemo(() => (data?.items ?? []).filter((item) => {
    const normalizedSearch = search.trim().toLowerCase();
    const matchesSearch = !normalizedSearch || item.businessName.toLowerCase().includes(normalizedSearch);
    const matchesAccountId = !accountIdFilter || item.accountId === accountIdFilter;
    const matchesPlan = planFilter === 'ALL' || item.plan === planFilter;
    const matchesRisk = riskFilter === 'ALL' || item.suggestedRisk === riskFilter;
    const matchesStatus = subscriptionStatusFilter === 'ALL' || item.subscriptionStatus === subscriptionStatusFilter;

    return matchesAccountId && matchesSearch && matchesPlan && matchesRisk && matchesStatus;
  }), [accountIdFilter, data, planFilter, riskFilter, search, subscriptionStatusFilter]);

  const sortedItems = useMemo(() => [...filteredItems].sort((left, right) => {
    let delta = 0;
    switch (sortBy) {
      case 'appointmentsCount':
        delta = left.appointmentsCount - right.appointmentsCount;
        break;
      case 'salesCount':
        delta = left.salesCount - right.salesCount;
        break;
      case 'operationalAmount':
        delta = left.operationalAmount - right.operationalAmount;
        break;
      case 'lastAccessAt':
        delta = new Date(left.lastAccessAt ?? 0).getTime() - new Date(right.lastAccessAt ?? 0).getTime();
        break;
      case 'suggestedRisk':
        delta = riskRank(left.suggestedRisk) - riskRank(right.suggestedRisk);
        break;
      default:
        delta = 0;
        break;
    }

    if (delta === 0) {
      delta = left.businessName.localeCompare(right.businessName);
    }

    return sortDirection === 'asc' ? delta : -delta;
  }), [filteredItems, sortBy, sortDirection]);

  function buildPerformanceFilterLink(item: PerformanceRow) {
    const next = new URLSearchParams();
    next.set('from', from);
    next.set('to', to);
    next.set('plan', item.plan);
    next.set('risk', item.suggestedRisk);
    return `/app/sistema/dashboard/performance-barberias?${next.toString()}`;
  }

  function buildAccountLink(item: PerformanceRow) {
    const next = new URLSearchParams();
    next.set('accountId', item.accountId);
    next.set('plan', item.plan);
    if (item.subscriptionStatus && ['PAYMENT_FAILED', 'PAST_DUE', 'SUSPENDED', 'CANCELLED'].includes(item.subscriptionStatus)) {
      next.set('status', 'PAYMENT_ISSUE');
    }
    return `/app/sistema/cuentas?${next.toString()}`;
  }

  function buildSubscriptionLink(item: PerformanceRow) {
    const next = new URLSearchParams();
    next.set('accountId', item.accountId);
    next.set('plan', item.plan);
    if (item.subscriptionStatus) {
      next.set('status', item.subscriptionStatus);
    }
    next.set('from', from);
    next.set('to', to);
    return `/app/sistema/dashboard/suscripciones?${next.toString()}`;
  }

  function SortButton({ label, target }: { label: string; target: SortKey }) {
    const active = sortBy === target;

    return (
      <button type="button" onClick={() => updateParams({ sortBy: target, sortDirection: nextDirection(sortBy, sortDirection, target) })} className={`inline-flex items-center gap-1 ${active ? 'text-ink' : 'text-stone-500'}`}>
        <span>{label}</span>
        {active ? <span>{sortDirection === 'desc' ? '↓' : '↑'}</span> : null}
      </button>
    );
  }

  return (
    <div className="space-y-6">
      <SystemPageHeader title="Performance de barberías" description="Comparativo operativo entre cuentas para detectar adopción, actividad reciente y señales tempranas de bajo uso sin exponer datos personales de clientes finales." />
      <SystemSectionNav section="dashboard" />

      <div className="grid gap-3 rounded-3xl border border-stone-200 bg-white p-4 shadow-sm lg:grid-cols-[minmax(0,1.6fr)_repeat(5,minmax(0,1fr))]">
        <label className="text-sm text-stone-700 lg:col-span-2">
          <span className="block text-xs uppercase tracking-[0.18em] text-stone-500">Buscar cuenta</span>
          <input type="text" value={search} onChange={(event) => updateParams({ search: event.target.value || null })} placeholder="Nombre de cuenta" className="mt-2 w-full rounded-2xl border border-stone-300 px-4 py-2.5 outline-none" />
        </label>
        <label className="text-sm text-stone-700">
          <span className="block text-xs uppercase tracking-[0.18em] text-stone-500">Desde</span>
          <input type="date" value={from} onChange={(event) => updateParams({ from: event.target.value })} className="mt-2 w-full rounded-2xl border border-stone-300 px-4 py-2.5 outline-none" />
        </label>
        <label className="text-sm text-stone-700">
          <span className="block text-xs uppercase tracking-[0.18em] text-stone-500">Hasta</span>
          <input type="date" value={to} onChange={(event) => updateParams({ to: event.target.value })} className="mt-2 w-full rounded-2xl border border-stone-300 px-4 py-2.5 outline-none" />
        </label>
        <label className="text-sm text-stone-700">
          <span className="block text-xs uppercase tracking-[0.18em] text-stone-500">Plan</span>
          <select value={planFilter} onChange={(event) => updateParams({ plan: event.target.value })} className="mt-2 w-full rounded-2xl border border-stone-300 px-4 py-2.5 outline-none">
            <option value="ALL">Todos</option>
            <option value="INITIAL">Trial 60 días</option>
            <option value="PROFESSIONAL">Profesional</option>
            <option value="MULTI_BRANCH">Multi Sucursal</option>
          </select>
        </label>
        <label className="text-sm text-stone-700">
          <span className="block text-xs uppercase tracking-[0.18em] text-stone-500">Riesgo</span>
          <select value={riskFilter} onChange={(event) => updateParams({ risk: event.target.value })} className="mt-2 w-full rounded-2xl border border-stone-300 px-4 py-2.5 outline-none">
            <option value="ALL">Todos</option>
            <option value="low">Low</option>
            <option value="medium">Medium</option>
            <option value="high">High</option>
          </select>
        </label>
        <label className="text-sm text-stone-700">
          <span className="block text-xs uppercase tracking-[0.18em] text-stone-500">Estado de suscripción</span>
          <select value={subscriptionStatusFilter} onChange={(event) => updateParams({ status: event.target.value })} className="mt-2 w-full rounded-2xl border border-stone-300 px-4 py-2.5 outline-none">
            <option value="ALL">Todos</option>
            {subscriptionStatusOptions.map((status) => <option key={status} value={status}>{status}</option>)}
          </select>
        </label>
        <button type="button" onClick={() => updateParams({ from: defaultFilters.from, to: defaultFilters.to, search: null, accountId: null, plan: null, risk: null, status: null, sortBy: 'appointmentsCount', sortDirection: 'desc' })} className="self-end rounded-2xl border border-stone-300 px-4 py-2.5 text-sm font-semibold text-stone-700 transition hover:bg-stone-50">
          Últimos 30 días
        </button>
      </div>

      {error ? <div className="rounded-3xl border border-rose-300 bg-rose-50 p-4 text-sm text-rose-900">{error}</div> : null}

      {loading ? (
        <div className="rounded-3xl border border-stone-200 bg-white p-6 text-sm text-stone-500 shadow-sm">Cargando performance de barberías...</div>
      ) : !data ? (
        <div className="rounded-3xl border border-stone-200 bg-white p-6 text-sm text-stone-500 shadow-sm">No hay datos de performance disponibles.</div>
      ) : (
        <>
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-5">
            <div className="rounded-3xl border border-stone-200 bg-white p-5 shadow-sm">
              <p className="text-xs uppercase tracking-[0.18em] text-stone-500">Cuentas activas con uso</p>
              <p className="mt-3 font-display text-4xl text-ink">{data.summary.activeWithUsage}</p>
            </div>
            <div className="rounded-3xl border border-stone-200 bg-white p-5 shadow-sm">
              <p className="text-xs uppercase tracking-[0.18em] text-stone-500">Cuentas sin actividad</p>
              <p className="mt-3 font-display text-4xl text-ink">{data.summary.inactiveAccounts}</p>
            </div>
            <div className="rounded-3xl border border-stone-200 bg-white p-5 shadow-sm">
              <p className="text-xs uppercase tracking-[0.18em] text-stone-500">Turnos del período</p>
              <p className="mt-3 font-display text-4xl text-ink">{data.summary.appointmentsCount}</p>
            </div>
            <div className="rounded-3xl border border-stone-200 bg-white p-5 shadow-sm">
              <p className="text-xs uppercase tracking-[0.18em] text-stone-500">Ventas registradas</p>
              <p className="mt-3 font-display text-4xl text-ink">{data.summary.salesCount}</p>
            </div>
            <div className="rounded-3xl border border-stone-200 bg-white p-5 shadow-sm">
              <p className="text-xs uppercase tracking-[0.18em] text-stone-500">Monto operativo registrado</p>
              <p className="mt-3 font-display text-4xl text-ink">{formatCurrency(data.summary.operationalAmount)}</p>
            </div>
          </div>

          <div className="rounded-3xl border border-stone-200 bg-white p-6 shadow-sm">
            <div className="flex flex-col gap-2 lg:flex-row lg:items-end lg:justify-between">
              <div>
                <h2 className="font-display text-2xl text-ink">Comparativo por cuenta</h2>
                <p className="mt-2 text-sm text-stone-600">Riesgo alto: {highRiskCount} cuentas. La tabla resume uso operativo sin mostrar datos sensibles de clientes finales.</p>
              </div>
              <p className="text-xs uppercase tracking-[0.18em] text-stone-500">Actualizado {formatDateTime(data.generatedAt)}</p>
            </div>

            {sortedItems.length === 0 ? (
              <div className="mt-5 rounded-3xl border border-dashed border-stone-300 bg-stone-50 p-8 text-center text-sm text-stone-500">No hay cuentas para el rango seleccionado.</div>
            ) : (
              <div className="mt-5 overflow-x-auto">
                <table className="min-w-[1360px] text-sm">
                  <thead className="text-left text-stone-500">
                    <tr>
                      <th className="pb-3 pr-4 font-medium">Cuenta</th>
                      <th className="pb-3 pr-4 font-medium">Plan</th>
                      <th className="pb-3 pr-4 font-medium">Estado</th>
                      <th className="pb-3 pr-4 font-medium"><SortButton label="Último acceso" target="lastAccessAt" /></th>
                      <th className="pb-3 pr-4 font-medium">Usuarios</th>
                      <th className="pb-3 pr-4 font-medium">Barberos</th>
                      <th className="pb-3 pr-4 font-medium"><SortButton label="Turnos" target="appointmentsCount" /></th>
                      <th className="pb-3 pr-4 font-medium"><SortButton label="Ventas" target="salesCount" /></th>
                      <th className="pb-3 pr-4 font-medium"><SortButton label="Monto operativo" target="operationalAmount" /></th>
                      <th className="pb-3 pr-4 font-medium">Reservas públicas</th>
                      <th className="pb-3 pr-4 font-medium"><SortButton label="Riesgo" target="suggestedRisk" /></th>
                      <th className="pb-3 font-medium">Links</th>
                    </tr>
                  </thead>
                  <tbody>
                    {sortedItems.map((item) => (
                      <tr key={item.accountId} className="border-t border-stone-100 align-top text-stone-700">
                        <td className="py-3 pr-4">
                          <p className="font-semibold text-ink">{item.businessName}</p>
                          <p className="mt-1 text-xs text-stone-500">{item.newClientsCount} clientes nuevos</p>
                        </td>
                        <td className="py-3 pr-4">{planLabel(item.plan)}</td>
                        <td className="py-3 pr-4">{item.subscriptionStatus ?? 'Sin suscripción'}</td>
                        <td className="py-3 pr-4 whitespace-nowrap">{formatDateTime(item.lastAccessAt)}</td>
                        <td className="py-3 pr-4">{item.activeUsers}</td>
                        <td className="py-3 pr-4">{item.activeBarbers}</td>
                        <td className="py-3 pr-4">{item.appointmentsCount}</td>
                        <td className="py-3 pr-4">{item.salesCount}</td>
                        <td className="py-3 pr-4 whitespace-nowrap">{formatCurrency(item.operationalAmount)}</td>
                        <td className="py-3 pr-4">{item.publicBookingsCount}</td>
                        <td className="py-3 pr-4">
                          <span className={`inline-flex rounded-full border px-3 py-1 text-xs font-semibold uppercase tracking-[0.16em] ${riskTone(item.suggestedRisk)}`}>
                            {riskLabel(item.suggestedRisk)}
                          </span>
                        </td>
                        <td className="py-3">
                          <div className="flex flex-wrap gap-2">
                            <Link to={buildAccountLink(item)} className="rounded-2xl border border-stone-300 px-3 py-2 text-xs font-semibold text-stone-700 transition hover:bg-stone-50">
                              Abrir cuenta
                            </Link>
                            {item.subscriptionStatus ? (
                              <Link to={buildSubscriptionLink(item)} className="rounded-2xl border border-stone-300 px-3 py-2 text-xs font-semibold text-stone-700 transition hover:bg-stone-50">
                                Ver suscripción
                              </Link>
                            ) : null}
                            <Link to={buildPerformanceFilterLink(item)} className="rounded-2xl border border-stone-300 px-3 py-2 text-xs font-semibold text-stone-700 transition hover:bg-stone-50">
                              Ver similares
                            </Link>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}