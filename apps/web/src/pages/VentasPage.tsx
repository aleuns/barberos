import { useEffect, useMemo, useRef, useState } from 'react';
import { formatLocalDateInputValue, getMedioPagoLabel } from '@barberos/shared';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { DismissibleErrorNotice } from '../components/DismissibleErrorNotice';
import { InvoiceHeaderStep } from '../features/invoicer/InvoiceHeaderStep';
import { InvoiceItemsStep } from '../features/invoicer/InvoiceItemsStep';
import { InvoicePaymentsStep } from '../features/invoicer/InvoicePaymentsStep';
import { StepActionBar } from '../features/invoicer/StepActionBar';
import { InvoiceStepper } from '../features/invoicer/InvoiceStepper';
import { InvoiceSummaryPanel } from '../features/invoicer/InvoiceSummaryPanel';
import type { DraftItemState, InvoiceStep, PaymentEntry, Producto, Venta, VentaItem } from '../features/invoicer/types';
import { calculatePaidTotal, calculatePaymentState, calculateSubtotal, createEmptyDraftItem, createEmptyPaymentDraft, createEmptyVentaForm, createPaymentEntry, hydrateVentaState, invoiceSteps, validateHeader, validateItems, validatePayments } from '../features/invoicer/utils';
import { api } from '../lib/api';
import { accountHasFeature } from '../lib/accountPlan';
import { useAuth } from '../lib/auth';
import { describeApiError, type ApiErrorDescriptor } from '../lib/humanizeApiError';
import { resolveInsightsRole } from '../lib/insights';
import { canAccessPermission } from '../lib/permissions';
import { DataGrid, type DataGridColumn, type DataGridRowAction, type DataGridSortState, type DataGridToolbarAction } from '../shared/components/DataGrid';
import { useMobileOperationalChrome } from '../shared/mobile/MobileOperationalChromeContext';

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

function formatDateInputValue(date: Date) {
  return formatLocalDateInputValue(date);
}

function hasOpeningCashSignal(payload: unknown) {
  if (!payload || typeof payload !== 'object') {
    return false;
  }

  const data = payload as { movimientos?: Array<{ descripcion?: string | null }> };
  if (!Array.isArray(data.movimientos)) {
    return false;
  }

  return data.movimientos.some((movement) => {
    const description = movement.descripcion?.trim().toLowerCase() ?? '';
    return description.includes('saldo inicial') || description.includes('apertura de caja');
  });
}

function resolveDefaultHistoryRange() {
  const today = new Date();
  const fromDate = new Date(today);
  fromDate.setDate(fromDate.getDate() - 45);

  return {
    from: formatDateInputValue(fromDate),
    to: formatDateInputValue(today),
  };
}

function resolvePaymentSummary(venta: Venta) {
  if (!venta.cobros.length) {
    return 'Sin cobros';
  }

  const methods = [...new Set(venta.cobros.map((payment) => getMedioPagoLabel(payment.medioPago)).filter(Boolean))];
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

type HistorySearchTarget = 'all' | 'cliente' | 'profesional' | 'sucursal' | 'estado' | 'medioPago';
type MobileSalesMode = 'list' | 'editor';
type MobileInvoiceStep = InvoiceStep | 'summary';

const mobileStepLabels: Record<MobileInvoiceStep, string> = {
  header: 'Encabezado',
  items: 'Items',
  payments: 'Cobros',
  summary: 'Resumen',
};

function useIsMobileLayout() {
  const [isMobile, setIsMobile] = useState(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return false;
    }

    return window.matchMedia('(max-width: 1023px)').matches;
  });

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return;
    }

    const mediaQuery = window.matchMedia('(max-width: 1023px)');
    const onChange = (event: MediaQueryListEvent) => setIsMobile(event.matches);

    setIsMobile(mediaQuery.matches);
    if (typeof mediaQuery.addEventListener === 'function') {
      mediaQuery.addEventListener('change', onChange);
      return () => mediaQuery.removeEventListener('change', onChange);
    }

    mediaQuery.addListener(onChange);
    return () => mediaQuery.removeListener(onChange);
  }, []);

  return isMobile;
}

