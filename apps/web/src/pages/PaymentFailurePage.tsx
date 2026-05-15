import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../lib/api';
import { toPaidPlanId } from '../lib/accountPlan';
import { useAuth } from '../lib/auth';
import { normalizeCountryCode } from '@barberia/shared';

export function PaymentFailurePage() {
  const { account } = useAuth();
  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState('');

  async function handleRetry() {
    if (!account) {
      return;
    }

    const planId = toPaidPlanId(account.plan);
    if (!planId) {
      return;
    }

    setSubmitting(true);
    setMessage('');
    try {
      const { data } = await api.post('/payments/mercado-pago/subscriptions', {
        accountId: account.id,
        planId,
        billingCycle: 'monthly',
        country: normalizeCountryCode(account.countryCode),
      });

      if (data.checkoutUrl) {
        window.location.href = data.checkoutUrl;
        return;
      }

      setMessage(data.message || 'No pudimos reiniciar el checkout automático.');
    } catch {
      setMessage('No pudimos reiniciar el pago automáticamente.');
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
          Puedes volver a intentar el checkout o ingresar más tarde para continuar la activación desde el mismo flujo comercial.
        </p>
        {message ? <p className="mt-4 text-sm text-amber-300">{message}</p> : null}
        <div className="mt-8 flex flex-wrap gap-3">
          <button type="button" className="rounded-2xl bg-gold px-5 py-3 text-sm font-semibold text-obsidian disabled:opacity-60" disabled={submitting || !account} onClick={() => void handleRetry()}>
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