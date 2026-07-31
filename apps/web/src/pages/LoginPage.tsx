import { FormEvent, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { resolveBrandForProductProfile, resolveBrandTheme } from '@barberos/shared';
import { BrandThemeScope } from '../components/BrandThemeScope';
import { api, resolveAssetUrl } from '../lib/api';
import { useAuth } from '../lib/auth';
import { accountHasFeature } from '../lib/accountPlan';
import { humanizeApiError } from '../lib/humanizeApiError';
import { smokeLoginEnabled } from '../lib/runtimeEnv';
import { useI18n } from '../shared/i18n/i18n';

type PublicAccountPlan = 'INITIAL' | 'PROFESSIONAL' | 'MULTI_BRANCH';

function isValidEmail(value: string) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

type PublicAccount = {
  slug: string;
  plan: PublicAccountPlan;
  realPlan?: PublicAccountPlan | null;
  effectivePlan?: PublicAccountPlan | null;
  businessName: string;
  features?: {
    customBranding?: boolean;
    publicBooking?: boolean;
    multiBranch?: boolean;
  } | null;
  branding: {
    businessName?: string | null;
    primaryColor?: string | null;
    loginBackgroundUrl?: string | null;
    welcomeText?: string | null;
  } | null;
};

export function resolveLoginBrandingEnabled(publicAccount: PublicAccount | null) {
  if (!publicAccount) {
    return false;
  }

  if (typeof publicAccount.features?.customBranding === 'boolean') {
    return publicAccount.features.customBranding;
  }

  return accountHasFeature(publicAccount.effectivePlan ?? publicAccount.plan, 'CUSTOM_BRANDING');
}

function resolvePostLoginPath(session: {
  user?: { platformRole?: 'USER' | 'SUPERADMIN' } | null;
  impersonation?: { active?: boolean } | null;
  securitySetupRequired?: boolean;
  accessDecision?: { canAccessDashboard: boolean; redirectTo: '/app' | '/payment/pending' | '/payment/suspended' | '/payment/cancelled' } | null;
}) {
  if (session.securitySetupRequired) {
    return '/app/configuracion/seguridad';
  }

  if (session.user?.platformRole === 'SUPERADMIN' && !session.impersonation?.active) {
    return '/app';
  }

  if (session.accessDecision?.canAccessDashboard === false) {
    return session.accessDecision.redirectTo;
  }

  return '/app';
}

function resolveRequestedReturnPath(searchParams: URLSearchParams) {
  const returnTo = searchParams.get('returnTo')?.trim() ?? '';
  if (!returnTo.startsWith('/')) {
    return null;
  }

  return returnTo;
}

export function LoginPage() {
  const { login, verifyTwoFactor, resendTwoFactorEmail } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { t } = useI18n();
  const requestedReturnPath = resolveRequestedReturnPath(searchParams);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [twoFactorCode, setTwoFactorCode] = useState('');
  const [trustDevice, setTrustDevice] = useState(true);
  const [deviceLabel, setDeviceLabel] = useState('Equipo habitual');
  const [challenge, setChallenge] = useState<{ challengeId: string; method: 'TOTP' | 'EMAIL'; expiresAt: string; maskedEmail?: string | null } | null>(null);
  const [resendMessage, setResendMessage] = useState('');
  const [error, setError] = useState('');
  const [publicAccount, setPublicAccount] = useState<PublicAccount | null>(null);
  const platformBrand = resolveBrandForProductProfile();
  const platformTheme = resolveBrandTheme();

  useEffect(() => {
    const prefilledEmail = searchParams.get('email')?.trim() ?? '';
    if (!prefilledEmail || !isValidEmail(prefilledEmail)) {
      return;
    }

    setEmail((current) => (current ? current : prefilledEmail));
  }, [searchParams]);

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

  const brandingEnabled = resolveLoginBrandingEnabled(publicAccount);
  const primaryColor = brandingEnabled ? publicAccount?.branding?.primaryColor || platformTheme.primary : platformTheme.primary;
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
      backgroundImage: `linear-gradient(135deg, ${platformTheme.text}, ${platformTheme.primary}, ${primaryColor})`,
    };
  }, [brandingEnabled, platformTheme.primary, platformTheme.text, primaryColor, publicAccount?.branding?.loginBackgroundUrl]);

  const heading = brandingEnabled ? publicAccount?.branding?.businessName || publicAccount?.businessName || t('auth.login.eyebrow') : t('auth.login.eyebrow');
  const welcomeText = brandingEnabled ? publicAccount?.branding?.welcomeText : null;

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();

    if (challenge) {
      if (!twoFactorCode.trim()) {
        setError('Ingresá el código de verificación.');
        return;
      }

      try {
        setError('');
        setResendMessage('');
        const session = await verifyTwoFactor({
          challengeId: challenge.challengeId,
          code: twoFactorCode,
          trustDevice,
          deviceLabel,
        });
        navigate(requestedReturnPath ?? resolvePostLoginPath(session));
      } catch (verifyError) {
        setError(humanizeApiError(verifyError, { fallback: 'No pudimos validar el segundo factor.' }));
      }
      return;
    }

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
      setResendMessage('');
      const session = await login(trimmedEmail, password);
      if ('requiresTwoFactor' in session && session.requiresTwoFactor) {
        setChallenge({
          challengeId: session.challengeId,
          method: session.method,
          expiresAt: session.expiresAt,
          maskedEmail: session.maskedEmail ?? null,
        });
        setTwoFactorCode('');
        return;
      } else {
        const authenticatedSession = session as Exclude<typeof session, { requiresTwoFactor: true }>;
        navigate(requestedReturnPath ?? resolvePostLoginPath(authenticatedSession));
      }
    } catch (error) {
      setError(humanizeApiError(error, { authAction: 'login' }));
    }
  }

  async function handleResendEmailCode() {
    if (!challenge || challenge.method !== 'EMAIL') {
      return;
    }

    try {
      setError('');
      const response = await resendTwoFactorEmail(challenge.challengeId);
      setResendMessage(`Enviamos un nuevo código a ${response.maskedEmail ?? challenge.maskedEmail ?? 'tu correo'}.`);
      setChallenge((current) => current ? { ...current, expiresAt: response.expiresAt } : current);
    } catch (resendError) {
      setError(humanizeApiError(resendError, { fallback: 'No pudimos reenviar el código por email.' }));
    }
  }

  return (
    <BrandThemeScope className="brand-theme-page grid min-h-screen place-items-center px-6" style={backgroundStyle} theme={platformTheme}>
      <form onSubmit={handleSubmit} className="brand-theme-card w-full max-w-md rounded-[2rem] p-8 shadow-2xl">
        <img src={platformBrand.logoHorizontal} alt={platformBrand.name} className="h-12 w-auto max-w-full object-contain" />
        <p className="brand-theme-eyebrow text-sm uppercase tracking-[0.3em]" style={brandingEnabled ? { color: primaryColor } : undefined}>{heading}</p>
        <h1 className="brand-theme-title mt-3 font-display text-4xl">{t('auth.login.title')}</h1>
        {welcomeText ? <p className="brand-theme-muted mt-3 text-sm leading-6">{welcomeText}</p> : null}
        <div className="mt-6 space-y-4">
          {!challenge ? (
            <>
              <input className="brand-theme-input w-full rounded-2xl border px-4 py-3" type="email" placeholder={t('auth.login.emailPlaceholder')} value={email} onChange={(e) => setEmail(e.target.value)} />
              <input className="brand-theme-input w-full rounded-2xl border px-4 py-3" type="password" placeholder={t('auth.login.passwordPlaceholder')} value={password} onChange={(e) => setPassword(e.target.value)} />
            </>
          ) : (
            <>
              <div className="rounded-2xl border border-stone-200 bg-stone-50 px-4 py-3 text-sm text-stone-700">
                {challenge.method === 'TOTP'
                  ? 'Ingresá el código de tu app Authenticator o uno de tus códigos de recuperación.'
                  : `Te enviamos un código a ${challenge.maskedEmail ?? email}.`}
              </div>
              <input className="w-full rounded-2xl border border-stone-300 px-4 py-3" type="text" inputMode="numeric" placeholder={challenge.method === 'TOTP' ? 'Código de Authenticator o recovery code' : 'Código recibido por email'} value={twoFactorCode} onChange={(e) => setTwoFactorCode(e.target.value)} />
              <label className="flex items-center gap-3 rounded-2xl border border-stone-200 px-4 py-3 text-sm text-stone-700">
                <input type="checkbox" checked={trustDevice} onChange={(e) => setTrustDevice(e.target.checked)} />
                Recordar este equipo por 30 días
              </label>
              {trustDevice ? <input className="w-full rounded-2xl border border-stone-300 px-4 py-3" type="text" placeholder="Nombre del equipo (opcional)" value={deviceLabel} onChange={(e) => setDeviceLabel(e.target.value)} /> : null}
            </>
          )}
        </div>
        {error ? <p className="mt-4 text-sm text-red-600">{error}</p> : null}
        {resendMessage ? <p className="mt-4 text-sm text-emerald-700">{resendMessage}</p> : null}
        <button className="brand-theme-primary-action mt-6 w-full rounded-2xl px-4 py-3 font-semibold" style={brandingEnabled ? { backgroundColor: primaryColor, color: '#FFFFFF' } : undefined}>{challenge ? 'Verificar acceso' : t('auth.login.submit')}</button>
        {challenge?.method === 'EMAIL' ? (
          <button type="button" className="mt-3 w-full rounded-2xl border border-stone-300 px-4 py-3 text-sm font-semibold text-stone-700" onClick={() => void handleResendEmailCode()}>
            Reenviar código por email
          </button>
        ) : null}
        {challenge ? (
          <button type="button" className="mt-3 w-full rounded-2xl border border-stone-300 px-4 py-3 text-sm font-semibold text-stone-700" onClick={() => { setChallenge(null); setTwoFactorCode(''); setError(''); }}>
            Volver al login con contraseña
          </button>
        ) : null}
        {smokeLoginEnabled ? (
          <Link
            className="mt-3 block w-full rounded-2xl border border-stone-300 px-4 py-3 text-center text-sm font-semibold text-stone-700"
            to="/smoke-login"
          >
            Acceso técnico demo
          </Link>
        ) : null}
        <p className="mt-4 text-sm text-stone-600">
          {t('auth.login.registerPrompt')} <Link className="font-semibold" style={{ color: primaryColor }} to="/register">{t('auth.login.registerLink')}</Link>
        </p>
      </form>
    </BrandThemeScope>
  );
}
