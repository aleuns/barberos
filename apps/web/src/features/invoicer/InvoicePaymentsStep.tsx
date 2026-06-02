import { PaymentsTable } from './PaymentsTable';
import type { PaymentDraftState, PaymentEntry } from './types';

type InvoicePaymentsStepProps = {
  paymentDraft: PaymentDraftState;
  payments: PaymentEntry[];
  total: number;
  totalPaid: number;
  pending: number;
  change: number;
  onChangeDraft: (patch: Partial<PaymentDraftState>) => void;
  onAddPayment: () => void;
  onRemovePayment: (id: string) => void;
  disabled?: boolean;
};

export function InvoicePaymentsStep({ paymentDraft, payments, total, totalPaid, pending, change, onChangeDraft, onAddPayment, onRemovePayment, disabled = false }: InvoicePaymentsStepProps) {
  return (
    <div className="rounded-[2rem] border border-stone-200 bg-white p-6 shadow-sm">
      <div>
        <p className="text-sm uppercase tracking-[0.18em] text-copper">Paso 3</p>
        <h2 className="font-display text-3xl text-ink">Cobros</h2>
        <p className="mt-2 text-sm text-stone-600">Definí uno o varios medios de pago antes de confirmar la venta. La suma de cobros no puede superar el total.</p>
      </div>

      <div className="mt-5 rounded-[1.75rem] border border-stone-200 bg-stone-50 p-5">
        <p className="font-semibold text-ink">Agregar cobro</p>
        <div className="mt-4 grid gap-3 lg:grid-cols-[160px,170px,minmax(0,1fr),minmax(0,1fr),auto]">
          <input disabled={disabled} type="date" className="rounded-2xl border border-stone-300 px-4 py-3 disabled:bg-stone-100" value={paymentDraft.fecha} onChange={(event) => onChangeDraft({ fecha: event.target.value })} />
          <select disabled={disabled} className="rounded-2xl border border-stone-300 px-4 py-3 disabled:bg-stone-100" value={paymentDraft.medioPago} onChange={(event) => onChangeDraft({ medioPago: event.target.value })}>
            <option value="EFECTIVO">Efectivo</option>
            <option value="MERCADO_PAGO">Mercado Pago</option>
            <option value="TARJETA_CREDITO">Tarjeta</option>
            <option value="TRANSFERENCIA">Transferencia</option>
            <option value="CUENTA_CORRIENTE">Cuenta corriente</option>
          </select>
          <input disabled={disabled} type="number" min={0} className="rounded-2xl border border-stone-300 px-4 py-3 disabled:bg-stone-100" placeholder="Importe" value={paymentDraft.monto} onChange={(event) => onChangeDraft({ monto: event.target.value })} />
          <input disabled={disabled} className="rounded-2xl border border-stone-300 px-4 py-3 disabled:bg-stone-100" placeholder="Referencia o comprobante" value={paymentDraft.referencia} onChange={(event) => onChangeDraft({ referencia: event.target.value })} />
          <button type="button" disabled={disabled} aria-label="Agregar cobro" className="rounded-2xl bg-copper px-4 py-3 text-lg font-bold leading-none text-white disabled:opacity-50 lg:self-start" onClick={onAddPayment}>
            +
          </button>
        </div>
      </div>

      <div className="mt-5 grid gap-3 md:grid-cols-4">
        <div className="rounded-2xl border border-stone-200 bg-white px-4 py-3">
          <p className="text-xs uppercase tracking-[0.18em] text-stone-500">Total venta</p>
          <p className="mt-2 text-xl font-semibold text-ink">$ {total}</p>
        </div>
        <div className="rounded-2xl border border-stone-200 bg-white px-4 py-3">
          <p className="text-xs uppercase tracking-[0.18em] text-stone-500">Total cobrado</p>
          <p className="mt-2 text-xl font-semibold text-ink">$ {totalPaid}</p>
        </div>
        <div className="rounded-2xl border border-stone-200 bg-white px-4 py-3">
          <p className="text-xs uppercase tracking-[0.18em] text-stone-500">Pendiente</p>
          <p className={`mt-2 text-xl font-semibold ${pending ? 'text-red-600' : 'text-emerald-600'}`}>$ {pending}</p>
        </div>
        <div className="rounded-2xl border border-stone-200 bg-white px-4 py-3">
          <p className="text-xs uppercase tracking-[0.18em] text-stone-500">Excedente</p>
          <p className={`mt-2 text-xl font-semibold ${change ? 'text-red-600' : 'text-ink'}`}>$ {change}</p>
        </div>
      </div>

      <div className="mt-5">
        <p className="mb-3 font-semibold text-ink">Cobros cargados</p>
        {payments.length ? <PaymentsTable payments={payments} onRemove={onRemovePayment} disabled={disabled} /> : <div className="rounded-[1.5rem] border border-dashed border-stone-300 bg-stone-50 px-4 py-8 text-sm text-stone-500">Todavía no agregaste cobros a la venta.</div>}
      </div>
    </div>
  );
}