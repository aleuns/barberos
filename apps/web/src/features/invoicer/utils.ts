import { formatLocalDateInputValue } from '@barberos/shared';
import type { DraftItemState, InvoiceStep, PaymentDraftState, PaymentEntry, TurnoDraftSummary, Venta, VentaFormState, VentaItem } from './types';

export const invoiceSteps: Array<{ id: InvoiceStep; label: string; shortLabel: string }> = [
  { id: 'header', label: 'Encabezado', shortLabel: '1' },
  { id: 'items', label: 'Items', shortLabel: '2' },
  { id: 'payments', label: 'Cobros', shortLabel: '3' },
];

export function todayString() {
  return formatLocalDateInputValue(new Date());
}

function makeLocalId(prefix: string) {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export function createEmptyVentaForm(): VentaFormState {
  return {
    id: '',
    clienteId: '',
    turnoId: '',
    barberoId: '',
    fecha: todayString(),
    observacion: '',
  };
}

export function createEmptyDraftItem(): DraftItemState {
  return {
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
}

export function createEmptyPaymentDraft(): PaymentDraftState {
  return {
    fecha: todayString(),
    medioPago: 'EFECTIVO',
    monto: '',
    referencia: '',
  };
}

export function paymentMethodLabel(medioPago: string) {
  switch (medioPago) {
    case 'EFECTIVO':
      return 'Efectivo';
    case 'MERCADO_PAGO':
      return 'Mercado Pago';
    case 'TARJETA_DEBITO':
      return 'Tarjeta débito';
    case 'TARJETA_CREDITO':
      return 'Tarjeta';
    case 'TRANSFERENCIA':
      return 'Transferencia';
    case 'CUENTA_CORRIENTE':
      return 'Cuenta corriente';
    default:
      return medioPago;
  }
}

export function buildTurnoSummary(venta: Venta): TurnoDraftSummary | null {
  if (!venta.turnoId && !venta.turno) {
    return null;
  }

  return {
    id: venta.turno?.id || venta.turnoId || '',
    fecha: venta.turno?.fecha || venta.fecha,
    horaInicio: venta.turno?.horaInicio || null,
    horaFin: venta.turno?.horaFin || null,
    clienteNombre: venta.turno?.cliente ? `${venta.turno.cliente.nombre} ${venta.turno.cliente.apellido}` : venta.cliente ? `${venta.cliente.nombre} ${venta.cliente.apellido}` : null,
    barberoNombre: venta.turno?.barbero ? `${venta.turno.barbero.nombre} ${venta.turno.barbero.apellido}` : venta.barbero ? `${venta.barbero.nombre} ${venta.barbero.apellido}` : null,
    servicioNombre: venta.turno?.servicio?.nombre || venta.items.find((item) => item.tipoItem === 'SERVICIO')?.descripcion || null,
  };
}

export function hydrateVentaState(venta: Venta) {
  const form: VentaFormState = {
    id: venta.id,
    clienteId: venta.clienteId || '',
    turnoId: venta.turnoId || '',
    barberoId: venta.barberoId || '',
    fecha: venta.fecha.slice(0, 10),
    observacion: venta.observacion || '',
  };

  const items = venta.items.map((item) => ({
    ...item,
    servicioId: item.servicioId || '',
    productoId: item.productoId || '',
    barberoId: item.barberoId || '',
  }));

  const firstServiceItem = items.find((item) => item.tipoItem === 'SERVICIO' && item.servicioId);
  const draftItem: DraftItemState = firstServiceItem
    ? {
        ...createEmptyDraftItem(),
        tipoItem: 'SERVICIO',
        servicioId: firstServiceItem.servicioId || '',
        barberoId: firstServiceItem.barberoId || venta.barberoId || '',
        descripcion: firstServiceItem.descripcion,
        cantidad: firstServiceItem.cantidad,
        precioUnitario: firstServiceItem.precioUnitario,
        descuento: firstServiceItem.descuento,
        subtotal: firstServiceItem.subtotal,
      }
    : createEmptyDraftItem();

  const persistedPayments: PaymentEntry[] = venta.cobros.map((payment) => ({
    id: payment.id,
    fecha: payment.fecha.slice(0, 10),
    medioPago: payment.medioPago,
    monto: payment.monto,
    referencia: '',
    persisted: true,
  }));

  return {
    form,
    items,
    draftItem,
    persistedPayments,
    turnoSummary: buildTurnoSummary(venta),
  };
}

export function createPaymentEntry(draft: PaymentDraftState): PaymentEntry {
  return {
    id: makeLocalId('payment'),
    fecha: draft.fecha,
    medioPago: draft.medioPago,
    monto: Number(draft.monto || 0),
    referencia: draft.referencia,
  };
}

export function calculateDiscountTotal(items: VentaItem[]) {
  return items.reduce((total, item) => total + item.descuento, 0);
}

export function calculateSubtotal(items: VentaItem[]) {
  return items.reduce((total, item) => total + item.subtotal, 0);
}

export function calculatePaidTotal(payments: PaymentEntry[]) {
  return payments.reduce((total, payment) => total + payment.monto, 0);
}

export function calculatePaymentState(total: number, payments: PaymentEntry[]) {
  const paid = calculatePaidTotal(payments);
  const hasCuentaCorriente = payments.some((payment) => payment.medioPago === 'CUENTA_CORRIENTE' && payment.monto > 0);
  const isOverpaid = paid > total;

  return {
    paid,
    pending: Math.max(total - paid, 0),
    change: Math.max(paid - total, 0),
    isOverpaid,
    hasCuentaCorriente,
    canConfirm: total > 0 && payments.length > 0 && !isOverpaid && (paid === total || hasCuentaCorriente),
  };
}

export function getOriginLabel(turnoSummary: TurnoDraftSummary | null) {
  return turnoSummary ? 'Turno' : 'Venta manual';
}

export function getWorkflowStatus(activeStep: InvoiceStep, turnoSummary: TurnoDraftSummary | null, total: number, canConfirm: boolean, saleStatus?: string | null) {
  if (saleStatus && saleStatus !== 'BORRADOR') {
    return saleStatus;
  }

  if (turnoSummary && activeStep === 'header') {
    return 'Preventa preparada';
  }

  if (activeStep === 'header') {
    return 'Pendiente';
  }

  if (activeStep === 'items') {
    return 'En facturación';
  }

  if (total <= 0) {
    return 'Sin total válido';
  }

  return canConfirm ? 'Lista para confirmar' : 'Cobro pendiente';
}

export function validateHeader(form: VentaFormState) {
  if (!form.clienteId) {
    return 'Seleccioná un cliente antes de continuar.';
  }

  if (!form.barberoId) {
    return 'Seleccioná un barbero antes de continuar.';
  }

  if (!form.fecha) {
    return 'Elegí una fecha válida para la venta.';
  }

  return null;
}

export function validateItems(items: VentaItem[], total: number) {
  if (!items.length) {
    return 'Agregá al menos un item antes de continuar.';
  }

  const invalidServiceIndex = items.findIndex((item) => item.tipoItem === 'SERVICIO' && !item.servicioId);
  if (invalidServiceIndex >= 0) {
    return `El item ${invalidServiceIndex + 1} es un servicio y necesita un servicio válido.`;
  }

  if (total <= 0) {
    return 'El total de la venta debe ser mayor a cero.';
  }

  return null;
}

export function validatePayments(total: number, payments: PaymentEntry[]) {
  const paymentState = calculatePaymentState(total, payments);

  if (!payments.length) {
    return 'Agregá al menos un cobro antes de confirmar la venta.';
  }

   if (paymentState.isOverpaid) {
    return 'Los cobros no pueden superar el total de la venta.';
  }

  if (!paymentState.canConfirm) {
    return 'El cobro es insuficiente. Completalo o cargá un importe en cuenta corriente para dejar saldo pendiente.';
  }

  return null;
}