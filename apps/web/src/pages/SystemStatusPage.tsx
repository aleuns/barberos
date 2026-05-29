import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { humanizeApiError } from '../lib/humanizeApiError';
import { SystemPageHeader, SystemSectionNav, toneClass } from './SystemShared';

type MoneyMetric = {
  displayCurrency: string;
  availableCurrencies: string[];
  hasMixedCurrencies: boolean;
  totalsByCurrency: Record<string, number>;
  displayAmount: number;
};

type DashboardSummary = {
  estimatedMrr: MoneyMetric;
  collectedThisMonth: MoneyMetric;
  activeAccounts: number;
  paidAccounts: number;
  delinquentAccounts: number;
  newAccountsThisMonth: number;
  cancellationsThisMonth: number;
  pendingPayments: number;
  failedPayments: number;
  errorsLast24Hours: number;
};

function formatMoney(metric: MoneyMetric) {
  return new Intl.NumberFormat('es-AR', {
    style: 'currency',
    currency: metric.displayCurrency,
    maximumFractionDigits: 0,
  }).format(metric.displayAmount);
}

function metricHelper(metric: MoneyMetric) {
  if (!metric.hasMixedCurrencies) {
    return `Moneda operativa: ${metric.displayCurrency}`;
  }

  return `Vista principal en ${metric.displayCurrency}. Hay múltiples monedas activas.`;
}

export function SystemStatusPage() {
  const { user, isPlatformSuperadmin } = useAuth();
  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);

    void api.get<DashboardSummary>('/platform/dashboard/summary')
      .then((response) => {
        if (!active) {
          return;
        }

        setSummary(response.data);
      })
      .catch((loadError) => {
        if (!active) {
          return;
        }

        setError(humanizeApiError(loadError, { fallback: 'No pudimos cargar el resumen ejecutivo.' }));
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

  const metricCards = useMemo(() => summary ? [
    { label: 'MRR estimado', value: formatMoney(summary.estimatedMrr), detail: metricHelper(summary.estimatedMrr), tone: 'border-stone-200 bg-white text-stone-900' },
    { label: 'Ingresos cobrados del mes', value: formatMoney(summary.collectedThisMonth), detail: metricHelper(summary.collectedThisMonth), tone: 'border-emerald-300 bg-emerald-50 text-emerald-900' },
    { label: 'Cuentas activas', value: String(summary.activeAccounts), detail: 'Cuentas operativas con acceso activo.', tone: 'border-stone-200 bg-white text-stone-900' },
    { label: 'Cuentas pagas', value: String(summary.paidAccounts), detail: 'Planes pagos vigentes o pendientes de cobro.', tone: 'border-stone-200 bg-white text-stone-900' },
    { label: 'Cuentas morosas', value: String(summary.delinquentAccounts), detail: 'Grace period, past due, fallidas o suspendidas.', tone: 'border-amber-300 bg-amber-50 text-amber-900' },
    { label: 'Altas del mes', value: String(summary.newAccountsThisMonth), detail: 'Cuentas registradas durante el mes en curso.', tone: 'border-stone-200 bg-white text-stone-900' },
    { label: 'Bajas / cancelaciones', value: String(summary.cancellationsThisMonth), detail: 'Cancelaciones aplicadas en el mes.', tone: 'border-stone-200 bg-white text-stone-900' },
    { label: 'Pagos pendientes', value: String(summary.pendingPayments), detail: 'Suscripciones en espera de activación o cobro.', tone: 'border-amber-300 bg-amber-50 text-amber-900' },
    { label: 'Pagos fallidos', value: String(summary.failedPayments), detail: 'Suscripciones con último estado fallido.', tone: 'border-rose-300 bg-rose-50 text-rose-900' },
    { label: 'Errores últimas 24 hs', value: String(summary.errorsLast24Hours), detail: 'Fuente técnica simple disponible en auditoría.', tone: 'border-rose-300 bg-rose-50 text-rose-900' },
  ] : [], [summary]);

  const showTwoFactorReminder = isPlatformSuperadmin && !user?.twoFactorEnabled;

  return (
    <div className="space-y-6">
      <SystemPageHeader title="Resumen ejecutivo" description="KPIs agregados de plataforma para seguimiento comercial y operativo del SaaS." />
      <SystemSectionNav section="dashboard" />
      {showTwoFactorReminder ? (
        <div className={`rounded-3xl border p-5 shadow-sm ${toneClass('warning')}`}>
          <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
            <div>
              <p className="text-xs uppercase tracking-[0.18em]">Seguridad</p>
              <p className="mt-2 text-lg font-semibold">Falta activar 2FA en esta cuenta Superadmin</p>
              <p className="mt-2 text-sm">La plataforma ya soporta doble factor, pero la obligatoriedad para Superadmin todavía no está forzada automáticamente en el login. Activá Authenticator para completar la protección de la cuenta.</p>
            </div>
            <Link to="/app/sistema/configuraciones/seguridad" className="inline-flex rounded-2xl border border-amber-400 bg-white px-4 py-3 text-sm font-semibold text-amber-900 transition hover:bg-amber-100">
              Ir a Seguridad y activar 2FA
            </Link>
          </div>
        </div>
      ) : null}
      {error ? <div className="rounded-3xl border border-rose-300 bg-rose-50 p-4 text-sm text-rose-900">{error}</div> : null}
      {loading ? (
        <div className="rounded-3xl border border-stone-200 bg-white p-6 text-sm text-stone-500 shadow-sm">Cargando resumen ejecutivo...</div>
      ) : !summary ? (
        <div className="rounded-3xl border border-stone-200 bg-white p-6 text-sm text-stone-500 shadow-sm">No hay datos disponibles para el dashboard.</div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-5">
          {metricCards.map((card) => (
            <div key={card.label} className={`rounded-3xl border p-5 shadow-sm ${card.tone}`}>
              <p className="text-xs uppercase tracking-[0.18em]">{card.label}</p>
              <p className="mt-3 font-display text-3xl">{card.value}</p>
              <p className="mt-2 text-sm">{card.detail}</p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}