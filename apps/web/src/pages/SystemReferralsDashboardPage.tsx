import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api } from '../lib/api';
import { humanizeApiError } from '../lib/humanizeApiError';
import { SystemBreadcrumb, SystemPageHeader, SystemSectionNav, formatDateTime } from './SystemShared';

type ReferralsDashboardResponse = {
  generatedAt: string;
  period: {
    from: string;
    to: string;
  };
  summary: {
    totalReferrers: number;
    activeReferrers: number;
    invitedRegistered: number;
    invitedConverted: number;
    conversionRate: number;
    pointsAccumulated: number;
    rewardsGranted: number;
    saasGeneratedAmount: number;
  };
  referralsByPlan: Array<{
    plan: 'INITIAL' | 'PROFESSIONAL' | 'MULTI_BRANCH';
    count: number;
  }>;
  conversionsByMonth: Array<{
    month: string;
    label: string;
    count: number;
  }>;
  ranking: Array<{
    referrerId: string;
    referrerName: string;
    referrerType: string | null;
    invitedCount: number;
    convertedCount: number;
    conversionRate: number;
    points: number;
    rewards: number;
    generatedAmount: number;
    lastReferredAt: string | null;
  }>;
};

function formatCurrency(amount: number) {
  return new Intl.NumberFormat('es-AR', {
    style: 'currency',
    currency: 'ARS',
    maximumFractionDigits: 0,
  }).format(amount);
}

function formatPercent(value: number) {
  return `${new Intl.NumberFormat('es-AR', { maximumFractionDigits: 1 }).format(value)}%`;
}

function toDateInputValue(value: Date) {
  return value.toISOString().slice(0, 10);
}

