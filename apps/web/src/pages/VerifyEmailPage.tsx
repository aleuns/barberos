import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api } from '../lib/api';
import { humanizeApiError } from '../lib/humanizeApiError';

type VerificationState = 'loading' | 'success' | 'error';

export function VerifyEmailPage() {
  const [searchParams] = useSearchParams();
  const [state, setState] = useState<VerificationState>('loading');
  const [message, setMessage] = useState('Validando tu correo...');

  useEffect(() => {
    const token = searchParams.get('token');

    if (!token) {
      setState('error');
      setMessage('Falta el token de validación. Pedí un nuevo correo desde Configuración > Seguridad.');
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
  }, [searchParams]);

  return (
    <div className="grid min-h-screen place-items-center bg-stone-100 p-6">
      <div className="w-full max-w-xl rounded-[2rem] border border-stone-200 bg-white p-8 shadow-sm">
        <p className="text-sm uppercase tracking-[0.2em] text-copper">Barber Manager</p>
        <h1 className="mt-3 font-display text-4xl text-ink">Validación de correo</h1>
        <p className={`mt-4 text-sm leading-7 ${state === 'error' ? 'text-rose-700' : 'text-stone-700'}`}>{message}</p>
        <div className="mt-6 flex flex-wrap gap-3">
          <Link to="/login" className="rounded-2xl bg-ink px-4 py-3 text-sm font-semibold text-white">Ir a login</Link>
          <Link to="/app/configuracion/seguridad" className="rounded-2xl border border-stone-300 px-4 py-3 text-sm font-semibold text-stone-700">Ir a Seguridad</Link>
        </div>
      </div>
    </div>
  );
}