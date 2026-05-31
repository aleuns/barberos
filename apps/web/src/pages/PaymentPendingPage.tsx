import { normalizeCountryCode, supportsMercadoPagoCountry, type AccountPlan } from '@barberos/shared';
import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { MercadoPagoDiagnosticPanel } from '../components/MercadoPagoDiagnosticPanel';
import { api } from '../lib/api';
import { resolveCheckoutPlanId } from '../lib/accountPlan';
import { useAuth } from '../lib/auth';
import { humanizeApiError } from '../lib/humanizeApiError';
import { useMercadoPagoDeviceSessionId } from '../lib/mercadoPagoDevice';
import { extractMercadoPagoReturnParams, humanizeMercadoPagoReturn, humanizeMercadoPagoStatusDetail, resolveMercadoPagoPaymentId, type MercadoPagoPaymentDiagnostic, type MercadoPagoPreferenceDiagnostic } from '../lib/mercadoPagoMessages';

type SubscriptionSnapshot = {
  id?: string;
  plan?: AccountPlan;
  countryCode?: string;
  status: 'TRIAL' | 'PENDING_PAYMENT' | 'PENDING_ACTIVATION' | 'ACTIVE' | 'PAUSED' | 'PAST_DUE' | 'GRACE_PERIOD' | 'PAYMENT_FAILED' | 'SUSPENDED' | 'CANCELLED';
  provider: 'MERCADO_PAGO' | 'MANUAL' | null;
  providerReferenceType?: 'CHECKOUT_PREFERENCE' | 'PREAPPROVAL' | null;
  checkoutUrl?: string | null;
  providerReferenceId?: string | null;
  providerPaymentId?: string | null;
  lastProviderStatus?: string | null;
  lastPaymentStatus?: string | null;
  lastPaymentAt?: string | null;
  paymentRetryBlockedReason?: string | null;
  paymentRetryBlockedUntil?: string | null;
  paymentRetryBlockedMessage?: string | null;
  activatedAt?: string | null;
  cancelledAt?: string | null;
  recurringAmount?: number | null;
  recurringCurrency?: string | null;
  recurringInterval?: number | null;
  recurringIntervalUnit?: string | null;
  planPriceAtSubscription?: number | null;
  planCurrencyAtSubscription?: string | null;
};

const planLabels: Record<AccountPlan, string> = {
  INITIAL: 'Trial 60 días',
  PROFESSIONAL: 'Profesional',
  MULTI_BRANCH: 'Multi Sucursal',
};

function formatCurrency(amount: number, currency = 'ARS') {
  return new Intl.NumberFormat('es-AR', {
    style: 'currency',
    currency,
    maximumFractionDigits: 0,
  }).format(amount);
}

function isLoopbackUrl(value?: string | null) {
  if (!value) {
    return false;
  }

  try {
    const parsed = new URL(value);
    return ['localhost', '127.0.0.1', '::1'].includes(parsed.hostname);
  } catch {
    return false;
  }
}

function isRejectedMercadoPagoCollectionStatus(value?: string | null) {
  const normalized = value?.trim().toLowerCase() ?? '';
  return normalized === 'recycling' || normalized === 'rejected';
}

function isInitialPaymentRetryState(subscription?: SubscriptionSnapshot | null) {
  if (!subscription) {
    return false;
  }

  if (subscription.status === 'PENDING_PAYMENT') {
    return true;
  }

  if (subscription.activatedAt) {
    return false;
  }

  return subscription.status === 'PAYMENT_FAILED' || subscription.status === 'CANCELLED';
}