function planLabel(plan: ReferralsDashboardResponse['referralsByPlan'][number]['plan']) {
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

export function SystemReferralsDashboardPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [data, setData] = useState<ReferralsDashboardResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const defaultFrom = useMemo(() => toDateInputValue(new Date(Date.now() - 29 * 24 * 60 * 60 * 1000)), []);
  const defaultTo = useMemo(() => toDateInputValue(new Date()), []);
  const from = searchParams.get('from') ?? defaultFrom;
  const to = searchParams.get('to') ?? defaultTo;
  const search = searchParams.get('referrer') ?? '';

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

  function buildOperationalReferralsLink(extra: Record<string, string | null> = {}) {
    const next = new URLSearchParams();
    next.set('from', from);
    next.set('to', to);
    Object.entries(extra).forEach(([key, value]) => {
      if (value && value !== 'ALL') {
        next.set(key, value);
      }
    });
    return `/app/sistema/referidos?${next.toString()}`;
  }

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);

    void api.get<ReferralsDashboardResponse>('/platform/referrals/summary', {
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

        setError(humanizeApiError(loadError, { fallback: 'No pudimos cargar las métricas agregadas de referidos.' }));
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

  const filteredRanking = useMemo(() => {
    const normalizedSearch = search.trim().toLowerCase();
    const items = data?.ranking ?? [];

    if (!normalizedSearch) {
      return items;
    }

    return items.filter((item) => item.referrerName.toLowerCase().includes(normalizedSearch));
  }, [data, search]);

  const peakConversionCount = useMemo(
    () => Math.max(1, ...(data?.conversionsByMonth ?? []).map((item) => item.count)),
    [data],
  );

  return (
    <div className="space-y-6">
      <SystemBreadcrumb items={['Superadmin', 'Dashboard', 'Referidos']} />
      <SystemPageHeader title="Referidos globales" description="Vista analítica global del programa de referentes y referidos para Superadmin. Mide activación de referentes, registro y conversión de cuentas invitadas, puntos otorgados y monto SaaS generado en el período seleccionado." />
      <SystemSectionNav section="dashboard" />

      <div className="rounded-3xl border border-stone-200 bg-white p-5 shadow-sm">
        <div className="grid gap-4 lg:grid-cols-[1fr_1fr_1.4fr_auto]">
          <label className="space-y-2 text-sm text-stone-700">
            <span className="block text-xs uppercase tracking-[0.18em] text-stone-500">Desde</span>
            <input type="date" value={from} max={to} onChange={(event) => updateParams({ from: event.target.value })} className="w-full rounded-2xl border border-stone-300 px-4 py-3 text-sm text-ink outline-none transition focus:border-stone-500" />
          </label>
          <label className="space-y-2 text-sm text-stone-700">
            <span className="block text-xs uppercase tracking-[0.18em] text-stone-500">Hasta</span>
            <input type="date" value={to} min={from} onChange={(event) => updateParams({ to: event.target.value })} className="w-full rounded-2xl border border-stone-300 px-4 py-3 text-sm text-ink outline-none transition focus:border-stone-500" />
          </label>
          <label className="space-y-2 text-sm text-stone-700">
            <span className="block text-xs uppercase tracking-[0.18em] text-stone-500">Buscar referente</span>
            <input type="search" value={search} onChange={(event) => updateParams({ referrer: event.target.value || null })} placeholder="Nombre del referente" className="w-full rounded-2xl border border-stone-300 px-4 py-3 text-sm text-ink outline-none transition focus:border-stone-500" />
          </label>
          <div className="flex items-end">
            <Link to={buildOperationalReferralsLink(search ? { referrer: search } : {})} className="inline-flex w-full items-center justify-center rounded-2xl border border-stone-300 bg-stone-50 px-4 py-3 text-sm font-semibold text-stone-700 transition hover:border-stone-400 hover:bg-stone-100">
              Abrir operación global
            </Link>
          </div>
        </div>
      </div>

      {error ? <div className="rounded-3xl border border-rose-300 bg-rose-50 p-4 text-sm text-rose-900">{error}</div> : null}

      {loading ? (
        <div className="rounded-3xl border border-stone-200 bg-white p-6 text-sm text-stone-500 shadow-sm">Cargando métricas de referidos...</div>
      ) : !data ? (
        <div className="rounded-3xl border border-stone-200 bg-white p-6 text-sm text-stone-500 shadow-sm">No hay métricas de referidos disponibles.</div>
      ) : (
        <>
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-6">
            <Link to={buildOperationalReferralsLink()} className="rounded-3xl border border-stone-200 bg-white p-5 shadow-sm transition hover:border-stone-300 hover:bg-stone-50">
              <p className="text-xs uppercase tracking-[0.18em] text-stone-500">Referentes activos</p>
              <p className="mt-3 font-display text-4xl text-ink">{data.summary.activeReferrers}</p>
              <p className="mt-2 text-xs text-stone-500">Sobre {data.summary.totalReferrers} cuentas con código.</p>
            </Link>
            <Link to={buildOperationalReferralsLink()} className="rounded-3xl border border-stone-200 bg-white p-5 shadow-sm transition hover:border-stone-300 hover:bg-stone-50">
              <p className="text-xs uppercase tracking-[0.18em] text-stone-500">Invitados registrados</p>
              <p className="mt-3 font-display text-4xl text-ink">{data.summary.invitedRegistered}</p>
            </Link>
            <Link to={buildOperationalReferralsLink({ status: 'CONVERTED' })} className="rounded-3xl border border-stone-200 bg-white p-5 shadow-sm transition hover:border-stone-300 hover:bg-stone-50">
              <p className="text-xs uppercase tracking-[0.18em] text-stone-500">Invitados convertidos</p>
              <p className="mt-3 font-display text-4xl text-ink">{data.summary.invitedConverted}</p>
            </Link>
            <div className="rounded-3xl border border-stone-200 bg-white p-5 shadow-sm">
              <p className="text-xs uppercase tracking-[0.18em] text-stone-500">Conversión</p>
              <p className="mt-3 font-display text-4xl text-ink">{formatPercent(data.summary.conversionRate)}</p>
            </div>
            <div className="rounded-3xl border border-stone-200 bg-white p-5 shadow-sm">
              <p className="text-xs uppercase tracking-[0.18em] text-stone-500">Histórico de puntos</p>
              <p className="mt-3 font-display text-4xl text-ink">{data.summary.pointsAccumulated}</p>
              <p className="mt-2 text-xs text-stone-500">{data.summary.rewardsGranted} acreditaciones históricas registradas.</p>
            </div>
            <div className="rounded-3xl border border-emerald-300 bg-emerald-50 p-5 shadow-sm text-emerald-950">
              <p className="text-xs uppercase tracking-[0.18em]">Monto generado</p>
              <p className="mt-3 font-display text-4xl">{formatCurrency(data.summary.saasGeneratedAmount)}</p>
            </div>
          </div>

          <div className="grid gap-4 xl:grid-cols-3">
            <div className="rounded-3xl border border-stone-200 bg-white p-6 shadow-sm">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <h2 className="font-display text-2xl text-ink">Conversiones por mes</h2>
                  <p className="mt-2 text-sm text-stone-600">Evolución mensual de altas convertidas por referidos dentro del rango filtrado.</p>
                </div>
                <p className="text-xs uppercase tracking-[0.18em] text-stone-500">Actualizado {formatDateTime(data.generatedAt)}</p>
              </div>

              <div className="mt-5 space-y-3">
                {data.conversionsByMonth.map((item) => (
                  <div key={item.month} className="space-y-1">
                    <div className="flex items-center justify-between text-sm text-stone-700">
                      <span>{item.label}</span>
                      <span className="font-semibold text-ink">{item.count}</span>
                    </div>
                    <div className="h-2 rounded-full bg-stone-100">
                      <div className="h-2 rounded-full bg-stone-900" style={{ width: `${(item.count / peakConversionCount) * 100}%` }} />
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="rounded-3xl border border-stone-200 bg-white p-6 shadow-sm">
              <h2 className="font-display text-2xl text-ink">Referidos por plan</h2>
              <p className="mt-2 text-sm text-stone-600">Distribución de cuentas convertidas por plan efectivo o premiado.</p>
              <div className="mt-5 space-y-3">
                {data.referralsByPlan.map((item) => (
                  <div key={item.plan} className="flex items-center justify-between rounded-2xl border border-stone-200 bg-stone-50 px-4 py-3">
                    <p className="text-sm font-semibold text-ink">{planLabel(item.plan)}</p>
                    <span className="text-2xl font-semibold text-ink">{item.count}</span>
                  </div>
                ))}
              </div>
            </div>

            <div className="rounded-3xl border border-stone-200 bg-white p-6 shadow-sm">
              <h2 className="font-display text-2xl text-ink">Ranking de referentes</h2>
              <p className="mt-2 text-sm text-stone-600">Top referentes por monto generado y puntos acreditados.</p>
              <div className="mt-5 space-y-3">
                {filteredRanking.length > 0 ? filteredRanking.slice(0, 5).map((item, index) => (
                  <div key={item.referrerId} className="rounded-2xl border border-stone-200 bg-stone-50 px-4 py-4">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <p className="text-xs uppercase tracking-[0.18em] text-stone-500">#{index + 1}</p>
                        <p className="mt-1 text-base font-semibold text-ink">{item.referrerName}</p>
                        <p className="mt-1 text-xs text-stone-500">{item.referrerType ?? 'Cuenta'} · {item.convertedCount} conversiones</p>
                      </div>
                      <Link to={buildOperationalReferralsLink({ referrerId: item.referrerId, referrer: item.referrerName })} className="text-sm font-semibold text-copper transition hover:text-ink">Ver operativo</Link>
                    </div>
                    <div className="mt-3 flex items-center justify-between text-sm text-stone-700">
                      <span>Puntos {item.points}</span>
                      <span>{formatCurrency(item.generatedAmount)}</span>
                    </div>
                  </div>
                )) : <p className="text-sm text-stone-500">No hay referentes que coincidan con la búsqueda actual.</p>}
              </div>
            </div>
          </div>

          {filteredRanking.length === 0 ? (
            <div className="rounded-3xl border border-stone-200 bg-white p-6 text-sm text-stone-500 shadow-sm">No encontramos referentes para los filtros seleccionados.</div>
          ) : (
            <div className="rounded-3xl border border-stone-200 bg-white p-6 shadow-sm">
              <div className="flex flex-col gap-2 lg:flex-row lg:items-end lg:justify-between">
                <div>
                  <h2 className="font-display text-2xl text-ink">Detalle por referente</h2>
                  <p className="mt-2 text-sm text-stone-600">Ranking ampliado para seguir invitados registrados, conversiones, recompensas y valor SaaS por cuenta referente.</p>
                </div>
                <p className="text-xs uppercase tracking-[0.18em] text-stone-500">Período {from} a {to}</p>
              </div>

              <div className="mt-5 overflow-x-auto">
                <table className="min-w-full divide-y divide-stone-200 text-sm">
                  <thead>
                    <tr className="text-left text-xs uppercase tracking-[0.18em] text-stone-500">
                      <th className="px-3 py-3 font-medium">Referente</th>
                      <th className="px-3 py-3 font-medium">Tipo</th>
                      <th className="px-3 py-3 font-medium">Invitados</th>
                      <th className="px-3 py-3 font-medium">Convertidos</th>
                      <th className="px-3 py-3 font-medium">Conversión</th>
                      <th className="px-3 py-3 font-medium">Puntos</th>
                      <th className="px-3 py-3 font-medium">Recompensa</th>
                      <th className="px-3 py-3 font-medium">Monto generado</th>
                      <th className="px-3 py-3 font-medium">Último referido</th>
                      <th className="px-3 py-3 font-medium">Acción</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-100 text-stone-700">
                    {filteredRanking.map((item) => (
                      <tr key={item.referrerId}>
                        <td className="px-3 py-4 font-semibold text-ink">{item.referrerName}</td>
                        <td className="px-3 py-4">{item.referrerType ?? 'Cuenta'}</td>
                        <td className="px-3 py-4">{item.invitedCount}</td>
                        <td className="px-3 py-4">{item.convertedCount}</td>
                        <td className="px-3 py-4">{formatPercent(item.conversionRate)}</td>
                        <td className="px-3 py-4">{item.points}</td>
                        <td className="px-3 py-4">{item.rewards}</td>
                        <td className="px-3 py-4 font-semibold text-ink">{formatCurrency(item.generatedAmount)}</td>
                        <td className="px-3 py-4">{item.lastReferredAt ? formatDateTime(item.lastReferredAt) : 'Sin datos'}</td>
                        <td className="px-3 py-4">
                          <Link to={buildOperationalReferralsLink({ referrerId: item.referrerId, referrer: item.referrerName })} className="font-semibold text-copper transition hover:text-ink">Abrir operativo</Link>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}