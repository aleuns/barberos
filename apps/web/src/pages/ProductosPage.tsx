import { FormEvent, useEffect, useMemo, useState } from 'react';
import { api } from '../lib/api';

type Provider = {
  id: string;
  nombre: string;
};

type Product = {
  id: string;
  nombre: string;
  marca?: string | null;
  categoria: string;
  tipoInventario: string;
  proveedorPrincipal?: Provider | null;
  precioCompra: number;
  precioVenta: number;
  stockActual: number;
  stockMinimo: number;
  stockMaximo?: number | null;
  permiteVenta: boolean;
  controlaStock: boolean;
  activo: boolean;
};

type Movement = {
  id: string;
  tipoMovimiento: string;
  origen: string;
  cantidad: number;
  stockAnterior: number;
  stockNuevo: number;
  observacion?: string | null;
  createdAt: string;
};

type ProductForm = {
  id?: string;
  nombre: string;
  marca: string;
  descripcion: string;
  categoria: string;
  tipoInventario: string;
  proveedorPrincipalId: string;
  codigoInterno: string;
  codigoBarras: string;
  unidadMedida: string;
  precioCompra: string;
  precioVenta: string;
  stockInicial: string;
  stockMinimo: string;
  stockMaximo: string;
  ubicacion: string;
  fechaVencimiento: string;
  activo: boolean;
  permiteVenta: boolean;
  controlaStock: boolean;
  esConsumoInterno: boolean;
  observaciones: string;
};

const emptyForm: ProductForm = {
  nombre: '',
  marca: '',
  descripcion: '',
  categoria: '',
  tipoInventario: 'RETAIL',
  proveedorPrincipalId: '',
  codigoInterno: '',
  codigoBarras: '',
  unidadMedida: 'UNIDAD',
  precioCompra: '0',
  precioVenta: '0',
  stockInicial: '0',
  stockMinimo: '0',
  stockMaximo: '',
  ubicacion: '',
  fechaVencimiento: '',
  activo: true,
  permiteVenta: true,
  controlaStock: true,
  esConsumoInterno: false,
  observaciones: '',
};

