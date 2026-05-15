import { normalizeCountryCode, supportsMercadoPagoCountry, type AccountPlan } from '@barberia/shared';
import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api } from '../lib/api';
import { toPaidPlanId } from '../lib/accountPlan';
import { useAuth } from '../lib/auth';
import { humanizeApiError } from '../lib/humanizeApiError';

type SubscriptionSnapshot = {
  id?: string;
  plan?: AccountPlan;
  countryCode?: string;
  status: 'TRIAL' | 'PENDING_PAYMENT' | 'PENDING_ACTIVATION' | 'ACTIVE' | 'PAST_DUE' | 'GRACE_PERIOD' | 'PAYMENT_FAILED' | 'SUSPENDED' | 'CANCELLED';
  provider: 'MERCADO_PAGO' | 'MANUAL' | null;
  checkoutUrl?: string | null;
  lastProviderStatus?: string | null;
};

const planLabels: Record<AccountPlan, string> = {
  INITIAL: 'Inicial',
  PROFESSIONAL: 'Profesional',
  MULTI_BRANCH: 'Multi Sucursal',
};

export function PaymentPendingPage() {
  const { token, account } = useAuth();
  const [searchParams] = useSearchParams();
  const [subscription, setSubscription] = useState<SubscriptionSnapshot | null>(account?.subscription ?? null);
  const [checkoutUrl, setCheckoutUrl] = useState(account?.subscription?.checkoutUrl ?? null);
  const [loadingCheckout, setLoadingCheckout] = useState(false);
  const [checkoutError, setCheckoutError] = useState('');

  useEffect(() => {
    if (!token) {
      return;
    }

    let cancelled = false;
    void api.get('/payments/subscription-status').then((response) => {
      if (!cancelled) {
        setSubscription(response.data.subscription);
        setCheckoutUrl(response.data.subscription?.checkoutUrl ?? null);
      }
    }).catch(() => undefined);

    return () => {
      cancelled = true;
    };
  }, [token]);

  const normalizedCountryCode = normalizeCountryCode(subscription?.countryCode ?? account?.countryCode ?? '');
  const supportsAutomaticCheckout = supportsMercadoPagoCountry(normalizedCountryCode);
  const planId = toPaidPlanId(account?.plan);
  const isPendingPayment = subscription?.status === 'PENDING_PAYMENT';
  const canContinueToPayment = Boolean(account?.id && planId && isPendingPayment && supportsAutomaticCheckout);
  const checkoutReady = Boolean(checkoutUrl);

  async function handleContinueToPayment() {
    if (!canContinueToPayment || !account?.id || !planId) {
      return;
    }

    if (checkoutUrl) {
      window.location.href = checkoutUrl;
      return;
    }

    try {
      setLoadingCheckout(true);
      setCheckoutError('');
      const { data } = await api.post('/payments/mercado-pago/subscriptions', {
        accountId: account.id,
        planId,
        billingCycle: 'monthly',
        country: normalizedCountryCode,
      });

      setSubscription(data.subscription);
      const nextCheckoutUrl = data.checkoutUrl ?? data.subscription?.checkoutUrl ?? null;
      setCheckoutUrl(nextCheckoutUrl);

      if (!nextCheckoutUrl) {
        setCheckoutError(humanizeApiError(data.message ?? 'No pudimos preparar el checkout de Mercado Pago.'));
        return;
      }

      window.location.href = nextCheckoutUrl;
    } catch (error) {
      setCheckoutError(humanizeApiError(error, { fallback: 'No pudimos preparar el checkout de Mercado Pago. Intentá nuevamente.' }));
    } finally {
      setLoadingCheckout(false);
    }
  }

  const mode = searchParams.get('mode');
  const provider = searchParams.get('provider') ?? subscription?.provider?.toLowerCase() ?? 'manual';
  const showConfigurationMessage = mode === 'configuration' || subscription?.lastProviderStatus === 'mercadopago_not_configured';
  const showManualMessage = (subscription?.status === 'PENDING_ACTIVATION' || provider === 'manual') && !supportsAutomaticCheckout;
  const showPastDueMessage = subscription?.status === 'PAST_DUE' || subscription?.status === 'PAYMENT_FAILED';
  const showPaymentPrompt = canContinueToPayment && !showConfigurationMessage && !showPastDueMessage;
  const currentPlanLabel = account?.plan ? planLabels[account.plan] : 'seleccionado';

  return (
    <div className="grid min-h-screen place-items-center bg-[radial-gradient(circle_at_top,_#1f140c,_#120d08_48%,_#090909)] px-6 text-white">
      <div className="w-full max-w-2xl rounded-[2rem] border border-gold/20 bg-black/55 p-8 shadow-[0_24px_80px_rgba(0,0,0,0.35)] backdrop-blur">
        <p className="text-sm uppercase tracking-[0.32em] text-gold/80">Pago pendiente</p>
        <h1 className="mt-3 font-display text-4xl text-ivory">Tu cuenta ya fue creada</h1>
        <p className="mt-4 text-sm leading-7 text-mist">
          {showPaymentPrompt
            ? `Para activar el plan ${currentPlanLabel}, completá el pago con Mercado Pago.`
            : showConfigurationMessage
            ? 'La cuenta está creada, pero Mercado Pago no está configurado correctamente en este entorno. Revisá las variables del backend para continuar con el checkout.'
            : showManualMessage
            ? 'Tu país todavía no tiene pasarela automática configurada. Te vamos a contactar para activar la cuenta.'
            : showPastDueMessage
              ? 'La cuenta existe, pero la suscripción tiene pagos pendientes. Regularízala para recuperar acceso completo al dashboard.'
              : 'Estamos esperando la confirmación del pago para activar tu suscripción. Cuando se apruebe, podrás seguir al dashboard.'}
        </p>
        {checkoutError ? <p className="mt-4 text-sm text-rose-300">{checkoutError}</p> : null}
        <div className="mt-6 rounded-3xl border border-white/10 bg-white/[0.04] px-5 py-4 text-sm text-mist">
          Estado actual: <span className="font-semibold text-ivory">{subscription?.status ?? 'PENDING_PAYMENT'}</span>
        </div>
        <div className="mt-8 flex flex-wrap gap-3">
          {canContinueToPayment ? (
            <button
              type="button"
              className="inline-flex items-center gap-3 rounded-2xl bg-gold px-5 py-3 text-sm font-semibold text-obsidian disabled:cursor-not-allowed disabled:opacity-60"
              onClick={handleContinueToPayment}
              disabled={loadingCheckout}
            >
              <span className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-[#009ee3] text-xs font-black uppercase tracking-[0.14em] text-white">
                MP
              </span>
              <span>{loadingCheckout ? 'Preparando checkout de Mercado Pago...' : 'Continuar con Mercado Pago'}</span>
            </button>
          ) : null}
          <Link to="/payment/success" className="rounded-2xl bg-gold px-5 py-3 text-sm font-semibold text-obsidian">
            Verificar activación
          </Link>
          <Link to="/login" className="rounded-2xl border border-white/15 px-5 py-3 text-sm font-semibold text-white/85">
            Volver al login
          </Link>
        </div>
      </div>
    </div>
  );
}