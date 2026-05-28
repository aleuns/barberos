import { useEffect, useState } from 'react';
import { api } from '../lib/api';
import { SystemPageHeader, SystemSectionNav, formatDateTime, toneClass } from './SystemShared';

function formatRelativeHours(value: number | null) {
  if (value === null) {
    return 'Sin datos';
  }

  return `Hace ${value.toFixed(1)} hs`;
}

function scheduleValue(summary: BackupsResponse) {
  if (!summary.schedule.enabled || !summary.schedule.displayTime) {
    return 'No configurado';
  }

  return `Diaria ${summary.schedule.displayTime}`;
}

function healthTone(status: 'GREEN' | 'YELLOW' | 'RED' | 'UNKNOWN') {
  switch (status) {
    case 'GREEN':
      return 'border-emerald-300 bg-emerald-50 text-emerald-950';
    case 'YELLOW':
      return 'border-amber-300 bg-amber-50 text-amber-950';
    case 'RED':
      return 'border-rose-300 bg-rose-50 text-rose-950';
    default:
      return 'border-stone-300 bg-stone-50 text-stone-900';
  }
}

type BackupItem = {
  id: string | null;
  fileName: string | null;
  createdAt: string;
  status: 'success' | 'failed' | 'running';
  sizeBytes: number | null;
  destination: string | null;
  errorMessage: string | null;
  checksum: string | null;
  restoreTestedAt: string | null;
  source: 'filesystem' | 'db';
};

type BackupsResponse = {
  schedule: {
    enabled: boolean;
    cronExpression: string | null;
    displayTime: string | null;
    timezone: string | null;
    expectedIntervalHours: number;
    warningAfterHours: number;
    errorAfterHours: number;
    nextExpectedRunAt: string | null;
    lastExpectedRunAt: string | null;
    cronInstalled: boolean | null;
    cronInstallCheck: 'verified' | 'not_verified' | 'not_supported';
  };
  health: {
    status: 'GREEN' | 'YELLOW' | 'RED' | 'UNKNOWN';
    label: string;
    message: string;
    lastSuccessfulBackupAt: string | null;
    hoursSinceLastSuccess: number | null;
    lastBackupStatus: 'SUCCESS' | 'FAILED' | 'UNKNOWN' | null;
    latestBackupFilename: string | null;
    latestBackupSizeBytes: number | null;
    restoreStatus: 'OK' | 'WARNING' | 'UNKNOWN';
    lastRestoreTestedAt: string | null;
    daysSinceLastRestoreTest: number | null;
    retentionStatus: 'OK' | 'WARNING' | 'UNKNOWN';
    retentionDays: number | null;
    minKeep: number | null;
    warnings: string[];
    errors: string[];
  };
  backupDirConfigured: boolean;
  backupDirExists: boolean;
  backupDirAccessible: boolean;
  backupDir: string;
  lastSuccessfulBackupAt: string | null;
  totalBackups: number;
  totalSizeBytes: number;
  retentionDays: number | null;
  minKeep: number | null;
  restoreTestedAt: string | null;
  warnings: string[];
  items: BackupItem[];
};

function formatBytes(value: number | null) {
  if (!value) {
    return 'Sin datos';
  }

  return `${(value / (1024 * 1024)).toFixed(1)} MB`;
}

