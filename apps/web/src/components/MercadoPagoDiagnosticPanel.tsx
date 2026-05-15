import { type MercadoPagoPaymentDiagnostic, type MercadoPagoPreferenceDiagnostic, type MercadoPagoReturnParams } from '../lib/mercadoPagoMessages';

type MercadoPagoDiagnosticPanelProps = {
  queryParams: MercadoPagoReturnParams;
  payment: MercadoPagoPaymentDiagnostic | null;
  preference?: MercadoPagoPreferenceDiagnostic | null;
  loading: boolean;
  error: string;
};

export function MercadoPagoDiagnosticPanel({ queryParams, payment, preference, loading, error }: MercadoPagoDiagnosticPanelProps) {
  if (!import.meta.env.DEV) {
    return null;
  }

  return (
    <div className="mt-6 rounded-3xl border border-sky-400/20 bg-sky-500/10 px-5 py-4 text-sm text-sky-50">
      <p className="text-xs font-semibold uppercase tracking-[0.28em] text-sky-200/90">Diagnóstico Mercado Pago</p>
      <div className="mt-4 space-y-3">
        <div>
          <p className="text-xs uppercase tracking-[0.18em] text-sky-200/70">Query params</p>
          <pre className="mt-2 overflow-x-auto rounded-2xl bg-black/25 p-3 text-xs text-sky-100">{JSON.stringify(queryParams, null, 2)}</pre>
        </div>
        <div>
          <p className="text-xs uppercase tracking-[0.18em] text-sky-200/70">Consulta backend</p>
          {loading ? <p className="mt-2 text-xs text-sky-100">Consultando pago en Mercado Pago...</p> : null}
          {error ? <p className="mt-2 text-xs text-amber-200">{error}</p> : null}
          {payment ? <pre className="mt-2 overflow-x-auto rounded-2xl bg-black/25 p-3 text-xs text-sky-100">{JSON.stringify(payment, null, 2)}</pre> : null}
          {preference ? <pre className="mt-2 overflow-x-auto rounded-2xl bg-black/25 p-3 text-xs text-sky-100">{JSON.stringify(preference, null, 2)}</pre> : null}
        </div>
      </div>
    </div>
  );
}