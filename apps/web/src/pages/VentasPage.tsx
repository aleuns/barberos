import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { DismissibleErrorNotice } from '../components/DismissibleErrorNotice';
import { InvoiceHeaderStep } from '../features/invoicer/InvoiceHeaderStep';
import { InvoiceItemsStep } from '../features/invoicer/InvoiceItemsStep';
import { InvoicePaymentsStep } from '../features/invoicer/InvoicePaymentsStep';
import { InvoiceStepper } from '../features/invoicer/InvoiceStepper';
import { InvoiceSummaryPanel } from '../features/invoicer/InvoiceSummaryPanel';
import type { DraftItemState, InvoiceStep, PaymentEntry, Producto, Venta, VentaItem } from '../features/invoicer/types';
import { calculatePaidTotal, calculatePaymentState, calculateSubtotal, createEmptyDraftItem, createEmptyPaymentDraft, createEmptyVentaForm, createPaymentEntry, hydrateVentaState, invoiceSteps, validateHeader, validateItems, validatePayments } from '../features/invoicer/utils';
import { api } from '../lib/api';
import { accountHasFeature } from '../lib/accountPlan';
import { useAuth } from '../lib/auth';
import { describeApiError, type ApiErrorDescriptor } from '../lib/humanizeApiError';

export function VentasPage() {
  const { account } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const [ventas, setVentas] = useState<Venta[]>([]);
  const [clientes, setClientes] = useState<any[]>([]);
  const [barberos, setBarberos] = useState<any[]>([]);
  const [servicios, setServicios] = useState<any[]>([]);
  const [productos, setProductos] = useState<Producto[]>([]);
  const [ventaForm, setVentaForm] = useState(createEmptyVentaForm);
  const [items, setItems] = useState<VentaItem[]>([]);
  const [draftItem, setDraftItem] = useState<DraftItemState>(createEmptyDraftItem);
  const [paymentDraft, setPaymentDraft] = useState(createEmptyPaymentDraft);
  const [paymentEntries, setPaymentEntries] = useState<PaymentEntry[]>([]);
  const [persistedPayments, setPersistedPayments] = useState<PaymentEntry[]>([]);
  const [activeStep, setActiveStep] = useState<InvoiceStep>('header');
  const [maxUnlockedStepIndex, setMaxUnlockedStepIndex] = useState(0);
  const [itemEditingIndex, setItemEditingIndex] = useState<number | null>(null);
  const [loadingFacturador, setLoadingFacturador] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<ApiErrorDescriptor | null>(null);
  const [turnoSummary, setTurnoSummary] = useState<any>(null);
  const canUseInventoryProducts = accountHasFeature(account?.plan, 'ADVANCED_INVENTORY');

  const currentSale = ventas.find((venta) => venta.id === ventaForm.id) || null;
  const allPayments = useMemo(() => [...persistedPayments, ...paymentEntries], [persistedPayments, paymentEntries]);
  const subtotal = useMemo(() => calculateSubtotal(items), [items]);
  const paymentState = useMemo(() => calculatePaymentState(subtotal, allPayments), [subtotal, allPayments]);
  const isReadOnlySale = Boolean(currentSale && currentSale.estado !== 'BORRADOR');
  const customerName = useMemo(() => {
    const customer = clientes.find((item) => item.id === ventaForm.clienteId);
    if (customer) {
      return `${customer.nombre} ${customer.apellido}`;
    }

    return turnoSummary?.clienteNombre || 'Pendiente';
  }, [clientes, turnoSummary?.clienteNombre, ventaForm.clienteId]);
  const barberName = useMemo(() => {
    const barber = barberos.find((item) => item.id === ventaForm.barberoId);
    if (barber) {
      return `${barber.nombre} ${barber.apellido}`;
    }

    return turnoSummary?.barberoNombre || 'Pendiente';
  }, [barberos, turnoSummary?.barberoNombre, ventaForm.barberoId]);

  async function load() {
    try {
      setError(null);
      const requests = [
        api.get('/ventas'),
        api.get('/clientes'),
        api.get('/barberos'),
        api.get('/servicios'),
        canUseInventoryProducts ? api.get('/productos') : Promise.resolve({ data: [] }),
      ] as const;

      const [ventasRes, clientesRes, barberosRes, serviciosRes, productosRes] = await Promise.all(requests);

      setVentas(ventasRes.data);
      setClientes(clientesRes.data);
      setBarberos(barberosRes.data);
      setServicios(serviciosRes.data);
      setProductos(productosRes.data.filter((product: Producto) => product.permiteVenta));
    } catch (loadError) {
      setError(describeApiError(loadError, { fallback: 'No pudimos cargar el facturador. Intentá nuevamente.' }));
    }
  }

  useEffect(() => {
    void load();
  }, [canUseInventoryProducts]);

  useEffect(() => {
    const turnoId = searchParams.get('turnoId');
    if (!turnoId) {
      return;
    }

    setLoadingFacturador(true);
    setError(null);
    void api.post(`/ventas/desde-turno/${turnoId}`).then(({ data }) => {
      hydrateSale(data, 'header');
    }).catch((loadError) => {
      setError(describeApiError(loadError, { fallback: 'No pudimos preparar la venta desde el turno.' }));
    }).finally(() => setLoadingFacturador(false));
  }, [searchParams]);

  function hydrateSale(venta: Venta, nextStep: InvoiceStep = activeStep) {
    const hydrated = hydrateVentaState(venta);
    setVentaForm(hydrated.form);
    setItems(hydrated.items);
    setDraftItem(hydrated.draftItem);
    setPaymentEntries([]);
    setPersistedPayments(hydrated.persistedPayments);
    setTurnoSummary(hydrated.turnoSummary);
    setPaymentDraft(createEmptyPaymentDraft());
    setItemEditingIndex(null);
    setActiveStep(nextStep);
    setMaxUnlockedStepIndex(invoiceSteps.length - 1);
  }

  function resetFacturador() {
    setVentaForm(createEmptyVentaForm());
    setItems([]);
    setDraftItem(createEmptyDraftItem());
    setPaymentDraft(createEmptyPaymentDraft());
    setPaymentEntries([]);
    setPersistedPayments([]);
    setTurnoSummary(null);
    setItemEditingIndex(null);
    setActiveStep('header');
    setMaxUnlockedStepIndex(0);
    setError(null);
    const nextParams = new URLSearchParams(searchParams);
    nextParams.delete('turnoId');
    setSearchParams(nextParams, { replace: true });
  }

  function setFormPatch(patch: Partial<typeof ventaForm>) {
    setVentaForm((current) => ({ ...current, ...patch }));
  }

  function setDraftItemPatch(patch: Partial<DraftItemState>) {
    setDraftItem((current) => ({ ...current, ...patch }));
  }

  function setPaymentDraftPatch(patch: Partial<typeof paymentDraft>) {
    setPaymentDraft((current) => ({ ...current, ...patch }));
  }

  function handleSubmitItem() {
    if (!draftItem.descripcion.trim()) {
      setError({ message: 'Completá la descripción del item antes de guardarlo.' });
      return;
    }

    if (draftItem.tipoItem === 'SERVICIO' && !draftItem.servicioId) {
      setError({ message: 'Seleccioná un servicio válido antes de guardar el item.' });
      return;
    }

    if (draftItem.cantidad <= 0) {
      setError({ message: 'La cantidad del item debe ser mayor a cero.' });
      return;
    }

    const nextItem: VentaItem = {
      tipoItem: draftItem.tipoItem,
      servicioId: draftItem.tipoItem === 'SERVICIO' ? draftItem.servicioId || null : null,
      productoId: draftItem.tipoItem === 'PRODUCTO' ? draftItem.productoId || null : null,
      barberoId: ventaForm.barberoId || null,
      descripcion: draftItem.descripcion,
      cantidad: draftItem.cantidad,
      precioUnitario: draftItem.precioUnitario,
      descuento: draftItem.descuento,
      subtotal: draftItem.cantidad * draftItem.precioUnitario - draftItem.descuento,
    };

    setError(null);
    if (itemEditingIndex !== null) {
      setItems((current) => current.map((item, index) => index === itemEditingIndex ? nextItem : item));
      setItemEditingIndex(null);
    } else {
      setItems((current) => [...current, nextItem]);
    }
    setDraftItem(createEmptyDraftItem());
  }

  function handleEditItem(index: number) {
    const item = items[index];
    setItemEditingIndex(index);
    setDraftItem({
      tipoItem: item.tipoItem === 'PRODUCTO' ? 'PRODUCTO' : 'SERVICIO',
      servicioId: item.servicioId || '',
      productoId: item.productoId || '',
      barberoId: item.barberoId || ventaForm.barberoId || '',
      descripcion: item.descripcion,
      cantidad: item.cantidad,
      precioUnitario: item.precioUnitario,
      descuento: item.descuento,
      subtotal: item.subtotal,
    });
    setActiveStep('items');
    setMaxUnlockedStepIndex((current) => Math.max(current, 1));
  }

  function handleRemoveItem(index: number) {
    setItems((current) => current.filter((_, itemIndex) => itemIndex !== index));
    if (itemEditingIndex === index) {
      setItemEditingIndex(null);
      setDraftItem(createEmptyDraftItem());
    }
  }

  function handleAddPayment() {
    const amount = Number(paymentDraft.monto || 0);
    if (amount <= 0) {
      setError({ message: 'Ingresá un importe mayor a cero para agregar el cobro.' });
      return;
    }

    const nextPaidTotal = calculatePaidTotal(allPayments) + amount;
    if (nextPaidTotal > subtotal) {
      setError({ message: 'Ese cobro supera el total pendiente de la venta.' });
      return;
    }

    setError(null);
    setPaymentEntries((current) => [...current, createPaymentEntry(paymentDraft)]);
    setPaymentDraft(createEmptyPaymentDraft());
  }

  function handleRemovePayment(id: string) {
    setPaymentEntries((current) => current.filter((payment) => payment.id !== id));
  }

  function goToStep(step: InvoiceStep) {
    const nextIndex = invoiceSteps.findIndex((item) => item.id === step);
    if (nextIndex <= maxUnlockedStepIndex) {
      setActiveStep(step);
    }
  }

  function handleNextStep() {
    const nextIndex = invoiceSteps.findIndex((item) => item.id === activeStep) + 1;
    if (activeStep === 'header') {
      const validationError = validateHeader(ventaForm);
      if (validationError) {
        setError({ message: validationError });
        return;
      }
    }

    if (activeStep === 'items') {
      const validationError = validateItems(items, subtotal);
      if (validationError) {
        setError({ message: validationError });
        return;
      }
    }

    setError(null);
    const nextStep = invoiceSteps[nextIndex]?.id;
    if (nextStep) {
      setActiveStep(nextStep);
      setMaxUnlockedStepIndex((current) => Math.max(current, nextIndex));
    }
  }

  function handleBackStep() {
    const previousIndex = invoiceSteps.findIndex((item) => item.id === activeStep) - 1;
    const previousStep = invoiceSteps[previousIndex]?.id;
    if (previousStep) {
      setActiveStep(previousStep);
    }
  }

  async function upsertDraft() {
    const normalizedItems = items.map((item) => ({
      ...item,
      servicioId: item.tipoItem === 'SERVICIO' ? item.servicioId || null : null,
      productoId: item.tipoItem === 'PRODUCTO' ? item.productoId || null : null,
      barberoId: item.barberoId || null,
    }));

    const payload = {
      clienteId: ventaForm.clienteId || null,
      turnoId: ventaForm.turnoId || null,
      barberoId: ventaForm.barberoId || null,
      fecha: ventaForm.fecha,
      estado: 'BORRADOR',
      subtotal,
      descuentoTotal: items.reduce((total, item) => total + item.descuento, 0),
      total: subtotal,
      saldoPendiente: Math.max(subtotal - calculatePaidTotal(allPayments), 0),
      observacion: ventaForm.observacion || null,
      items: normalizedItems,
    };

    if (ventaForm.id) {
      await api.patch(`/ventas/${ventaForm.id}`, payload);
      const { data } = await api.get(`/ventas/${ventaForm.id}`);
      hydrateSale(data, activeStep);
      return data as Venta;
    }

    const { data } = await api.post('/ventas', payload);
    hydrateSale(data, activeStep);
    return data as Venta;
  }

  async function handleSaveDraft() {
    const headerError = validateHeader(ventaForm);
    if (headerError) {
      setError({ message: headerError });
      setActiveStep('header');
      return;
    }

    const itemsError = validateItems(items, subtotal);
    if (itemsError) {
      setError({ message: itemsError });
      setActiveStep('items');
      return;
    }

    try {
      setSubmitting(true);
      setError(null);
      await upsertDraft();
      await load();
    } catch (saveError) {
      setError(describeApiError(saveError, { fallback: 'No pudimos guardar el borrador de venta.' }));
    } finally {
      setSubmitting(false);
    }
  }

  async function handleConfirmSale() {
    const headerError = validateHeader(ventaForm);
    if (headerError) {
      setError({ message: headerError });
      setActiveStep('header');
      return;
    }

    const itemsError = validateItems(items, subtotal);
    if (itemsError) {
      setError({ message: itemsError });
      setActiveStep('items');
      return;
    }

    const paymentsError = validatePayments(subtotal, allPayments);
    if (paymentsError) {
      setError({ message: paymentsError });
      setActiveStep('payments');
      return;
    }

    try {
      setSubmitting(true);
      setError(null);
      const venta = await upsertDraft();
      const { data: confirmedVenta } = await api.post(`/ventas/${venta.id}/confirmar`);
      let latestVenta = confirmedVenta as Venta;

      for (const payment of paymentEntries) {
        const { data } = await api.post(`/ventas/${venta.id}/cobros`, {
          fecha: payment.fecha,
          medioPago: payment.medioPago,
          monto: payment.monto,
          observacion: payment.referencia || null,
        });

        latestVenta = data as Venta;
      }

      setVentas((current) => {
        const existingIndex = current.findIndex((item) => item.id === latestVenta.id);
        if (existingIndex >= 0) {
          return current.map((item) => item.id === latestVenta.id ? latestVenta : item);
        }

        return [latestVenta, ...current];
      });

      resetFacturador();

      try {
        await load();
      } catch {
        // Keep the history updated from the local confirmation if the trailing refresh fails.
      }
    } catch (confirmError) {
      setError(describeApiError(confirmError, { fallback: 'No pudimos completar la confirmación o registrar los cobros de la venta.' }));
    } finally {
      setSubmitting(false);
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
      setError(describeApiError(cancelError, { fallback: 'No pudimos anular la venta. Intentá nuevamente.' }));
    }
  }

  const proceedDisabledReason = activeStep === 'payments'
    ? validatePayments(subtotal, allPayments)
    : activeStep === 'items'
      ? validateItems(items, subtotal)
      : validateHeader(ventaForm);

  const proceedLabel = activeStep === 'payments' ? 'Confirmar venta' : 'Siguiente';

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <p className="text-sm uppercase tracking-[0.2em] text-copper">Ventas</p>
          <h1 className="font-display text-4xl text-ink">Facturador</h1>
          <p className="mt-2 max-w-3xl text-sm text-stone-600">Guiá la carga por pasos y mantené el resumen de la operación siempre a la vista para cobrar con claridad.</p>
        </div>
        <button className="rounded-2xl border border-stone-300 bg-white px-4 py-3 text-sm font-semibold text-stone-700" onClick={resetFacturador}>Nueva venta</button>
      </div>

      {error ? <DismissibleErrorNotice error={error} onDismiss={() => setError(null)} /> : null}

      <InvoiceStepper activeStep={activeStep} maxUnlockedStepIndex={maxUnlockedStepIndex} onSelectStep={goToStep} />

      <div className="xl:hidden">
        <InvoiceSummaryPanel
          form={ventaForm}
          customerName={customerName}
          barberName={barberName}
          turnoSummary={turnoSummary}
          items={items}
          payments={allPayments}
          subtotal={subtotal}
          total={subtotal}
          totalPaid={paymentState.paid}
          pending={paymentState.pending}
          change={paymentState.change}
          canGoBack={activeStep !== 'header'}
          canProceed={!proceedDisabledReason}
          activeStep={activeStep}
          currentSale={currentSale}
          proceedLabel={proceedLabel}
          proceedDisabledReason={proceedDisabledReason}
          onBack={handleBackStep}
          onProceed={() => activeStep === 'payments' ? void handleConfirmSale() : handleNextStep()}
          onSaveDraft={() => void handleSaveDraft()}
          disableProceed={submitting || Boolean(proceedDisabledReason) || isReadOnlySale}
          disableDraft={submitting || isReadOnlySale}
        />
      </div>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr),360px] xl:items-start">
        <div className="space-y-6">
          {activeStep === 'header' ? (
            <InvoiceHeaderStep form={ventaForm} clientes={clientes} barberos={barberos} turnoSummary={turnoSummary} onChange={setFormPatch} disabled={submitting || isReadOnlySale || loadingFacturador} />
          ) : null}

          {activeStep === 'items' ? (
            <InvoiceItemsStep
              draftItem={draftItem}
              items={items}
              services={servicios}
              products={productos}
              canUseInventoryProducts={canUseInventoryProducts}
              editingIndex={itemEditingIndex}
              onChangeDraft={setDraftItemPatch}
              onSubmitDraft={handleSubmitItem}
              onEditItem={handleEditItem}
              onRemoveItem={handleRemoveItem}
              disabled={submitting || isReadOnlySale || loadingFacturador}
            />
          ) : null}

          {activeStep === 'payments' ? (
            <InvoicePaymentsStep
              paymentDraft={paymentDraft}
              payments={allPayments}
              total={subtotal}
              totalPaid={paymentState.paid}
              pending={paymentState.pending}
              change={paymentState.change}
              onChangeDraft={setPaymentDraftPatch}
              onAddPayment={handleAddPayment}
              onRemovePayment={handleRemovePayment}
              disabled={submitting || isReadOnlySale || loadingFacturador}
            />
          ) : null}
        </div>

        <div className="hidden xl:block">
          <InvoiceSummaryPanel
            form={ventaForm}
            customerName={customerName}
            barberName={barberName}
            turnoSummary={turnoSummary}
            items={items}
            payments={allPayments}
            subtotal={subtotal}
            total={subtotal}
            totalPaid={paymentState.paid}
            pending={paymentState.pending}
            change={paymentState.change}
            canGoBack={activeStep !== 'header'}
            canProceed={!proceedDisabledReason}
            activeStep={activeStep}
            currentSale={currentSale}
            proceedLabel={proceedLabel}
            proceedDisabledReason={proceedDisabledReason}
            onBack={handleBackStep}
            onProceed={() => activeStep === 'payments' ? void handleConfirmSale() : handleNextStep()}
            onSaveDraft={() => void handleSaveDraft()}
            disableProceed={submitting || Boolean(proceedDisabledReason) || isReadOnlySale}
            disableDraft={submitting || isReadOnlySale}
          />
        </div>
      </div>

      <div className="rounded-[2rem] border border-stone-200 bg-white p-6 shadow-sm">
        <div className="flex items-center justify-between gap-3">
          <div>
            <p className="text-sm uppercase tracking-[0.18em] text-copper">Historial</p>
            <h2 className="font-display text-3xl text-ink">Ventas registradas</h2>
          </div>
          {loadingFacturador ? <span className="text-sm text-stone-500">Preparando desde turno...</span> : null}
        </div>
        <div className="mt-4 space-y-3">
          {ventas.map((venta) => (
            <article key={venta.id} className="rounded-[1.5rem] border border-stone-200 p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="font-semibold text-ink">{venta.cliente ? `${venta.cliente.nombre} ${venta.cliente.apellido}` : 'Venta sin cliente'}</p>
                  <p className="text-sm text-stone-600">{new Date(venta.fecha).toLocaleString()} · {venta.estado}</p>
                  <p className="text-sm text-stone-600">Total: $ {venta.total} · Saldo: $ {venta.saldoPendiente}</p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button className="rounded-full bg-ink px-3 py-1 text-xs text-white" onClick={() => hydrateSale(venta, 'header')}>Abrir</button>
                  {venta.estado !== 'ANULADA' ? <button className="rounded-full bg-red-600 px-3 py-1 text-xs text-white" onClick={() => void cancelSale(venta.id)}>Anular</button> : null}
                </div>
              </div>
            </article>
          ))}
          {!ventas.length ? <div className="rounded-[1.5rem] border border-dashed border-stone-300 bg-stone-50 px-4 py-8 text-sm text-stone-500">Todavía no hay ventas registradas en esta barbería.</div> : null}
        </div>
      </div>
    </div>
  );
}
