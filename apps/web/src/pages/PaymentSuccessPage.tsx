import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { MercadoPagoDiagnosticPanel } from '../components/MercadoPagoDiagnosticPanel';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { humanizeApiError } from '../lib/humanizeApiError';
import { extractMercadoPagoReturnParams, humanizeMercadoPagoReturn, humanizeMercadoPagoStatusDetail, resolveMercadoPagoPaymentId, type MercadoPagoPaymentDiagnostic } from '../lib/mercadoPagoMessages';

type SubscriptionSnapshot = {
  status: 'TRIAL' | 'PENDING_PAYMENT' | 'PENDING_ACTIVATION' | 'ACTIVE' | 'PAUSED' | 'PAST_DUE' | 'GRACE_PERIOD' | 'PAYMENT_FAILED' | 'SUSPENDED' | 'CANCELLED';
  lastProviderStatus?: string | null;
};

export function PaymentSuccessPage() {
  const navigate = useNavigate();
  const { token, refresh } = useAuth();
  const [searchParams] = useSearchParams();
  const [status, setStatus] = useState<'loading' | 'active' | 'pending' | 'awaiting_payment' | 'configuration' | 'error'>('loading');
  const [redirectSeconds, setRedirectSeconds] = useState(5);
  const [paymentDiagnostic, setPaymentDiagnostic] = useState<MercadoPagoPaymentDiagnostic | null>(null);
  const [diagnosticLoading, setDiagnosticLoading] = useState(false);
  const [diagnosticError, setDiagnosticError] = useState('');
  const queryParams = extractMercadoPagoReturnParams(searchParams);
  const returnMessage = humanizeMercadoPagoReturn(
    searchParams,
    'El pago volvió correctamente, pero la activación todavía está pendiente. Reintentá en unos segundos.',
  );
  const paymentId = resolveMercadoPagoPaymentId(searchParams);
  const merchantOrderId = searchParams.get('merchant_order_id');
  const preferenceId = searchParams.get('preference_id');
  const statusDetailMessage = humanizeMercadoPagoStatusDetail(paymentDiagnostic?.status_detail ?? searchParams.get('status_detail'));

  useEffect(() => {
    if (status !== 'active') {
      return;
    }

    setRedirectSeconds(5);
    const intervalId = window.setInterval(() => {
      setRedirectSeconds((current) => {
        if (current <= 1) {
          window.clearInterval(intervalId);
          navigate('/app/dashboard', { replace: true });
          return 0;
        }

        return current - 1;
      });
    }, 1000);

    return () => {
      window.clearInterval(intervalId);
    };
  }, [navigate, status]);

  useEffect(() => {
    let cancelled = false;

    async function verify() {
      if (!token) {
        setStatus('error');
        return;
      }

      try {
        if (paymentId) {
          setDiagnosticLoading(true);
          setDiagnosticError('');
          try {
            const { data: paymentData } = await api.get(`/payments/mercadopago/status/${paymentId}`);
            if (!cancelled) {
              setPaymentDiagnostic(paymentData.payment ?? null);
            }
          } catch (error) {
            if (!cancelled) {
              setDiagnosticError(humanizeApiError(error, { fallback: 'No pudimos consultar el detalle técnico del pago en Mercado Pago.' }));
            }
          } finally {
            if (!cancelled) {
              setDiagnosticLoading(false);
            }
          }
        }

        const { data } = await api.get('/payments/subscription-status', {
          params: {
            provider: searchParams.get('provider') ?? undefined,
            payment_id: searchParams.get('payment_id') ?? undefined,
            collection_id: searchParams.get('collection_id') ?? undefined,
            merchant_order_id: searchParams.get('merchant_order_id') ?? undefined,
            preference_id: searchParams.get('preference_id') ?? undefined,
            status: searchParams.get('status') ?? searchParams.get('collection_status') ?? undefined,
            status_detail: searchParams.get('status_detail') ?? undefined,
            external_reference: searchParams.get('external_reference') ?? undefined,
            payment_type: searchParams.get('payment_type') ?? undefined,
            site_id: searchParams.get('site_id') ?? undefined,
            processing_mode: searchParams.get('processing_mode') ?? undefined,
            merchant_account_id: searchParams.get('merchant_account_id') ?? undefined,
          },
        });
        const subscription = data.subscription as SubscriptionSnapshot | null;
        const hasPaymentCallback = Boolean(searchParams.get('payment_id') ?? searchParams.get('collection_id'));

        await refresh();

        if (cancelled) {
          return;
        }

        if (subscription?.status === 'ACTIVE' || subscription?.status === 'TRIAL') {
          setStatus('active');
          return;
        }

        if (subscription?.lastProviderStatus === 'mercadopago_not_configured') {
          setStatus('configuration');
          return;
        }

        if (!hasPaymentCallback && subscription?.status === 'PENDING_PAYMENT') {
          setStatus('awaiting_payment');
          return;
        }

        setStatus('pending');
      } catch {
        if (!cancelled) {
          setStatus('error');
        }
      }
    }

    void verify();

    return () => {
      cancelled = true;
    };
  }, [navigate, refresh, searchParams, token]);

  return (
    <div className="grid min-h-screen place-items-center bg-[radial-gradient(circle_at_top,_#1f140c,_#120d08_48%,_#090909)] px-6 text-white">
      <div className="w-full max-w-2xl rounded-[2rem] border border-gold/20 bg-black/55 p-8 shadow-[0_24px_80px_rgba(0,0,0,0.35)] backdrop-blur">
        <p className="text-sm uppercase tracking-[0.32em] text-gold/80">Pago recibido</p>
        <h1 className="mt-3 font-display text-4xl text-ivory">
          {status === 'active' ? 'Pago aprobado' : 'Verificando tu suscripción'}
        </h1>
        <p className="mt-4 text-sm leading-7 text-mist">
          {status === 'loading' ? 'Estamos confirmando el estado del pago con la pasarela.' : null}
          {status === 'active' ? 'Pago aprobado. Tu abono fue acreditado correctamente. Estamos llevándote al dashboard para continuar.' : null}
          {status === 'configuration' ? 'La cuenta está creada, pero Mercado Pago no pudo validar este cobro con la configuración actual del backend. Revisá la credencial TEST del vendedor y el webhook antes de reintentar.' : null}
          {status === 'awaiting_payment' ? 'Todavía no registramos un pago aprobado para esta suscripción. Cuando el checkout esté disponible, completá el pago y luego verificá el estado.' : null}
          {status === 'pending' ? returnMessage : null}
          {status === 'error' ? 'No pudimos verificar la suscripción automáticamente. Ingresá de nuevo o contactanos para activarla.' : null}
        </p>
        {(paymentId || merchantOrderId || preferenceId) ? (
          <div className="mt-6 rounded-3xl border border-white/10 bg-white/[0.04] px-5 py-4 text-sm text-mist">
            {paymentId ? <p>Operacion de Mercado Pago: <span className="font-semibold text-ivory">#{paymentId}</span></p> : null}
            {merchantOrderId ? <p>Orden de Mercado Pago: <span className="font-semibold text-ivory">#{merchantOrderId}</span></p> : null}
            {preferenceId ? <p>Preferencia: <span className="font-semibold text-ivory">{preferenceId}</span></p> : null}
            {paymentDiagnostic?.status ? <p>Estado técnico: <span className="font-semibold text-ivory">{paymentDiagnostic.status}</span></p> : null}
            {paymentDiagnostic?.status_detail ? <p>Detalle técnico: <span className="font-semibold text-ivory">{paymentDiagnostic.status_detail}</span></p> : null}
            {statusDetailMessage ? <p className="mt-2 text-emerald-200">{statusDetailMessage}</p> : null}
          </div>
        ) : null}
        <MercadoPagoDiagnosticPanel
          queryParams={queryParams}
          payment={paymentDiagnostic}
          loading={diagnosticLoading}
          error={diagnosticError}
        />
        {status === 'active' ? (
          <div className="mt-6 rounded-3xl border border-emerald-400/25 bg-emerald-500/10 px-5 py-4 text-sm text-emerald-100">
            Acceso habilitado. Redirección automática al dashboard en {redirectSeconds} segundos.
          </div>
        ) : null}
        <div className="mt-8 flex flex-wrap gap-3">
          {status === 'active' ? (
            <Link to="/app/dashboard" className="rounded-2xl bg-gold px-5 py-3 text-sm font-semibold text-obsidian">
              Ir al dashboard
            </Link>
          ) : null}
          <Link to="/payment/pending" className="rounded-2xl bg-gold px-5 py-3 text-sm font-semibold text-obsidian">
            Ver estado actual
          </Link>
          <Link to="/login" className="rounded-2xl border border-white/15 px-5 py-3 text-sm font-semibold text-white/85">
            Ir al login
          </Link>
        </div>
      </div>
    </div>
  );
}