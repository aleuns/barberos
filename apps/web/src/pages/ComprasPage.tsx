import { FormEvent, useEffect, useMemo, useState } from 'react';
import { formatLocalDateInputValue } from '@barberos/shared';
import { api } from '../lib/api';
import { humanizeApiError } from '../lib/humanizeApiError';
import { DataGrid, type DataGridColumn, type DataGridFilterDefinition, type DataGridRowAction, type DataGridSortState, type DataGridToolbarAction } from '../shared/components/DataGrid';

type Provider = { id: string; nombre: string };
type Product = { id: string; nombre: string; precioCompra: number; stockActual: number; controlaStock: boolean };
type PurchaseItem = { productoId: string; descripcion: string; cantidad: number; costoUnitario: number; descuento: number; subtotal: number };
type Purchase = {
  id: string;
  fecha: string;
  estado: string;
  total: number;
  saldoPendiente: number;
  proveedor: Provider;
  detalles: PurchaseItem[];
  pagos: Array<{ id: string; fecha: string; monto: number; medioPago: string }>;
};

const emptyItem = { productoId: '', descripcion: '', cantidad: 1, costoUnitario: 0, descuento: 0, subtotal: 0 };

function formatCurrency(value: number) {
  return new Intl.NumberFormat('es-AR', { style: 'currency', currency: 'ARS', maximumFractionDigits: 0 }).format(value);
}

function formatPurchaseDate(value: string) {
  return new Intl.DateTimeFormat('es-AR', { day: '2-digit', month: '2-digit', year: 'numeric' }).format(new Date(value));
}

type PurchaseSearchTarget = 'all' | 'proveedor' | 'estado' | 'items';

function resolvePurchaseSearchValue(purchase: Purchase, target: PurchaseSearchTarget) {
  if (target === 'proveedor') {
    return purchase.proveedor.nombre;
  }

  if (target === 'estado') {
    return purchase.estado;
  }

  if (target === 'items') {
    return purchase.detalles.map((item) => item.descripcion).join(' ');
  }

  return [purchase.proveedor.nombre, purchase.estado, ...purchase.detalles.map((item) => item.descripcion)].join(' ');
}

const purchaseSearchPlaceholderByTarget: Record<PurchaseSearchTarget, string> = {
  all: 'Buscar en proveedor, estado o items',
  proveedor: 'Buscar por nombre del proveedor',
  estado: 'Buscar por estado de la compra',
  items: 'Buscar por descripcion de items',
};

