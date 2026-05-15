import type { AccountPlan } from '@barberia/shared';
import { FormEvent, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { api } from '../lib/api';
import { toPaidPlanId } from '../lib/accountPlan';
import { useAuth } from '../lib/auth';
import { humanizeApiError } from '../lib/humanizeApiError';
import { useI18n } from '../shared/i18n/i18n';

const publicPlanToAccountPlan: Record<string, AccountPlan> = {
  initial: 'INITIAL',
  professional: 'PROFESSIONAL',
  multi_branch: 'MULTI_BRANCH',
};

const countryOptions = [
  { value: 'AR', label: 'Argentina' },
  { value: 'UY', label: 'Uruguay' },
  { value: 'CL', label: 'Chile' },
  { value: 'MX', label: 'México' },
  { value: 'CO', label: 'Colombia' },
  { value: 'ES', label: 'España' },
  { value: 'US', label: 'Estados Unidos' },
];

export function RegisterPage() {
  const { register } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { t } = useI18n();
  const initialPlan = useMemo<AccountPlan>(() => {
    const rawPlan = searchParams.get('plan') ?? 'professional';
    return publicPlanToAccountPlan[rawPlan] ?? 'PROFESSIONAL';
  }, [searchParams]);
  const [form, setForm] = useState({ nombre: '', apellido: '', email: '', telefono: '', businessName: '', countryCode: 'AR', plan: initialPlan, password: '' });
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    try {
      setSubmitting(true);
      setError('');
      const session = await register(form);
      const subscription = session.account?.subscription;

      if (!subscription || subscription.status === 'TRIAL' || subscription.status === 'ACTIVE') {
        navigate('/app/onboarding');
        return;
      }

      if (subscription.status === 'PENDING_PAYMENT' && session.account) {
        const planId = toPaidPlanId(session.account.plan);
        if (!planId) {
          navigate('/app/onboarding');
          return;
        }

        const { data } = await api.post('/payments/mercado-pago/subscriptions', {
          accountId: session.account.id,
          planId,
          billingCycle: 'monthly',
          country: session.account.countryCode,
        });

        if (data.checkoutUrl) {
          window.location.href = data.checkoutUrl;
          return;
        }

        navigate('/payment/pending?provider=mercado_pago&mode=configuration', { replace: true });
        return;
      }

      if (subscription.status === 'PENDING_ACTIVATION') {
        navigate('/payment/pending?provider=manual', { replace: true });
        return;
      }

      navigate('/payment/failure?provider=mercado_pago', { replace: true });
    } catch (error) {
      setError(humanizeApiError(error, { fallback: t('auth.register.fallback') }));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="grid min-h-screen place-items-center bg-sand px-6">
      <form onSubmit={handleSubmit} className="w-full max-w-lg rounded-[2rem] bg-white p-8 shadow-xl">
        <p className="text-sm uppercase tracking-[0.3em] text-copper">{t('auth.register.eyebrow')}</p>
        <h1 className="mt-3 font-display text-4xl text-ink">{t('auth.register.title')}</h1>
        <p className="mt-3 text-sm leading-6 text-stone-600">{t('auth.register.subtitle')}</p>
        <div className="mt-5 inline-flex rounded-full bg-stone-100 px-4 py-2 text-xs font-semibold uppercase tracking-[0.2em] text-copper">
          {t('auth.register.selectedPlan')}: {t(`auth.register.plans.${form.plan}`)}
        </div>
        <div className="mt-6 grid gap-4 md:grid-cols-2">
          <input className="rounded-2xl border border-stone-300 px-4 py-3" placeholder={t('auth.register.firstNamePlaceholder')} value={form.nombre} onChange={(e) => setForm((c) => ({ ...c, nombre: e.target.value }))} />
          <input className="rounded-2xl border border-stone-300 px-4 py-3" placeholder={t('auth.register.lastNamePlaceholder')} value={form.apellido} onChange={(e) => setForm((c) => ({ ...c, apellido: e.target.value }))} />
          <input className="rounded-2xl border border-stone-300 px-4 py-3 md:col-span-2" placeholder={t('auth.register.emailPlaceholder')} value={form.email} onChange={(e) => setForm((c) => ({ ...c, email: e.target.value }))} />
          <input className="rounded-2xl border border-stone-300 px-4 py-3" placeholder={t('auth.register.phonePlaceholder')} value={form.telefono} onChange={(e) => setForm((c) => ({ ...c, telefono: e.target.value }))} />
          <input className="rounded-2xl border border-stone-300 px-4 py-3" placeholder={t('auth.register.businessNamePlaceholder')} value={form.businessName} onChange={(e) => setForm((c) => ({ ...c, businessName: e.target.value }))} />
          <select className="rounded-2xl border border-stone-300 px-4 py-3 md:col-span-2" value={form.countryCode} onChange={(e) => setForm((c) => ({ ...c, countryCode: e.target.value }))}>
            {countryOptions.map((option) => (
              <option key={option.value} value={option.value}>{option.label}</option>
            ))}
          </select>
          <input className="rounded-2xl border border-stone-300 px-4 py-3 md:col-span-2" type="password" placeholder={t('auth.register.passwordPlaceholder')} value={form.password} onChange={(e) => setForm((c) => ({ ...c, password: e.target.value }))} />
        </div>
        {error ? <p className="mt-4 text-sm text-red-600">{error}</p> : null}
        <button className="mt-6 w-full rounded-2xl bg-copper px-4 py-3 font-semibold text-white disabled:opacity-60" disabled={submitting}>{submitting ? 'Preparando cuenta...' : t('auth.register.submit')}</button>
        <p className="mt-4 text-sm text-stone-600">
          {t('auth.register.loginPrompt')} <Link className="text-copper" to="/login">{t('auth.register.loginLink')}</Link>
        </p>
      </form>
    </div>
  );
}
