import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../lib/api';
import { humanizeApiError } from '../lib/humanizeApiError';
import { SystemPageHeader, SystemSectionNav } from './SystemShared';

type RiskSeverity = 'low' | 'medium' | 'high' | 'critical';

type RiskItem = {
  id: string;
  severity: RiskSeverity;
  type: string;
  component: string;
  accountId: string | null;
  accountName: string | null;
  detail: string;
  detectedAt: string;
  suggestedAction: string;
  linkTo: string | null;
};

type RisksResponse = {
  generatedAt: string;
  summary: {
    critical: number;
    high: number;
    medium: number;
    low: number;
    delinquentAccounts: number;
    failedPayments: number;
    technicalAlerts: number;
  };
  countsByType: Record<string, number>;
  items: RiskItem[];
};

const severityTone: Record<RiskSeverity, string> = {
  critical: 'border-rose-300 bg-rose-50 text-rose-900',
  high: 'border-amber-300 bg-amber-50 text-amber-900',
  medium: 'border-stone-300 bg-stone-50 text-stone-900',
  low: 'border-sky-300 bg-sky-50 text-sky-900',
};

const severityLabel: Record<RiskSeverity, string> = {
  critical: 'Crítica',
  high: 'Alta',
  medium: 'Media',
  low: 'Baja',
};

const typeLabelMap: Record<string, string> = {
  PAST_DUE: 'Past due',
  GRACE_PERIOD: 'Grace period',
  PAYMENT_FAILED: 'Payment failed',
  SUSPENDED: 'Suspended',
  RECENT_CANCELLED: 'Cancelación reciente',
  RECENT_FAILED_PAYMENT: 'Pago fallido reciente',
  AGED_PENDING_PAYMENT: 'Pago pendiente antiguo',
  WEBHOOK_UNPROCESSED: 'Webhook no procesado',
  TECHNICAL_ERROR: 'Error técnico',
  BACKUP_OVERDUE: 'Backup vencido',
  BACKUP_FAILED: 'Backup fallido',
  CONFIGURATION_INCOMPLETE: 'Configuración incompleta',
  INACTIVE_ACCOUNT: 'Cuenta sin actividad reciente',
};

function typeLabel(type: string) {
  return typeLabelMap[type] ?? type;
}

function actionLinkLabel(linkTo: string | null) {
  const pathname = linkTo ? new URL(linkTo, 'https://barberos.local').pathname : null;

  switch (pathname) {
    case '/app/sistema/cuentas':
      return 'Abrir cuentas';
    case '/app/sistema/dashboard/suscripciones':
      return 'Abrir suscripciones';
    case '/app/sistema/dashboard/ventas-saas':
      return 'Abrir ventas SaaS';
    case '/app/sistema/configuraciones/backups':
      return 'Abrir backups';
    case '/app/sistema/configuraciones/auditoria-tecnica':
      return 'Abrir auditoría técnica';
    case '/app/sistema/configuraciones/variables-entorno':
      return 'Abrir variables de entorno';
    default:
      return 'Abrir ruta relacionada';
  }
}

function formatDateTime(value: string) {
  return new Intl.DateTimeFormat('es-AR', {
    dateStyle: 'short',
    timeStyle: 'short',
  }).format(new Date(value));
}

function formatRelativeTime(value: string) {
  const target = new Date(value).getTime();
  const diffMs = target - Date.now();
  const diffMinutes = Math.round(diffMs / (60 * 1000));
  const formatter = new Intl.RelativeTimeFormat('es-AR', { numeric: 'auto' });

  if (Math.abs(diffMinutes) < 60) {
    return formatter.format(diffMinutes, 'minute');
  }

  const diffHours = Math.round(diffMinutes / 60);
  if (Math.abs(diffHours) < 24) {
    return formatter.format(diffHours, 'hour');
  }

  const diffDays = Math.round(diffHours / 24);
  if (Math.abs(diffDays) < 30) {
    return formatter.format(diffDays, 'day');
  }

  const diffMonths = Math.round(diffDays / 30);
  return formatter.format(diffMonths, 'month');
}

function buildRiskDestination(item: RiskItem) {
  const pathname = item.linkTo ? new URL(item.linkTo, 'https://barberos.local').pathname : null;
  if (!pathname) {
    return null;
  }

  const next = new URLSearchParams();
  if (item.accountId) {
    next.set('accountId', item.accountId);
  }
  next.set('risk', item.severity);

  if (pathname === '/app/sistema/cuentas') {
    if (['PAST_DUE', 'GRACE_PERIOD', 'PAYMENT_FAILED', 'SUSPENDED', 'RECENT_CANCELLED', 'RECENT_FAILED_PAYMENT'].includes(item.type)) {
      next.set('status', 'PAYMENT_ISSUE');
    }
    return `/app/sistema/cuentas?${next.toString()}`;
  }

  if (pathname === '/app/sistema/dashboard/suscripciones') {
    if (['PAST_DUE', 'RECENT_FAILED_PAYMENT', 'PAYMENT_FAILED'].includes(item.type)) {
      next.set('status', 'PAYMENT_FAILED');
    } else if (item.type === 'GRACE_PERIOD') {
      next.set('status', 'GRACE_PERIOD');
    } else if (item.type === 'SUSPENDED') {
      next.set('status', 'SUSPENDED');
    }
    return `/app/sistema/dashboard/suscripciones?${next.toString()}`;
  }

  if (next.size > 0 && ['/app/sistema/configuraciones/backups', '/app/sistema/configuraciones/auditoria-tecnica', '/app/sistema/configuraciones/variables-entorno'].includes(pathname)) {
    return `${pathname}?${next.toString()}`;
  }

  return pathname;
}

