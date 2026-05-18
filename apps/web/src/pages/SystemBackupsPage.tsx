import { useEffect, useState } from 'react';
import { api } from '../lib/api';
import { SystemPageHeader, SystemSectionNav, formatDateTime, toneClass } from './SystemShared';

type BackupRun = {
  id: string;
  status: 'success' | 'failed' | 'running';
  startedAt: string;
  finishedAt: string | null;
  sizeBytes: number | null;
  destination: string | null;
  errorMessage: string | null;
  checksum: string | null;
  restoreTestedAt: string | null;
};

function formatBytes(value: number | null) {
  if (!value) {
    return 'Sin datos';
  }

  return `${(value / (1024 * 1024)).toFixed(1)} MB`;
}

export function SystemBackupsPage() {
  const [items, setItems] = useState<BackupRun[]>([]);

  async function load() {
    const response = await api.get('/system/backup-runs');
    setItems(response.data.items ?? []);
  }

  useEffect(() => {
    void load();
  }, []);

  async function markRestoreTested(id: string) {
    await api.post(`/system/backup-runs/${id}/mark-restore-tested`);
    await load();
  }

  return (
    <div className="space-y-6">
      <SystemPageHeader title="Backups" description="Historial de backups, estado, tamaño, destino, errores y restores probados." />
      <SystemSectionNav />
      <div className="overflow-hidden rounded-3xl border border-stone-200 bg-white shadow-sm">
        <table className="min-w-full divide-y divide-stone-200 text-sm">
          <thead className="bg-stone-50 text-left text-stone-600">
            <tr>
              <th className="px-4 py-3 font-semibold">Estado</th>
              <th className="px-4 py-3 font-semibold">Inicio</th>
              <th className="px-4 py-3 font-semibold">Fin</th>
              <th className="px-4 py-3 font-semibold">Tamaño</th>
              <th className="px-4 py-3 font-semibold">Destino</th>
              <th className="px-4 py-3 font-semibold">Restore probado</th>
              <th className="px-4 py-3 font-semibold">Acción</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-stone-100">
            {items.map((item) => (
              <tr key={item.id}>
                <td className="px-4 py-3"><span className={`rounded-full border px-3 py-1 text-xs font-semibold uppercase ${toneClass(item.status)}`}>{item.status}</span></td>
                <td className="px-4 py-3">{formatDateTime(item.startedAt)}</td>
                <td className="px-4 py-3">{formatDateTime(item.finishedAt)}</td>
                <td className="px-4 py-3">{formatBytes(item.sizeBytes)}</td>
                <td className="px-4 py-3">{item.destination ?? 'Sin datos'}</td>
                <td className="px-4 py-3">{formatDateTime(item.restoreTestedAt)}</td>
                <td className="px-4 py-3">
                  <button type="button" className="rounded-2xl border border-stone-300 px-3 py-2 text-xs font-semibold text-stone-700" onClick={() => void markRestoreTested(item.id)}>
                    Marcar restore probado
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}