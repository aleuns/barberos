import { useEffect, useState } from 'react';
import { api } from '../lib/api';
import { StatCard } from '../components/StatCard';

export function CajaDiariaPage() {
  const [data, setData] = useState<any>(null);
  const [fecha, setFecha] = useState(new Date().toISOString().slice(0, 10));

  useEffect(() => {
    void api.get('/caja/diaria', { params: { fecha } }).then((response) => setData(response.data));
  }, [fecha]);

  if (!data) return <div className="text-stone-500">Cargando caja diaria...</div>;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
        <div>
          <p className="text-sm uppercase tracking-[0.2em] text-copper">Caja</p>
          <h1 className="font-display text-4xl">Caja diaria</h1>
        </div>
        <input className="rounded-2xl border border-stone-300 bg-white px-4 py-3" type="date" value={fecha} onChange={(e) => setFecha(e.target.value)} />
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
