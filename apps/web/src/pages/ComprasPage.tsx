import { FormEvent, useEffect, useMemo, useState } from 'react';
import { api } from '../lib/api';
import { humanizeApiError } from '../lib/humanizeApiError';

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

export function ComprasPage() {
  const [providers, setProviders] = useState<Provider[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [purchases, setPurchases] = useState<Purchase[]>([]);
  const [providerId, setProviderId] = useState('');
  const [purchaseDate, setPurchaseDate] = useState(new Date().toISOString().slice(0, 10));
  const [items, setItems] = useState<PurchaseItem[]>([]);
  const [draftItem, setDraftItem] = useState(emptyItem);
  const [paymentTarget, setPaymentTarget] = useState<Purchase | null>(null);
  const [payment, setPayment] = useState({ fecha: new Date().toISOString().slice(0, 10), medioPago: 'TRANSFERENCIA', monto: '0', observacion: '' });
  const [error, setError] = useState<string | null>(null);

  const subtotal = useMemo(() => items.reduce((acc, item) => acc + item.subtotal, 0), [items]);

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
      await api.post('/compras', {
        proveedorId: providerId,
        fecha: purchaseDate,
        estado,
        subtotal,
        descuentoTotal: 0,
        impuestosTotal: 0,
        total: subtotal,
        saldoPendiente: subtotal,
        detalles: items,
      });

      setProviderId('');
      setItems([]);
      setDraftItem(emptyItem);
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
      setPayment({ fecha: new Date().toISOString().slice(0, 10), medioPago: 'TRANSFERENCIA', monto: '0', observacion: '' });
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

      <div className="grid gap-6 xl:grid-cols-[420px,1fr]">
        <form className="rounded-3xl border border-stone-200 bg-white p-6 shadow-sm">
          <h2 className="font-display text-2xl text-ink">Nueva compra</h2>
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

        <div className="space-y-6">
          <div className="rounded-3xl border border-stone-200 bg-white p-6 shadow-sm">
            <h2 className="font-display text-2xl text-ink">Historial de compras</h2>
            <div className="mt-4 space-y-3">
              {purchases.map((purchase) => (
                <article key={purchase.id} className="rounded-2xl border border-stone-200 p-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <p className="font-semibold text-ink">{purchase.proveedor.nombre}</p>
                      <p className="text-sm text-stone-600">{new Date(purchase.fecha).toLocaleDateString()} · {purchase.estado}</p>
                      <p className="text-sm text-stone-600">Total: $ {purchase.total} · Saldo: $ {purchase.saldoPendiente}</p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {purchase.estado === 'BORRADOR' ? <button className="rounded-full bg-ink px-3 py-1 text-xs text-white" onClick={() => void confirmPurchase(purchase.id)}>Confirmar</button> : null}
                      {purchase.estado !== 'ANULADA' ? <button className="rounded-full bg-sand px-3 py-1 text-xs text-ink" onClick={() => setPaymentTarget(purchase)}>Registrar pago</button> : null}
                      {purchase.estado !== 'ANULADA' ? <button className="rounded-full bg-red-600 px-3 py-1 text-xs text-white" onClick={() => void cancelPurchase(purchase.id)}>Anular</button> : null}
                    </div>
                  </div>
                  <div className="mt-3 grid gap-2 md:grid-cols-2">
                    {purchase.detalles.map((item, index) => (
                      <div key={`${purchase.id}-${index}`} className="rounded-2xl bg-stone-50 px-3 py-2 text-sm text-stone-600">
                        {item.descripcion} · {item.cantidad} x $ {item.costoUnitario}
                      </div>
                    ))}
                  </div>
                </article>
              ))}
            </div>
          </div>

          <form onSubmit={registerPayment} className="rounded-3xl border border-stone-200 bg-white p-6 shadow-sm">
            <h2 className="font-display text-2xl text-ink">Pago a proveedor</h2>
            <p className="mt-2 text-sm text-stone-600">{paymentTarget ? `${paymentTarget.proveedor.nombre} · saldo $ ${paymentTarget.saldoPendiente}` : 'Elegí una compra para registrar pago.'}</p>
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              <input type="date" className="rounded-2xl border border-stone-300 px-4 py-3" value={payment.fecha} onChange={(event) => setPayment((current) => ({ ...current, fecha: event.target.value }))} />
              <select className="rounded-2xl border border-stone-300 px-4 py-3" value={payment.medioPago} onChange={(event) => setPayment((current) => ({ ...current, medioPago: event.target.value }))}>
                {['EFECTIVO', 'TRANSFERENCIA', 'TARJETA_DEBITO', 'TARJETA_CREDITO', 'CUENTA_CORRIENTE', 'OTRO'].map((medio) => <option key={medio} value={medio}>{medio}</option>)}
              </select>
              <input type="number" min={0} className="rounded-2xl border border-stone-300 px-4 py-3 sm:col-span-2" placeholder="Monto" value={payment.monto} onChange={(event) => setPayment((current) => ({ ...current, monto: event.target.value }))} />
              <textarea className="min-h-24 rounded-2xl border border-stone-300 px-4 py-3 sm:col-span-2" placeholder="Observación" value={payment.observacion} onChange={(event) => setPayment((current) => ({ ...current, observacion: event.target.value }))} />
            </div>
            <button className="mt-4 rounded-2xl bg-copper px-4 py-3 text-sm font-semibold text-white disabled:opacity-50" disabled={!paymentTarget}>Registrar pago</button>
          </form>
        </div>
      </div>
    </div>
  );
}
