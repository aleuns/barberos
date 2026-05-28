import { useEffect, useState } from 'react';
import { api } from '../lib/api';
import { SystemPageHeader, SystemSectionNav, formatDateTime } from './SystemShared';

type AuditItem = {
  id: string;
  actorUserId: string | null;
  action: string;
  entityType: string;
  entityId: string | null;
  ip: string | null;
  createdAt: string;
};

export function SystemAuditPage() {
  const [items, setItems] = useState<AuditItem[]>([]);

  useEffect(() => {
    void api.get('/system/audit-log').then((response) => {
      setItems(response.data.items ?? []);
    });
  }, []);

  return (
    <div className="space-y-6">
      <SystemPageHeader title="Auditoría técnica" description="Registro técnico de acciones relevantes del sistema y operaciones de Superadmin." />
      <SystemSectionNav section="configuration" />
      <div className="overflow-hidden rounded-3xl border border-stone-200 bg-white shadow-sm">
        <table className="min-w-full divide-y divide-stone-200 text-sm">
          <thead className="bg-stone-50 text-left text-stone-600">
            <tr>
              <th className="px-4 py-3 font-semibold">Fecha</th>
              <th className="px-4 py-3 font-semibold">Acción</th>
              <th className="px-4 py-3 font-semibold">Entidad</th>
              <th className="px-4 py-3 font-semibold">Usuario</th>
              <th className="px-4 py-3 font-semibold">IP</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-stone-100">
            {items.map((item) => (
              <tr key={item.id}>
                <td className="px-4 py-3">{formatDateTime(item.createdAt)}</td>
                <td className="px-4 py-3">{item.action}</td>
                <td className="px-4 py-3">{item.entityType}{item.entityId ? ` #${item.entityId}` : ''}</td>
                <td className="px-4 py-3">{item.actorUserId ?? 'Sistema'}</td>
                <td className="px-4 py-3">{item.ip ?? 'Sin datos'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}