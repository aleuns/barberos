import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api } from '../lib/api';
import { humanizeApiError } from '../lib/humanizeApiError';
import { SystemBreadcrumb, SystemPageHeader, SystemSectionNav } from './SystemShared';

type AccountsSummaryResponse = {
  generatedAt: string;
  summary: {
    total: number;
    active: number;
    newThisMonth: number;
    inactiveRecent: number;
    highRisk: number;
  };
  byPlan: Array<{
    plan: 'INITIAL' | 'PROFESSIONAL' | 'MULTI_BRANCH';
    count: number;
  }>;
  bySubscriptionStatus: Array<{
    status: string;
    count: number;
  }>;
  monthlySignups: Array<{
    month: string;
    label: string;
    count: number;
  }>;
  monthlyCancellations: Array<{
    month: string;
    label: string;
    count: number;
  }>;
};

function formatDateTime(value: string) {
  return new Intl.DateTimeFormat('es-AR', {
    dateStyle: 'short',
    timeStyle: 'short',
  }).format(new Date(value));
}

function planLabel(plan: AccountsSummaryResponse['byPlan'][number]['plan']) {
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

export function SystemAccountsDashboardPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [data, setData] = useState<AccountsSummaryResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const accountId = searchParams.get('accountId') ?? '';
  const defaultFrom = useMemo(() => new Date(Date.now() - 29 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10), []);
  const defaultTo = useMemo(() => new Date().toISOString().slice(0, 10), []);
  const from = searchParams.get('from') ?? defaultFrom;
  const to = searchParams.get('to') ?? defaultTo;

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

  function buildPerformanceLink(extra: Record<string, string | null> = {}) {
    const next = new URLSearchParams();
    next.set('from', from);
    next.set('to', to);
    if (accountId) {
      next.set('accountId', accountId);
    }
    Object.entries(extra).forEach(([key, value]) => {
      if (value && value !== 'ALL') {
        next.set(key, value);
      }
    });
    return `/app/sistema/dashboard/performance-barberias?${next.toString()}`;
  }

  function buildSubscriptionsLink(extra: Record<string, string | null> = {}) {
    const next = new URLSearchParams();
    if (accountId) {
      next.set('accountId', accountId);
    }
    next.set('from', from);
    next.set('to', to);
    Object.entries(extra).forEach(([key, value]) => {
      if (value && value !== 'ALL') {
        next.set(key, value);
      }
    });
    return `/app/sistema/dashboard/suscripciones?${next.toString()}`;
  }

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);

    void api.get<AccountsSummaryResponse>('/platform/accounts/summary')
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

        setError(humanizeApiError(loadError, { fallback: 'No pudimos cargar las métricas agregadas de cuentas.' }));
      })
      .finally(() => {
        if (active) {
          setLoading(false);
        }
      });

    return () => {
      active = false;
    };
  }, []);

  const peakSeriesValue = useMemo(() => Math.max(1, ...(data?.monthlySignups ?? []).map((item) => item.count), ...(data?.monthlyCancellations ?? []).map((item) => item.count)), [data]);

  return (
    <div className="space-y-6">
      <SystemBreadcrumb items={['Superadmin', 'Dashboard', 'Cuentas']} />
      <SystemPageHeader title="Cuentas" description="Vista analítica del parque de cuentas, su composición por plan y estado de suscripción, y señales tempranas de alta, baja o falta de actividad." />
      <SystemSectionNav section="dashboard" />

      <div className="grid gap-3 rounded-3xl border border-stone-200 bg-white p-4 shadow-sm lg:grid-cols-[minmax(0,1.3fr)_repeat(2,minmax(0,1fr))]">
        <label className="text-sm text-stone-700">
          <span className="block text-xs uppercase tracking-[0.18em] text-stone-500">Cuenta puntual</span>
          <input value={accountId} onChange={(event) => updateParams({ accountId: event.target.value || null })} placeholder="ID de cuenta para navegación cruzada" className="mt-2 w-full rounded-2xl border border-stone-300 px-4 py-2.5 outline-none" />
        </label>
        <Link to={buildPerformanceLink()} className="self-end rounded-2xl border border-stone-300 px-4 py-2.5 text-center text-sm font-semibold text-stone-700 transition hover:bg-stone-50">
          Ir a Performance
        </Link>
        <Link to={buildSubscriptionsLink()} className="self-end rounded-2xl border border-stone-300 px-4 py-2.5 text-center text-sm font-semibold text-stone-700 transition hover:bg-stone-50">
          Ir a Suscripciones
        </Link>
        <Link to="/app/sistema/cuentas" className="self-end rounded-2xl border border-stone-300 px-4 py-2.5 text-center text-sm font-semibold text-stone-700 transition hover:bg-stone-50">
          Abrir cuentas
        </Link>
      </div>

      {error ? <div className="rounded-3xl border border-rose-300 bg-rose-50 p-4 text-sm text-rose-900">{error}</div> : null}

      {loading ? (
        <div className="rounded-3xl border border-stone-200 bg-white p-6 text-sm text-stone-500 shadow-sm">Cargando métricas de cuentas...</div>
      ) : !data ? (
        <div className="rounded-3xl border border-stone-200 bg-white p-6 text-sm text-stone-500 shadow-sm">No hay métricas de cuentas disponibles.</div>
      ) : (
        <>
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-5">
            <div className="rounded-3xl border border-stone-200 bg-white p-5 shadow-sm">
              <p className="text-xs uppercase tracking-[0.18em] text-stone-500">Total de cuentas</p>
              <p className="mt-3 font-display text-4xl text-ink">{data.summary.total}</p>
            </div>
            <div className="rounded-3xl border border-stone-200 bg-white p-5 shadow-sm">
              <p className="text-xs uppercase tracking-[0.18em] text-stone-500">Cuentas activas</p>
              <p className="mt-3 font-display text-4xl text-ink">{data.summary.active}</p>
            </div>
            <div className="rounded-3xl border border-stone-200 bg-white p-5 shadow-sm">
              <p className="text-xs uppercase tracking-[0.18em] text-stone-500">Cuentas nuevas del mes</p>
              <p className="mt-3 font-display text-4xl text-ink">{data.summary.newThisMonth}</p>
            </div>
            <div className="rounded-3xl border border-stone-200 bg-white p-5 shadow-sm">
              <p className="text-xs uppercase tracking-[0.18em] text-stone-500">Sin actividad reciente</p>
              <p className="mt-3 font-display text-4xl text-ink">{data.summary.inactiveRecent}</p>
            </div>
            <div className="rounded-3xl border border-rose-300 bg-rose-50 p-5 shadow-sm text-rose-900">
              <p className="text-xs uppercase tracking-[0.18em]">Con riesgo alto</p>
              <p className="mt-3 font-display text-4xl">{data.summary.highRisk}</p>
            </div>
          </div>

          <div className="grid gap-4 xl:grid-cols-2">
            <div className="rounded-3xl border border-stone-200 bg-white p-6 shadow-sm">
              <h2 className="font-display text-2xl text-ink">Cuentas por plan</h2>
              <div className="mt-5 grid gap-3 sm:grid-cols-3">
                {data.byPlan.map((item) => (
                  <Link key={item.plan} to={buildPerformanceLink({ plan: item.plan })} className="rounded-2xl border border-stone-200 bg-stone-50 px-4 py-4 transition hover:border-stone-300 hover:bg-white">
                    <p className="text-xs uppercase tracking-[0.18em] text-stone-500">{planLabel(item.plan)}</p>
                    <p className="mt-2 text-3xl font-semibold text-ink">{item.count}</p>
                  </Link>
                ))}
              </div>
            </div>

            <div className="rounded-3xl border border-stone-200 bg-white p-6 shadow-sm">
              <h2 className="font-display text-2xl text-ink">Cuentas por estado de suscripción</h2>
              <div className="mt-5 space-y-3">
                {data.bySubscriptionStatus.length > 0 ? data.bySubscriptionStatus.map((item) => (
                  <Link key={item.status} to={buildSubscriptionsLink({ status: item.status })} className="flex items-center justify-between rounded-2xl border border-stone-200 bg-stone-50 px-4 py-3 transition hover:border-stone-300 hover:bg-white">
                    <p className="text-sm font-semibold text-ink">{item.status}</p>
                    <span className="text-2xl font-semibold text-ink">{item.count}</span>
                  </Link>
                )) : <p className="text-sm text-stone-500">Sin suscripciones registradas.</p>}
              </div>
            </div>
          </div>

          <div className="rounded-3xl border border-stone-200 bg-white p-6 shadow-sm">
            <div className="flex flex-col gap-2 lg:flex-row lg:items-end lg:justify-between">
              <div>
                <h2 className="font-display text-2xl text-ink">Altas y bajas recientes</h2>
                <p className="mt-2 text-sm text-stone-600">Serie compacta de los últimos seis meses para detectar crecimiento, churn y desacoples entre altas y cancelaciones.</p>
              </div>
              <p className="text-xs uppercase tracking-[0.18em] text-stone-500">Actualizado {formatDateTime(data.generatedAt)}</p>
            </div>

            <div className="mt-5 grid gap-4 lg:grid-cols-2">
              <div className="space-y-3">
                <p className="text-xs uppercase tracking-[0.18em] text-stone-500">Altas por mes</p>
                {data.monthlySignups.map((item) => (
                  <div key={item.month} className="space-y-1">
                    <div className="flex items-center justify-between text-sm text-stone-700">
                      <span>{item.label}</span>
                      <span className="font-semibold text-ink">{item.count}</span>
                    </div>
                    <div className="h-2 rounded-full bg-stone-100">
                      <div className="h-2 rounded-full bg-stone-900" style={{ width: `${(item.count / peakSeriesValue) * 100}%` }} />
                    </div>
                  </div>
                ))}
              </div>

              <div className="space-y-3">
                <p className="text-xs uppercase tracking-[0.18em] text-stone-500">Bajas / cancelaciones por mes</p>
                {data.monthlyCancellations.map((item) => (
                  <div key={item.month} className="space-y-1">
                    <div className="flex items-center justify-between text-sm text-stone-700">
                      <span>{item.label}</span>
                      <span className="font-semibold text-ink">{item.count}</span>
                    </div>
                    <div className="h-2 rounded-full bg-stone-100">
                      <div className="h-2 rounded-full bg-amber-500" style={{ width: `${(item.count / peakSeriesValue) * 100}%` }} />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}