export function SystemRisksPage() {
  const [data, setData] = useState<RisksResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [severityFilter, setSeverityFilter] = useState<'ALL' | RiskSeverity>('ALL');
  const [typeFilter, setTypeFilter] = useState<string>('ALL');

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);

    void api.get<RisksResponse>('/platform/risks/summary')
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

        setError(humanizeApiError(loadError, { fallback: 'No pudimos cargar el tablero de riesgos.' }));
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

  const typeBreakdown = useMemo(() => Object.entries(data?.countsByType ?? {})
    .sort((left, right) => right[1] - left[1]), [data]);

  const filteredItems = useMemo(() => (data?.items ?? []).filter((item) => {
    const matchesSeverity = severityFilter === 'ALL' || item.severity === severityFilter;
    const matchesType = typeFilter === 'ALL' || item.type === typeFilter;
    return matchesSeverity && matchesType;
  }), [data, severityFilter, typeFilter]);

  return (
    <div className="space-y-6">
      <SystemPageHeader title="Riesgos" description="Control operativo y comercial agregado para detectar morosidad, fallas de cobro, alertas técnicas y riesgos de continuidad de plataforma." />
      <SystemSectionNav section="dashboard" />

      {error ? <div className="rounded-3xl border border-rose-300 bg-rose-50 p-4 text-sm text-rose-900">{error}</div> : null}

      {loading ? (
        <div className="rounded-3xl border border-stone-200 bg-white p-6 text-sm text-stone-500 shadow-sm">Cargando riesgos de plataforma...</div>
      ) : !data ? (
        <div className="rounded-3xl border border-stone-200 bg-white p-6 text-sm text-stone-500 shadow-sm">No hay riesgos disponibles para mostrar.</div>
      ) : (
        <>
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-5">
            <div className="rounded-3xl border border-rose-300 bg-rose-50 p-5 shadow-sm text-rose-900">
              <p className="text-xs uppercase tracking-[0.18em]">Riesgos críticos</p>
              <p className="mt-3 font-display text-4xl">{data.summary.critical}</p>
              <p className="mt-2 text-sm">Eventos que requieren intervención inmediata.</p>
            </div>
            <div className="rounded-3xl border border-amber-300 bg-amber-50 p-5 shadow-sm text-amber-900">
              <p className="text-xs uppercase tracking-[0.18em]">Riesgos altos</p>
              <p className="mt-3 font-display text-4xl">{data.summary.high}</p>
              <p className="mt-2 text-sm">Casos con impacto comercial o técnico relevante.</p>
            </div>
            <div className="rounded-3xl border border-stone-200 bg-white p-5 shadow-sm text-stone-900">
              <p className="text-xs uppercase tracking-[0.18em] text-stone-500">Cuentas morosas</p>
              <p className="mt-3 font-display text-4xl text-ink">{data.summary.delinquentAccounts}</p>
              <p className="mt-2 text-sm text-stone-600">Past due, grace period, payment failed o suspended.</p>
            </div>
            <div className="rounded-3xl border border-stone-200 bg-white p-5 shadow-sm text-stone-900">
              <p className="text-xs uppercase tracking-[0.18em] text-stone-500">Pagos fallidos</p>
              <p className="mt-3 font-display text-4xl text-ink">{data.summary.failedPayments}</p>
              <p className="mt-2 text-sm text-stone-600">Intentos fallidos recientes en la ventana de seguimiento.</p>
            </div>
            <div className="rounded-3xl border border-stone-200 bg-white p-5 shadow-sm text-stone-900">
              <p className="text-xs uppercase tracking-[0.18em] text-stone-500">Alertas técnicas</p>
              <p className="mt-3 font-display text-4xl text-ink">{data.summary.technicalAlerts}</p>
              <p className="mt-2 text-sm text-stone-600">Webhooks, backups, errores técnicos o configuración incompleta.</p>
            </div>
          </div>

          <div className="grid gap-4 xl:grid-cols-[2fr_1fr]">
            <div className="rounded-3xl border border-stone-200 bg-white p-6 shadow-sm">
              <div className="flex flex-col gap-2 lg:flex-row lg:items-end lg:justify-between">
                <div>
                  <h2 className="font-display text-2xl text-ink">Riesgos recientes o prioritarios</h2>
                  <p className="mt-2 text-sm text-stone-600">Vista agregada para seguimiento. No expone datos sensibles de clientes finales.</p>
                </div>
                <p className="text-xs uppercase tracking-[0.18em] text-stone-500">Actualizado {formatDateTime(data.generatedAt)}</p>
              </div>

              <div className="mt-5 grid gap-3 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto]">
                <label className="text-sm text-stone-700">
                  <span className="block text-xs uppercase tracking-[0.18em] text-stone-500">Severidad</span>
                  <select value={severityFilter} onChange={(event) => setSeverityFilter(event.target.value as typeof severityFilter)} className="mt-2 w-full rounded-2xl border border-stone-300 px-4 py-2.5 outline-none">
                    <option value="ALL">Todas</option>
                    <option value="critical">Crítica</option>
                    <option value="high">Alta</option>
                    <option value="medium">Media</option>
                    <option value="low">Baja</option>
                  </select>
                </label>
                <label className="text-sm text-stone-700">
                  <span className="block text-xs uppercase tracking-[0.18em] text-stone-500">Tipo de riesgo</span>
                  <select value={typeFilter} onChange={(event) => setTypeFilter(event.target.value)} className="mt-2 w-full rounded-2xl border border-stone-300 px-4 py-2.5 outline-none">
                    <option value="ALL">Todos</option>
                    {typeBreakdown.map(([type]) => <option key={type} value={type}>{typeLabel(type)}</option>)}
                  </select>
                </label>
                <button type="button" onClick={() => {
                  setSeverityFilter('ALL');
                  setTypeFilter('ALL');
                }} className="self-end rounded-2xl border border-stone-300 px-4 py-2.5 text-sm font-semibold text-stone-700 transition hover:bg-stone-50">
                  Limpiar filtros
                </button>
              </div>

              <div className="mt-5 overflow-x-auto">
                <table className="min-w-full text-sm">
                  <thead className="text-left text-stone-500">
                    <tr>
                      <th className="pb-3 pr-4 font-medium">Severidad</th>
                      <th className="pb-3 pr-4 font-medium">Tipo</th>
                      <th className="pb-3 pr-4 font-medium">Cuenta o componente</th>
                      <th className="pb-3 pr-4 font-medium">Detalle</th>
                      <th className="pb-3 pr-4 font-medium">Detectado hace</th>
                      <th className="pb-3 font-medium">Acción sugerida</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredItems.map((item) => (
                      <tr key={item.id} className="border-t border-stone-100 align-top text-stone-700">
                        <td className="py-3 pr-4">
                          <span className={`inline-flex rounded-full border px-3 py-1 text-xs font-semibold uppercase tracking-[0.16em] ${severityTone[item.severity]}`}>
                            {severityLabel[item.severity]}
                          </span>
                        </td>
                        <td className="py-3 pr-4 font-semibold text-ink">{typeLabel(item.type)}</td>
                        <td className="py-3 pr-4">
                          <p className="font-semibold text-ink">{item.accountName ?? item.component}</p>
                          {item.accountName && item.component !== item.accountName ? <p className="mt-1 text-xs text-stone-500">{item.component}</p> : null}
                        </td>
                        <td className="py-3 pr-4">
                          <p>{item.detail}</p>
                          <p className="mt-1 text-xs text-stone-500">Detectado {formatDateTime(item.detectedAt)}</p>
                        </td>
                        <td className="py-3 pr-4 whitespace-nowrap">{formatRelativeTime(item.detectedAt)}</td>
                        <td className="py-3">
                          <p>{item.suggestedAction}</p>
                          {item.linkTo ? (
                            <Link to={buildRiskDestination(item) ?? item.linkTo} className="mt-2 inline-flex rounded-2xl border border-stone-300 bg-white px-3 py-2 text-xs font-semibold text-stone-800 transition hover:bg-stone-50">
                              {actionLinkLabel(buildRiskDestination(item) ?? item.linkTo)}
                            </Link>
                          ) : null}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {filteredItems.length === 0 ? <p className="py-6 text-center text-sm text-stone-500">No hay riesgos para esos filtros.</p> : null}
              </div>
            </div>

            <div className="rounded-3xl border border-stone-200 bg-white p-6 shadow-sm">
              <h2 className="font-display text-2xl text-ink">Desglose por tipo</h2>
              <div className="mt-5 space-y-3">
                {typeBreakdown.length > 0 ? typeBreakdown.map(([type, count]) => (
                  <div key={type} className="flex items-center justify-between rounded-2xl border border-stone-200 bg-stone-50 px-4 py-3">
                    <div>
                      <p className="text-sm font-semibold text-ink">{typeLabel(type)}</p>
                      <p className="mt-1 text-xs text-stone-500">Tipo agregado de riesgo</p>
                    </div>
                    <span className="text-2xl font-semibold text-ink">{count}</span>
                  </div>
                )) : <p className="text-sm text-stone-500">Sin riesgos agregados.</p>}
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}