export function PaymentPendingPage() {
  const { token, account } = useAuth();
  const [searchParams] = useSearchParams();
  const [subscription, setSubscription] = useState<SubscriptionSnapshot | null>(account?.subscription ?? null);
  const [checkoutUrl, setCheckoutUrl] = useState(account?.subscription?.checkoutUrl ?? null);
  const [loadingCheckout, setLoadingCheckout] = useState(false);
  const [checkoutError, setCheckoutError] = useState('');
  const [selectedPaymentMethod, setSelectedPaymentMethod] = useState<'mercado_pago'>('mercado_pago');
  const [paymentDiagnostic, setPaymentDiagnostic] = useState<MercadoPagoPaymentDiagnostic | null>(null);
  const [preferenceDiagnostic, setPreferenceDiagnostic] = useState<MercadoPagoPreferenceDiagnostic | null>(null);
  const [diagnosticLoading, setDiagnosticLoading] = useState(false);
  const [diagnosticError, setDiagnosticError] = useState('');
  const queryParams = extractMercadoPagoReturnParams(searchParams);
  const paymentId = resolveMercadoPagoPaymentId(searchParams);
  const returnPreferenceId = searchParams.get('preference_id');
  const returnPreapprovalId = searchParams.get('preapproval_id');
  const statusDetailMessage = humanizeMercadoPagoStatusDetail(paymentDiagnostic?.status_detail ?? searchParams.get('status_detail'));
  const deviceSessionId = useMercadoPagoDeviceSessionId(Boolean(token));

  useEffect(() => {
    if (!token && !account) {
      setCheckoutError('Tu sesión ya no es válida. Volvé a ingresar para continuar con el pago.');
    }
  }, [account, token]);

  useEffect(() => {
    if (!token) {
      return;
    }

    let cancelled = false;
    void (async () => {
      if (paymentId) {
        setDiagnosticLoading(true);
        setDiagnosticError('');

        try {
          const paymentResponse = await api.get(`/payments/mercadopago/status/${paymentId}`);
          if (!cancelled) {
            setPaymentDiagnostic(paymentResponse.data.payment ?? null);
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

      try {
        const response = await api.get('/payments/subscription-status', {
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
            preapproval_id: searchParams.get('preapproval_id') ?? undefined,
          },
        });

        if (!cancelled) {
          setSubscription(response.data.subscription);
          setCheckoutUrl(response.data.subscription?.checkoutUrl ?? null);

          const referenceType = response.data.subscription?.providerReferenceType ?? account?.subscription?.providerReferenceType ?? null;
          const preferenceId = referenceType === 'CHECKOUT_PREFERENCE'
            ? (returnPreferenceId ?? response.data.subscription?.providerReferenceId ?? null)
            : null;

          if (preferenceId) {
            try {
              const preferenceResponse = await api.get(`/payments/mercadopago/preference/${preferenceId}`);
              if (!cancelled) {
                setPreferenceDiagnostic(preferenceResponse.data.preference ?? null);
              }
            } catch (error) {
              if (!cancelled) {
                setDiagnosticError(humanizeApiError(error, { fallback: 'No pudimos consultar el detalle técnico de la preferencia en Mercado Pago.' }));
              }
            }
          }
        }
      } catch (error) {
        if (!cancelled) {
          setCheckoutError(humanizeApiError(error, { fallback: 'No pudimos consultar el estado de tu suscripción. Volvé a iniciar sesión e intentá nuevamente.' }));
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [account?.subscription?.providerReferenceType, paymentId, returnPreapprovalId, returnPreferenceId, searchParams, token]);

  const normalizedCountryCode = normalizeCountryCode(subscription?.countryCode ?? account?.countryCode ?? '');
  const supportsAutomaticCheckout = supportsMercadoPagoCountry(normalizedCountryCode);
  const planId = resolveCheckoutPlanId(account?.plan, subscription?.plan ?? account?.subscription?.plan);
  const isRetryableInitialPayment = isInitialPaymentRetryState(subscription);
  const canContinueToPayment = Boolean(account?.id && planId && isRetryableInitialPayment && supportsAutomaticCheckout);

  async function handleContinueToPayment() {
    if (!canContinueToPayment || !account?.id || !planId) {
      return;
    }

    try {
      setLoadingCheckout(true);
      setCheckoutError('');
      const { data } = await api.post('/payments/mercado-pago/recurring-subscriptions', {
        accountId: account.id,
        planId,
        billingCycle: 'monthly',
        country: normalizedCountryCode,
        deviceSessionId: deviceSessionId ?? undefined,
      });

      setSubscription(data.subscription);
      const nextCheckoutUrl = data.checkoutUrl ?? data.subscription?.checkoutUrl ?? null;
      setCheckoutUrl(nextCheckoutUrl);

      if (!nextCheckoutUrl) {
        const pendingWithoutCheckoutMessage = data.subscription?.status === 'PENDING_PAYMENT'
          ? 'Hay una suscripción pendiente, pero todavía no se pudo generar el link de pago. Intentá nuevamente.'
          : 'No pudimos preparar el checkout de Mercado Pago.';
        setCheckoutError(humanizeApiError(data.message ?? pendingWithoutCheckoutMessage));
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
  const showInitialActivationRetryMessage = !subscription?.activatedAt && (subscription?.status === 'CANCELLED' || subscription?.status === 'PAYMENT_FAILED');
  const showRejectedCollectionMessage = subscription?.status === 'PENDING_PAYMENT' && (
    isRejectedMercadoPagoCollectionStatus(subscription?.lastPaymentStatus)
    || isRejectedMercadoPagoCollectionStatus(subscription?.lastProviderStatus)
  );
  const showHighRiskRetryBlockedMessage = subscription?.paymentRetryBlockedReason === 'cc_rejected_high_risk';
  const showPaymentPrompt = canContinueToPayment && !showConfigurationMessage && !showPastDueMessage && !showHighRiskRetryBlockedMessage && !showInitialActivationRetryMessage;
  const currentPlan = subscription?.plan ?? account?.subscription?.plan ?? account?.plan ?? null;
  const currentPlanLabel = currentPlan ? planLabels[currentPlan] : 'seleccionado';
  const effectiveRecurringAmount = subscription?.recurringAmount
    ?? subscription?.planPriceAtSubscription
    ?? account?.subscription?.recurringAmount
    ?? account?.subscription?.planPriceAtSubscription
    ?? 0;
  const effectiveCurrency = subscription?.recurringCurrency
    ?? subscription?.planCurrencyAtSubscription
    ?? account?.subscription?.recurringCurrency
    ?? account?.subscription?.planCurrencyAtSubscription
    ?? 'ARS';
  const pendingReturnMessage = humanizeMercadoPagoReturn(
    searchParams,
    'Estamos esperando la confirmación del pago para activar tu suscripción. Cuando se apruebe, podrás seguir al dashboard.',
  );
  const paymentButtonLabel = loadingCheckout ? 'Redirigiendo a la pasarela...' : 'Pagar';
  const preferenceWarnings = [
    preferenceDiagnostic && Object.values(preferenceDiagnostic.back_urls ?? {}).every((value) => !value)
      ? 'Mercado Pago guardó la preferencia sin back_urls efectivos. Si el checkout falla o queda pendiente, no podrá redirigir de vuelta a Barber Manager.'
      : null,
    isLoopbackUrl(preferenceDiagnostic?.notification_url)
      ? 'El webhook apunta a localhost. Mercado Pago no puede llamar esa URL desde internet, así que no confirmará pagos por webhook en este entorno.'
      : null,
  ].filter((value): value is string => Boolean(value));

  return (
    <div className="grid min-h-screen place-items-center bg-[radial-gradient(circle_at_top,_#1f140c,_#120d08_48%,_#090909)] px-6 text-white">
      <div className="w-full max-w-5xl rounded-[2rem] border border-gold/20 bg-black/55 p-8 shadow-[0_24px_80px_rgba(0,0,0,0.35)] backdrop-blur md:p-10">
        <div className="grid gap-8 lg:grid-cols-[minmax(0,1.45fr)_minmax(320px,0.9fr)]">
          <section>
            <p className="text-sm uppercase tracking-[0.32em] text-gold/80">Pago pendiente</p>
            <h1 className="mt-3 font-display text-4xl text-ivory">Tu cuenta ya fue creada</h1>
            <p className="mt-4 max-w-2xl text-sm leading-7 text-mist">
              {showPaymentPrompt && !showHighRiskRetryBlockedMessage && !showRejectedCollectionMessage
                ? `Para activar el plan ${currentPlanLabel}, completá el pago en ARS por Mercado Pago. Volver desde Mercado Pago no activa la cuenta por sí solo: esperamos confirmación del proveedor y del backend.`
                : showConfigurationMessage
                ? 'La cuenta está creada, pero Mercado Pago no pudo iniciar el checkout. Revisá el Access Token TEST del vendedor y las URLs del backend antes de reintentar.'
                : showHighRiskRetryBlockedMessage
                ? (subscription?.paymentRetryBlockedMessage ?? 'Mercado Pago rechazó el pago por validación de seguridad. Para evitar nuevos rechazos, esperá unas horas o probá con otro medio más adelante.')
                : showInitialActivationRetryMessage
                ? 'No pudimos activar tu suscripción. Podés reintentar el pago o elegir otro medio.'
                : showRejectedCollectionMessage
                ? 'Mercado Pago rechazó el cobro. Podés elegir otro medio de pago o intentar nuevamente.'
                : showManualMessage
                ? 'Tu país todavía no tiene pasarela automática configurada. Te vamos a contactar para activar la cuenta.'
                : showPastDueMessage
                  ? 'La cuenta existe, pero la suscripción tiene pagos pendientes. Regularízala para recuperar acceso completo al dashboard.'
                  : pendingReturnMessage}
            </p>
            {checkoutError ? <p className="mt-4 text-sm text-rose-300">{checkoutError}</p> : null}
            <div className="mt-6 rounded-3xl border border-white/10 bg-white/[0.04] px-5 py-4 text-sm text-mist">
              Estado actual: <span className="font-semibold text-ivory">{subscription?.status ?? 'PENDING_PAYMENT'}</span>
              {paymentDiagnostic?.status ? <span className="ml-3">Pago MP: <span className="font-semibold text-ivory">{paymentDiagnostic.status}</span></span> : null}
              {paymentDiagnostic?.status_detail ? <p className="mt-2">Detalle técnico: <span className="font-semibold text-ivory">{paymentDiagnostic.status_detail}</span></p> : null}
              {subscription?.providerReferenceType === 'PREAPPROVAL' && subscription.providerReferenceId ? <p className="mt-2">Suscripción MP: <span className="font-semibold text-ivory">{subscription.providerReferenceId}</span></p> : null}
              {preferenceDiagnostic?.id ? <p className="mt-2">Preferencia MP: <span className="font-semibold text-ivory">{preferenceDiagnostic.id}</span></p> : null}
              {subscription?.lastPaymentStatus ? <p className="mt-2">Último estado de cobro: <span className="font-semibold text-ivory">{subscription.lastPaymentStatus}</span></p> : null}
              {subscription?.paymentRetryBlockedUntil ? <p className="mt-2">Reintento sugerido desde: <span className="font-semibold text-ivory">{new Date(subscription.paymentRetryBlockedUntil).toLocaleString('es-AR')}</span></p> : null}
              {subscription?.recurringAmount ? <p className="mt-2">Monto recurrente: <span className="font-semibold text-ivory">{formatCurrency(subscription.recurringAmount)}</span>{subscription.recurringCurrency ? ` ${subscription.recurringCurrency}` : ''}</p> : null}
              {statusDetailMessage ? <p className="mt-2 text-amber-200">{statusDetailMessage}</p> : null}
            </div>
            {preferenceWarnings.length > 0 ? (
              <div className="mt-4 rounded-3xl border border-amber-400/25 bg-amber-500/10 px-5 py-4 text-sm text-amber-100">
                {preferenceWarnings.map((warning) => (
                  <p key={warning} className="leading-6">{warning}</p>
                ))}
              </div>
            ) : null}
            <MercadoPagoDiagnosticPanel
              queryParams={queryParams}
              payment={paymentDiagnostic}
              preference={preferenceDiagnostic}
              loading={diagnosticLoading}
              error={diagnosticError}
            />

            <div className="mt-8 rounded-[1.75rem] border border-white/10 bg-white/[0.03] p-6">
              <p className="text-xs font-semibold uppercase tracking-[0.28em] text-gold/70">Seleccione la forma de pago</p>
              <div role="radiogroup" aria-label="Seleccione la forma de pago" className="mt-4 grid gap-4">
                <button
                  type="button"
                  role="radio"
                  aria-checked={selectedPaymentMethod === 'mercado_pago'}
                  className="flex w-full items-center justify-between rounded-3xl border border-[#009ee3]/40 bg-[#009ee3]/10 px-5 py-4 text-left transition hover:border-[#009ee3]/70"
                  onClick={() => setSelectedPaymentMethod('mercado_pago')}
                >
                  <div className="flex items-center gap-4">
                    <span className="inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-[#009ee3] text-sm font-black uppercase tracking-[0.16em] text-white">
                      MP
                    </span>
                    <div>
                      <p className="text-base font-semibold text-ivory">Mercado Pago</p>
                      <p className="text-sm text-mist">Pago online inmediato para acreditar tu plan.</p>
                    </div>
                  </div>
                  <span className="inline-flex h-6 w-6 items-center justify-center rounded-full border border-white/20 bg-white/5">
                    <span className="h-3 w-3 rounded-full bg-[#009ee3]" />
                  </span>
                </button>
              </div>

              <div className="mt-6 flex flex-wrap gap-3">
                {canContinueToPayment ? (
                  <button
                    type="button"
                    className="inline-flex min-w-[180px] items-center justify-center rounded-2xl bg-gold px-5 py-3 text-sm font-semibold text-obsidian disabled:cursor-not-allowed disabled:opacity-60"
                    onClick={handleContinueToPayment}
                    disabled={loadingCheckout || selectedPaymentMethod !== 'mercado_pago' || showHighRiskRetryBlockedMessage}
                  >
                    {paymentButtonLabel}
                  </button>
                ) : null}
                <Link to="/payment/success" className="rounded-2xl border border-white/15 px-5 py-3 text-sm font-semibold text-white/85">
                  Verificar estado con backend
                </Link>
                <Link to="/login" className="rounded-2xl border border-white/15 px-5 py-3 text-sm font-semibold text-white/85">
                  Volver al login
                </Link>
              </div>
            </div>
          </section>

          <aside className="rounded-[1.75rem] border border-white/10 bg-white/[0.04] p-6 lg:sticky lg:top-8 lg:self-start">
            <p className="text-xs font-semibold uppercase tracking-[0.28em] text-gold/70">Resumen de compra</p>
            <div className="mt-5 space-y-4">
              <div className="rounded-3xl border border-white/10 bg-black/20 px-5 py-4">
                <p className="text-xs uppercase tracking-[0.2em] text-mist/80">Plan</p>
                <p className="mt-2 text-xl font-semibold text-ivory">{currentPlanLabel}</p>
              </div>

              <div className="rounded-3xl border border-white/10 bg-black/20 px-5 py-4">
                <div className="flex items-center justify-between gap-4">
                  <div>
                    <p className="text-xs uppercase tracking-[0.2em] text-mist/80">Facturación</p>
                    <p className="mt-2 text-base font-semibold text-ivory">Mensual</p>
                  </div>
                  <span className="rounded-full border border-gold/25 bg-gold/10 px-3 py-1 text-xs font-semibold uppercase tracking-[0.18em] text-gold">
                    Disponible ahora
                  </span>
                </div>
                <div className="mt-3 flex items-center justify-between gap-4 border-t border-white/10 pt-3">
                  <div>
                    <p className="text-sm font-medium text-ivory">Anual</p>
                    <p className="text-xs text-mist">Próximamente con más medios de pago.</p>
                  </div>
                  <span className="rounded-full border border-white/10 px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.18em] text-mist/80">
                    Próximamente
                  </span>
                </div>
              </div>

              <div className="rounded-3xl border border-white/10 bg-black/20 px-5 py-4">
                <p className="text-xs uppercase tracking-[0.2em] text-mist/80">Forma de pago</p>
                <p className="mt-2 text-base font-semibold text-ivory">Mercado Pago</p>
              </div>

              <div className="rounded-3xl border border-gold/20 bg-gold/10 px-5 py-5">
                <div className="flex items-end justify-between gap-4">
                  <div>
                    <p className="text-xs uppercase tracking-[0.2em] text-gold/80">Total a pagar</p>
                    <p className="mt-2 text-3xl font-semibold text-ivory">{formatCurrency(effectiveRecurringAmount, effectiveCurrency)}</p>
                  </div>
                  <span className="rounded-full border border-gold/30 px-3 py-1 text-xs font-semibold uppercase tracking-[0.18em] text-gold">
                    {effectiveCurrency}
                  </span>
                </div>
              </div>
            </div>
          </aside>
        </div>
      </div>
    </div>
  );
}