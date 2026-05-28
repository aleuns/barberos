import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { SystemPageHeader, SystemSectionNav, formatDateTime, toneClass } from './SystemShared';

function backupTone(status: 'GREEN' | 'YELLOW' | 'RED' | 'UNKNOWN') {
  switch (status) {
    case 'GREEN':
      return toneClass('ok');
    case 'YELLOW':
      return toneClass('warning');
    case 'RED':
      return toneClass('critical');
    default:
      return 'border-stone-300 bg-stone-50 text-stone-900';
  }
}

type SystemHealth = {
  status: 'ok' | 'warning' | 'critical';
  api: { status: 'ok' | 'warning' | 'critical'; checkedAt: string };
  database: { status: 'ok' | 'warning' | 'critical'; latencyMs: number | null; checkedAt: string };
  backups: {
    status: 'GREEN' | 'YELLOW' | 'RED' | 'UNKNOWN';
    label: string;
    message: string;
    lastBackupAt: string | null;
    lastSuccessfulBackupAt: string | null;
    backupAgeHours: number | null;
    lastStatus: string | null;
    backupCount: number;
    warningMessage: string | null;
    nextExpectedRunAt: string | null;
    cronInstalled: boolean | null;
    retentionDays: number | null;
    minKeep: number | null;
  };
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
  const { user, isPlatformSuperadmin } = useAuth();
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
    {
      label: 'Backups',
      value: health.backups.label,
      detail: health.backups.message,
      status: health.backups.status === 'GREEN' ? 'ok' : health.backups.status === 'YELLOW' ? 'warning' : 'critical',
    },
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

  const showTwoFactorReminder = isPlatformSuperadmin && !user?.twoFactorEnabled;

  return (
    <div className="space-y-6">
      <SystemPageHeader title="Sistema" description="Estado técnico consolidado, salud de PostgreSQL, backups, pagos y métricas resumidas de la plataforma." />
      <SystemSectionNav section="dashboard" />
      {showTwoFactorReminder ? (
        <div className={`rounded-3xl border p-5 shadow-sm ${toneClass('warning')}`}>
          <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
            <div>
              <p className="text-xs uppercase tracking-[0.18em]">Seguridad</p>
              <p className="mt-2 text-lg font-semibold">Falta activar 2FA en esta cuenta Superadmin</p>
              <p className="mt-2 text-sm">La plataforma ya soporta doble factor, pero la obligatoriedad para Superadmin todavía no está forzada automáticamente en el login. Activá Authenticator para completar la protección de la cuenta.</p>
            </div>
            <Link to="/app/configuracion/seguridad" className="inline-flex rounded-2xl border border-amber-400 bg-white px-4 py-3 text-sm font-semibold text-amber-900 transition hover:bg-amber-100">
              Ir a Seguridad y activar 2FA
            </Link>
          </div>
        </div>
      ) : null}
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {cards.map((card) => (
          <div key={card.label} className={`rounded-3xl border p-5 shadow-sm ${toneClass(card.status)}`}>
            <p className="text-xs uppercase tracking-[0.18em]">{card.label}</p>
            <p className="mt-3 font-display text-3xl">{card.value}</p>
            <p className="mt-2 text-sm">{card.detail}</p>
          </div>
        ))}
      </div>
      <div className={`rounded-3xl border p-6 shadow-sm ${backupTone(health.backups.status)}`}>
        <h2 className="font-display text-2xl">Continuidad de backups</h2>
        <div className="mt-4 grid gap-4 md:grid-cols-2 xl:grid-cols-4">
          <div>
            <p className="text-xs uppercase tracking-[0.18em]">Último backup exitoso</p>
            <p className="mt-2 text-lg font-semibold">{formatDateTime(health.backups.lastSuccessfulBackupAt)}</p>
          </div>
          <div>
            <p className="text-xs uppercase tracking-[0.18em]">Próximo esperado</p>
            <p className="mt-2 text-lg font-semibold">{formatDateTime(health.backups.nextExpectedRunAt)}</p>
          </div>
          <div>
            <p className="text-xs uppercase tracking-[0.18em]">Cron</p>
            <p className="mt-2 text-lg font-semibold">{health.backups.cronInstalled === true ? 'Instalado' : health.backups.cronInstalled === false ? 'No instalado' : 'No verificado'}</p>
          </div>
          <div>
            <p className="text-xs uppercase tracking-[0.18em]">Retención</p>
            <p className="mt-2 text-lg font-semibold">{health.backups.retentionDays ? `${health.backups.retentionDays} días` : 'Sin datos'}</p>
            <p className="mt-1 text-sm">Mínimo {health.backups.minKeep ?? 'Sin datos'} backups</p>
          </div>
        </div>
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