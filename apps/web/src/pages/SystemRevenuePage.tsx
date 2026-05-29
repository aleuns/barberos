import { useEffect, useMemo, useState } from 'react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { api } from '../lib/api';
import { humanizeApiError } from '../lib/humanizeApiError';
import { SystemPageHeader, SystemSectionNav } from './SystemShared';

type RevenuePlanRow = {
  plan: 'INITIAL' | 'PROFESSIONAL' | 'MULTI_BRANCH';
  approvedTotal: number;
  pendingTotal: number;
  failedTotal: number;
  approvedCount: number;
  pendingCount: number;
  failedCount: number;
};

type RevenueMonthRow = {
  month: string;
  label: string;
  approvedTotal: number;
  pendingTotal: number;
  failedTotal: number;
  plans: RevenuePlanRow[];
};

type RevenueResponse = {
  period: {
    months: number;
    startMonth: string;
    endMonth: string;
  };
  displayCurrency: string;
  availableCurrencies: string[];
  hasMixedCurrencies: boolean;
  totals: {
    approvedTotal: number;
    pendingTotal: number;
    failedTotal: number;
  };
  months: RevenueMonthRow[];
  planBreakdown: RevenuePlanRow[];
};

function formatMoney(amount: number, currency: string) {
  return new Intl.NumberFormat('es-AR', {
    style: 'currency',
    currency,
    maximumFractionDigits: 0,
  }).format(amount);
}