export function ComprasPage() {
  const [providers, setProviders] = useState<Provider[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [purchases, setPurchases] = useState<Purchase[]>([]);
  const [providerId, setProviderId] = useState('');
  const [purchaseDate, setPurchaseDate] = useState(formatLocalDateInputValue(new Date()));
  const [items, setItems] = useState<PurchaseItem[]>([]);
  const [draftItem, setDraftItem] = useState(emptyItem);
  const [paymentTarget, setPaymentTarget] = useState<Purchase | null>(null);
  const [payment, setPayment] = useState({ fecha: formatLocalDateInputValue(new Date()), medioPago: 'TRANSFERENCIA', monto: '0', observacion: '' });
  const [error, setError] = useState<string | null>(null);
  const [historySearch, setHistorySearch] = useState('');
  const [historySearchTarget, setHistorySearchTarget] = useState<PurchaseSearchTarget>('all');
  const [historyStatus, setHistoryStatus] = useState<'ALL' | Purchase['estado']>('ALL');
  const [historySort, setHistorySort] = useState<DataGridSortState>({ columnId: 'fecha', direction: 'desc' });
  const [historyPage, setHistoryPage] = useState(1);
  const [historyPageSize, setHistoryPageSize] = useState(10);
  const [editingPurchaseId, setEditingPurchaseId] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<'list' | 'form' | 'payment'>('list');

  const subtotal = useMemo(() => items.reduce((acc, item) => acc + item.subtotal, 0), [items]);
  const filteredPurchases = useMemo(() => {
    const normalizedSearch = historySearch.trim().toLowerCase();
    const filtered = purchases.filter((purchase) => {
      if (historyStatus !== 'ALL' && purchase.estado !== historyStatus) {
        return false;
      }

      if (!normalizedSearch) {
        return true;
      }

      return resolvePurchaseSearchValue(purchase, historySearchTarget).toLowerCase().includes(normalizedSearch);
    });

    const sorted = [...filtered];
    sorted.sort((left, right) => {
      if (!historySort) {
        return 0;
      }

      const factor = historySort.direction === 'asc' ? 1 : -1;
      if (historySort.columnId === 'fecha') {
        return (new Date(left.fecha).getTime() - new Date(right.fecha).getTime()) * factor;
      }
      if (historySort.columnId === 'proveedor') {
        return left.proveedor.nombre.localeCompare(right.proveedor.nombre) * factor;
      }
      if (historySort.columnId === 'total') {
        return (left.total - right.total) * factor;
      }
      if (historySort.columnId === 'estado') {
        return left.estado.localeCompare(right.estado) * factor;
      }
      return 0;
    });

    return sorted;
  }, [historySearch, historySearchTarget, historySort, historyStatus, purchases]);
  const paginatedPurchases = useMemo(() => {
    const startIndex = (historyPage - 1) * historyPageSize;
    return filteredPurchases.slice(startIndex, startIndex + historyPageSize);
  }, [filteredPurchases, historyPage, historyPageSize]);
  const historyColumns = useMemo<DataGridColumn<Purchase>[]>(() => [
    {
      id: 'fecha',
      header: 'Fecha',
      sortable: true,
      render: (purchase) => formatPurchaseDate(purchase.fecha),
      width: '150px',
    },
    {
      id: 'proveedor',
      header: 'Proveedor',
      sortable: true,
      searchable: true,
      render: (purchase) => purchase.proveedor.nombre,
    },
    {
      id: 'estado',
      header: 'Estado',
      sortable: true,
      searchable: true,
      render: (purchase) => purchase.estado,
      width: '160px',
    },
    {
      id: 'items',
      header: 'Items',
      searchable: true,
      render: (purchase) => `${purchase.detalles.length} item(s)`,
      hiddenOnMobile: true,
      width: '120px',
    },
    {
      id: 'total',
      header: 'Total',
      sortable: true,
      align: 'right',
      render: (purchase) => formatCurrency(purchase.total),
      width: '140px',
    },
    {
      id: 'saldo',
      header: 'Saldo',
      align: 'right',
      render: (purchase) => formatCurrency(purchase.saldoPendiente),
      width: '140px',
    },
  ], []);
  const historyRowActions = useMemo<DataGridRowAction<Purchase>[]>(() => [
    {
      id: 'editar',
      label: 'Editar',
      onClick: (purchase) => {
        setEditingPurchaseId(purchase.id);
        setProviderId(purchase.proveedor.id);
        setPurchaseDate(purchase.fecha.slice(0, 10));
        setItems(purchase.detalles.map((item) => ({
          productoId: item.productoId,
          descripcion: item.descripcion,
          cantidad: item.cantidad,
          costoUnitario: item.costoUnitario,
          descuento: item.descuento,
          subtotal: item.subtotal,
        })));
        setDraftItem(emptyItem);
        setViewMode('form');
      },
      hidden: (purchase) => purchase.estado !== 'BORRADOR',
      variant: 'secondary',
    },
    {
      id: 'confirmar',
      label: 'Confirmar',
      onClick: (purchase) => void confirmPurchase(purchase.id),
      hidden: (purchase) => purchase.estado !== 'BORRADOR',
      variant: 'primary',
    },
    {
      id: 'pagar',
      label: 'Registrar pago',
      onClick: (purchase) => {
        setPaymentTarget(purchase);
        setViewMode('payment');
      },
      hidden: (purchase) => purchase.estado === 'ANULADA',
      variant: 'secondary',
    },
    {
      id: 'anular',
      label: 'Anular',
      onClick: (purchase) => void cancelPurchase(purchase.id),
      hidden: (purchase) => purchase.estado === 'ANULADA',
      variant: 'danger',
    },
  ], []);
  const historyFilters = useMemo<DataGridFilterDefinition[]>(() => [
    {
      id: 'estado',
      label: 'Estado',
      type: 'select',
      value: historyStatus,
      onChange: (value) => setHistoryStatus(value as 'ALL' | Purchase['estado']),
      options: [
        { value: 'ALL', label: 'Todos los estados' },
        { value: 'BORRADOR', label: 'Borrador' },
        { value: 'CONFIRMADA', label: 'Confirmada' },
        { value: 'ANULADA', label: 'Anulada' },
      ],
    },
  ], [historyStatus]);
  const historyToolbarActions = useMemo<DataGridToolbarAction[]>(() => [
    {
      id: 'nueva-compra',
      label: 'Nueva compra',
      onClick: () => {
        setEditingPurchaseId(null);
        setProviderId('');
        setPurchaseDate(formatLocalDateInputValue(new Date()));
        setItems([]);
        setDraftItem(emptyItem);
        setViewMode('form');
      },
      variant: 'primary',
    },
  ], []);

  async function load() {
    try {
      setError(null);
      const [providersRes, productsRes, purchasesRes] = await Promise.all([
        api.get('/proveedores'),
        api.get('/productos'),
        api.get('/compras'),
      ]);

      setProviders(providersRes.data);
      setProducts(productsRes.data);
      setPurchases(purchasesRes.data);
    } catch (loadError) {
      setError(humanizeApiError(loadError, { fallback: 'No pudimos cargar las compras. Intentá nuevamente.' }));
    }
  }

  useEffect(() => {
    void load();
  }, []);

  useEffect(() => {
    setHistoryPage(1);
  }, [historyPageSize, historySearch, historySearchTarget, historyStatus]);

  function addItem() {
    const product = products.find((item) => item.id === draftItem.productoId);
    if (!product) return;
    const item = {
      productoId: product.id,
      descripcion: draftItem.descripcion || product.nombre,
      cantidad: draftItem.cantidad,
      costoUnitario: draftItem.costoUnitario || product.precioCompra,
      descuento: draftItem.descuento,
      subtotal: draftItem.cantidad * (draftItem.costoUnitario || product.precioCompra) - draftItem.descuento,
    };
    setItems((current) => [...current, item]);
    setDraftItem(emptyItem);
  }

  async function createPurchase(event: FormEvent, estado: 'BORRADOR' | 'CONFIRMADA') {
    event.preventDefault();
    if (!providerId || !items.length) return;

    try {
      setError(null);
      const payload = {
        proveedorId: providerId,
        fecha: purchaseDate,
        estado,
        subtotal,
        descuentoTotal: 0,
        impuestosTotal: 0,
        total: subtotal,
        saldoPendiente: subtotal,
        detalles: items,
      };

      if (editingPurchaseId) {
        await api.patch(`/compras/${editingPurchaseId}`, payload);
        if (estado === 'CONFIRMADA') {
          await api.post(`/compras/${editingPurchaseId}/confirmar`);
        }
      } else {
        await api.post('/compras', payload);
      }

      setEditingPurchaseId(null);
      setProviderId('');
      setItems([]);
      setDraftItem(emptyItem);
      setViewMode('list');
      await load();
    } catch (submitError) {
      setError(humanizeApiError(submitError, { fallback: 'No pudimos guardar la compra. Revisá los datos e intentá nuevamente.' }));
    }
  }

  async function confirmPurchase(id: string) {
    try {
      setError(null);
      await api.post(`/compras/${id}/confirmar`);
      await load();
    } catch (confirmError) {
      setError(humanizeApiError(confirmError, { fallback: 'No pudimos confirmar la compra. Intentá nuevamente.' }));
    }
  }

  async function cancelPurchase(id: string) {
    try {
      setError(null);
      await api.post(`/compras/${id}/anular`);
      if (paymentTarget?.id === id) {
        setPaymentTarget(null);
      }
      await load();
    } catch (cancelError) {
      setError(humanizeApiError(cancelError, { fallback: 'No pudimos anular la compra. Intentá nuevamente.' }));
    }
  }

  async function registerPayment(event: FormEvent) {
    event.preventDefault();
    if (!paymentTarget) return;
    try {
      setError(null);
      await api.post(`/compras/${paymentTarget.id}/pagos`, {
        fecha: payment.fecha,
        medioPago: payment.medioPago,
        monto: Number(payment.monto || 0),
        observacion: payment.observacion || null,
      });
      setPaymentTarget(null);
      setPayment({ fecha: formatLocalDateInputValue(new Date()), medioPago: 'TRANSFERENCIA', monto: '0', observacion: '' });
      setViewMode('list');
      await load();
    } catch (paymentError) {
      setError(humanizeApiError(paymentError, { fallback: 'No pudimos registrar el pago. Intentá nuevamente.' }));
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <p className="text-sm uppercase tracking-[0.2em] text-copper">Compras</p>
        <h1 className="font-display text-4xl text-ink">Compras a proveedores</h1>
      </div>

      {error ? <div className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div> : null}

      {viewMode === 'form' ? (
        <form className="rounded-3xl border border-stone-200 bg-white p-6 shadow-sm">
          <div className="flex items-center justify-between gap-3">
            <h2 className="font-display text-2xl text-ink">{editingPurchaseId ? 'Editar compra' : 'Nueva compra'}</h2>
            <button type="button" className="rounded-2xl border border-stone-300 px-4 py-3 text-sm font-semibold text-stone-700" onClick={() => { setEditingPurchaseId(null); setProviderId(''); setItems([]); setDraftItem(emptyItem); setViewMode('list'); }}>
              Volver al historial
            </button>
          </div>
          <div className="mt-4 space-y-3">
            <select required className="w-full rounded-2xl border border-stone-300 px-4 py-3" value={providerId} onChange={(event) => setProviderId(event.target.value)}>
              <option value="">Proveedor</option>
              {providers.map((provider) => <option key={provider.id} value={provider.id}>{provider.nombre}</option>)}
            </select>
            <input type="date" className="w-full rounded-2xl border border-stone-300 px-4 py-3" value={purchaseDate} onChange={(event) => setPurchaseDate(event.target.value)} />
            <div className="rounded-2xl border border-stone-200 p-4">
              <p className="font-semibold text-ink">Agregar item</p>
              <div className="mt-3 space-y-3">
                <select className="w-full rounded-2xl border border-stone-300 px-4 py-3" value={draftItem.productoId} onChange={(event) => {
                  const product = products.find((item) => item.id === event.target.value);
                  setDraftItem((current) => ({
                    ...current,
                    productoId: event.target.value,
                    descripcion: product?.nombre || '',
                    costoUnitario: product?.precioCompra || 0,
                  }));
                }}>
                  <option value="">Producto</option>
                  {products.map((product) => <option key={product.id} value={product.id}>{product.nombre} · Stock {product.stockActual}</option>)}
                </select>
                <input className="w-full rounded-2xl border border-stone-300 px-4 py-3" placeholder="Descripción" value={draftItem.descripcion} onChange={(event) => setDraftItem((current) => ({ ...current, descripcion: event.target.value }))} />
                <div className="grid gap-3 sm:grid-cols-3">
                  <input type="number" min={1} className="rounded-2xl border border-stone-300 px-4 py-3" placeholder="Cantidad" value={draftItem.cantidad} onChange={(event) => setDraftItem((current) => ({ ...current, cantidad: Number(event.target.value) }))} />
                  <input type="number" min={0} className="rounded-2xl border border-stone-300 px-4 py-3" placeholder="Costo" value={draftItem.costoUnitario} onChange={(event) => setDraftItem((current) => ({ ...current, costoUnitario: Number(event.target.value) }))} />
                  <input type="number" min={0} className="rounded-2xl border border-stone-300 px-4 py-3" placeholder="Descuento" value={draftItem.descuento} onChange={(event) => setDraftItem((current) => ({ ...current, descuento: Number(event.target.value) }))} />
                </div>
                <button type="button" className="rounded-2xl bg-sand px-4 py-3 text-sm font-semibold text-ink" onClick={addItem}>Agregar item</button>
              </div>
            </div>
          </div>
          <div className="mt-4 space-y-2 rounded-2xl bg-stone-50 p-4 text-sm text-stone-600">
            <p>Items: <span className="font-semibold text-ink">{items.length}</span></p>
            <p>Total compra: <span className="font-semibold text-ink">$ {subtotal}</span></p>
          </div>
          <div className="mt-4 flex flex-wrap gap-2">
            <button className="rounded-2xl border border-stone-300 px-4 py-3 text-sm font-semibold text-stone-700" onClick={(event) => void createPurchase(event, 'BORRADOR')}>Guardar borrador</button>
            <button className="rounded-2xl bg-ink px-4 py-3 text-sm font-semibold text-white" onClick={(event) => void createPurchase(event, 'CONFIRMADA')}>Confirmar compra</button>
            <button type="button" className="rounded-2xl border border-stone-300 px-4 py-3 text-sm font-semibold text-stone-700" onClick={() => { setEditingPurchaseId(null); setProviderId(''); setItems([]); setDraftItem(emptyItem); setViewMode('list'); }}>
              Cancelar
            </button>
          </div>
          <div className="mt-4 space-y-2 text-sm text-stone-600">
            {items.map((item, index) => (
              <div key={`${item.productoId}-${index}`} className="flex items-center justify-between rounded-2xl border border-stone-200 px-3 py-2">
                <span>{item.descripcion}</span>
                <span>$ {item.subtotal}</span>
              </div>
            ))}
          </div>
        </form>
      ) : viewMode === 'payment' ? (
        <form onSubmit={registerPayment} className="rounded-3xl border border-stone-200 bg-white p-6 shadow-sm">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-2xl text-ink">Pago a proveedor</h2>
              <p className="mt-2 text-sm text-stone-600">{paymentTarget ? `${paymentTarget.proveedor.nombre} · saldo $ ${paymentTarget.saldoPendiente}` : 'Elegí una compra para registrar pago.'}</p>
            </div>
            <button type="button" className="rounded-2xl border border-stone-300 px-4 py-3 text-sm font-semibold text-stone-700" onClick={() => { setPaymentTarget(null); setViewMode('list'); }}>
              Volver al historial
            </button>
          </div>
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <input type="date" className="rounded-2xl border border-stone-300 px-4 py-3" value={payment.fecha} onChange={(event) => setPayment((current) => ({ ...current, fecha: event.target.value }))} />
            <select className="rounded-2xl border border-stone-300 px-4 py-3" value={payment.medioPago} onChange={(event) => setPayment((current) => ({ ...current, medioPago: event.target.value }))}>
              {['EFECTIVO', 'TRANSFERENCIA', 'TARJETA_DEBITO', 'TARJETA_CREDITO', 'CUENTA_CORRIENTE', 'OTRO'].map((medio) => <option key={medio} value={medio}>{medio}</option>)}
            </select>
            <input type="number" min={0} className="rounded-2xl border border-stone-300 px-4 py-3 sm:col-span-2" placeholder="Monto" value={payment.monto} onChange={(event) => setPayment((current) => ({ ...current, monto: event.target.value }))} />
            <textarea className="min-h-24 rounded-2xl border border-stone-300 px-4 py-3 sm:col-span-2" placeholder="Observación" value={payment.observacion} onChange={(event) => setPayment((current) => ({ ...current, observacion: event.target.value }))} />
          </div>
          <div className="mt-4 flex flex-wrap gap-2">
            <button className="rounded-2xl bg-copper px-4 py-3 text-sm font-semibold text-white disabled:opacity-50" disabled={!paymentTarget}>Registrar pago</button>
            <button type="button" className="rounded-2xl border border-stone-300 px-4 py-3 text-sm font-semibold text-stone-700" onClick={() => { setPaymentTarget(null); setViewMode('list'); }}>
              Cancelar
            </button>
          </div>
        </form>
      ) : (
        <div className="space-y-6">
          <div>
            <p className="text-sm uppercase tracking-[0.18em] text-copper">Historial</p>
            <h2 className="font-display text-3xl text-ink">Compras registradas</h2>
          </div>
          <DataGrid
            rows={paginatedPurchases}
            columns={historyColumns}
            getRowId={(purchase) => purchase.id}
            emptyTitle="Todavía no hay compras registradas."
            emptyDescription="Cuando registres compras a proveedores, van a aparecer acá."
            noResultsTitle="No encontramos compras con esos filtros."
            noResultsDescription="Probá cambiando el seeker activo o el estado seleccionado."
            searchValue={historySearch}
            searchPlaceholder={purchaseSearchPlaceholderByTarget[historySearchTarget]}
            onSearchChange={setHistorySearch}
            searchTargetColumnId={historySearchTarget === 'all' ? null : historySearchTarget}
            onSearchTargetChange={(columnId) => setHistorySearchTarget((columnId as PurchaseSearchTarget | null) ?? 'all')}
            filters={historyFilters}
            toolbarActions={historyToolbarActions}
            rowActions={historyRowActions}
            sort={historySort}
            onSortChange={setHistorySort}
            pagination={{
              page: historyPage,
              pageSize: historyPageSize,
              total: filteredPurchases.length,
              pageSizeOptions: [10, 25, 50],
              onPageChange: setHistoryPage,
              onPageSizeChange: setHistoryPageSize,
            }}
            hasActiveFilters={Boolean(historySearch.trim()) || historyStatus !== 'ALL'}
            mobileCardTitle={(purchase) => purchase.proveedor.nombre}
            mobileCardDescription={(purchase) => `${formatPurchaseDate(purchase.fecha)} · ${purchase.estado} · ${formatCurrency(purchase.total)}`}
          />
        </div>
      )}
    </div>
  );
}
