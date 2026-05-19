import { FormEvent, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { api, resolveAssetUrl } from '../lib/api';
import { useAuth } from '../lib/auth';
import { accountHasFeature } from '../lib/accountPlan';
import { humanizeApiError } from '../lib/humanizeApiError';
import { smokeLoginEnabled } from '../lib/runtimeEnv';
import { useI18n } from '../shared/i18n/i18n';

function isValidEmail(value: string) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

type PublicAccount = {
  slug: string;
  plan: 'INITIAL' | 'PROFESSIONAL' | 'MULTI_BRANCH';
  businessName: string;
  branding: {
    businessName?: string | null;
    primaryColor?: string | null;
    loginBackgroundUrl?: string | null;
    welcomeText?: string | null;
  } | null;
};

export function LoginPage() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { t } = useI18n();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [publicAccount, setPublicAccount] = useState<PublicAccount | null>(null);

  useEffect(() => {
    const accountSlug = searchParams.get('account');
    if (!accountSlug) {
      setPublicAccount(null);
      return;
    }

    let cancelled = false;
    void api.get(`/public/accounts/${accountSlug}`).then((response) => {
      if (!cancelled) {
        setPublicAccount(response.data.account);
      }
    }).catch(() => {
      if (!cancelled) {
        setPublicAccount(null);
      }
    });

    return () => {
      cancelled = true;
    };
  }, [searchParams]);

  const brandingEnabled = accountHasFeature(publicAccount?.plan, 'CUSTOM_BRANDING');
  const primaryColor = brandingEnabled ? publicAccount?.branding?.primaryColor || '#a95d2d' : '#a95d2d';
  const backgroundStyle = useMemo(() => {
    const backgroundUrl = brandingEnabled ? resolveAssetUrl(publicAccount?.branding?.loginBackgroundUrl) : null;
    if (backgroundUrl) {
      return {
        backgroundImage: `linear-gradient(135deg, rgba(14,14,14,0.84), rgba(74,42,23,0.72)), url(${backgroundUrl})`,
        backgroundSize: 'cover',
        backgroundPosition: 'center',
      };
    }

    return {
      backgroundImage: `linear-gradient(135deg, #161616, #4a2a17, ${primaryColor})`,
    };
  }, [brandingEnabled, primaryColor, publicAccount?.branding?.loginBackgroundUrl]);

  const heading = brandingEnabled ? publicAccount?.branding?.businessName || publicAccount?.businessName || t('auth.login.eyebrow') : t('auth.login.eyebrow');
  const welcomeText = brandingEnabled ? publicAccount?.branding?.welcomeText : null;
  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    const trimmedEmail = email.trim();

    if (!isValidEmail(trimmedEmail)) {
      setError('Ingresá un email válido.');
      return;
    }

    if (!password.trim()) {
      setError('Ingresá tu contraseña.');
      return;
    }

    try {
      setError('');
      const session = await login(trimmedEmail, password);
      navigate(session.accessDecision?.canAccessDashboard === false ? session.accessDecision.redirectTo : '/app');
    } catch (error) {
      setError(humanizeApiError(error, { authAction: 'login' }));
    }
  }

  return (
    <div className="grid min-h-screen place-items-center px-6" style={backgroundStyle}>
      <form onSubmit={handleSubmit} className="w-full max-w-md rounded-[2rem] bg-white p-8 shadow-2xl">
        <p className="text-sm uppercase tracking-[0.3em]" style={{ color: primaryColor }}>{heading}</p>
        <h1 className="mt-3 font-display text-4xl text-ink">{t('auth.login.title')}</h1>
        {welcomeText ? <p className="mt-3 text-sm leading-6 text-stone-600">{welcomeText}</p> : null}
        <div className="mt-6 space-y-4">
          <input className="w-full rounded-2xl border border-stone-300 px-4 py-3" type="email" placeholder={t('auth.login.emailPlaceholder')} value={email} onChange={(e) => setEmail(e.target.value)} />
          <input className="w-full rounded-2xl border border-stone-300 px-4 py-3" type="password" placeholder={t('auth.login.passwordPlaceholder')} value={password} onChange={(e) => setPassword(e.target.value)} />
        </div>
        {error ? <p className="mt-4 text-sm text-red-600">{error}</p> : null}
        <button className="mt-6 w-full rounded-2xl px-4 py-3 font-semibold text-white" style={{ backgroundColor: primaryColor }}>{t('auth.login.submit')}</button>
        {smokeLoginEnabled ? (
          <Link
            className="mt-3 block w-full rounded-2xl border border-stone-300 px-4 py-3 text-center text-sm font-semibold text-stone-700"
            to="/smoke-login"
          >
            Acceso técnico demo
          </Link>
        ) : null}
        <p className="mt-4 text-sm text-stone-600">
          {t('auth.login.registerPrompt')} <Link className="font-semibold" style={{ color: primaryColor }} to="/registro">{t('auth.login.registerLink')}</Link>
        </p>
      </form>
    </div>
  );
}
