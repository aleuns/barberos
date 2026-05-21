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
import { resolveInsightsRole } from '../lib/insights';
import { DataGrid, type DataGridColumn, type DataGridFilterDefinition, type DataGridRowAction, type DataGridSortState, type DataGridToolbarAction } from '../shared/components/DataGrid';

function formatSaleDate(value: string) {
  return new Intl.DateTimeFormat('es-AR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(value));
}

function formatCurrency(value: number) {
  return new Intl.NumberFormat('es-AR', {
    style: 'currency',
    currency: 'ARS',
    maximumFractionDigits: 0,
  }).format(value);
}

function resolvePaymentSummary(venta: Venta) {
  if (!venta.cobros.length) {
    return 'Sin cobros';
  }

  const methods = [...new Set(venta.cobros.map((payment) => payment.medioPago).filter(Boolean))];
  if (methods.length === 1) {
    return methods[0];
  }

  return 'Mixto';
}

function resolveCustomerLabel(venta: Venta) {
  return venta.cliente ? `${venta.cliente.nombre} ${venta.cliente.apellido}` : 'Venta sin cliente';
}

function resolveBarberLabel(venta: Venta) {
  if (venta.barbero) {
    return `${venta.barbero.nombre} ${venta.barbero.apellido}`;
  }

  if (venta.turno?.barbero) {
    return `${venta.turno.barbero.nombre} ${venta.turno.barbero.apellido}`;
  }

  return 'Sin profesional';
}

export function VentasPage() {
  const { account, barberias, activeBarberiaId, sucursales, activeSucursalId, user } = useAuth();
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
  const [historyError, setHistoryError] = useState<string | null>(null);
  const [turnoSummary, setTurnoSummary] = useState<any>(null);
  const [scope, setScope] = useState<'active' | 'account'>('active');
  const [editorVisible, setEditorVisible] = useState(() => Boolean(searchParams.get('turnoId')) || searchParams.get('new') === '1');
  const [historySearch, setHistorySearch] = useState('');
  const [historyStatus, setHistoryStatus] = useState<'ALL' | Venta['estado']>('ALL');
  const [historyClientId, setHistoryClientId] = useState('ALL');
  const [historyBarberId, setHistoryBarberId] = useState('ALL');
  const [historyBranchId, setHistoryBranchId] = useState('ALL');
  const [historyPaymentMethod, setHistoryPaymentMethod] = useState('ALL');
  const [historyDateFrom, setHistoryDateFrom] = useState('');
  const [historyDateTo, setHistoryDateTo] = useState('');
  const [historyAmountMin, setHistoryAmountMin] = useState('');
  const [historyAmountMax, setHistoryAmountMax] = useState('');
  const [historySort, setHistorySort] = useState<DataGridSortState>({ columnId: 'fecha', direction: 'desc' });
  const [historyPage, setHistoryPage] = useState(1);
  const [historyPageSize, setHistoryPageSize] = useState(10);
  const canUseInventoryProducts = accountHasFeature(account?.plan, 'ADVANCED_INVENTORY');
  const role = useMemo(() => resolveInsightsRole({ platformRole: user?.platformRole, barberias, activeBarberiaId }), [activeBarberiaId, barberias, user?.platformRole]);
  const canUseAccountScope = role === 'OWNER' || role === 'SUPERADMIN';
  const activeBranch = useMemo(
    () => sucursales.find((item) => item.id === activeSucursalId) ?? sucursales[0] ?? null,
    [activeSucursalId, sucursales],
  );

  const currentSale = ventas.find((venta) => venta.id === ventaForm.id) || null;
  const allPayments = useMemo(() => [...persistedPayments, ...paymentEntries], [persistedPayments, paymentEntries]);
  const subtotal = useMemo(() => calculateSubtotal(items), [items]);
  const paymentState = useMemo(() => calculatePaymentState(subtotal, allPayments), [subtotal, allPayments]);
  const isReadOnlySale = Boolean(currentSale && currentSale.estado !== 'BORRADOR');
  const isTurnoFlow = Boolean(searchParams.get('turnoId')) || Boolean(turnoSummary);
  const isEditorMode = editorVisible || isTurnoFlow;
  const availablePaymentMethods = useMemo(
    () => [...new Set(ventas.flatMap((venta) => venta.cobros.map((payment) => payment.medioPago)).filter(Boolean))].sort((left, right) => left.localeCompare(right)),
    [ventas],
  );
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
  const hasActiveHistoryFilters = Boolean(
    historySearch.trim()
    || historyStatus !== 'ALL'
    || historyClientId !== 'ALL'
    || historyBarberId !== 'ALL'
    || historyBranchId !== 'ALL'
    || historyPaymentMethod !== 'ALL'
    || historyDateFrom
    || historyDateTo
    || historyAmountMin
    || historyAmountMax,
  );
  const visibleVentas = useMemo(() => {
    const normalizedSearch = historySearch.trim().toLowerCase();
    const filtered = ventas.filter((venta) => {
      if (historyStatus !== 'ALL' && venta.estado !== historyStatus) {
        return false;
      }

      if (historyClientId !== 'ALL' && venta.clienteId !== historyClientId) {
        return false;
      }

      if (historyBarberId !== 'ALL' && venta.barberoId !== historyBarberId) {
        return false;
      }

      if (historyBranchId !== 'ALL' && venta.sucursalId !== historyBranchId) {
        return false;
      }

      const paymentSummary = resolvePaymentSummary(venta);
      if (historyPaymentMethod !== 'ALL' && paymentSummary !== historyPaymentMethod) {
        return false;
      }

      const saleDate = venta.fecha.slice(0, 10);
      if (historyDateFrom && saleDate < historyDateFrom) {
        return false;
      }

      if (historyDateTo && saleDate > historyDateTo) {
        return false;
      }

      const minAmount = Number(historyAmountMin || 0);
      if (historyAmountMin && venta.total < minAmount) {
        return false;
      }

      const maxAmount = Number(historyAmountMax || 0);
      if (historyAmountMax && venta.total > maxAmount) {
        return false;
      }

      if (!normalizedSearch) {
        return true;
      }

      const customerLabel = resolveCustomerLabel(venta);
      const barberLabel = resolveBarberLabel(venta);
      const branchLabel = venta.sucursalId ? sucursales.find((item) => item.id === venta.sucursalId)?.nombre ?? '' : '';
      const haystack = [customerLabel, barberLabel, venta.estado, branchLabel, paymentSummary, String(venta.total), String(venta.saldoPendiente), venta.observacion || '']
        .join(' ')
        .toLowerCase();

      return haystack.includes(normalizedSearch);
    });

    const sorted = [...filtered];
    sorted.sort((left, right) => {
      if (!historySort) {
        return 0;
      }

      const directionFactor = historySort.direction === 'asc' ? 1 : -1;

      if (historySort.columnId === 'fecha') {
        return (new Date(left.fecha).getTime() - new Date(right.fecha).getTime()) * directionFactor;
      }

      if (historySort.columnId === 'cliente') {
        return resolveCustomerLabel(left).localeCompare(resolveCustomerLabel(right)) * directionFactor;
      }

      if (historySort.columnId === 'profesional') {
        return resolveBarberLabel(left).localeCompare(resolveBarberLabel(right)) * directionFactor;
      }

      if (historySort.columnId === 'sucursal') {
        const leftBranch = left.sucursalId ? sucursales.find((item) => item.id === left.sucursalId)?.nombre ?? '' : '';
        const rightBranch = right.sucursalId ? sucursales.find((item) => item.id === right.sucursalId)?.nombre ?? '' : '';
        return leftBranch.localeCompare(rightBranch) * directionFactor;
      }

      if (historySort.columnId === 'total') {
        return (left.total - right.total) * directionFactor;
      }

      if (historySort.columnId === 'estado') {
        return left.estado.localeCompare(right.estado) * directionFactor;
      }

      return 0;
    });

    return sorted;
  }, [historyAmountMax, historyAmountMin, historyBarberId, historyBranchId, historyClientId, historyDateFrom, historyDateTo, historyPaymentMethod, historySearch, historySort, historyStatus, sucursales, ventas]);
  const paginatedVentas = useMemo(() => {
    const startIndex = (historyPage - 1) * historyPageSize;
    return visibleVentas.slice(startIndex, startIndex + historyPageSize);
  }, [historyPage, historyPageSize, visibleVentas]);
  const historyColumns = useMemo<DataGridColumn<Venta>[]>(() => [
    {
      id: 'fecha',
      header: 'Fecha',
      sortable: true,
      render: (venta) => (
        <div>
          <div className="font-medium text-ink">{formatSaleDate(venta.fecha)}</div>
          <div className="text-xs text-stone-500">{venta.turnoId ? 'Desde turno' : 'Venta manual'}</div>
        </div>
      ),
      width: '180px',
    },
    {
      id: 'cliente',
      header: 'Cliente',
      sortable: true,
      render: (venta) => resolveCustomerLabel(venta),
    },
    {
      id: 'profesional',
      header: 'Profesional',
      sortable: true,
      render: (venta) => resolveBarberLabel(venta),
      hiddenOnMobile: true,
    },
    {
      id: 'sucursal',
      header: 'Sucursal',
      sortable: true,
      render: (venta) => venta.sucursalId ? sucursales.find((item) => item.id === venta.sucursalId)?.nombre ?? 'Sucursal no disponible' : 'Sin sucursal',
      hiddenOnMobile: true,
    },
    {
      id: 'total',
      header: 'Total',
      sortable: true,
      align: 'right',
      render: (venta) => formatCurrency(venta.total),
      width: '140px',
    },
    {
      id: 'estado',
      header: 'Estado',
      sortable: true,
      render: (venta) => (
        <span className={`inline-flex rounded-full px-3 py-1 text-xs font-semibold ${venta.estado === 'ANULADA' ? 'bg-red-50 text-red-700' : venta.saldoPendiente > 0 ? 'bg-amber-50 text-amber-700' : 'bg-emerald-50 text-emerald-700'}`}>
          {venta.estado}
        </span>
      ),
      width: '150px',
    },
    {
      id: 'medioPago',
      header: 'Medio de pago',
      render: (venta) => resolvePaymentSummary(venta),
      hiddenOnMobile: true,
    },
  ], [sucursales]);
  const historyRowActions = useMemo<DataGridRowAction<Venta>[]>(() => [
    {
      id: 'abrir',
      label: 'Abrir',
      onClick: (venta) => hydrateSale(venta, 'header'),
      disabled: (venta) => Boolean(venta.sucursalId && venta.sucursalId !== activeSucursalId),
      variant: 'primary',
    },
    {
      id: 'cobrar',
      label: 'Cobrar',
      onClick: (venta) => hydrateSale(venta, venta.saldoPendiente > 0 ? 'payments' : 'header'),
      hidden: (venta) => venta.saldoPendiente <= 0 || venta.estado === 'ANULADA',
      disabled: (venta) => Boolean(venta.sucursalId && venta.sucursalId !== activeSucursalId),
      variant: 'secondary',
    },
    {
      id: 'anular',
      label: 'Anular',
      onClick: (venta) => void cancelSale(venta.id),
      hidden: (venta) => venta.estado === 'ANULADA',
      disabled: (venta) => Boolean(venta.sucursalId && venta.sucursalId !== activeSucursalId),
      variant: 'danger',
    },
  ], [activeSucursalId]);
  const historyToolbarActions = useMemo<DataGridToolbarAction[]>(() => [
    {
      id: 'new-sale',
      label: 'Nueva factura',
      onClick: resetFacturador,
      variant: 'primary',
    },
  ], [resetFacturador]);
  const historyFilters = useMemo<DataGridFilterDefinition[]>(() => [
    {
      id: 'estado',
      label: 'Estado',
      type: 'select',
      value: historyStatus,
      onChange: (value) => setHistoryStatus(value as 'ALL' | Venta['estado']),
      options: [
        { value: 'ALL', label: 'Todos los estados' },
        { value: 'BORRADOR', label: 'Borrador' },
        { value: 'CONFIRMADA', label: 'Confirmada' },
        { value: 'COBRADA_PARCIAL', label: 'Cobrada parcial' },
        { value: 'COBRADA', label: 'Cobrada' },
        { value: 'ANULADA', label: 'Anulada' },
      ],
    },
    {
      id: 'cliente',
      label: 'Cliente',
      type: 'select',
      value: historyClientId,
      onChange: (value) => setHistoryClientId(String(value)),
      options: [
        { value: 'ALL', label: 'Todos los clientes' },
        ...clientes.map((cliente) => ({ value: cliente.id, label: `${cliente.nombre} ${cliente.apellido}` })),
      ],
    },
    {
      id: 'barbero',
      label: 'Profesional',
      type: 'select',
      value: historyBarberId,
      onChange: (value) => setHistoryBarberId(String(value)),
      options: [
        { value: 'ALL', label: 'Todos los profesionales' },
        ...barberos.map((barbero) => ({ value: barbero.id, label: `${barbero.nombre} ${barbero.apellido}` })),
      ],
    },
    {
      id: 'sucursal',
      label: 'Sucursal',
      type: 'select',
      value: historyBranchId,
      onChange: (value) => setHistoryBranchId(String(value)),
      options: [
        { value: 'ALL', label: 'Todas las sucursales' },
        ...sucursales.map((sucursal) => ({ value: sucursal.id, label: sucursal.nombre })),
      ],
    },
    {
      id: 'medioPago',
      label: 'Medio',
      type: 'select',
      value: historyPaymentMethod,
      onChange: (value) => setHistoryPaymentMethod(String(value)),
      options: [
        { value: 'ALL', label: 'Todos los medios' },
        ...availablePaymentMethods.map((method) => ({ value: method, label: method })),
      ],
    },
  ], [availablePaymentMethods, barberos, clientes, historyBarberId, historyBranchId, historyClientId, historyPaymentMethod, historyStatus, sucursales]);
  const historyFiltersSlot = (
    <>
      <input className="rounded-2xl border border-stone-300 bg-white px-4 py-3 text-sm text-stone-700" type="date" value={historyDateFrom} onChange={(event) => setHistoryDateFrom(event.target.value)} />
      <input className="rounded-2xl border border-stone-300 bg-white px-4 py-3 text-sm text-stone-700" type="date" value={historyDateTo} onChange={(event) => setHistoryDateTo(event.target.value)} />
      <input className="rounded-2xl border border-stone-300 bg-white px-4 py-3 text-sm text-stone-700" type="number" min="0" placeholder="Monto desde" value={historyAmountMin} onChange={(event) => setHistoryAmountMin(event.target.value)} />
      <input className="rounded-2xl border border-stone-300 bg-white px-4 py-3 text-sm text-stone-700" type="number" min="0" placeholder="Monto hasta" value={historyAmountMax} onChange={(event) => setHistoryAmountMax(event.target.value)} />
    </>
  );
  const proceedDisabledReason = activeStep === 'payments'
    ? validatePayments(subtotal, allPayments)
    : activeStep === 'items'
      ? validateItems(items, subtotal)
      : validateHeader(ventaForm);
  const proceedLabel = activeStep === 'payments' ? 'Confirmar venta' : 'Siguiente';
  const editorSection = (
    <>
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
    </>
  );
  const historySection = (
    <DataGrid
      rows={paginatedVentas}
      columns={historyColumns}
      getRowId={(venta) => venta.id}
      loading={loadingFacturador && isTurnoFlow}
      error={historyError}
      loadingLabel="Cargando historial de ventas..."
      emptyTitle={scope === 'account' ? 'No hay facturas registradas todavía.' : 'No hay facturas registradas en esta sucursal.'}
      emptyDescription={scope === 'account' ? 'Todavía no se generaron ventas para esta cuenta.' : 'Todavía no se generaron ventas para esta sucursal.'}
      noResultsTitle="No encontramos resultados con esos filtros."
      noResultsDescription="Probá cambiando la búsqueda, los filtros por campo o el orden actual."
      searchValue={historySearch}
      searchPlaceholder="Buscar por cliente, profesional, estado o observación"
      onSearchChange={setHistorySearch}
      filters={historyFilters}
      filtersSlot={historyFiltersSlot}
      toolbarActions={historyToolbarActions}
      rowActions={historyRowActions}
      sort={historySort}
      onSortChange={setHistorySort}
      pagination={{
        page: historyPage,
        pageSize: historyPageSize,
        total: visibleVentas.length,
        pageSizeOptions: [10, 25, 50, 100],
        onPageChange: setHistoryPage,
        onPageSizeChange: (pageSize) => {
          setHistoryPageSize(pageSize);
          setHistoryPage(1);
        },
      }}
      hasActiveFilters={hasActiveHistoryFilters}
      mobileCardTitle={(venta) => resolveCustomerLabel(venta)}
      mobileCardDescription={(venta) => `${formatSaleDate(venta.fecha)} · ${venta.estado}`}
    />
  );

  async function load() {
    try {
      setHistoryError(null);
      const requests = [
        api.get('/ventas', { params: { scope } }),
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
      setHistoryError(describeApiError(loadError, { fallback: 'No pudimos cargar el historial de ventas.' }).message);
    }
  }

  useEffect(() => {
    void load();
  }, [activeSucursalId, canUseInventoryProducts, scope]);

  useEffect(() => {
    if (!canUseAccountScope && scope !== 'active') {
      setScope('active');
    }
  }, [canUseAccountScope, scope]);

  useEffect(() => {
    if (searchParams.get('turnoId') || searchParams.get('new') === '1') {
      setEditorVisible(true);
    }
  }, [searchParams]);

  useEffect(() => {
    setHistoryPage(1);
  }, [historyAmountMax, historyAmountMin, historyBarberId, historyBranchId, historyClientId, historyDateFrom, historyDateTo, historyPageSize, historyPaymentMethod, historySearch, historyStatus, scope]);

  useEffect(() => {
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
    setEditorVisible(false);

    const nextParams = new URLSearchParams(searchParams);
    if (nextParams.has('turnoId')) {
      nextParams.delete('turnoId');
    }
    if (nextParams.has('new')) {
      nextParams.delete('new');
    }
    setSearchParams(nextParams, { replace: true });
  }, [activeSucursalId]);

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
    setEditorVisible(true);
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
    setEditorVisible(true);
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
    nextParams.set('new', '1');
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

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <p className="text-sm uppercase tracking-[0.2em] text-copper">Ventas</p>
          <h1 className="font-display text-4xl text-ink">{isEditorMode ? 'Facturador' : 'Ventas registradas'}</h1>
          <p className="mt-2 max-w-3xl text-sm text-stone-600">
            {!isEditorMode
              ? 'Entrando desde el menú, el historial pasa al frente. Desde acá podés filtrar, ordenar, abrir una venta existente o iniciar una nueva cuando haga falta.'
              : scope === 'account'
              ? 'Estás facturando en la sucursal activa, pero el historial muestra ventas de toda la cuenta. Las acciones operativas siguen limitadas a esta sucursal.'
              : activeBranch
              ? `Estás facturando dentro de ${activeBranch.nombre}. Si llegaste desde un turno, este formulario mantiene los datos precargados.`
              : 'Guiá la carga por pasos y mantené el resumen de la operación siempre a la vista para cobrar con claridad.'}
          </p>
        </div>
        <div className="flex flex-col gap-3 sm:flex-row">
          {canUseAccountScope ? (
            <select className="rounded-2xl border border-stone-300 bg-white px-4 py-3 text-sm font-semibold text-stone-700" value={scope} onChange={(e) => setScope(e.target.value as 'active' | 'account')}>
              <option value="active">Historial de sucursal activa</option>
              <option value="account">Historial de toda la cuenta</option>
            </select>
          ) : null}
          {isEditorMode ? <button className="rounded-2xl border border-stone-300 bg-white px-4 py-3 text-sm font-semibold text-stone-700" onClick={() => setEditorVisible(false)}>Ver historial</button> : null}
        </div>
      </div>

      {error ? <DismissibleErrorNotice error={error} onDismiss={() => setError(null)} /> : null}

      {isEditorMode ? (
        <>
          {editorSection}
          <div className="space-y-3">
            <div>
              <p className="text-sm uppercase tracking-[0.18em] text-copper">Historial</p>
              <h2 className="font-display text-3xl text-ink">Ventas registradas</h2>
            </div>
            {historySection}
          </div>
        </>
      ) : historySection}
    </div>
  );
}
