import { type FormEvent, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api } from '../lib/api';
import { humanizeApiError } from '../lib/humanizeApiError';

type VerificationState = 'loading' | 'success' | 'error';

export function VerifyEmailPage() {
  const [searchParams] = useSearchParams();
  const flow = searchParams.get('flow');
  const isSetupFlow = flow === 'setup';
  const isProfessionalInvitationFlow = flow === 'professional-invitation';
  const hasAuthenticatedSession = Boolean(api.defaults.headers.common.Authorization);
  const [state, setState] = useState<VerificationState>(
    isSetupFlow || isProfessionalInvitationFlow ? 'success' : 'loading',
  );
  const [message, setMessage] = useState(
    isSetupFlow
      ? 'Definí tu contraseña para completar el acceso.'
      : isProfessionalInvitationFlow
        ? 'Si no tienes cuenta, completa tus datos para crearla. Si ya existe un usuario con este email, inicia sesión y acepta la invitación con esa cuenta.'
        : 'Validando tu correo...',
  );
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    const token = searchParams.get('token');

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
      setState('success');
      setMessage('Si no tienes cuenta, completa tus datos para crearla. Si ya existe un usuario con este email, inicia sesión y acepta la invitación con esa cuenta.');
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
  }, [isProfessionalInvitationFlow, isSetupFlow, searchParams]);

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

  async function handleProfessionalInvitationSubmit(event: FormEvent<HTMLFormElement>, options?: { useCurrentSession?: boolean }) {
    event.preventDefault();
    const token = searchParams.get('token');
    const useCurrentSession = options?.useCurrentSession ?? false;

    if (!token) {
      setState('error');
      setMessage('Falta el token de invitación. Pedí un nuevo correo.');
      return;
    }

    if (!useCurrentSession && name.trim().length === 0) {
      setState('error');
      setMessage('Debes indicar tu nombre para aceptar la invitación.');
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
      await api.post('/auth/professional-invitations/accept', useCurrentSession ? { token } : { token, name, password }, useCurrentSession ? undefined : { headers: { Authorization: undefined } });
      setState('success');
      setMessage('La invitación quedó aceptada. Ya puedes ingresar con tu acceso profesional.');
      setName('');
      setPassword('');
      setConfirmPassword('');
    } catch (error) {
      setState('error');
      setMessage(humanizeApiError(error, { fallback: 'No pudimos aceptar la invitación. Pedí un nuevo enlace.' }));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="grid min-h-screen place-items-center bg-stone-100 p-6">
      <div className="w-full max-w-xl rounded-[2rem] border border-stone-200 bg-white p-8 shadow-sm">
        <p className="text-sm uppercase tracking-[0.2em] text-copper">Barber Manager</p>
        <h1 className="mt-3 font-display text-4xl text-ink">{isSetupFlow ? 'Activación de acceso' : 'Validación de correo'}</h1>
        <p className={`mt-4 text-sm leading-7 ${state === 'error' ? 'text-rose-700' : 'text-stone-700'}`}>{message}</p>
        {isProfessionalInvitationFlow ? (
          <form className="mt-6 space-y-4" onSubmit={(event) => void handleProfessionalInvitationSubmit(event)}>
            <label className="block text-sm text-stone-700">
              <span className="mb-2 block font-medium">Nombre y apellido</span>
              <input className="w-full rounded-2xl border border-stone-300 px-4 py-3" value={name} onChange={(event) => setName(event.target.value)} />
            </label>
            <label className="block text-sm text-stone-700">
              <span className="mb-2 block font-medium">Nueva contraseña</span>
              <input className="w-full rounded-2xl border border-stone-300 px-4 py-3" type="password" value={password} onChange={(event) => setPassword(event.target.value)} />
            </label>
            <label className="block text-sm text-stone-700">
              <span className="mb-2 block font-medium">Repetir contraseña</span>
              <input className="w-full rounded-2xl border border-stone-300 px-4 py-3" type="password" value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} />
            </label>
            <div className="flex flex-wrap gap-3">
              <button type="submit" disabled={submitting} className="rounded-2xl bg-ink px-4 py-3 text-sm font-semibold text-white disabled:opacity-60">
                {submitting ? 'Aceptando...' : 'Crear acceso y aceptar invitación'}
              </button>
              {hasAuthenticatedSession ? (
                <button
                  type="button"
                  disabled={submitting}
                  className="rounded-2xl border border-stone-300 px-4 py-3 text-sm font-semibold text-stone-700 disabled:opacity-60"
                  onClick={(event) => void handleProfessionalInvitationSubmit(event as unknown as FormEvent<HTMLFormElement>, { useCurrentSession: true })}
                >
                  Aceptar con mi sesión actual
                </button>
              ) : null}
            </div>
          </form>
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
        <div className="mt-6 flex flex-wrap gap-3">
          <Link to="/login" className="rounded-2xl bg-ink px-4 py-3 text-sm font-semibold text-white">Ir a login</Link>
          <Link to="/app/configuracion/seguridad" className="rounded-2xl border border-stone-300 px-4 py-3 text-sm font-semibold text-stone-700">Ir a Seguridad</Link>
        </div>
      </div>
    </div>
  );
}