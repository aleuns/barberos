import { FormEvent, useEffect, useState } from 'react';
import { api } from '../lib/api';

export function VentasPage() {
  const [ventas, setVentas] = useState<any[]>([]);
  const [productos, setProductos] = useState<any[]>([]);
  const [productoId, setProductoId] = useState('');
  const [cantidad, setCantidad] = useState(1);

  async function load() {
    const [ventasRes, productosRes] = await Promise.all([api.get('/ventas'), api.get('/productos')]);
    setVentas(ventasRes.data);
    setProductos(productosRes.data);
  }

  useEffect(() => {
    void load();
  }, []);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    const producto = productos.find((item) => item.id === productoId);
    if (!producto) return;
    await api.post('/ventas', {
      fecha: new Date().toISOString(),
      total: producto.precioVenta * cantidad,
      medioPago: 'EFECTIVO',
      estado: 'CONFIRMADA',
      items: [
        {
          tipoItem: 'PRODUCTO',
          productoId: producto.id,
          descripcion: producto.nombre,
          cantidad,
          precioUnitario: producto.precioVenta,
          subtotal: producto.precioVenta * cantidad,
        },
      ],
    });
    setProductoId('');
    setCantidad(1);
    await load();
  }

  async function anular(id: string) {
    await api.put(`/ventas/${id}/anular`);
    await load();
  }

  return (
    <div className="space-y-6">
      <div>
        <p className="text-sm uppercase tracking-[0.2em] text-copper">Ventas</p>
        <h1 className="font-display text-4xl">Ventas de productos</h1>
      </div>
      <div className="grid gap-6 xl:grid-cols-[360px,1fr]">
        <form onSubmit={handleSubmit} className="rounded-3xl border border-stone-200 bg-white p-6 shadow-sm">
          <h2 className="font-display text-2xl">Nueva venta</h2>
          <div className="mt-4 space-y-3">
            <select className="w-full rounded-2xl border border-stone-300 px-4 py-3" value={productoId} onChange={(e) => setProductoId(e.target.value)}>
              <option value="">Producto</option>
              {productos.map((item) => <option key={item.id} value={item.id}>{item.nombre} · Stock {item.stockActual}</option>)}
            </select>
            <input className="w-full rounded-2xl border border-stone-300 px-4 py-3" type="number" min={1} value={cantidad} onChange={(e) => setCantidad(Number(e.target.value))} />
          </div>
          <button className="mt-4 rounded-2xl bg-ink px-4 py-3 text-sm font-semibold text-white">Registrar venta</button>
        </form>
        <div className="rounded-3xl border border-stone-200 bg-white p-6 shadow-sm">
          <h2 className="font-display text-2xl">Historial</h2>
          <div className="mt-4 space-y-3">
            {ventas.map((venta) => (
              <div key={venta.id} className="flex flex-col gap-3 rounded-2xl border border-stone-200 p-4 md:flex-row md:items-center md:justify-between">
                <div>
                  <p className="font-semibold">Venta {new Date(venta.fecha).toLocaleString()}</p>
                  <p className="text-sm text-stone-600">Total: $ {venta.total} · Estado: {venta.estado}</p>
                </div>
                {venta.estado !== 'ANULADA' ? <button className="rounded-full bg-red-600 px-3 py-1 text-xs text-white" onClick={() => void anular(venta.id)}>Anular</button> : null}
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
