import { useEffect, useState } from 'react';
import { api } from '../lib/api';
import { SystemPageHeader, SystemSectionNav, formatDateTime, toneClass } from './SystemShared';

type SystemHealth = {
  status: 'ok' | 'warning' | 'critical';
  api: { status: 'ok' | 'warning' | 'critical'; checkedAt: string };
  database: { status: 'ok' | 'warning' | 'critical'; latencyMs: number | null; checkedAt: string };
  backups: { status: 'ok' | 'warning' | 'critical'; lastBackupAt: string | null; backupAgeHours: number | null; lastStatus: string | null };
  payments: { status: 'ok' | 'warning' | 'critical'; lastWebhookAt: string | null };
  disk: { status: 'ok' | 'warning' | 'critical'; usagePercent: number | null };
  activeAlerts: number;
};

type MetricsSummary = {
  activeAccounts: number;
  activeUsers: number;
  appointmentsToday: number;
  salesToday: number;
  pendingPayments: number;
  errorsLast24Hours: number;
};

export function SystemStatusPage() {
  const [health, setHealth] = useState<SystemHealth | null>(null);
  const [metrics, setMetrics] = useState<MetricsSummary | null>(null);

  useEffect(() => {
    void Promise.all([api.get('/system/health'), api.get('/system/metrics-summary')]).then(([healthResponse, metricsResponse]) => {
      setHealth(healthResponse.data);
      setMetrics(metricsResponse.data);
    });
  }, []);

  if (!health || !metrics) {
    return <div className="text-stone-500">Cargando estado del sistema...</div>;
  }

  const cards = [
    { label: 'API', value: health.api.status.toUpperCase(), detail: `Chequeado ${formatDateTime(health.api.checkedAt)}`, status: health.api.status },
    { label: 'PostgreSQL', value: health.database.status.toUpperCase(), detail: health.database.latencyMs !== null ? `${health.database.latencyMs} ms` : 'Sin latencia', status: health.database.status },
    { label: 'Backups', value: health.backups.lastStatus ?? 'Sin datos', detail: `Último ${formatDateTime(health.backups.lastBackupAt)}`, status: health.backups.status },
    { label: 'Pagos/Webhooks', value: health.payments.status.toUpperCase(), detail: `Último webhook ${formatDateTime(health.payments.lastWebhookAt)}`, status: health.payments.status },
    { label: 'Disco', value: health.disk.usagePercent !== null ? `${health.disk.usagePercent}%` : 'Sin datos', detail: 'Uso actual', status: health.disk.status },
    { label: 'Alertas', value: String(health.activeAlerts), detail: 'Alertas activas', status: health.activeAlerts > 0 ? 'warning' : 'ok' },
  ];

  const metricsCards = [
    { label: 'Cuentas activas', value: metrics.activeAccounts },
    { label: 'Usuarios activos', value: metrics.activeUsers },
    { label: 'Turnos de hoy', value: metrics.appointmentsToday },
    { label: 'Ventas de hoy', value: metrics.salesToday },
    { label: 'Pagos pendientes', value: metrics.pendingPayments },
    { label: 'Errores últimas 24 hs', value: metrics.errorsLast24Hours },
  ];

  return (
    <div className="space-y-6">
      <SystemPageHeader title="Sistema" description="Estado técnico consolidado, salud de PostgreSQL, backups, pagos y métricas resumidas de la plataforma." />
      <SystemSectionNav />
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {cards.map((card) => (
          <div key={card.label} className={`rounded-3xl border p-5 shadow-sm ${toneClass(card.status)}`}>
            <p className="text-xs uppercase tracking-[0.18em]">{card.label}</p>
            <p className="mt-3 font-display text-3xl">{card.value}</p>
            <p className="mt-2 text-sm">{card.detail}</p>
          </div>
        ))}
      </div>
      <div className="rounded-3xl border border-stone-200 bg-white p-6 shadow-sm">
        <h2 className="font-display text-2xl text-ink">Métricas SaaS</h2>
        <div className="mt-5 grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {metricsCards.map((item) => (
            <div key={item.label} className="rounded-2xl bg-sand px-5 py-4 text-stone-800">
              <p className="text-xs uppercase tracking-[0.18em] text-stone-500">{item.label}</p>
              <p className="mt-2 text-3xl font-semibold">{item.value}</p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}