export function SystemBackupsPage() {
  const [summary, setSummary] = useState<BackupsResponse | null>(null);
  const [items, setItems] = useState<BackupItem[]>([]);

  async function load() {
    const response = await api.get<BackupsResponse>('/system/backups');
    setSummary(response.data);
    setItems(response.data.items ?? []);
  }

  useEffect(() => {
    void load();
  }, []);

  async function markRestoreTested(id: string) {
    await api.post(`/system/backup-runs/${id}/mark-restore-tested`);
    await load();
  }

  const warningMessages = summary?.health.warnings ?? [];
  const errorMessages = summary?.health.errors ?? [];
  const visibleWarnings = Array.from(new Set(warningMessages));
  const visibleErrors = Array.from(new Set(errorMessages));

  return (
    <div className="space-y-6">
      <SystemPageHeader title="Backups" description="Historial de backups, estado, tamaño, destino, errores y restores probados." />
      <SystemSectionNav section="configuration" />
      {summary ? (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          <div className={`rounded-3xl border p-5 shadow-sm ${healthTone(summary.health.status)}`}>
            <p className="text-xs uppercase tracking-[0.18em]">Estado</p>
            <p className="mt-3 text-3xl font-semibold uppercase">{summary.health.label}</p>
            <p className="mt-2 text-sm">{summary.health.message}</p>
          </div>
          <div className="rounded-3xl border border-stone-200 bg-white p-5 shadow-sm">
            <p className="text-xs uppercase tracking-[0.18em] text-stone-500">Programación</p>
            <p className="mt-3 text-3xl font-semibold text-stone-900">{scheduleValue(summary)}</p>
            <p className="mt-2 text-sm text-stone-600">{summary.schedule.timezone ?? 'Sin timezone'}</p>
          </div>
          <div className="rounded-3xl border border-stone-200 bg-white p-5 shadow-sm">
            <p className="text-xs uppercase tracking-[0.18em] text-stone-500">Último backup exitoso</p>
            <p className="mt-3 text-3xl font-semibold text-stone-900">{formatDateTime(summary.health.lastSuccessfulBackupAt)}</p>
            <p className="mt-2 text-sm text-stone-600">{formatRelativeHours(summary.health.hoursSinceLastSuccess)}</p>
          </div>
          <div className="rounded-3xl border border-stone-200 bg-white p-5 shadow-sm">
            <p className="text-xs uppercase tracking-[0.18em] text-stone-500">Próximo backup esperado</p>
            <p className="mt-3 text-3xl font-semibold text-stone-900">{formatDateTime(summary.schedule.nextExpectedRunAt)}</p>
            <p className="mt-2 text-sm text-stone-600">cron {summary.schedule.cronExpression ?? 'Sin cron'}</p>
          </div>
          <div className="rounded-3xl border border-stone-200 bg-white p-5 shadow-sm">
            <p className="text-xs uppercase tracking-[0.18em] text-stone-500">Retención</p>
            <p className="mt-3 text-3xl font-semibold text-stone-900">{summary.retentionDays ? `${summary.retentionDays} días` : 'Sin datos'}</p>
            <p className="mt-2 text-sm text-stone-600">mínimo {summary.minKeep ?? 'Sin datos'} backups</p>
          </div>
          <div className="rounded-3xl border border-stone-200 bg-white p-5 shadow-sm">
            <p className="text-xs uppercase tracking-[0.18em] text-stone-500">Restore probado</p>
            <p className="mt-3 text-3xl font-semibold text-stone-900">{formatDateTime(summary.health.lastRestoreTestedAt)}</p>
            <p className="mt-2 text-sm text-stone-600">{summary.health.restoreStatus === 'OK' ? 'Restore al día' : summary.health.restoreStatus === 'WARNING' ? 'Pendiente o vencido' : 'Sin información'}</p>
          </div>
          <div className="rounded-3xl border border-stone-200 bg-white p-5 shadow-sm md:col-span-2 xl:col-span-3">
            <p className="text-xs uppercase tracking-[0.18em] text-stone-500">Directorio monitoreado</p>
            <p className="mt-3 break-all text-base font-semibold text-stone-900">{summary.backupDir}</p>
            <p className="mt-2 text-sm text-stone-600">Existe: {summary.backupDirExists ? 'Sí' : 'No'} · Accesible: {summary.backupDirAccessible ? 'Sí' : 'No'} · Registros DB: {summary.totalBackups}</p>
          </div>
        </div>
      ) : null}
      {summary ? (
        <div className={`rounded-3xl border px-5 py-4 text-sm ${healthTone(summary.health.status)}`}>
          <p className="font-semibold uppercase tracking-[0.18em]">{summary.health.label}</p>
          <p className="mt-2">{summary.health.message}</p>
          {visibleErrors.length > 0 ? visibleErrors.map((message) => <p key={message} className="mt-2">{message}</p>) : null}
          {visibleErrors.length === 0 && visibleWarnings.length > 0 ? visibleWarnings.map((message) => <p key={message} className="mt-2">{message}</p>) : null}
        </div>
      ) : null}
      {visibleWarnings.length > 0 ? (
        <div className="rounded-3xl border border-amber-300 bg-amber-50 px-5 py-4 text-sm text-amber-950">
          {visibleWarnings.map((message) => (
            <p key={message}>{message}</p>
          ))}
        </div>
      ) : null}
      {items.length === 0 ? (
        <div className="rounded-3xl border border-stone-200 bg-white px-5 py-8 text-sm text-stone-600 shadow-sm">
          {visibleErrors[0] ?? visibleWarnings[0] ?? 'Todavía no se encontraron backups en la carpeta configurada.'}
        </div>
      ) : null}
      {items.length > 0 ? (
      <div className="overflow-hidden rounded-3xl border border-stone-200 bg-white shadow-sm">
        <table className="min-w-full divide-y divide-stone-200 text-sm">
          <thead className="bg-stone-50 text-left text-stone-600">
            <tr>
              <th className="px-4 py-3 font-semibold">Estado</th>
              <th className="px-4 py-3 font-semibold">Archivo</th>
              <th className="px-4 py-3 font-semibold">Fecha</th>
              <th className="px-4 py-3 font-semibold">Tamaño</th>
              <th className="px-4 py-3 font-semibold">Origen</th>
              <th className="px-4 py-3 font-semibold">Restore probado</th>
              <th className="px-4 py-3 font-semibold">Acción</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-stone-100">
            {items.map((item) => (
              <tr key={item.id ?? `${item.destination}-${item.createdAt}`}>
                <td className="px-4 py-3"><span className={`rounded-full border px-3 py-1 text-xs font-semibold uppercase ${toneClass(item.status)}`}>{item.status}</span></td>
                <td className="px-4 py-3">
                  <div className="font-semibold text-stone-900">{item.fileName ?? 'Sin archivo asociado'}</div>
                  <div className="mt-1 text-xs text-stone-500">Fuente: {item.source === 'filesystem' ? 'filesystem' : 'registro DB'}</div>
                  {item.errorMessage ? <div className="mt-2 text-xs text-rose-700">{item.errorMessage}</div> : null}
                </td>
                <td className="px-4 py-3">{formatDateTime(item.createdAt)}</td>
                <td className="px-4 py-3">{formatBytes(item.sizeBytes)}</td>
                <td className="px-4 py-3">{item.source === 'filesystem' ? 'Carpeta real' : 'Registro DB'}</td>
                <td className="px-4 py-3">{formatDateTime(item.restoreTestedAt)}</td>
                <td className="px-4 py-3">
                  {item.id ? (
                    <button type="button" className="rounded-2xl border border-stone-300 px-3 py-2 text-xs font-semibold text-stone-700" onClick={() => void markRestoreTested(item.id!)}>
                      Marcar restore probado
                    </button>
                  ) : (
                    <span className="text-xs text-stone-500">Sin registro DB</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      ) : null}
    </div>
  );
}