function resolveVentaSearchValue(venta: Venta, target: HistorySearchTarget, sucursales: Array<{ id: string; nombre: string }>) {
  if (target === 'cliente') {
    return resolveCustomerLabel(venta);
  }

  if (target === 'profesional') {
    return resolveBarberLabel(venta);
  }

  if (target === 'sucursal') {
    return venta.sucursalId ? sucursales.find((item) => item.id === venta.sucursalId)?.nombre ?? '' : 'Sin sucursal';
  }

  if (target === 'estado') {
    return venta.estado;
  }

  if (target === 'medioPago') {
    return resolvePaymentSummary(venta);
  }

  return [
    resolveCustomerLabel(venta),
    resolveBarberLabel(venta),
    venta.estado,
    venta.sucursalId ? sucursales.find((item) => item.id === venta.sucursalId)?.nombre ?? '' : '',
    resolvePaymentSummary(venta),
    String(venta.total),
    String(venta.saldoPendiente),
    venta.observacion || '',
  ].join(' ');
}

const historySearchPlaceholderByTarget: Record<HistorySearchTarget, string> = {
  all: 'Buscar en cliente, profesional, sucursal, estado u observacion',
  cliente: 'Buscar por nombre del cliente',
  profesional: 'Buscar por nombre del profesional',
  sucursal: 'Buscar por nombre de la sucursal',
  estado: 'Buscar por estado de la venta',
  medioPago: 'Buscar por medio de pago',
};