export function ProductosPage() {
  const [products, setProducts] = useState<Product[]>([]);
  const [providers, setProviders] = useState<Provider[]>([]);
  const [movements, setMovements] = useState<Movement[]>([]);
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);
  const [form, setForm] = useState<ProductForm>(emptyForm);
  const [filters, setFilters] = useState({ search: '', tipoInventario: '', proveedorId: '', stockBajo: false });
  const [adjustment, setAdjustment] = useState({ cantidad: '1', tipoMovimiento: 'AJUSTE_NEGATIVO', observacion: '' });
  const [loading, setLoading] = useState(false);

  const lowStockCount = useMemo(
    () => products.filter((product) => product.controlaStock && product.stockActual <= product.stockMinimo).length,
    [products],
  );

  async function load() {
    setLoading(true);
    const [productsRes, providersRes] = await Promise.all([
      api.get('/productos', {
        params: {
          search: filters.search || undefined,
          tipoInventario: filters.tipoInventario || undefined,
          proveedorId: filters.proveedorId || undefined,
          stockBajo: filters.stockBajo || undefined,
        },
      }),
      api.get('/proveedores'),
    ]);

    setProducts(productsRes.data);
    setProviders(providersRes.data);
    setLoading(false);
  }

  useEffect(() => {
    void load();
  }, [filters.search, filters.tipoInventario, filters.proveedorId, filters.stockBajo]);

  async function loadMovements(productId: string) {
    const { data } = await api.get(`/productos/${productId}/movimientos`);
    setMovements(data);
  }

  function editProduct(product: Product) {
    setSelectedProduct(product);
    setForm({
      id: product.id,
      nombre: product.nombre,
      marca: product.marca || '',
      descripcion: '',
      categoria: product.categoria,
      tipoInventario: product.tipoInventario,
      proveedorPrincipalId: product.proveedorPrincipal?.id || '',
      codigoInterno: '',
      codigoBarras: '',
      unidadMedida: 'UNIDAD',
      precioCompra: String(product.precioCompra),
      precioVenta: String(product.precioVenta),
      stockInicial: '0',
      stockMinimo: String(product.stockMinimo),
      stockMaximo: product.stockMaximo ? String(product.stockMaximo) : '',
      ubicacion: '',
      fechaVencimiento: '',
      activo: product.activo,
      permiteVenta: product.permiteVenta,
      controlaStock: product.controlaStock,
      esConsumoInterno: product.tipoInventario === 'CONSUMO_INTERNO',
      observaciones: '',
    });
    void loadMovements(product.id);
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    const payload = {
      nombre: form.nombre,
      marca: form.marca || null,
      descripcion: form.descripcion || null,
      categoria: form.categoria,
      tipoInventario: form.tipoInventario,
      proveedorPrincipalId: form.proveedorPrincipalId || null,
      codigoInterno: form.codigoInterno || null,
      codigoBarras: form.codigoBarras || null,
      unidadMedida: form.unidadMedida,
      precioCompra: Number(form.precioCompra || 0),
      precioVenta: Number(form.precioVenta || 0),
      stockInicial: Number(form.stockInicial || 0),
      stockMinimo: Number(form.stockMinimo || 0),
      stockMaximo: form.stockMaximo ? Number(form.stockMaximo) : null,
      ubicacion: form.ubicacion || null,
      fechaVencimiento: form.fechaVencimiento || null,
      activo: form.activo,
      permiteVenta: form.permiteVenta,
      controlaStock: form.controlaStock,
      esConsumoInterno: form.esConsumoInterno,
      observaciones: form.observaciones || null,
    };

    if (form.id) {
      await api.patch(`/productos/${form.id}`, payload);
    } else {
      await api.post('/productos', payload);
    }

    setSelectedProduct(null);
    setForm(emptyForm);
    setMovements([]);
    await load();
  }

  async function handleAdjustment(event: FormEvent) {
    event.preventDefault();
    if (!selectedProduct) return;
    await api.post('/inventario/ajustes', {
      productoId: selectedProduct.id,
      cantidad: Number(adjustment.cantidad || 0),
      tipoMovimiento: adjustment.tipoMovimiento,
      observacion: adjustment.observacion,
    });
    setAdjustment({ cantidad: '1', tipoMovimiento: 'AJUSTE_NEGATIVO', observacion: '' });
    await Promise.all([load(), loadMovements(selectedProduct.id)]);
  }

  async function deactivateProduct(id: string) {
    await api.delete(`/productos/${id}`);
    if (selectedProduct?.id === id) {
      setSelectedProduct(null);
      setForm(emptyForm);
      setMovements([]);
    }
    await load();
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <p className="text-sm uppercase tracking-[0.2em] text-copper">Inventario</p>
          <h1 className="font-display text-4xl text-ink">Productos</h1>
          <p className="mt-2 text-sm text-stone-600">{products.length} productos activos · {lowStockCount} con stock bajo</p>
        </div>
        <div className="grid gap-3 md:grid-cols-4">
          <input className="rounded-2xl border border-stone-300 bg-white px-4 py-3" placeholder="Buscar" value={filters.search} onChange={(event) => setFilters((current) => ({ ...current, search: event.target.value }))} />
          <select className="rounded-2xl border border-stone-300 bg-white px-4 py-3" value={filters.tipoInventario} onChange={(event) => setFilters((current) => ({ ...current, tipoInventario: event.target.value }))}>
            <option value="">Todos los tipos</option>
            <option value="RETAIL">Retail</option>
            <option value="CONSUMO_INTERNO">Consumo interno</option>
            <option value="HERRAMIENTA_EQUIPO">Herramienta / equipo</option>
            <option value="SUMINISTRO">Suministro</option>
          </select>
          <select className="rounded-2xl border border-stone-300 bg-white px-4 py-3" value={filters.proveedorId} onChange={(event) => setFilters((current) => ({ ...current, proveedorId: event.target.value }))}>
            <option value="">Todos los proveedores</option>
            {providers.map((provider) => <option key={provider.id} value={provider.id}>{provider.nombre}</option>)}
          </select>
          <label className="flex items-center gap-2 rounded-2xl border border-stone-300 bg-white px-4 py-3 text-sm text-stone-700">
            <input type="checkbox" checked={filters.stockBajo} onChange={(event) => setFilters((current) => ({ ...current, stockBajo: event.target.checked }))} />
            Solo stock bajo
          </label>
        </div>
      </div>

      <div className="grid gap-6 xl:grid-cols-[420px,1fr]">
        <form onSubmit={handleSubmit} className="rounded-3xl border border-stone-200 bg-white p-6 shadow-sm">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-2xl text-ink">{selectedProduct ? 'Editar producto' : 'Nuevo producto'}</h2>
            {selectedProduct ? <button type="button" className="text-sm text-stone-500" onClick={() => { setSelectedProduct(null); setForm(emptyForm); setMovements([]); }}>Limpiar</button> : null}
          </div>
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <input required className="rounded-2xl border border-stone-300 px-4 py-3 sm:col-span-2" placeholder="Nombre" value={form.nombre} onChange={(event) => setForm((current) => ({ ...current, nombre: event.target.value }))} />
            <input className="rounded-2xl border border-stone-300 px-4 py-3" placeholder="Marca" value={form.marca} onChange={(event) => setForm((current) => ({ ...current, marca: event.target.value }))} />
            <input required className="rounded-2xl border border-stone-300 px-4 py-3" placeholder="Categoría" value={form.categoria} onChange={(event) => setForm((current) => ({ ...current, categoria: event.target.value }))} />
            <select className="rounded-2xl border border-stone-300 px-4 py-3" value={form.tipoInventario} onChange={(event) => setForm((current) => ({ ...current, tipoInventario: event.target.value }))}>
              <option value="RETAIL">Retail</option>
              <option value="CONSUMO_INTERNO">Consumo interno</option>
              <option value="HERRAMIENTA_EQUIPO">Herramienta / equipo</option>
              <option value="SUMINISTRO">Suministro</option>
            </select>
            <select className="rounded-2xl border border-stone-300 px-4 py-3" value={form.proveedorPrincipalId} onChange={(event) => setForm((current) => ({ ...current, proveedorPrincipalId: event.target.value }))}>
              <option value="">Proveedor principal</option>
              {providers.map((provider) => <option key={provider.id} value={provider.id}>{provider.nombre}</option>)}
            </select>
            <input type="number" min={0} className="rounded-2xl border border-stone-300 px-4 py-3" placeholder="Precio compra" value={form.precioCompra} onChange={(event) => setForm((current) => ({ ...current, precioCompra: event.target.value }))} />
            <input type="number" min={0} className="rounded-2xl border border-stone-300 px-4 py-3" placeholder="Precio venta" value={form.precioVenta} onChange={(event) => setForm((current) => ({ ...current, precioVenta: event.target.value }))} />
            <input type="number" min={0} className="rounded-2xl border border-stone-300 px-4 py-3" placeholder="Stock inicial" value={form.stockInicial} onChange={(event) => setForm((current) => ({ ...current, stockInicial: event.target.value }))} disabled={Boolean(form.id)} />
            <input type="number" min={0} className="rounded-2xl border border-stone-300 px-4 py-3" placeholder="Stock mínimo" value={form.stockMinimo} onChange={(event) => setForm((current) => ({ ...current, stockMinimo: event.target.value }))} />
            <input type="number" min={0} className="rounded-2xl border border-stone-300 px-4 py-3" placeholder="Stock máximo" value={form.stockMaximo} onChange={(event) => setForm((current) => ({ ...current, stockMaximo: event.target.value }))} />
            <input className="rounded-2xl border border-stone-300 px-4 py-3" placeholder="Ubicación" value={form.ubicacion} onChange={(event) => setForm((current) => ({ ...current, ubicacion: event.target.value }))} />
            <textarea className="min-h-24 rounded-2xl border border-stone-300 px-4 py-3 sm:col-span-2" placeholder="Observaciones" value={form.observaciones} onChange={(event) => setForm((current) => ({ ...current, observaciones: event.target.value }))} />
            <label className="flex items-center gap-2 text-sm text-stone-700"><input type="checkbox" checked={form.permiteVenta} onChange={(event) => setForm((current) => ({ ...current, permiteVenta: event.target.checked }))} />Permite venta</label>
            <label className="flex items-center gap-2 text-sm text-stone-700"><input type="checkbox" checked={form.controlaStock} onChange={(event) => setForm((current) => ({ ...current, controlaStock: event.target.checked }))} />Controla stock</label>
            <label className="flex items-center gap-2 text-sm text-stone-700"><input type="checkbox" checked={form.esConsumoInterno} onChange={(event) => setForm((current) => ({ ...current, esConsumoInterno: event.target.checked }))} />Es consumo interno</label>
            <label className="flex items-center gap-2 text-sm text-stone-700"><input type="checkbox" checked={form.activo} onChange={(event) => setForm((current) => ({ ...current, activo: event.target.checked }))} />Activo</label>
          </div>
          <button className="mt-4 rounded-2xl bg-ink px-4 py-3 text-sm font-semibold text-white">{selectedProduct ? 'Guardar cambios' : 'Crear producto'}</button>
        </form>

        <div className="space-y-6">
          <div className="rounded-3xl border border-stone-200 bg-white p-6 shadow-sm">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="font-display text-2xl text-ink">Inventario activo</h2>
              {loading ? <span className="text-sm text-stone-500">Cargando...</span> : null}
            </div>
            <div className="overflow-auto">
              <table className="min-w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-stone-200 text-stone-500">
                    <th className="px-3 py-3 font-medium">Producto</th>
                    <th className="px-3 py-3 font-medium">Tipo</th>
                    <th className="px-3 py-3 font-medium">Proveedor</th>
                    <th className="px-3 py-3 font-medium">Stock</th>
                    <th className="px-3 py-3 font-medium">Compra</th>
                    <th className="px-3 py-3 font-medium">Venta</th>
                    <th className="px-3 py-3 font-medium">Acciones</th>
                  </tr>
                </thead>
                <tbody>
                  {products.map((product) => {
                    const lowStock = product.controlaStock && product.stockActual <= product.stockMinimo;
                    return (
                      <tr key={product.id} className="border-b border-stone-100 align-top">
                        <td className="px-3 py-3">
                          <p className="font-semibold text-ink">{product.nombre}</p>
                          <p className="text-xs text-stone-500">{product.marca || 'Sin marca'} · {product.categoria}</p>
                        </td>
                        <td className="px-3 py-3">{product.tipoInventario}</td>
                        <td className="px-3 py-3">{product.proveedorPrincipal?.nombre || 'Sin proveedor'}</td>
                        <td className="px-3 py-3">
                          <span className={`rounded-full px-3 py-1 text-xs font-semibold ${lowStock ? 'bg-red-100 text-red-700' : 'bg-emerald-100 text-emerald-700'}`}>
                            {product.stockActual} / min {product.stockMinimo}
                          </span>
                        </td>
                        <td className="px-3 py-3">$ {product.precioCompra}</td>
                        <td className="px-3 py-3">$ {product.precioVenta}</td>
                        <td className="px-3 py-3">
                          <div className="flex flex-wrap gap-2">
                            <button className="rounded-full bg-ink px-3 py-1 text-xs text-white" onClick={() => editProduct(product)}>Editar</button>
                            <button className="rounded-full bg-sand px-3 py-1 text-xs text-ink" onClick={() => { setSelectedProduct(product); void loadMovements(product.id); }}>Movimientos</button>
                            <button className="rounded-full bg-red-600 px-3 py-1 text-xs text-white" onClick={() => void deactivateProduct(product.id)}>Desactivar</button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          <div className="grid gap-6 xl:grid-cols-[320px,1fr]">
            <form onSubmit={handleAdjustment} className="rounded-3xl border border-stone-200 bg-white p-6 shadow-sm">
              <h2 className="font-display text-2xl text-ink">Ajuste de stock</h2>
              <p className="mt-2 text-sm text-stone-600">{selectedProduct ? `Producto seleccionado: ${selectedProduct.nombre}` : 'Elegí un producto para ajustar inventario.'}</p>
              <div className="mt-4 space-y-3">
                <input type="number" min={1} className="w-full rounded-2xl border border-stone-300 px-4 py-3" value={adjustment.cantidad} onChange={(event) => setAdjustment((current) => ({ ...current, cantidad: event.target.value }))} />
                <select className="w-full rounded-2xl border border-stone-300 px-4 py-3" value={adjustment.tipoMovimiento} onChange={(event) => setAdjustment((current) => ({ ...current, tipoMovimiento: event.target.value }))}>
                  <option value="AJUSTE_NEGATIVO">Ajuste negativo</option>
                  <option value="AJUSTE_POSITIVO">Ajuste positivo</option>
                </select>
                <textarea className="min-h-24 w-full rounded-2xl border border-stone-300 px-4 py-3" placeholder="Observación obligatoria" value={adjustment.observacion} onChange={(event) => setAdjustment((current) => ({ ...current, observacion: event.target.value }))} />
              </div>
              <button className="mt-4 rounded-2xl bg-copper px-4 py-3 text-sm font-semibold text-white disabled:opacity-50" disabled={!selectedProduct || !adjustment.observacion}>Registrar ajuste</button>
            </form>

            <div className="rounded-3xl border border-stone-200 bg-white p-6 shadow-sm">
              <h2 className="font-display text-2xl text-ink">Historial de movimientos</h2>
              <div className="mt-4 space-y-3">
                {movements.length ? movements.map((movement) => (
                  <div key={movement.id} className="rounded-2xl border border-stone-200 p-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <p className="font-semibold text-ink">{movement.tipoMovimiento} · {movement.origen}</p>
                      <p className="text-xs text-stone-500">{new Date(movement.createdAt).toLocaleString()}</p>
                    </div>
                    <p className="mt-2 text-sm text-stone-600">Cantidad: {movement.cantidad} · Stock {movement.stockAnterior} → {movement.stockNuevo}</p>
                    {movement.observacion ? <p className="mt-1 text-sm text-stone-500">{movement.observacion}</p> : null}
                  </div>
                )) : <p className="text-sm text-stone-500">Seleccioná un producto para ver su trazabilidad.</p>}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
