import { useEffect, useState } from 'react';
import { api } from '../lib/api';
import { SystemPageHeader, SystemSectionNav, formatDateTime, toneClass } from './SystemShared';

type SystemAlert = {
  id: string;
  severity: 'low' | 'medium' | 'high' | 'critical';
  component: string;
  title: string;
  message: string;
  status: 'active' | 'resolved';
  createdAt: string;
};

export function SystemAlertsPage() {
  const [items, setItems] = useState<SystemAlert[]>([]);

  async function load() {
    const response = await api.get('/system/alerts');
    setItems(response.data.items ?? []);
  }

  useEffect(() => {
    void load();
  }, []);

  async function resolveAlert(id: string) {
    await api.patch(`/system/alerts/${id}/resolve`);
    await load();
  }

  return (
    <div className="space-y-6">
      <SystemPageHeader title="Alertas" description="Alertas activas y resueltas del sistema, con resolución manual por Superadmin." />
      <SystemSectionNav section="configuration" />
      <div className="overflow-hidden rounded-3xl border border-stone-200 bg-white shadow-sm">
        <table className="min-w-full divide-y divide-stone-200 text-sm">
          <thead className="bg-stone-50 text-left text-stone-600">
            <tr>
              <th className="px-4 py-3 font-semibold">Severidad</th>
              <th className="px-4 py-3 font-semibold">Componente</th>
              <th className="px-4 py-3 font-semibold">Título</th>
              <th className="px-4 py-3 font-semibold">Estado</th>
              <th className="px-4 py-3 font-semibold">Creada</th>
              <th className="px-4 py-3 font-semibold">Acción</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-stone-100">
            {items.map((item) => (
              <tr key={item.id}>
                <td className="px-4 py-3"><span className={`rounded-full border px-3 py-1 text-xs font-semibold uppercase ${toneClass(item.severity === 'critical' ? 'critical' : item.severity === 'high' ? 'warning' : 'ok')}`}>{item.severity}</span></td>
                <td className="px-4 py-3">{item.component}</td>
                <td className="px-4 py-3"><p className="font-semibold text-stone-900">{item.title}</p><p className="mt-1 text-stone-600">{item.message}</p></td>
                <td className="px-4 py-3">{item.status}</td>
                <td className="px-4 py-3">{formatDateTime(item.createdAt)}</td>
                <td className="px-4 py-3">{item.status === 'active' ? <button type="button" className="rounded-2xl border border-stone-300 px-3 py-2 text-xs font-semibold text-stone-700" onClick={() => void resolveAlert(item.id)}>Marcar resuelta</button> : 'Sin acción'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}