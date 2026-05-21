import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { api } from '../lib/api';
import { humanizeApiError } from '../lib/humanizeApiError';
import { DataGrid, type DataGridColumn, type DataGridFilterDefinition, type DataGridRowAction, type DataGridSortState } from '../shared/components/DataGrid';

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
  controlaStock: boolean;
  activo: boolean;
};

type InventoryMovement = {
  id: string;
  tipoMovimiento: string;
  origen: string;
  cantidad: number;
  stockAnterior: number;
  stockNuevo: number;
  observacion?: string | null;
  createdAt: string;
  producto: {
    id: string;
    nombre: string;
  };
  usuario?: {
    id: string;
    nombre: string;
    apellido: string;
  } | null;
};

function currency(value: number) {
  return new Intl.NumberFormat('es-AR', { style: 'currency', currency: 'ARS', maximumFractionDigits: 0 }).format(value);
}

export function InventarioPage() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const [products, setProducts] = useState<Product[]>([]);
  const [providers, setProviders] = useState<Provider[]>([]);
  const [movements, setMovements] = useState<InventoryMovement[]>([]);
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);
  const [filters, setFilters] = useState(() => ({
    search: searchParams.get('search') ?? '',
    tipoInventario: searchParams.get('tipoInventario') ?? '',
    proveedorId: searchParams.get('proveedorId') ?? '',
    stockBajo: searchParams.get('stockBajo') === 'true',
  }));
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

  const [movementSearch, setMovementSearch] = useState('');
  const [adjustment, setAdjustment] = useState({ cantidad: '1', tipoMovimiento: 'AJUSTE_NEGATIVO', observacion: '' });
  const [loadingProducts, setLoadingProducts] = useState(false);
  const [loadingMovements, setLoadingMovements] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [productSort, setProductSort] = useState<DataGridSortState>({ columnId: 'nombre', direction: 'asc' });
  const [productPage, setProductPage] = useState(1);
  const [productPageSize, setProductPageSize] = useState(10);
  const [movementSort, setMovementSort] = useState<DataGridSortState>({ columnId: 'fecha', direction: 'desc' });
  const [movementPage, setMovementPage] = useState(1);
  const [movementPageSize, setMovementPageSize] = useState(10);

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
  const sortedMovements = useMemo(() => {
    const sorted = [...movements];
    sorted.sort((left, right) => {
      if (!movementSort) {
        return 0;
      }
      const factor = movementSort.direction === 'asc' ? 1 : -1;
      if (movementSort.columnId === 'fecha') {
        return (new Date(left.createdAt).getTime() - new Date(right.createdAt).getTime()) * factor;
      }
      if (movementSort.columnId === 'cantidad') {
        return (left.cantidad - right.cantidad) * factor;
      }
      return left.tipoMovimiento.localeCompare(right.tipoMovimiento) * factor;
    });
    return sorted;
  }, [movementSort, movements]);
  const paginatedMovements = useMemo(() => {
    const startIndex = (movementPage - 1) * movementPageSize;
    return sortedMovements.slice(startIndex, startIndex + movementPageSize);
  }, [movementPage, movementPageSize, sortedMovements]);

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
    { id: 'venta', header: 'Venta', sortable: true, align: 'right', render: (product) => currency(product.precioVenta), width: '130px' },
  ], []);
  const productActions = useMemo<DataGridRowAction<Product>[]>(() => [
    {
      id: 'seleccionar',
      label: 'Ajustar stock',
      onClick: (product) => {
        setSelectedProduct(product);
        setSearchParams(buildProductParams(filters, { productId: product.id }), { replace: true });
      },
      variant: 'primary',
    },
    {
      id: 'productos',
      label: 'Ver producto',
      onClick: (product) => navigate(`/app/productos?${buildProductParams(filters, { productId: product.id }).toString()}`),
      variant: 'secondary',
    },
  ], [filters, navigate, setSearchParams]);
  const movementColumns = useMemo<DataGridColumn<InventoryMovement>[]>(() => [
    { id: 'fecha', header: 'Fecha', sortable: true, render: (movement) => new Date(movement.createdAt).toLocaleString(), width: '180px' },
    { id: 'producto', header: 'Producto', render: (movement) => movement.producto.nombre },
    { id: 'tipo', header: 'Movimiento', sortable: true, render: (movement) => `${movement.tipoMovimiento} · ${movement.origen}` },
    { id: 'cantidad', header: 'Cantidad', sortable: true, align: 'right', render: (movement) => String(movement.cantidad), width: '110px' },
    { id: 'stock', header: 'Stock', render: (movement) => `${movement.stockAnterior} → ${movement.stockNuevo}`, width: '130px' },
    { id: 'usuario', header: 'Responsable', render: (movement) => movement.usuario ? `${movement.usuario.nombre} ${movement.usuario.apellido}` : 'Sin usuario', hiddenOnMobile: true },
    { id: 'observacion', header: 'Observación', render: (movement) => movement.observacion || 'Sin observación', hiddenOnMobile: true },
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

  async function loadProducts() {
    setLoadingProducts(true);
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
      setError(humanizeApiError(loadError, { fallback: 'No pudimos cargar el inventario.' }));
    } finally {
      setLoadingProducts(false);
    }
  }

  async function loadMovements(productId?: string) {
    setLoadingMovements(true);
    try {
      setError(null);
      const { data } = await api.get('/inventario/movimientos', {
        params: {
          productoId: productId || undefined,
          search: movementSearch || undefined,
        },
      });
      setMovements(data);
    } catch (loadError) {
      setError(humanizeApiError(loadError, { fallback: 'No pudimos cargar los movimientos de inventario.' }));
    } finally {
      setLoadingMovements(false);
    }
  }

  useEffect(() => {
    void loadProducts();
  }, [filters.proveedorId, filters.search, filters.stockBajo, filters.tipoInventario]);

  useEffect(() => {
    setProductPage(1);
  }, [filters.proveedorId, filters.search, filters.stockBajo, filters.tipoInventario, productPageSize]);

  useEffect(() => {
    setMovementPage(1);
  }, [movementPageSize, movementSearch, movements.length, selectedProduct?.id]);

  useEffect(() => {
    const productId = searchParams.get('productoId');
    if (!productId) {
      setSelectedProduct(null);
      void loadMovements();
      return;
    }

    const matched = products.find((product) => product.id === productId);
    if (matched) {
      setSelectedProduct(matched);
      void loadMovements(matched.id);
    }
  }, [products, searchParams]);

  useEffect(() => {
    if (searchParams.get('productoId')) {
      return;
    }
    void loadMovements(selectedProduct?.id);
  }, [movementSearch, selectedProduct?.id]);

  async function handleAdjustment(event: React.FormEvent) {
    event.preventDefault();
    if (!selectedProduct) {
      return;
    }
    try {
      setError(null);
      await api.post('/inventario/ajustes', {
        productoId: selectedProduct.id,
        cantidad: Number(adjustment.cantidad || 0),
        tipoMovimiento: adjustment.tipoMovimiento,
        observacion: adjustment.observacion,
      });
      setAdjustment({ cantidad: '1', tipoMovimiento: 'AJUSTE_NEGATIVO', observacion: '' });
      await Promise.all([loadProducts(), loadMovements(selectedProduct.id)]);
    } catch (submitError) {
      setError(humanizeApiError(submitError, { fallback: 'No pudimos registrar el ajuste de stock.' }));
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <p className="text-sm uppercase tracking-[0.2em] text-copper">Inventario</p>
          <h1 className="font-display text-4xl text-ink">Movimientos y stock</h1>
          <p className="mt-2 text-sm text-stone-600">{products.length} productos activos · {lowStockCount} con stock bajo</p>
        </div>
        <button type="button" className="rounded-2xl border border-stone-300 bg-white px-4 py-3 text-sm font-semibold text-stone-700" onClick={() => navigate(`/app/productos?${buildProductParams(filters).toString()}`)}>
          Ir a productos
        </button>
      </div>

      {error ? <div className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div> : null}

      <div className={`grid gap-6 ${selectedProduct ? '' : 'xl:grid-cols-[1.15fr,0.85fr]'}`}>
        {!selectedProduct ? (
          <div className="rounded-3xl border border-stone-200 bg-white p-6 shadow-sm">
            <div className="mb-4 flex items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-2xl text-ink">Inventario activo</h2>
                <p className="mt-1 text-sm text-stone-500">Seleccioná un producto para ajustar stock o ver su trazabilidad.</p>
              </div>
              {loadingProducts ? <span className="text-sm text-stone-500">Cargando...</span> : null}
            </div>
            <DataGrid
              rows={paginatedProducts}
              columns={productColumns}
              getRowId={(product) => product.id}
              loading={loadingProducts}
              emptyTitle="No hay productos para mostrar."
              emptyDescription="Probá ajustando los filtros o revisando el padrón de productos."
              noResultsTitle="No encontramos productos con esos filtros."
              noResultsDescription="Probá cambiando la búsqueda, el proveedor o el tipo seleccionado."
              searchValue={filters.search}
              searchPlaceholder="Buscar por nombre, marca o categoría"
              onSearchChange={(value) => updateFilters((current) => ({ ...current, search: value }))}
              filters={productGridFilters}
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
        ) : null}

        <div className="space-y-6">
          <form onSubmit={handleAdjustment} className="rounded-3xl border border-stone-200 bg-white p-6 shadow-sm">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-2xl text-ink">Ajuste de stock</h2>
                <p className="mt-2 text-sm text-stone-600">{selectedProduct ? `Producto seleccionado: ${selectedProduct.nombre}` : 'Elegí un producto desde la grilla para registrar un ajuste.'}</p>
              </div>
              {selectedProduct ? (
                <button type="button" className="rounded-2xl border border-stone-300 px-4 py-3 text-sm font-semibold text-stone-700" onClick={() => { setSelectedProduct(null); setSearchParams(buildProductParams(filters), { replace: true }); }}>
                  Elegir otro producto
                </button>
              ) : null}
            </div>
            <div className="mt-4 space-y-3">
              <input type="number" min={1} className="w-full rounded-2xl border border-stone-300 px-4 py-3" value={adjustment.cantidad} onChange={(event) => setAdjustment((current) => ({ ...current, cantidad: event.target.value }))} />
              <select className="w-full rounded-2xl border border-stone-300 px-4 py-3" value={adjustment.tipoMovimiento} onChange={(event) => setAdjustment((current) => ({ ...current, tipoMovimiento: event.target.value }))}>
                <option value="AJUSTE_NEGATIVO">Ajuste negativo</option>
                <option value="AJUSTE_POSITIVO">Ajuste positivo</option>
              </select>
              <textarea className="min-h-24 w-full rounded-2xl border border-stone-300 px-4 py-3" placeholder="Observación obligatoria" value={adjustment.observacion} onChange={(event) => setAdjustment((current) => ({ ...current, observacion: event.target.value }))} />
            </div>
            <button className="mt-4 rounded-2xl bg-copper px-4 py-3 text-sm font-semibold text-white disabled:opacity-50" disabled={!selectedProduct || !adjustment.observacion}>
              Registrar ajuste
            </button>
          </form>

          <div className="rounded-3xl border border-stone-200 bg-white p-6 shadow-sm">
            <div className="mb-4 flex items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-2xl text-ink">Movimientos de stock</h2>
                <p className="mt-1 text-sm text-stone-500">{selectedProduct ? `Mostrando movimientos de ${selectedProduct.nombre}.` : 'Mostrando todos los movimientos del inventario.'}</p>
              </div>
              {loadingMovements ? <span className="text-sm text-stone-500">Cargando...</span> : null}
            </div>
            <DataGrid
              rows={paginatedMovements}
              columns={movementColumns}
              getRowId={(movement) => movement.id}
              emptyTitle="Todavía no hay movimientos para mostrar."
              emptyDescription="Cuando registres ajustes o existan movimientos por compras y ventas, van a aparecer acá."
              noResultsTitle="No encontramos movimientos con ese filtro."
              noResultsDescription="Probá ajustando la búsqueda actual o cambiando el producto seleccionado."
              searchValue={movementSearch}
              searchPlaceholder="Buscar por producto, marca u observación"
              onSearchChange={setMovementSearch}
              sort={movementSort}
              onSortChange={setMovementSort}
              pagination={{
                page: movementPage,
                pageSize: movementPageSize,
                total: sortedMovements.length,
                pageSizeOptions: [10, 25, 50],
                onPageChange: setMovementPage,
                onPageSizeChange: setMovementPageSize,
              }}
              hasActiveFilters={Boolean(movementSearch.trim()) || Boolean(selectedProduct)}
              mobileCardTitle={(movement) => movement.producto.nombre}
              mobileCardDescription={(movement) => `${movement.tipoMovimiento} · ${new Date(movement.createdAt).toLocaleString()}`}
            />
          </div>
        </div>
      </div>
    </div>
  );
}