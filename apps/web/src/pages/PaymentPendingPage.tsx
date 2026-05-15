import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';

type SubscriptionSnapshot = {
  status: 'TRIAL' | 'PENDING_PAYMENT' | 'PENDING_ACTIVATION' | 'ACTIVE' | 'PAST_DUE' | 'GRACE_PERIOD' | 'PAYMENT_FAILED' | 'SUSPENDED' | 'CANCELLED';
  provider: 'MERCADO_PAGO' | 'MANUAL' | null;
};

export function PaymentPendingPage() {
  const { token, account } = useAuth();
  const [searchParams] = useSearchParams();
  const [subscription, setSubscription] = useState<SubscriptionSnapshot | null>(account?.subscription ?? null);

  useEffect(() => {
    if (!token) {
      return;
    }

    let cancelled = false;
    void api.get('/payments/subscription-status').then((response) => {
      if (!cancelled) {
        setSubscription(response.data.subscription);
      }
    }).catch(() => undefined);

    return () => {
      cancelled = true;
    };
  }, [token]);

  const mode = searchParams.get('mode');
  const provider = searchParams.get('provider') ?? subscription?.provider?.toLowerCase() ?? 'manual';
  const showManualMessage = mode === 'configuration' || subscription?.status === 'PENDING_ACTIVATION' || provider === 'manual';
  const showPastDueMessage = subscription?.status === 'PAST_DUE' || subscription?.status === 'PAYMENT_FAILED';

  return (
    <div className="grid min-h-screen place-items-center bg-[radial-gradient(circle_at_top,_#1f140c,_#120d08_48%,_#090909)] px-6 text-white">
      <div className="w-full max-w-2xl rounded-[2rem] border border-gold/20 bg-black/55 p-8 shadow-[0_24px_80px_rgba(0,0,0,0.35)] backdrop-blur">
        <p className="text-sm uppercase tracking-[0.32em] text-gold/80">Pago pendiente</p>
        <h1 className="mt-3 font-display text-4xl text-ivory">Tu cuenta ya fue creada</h1>
        <p className="mt-4 text-sm leading-7 text-mist">
          {showManualMessage
            ? 'Tu país todavía no tiene pasarela automática configurada. Te vamos a contactar para activar la cuenta.'
            : showPastDueMessage
              ? 'La cuenta existe, pero la suscripción tiene pagos pendientes. Regularízala para recuperar acceso completo al dashboard.'
              : 'Estamos esperando la confirmación del pago para activar tu suscripción. Cuando se apruebe, podrás seguir al dashboard.'}
        </p>
        <div className="mt-6 rounded-3xl border border-white/10 bg-white/[0.04] px-5 py-4 text-sm text-mist">
          Estado actual: <span className="font-semibold text-ivory">{subscription?.status ?? 'PENDING_PAYMENT'}</span>
        </div>
        <div className="mt-8 flex flex-wrap gap-3">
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