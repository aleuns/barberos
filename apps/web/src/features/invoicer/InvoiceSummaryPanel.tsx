import type { InvoiceStep, PaymentEntry, TurnoDraftSummary, Venta, VentaFormState, VentaItem } from './types';
import { calculateDiscountTotal, getOriginLabel, getWorkflowStatus, paymentMethodLabel } from './utils';

type InvoiceSummaryPanelProps = {
  form: VentaFormState;
  customerName: string;
  barberName: string;
  turnoSummary: TurnoDraftSummary | null;
  items: VentaItem[];
  payments: PaymentEntry[];
  subtotal: number;
  total: number;
  totalPaid: number;
  pending: number;
  change: number;
  canGoBack: boolean;
  canProceed: boolean;
  activeStep: InvoiceStep;
  currentSale: Venta | null;
  proceedLabel: string;
  proceedDisabledReason: string | null;
  onBack: () => void;
  onProceed: () => void;
  onSaveDraft: () => void;
  footerSecondaryAction?: { label: string; onClick: () => void };
  disableProceed?: boolean;
  disableDraft?: boolean;
};

export function InvoiceSummaryPanel({ form, customerName, barberName, turnoSummary, items, payments, subtotal, total, totalPaid, pending, change, canGoBack, canProceed, activeStep, currentSale, proceedLabel, proceedDisabledReason, onBack, onProceed, onSaveDraft, footerSecondaryAction, disableProceed = false, disableDraft = false }: InvoiceSummaryPanelProps) {
  const discountTotal = calculateDiscountTotal(items);
  const status = getWorkflowStatus(activeStep, turnoSummary, total, canProceed, currentSale?.estado ?? null);

  return (
    <aside className="rounded-[2rem] border border-stone-200 bg-white p-6 shadow-sm lg:sticky lg:top-6">
      <div className="border-b border-dashed border-stone-200 pb-4">
        <p className="text-sm uppercase tracking-[0.18em] text-copper">Resumen de venta</p>
        <h2 className="mt-2 font-display text-3xl text-ink">Ticket</h2>
        <div className="mt-4 grid gap-3 rounded-[1.5rem] bg-stone-50 p-4 text-sm text-stone-700">
          <p><span className="font-semibold text-ink">Cliente:</span> {customerName}</p>
          <p><span className="font-semibold text-ink">Barbero:</span> {barberName}</p>
          <p><span className="font-semibold text-ink">Origen:</span> {getOriginLabel(turnoSummary)}</p>
          <p><span className="font-semibold text-ink">Estado:</span> {status}</p>
        </div>
      </div>

      <div className="mt-5 border-b border-dashed border-stone-200 pb-4">
        <div className="mb-3 flex items-center justify-between gap-3">
          <p className="font-semibold text-ink">Items</p>
          <span className="text-sm text-stone-500">{items.length}</span>
        </div>
        <div className="space-y-3">
          {items.length ? items.map((item, index) => (
            <div key={`${item.descripcion}-${index}`} className="flex items-start justify-between gap-3 rounded-2xl bg-stone-50 px-3 py-3 text-sm">
              <div>
                <p className="font-medium text-ink">{item.descripcion}</p>
                <p className="mt-1 text-stone-500">{item.tipoItem} · {item.cantidad} x $ {item.precioUnitario}</p>
              </div>
              <span className="font-semibold text-ink">$ {item.subtotal}</span>
            </div>
          )) : <p className="text-sm text-stone-500">Sin items cargados.</p>}
        </div>
      </div>

      <div className="mt-5 border-b border-dashed border-stone-200 pb-4">
        <p className="mb-3 font-semibold text-ink">Cobros</p>
        <div className="space-y-3">
          {payments.length ? payments.map((payment) => (
            <div key={payment.id} className="flex items-start justify-between gap-3 rounded-2xl bg-stone-50 px-3 py-3 text-sm">
              <div>
                <p className="font-medium text-ink">{paymentMethodLabel(payment.medioPago)}</p>
                <p className="mt-1 text-stone-500">{payment.referencia || 'Sin referencia'}</p>
              </div>
              <span className="font-semibold text-ink">$ {payment.monto}</span>
            </div>
          )) : <p className="text-sm text-stone-500">Todavía no hay cobros cargados.</p>}
        </div>
      </div>

      <div className="mt-5 space-y-2 text-sm text-stone-700">
        <div className="flex items-center justify-between"><span>Subtotal</span><span className="font-semibold text-ink">$ {subtotal}</span></div>
        <div className="flex items-center justify-between"><span>Descuentos</span><span className="font-semibold text-ink">$ {discountTotal}</span></div>
        <div className="flex items-center justify-between text-base"><span className="font-semibold text-ink">Total</span><span className="font-semibold text-ink">$ {total}</span></div>
        <div className="flex items-center justify-between"><span>Total cobrado</span><span className="font-semibold text-ink">$ {totalPaid}</span></div>
        <div className="flex items-center justify-between"><span>Pendiente</span><span className={`font-semibold ${pending ? 'text-red-600' : 'text-emerald-600'}`}>$ {pending}</span></div>
        <div className="flex items-center justify-between"><span>Excedente</span><span className={`font-semibold ${change ? 'text-red-600' : 'text-ink'}`}>$ {change}</span></div>
      </div>

      <div className="mt-6 space-y-3">
        {proceedDisabledReason ? <p className="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">{proceedDisabledReason}</p> : null}
        <div className="flex flex-wrap gap-2">
          <button type="button" disabled={!canGoBack} className="rounded-2xl border border-stone-300 px-4 py-3 text-sm font-semibold text-stone-700 disabled:cursor-not-allowed disabled:opacity-50" onClick={onBack}>Atrás</button>
          <button type="button" disabled={disableDraft} className="rounded-2xl border border-copper/30 bg-copper/10 px-4 py-3 text-sm font-semibold text-copper disabled:opacity-50" onClick={onSaveDraft}>Guardar borrador</button>
          {footerSecondaryAction ? <button type="button" className="rounded-2xl border border-stone-300 px-4 py-3 text-sm font-semibold text-stone-700" onClick={footerSecondaryAction.onClick}>{footerSecondaryAction.label}</button> : null}
        </div>
        <button type="button" disabled={disableProceed} className="w-full rounded-2xl bg-ink px-5 py-4 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50" onClick={onProceed}>{proceedLabel}</button>
      </div>
    </aside>
  );
}