export function VentasPage() {
  const defaultHistoryRange = useMemo(resolveDefaultHistoryRange, []);
  const { account, barberias, activeBarberiaId, sucursales, activeSucursalId, user, allSucursales, isPlatformSuperadmin, effectiveRole } = useAuth();
  const navigate = useNavigate();
  const isMobileLayout = useIsMobileLayout();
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
  const [openingCashConfigured, setOpeningCashConfigured] = useState<boolean | null>(null);
  const [scope, setScope] = useState<'active' | 'account'>('active');
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);
  const [draftScope, setDraftScope] = useState<'active' | 'account'>('active');
  const [draftHistorySearch, setDraftHistorySearch] = useState('');
  const [editorVisible, setEditorVisible] = useState(() => Boolean(searchParams.get('turnoId')) || searchParams.get('new') === '1');
  const [mobileMode, setMobileMode] = useState<MobileSalesMode>(() => Boolean(searchParams.get('turnoId')) || searchParams.get('new') === '1' ? 'editor' : 'list');
  const [mobileStep, setMobileStep] = useState<MobileInvoiceStep>('header');
  const [historySearch, setHistorySearch] = useState('');
  const [historySearchTarget, setHistorySearchTarget] = useState<HistorySearchTarget>('all');
  const [historyDateFrom] = useState(defaultHistoryRange.from);
  const [historyDateTo] = useState(defaultHistoryRange.to);
  const [historySort, setHistorySort] = useState<DataGridSortState>({ columnId: 'fecha', direction: 'desc' });
  const [historyPage, setHistoryPage] = useState(1);
  const [historyPageSize, setHistoryPageSize] = useState(10);
  const hasMountedSucursalState = useRef(false);
  const canUseInventoryProducts = accountHasFeature(account, 'ADVANCED_INVENTORY');
  const role = useMemo(() => resolveInsightsRole({ platformRole: isPlatformSuperadmin ? user?.platformRole : 'USER', barberias, activeBarberiaId }), [activeBarberiaId, barberias, isPlatformSuperadmin, user?.platformRole]);
  const isProfessionalPortal = effectiveRole === 'BARBERO';
  const canCreateProducts = canAccessPermission(effectiveRole, 'inventory');
  const canUseAccountScope = role === 'OWNER' || role === 'SUPERADMIN';
  const activeBranch = useMemo(
    () => allSucursales ? { id: '__all__', nombre: 'Todas las sucursales', activa: true } : sucursales.find((item) => item.id === activeSucursalId) ?? sucursales[0] ?? null,
    [activeSucursalId, allSucursales, sucursales],
  );

  const currentSale = ventas.find((venta) => venta.id === ventaForm.id) || null;
  const allPayments = useMemo(() => [...persistedPayments, ...paymentEntries], [persistedPayments, paymentEntries]);
  const subtotal = useMemo(() => calculateSubtotal(items), [items]);
  const paymentState = useMemo(() => calculatePaymentState(subtotal, allPayments), [subtotal, allPayments]);
  const isReadOnlySale = Boolean(currentSale && currentSale.estado !== 'BORRADOR');
  const isTurnoFlow = Boolean(searchParams.get('turnoId')) || Boolean(turnoSummary);
  const isEditorMode = editorVisible || isTurnoFlow;
  const isMobileEditor = isMobileLayout && mobileMode === 'editor';
  const mobileHistoryFiltersActiveCount = (scope !== 'active' ? 1 : 0) + (historySearch.trim() ? 1 : 0);
  const mobileStepIndex = (['header', 'items', 'payments', 'summary'] as MobileInvoiceStep[]).findIndex((step) => step === mobileStep);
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
  const hasActiveHistoryFilters = Boolean(historySearch.trim());
  const visibleVentas = useMemo(() => {
    const normalizedSearch = historySearch.trim().toLowerCase();
    const filtered = ventas.filter((venta) => {
      const saleDate = venta.fecha.slice(0, 10);
      if (historyDateFrom && saleDate < historyDateFrom) {
        return false;
      }

      if (historyDateTo && saleDate > historyDateTo) {
        return false;
      }

      if (!normalizedSearch) {
        return true;
      }

      return resolveVentaSearchValue(venta, historySearchTarget, sucursales).toLowerCase().includes(normalizedSearch);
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
  }, [historyDateFrom, historyDateTo, historySearch, historySearchTarget, historySort, sucursales, ventas]);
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
      searchable: true,
      render: (venta) => resolveCustomerLabel(venta),
    },
    {
      id: 'profesional',
      header: 'Profesional',
      sortable: true,
      searchable: true,
      render: (venta) => resolveBarberLabel(venta),
      hiddenOnMobile: true,
    },
    {
      id: 'sucursal',
      header: 'Sucursal',
      sortable: true,
      searchable: true,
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
      searchable: true,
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
      searchable: true,
      render: (venta) => resolvePaymentSummary(venta),
      hiddenOnMobile: true,
    },
  ], [sucursales]);
  const historyRowActions = useMemo<DataGridRowAction<Venta>[]>(() => [
    {
      id: 'abrir',
      label: 'Abrir',
      onClick: (venta) => openSaleEditor(venta, 'header', 'header'),
      disabled: (venta) => Boolean(venta.sucursalId && venta.sucursalId !== activeSucursalId),
      variant: 'primary',
    },
    {
      id: 'cobrar',
      label: 'Cobrar',
      onClick: (venta) => openSaleEditor(venta, venta.saldoPendiente > 0 ? 'payments' : 'header', venta.saldoPendiente > 0 ? 'payments' : 'header'),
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
      label: isMobileLayout ? 'Nueva venta' : 'Registrar venta',
      onClick: openNewSale,
      variant: 'primary',
    },
  ], [isMobileLayout, searchParams]);

  useEffect(() => {
    if (!mobileFiltersOpen) {
      setDraftScope(scope);
      setDraftHistorySearch(historySearch);
    }
  }, [historySearch, mobileFiltersOpen, scope]);
  const proceedDisabledReason = activeStep === 'payments'
    ? validatePayments(subtotal, allPayments)
    : activeStep === 'items'
      ? validateItems(items, subtotal)
      : validateHeader(ventaForm);
  const proceedLabel = activeStep === 'payments' ? 'Confirmar venta' : 'Siguiente';
  const startedFromTurnos = Boolean(searchParams.get('turnoId'));
  const exitEditorLabel = startedFromTurnos ? 'Cancelar facturación' : 'Volver a ventas';
  const editorStepContent = (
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
          onCreateProduct={canCreateProducts ? () => navigate('/app/productos?new=1&returnTo=ventas') : undefined}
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
  );
  const desktopSummaryPanel = (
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
      onBack={activeStep === 'header' ? exitEditor : handleBackStep}
      onProceed={() => activeStep === 'payments' ? void handleConfirmSale() : handleNextStep()}
      onSaveDraft={() => void handleSaveDraft()}
      backActionLabel={activeStep === 'header' ? exitEditorLabel : 'Atrás'}
      disableProceed={submitting || Boolean(proceedDisabledReason) || isReadOnlySale}
      disableDraft={submitting || isReadOnlySale}
    />
  );
  const editorSection = (
    <>
      <InvoiceStepper activeStep={activeStep} maxUnlockedStepIndex={maxUnlockedStepIndex} onSelectStep={goToStep} />

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr),360px] lg:items-start">
        <div className="space-y-6">{editorStepContent}</div>

        <div className="hidden lg:block">
          {desktopSummaryPanel}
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
      emptyTitle="Todavía no registraste ventas"
      emptyDescription="Cuando atiendas un turno o cobres un servicio, la operación aparecerá acá. Podés empezar registrando una venta manual."
      noResultsTitle="No encontramos resultados con esos filtros."
      noResultsDescription={`Probá con otro seeker o ampliamos el rango. Por ahora se muestran los ultimos 45 dias hasta ${historyDateTo}.`}
      searchValue={isMobileLayout ? undefined : historySearch}
      searchPlaceholder={isMobileLayout ? undefined : historySearchPlaceholderByTarget[historySearchTarget]}
      onSearchChange={isMobileLayout ? undefined : setHistorySearch}
      searchTargetColumnId={historySearchTarget === 'all' ? null : historySearchTarget}
      onSearchTargetChange={isMobileLayout ? undefined : (columnId) => setHistorySearchTarget((columnId as HistorySearchTarget | null) ?? 'all')}
      toolbarActions={isMobileLayout ? undefined : historyToolbarActions}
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
      density="compact"
      rowActionsWrap={false}
      hasActiveFilters={hasActiveHistoryFilters || scope !== 'active'}
      mobileCardTitle={(venta) => resolveCustomerLabel(venta)}
      mobileCardDescription={(venta) => `${formatSaleDate(venta.fecha)} · ${venta.estado}`}
    />
  );
  const mobileEditorSection = (
    <section className="space-y-4" aria-label="Editor de venta móvil">
      <div className="rounded-3xl border border-stone-200 bg-white p-5 shadow-sm">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-sm uppercase tracking-[0.18em] text-copper">Facturador móvil</p>
            <h2 className="mt-2 font-display text-3xl text-ink">Paso {mobileStepIndex + 1}: {mobileStepLabels[mobileStep]}</h2>
          </div>
          <button type="button" className="rounded-2xl border border-stone-300 px-4 py-3 text-sm font-semibold text-stone-700" onClick={exitEditor}>
            {exitEditorLabel}
          </button>
        </div>
        <p className="mt-3 text-sm text-stone-600">{mobileStep === 'summary' ? 'Revisá el ticket antes de confirmar.' : 'Completá los pasos para registrar el cobro.'}</p>
        <ol className="mt-4 grid grid-cols-4 gap-2" aria-label="Pasos del facturador móvil">
          {(['header', 'items', 'payments', 'summary'] as MobileInvoiceStep[]).map((step, index) => (
            <li key={step}>
              <div
                aria-current={mobileStep === step ? 'step' : undefined}
                className={`rounded-2xl border px-3 py-3 text-center text-xs font-semibold ${mobileStep === step ? 'border-ink bg-ink text-white' : index < mobileStepIndex ? 'border-copper/30 bg-copper/10 text-copper' : 'border-stone-200 bg-stone-50 text-stone-500'}`}
              >
                <span className="block text-[11px] uppercase tracking-[0.16em]">Paso {index + 1}</span>
                <span className="mt-1 block">{mobileStepLabels[step]}</span>
              </div>
            </li>
          ))}
        </ol>
      </div>

      {mobileStep === 'summary' ? (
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
          canGoBack
          canProceed={!proceedDisabledReason}
          activeStep="payments"
          currentSale={currentSale}
          proceedLabel={proceedLabel}
          proceedDisabledReason={proceedDisabledReason}
          onBack={handleMobileBack}
          onProceed={() => void handleConfirmSale()}
          onSaveDraft={() => void handleSaveDraft()}
          backActionLabel="Atrás"
          disableProceed={submitting || Boolean(proceedDisabledReason) || isReadOnlySale}
          disableDraft={submitting || isReadOnlySale}
        />
      ) : (
        <>
          <div className="rounded-3xl border border-stone-200 bg-white p-4 pb-[calc(env(safe-area-inset-bottom,0px)+6.5rem)] shadow-sm">{editorStepContent}</div>
          <StepActionBar
            stickyMobile
            leftAction={{ label: mobileStep === 'header' ? exitEditorLabel : 'Atrás', onClick: mobileStep === 'header' ? exitEditor : handleMobileBack }}
            secondaryAction={{ label: 'Guardar borrador', onClick: () => void handleSaveDraft(), disabled: submitting || isReadOnlySale, tone: 'accent' }}
            primaryAction={{ label: 'Siguiente', onClick: handleMobileNext, disabled: submitting }}
          />
        </>
      )}
    </section>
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
    let cancelled = false;

    void api.get('/caja/diaria', { params: { fecha: formatDateInputValue(new Date()), scope: 'active' } }).then((response) => {
      if (!cancelled) {
        setOpeningCashConfigured(hasOpeningCashSignal(response.data));
      }
    }).catch(() => {
      if (!cancelled) {
        setOpeningCashConfigured(null);
      }
    });

    return () => {
      cancelled = true;
    };
  }, [activeSucursalId]);

  useEffect(() => {
    if (!canUseAccountScope && scope !== 'active') {
      setScope('active');
    }
  }, [canUseAccountScope, scope]);

  useEffect(() => {
    if (searchParams.get('turnoId') || searchParams.get('new') === '1') {
      setEditorVisible(true);
      setMobileMode('editor');
      setMobileStep('header');
    }
  }, [searchParams]);

  useMobileOperationalChrome(useMemo(() => {
    if (!isMobileLayout) {
      return null;
    }

    return {
      title: isMobileEditor ? 'Facturador' : 'Ventas',
      actions: isMobileEditor ? undefined : (
        <>
          <button type="button" className="rounded-2xl border border-stone-300 bg-white px-3 py-2 text-sm font-semibold text-stone-700" onClick={() => {
            setDraftScope(scope);
            setDraftHistorySearch(historySearch);
            setMobileFiltersOpen(true);
          }}>
            Filtros{mobileHistoryFiltersActiveCount ? ` (${mobileHistoryFiltersActiveCount})` : ''}
          </button>
          <button type="button" className="rounded-2xl bg-stone-950 px-4 py-2 text-sm font-semibold text-white" onClick={openNewSale}>
            Nueva venta
          </button>
        </>
      ),
      filtersSheet: isMobileEditor ? null : {
        open: mobileFiltersOpen,
        title: 'Historial de ventas',
        description: 'Buscá ventas y ajustá el alcance del historial sin volver al listado.',
        content: (
          <div className="space-y-4">
            <label className="block rounded-[1.5rem] border border-stone-200 bg-stone-50 px-4 py-3">
              <span className="block text-[11px] font-semibold uppercase tracking-[0.18em] text-stone-500">Buscar</span>
              <input
                type="search"
                value={draftHistorySearch}
                onChange={(event) => setDraftHistorySearch(event.target.value)}
                className="mt-2 w-full rounded-2xl border border-stone-300 bg-white px-4 py-3 text-sm text-ink outline-none"
                placeholder={historySearchPlaceholderByTarget[historySearchTarget]}
              />
            </label>
            {canUseAccountScope ? (
              <label className="block rounded-[1.5rem] border border-stone-200 bg-stone-50 px-4 py-3">
                <span className="block text-[11px] font-semibold uppercase tracking-[0.18em] text-stone-500">Alcance</span>
                <select value={draftScope} onChange={(event) => setDraftScope(event.target.value as 'active' | 'account')} className="mt-2 w-full rounded-2xl border border-stone-300 bg-white px-4 py-3 text-sm font-semibold text-ink outline-none">
                  <option value="active">Historial de sucursal activa</option>
                  <option value="account">Historial de toda la cuenta</option>
                </select>
              </label>
            ) : null}
          </div>
        ),
        activeCount: mobileHistoryFiltersActiveCount,
        onApply: () => {
          setScope(draftScope);
          setHistorySearch(draftHistorySearch);
          setMobileFiltersOpen(false);
        },
        onClear: () => {
          setDraftScope('active');
          setDraftHistorySearch('');
        },
        onClose: () => {
          setDraftScope(scope);
          setDraftHistorySearch(historySearch);
          setMobileFiltersOpen(false);
        },
        clearDisabled: draftScope === 'active' && !draftHistorySearch.trim(),
      },
    };
  }, [canUseAccountScope, draftHistorySearch, draftScope, historySearch, historySearchTarget, isMobileEditor, isMobileLayout, mobileFiltersOpen, mobileHistoryFiltersActiveCount, openNewSale, scope]));

  useEffect(() => {
    setHistoryPage(1);
  }, [historyDateFrom, historyDateTo, historyPageSize, historySearch, historySearchTarget, scope]);

  useEffect(() => {
    if (!hasMountedSucursalState.current) {
      hasMountedSucursalState.current = true;
      return;
    }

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
    setMobileMode('list');
    setMobileStep('header');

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

  function syncEditorSearchParams(nextMode: 'clear' | 'new') {
    const nextParams = new URLSearchParams(searchParams);
    nextParams.delete('turnoId');
    nextParams.delete('new');
    if (nextMode === 'new') {
      nextParams.set('new', '1');
    }
    setSearchParams(nextParams, { replace: true });
  }

  function openNewSale() {
    setEditorVisible(true);
    setMobileMode('editor');
    setMobileStep('header');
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
    syncEditorSearchParams('new');
  }

  function exitEditor() {
    if (startedFromTurnos) {
      const turnoId = turnoSummary?.id || searchParams.get('turnoId');
      navigate(turnoId ? `/app/turnos?selectedTurnoId=${turnoId}` : '/app/turnos');
      return;
    }

    returnToSalesList();
  }

  function returnToSalesList() {
    setEditorVisible(false);
    setMobileMode('list');
    setMobileStep('header');
    setTurnoSummary(null);
    setItemEditingIndex(null);
    syncEditorSearchParams('clear');
  }

  function openSaleEditor(venta: Venta, nextStep: InvoiceStep, nextMobileStep: MobileInvoiceStep) {
    hydrateSale(venta, nextStep);
    setMobileMode('editor');
    setMobileStep(nextMobileStep);
  }

  function resetFacturador() {
    openNewSale();
  }

  function goToMobileStep(nextStep: MobileInvoiceStep) {
    setMobileStep(nextStep);
    if (nextStep !== 'summary') {
      setActiveStep(nextStep);
      setMaxUnlockedStepIndex((current) => Math.max(current, invoiceSteps.findIndex((item) => item.id === nextStep)));
    }
  }

  function handleMobileNext() {
    if (mobileStep === 'summary') {
      return;
    }

    if (mobileStep === 'header') {
      const validationError = validateHeader(ventaForm);
      if (validationError) {
        setError({ message: validationError });
        return;
      }

      setError(null);
      goToMobileStep('items');
      return;
    }

    if (mobileStep === 'items') {
      const validationError = validateItems(items, subtotal);
      if (validationError) {
        setError({ message: validationError });
        return;
      }

      setError(null);
      goToMobileStep('payments');
      return;
    }

    const validationError = validatePayments(subtotal, allPayments);
    if (validationError) {
      setError({ message: validationError });
      return;
    }

    setError(null);
    setMobileStep('summary');
  }

  function handleMobileBack() {
    if (mobileStep === 'summary') {
      goToMobileStep('payments');
      return;
    }

    if (mobileStep === 'payments') {
      goToMobileStep('items');
      return;
    }

    if (mobileStep === 'items') {
      goToMobileStep('header');
      return;
    }

    returnToSalesList();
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

    if (draftItem.tipoItem === 'PRODUCTO' && !draftItem.productoId) {
      setError({ message: 'Seleccioná un producto válido o usá Manual para cargar un concepto libre.' });
      return;
    }

    if (draftItem.cantidad <= 0) {
      setError({ message: 'La cantidad del item debe ser mayor a cero.' });
      return;
    }

    const nextItem: VentaItem = {
      tipoItem: draftItem.tipoItem === 'MANUAL' ? 'PRODUCTO' : draftItem.tipoItem,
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
      tipoItem: item.tipoItem === 'SERVICIO' ? 'SERVICIO' : item.productoId ? 'PRODUCTO' : 'MANUAL',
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
      clienteId: ventaForm.clienteId,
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
      if (isMobileLayout) {
        returnToSalesList();
      }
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

      if (isMobileLayout) {
        returnToSalesList();
      } else {
        resetFacturador();
      }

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
          <p className="text-sm uppercase tracking-[0.2em] text-copper">{isProfessionalPortal ? 'Ventas personales' : 'Ventas'}</p>
          <h1 className="font-display text-4xl text-ink">{isMobileEditor || (!isMobileLayout && isEditorMode) ? (isProfessionalPortal ? 'Mi facturador' : 'Facturador') : (isProfessionalPortal ? 'Mis ventas' : 'Ventas registradas')}</h1>
          <p className="mt-2 max-w-3xl text-sm text-stone-600">
            {isMobileLayout && mobileMode === 'list'
              ? isProfessionalPortal
                ? 'Elegí una venta propia para abrirla o iniciá un nuevo cobro asociado a tu atención.'
                : 'Elegí una venta para abrirla o registrá una nueva.'
              : !isEditorMode
              ? isProfessionalPortal
                ? 'Cerrá cobros propios o retomá atenciones iniciadas desde tus turnos.'
                : 'Registrá ventas manuales o cobrá atenciones iniciadas desde Turnos.'
              : scope === 'account'
              ? 'Estás facturando en la sucursal activa, pero el historial muestra ventas de toda la cuenta. Las acciones operativas siguen limitadas a esta sucursal.'
              : activeBranch
              ? isProfessionalPortal
                ? `Estás facturando dentro de ${activeBranch.nombre}. El historial y las acciones muestran sólo tu producción activa.`
                : `Estás facturando dentro de ${activeBranch.nombre}. Si llegaste desde un turno, este formulario mantiene los datos precargados.`
              : 'Guiá la carga por pasos y mantené el resumen de la operación siempre a la vista para cobrar con claridad.'}
          </p>
        </div>
        {!isMobileLayout ? (
          <div className="flex flex-col gap-3 sm:flex-row">
            {canUseAccountScope ? (
            <select className="rounded-2xl border border-stone-300 bg-white px-4 py-3 text-sm font-semibold text-stone-700" value={scope} onChange={(e) => setScope(e.target.value as 'active' | 'account')}>
              <option value="active">Historial de sucursal activa</option>
              <option value="account">Historial de toda la cuenta</option>
            </select>
            ) : null}
            {!isMobileLayout && isEditorMode ? <button className="rounded-2xl border border-stone-300 bg-white px-4 py-3 text-sm font-semibold text-stone-700" onClick={exitEditor}>{exitEditorLabel}</button> : null}
          </div>
        ) : null}
      </div>

      {error ? <DismissibleErrorNotice error={error} onDismiss={() => setError(null)} /> : null}

      {!isEditorMode && openingCashConfigured === false ? (
        <div className="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          Podés empezar a vender ahora. La caja inicial se puede configurar después desde Caja.
        </div>
      ) : null}

      {isMobileLayout ? (
        mobileMode === 'editor' ? mobileEditorSection : historySection
      ) : isEditorMode ? (
        editorSection
      ) : historySection}
    </div>
  );
}
