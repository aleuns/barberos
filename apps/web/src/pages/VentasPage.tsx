import { FormEvent, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { api } from '../lib/api';
import { humanizeApiError } from '../lib/humanizeApiError';

type Cliente = { id: string; nombre: string; apellido: string; saldoCuentaCorriente?: number };
type Barbero = { id: string; nombre: string; apellido: string };
type Servicio = { id: string; nombre: string; precio: number };
type Producto = { id: string; nombre: string; precioVenta: number; stockActual: number; permiteVenta: boolean };
type VentaItem = {
  id?: string;
  tipoItem: string;
  servicioId?: string | null;
  productoId?: string | null;
  barberoId?: string | null;
  descripcion: string;
  cantidad: number;
  precioUnitario: number;
  descuento: number;
  subtotal: number;
};

type Venta = {
  id: string;
  clienteId?: string | null;
  turnoId?: string | null;
  barberoId?: string | null;
  fecha: string;
  estado: string;
  subtotal: number;
  descuentoTotal: number;
  total: number;
  saldoPendiente: number;
  observacion?: string | null;
  items: VentaItem[];
  cobros: Array<{ id: string; fecha: string; medioPago: string; monto: number }>;
  cliente?: Cliente | null;
  barbero?: Barbero | null;
  turno?: {
    id: string;
    cliente: Cliente;
    barbero: Barbero;
    servicio: Servicio;
  } | null;
};

const emptyVenta = {
  id: '',
  clienteId: '',
  turnoId: '',
  barberoId: '',
  fecha: new Date().toISOString().slice(0, 10),
  observacion: '',
};

const emptyItem = {
  tipoItem: 'SERVICIO',
  servicioId: '',
  productoId: '',
  barberoId: '',
  descripcion: '',
  cantidad: 1,
  precioUnitario: 0,
  descuento: 0,
  subtotal: 0,
};

export function VentasPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [ventas, setVentas] = useState<Venta[]>([]);
  const [clientes, setClientes] = useState<Cliente[]>([]);
  const [barberos, setBarberos] = useState<Barbero[]>([]);
  const [servicios, setServicios] = useState<Servicio[]>([]);
  const [productos, setProductos] = useState<Producto[]>([]);
  const [ventaForm, setVentaForm] = useState(emptyVenta);
  const [items, setItems] = useState<VentaItem[]>([]);
  const [draftItem, setDraftItem] = useState(emptyItem);
  const [paymentRows, setPaymentRows] = useState([{ fecha: new Date().toISOString().slice(0, 10), medioPago: 'EFECTIVO', monto: '0', observacion: '' }]);
  const [loadingFacturador, setLoadingFacturador] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const subtotal = useMemo(() => items.reduce((acc, item) => acc + item.subtotal, 0), [items]);
  const totalCobrosPendientes = useMemo(() => paymentRows.reduce((acc, row) => acc + Number(row.monto || 0), 0), [paymentRows]);
  const selectedSale = ventas.find((venta) => venta.id === ventaForm.id) || null;

  async function load() {
    try {
      setError(null);
      const [ventasRes, clientesRes, barberosRes, serviciosRes, productosRes] = await Promise.all([
        api.get('/ventas'),
        api.get('/clientes'),
        api.get('/barberos'),
        api.get('/servicios'),
        api.get('/productos'),
      ]);

      setVentas(ventasRes.data);
      setClientes(clientesRes.data);
      setBarberos(barberosRes.data);
      setServicios(serviciosRes.data);
      setProductos(productosRes.data.filter((product: Producto) => product.permiteVenta));
    } catch (loadError) {
      setError(humanizeApiError(loadError, { fallback: 'No pudimos cargar el facturador. Intentá nuevamente.' }));
    }
  }

  useEffect(() => {
    void load();
  }, []);

  useEffect(() => {
    const turnoId = searchParams.get('turnoId');
    if (!turnoId) {
      return;
    }

    setLoadingFacturador(true);
    setError(null);
    void api.post(`/ventas/desde-turno/${turnoId}`).then(({ data }) => {
      hydrateSale(data);
    }).catch((loadError) => {
      setError(humanizeApiError(loadError, { fallback: 'No pudimos preparar la venta desde el turno.' }));
    }).finally(() => setLoadingFacturador(false));
  }, [searchParams]);

  function hydrateSale(venta: Venta) {
    setVentaForm({
      id: venta.id,
      clienteId: venta.clienteId || '',
      turnoId: venta.turnoId || '',
      barberoId: venta.barberoId || '',
      fecha: venta.fecha.slice(0, 10),
      observacion: venta.observacion || '',
    });
    setItems(venta.items.map((item) => ({ ...item, servicioId: item.servicioId || '', productoId: item.productoId || '', barberoId: item.barberoId || '' })));
    setPaymentRows([{ fecha: new Date().toISOString().slice(0, 10), medioPago: 'EFECTIVO', monto: String(venta.saldoPendiente || 0), observacion: '' }]);
  }

  function resetFacturador() {
    setVentaForm(emptyVenta);
    setItems([]);
    setDraftItem(emptyItem);
    setPaymentRows([{ fecha: new Date().toISOString().slice(0, 10), medioPago: 'EFECTIVO', monto: '0', observacion: '' }]);
    searchParams.delete('turnoId');
    setSearchParams(searchParams, { replace: true });
  }

  function addItem() {
    const service = servicios.find((item) => item.id === draftItem.servicioId);
    const product = productos.find((item) => item.id === draftItem.productoId);
    const descripcion = draftItem.descripcion || service?.nombre || product?.nombre || '';
    const unitPrice = draftItem.precioUnitario || service?.precio || product?.precioVenta || 0;
    const nextItem: VentaItem = {
      tipoItem: draftItem.tipoItem,
      servicioId: draftItem.tipoItem === 'SERVICIO' ? draftItem.servicioId || null : null,
      productoId: draftItem.tipoItem === 'PRODUCTO' ? draftItem.productoId || null : null,
      barberoId: ventaForm.barberoId || null,
      descripcion,
      cantidad: draftItem.cantidad,
      precioUnitario: unitPrice,
      descuento: draftItem.descuento,
      subtotal: draftItem.cantidad * unitPrice - draftItem.descuento,
    };
    setItems((current) => [...current, nextItem]);
    setDraftItem(emptyItem);
  }

  async function saveVenta(estado: 'BORRADOR' | 'CONFIRMADA') {
    try {
      setError(null);
      const payload = {
        clienteId: ventaForm.clienteId || null,
        turnoId: ventaForm.turnoId || null,
        barberoId: ventaForm.barberoId || null,
        fecha: ventaForm.fecha,
        estado,
        subtotal,
        descuentoTotal: 0,
        total: subtotal,
        saldoPendiente: subtotal,
        observacion: ventaForm.observacion || null,
        items,
      };

      if (ventaForm.id) {
        await api.patch(`/ventas/${ventaForm.id}`, payload);
        if (estado === 'CONFIRMADA') {
          await api.post(`/ventas/${ventaForm.id}/confirmar`);
        }
      } else {
        const { data } = await api.post('/ventas', payload);
        setVentaForm((current) => ({ ...current, id: data.id }));
        if (estado === 'CONFIRMADA') {
          hydrateSale(data);
        }
      }

      await load();
    } catch (saveError) {
      setError(humanizeApiError(saveError, { fallback: 'No pudimos guardar la venta. Revisá los datos e intentá nuevamente.' }));
    }
  }

  async function registerPayments(event: FormEvent) {
    event.preventDefault();
    if (!ventaForm.id) return;
    try {
      setError(null);
      for (const row of paymentRows) {
        const amount = Number(row.monto || 0);
        if (!amount) continue;
        await api.post(`/ventas/${ventaForm.id}/cobros`, {
          fecha: row.fecha,
          medioPago: row.medioPago,
          monto: amount,
          observacion: row.observacion || null,
        });
      }
      await load();
      const { data } = await api.get(`/ventas/${ventaForm.id}`);
      hydrateSale(data);
    } catch (paymentError) {
      setError(humanizeApiError(paymentError, { fallback: 'No pudimos registrar los cobros. Revisá los datos e intentá nuevamente.' }));
    }
  }

  async function cancelSale(id: string) {
    try {
      setError(null);
      await api.post(`/ventas/${id}/anular`);
      if (ventaForm.id === id) {
        resetFacturador();
      }
      await load();
    } catch (cancelError) {
      setError(humanizeApiError(cancelError, { fallback: 'No pudimos anular la venta. Intentá nuevamente.' }));
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <p className="text-sm uppercase tracking-[0.2em] text-copper">Ventas</p>
          <h1 className="font-display text-4xl text-ink">Facturador</h1>
          <p className="mt-2 text-sm text-stone-600">Servicios no mueven stock. Productos retail sí.</p>
        </div>
        <div className="flex gap-2">
          <button className="rounded-2xl border border-stone-300 bg-white px-4 py-3 text-sm font-semibold text-stone-700" onClick={resetFacturador}>Nueva venta</button>
        </div>
      </div>

      {error ? <div className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div> : null}

      <div className="grid gap-6 xl:grid-cols-[460px,1fr]">
        <div className="space-y-6">
          <div className="rounded-3xl border border-stone-200 bg-white p-6 shadow-sm">
            <div className="flex items-center justify-between gap-3">
              <h2 className="font-display text-2xl text-ink">Factura actual</h2>
              {loadingFacturador ? <span className="text-sm text-stone-500">Preparando desde turno...</span> : null}
            </div>
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              <select className="rounded-2xl border border-stone-300 px-4 py-3" value={ventaForm.clienteId} onChange={(event) => setVentaForm((current) => ({ ...current, clienteId: event.target.value }))}>
                <option value="">Cliente</option>
                {clientes.map((cliente) => <option key={cliente.id} value={cliente.id}>{cliente.nombre} {cliente.apellido}</option>)}
              </select>
              <select className="rounded-2xl border border-stone-300 px-4 py-3" value={ventaForm.barberoId} onChange={(event) => setVentaForm((current) => ({ ...current, barberoId: event.target.value }))}>
                <option value="">Barbero</option>
                {barberos.map((barbero) => <option key={barbero.id} value={barbero.id}>{barbero.nombre} {barbero.apellido}</option>)}
              </select>
              <input type="date" className="rounded-2xl border border-stone-300 px-4 py-3" value={ventaForm.fecha} onChange={(event) => setVentaForm((current) => ({ ...current, fecha: event.target.value }))} />
              <input className="rounded-2xl border border-stone-300 px-4 py-3" placeholder="Turno asociado" value={ventaForm.turnoId} onChange={(event) => setVentaForm((current) => ({ ...current, turnoId: event.target.value }))} />
              <textarea className="min-h-24 rounded-2xl border border-stone-300 px-4 py-3 sm:col-span-2" placeholder="Observación" value={ventaForm.observacion} onChange={(event) => setVentaForm((current) => ({ ...current, observacion: event.target.value }))} />
            </div>

            <div className="mt-5 rounded-2xl border border-stone-200 p-4">
              <p className="font-semibold text-ink">Agregar item</p>
              <div className="mt-3 grid gap-3">
                <select className="rounded-2xl border border-stone-300 px-4 py-3" value={draftItem.tipoItem} onChange={(event) => setDraftItem((current) => ({ ...current, tipoItem: event.target.value, servicioId: '', productoId: '', descripcion: '', precioUnitario: 0 }))}>
                  <option value="SERVICIO">Servicio</option>
                  <option value="PRODUCTO">Producto</option>
                  <option value="AJUSTE">Ajuste</option>
                  <option value="DESCUENTO">Descuento</option>
                </select>
                {draftItem.tipoItem === 'SERVICIO' ? (
                  <select className="rounded-2xl border border-stone-300 px-4 py-3" value={draftItem.servicioId} onChange={(event) => {
                    const service = servicios.find((item) => item.id === event.target.value);
                    setDraftItem((current) => ({ ...current, servicioId: event.target.value, descripcion: service?.nombre || '', precioUnitario: service?.precio || 0 }));
                  }}>
                    <option value="">Servicio</option>
                    {servicios.map((service) => <option key={service.id} value={service.id}>{service.nombre} · $ {service.precio}</option>)}
                  </select>
                ) : null}
                {draftItem.tipoItem === 'PRODUCTO' ? (
                  <select className="rounded-2xl border border-stone-300 px-4 py-3" value={draftItem.productoId} onChange={(event) => {
                    const product = productos.find((item) => item.id === event.target.value);
                    setDraftItem((current) => ({ ...current, productoId: event.target.value, descripcion: product?.nombre || '', precioUnitario: product?.precioVenta || 0 }));
                  }}>
                    <option value="">Producto</option>
                    {productos.map((product) => <option key={product.id} value={product.id}>{product.nombre} · Stock {product.stockActual}</option>)}
                  </select>
                ) : null}
                <input className="rounded-2xl border border-stone-300 px-4 py-3" placeholder="Descripción" value={draftItem.descripcion} onChange={(event) => setDraftItem((current) => ({ ...current, descripcion: event.target.value }))} />
                <div className="grid gap-3 sm:grid-cols-3">
                  <input type="number" min={1} className="rounded-2xl border border-stone-300 px-4 py-3" placeholder="Cantidad" value={draftItem.cantidad} onChange={(event) => setDraftItem((current) => ({ ...current, cantidad: Number(event.target.value) }))} />
                  <input type="number" className="rounded-2xl border border-stone-300 px-4 py-3" placeholder="Precio" value={draftItem.precioUnitario} onChange={(event) => setDraftItem((current) => ({ ...current, precioUnitario: Number(event.target.value) }))} />
                  <input type="number" min={0} className="rounded-2xl border border-stone-300 px-4 py-3" placeholder="Descuento" value={draftItem.descuento} onChange={(event) => setDraftItem((current) => ({ ...current, descuento: Number(event.target.value) }))} />
                </div>
                <button type="button" className="rounded-2xl bg-sand px-4 py-3 text-sm font-semibold text-ink" onClick={addItem}>Agregar item</button>
              </div>
            </div>

            <div className="mt-5 space-y-2 rounded-2xl bg-stone-50 p-4 text-sm text-stone-600">
              <p>Items: <span className="font-semibold text-ink">{items.length}</span></p>
              <p>Subtotal: <span className="font-semibold text-ink">$ {subtotal}</span></p>
              {selectedSale ? <p>Estado actual: <span className="font-semibold text-ink">{selectedSale.estado} · saldo $ {selectedSale.saldoPendiente}</span></p> : null}
            </div>
            <div className="mt-4 flex flex-wrap gap-2">
              <button className="rounded-2xl border border-stone-300 px-4 py-3 text-sm font-semibold text-stone-700" onClick={() => void saveVenta('BORRADOR')}>Guardar borrador</button>
              <button className="rounded-2xl bg-ink px-4 py-3 text-sm font-semibold text-white" onClick={() => void saveVenta('CONFIRMADA')}>Confirmar venta</button>
            </div>
          </div>

          <form onSubmit={registerPayments} className="rounded-3xl border border-stone-200 bg-white p-6 shadow-sm">
            <h2 className="font-display text-2xl text-ink">Cobros</h2>
            <p className="mt-2 text-sm text-stone-600">Registrá uno o varios medios para cobro mixto. Total preparado: $ {totalCobrosPendientes}</p>
            <div className="mt-4 space-y-3">
              {paymentRows.map((row, index) => (
                <div key={index} className="grid gap-3 rounded-2xl border border-stone-200 p-4 sm:grid-cols-4">
                  <input type="date" className="rounded-2xl border border-stone-300 px-4 py-3" value={row.fecha} onChange={(event) => setPaymentRows((current) => current.map((item, itemIndex) => itemIndex === index ? { ...item, fecha: event.target.value } : item))} />
                  <select className="rounded-2xl border border-stone-300 px-4 py-3" value={row.medioPago} onChange={(event) => setPaymentRows((current) => current.map((item, itemIndex) => itemIndex === index ? { ...item, medioPago: event.target.value } : item))}>
                    {['EFECTIVO', 'POSTNET', 'TARJETA_DEBITO', 'TARJETA_CREDITO', 'TRANSFERENCIA', 'MERCADO_PAGO', 'CUENTA_CORRIENTE', 'OTRO'].map((medio) => <option key={medio} value={medio}>{medio}</option>)}
                  </select>
                  <input type="number" min={0} className="rounded-2xl border border-stone-300 px-4 py-3" value={row.monto} onChange={(event) => setPaymentRows((current) => current.map((item, itemIndex) => itemIndex === index ? { ...item, monto: event.target.value } : item))} />
                  <input className="rounded-2xl border border-stone-300 px-4 py-3" placeholder="Observación" value={row.observacion} onChange={(event) => setPaymentRows((current) => current.map((item, itemIndex) => itemIndex === index ? { ...item, observacion: event.target.value } : item))} />
                </div>
              ))}
            </div>
            <div className="mt-4 flex flex-wrap gap-2">
              <button type="button" className="rounded-2xl border border-stone-300 px-4 py-3 text-sm font-semibold text-stone-700" onClick={() => setPaymentRows((current) => [...current, { fecha: new Date().toISOString().slice(0, 10), medioPago: 'EFECTIVO', monto: '0', observacion: '' }])}>Agregar medio</button>
              <button className="rounded-2xl bg-copper px-4 py-3 text-sm font-semibold text-white disabled:opacity-50" disabled={!ventaForm.id}>Registrar cobros</button>
            </div>
          </form>
        </div>

        <div className="rounded-3xl border border-stone-200 bg-white p-6 shadow-sm">
          <h2 className="font-display text-2xl text-ink">Ventas registradas</h2>
          <div className="mt-4 space-y-3">
            {ventas.map((venta) => (
              <article key={venta.id} className="rounded-2xl border border-stone-200 p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="font-semibold text-ink">{venta.cliente ? `${venta.cliente.nombre} ${venta.cliente.apellido}` : 'Venta sin cliente'}</p>
                    <p className="text-sm text-stone-600">{new Date(venta.fecha).toLocaleString()} · {venta.estado}</p>
                    <p className="text-sm text-stone-600">Total: $ {venta.total} · Saldo: $ {venta.saldoPendiente}</p>
                    {venta.turnoId ? <p className="text-xs uppercase tracking-[0.15em] text-copper">Turno {venta.turnoId}</p> : null}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button className="rounded-full bg-ink px-3 py-1 text-xs text-white" onClick={() => hydrateSale(venta)}>Abrir</button>
                    {venta.estado !== 'ANULADA' ? <button className="rounded-full bg-red-600 px-3 py-1 text-xs text-white" onClick={() => void cancelSale(venta.id)}>Anular</button> : null}
                  </div>
                </div>
                <div className="mt-3 grid gap-2 md:grid-cols-2">
                  {venta.items.map((item, index) => (
                    <div key={`${venta.id}-${index}`} className="rounded-2xl bg-stone-50 px-3 py-2 text-sm text-stone-600">
                      {item.descripcion} · {item.cantidad} x $ {item.precioUnitario}
                    </div>
                  ))}
                </div>
              </article>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
