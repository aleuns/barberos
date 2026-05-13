import { useEffect, useState } from 'react';
import { Bar, BarChart, CartesianGrid, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis, Cell } from 'recharts';
import { api } from '../lib/api';

const colors = ['#a95d2d', '#6c7656', '#161616', '#d8b26e', '#ab6f48'];

export function ReportesPage() {
  const [ingresosBarbero, setIngresosBarbero] = useState<any[]>([]);
  const [servicios, setServicios] = useState<any[]>([]);
  const [stockBajo, setStockBajo] = useState<any[]>([]);

  useEffect(() => {
    void Promise.all([
      api.get('/reportes/ingresos-por-barbero'),
      api.get('/reportes/servicios-mas-vendidos'),
      api.get('/reportes/stock-bajo'),
    ]).then(([a, b, c]) => {
      setIngresosBarbero(a.data);
      setServicios(b.data);
      setStockBajo(c.data);
    });
  }, []);

  return (
    <div className="space-y-6">
      <div>
        <p className="text-sm uppercase tracking-[0.2em] text-copper">Analítica</p>
        <h1 className="font-display text-4xl">Reportes</h1>
      </div>
      <div className="grid gap-6 xl:grid-cols-2">
        <div className="rounded-3xl border border-stone-200 bg-white p-6 shadow-sm">
          <h2 className="font-display text-2xl">Ingresos por barbero</h2>
          <div className="mt-4 h-80">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={ingresosBarbero}>
                <CartesianGrid strokeDasharray="3 3" />
                <XAxis dataKey="nombre" />
                <YAxis />
                <Tooltip />
                <Bar dataKey="total" fill="#161616" radius={[10, 10, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
        <div className="rounded-3xl border border-stone-200 bg-white p-6 shadow-sm">
          <h2 className="font-display text-2xl">Servicios más vendidos</h2>
          <div className="mt-4 h-80">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie data={servicios} dataKey="cantidad" nameKey="nombre" outerRadius={110}>
                  {servicios.map((_, index) => (
                    <Cell key={index} fill={colors[index % colors.length]} />
                  ))}
                </Pie>
                <Tooltip />
              </PieChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>
      <div className="rounded-3xl border border-stone-200 bg-white p-6 shadow-sm">
        <h2 className="font-display text-2xl">Stock bajo</h2>
        <div className="mt-4 grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {stockBajo.map((item) => (
            <div key={item.id} className="rounded-2xl bg-sand p-4">
              <p className="font-semibold">{item.nombre}</p>
              <p className="text-sm text-stone-600">Stock actual: {item.stockActual}</p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
