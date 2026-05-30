import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { MercadoPagoDiagnosticPanel } from '../components/MercadoPagoDiagnosticPanel';
import { api } from '../lib/api';
import { resolveCheckoutPlanId } from '../lib/accountPlan';
import { useAuth } from '../lib/auth';
import { normalizeCountryCode } from '@barberos/shared';
import { humanizeApiError } from '../lib/humanizeApiError';
import { useMercadoPagoDeviceSessionId } from '../lib/mercadoPagoDevice';
import { extractMercadoPagoReturnParams, humanizeMercadoPagoReturn, humanizeMercadoPagoStatusDetail, resolveMercadoPagoPaymentId, type MercadoPagoPaymentDiagnostic } from '../lib/mercadoPagoMessages';

export function PaymentFailurePage() {
  const { account, token } = useAuth();
  const [searchParams] = useSearchParams();
  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState('');
  const [paymentDiagnostic, setPaymentDiagnostic] = useState<MercadoPagoPaymentDiagnostic | null>(null);
  const [diagnosticLoading, setDiagnosticLoading] = useState(false);
  const [diagnosticError, setDiagnosticError] = useState('');
  const queryParams = extractMercadoPagoReturnParams(searchParams);
  const paymentId = resolveMercadoPagoPaymentId(searchParams);
  const merchantOrderId = searchParams.get('merchant_order_id');
  const preferenceId = searchParams.get('preference_id');
  const deviceSessionId = useMercadoPagoDeviceSessionId(Boolean(token));
  const highRiskRetryBlocked = account?.subscription?.paymentRetryBlockedReason === 'cc_rejected_high_risk';
  const returnMessage = humanizeMercadoPagoReturn(
    searchParams,
    'Mercado Pago no aprobó el cobro. Tu plan sigue pendiente hasta que completes un pago válido y el backend confirme la suscripción.',
  );
  const technicalMessage = humanizeMercadoPagoStatusDetail(paymentDiagnostic?.status_detail ?? searchParams.get('status_detail'));

  useEffect(() => {
    if (!token || !paymentId) {
      return;
    }

    let cancelled = false;
    setDiagnosticLoading(true);
    setDiagnosticError('');

    void api.get(`/payments/mercadopago/status/${paymentId}`).then((response) => {
      if (!cancelled) {
        setPaymentDiagnostic(response.data.payment ?? null);
      }
    }).catch((error) => {
      if (!cancelled) {
        setDiagnosticError(humanizeApiError(error, { fallback: 'No pudimos consultar el detalle técnico del pago en Mercado Pago.' }));
      }
    }).finally(() => {
      if (!cancelled) {
        setDiagnosticLoading(false);
      }
    });

    return () => {
      cancelled = true;
    };
  }, [paymentId, token]);

  async function handleRetry() {
    if (!account) {
      return;
    }

    const planId = resolveCheckoutPlanId(account.plan, account.subscription?.plan);
    if (!planId) {
      return;
    }

    setSubmitting(true);
    setMessage('');
    try {
      const { data } = await api.post('/payments/mercado-pago/recurring-subscriptions', {
        accountId: account.id,
        planId,
        billingCycle: 'monthly',
        country: normalizeCountryCode(account.countryCode),
        deviceSessionId: deviceSessionId ?? undefined,
      });

      if (data.checkoutUrl) {
        window.location.href = data.checkoutUrl;
        return;
      }

      setMessage(humanizeApiError(data.message ?? 'No pudimos reiniciar el checkout automático.'));
    } catch {
      setMessage(humanizeApiError('No pudimos reiniciar el pago automáticamente.'));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="grid min-h-screen place-items-center bg-[radial-gradient(circle_at_top,_#1f140c,_#120d08_48%,_#090909)] px-6 text-white">
      <div className="w-full max-w-2xl rounded-[2rem] border border-gold/20 bg-black/55 p-8 shadow-[0_24px_80px_rgba(0,0,0,0.35)] backdrop-blur">
        <p className="text-sm uppercase tracking-[0.32em] text-gold/80">Pago no aprobado</p>
        <h1 className="mt-3 font-display text-4xl text-ivory">La cuenta quedó creada, pero la suscripción sigue pendiente</h1>
        <p className="mt-4 text-sm leading-7 text-mist">
          {returnMessage}
        </p>
        {highRiskRetryBlocked ? <p className="mt-4 text-sm text-amber-200">{account?.subscription?.paymentRetryBlockedMessage ?? 'Mercado Pago rechazó el pago por validación de seguridad. Para evitar nuevos rechazos, esperá unas horas o probá con otro medio más adelante.'}</p> : null}
        {technicalMessage ? <p className="mt-4 text-sm text-amber-200">Motivo técnico: {technicalMessage}</p> : null}
        {(paymentId || merchantOrderId || preferenceId || paymentDiagnostic?.status) ? (
          <div className="mt-6 rounded-3xl border border-white/10 bg-white/[0.04] px-5 py-4 text-sm text-mist">
            {paymentId ? <p>Operacion de Mercado Pago: <span className="font-semibold text-ivory">#{paymentId}</span></p> : null}
            {merchantOrderId ? <p>Orden de Mercado Pago: <span className="font-semibold text-ivory">#{merchantOrderId}</span></p> : null}
            {preferenceId ? <p>Preferencia: <span className="font-semibold text-ivory">{preferenceId}</span></p> : null}
            {paymentDiagnostic?.status ? <p>Estado técnico: <span className="font-semibold text-ivory">{paymentDiagnostic.status}</span></p> : null}
            {paymentDiagnostic?.status_detail ? <p>Detalle técnico: <span className="font-semibold text-ivory">{paymentDiagnostic.status_detail}</span></p> : null}
            {paymentDiagnostic?.payment_method_id ? <p>Medio de pago: <span className="font-semibold text-ivory">{paymentDiagnostic.payment_method_id}</span></p> : null}
          </div>
        ) : null}
        {message ? <p className="mt-4 text-sm text-amber-300">{message}</p> : null}
        <MercadoPagoDiagnosticPanel
          queryParams={queryParams}
          payment={paymentDiagnostic}
          loading={diagnosticLoading}
          error={diagnosticError}
        />
        <div className="mt-8 flex flex-wrap gap-3">
          <button type="button" className="rounded-2xl bg-gold px-5 py-3 text-sm font-semibold text-obsidian disabled:opacity-60" disabled={submitting || !account || highRiskRetryBlocked} onClick={() => void handleRetry()}>
            {submitting ? 'Reintentando...' : 'Reintentar pago'}
          </button>
          <Link to="/login" className="rounded-2xl border border-white/15 px-5 py-3 text-sm font-semibold text-white/85">
            Ir al login
          </Link>
        </div>
      </div>
    </div>
  );
}