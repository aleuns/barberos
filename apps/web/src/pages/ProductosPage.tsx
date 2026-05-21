import { FormEvent, useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { api } from '../lib/api';
import { humanizeApiError } from '../lib/humanizeApiError';
import { DataGrid, type DataGridColumn, type DataGridFilterDefinition, type DataGridRowAction, type DataGridSortState, type DataGridToolbarAction } from '../shared/components/DataGrid';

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

function currency(value: number) {
  return new Intl.NumberFormat('es-AR', { style: 'currency', currency: 'ARS', maximumFractionDigits: 0 }).format(value);
}

export function ProductosPage() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const [products, setProducts] = useState<Product[]>([]);
  const [providers, setProviders] = useState<Provider[]>([]);
  const [form, setForm] = useState<ProductForm>(emptyForm);
  const [filters, setFilters] = useState(() => ({
    search: searchParams.get('search') ?? '',
    tipoInventario: searchParams.get('tipoInventario') ?? '',
    proveedorId: searchParams.get('proveedorId') ?? '',
    stockBajo: searchParams.get('stockBajo') === 'true',
  }));
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [productSort, setProductSort] = useState<DataGridSortState>({ columnId: 'nombre', direction: 'asc' });
  const [productPage, setProductPage] = useState(1);
  const [productPageSize, setProductPageSize] = useState(10);
  const [formVisible, setFormVisible] = useState(false);

  function buildProductParams(nextFilters: typeof filters, options?: { productId?: string | null }) {
    const params = new URLSearchParams();
    if (nextFilters.search.trim()) {
      params.set('search', nextFilters.search.trim());
    }
    if (nextFilters.tipoInventario) {
      params.set('tipoInventario', nextFilters.tipoInventario);
    }
    if (nextFilters.proveedorId) {
      params.set('proveedorId', nextFilters.proveedorId);
    }
    if (nextFilters.stockBajo) {
      params.set('stockBajo', 'true');
    }
    if (options?.productId) {
      params.set('productoId', options.productId);
    }
    return params;
  }

  function updateFilters(updater: (current: typeof filters) => typeof filters) {
    setFilters((current) => {
      const next = updater(current);
      const productId = searchParams.get('productoId');
      setSearchParams(buildProductParams(next, { productId }), { replace: true });
      return next;
    });
  }

  const lowStockCount = useMemo(
    () => products.filter((product) => product.controlaStock && product.stockActual <= product.stockMinimo).length,
    [products],
  );
  const sortedProducts = useMemo(() => {
    const sorted = [...products];
    sorted.sort((left, right) => {
      if (!productSort) {
        return 0;
      }
      const factor = productSort.direction === 'asc' ? 1 : -1;
      if (productSort.columnId === 'nombre') {
        return left.nombre.localeCompare(right.nombre) * factor;
      }
      if (productSort.columnId === 'stock') {
        return (left.stockActual - right.stockActual) * factor;
      }
      if (productSort.columnId === 'venta') {
        return (left.precioVenta - right.precioVenta) * factor;
      }
      return 0;
    });
    return sorted;
  }, [productSort, products]);
  const paginatedProducts = useMemo(() => {
    const startIndex = (productPage - 1) * productPageSize;
    return sortedProducts.slice(startIndex, startIndex + productPageSize);
  }, [productPage, productPageSize, sortedProducts]);
  const productColumns = useMemo<DataGridColumn<Product>[]>(() => [
    {
      id: 'nombre',
      header: 'Producto',
      sortable: true,
      render: (product) => (
        <div>
          <div className="font-semibold text-ink">{product.nombre}</div>
          <div className="text-xs text-stone-500">{product.marca || 'Sin marca'} · {product.categoria}</div>
        </div>
      ),
    },
    { id: 'tipo', header: 'Tipo', render: (product) => product.tipoInventario, hiddenOnMobile: true, width: '160px' },
    { id: 'proveedor', header: 'Proveedor', render: (product) => product.proveedorPrincipal?.nombre || 'Sin proveedor', hiddenOnMobile: true },
    {
      id: 'stock',
      header: 'Stock',
      sortable: true,
      render: (product) => {
        const lowStock = product.controlaStock && product.stockActual <= product.stockMinimo;
        return <span className={`rounded-full px-3 py-1 text-xs font-semibold ${lowStock ? 'bg-red-100 text-red-700' : 'bg-emerald-100 text-emerald-700'}`}>{product.stockActual} / min {product.stockMinimo}</span>;
      },
      width: '170px',
    },
    { id: 'compra', header: 'Compra', align: 'right', render: (product) => currency(product.precioCompra), width: '130px', hiddenOnMobile: true },
    { id: 'venta', header: 'Venta', sortable: true, align: 'right', render: (product) => currency(product.precioVenta), width: '130px' },
  ], []);
  const productActions = useMemo<DataGridRowAction<Product>[]>(() => [
    { id: 'editar', label: 'Editar', onClick: (product) => { setFormVisible(true); editProduct(product); }, variant: 'primary' },
    {
      id: 'inventario',
      label: 'Inventario',
      onClick: (product) => navigate(`/app/inventario?${buildProductParams(filters, { productId: product.id }).toString()}`),
      variant: 'secondary',
    },
    { id: 'desactivar', label: 'Desactivar', onClick: (product) => void deactivateProduct(product.id), variant: 'danger' },
  ], [filters, navigate]);
  const productToolbarActions = useMemo<DataGridToolbarAction[]>(() => [
    {
      id: 'nuevo-producto',
      label: 'Nuevo producto',
      onClick: () => {
        setForm(emptyForm);
        setFormVisible(true);
      },
      variant: 'primary',
    },
  ], []);
  const productGridFilters = useMemo<DataGridFilterDefinition[]>(() => [
    {
      id: 'tipoInventario',
      label: 'Tipo',
      type: 'select',
      value: filters.tipoInventario,
      onChange: (value) => updateFilters((current) => ({ ...current, tipoInventario: String(value) })),
      options: [
        { value: '', label: 'Todos los tipos' },
        { value: 'RETAIL', label: 'Retail' },
        { value: 'CONSUMO_INTERNO', label: 'Consumo interno' },
        { value: 'HERRAMIENTA_EQUIPO', label: 'Herramienta / equipo' },
        { value: 'SUMINISTRO', label: 'Suministro' },
      ],
    },
    {
      id: 'proveedorId',
      label: 'Proveedor',
      type: 'select',
      value: filters.proveedorId,
      onChange: (value) => updateFilters((current) => ({ ...current, proveedorId: String(value) })),
      options: [
        { value: '', label: 'Todos los proveedores' },
        ...providers.map((provider) => ({ value: provider.id, label: provider.nombre })),
      ],
    },
    {
      id: 'stockBajo',
      label: 'Solo stock bajo',
      type: 'boolean',
      value: filters.stockBajo,
      onChange: (value) => updateFilters((current) => ({ ...current, stockBajo: Boolean(value) })),
    },
  ], [filters.proveedorId, filters.stockBajo, filters.tipoInventario, providers]);

  async function load() {
    setLoading(true);
    try {
      setError(null);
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
    } catch (loadError) {
      setError(humanizeApiError(loadError, { fallback: 'No pudimos cargar los productos.' }));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
  }, [filters.search, filters.tipoInventario, filters.proveedorId, filters.stockBajo]);

  useEffect(() => {
    setProductPage(1);
  }, [filters.proveedorId, filters.search, filters.stockBajo, filters.tipoInventario, productPageSize]);

  function editProduct(product: Product) {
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
  }

  function closeForm() {
    setForm(emptyForm);
    setFormVisible(false);
    setSearchParams(buildProductParams(filters), { replace: true });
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

    setForm(emptyForm);
    setFormVisible(false);
    await load();
  }

  async function deactivateProduct(id: string) {
    try {
      setError(null);
      await api.delete(`/productos/${id}`);
      if (form.id === id) {
        setForm(emptyForm);
        setFormVisible(false);
      }
      await load();
    } catch (deleteError) {
      setError(humanizeApiError(deleteError, { fallback: 'No pudimos desactivar el producto.' }));
    }
  }

  useEffect(() => {
    const productId = searchParams.get('productoId');
    if (!productId) {
      return;
    }

    const matched = products.find((product) => product.id === productId);
    if (matched) {
      editProduct(matched);
      setFormVisible(true);
    }
  }, [products, searchParams]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <p className="text-sm uppercase tracking-[0.2em] text-copper">Inventario</p>
          <h1 className="font-display text-4xl text-ink">Productos</h1>
          <p className="mt-2 text-sm text-stone-600">{products.length} productos activos · {lowStockCount} con stock bajo en el inventario operativo</p>
        </div>
      </div>

      {error ? <div className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div> : null}

      {formVisible ? (
        <form onSubmit={handleSubmit} className="rounded-3xl border border-stone-200 bg-white p-6 shadow-sm">
          <div className="flex items-center justify-between">
              <h2 className="font-display text-2xl text-ink">{form.id ? 'Editar producto' : 'Nuevo producto'}</h2>
              <button type="button" className="rounded-2xl border border-stone-300 px-4 py-3 text-sm font-semibold text-stone-700" onClick={closeForm}>
                Volver a productos
              </button>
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
            <div className="mt-4 flex flex-wrap gap-2">
              <button className="rounded-2xl bg-ink px-4 py-3 text-sm font-semibold text-white">{form.id ? 'Guardar cambios' : 'Crear producto'}</button>
              <button type="button" className="rounded-2xl border border-stone-300 px-4 py-3 text-sm font-semibold text-stone-700" onClick={closeForm}>
                Cancelar
              </button>
            </div>
        </form>
      ) : (
        <div className="rounded-3xl border border-stone-200 bg-white p-6 shadow-sm">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h2 className="font-display text-2xl text-ink">Padrón de productos</h2>
              <p className="mt-1 text-sm text-stone-500">El stock y los movimientos operativos viven ahora en la vista de inventario.</p>
            </div>
            {loading ? <span className="text-sm text-stone-500">Cargando...</span> : null}
          </div>
          <DataGrid
            rows={paginatedProducts}
            columns={productColumns}
            getRowId={(product) => product.id}
            loading={loading}
            emptyTitle="No hay productos para mostrar."
            emptyDescription="Probá registrando productos o cambiando los filtros actuales."
            noResultsTitle="No encontramos productos con esos filtros."
            noResultsDescription="Probá ajustando la búsqueda, el tipo o el proveedor seleccionado."
            searchValue={filters.search}
            searchPlaceholder="Buscar por nombre, marca o categoría"
            onSearchChange={(value) => updateFilters((current) => ({ ...current, search: value }))}
            filters={productGridFilters}
            toolbarActions={productToolbarActions}
            rowActions={productActions}
            sort={productSort}
            onSortChange={setProductSort}
            pagination={{
              page: productPage,
              pageSize: productPageSize,
              total: sortedProducts.length,
              pageSizeOptions: [10, 25, 50],
              onPageChange: setProductPage,
              onPageSizeChange: setProductPageSize,
            }}
            hasActiveFilters={Boolean(filters.search.trim()) || Boolean(filters.tipoInventario) || Boolean(filters.proveedorId) || filters.stockBajo}
            mobileCardTitle={(product) => product.nombre}
            mobileCardDescription={(product) => `${product.tipoInventario} · ${currency(product.precioVenta)}`}
          />
        </div>
      )}
    </div>
  );
}
