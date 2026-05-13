import { useEffect, useState } from 'react';
import { BarChart, Bar, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { StatCard } from '../components/StatCard';
import { api } from '../lib/api';

export function DashboardPage() {
  const [dashboard, setDashboard] = useState<any>(null);
  const [ingresos, setIngresos] = useState<any[]>([]);

  useEffect(() => {
    void Promise.all([api.get('/dashboard'), api.get('/reportes/ingresos-por-dia')]).then(([dash, income]) => {
      setDashboard(dash.data);
      setIngresos(income.data);
    });
  }, []);

  if (!dashboard) {
    return <div className="text-stone-500">Cargando dashboard...</div>;
  }

  return (
    <div className="space-y-6">
      <div>
        <p className="text-sm uppercase tracking-[0.2em] text-copper">Resumen</p>
        <h1 className="font-display text-4xl text-ink">Dashboard</h1>
      </div>
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Caja del día" value={`$ ${dashboard.cajaDelDia}`} tone="accent" />
        <StatCard label="Ingresos del mes" value={`$ ${dashboard.ingresosMes}`} />
        <StatCard label="Egresos del mes" value={`$ ${dashboard.egresosMes}`} />
        <StatCard label="Saldo mensual" value={`$ ${dashboard.saldoMensual}`} />
      </div>
      <div className="grid gap-6 xl:grid-cols-[1.5fr,1fr]">
        <div className="rounded-3xl border border-stone-200 bg-white p-6 shadow-sm">
          <h2 className="font-display text-2xl">Ingresos por día</h2>
          <div className="mt-4 h-80">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={ingresos}>
                <CartesianGrid strokeDasharray="3 3" />
                <XAxis dataKey="fecha" />
                <YAxis />
                <Tooltip />
                <Bar dataKey="total" fill="#a95d2d" radius={[8, 8, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
        <div className="rounded-3xl border border-stone-200 bg-white p-6 shadow-sm">
          <h2 className="font-display text-2xl">Indicadores</h2>
          <div className="mt-4 space-y-4 text-sm text-stone-700">
            <div className="rounded-2xl bg-sand p-4">Turnos de hoy: <strong>{dashboard.turnosHoy}</strong></div>
            <div className="rounded-2xl bg-sand p-4">Turnos pendientes: <strong>{dashboard.turnosPendientes}</strong></div>
            <div className="rounded-2xl bg-sand p-4">Barbero top: <strong>{dashboard.barberoMayorFacturacion?.nombre || 'Sin datos'}</strong></div>
            <div className="rounded-2xl bg-sand p-4">Productos con bajo stock: <strong>{dashboard.productosStockBajo.length}</strong></div>
          </div>
        </div>
      </div>
    </div>
  );
}
