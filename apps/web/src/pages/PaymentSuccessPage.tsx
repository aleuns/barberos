import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';

type SubscriptionSnapshot = {
  status: 'TRIAL' | 'PENDING_PAYMENT' | 'PENDING_ACTIVATION' | 'ACTIVE' | 'PAST_DUE' | 'GRACE_PERIOD' | 'PAYMENT_FAILED' | 'SUSPENDED' | 'CANCELLED';
  lastProviderStatus?: string | null;
};

export function PaymentSuccessPage() {
  const navigate = useNavigate();
  const { token, refresh } = useAuth();
  const [searchParams] = useSearchParams();
  const [status, setStatus] = useState<'loading' | 'active' | 'pending' | 'awaiting_payment' | 'configuration' | 'error'>('loading');

  useEffect(() => {
    let cancelled = false;

    async function verify() {
      if (!token) {
        setStatus('error');
        return;
      }

      try {
        const { data } = await api.get('/payments/subscription-status', {
          params: {
            provider: searchParams.get('provider') ?? undefined,
            payment_id: searchParams.get('payment_id') ?? undefined,
            collection_id: searchParams.get('collection_id') ?? undefined,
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
          navigate('/app/dashboard', { replace: true });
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
        <h1 className="mt-3 font-display text-4xl text-ivory">Verificando tu suscripción</h1>
        <p className="mt-4 text-sm leading-7 text-mist">
          {status === 'loading' ? 'Estamos confirmando el estado del pago con la pasarela.' : null}
          {status === 'configuration' ? 'La cuenta está creada, pero Mercado Pago no está configurado correctamente en este entorno. Revisá las variables del backend para continuar con el checkout.' : null}
          {status === 'awaiting_payment' ? 'Todavía no registramos un pago aprobado para esta suscripción. Cuando el checkout esté disponible, completá el pago y luego verificá el estado.' : null}
          {status === 'pending' ? 'El pago volvió correctamente, pero la activación todavía está pendiente. Reintentá en unos segundos.' : null}
          {status === 'error' ? 'No pudimos verificar la suscripción automáticamente. Ingresá de nuevo o contactanos para activarla.' : null}
        </p>
        <div className="mt-8 flex flex-wrap gap-3">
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