function planLabel(plan: RevenuePlanRow['plan']) {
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

export function SystemRevenuePage() {
  const [months, setMonths] = useState(12);
  const [data, setData] = useState<RevenueResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);

    void api.get<RevenueResponse>('/platform/revenue/monthly', {
      params: { months },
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

        setError(humanizeApiError(loadError, { fallback: 'No pudimos cargar las ventas SaaS.' }));
      })
      .finally(() => {
        if (active) {
          setLoading(false);
        }
      });

    return () => {
      active = false;
    };
  }, [months]);

  const chartData = useMemo(() => (data?.months ?? []).map((item) => ({
    label: item.label,
    INITIAL: item.plans.find((plan) => plan.plan === 'INITIAL')?.approvedTotal ?? 0,
    PROFESSIONAL: item.plans.find((plan) => plan.plan === 'PROFESSIONAL')?.approvedTotal ?? 0,
    MULTI_BRANCH: item.plans.find((plan) => plan.plan === 'MULTI_BRANCH')?.approvedTotal ?? 0,
  })), [data]);

  return (
    <div className="space-y-6">
      <SystemPageHeader title="Ventas SaaS" description="Ingresos recurrentes agregados por mes y plan, con visibilidad sobre cobros aprobados, pendientes y fallidos." />
      <SystemSectionNav section="dashboard" />

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-3xl border border-stone-200 bg-white p-4 shadow-sm">
        <div>
          <p className="text-xs uppercase tracking-[0.18em] text-stone-500">Período</p>
          <p className="mt-1 text-sm text-stone-700">Agrupado por mes. Vista inicial de últimos {months} meses.</p>
        </div>
        <label className="text-sm text-stone-700">
          <span className="mr-2 text-xs uppercase tracking-[0.18em] text-stone-500">Meses</span>
          <select value={months} onChange={(event) => setMonths(Number(event.target.value))} className="rounded-2xl border border-stone-300 px-3 py-2 outline-none">
            <option value={6}>6</option>
            <option value={12}>12</option>
            <option value={24}>24</option>
          </select>
        </label>
      </div>

      {error ? <div className="rounded-3xl border border-rose-300 bg-rose-50 p-4 text-sm text-rose-900">{error}</div> : null}

      {loading ? (
        <div className="rounded-3xl border border-stone-200 bg-white p-6 text-sm text-stone-500 shadow-sm">Cargando ventas SaaS...</div>
      ) : !data ? (
        <div className="rounded-3xl border border-stone-200 bg-white p-6 text-sm text-stone-500 shadow-sm">No hay datos disponibles.</div>
      ) : (
        <>
          {data.hasMixedCurrencies ? (
            <div className="rounded-3xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900 shadow-sm">
              Se detectaron múltiples monedas en la ventana analizada. La visualización usa {data.displayCurrency} como referencia principal.
            </div>
          ) : null}

          <div className="grid gap-4 md:grid-cols-3">
            <div className="rounded-3xl border border-stone-200 bg-white p-5 shadow-sm">
              <p className="text-xs uppercase tracking-[0.18em] text-stone-500">Cobrado</p>
              <p className="mt-3 font-display text-4xl text-ink">{formatMoney(data.totals.approvedTotal, data.displayCurrency)}</p>
              <p className="mt-2 text-sm text-stone-500">Cobros aprobados en la ventana.</p>
            </div>
            <div className="rounded-3xl border border-stone-200 bg-white p-5 shadow-sm">
              <p className="text-xs uppercase tracking-[0.18em] text-stone-500">Pendiente</p>
              <p className="mt-3 font-display text-4xl text-ink">{formatMoney(data.totals.pendingTotal, data.displayCurrency)}</p>
              <p className="mt-2 text-sm text-stone-500">Suscripciones todavía pendientes de cobro.</p>
            </div>
            <div className="rounded-3xl border border-stone-200 bg-white p-5 shadow-sm">
              <p className="text-xs uppercase tracking-[0.18em] text-stone-500">Fallido</p>
              <p className="mt-3 font-display text-4xl text-ink">{formatMoney(data.totals.failedTotal, data.displayCurrency)}</p>
              <p className="mt-2 text-sm text-stone-500">Intentos registrados como fallidos.</p>
            </div>
          </div>

          <div className="rounded-3xl border border-stone-200 bg-white p-6 shadow-sm">
            <div className="flex flex-col gap-2 lg:flex-row lg:items-end lg:justify-between">
              <div>
                <h2 className="font-display text-2xl text-ink">Cobros por mes agrupados por plan</h2>
                <p className="mt-2 text-sm text-stone-600">Serie principal de cobros aprobados, separada por plan comercial.</p>
              </div>
              <p className="text-xs uppercase tracking-[0.18em] text-stone-500">{data.period.startMonth} a {data.period.endMonth}</p>
            </div>
            <div className="mt-6 h-80">
              {chartData.length > 0 ? (
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={chartData}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} />
                    <XAxis dataKey="label" />
                    <YAxis />
                    <Tooltip />
                    <Bar dataKey="INITIAL" stackId="plans" fill="#c58940" radius={[6, 6, 0, 0]} />
                    <Bar dataKey="PROFESSIONAL" stackId="plans" fill="#1f8a70" radius={[6, 6, 0, 0]} />
                    <Bar dataKey="MULTI_BRANCH" stackId="plans" fill="#24577a" radius={[6, 6, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              ) : (
                <div className="grid h-full place-items-center text-sm text-stone-500">No hay cobros para graficar.</div>
              )}
            </div>
          </div>

          <div className="rounded-3xl border border-stone-200 bg-white p-6 shadow-sm">
            <h2 className="font-display text-2xl text-ink">Desglose por plan</h2>
            <div className="mt-5 overflow-x-auto">
              <table className="min-w-full text-sm">
                <thead className="text-left text-stone-500">
                  <tr>
                    <th className="pb-3 pr-4 font-medium">Plan</th>
                    <th className="pb-3 pr-4 font-medium">Cobrado</th>
                    <th className="pb-3 pr-4 font-medium">Pendiente</th>
                    <th className="pb-3 pr-4 font-medium">Fallido</th>
                    <th className="pb-3 pr-4 font-medium">Pagos</th>
                    <th className="pb-3 font-medium">Suscripciones</th>
                  </tr>
                </thead>
                <tbody>
                  {data.planBreakdown.map((item) => (
                    <tr key={item.plan} className="border-t border-stone-100 text-stone-700">
                      <td className="py-3 pr-4 font-semibold text-ink">{planLabel(item.plan)}</td>
                      <td className="py-3 pr-4">{formatMoney(item.approvedTotal, data.displayCurrency)}</td>
                      <td className="py-3 pr-4">{formatMoney(item.pendingTotal, data.displayCurrency)}</td>
                      <td className="py-3 pr-4">{formatMoney(item.failedTotal, data.displayCurrency)}</td>
                      <td className="py-3 pr-4">{item.approvedCount + item.failedCount}</td>
                      <td className="py-3">{item.pendingCount}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  );
}