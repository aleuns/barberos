import { useEffect } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { getSubscriptionRedirectPath, type FrontendSubscriptionStatus } from '../lib/accountPlan';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';

function normalizeParam(value: string | null) {
  return value?.trim().toLowerCase() ?? '';
}

function buildQueryParams(searchParams: URLSearchParams) {
  return {
    provider: searchParams.get('provider') ?? 'mercado_pago',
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
  };
}

function buildTargetUrl(pathname: string, searchParams: URLSearchParams) {
  const search = searchParams.toString();
  return search ? `${pathname}?${search}` : pathname;
}

function resolveReturnTarget(subscriptionStatus: FrontendSubscriptionStatus | null | undefined, activatedAt: string | null | undefined, searchParams: URLSearchParams) {
  if (subscriptionStatus === 'ACTIVE' || subscriptionStatus === 'TRIAL') {
    return '/payment/success';
  }

  const subscriptionRedirect = getSubscriptionRedirectPath(subscriptionStatus, activatedAt ?? null);
  if (subscriptionRedirect) {
    return subscriptionRedirect;
  }

  const providerStatus = normalizeParam(searchParams.get('status') ?? searchParams.get('collection_status'));
  if (providerStatus === 'approved') {
    return '/payment/success';
  }

  if (providerStatus === 'rejected' || providerStatus === 'cancelled') {
    return '/payment/failure';
  }

  return '/payment/pending';
}

export function PaymentMercadoPagoReturnPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { token } = useAuth();

  useEffect(() => {
    let cancelled = false;
    const fallbackTarget = buildTargetUrl('/payment/pending', searchParams);

    async function resolveReturn() {
      if (!token) {
        navigate(fallbackTarget, { replace: true });
        return;
      }

      try {
        const { data } = await api.get('/payments/subscription-status', {
          params: buildQueryParams(searchParams),
        });

        if (cancelled) {
          return;
        }

        const subscriptionStatus = (data.subscription?.status ?? null) as FrontendSubscriptionStatus | null;
        const target = resolveReturnTarget(subscriptionStatus, data.subscription?.activatedAt ?? null, searchParams);
        navigate(buildTargetUrl(target, searchParams), { replace: true });
      } catch {
        if (!cancelled) {
          navigate(fallbackTarget, { replace: true });
        }
      }
    }

    void resolveReturn();

    return () => {
      cancelled = true;
    };
  }, [navigate, searchParams, token]);

  return (
    <div className="grid min-h-screen place-items-center bg-[radial-gradient(circle_at_top,_#1f140c,_#120d08_48%,_#090909)] px-6 text-white">
      <div className="w-full max-w-2xl rounded-[2rem] border border-gold/20 bg-black/55 p-8 text-center shadow-[0_24px_80px_rgba(0,0,0,0.35)] backdrop-blur">
        <p className="text-sm uppercase tracking-[0.32em] text-gold/80">Mercado Pago</p>
        <h1 className="mt-3 font-display text-4xl text-ivory">Procesando retorno del checkout</h1>
        <p className="mt-4 text-sm leading-7 text-mist">
          Estamos validando el estado real de tu suscripción antes de redirigirte al resultado correspondiente.
        </p>
      </div>
    </div>
  );
}