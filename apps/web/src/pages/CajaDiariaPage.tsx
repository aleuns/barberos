import { useEffect, useMemo, useState } from 'react';
import { api } from '../lib/api';
import { StatCard } from '../components/StatCard';
import { useAuth } from '../lib/auth';
import { resolveInsightsRole } from '../lib/insights';

export function CajaDiariaPage() {
  const { barberias, activeBarberiaId, sucursales, activeSucursalId, user } = useAuth();
  const [data, setData] = useState<any>(null);
  const [fecha, setFecha] = useState(new Date().toISOString().slice(0, 10));
  const [scope, setScope] = useState<'active' | 'account'>('active');
  const role = useMemo(() => resolveInsightsRole({ platformRole: user?.platformRole, barberias, activeBarberiaId }), [activeBarberiaId, barberias, user?.platformRole]);
  const canUseAccountScope = role === 'OWNER' || role === 'SUPERADMIN';
  const activeBranch = useMemo(
    () => sucursales.find((item) => item.id === activeSucursalId) ?? sucursales[0] ?? null,
    [activeSucursalId, sucursales],
  );

  useEffect(() => {
    if (!canUseAccountScope && scope !== 'active') {
      setScope('active');
    }
  }, [canUseAccountScope, scope]);

  useEffect(() => {
    void api.get('/caja/diaria', { params: { fecha, scope } }).then((response) => setData(response.data));
  }, [activeSucursalId, fecha, scope]);

  if (!data) return <div className="text-stone-500">Cargando caja diaria...</div>;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
        <div>
          <p className="text-sm uppercase tracking-[0.2em] text-copper">Caja</p>
          <h1 className="font-display text-4xl">Caja diaria</h1>
          <p className="mt-2 text-sm text-stone-600">
            {scope === 'account'
              ? 'Vista consolidada de toda la cuenta.'
              : activeBranch
                ? `Vista operativa de ${activeBranch.nombre}.`
                : 'Vista operativa de la sucursal activa.'}
          </p>
        </div>
        <div className="flex flex-col gap-3 sm:flex-row">
          {canUseAccountScope ? (
            <select className="rounded-2xl border border-stone-300 bg-white px-4 py-3" value={scope} onChange={(e) => setScope(e.target.value as 'active' | 'account')}>
              <option value="active">Sucursal activa</option>
              <option value="account">Toda la cuenta</option>
            </select>
          ) : null}
          <input className="rounded-2xl border border-stone-300 bg-white px-4 py-3" type="date" value={fecha} onChange={(e) => setFecha(e.target.value)} />
        </div>
      </div>
      <div className="grid gap-4 md:grid-cols-3">
        <StatCard label="Ingresos" value={`$ ${data.totalIngresos}`} tone="accent" />
        <StatCard label="Egresos" value={`$ ${data.totalEgresos}`} />
        <StatCard label="Saldo" value={`$ ${data.saldo}`} />
      </div>
      <div className="rounded-3xl border border-stone-200 bg-white p-6 shadow-sm">
        <h2 className="font-display text-2xl">Movimientos</h2>
        <div className="mt-4 space-y-2 text-sm">
          {data.movimientos.map((item: any) => (
            <div key={item.id} className="flex items-center justify-between rounded-2xl border border-stone-100 px-4 py-3">
              <span>{item.descripcion}</span>
              <span>{item.tipo} · $ {item.importe}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
