import { type FormEvent, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { humanizeApiError } from '../lib/humanizeApiError';

type VerificationState = 'loading' | 'success' | 'error';

type AcceptedProfessionalInvitationResponse = {
  accepted: boolean;
  userCreated: boolean;
  userId: string;
  barberId: string;
  barberiaId: string;
  token: string;
  user: {
    id: string;
    nombre: string;
    apellido: string;
    email: string;
    platformRole?: 'USER' | 'SUPERADMIN';
    emailVerified?: boolean;
    emailVerifiedAt?: string | null;
    twoFactorEnabled?: boolean;
    twoFactorMethod?: 'TOTP' | 'EMAIL' | null;
    recoveryCodesRemaining?: number;
  };
  barberias: Array<{ id: string; nombre: string; rol: string; activa: boolean }>;
  activeBarberiaId: string | null;
  sucursales: Array<{ id: string; nombre: string; activa: boolean }>;
  activeSucursalId: string | null;
  allSucursales?: boolean;
  securitySetupRequired?: boolean;
  localSuperadminTwoFactorBypassEnabled?: boolean;
  impersonation?: null;
  account: unknown;
  accessDecision: {
    canAccessDashboard: boolean;
    status: string;
    reason: string;
    redirectTo: '/app' | '/payment/pending' | '/payment/suspended' | '/payment/cancelled';
  } | null;
};

type ProfessionalInvitationPreview = {
  invitationId: string;
  barberId: string;
  barberiaId: string;
  businessName: string;
  barberName: string;
  email: string;
  expiresAt: string;
  resolution: 'ACCEPT_DIRECTLY' | 'LOGIN_REQUIRED' | 'SIGNUP_REQUIRED';
  hasExistingUser: boolean;
  hasAuthenticatedSession: boolean;
  authenticatedEmailMatches: boolean;
};

function resolveProfessionalInvitationMessage(preview: ProfessionalInvitationPreview) {
  if (preview.resolution === 'ACCEPT_DIRECTLY') {
    return `Ya tienes sesión iniciada con ${preview.email}. Puedes aceptar esta invitación directamente.`;
  }

  if (preview.resolution === 'LOGIN_REQUIRED') {
    return `Ya existe una cuenta con ${preview.email}. Inicia sesión para aceptar la invitación.`;
  }

  return `Crea tu cuenta con ${preview.email} para aceptar la invitación.`;
}

export function VerifyEmailPage() {
  const navigate = useNavigate();
  const { applySessionPayload } = useAuth();
  const [searchParams] = useSearchParams();
  const flow = searchParams.get('flow');
  const isSetupFlow = flow === 'setup';
  const isProfessionalInvitationFlow = flow === 'professional-invitation';
  const hasAuthenticatedSession = Boolean(api.defaults.headers.common.Authorization);
  const token = searchParams.get('token');
  const autoAccept = searchParams.get('autoAccept') === '1';
  const autoAcceptAttemptedRef = useRef(false);
  const [state, setState] = useState<VerificationState>(
    isSetupFlow ? 'success' : 'loading',
  );
  const [message, setMessage] = useState(
    isSetupFlow
      ? 'Definí tu contraseña para completar el acceso.'
      : isProfessionalInvitationFlow
        ? 'Estamos revisando la invitación para mostrarte el siguiente paso correcto.'
        : 'Validando tu correo...',
  );
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [preview, setPreview] = useState<ProfessionalInvitationPreview | null>(null);

  const loginReturnTo = useMemo(() => {
    if (!token) {
      return '/verify-email';
    }

    const params = new URLSearchParams({
      flow: 'professional-invitation',
      token,
      autoAccept: '1',
    });

    return `/verify-email?${params.toString()}`;
  }, [token]);

  const loginLink = useMemo(() => {
    const params = new URLSearchParams({
      email: preview?.email ?? '',
      returnTo: loginReturnTo,
    });

    return `/login?${params.toString()}`;
  }, [loginReturnTo, preview?.email]);

  useEffect(() => {
    if (!token) {
      setState('error');
      setMessage('Falta el token de validación. Pedí un nuevo correo desde Configuración > Seguridad.');
      return;
    }

    if (isSetupFlow) {
      setState('success');
      setMessage('Definí tu contraseña para completar el acceso.');
      return;
    }

    if (isProfessionalInvitationFlow) {
      setState('loading');
      setMessage('Estamos revisando la invitación para mostrarte el siguiente paso correcto.');

      void api.get<{ invitation: ProfessionalInvitationPreview }>('/auth/professional-invitations/preview', {
        params: { token },
      }).then((response) => {
        setPreview(response.data.invitation);
        setState('success');
        setMessage(resolveProfessionalInvitationMessage(response.data.invitation));
      }).catch((error) => {
        setPreview(null);
        setState('error');
        setMessage(humanizeApiError(error, { fallback: 'No pudimos revisar la invitación. Pedí un nuevo enlace.' }));
      });
      return;
    }

    void api.post('/auth/email-verification/confirm', { token })
      .then((response) => {
        setState('success');
        setMessage(response.data.alreadyVerified ? 'Tu correo ya estaba validado.' : 'Tu correo quedó validado correctamente.');
      })
      .catch((error) => {
        setState('error');
        setMessage(humanizeApiError(error, { fallback: 'No pudimos validar el correo. Pedí un nuevo enlace desde Seguridad.' }));
      });
  }, [isProfessionalInvitationFlow, isSetupFlow, token]);

  useEffect(() => {
    if (!isProfessionalInvitationFlow || !autoAccept || !preview || preview.resolution !== 'ACCEPT_DIRECTLY' || autoAcceptAttemptedRef.current) {
      return;
    }

    autoAcceptAttemptedRef.current = true;
    void submitProfessionalInvitation({ useCurrentSession: true });
  }, [autoAccept, isProfessionalInvitationFlow, preview]);

  async function handleSetupSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const token = searchParams.get('token');

    if (!token) {
      setState('error');
      setMessage('Falta el token de activación. Pedí un nuevo correo.');
      return;
    }

    if (password.trim().length < 8) {
      setState('error');
      setMessage('La contraseña debe tener al menos 8 caracteres.');
      return;
    }

    if (password !== confirmPassword) {
      setState('error');
      setMessage('Las contraseñas no coinciden.');
      return;
    }

    setSubmitting(true);
    setState('loading');
    setMessage('Guardando tu nueva contraseña...');

    try {
      await api.post('/auth/access/setup/complete', { token, password });
      setState('success');
      setMessage('Tu acceso quedó listo. Ya podés ingresar con tu email y la nueva contraseña.');
      setPassword('');
      setConfirmPassword('');
    } catch (error) {
      setState('error');
      setMessage(humanizeApiError(error, { fallback: 'No pudimos completar el acceso. Pedí un nuevo enlace.' }));
    } finally {
      setSubmitting(false);
    }
  }

  async function submitProfessionalInvitation(options?: { useCurrentSession?: boolean }) {
    const useCurrentSession = options?.useCurrentSession ?? false;

    if (!token) {
      setState('error');
      setMessage('Falta el token de invitación. Pedí un nuevo correo.');
      return;
    }

    if (!useCurrentSession && password.trim().length < 8) {
      setState('error');
      setMessage('La contraseña debe tener al menos 8 caracteres.');
      return;
    }

    if (!useCurrentSession && password !== confirmPassword) {
      setState('error');
      setMessage('Las contraseñas no coinciden.');
      return;
    }

    setSubmitting(true);
    setState('loading');
    setMessage('Aceptando la invitación...');

    try {
      const { data } = await api.post<AcceptedProfessionalInvitationResponse>(
        '/auth/professional-invitations/accept',
        useCurrentSession ? { token } : { token, password },
        useCurrentSession ? undefined : { headers: { Authorization: undefined } },
      );

      applySessionPayload({
        token: data.token,
        user: data.user,
        barberias: data.barberias,
        activeBarberiaId: data.activeBarberiaId,
        sucursales: data.sucursales,
        activeSucursalId: data.activeSucursalId,
        allSucursales: data.allSucursales,
        securitySetupRequired: data.securitySetupRequired,
        localSuperadminTwoFactorBypassEnabled: data.localSuperadminTwoFactorBypassEnabled,
        impersonation: data.impersonation,
        account: data.account as any,
        accessDecision: data.accessDecision,
      });

      setState('success');
      setMessage('La invitación quedó aceptada. Te estamos llevando a tu perfil.');
      setPassword('');
      setConfirmPassword('');
      navigate('/app/mi-perfil', { replace: true });
    } catch (error) {
      setState('error');
      setMessage(humanizeApiError(error, { fallback: 'No pudimos aceptar la invitación. Pedí un nuevo enlace.' }));
    } finally {
      setSubmitting(false);
    }
  }

  async function handleProfessionalInvitationSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    await submitProfessionalInvitation();
  }

  const professionalHeading = preview ? 'Invitación profesional' : 'Validación de correo';

  return (
    <div className="grid min-h-screen place-items-center bg-stone-100 p-6">
      <div className="w-full max-w-xl rounded-[2rem] border border-stone-200 bg-white p-8 shadow-sm">
        <p className="text-sm uppercase tracking-[0.2em] text-copper">Barber Manager</p>
        <h1 className="mt-3 font-display text-4xl text-ink">{isSetupFlow ? 'Activación de acceso' : isProfessionalInvitationFlow ? professionalHeading : 'Validación de correo'}</h1>
        <p className={`mt-4 text-sm leading-7 ${state === 'error' ? 'text-rose-700' : 'text-stone-700'}`}>{message}</p>
        {isProfessionalInvitationFlow && preview ? (
          <div className="mt-6 space-y-6">
            <div className="rounded-[1.5rem] border border-stone-200 bg-stone-50 p-5 text-sm text-stone-700">
              <div>
                <p className="text-xs uppercase tracking-[0.16em] text-copper">Invitación a trabajar en</p>
                <p className="mt-1 text-2xl font-semibold text-ink">{preview.businessName}</p>
              </div>
              <dl className="mt-4 space-y-3">
                <div>
                  <dt className="text-xs uppercase tracking-[0.14em] text-stone-500">Profesional</dt>
                  <dd className="mt-1 text-base font-medium text-ink">{preview.barberName}</dd>
                </div>
                <div>
                  <dt className="text-xs uppercase tracking-[0.14em] text-stone-500">Correo</dt>
                  <dd className="mt-1 text-base font-medium text-ink">{preview.email}</dd>
                </div>
              </dl>
            </div>

            {preview.resolution === 'ACCEPT_DIRECTLY' ? (
              <button
                type="button"
                disabled={submitting}
                className="rounded-2xl bg-ink px-4 py-3 text-sm font-semibold text-white disabled:opacity-60"
                onClick={() => void submitProfessionalInvitation({ useCurrentSession: true })}
              >
                {submitting ? 'Aceptando...' : 'Aceptar invitación'}
              </button>
            ) : null}

            {preview.resolution === 'LOGIN_REQUIRED' ? (
              <Link to={loginLink} className="inline-flex rounded-2xl bg-ink px-4 py-3 text-sm font-semibold text-white">
                Iniciar sesión y aceptar
              </Link>
            ) : null}

            {preview.resolution === 'SIGNUP_REQUIRED' ? (
              <form className="space-y-4" onSubmit={(event) => void handleProfessionalInvitationSubmit(event)}>
                <label className="block text-sm text-stone-700">
                  <span className="mb-2 block font-medium">Nueva contraseña</span>
                  <input className="w-full rounded-2xl border border-stone-300 px-4 py-3" type="password" value={password} onChange={(event) => setPassword(event.target.value)} />
                </label>
                <label className="block text-sm text-stone-700">
                  <span className="mb-2 block font-medium">Repetir contraseña</span>
                  <input className="w-full rounded-2xl border border-stone-300 px-4 py-3" type="password" value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} />
                </label>
                <button type="submit" disabled={submitting} className="rounded-2xl bg-ink px-4 py-3 text-sm font-semibold text-white disabled:opacity-60">
                  {submitting ? 'Aceptando...' : 'Crear cuenta y aceptar invitación'}
                </button>
              </form>
            ) : null}
          </div>
        ) : isSetupFlow ? (
          <form className="mt-6 space-y-4" onSubmit={handleSetupSubmit}>
            <label className="block text-sm text-stone-700">
              <span className="mb-2 block font-medium">Nueva contraseña</span>
              <input className="w-full rounded-2xl border border-stone-300 px-4 py-3" type="password" value={password} onChange={(event) => setPassword(event.target.value)} />
            </label>
            <label className="block text-sm text-stone-700">
              <span className="mb-2 block font-medium">Repetir contraseña</span>
              <input className="w-full rounded-2xl border border-stone-300 px-4 py-3" type="password" value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} />
            </label>
            <button type="submit" disabled={submitting} className="rounded-2xl bg-ink px-4 py-3 text-sm font-semibold text-white disabled:opacity-60">
              {submitting ? 'Guardando...' : 'Completar acceso'}
            </button>
          </form>
        ) : null}
        {!isProfessionalInvitationFlow ? (
          <div className="mt-6 flex flex-wrap gap-3">
            <Link to="/login" className="rounded-2xl bg-ink px-4 py-3 text-sm font-semibold text-white">Ir a login</Link>
            <Link to="/app/configuracion/seguridad" className="rounded-2xl border border-stone-300 px-4 py-3 text-sm font-semibold text-stone-700">Ir a Seguridad</Link>
          </div>
        ) : null}
        {isProfessionalInvitationFlow && state === 'error' && !preview ? (
          <div className="mt-6 flex flex-wrap gap-3">
            <Link to="/login" className="rounded-2xl bg-ink px-4 py-3 text-sm font-semibold text-white">Ir a login</Link>
          </div>
        ) : null}
      </div>
    </div>
  );
}