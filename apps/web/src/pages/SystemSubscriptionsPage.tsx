import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api } from '../lib/api';
import { humanizeApiError } from '../lib/humanizeApiError';
import { SystemPageHeader, SystemSectionNav } from './SystemShared';

type SubscriptionsSummary = {
  total: number;
  active: number;
  trialInitial: number;
  pendingPayment: number;
  gracePeriod: number;
  pastDue: number;
  suspended: number;
  cancelled: number;
  upgradesThisMonth: number;
  downgradesThisMonth: number;
  reactivationsThisMonth: number;
  period: {
    month: string;
    startedAt: string;
    endsAt: string;
  };
};

const statusCards: Array<{ key: keyof SubscriptionsSummary; label: string; tone?: string }> = [
  { key: 'active', label: 'Activas', tone: 'border-emerald-300 bg-emerald-50 text-emerald-900' },
  { key: 'trialInitial', label: 'Trial 60 días' },
  { key: 'pendingPayment', label: 'Pago pendiente', tone: 'border-amber-300 bg-amber-50 text-amber-900' },
  { key: 'gracePeriod', label: 'Período de gracia', tone: 'border-amber-300 bg-amber-50 text-amber-900' },
  { key: 'pastDue', label: 'Vencidas', tone: 'border-rose-300 bg-rose-50 text-rose-900' },
  { key: 'suspended', label: 'Suspendidas', tone: 'border-rose-300 bg-rose-50 text-rose-900' },
  { key: 'cancelled', label: 'Canceladas' },
];

export function SystemSubscriptionsPage() {
  const [searchParams] = useSearchParams();
  const [data, setData] = useState<SubscriptionsSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const accountId = searchParams.get('accountId');
  const plan = searchParams.get('plan');
  const status = searchParams.get('status');

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);

    void api.get<SubscriptionsSummary>('/platform/subscriptions/summary')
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

        setError(humanizeApiError(loadError, { fallback: 'No pudimos cargar el resumen de suscripciones.' }));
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

  return (
    <div className="space-y-6">
      <SystemPageHeader title="Suscripciones" description="Estado agregado de abonos activos y movimientos comerciales recientes del ciclo de suscripción." />
      <SystemSectionNav section="dashboard" />
      {accountId || plan || status ? (
        <div className="rounded-3xl border border-stone-200 bg-white p-4 text-sm text-stone-700 shadow-sm">
          <div className="flex flex-col gap-2 lg:flex-row lg:items-center lg:justify-between">
            <p>
              Navegación preservada:
              {accountId ? ` cuenta ${accountId}.` : ''}
              {plan ? ` plan ${plan}.` : ''}
              {status ? ` estado ${status}.` : ''}
            </p>
            {accountId ? <Link to={`/app/sistema/cuentas?accountId=${encodeURIComponent(accountId)}${plan ? `&plan=${encodeURIComponent(plan)}` : ''}`} className="text-sm font-semibold text-copper transition hover:text-ink">Abrir cuenta operativa</Link> : null}
          </div>
        </div>
      ) : null}
      {error ? <div className="rounded-3xl border border-rose-300 bg-rose-50 p-4 text-sm text-rose-900">{error}</div> : null}

      {loading ? (
        <div className="rounded-3xl border border-stone-200 bg-white p-6 text-sm text-stone-500 shadow-sm">Cargando suscripciones...</div>
      ) : !data ? (
        <div className="rounded-3xl border border-stone-200 bg-white p-6 text-sm text-stone-500 shadow-sm">No hay datos de suscripciones disponibles.</div>
      ) : (
        <>
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
            <div className="rounded-3xl border border-stone-200 bg-white p-5 shadow-sm xl:col-span-1">
              <p className="text-xs uppercase tracking-[0.18em] text-stone-500">Total</p>
              <p className="mt-3 font-display text-4xl text-ink">{data.total}</p>
              <p className="mt-2 text-sm text-stone-500">Base total de suscripciones registradas.</p>
            </div>
            <div className="rounded-3xl border border-stone-200 bg-white p-5 shadow-sm xl:col-span-3">
              <p className="text-xs uppercase tracking-[0.18em] text-stone-500">Movimientos del mes</p>
              <div className="mt-4 grid gap-4 md:grid-cols-3">
                <div className="rounded-2xl bg-sand px-4 py-4">
                  <p className="text-xs uppercase tracking-[0.18em] text-stone-500">Upgrades</p>
                  <p className="mt-2 text-3xl font-semibold text-ink">{data.upgradesThisMonth}</p>
                </div>
                <div className="rounded-2xl bg-sand px-4 py-4">
                  <p className="text-xs uppercase tracking-[0.18em] text-stone-500">Downgrades</p>
                  <p className="mt-2 text-3xl font-semibold text-ink">{data.downgradesThisMonth}</p>
                </div>
                <div className="rounded-2xl bg-sand px-4 py-4">
                  <p className="text-xs uppercase tracking-[0.18em] text-stone-500">Reactivaciones</p>
                  <p className="mt-2 text-3xl font-semibold text-ink">{data.reactivationsThisMonth}</p>
                </div>
              </div>
            </div>
          </div>

          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
            {statusCards.map((item) => (
              <div key={item.key} className={`rounded-3xl border p-5 shadow-sm ${item.tone ?? 'border-stone-200 bg-white text-stone-900'}`}>
                <p className="text-xs uppercase tracking-[0.18em]">{item.label}</p>
                <p className="mt-3 font-display text-4xl">{data[item.key] as number}</p>
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}