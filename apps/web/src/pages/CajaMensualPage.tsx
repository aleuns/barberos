import { useEffect, useState } from 'react';
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { api } from '../lib/api';
import { StatCard } from '../components/StatCard';

export function CajaMensualPage() {
  const today = new Date();
  const [year, setYear] = useState(String(today.getFullYear()));
  const [month, setMonth] = useState(String(today.getMonth() + 1));
  const [data, setData] = useState<any>(null);

  useEffect(() => {
    void api.get('/caja/mensual', { params: { year, month } }).then((response) => setData(response.data));
  }, [year, month]);

  if (!data) return <div className="text-stone-500">Cargando caja mensual...</div>;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
        <div>
          <p className="text-sm uppercase tracking-[0.2em] text-copper">Caja</p>
          <h1 className="font-display text-4xl">Caja mensual</h1>
        </div>
        <div className="flex gap-3">
          <input className="rounded-2xl border border-stone-300 bg-white px-4 py-3" value={month} onChange={(e) => setMonth(e.target.value)} />
          <input className="rounded-2xl border border-stone-300 bg-white px-4 py-3" value={year} onChange={(e) => setYear(e.target.value)} />
        </div>
      </div>
      <div className="grid gap-4 md:grid-cols-3">
        <StatCard label="Ingresos" value={`$ ${data.totalIngresos}`} tone="accent" />
        <StatCard label="Egresos" value={`$ ${data.totalEgresos}`} />
        <StatCard label="Saldo" value={`$ ${data.saldo}`} />
      </div>
      <div className="rounded-3xl border border-stone-200 bg-white p-6 shadow-sm">
        <h2 className="font-display text-2xl">Evolución diaria</h2>
        <div className="mt-4 h-80">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={data.porDia}>
              <CartesianGrid strokeDasharray="3 3" />
              <XAxis dataKey="fecha" />
              <YAxis />
              <Tooltip />
              <Area type="monotone" dataKey="ingresos" fill="#a95d2d" stroke="#a95d2d" />
              <Area type="monotone" dataKey="egresos" fill="#6c7656" stroke="#6c7656" />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </div>
    </div>
  );
}
