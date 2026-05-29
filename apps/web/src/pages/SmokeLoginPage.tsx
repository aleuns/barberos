import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../lib/auth';
import { humanizeApiError } from '../lib/humanizeApiError';

const smokeScenarios = [
  {
    title: 'Trial 60 días',
    subtitle: 'Cuenta gratis con acceso normal',
    users: [
      { label: 'Owner', email: 'seed.initial.owner@barberos.fashion' },
      { label: 'Admin', email: 'seed.initial.admin@barberos.fashion' },
      { label: 'Barbero', email: 'seed.initial.barbero@barberos.fashion' },
      { label: 'Cajero', email: 'seed.initial.cajero@barberos.fashion' },
      { label: 'Stock', email: 'seed.initial.stock@barberos.fashion' },
    ],
  },
  {
    title: 'Professional Active',
    subtitle: 'Cuenta premium activa',
    users: [
      { label: 'Owner', email: 'seed.professional.active.owner@barberos.fashion' },
      { label: 'Admin', email: 'seed.professional.active.admin@barberos.fashion' },
      { label: 'Barbero', email: 'seed.professional.active.barbero@barberos.fashion' },
      { label: 'Cajero', email: 'seed.professional.active.cajero@barberos.fashion' },
      { label: 'Stock', email: 'seed.professional.active.stock@barberos.fashion' },
    ],
  },
  {
    title: 'Multi Branch Active',
    subtitle: 'Cuenta multi sucursal activa',
    users: [
      { label: 'Owner', email: 'seed.multi.active.owner@barberos.fashion' },
      { label: 'Admin', email: 'seed.multi.active.admin@barberos.fashion' },
      { label: 'Barbero', email: 'seed.multi.active.barbero@barberos.fashion' },
      { label: 'Cajero', email: 'seed.multi.active.cajero@barberos.fashion' },
      { label: 'Stock', email: 'seed.multi.active.stock@barberos.fashion' },
    ],
  },
  {
    title: 'Cobro pendiente o vencido',
    subtitle: 'Escenarios para revisar restricciones de pago',
    users: [
      { label: 'Pending Payment', email: 'seed.multi.pending.owner@barberos.fashion' },
      { label: 'Grace Period', email: 'seed.professional.grace.owner@barberos.fashion' },
      { label: 'Past Due', email: 'seed.professional.pastdue.owner@barberos.fashion' },
      { label: 'Payment Failed', email: 'seed.professional.failed.owner@barberos.fashion' },
      { label: 'Suspended', email: 'seed.professional.suspended.owner@barberos.fashion' },
      { label: 'Cancelled', email: 'seed.professional.cancelled.owner@barberos.fashion' },
    ],
  },
];

export function SmokeLoginPage() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const [sharedPassword, setSharedPassword] = useState('');
  const [busyEmail, setBusyEmail] = useState<string | null>(null);
  const [error, setError] = useState('');

  async function handleSmokeLogin(email: string) {
    if (!sharedPassword) {
      setError('Ingresá la clave compartida del entorno técnico antes de continuar.');
      return;
    }

    try {
      setBusyEmail(email);
      setError('');
      const session = await login(email, sharedPassword);
      if ('requiresTwoFactor' in session && session.requiresTwoFactor) {
        setError('El usuario técnico seleccionado exige 2FA. Usá el login normal para completar el segundo factor.');
        return;
      } else {
        const authenticatedSession = session as Exclude<typeof session, { requiresTwoFactor: true }>;
        navigate(authenticatedSession.user?.platformRole === 'SUPERADMIN' && !authenticatedSession.impersonation?.active
          ? '/app'
          : authenticatedSession.accessDecision?.canAccessDashboard === false
            ? authenticatedSession.accessDecision.redirectTo
            : '/app');
      }
    } catch (loginError) {
      setError(humanizeApiError(loginError, { authAction: 'login' }));
    } finally {
      setBusyEmail(null);
    }
  }

  return (
    <div className="min-h-screen bg-[radial-gradient(circle_at_top,#2f2117,#161616_58%)] px-6 py-12 text-white">
      <div className="mx-auto max-w-6xl">
        <div className="flex items-start justify-between gap-6">
          <div>
            <p className="text-sm uppercase tracking-[0.3em] text-amber-300">Acceso técnico</p>
            <h1 className="mt-3 font-display text-4xl text-white">Accesos rápidos de desarrollo</h1>
            <p className="mt-3 max-w-2xl text-sm leading-6 text-stone-300">
              Esta pantalla queda reservada para development o staging con flag explícita. Permite entrar con usuarios demo sin escribir email, pero exige una clave compartida conocida solo por el equipo técnico.
            </p>
          </div>
          <Link to="/login" className="rounded-2xl border border-white/15 px-5 py-3 text-sm font-semibold text-white/85">
            Volver al login
          </Link>
        </div>

        {error ? <div className="mt-6 rounded-3xl border border-red-500/30 bg-red-500/10 px-5 py-4 text-sm text-red-100">{error}</div> : null}

        <div className="mt-6 max-w-xl rounded-[2rem] border border-white/10 bg-white/5 p-6 shadow-2xl backdrop-blur">
          <label className="block text-sm text-stone-200">
            <span className="mb-2 block font-semibold text-white">Clave compartida del entorno técnico</span>
            <input
              type="password"
              value={sharedPassword}
              onChange={(event) => setSharedPassword(event.target.value)}
              className="w-full rounded-2xl border border-white/10 bg-black/20 px-4 py-3 text-white placeholder:text-stone-500"
              placeholder="Ingresá la clave de desarrollo o staging"
            />
          </label>
        </div>

        <div className="mt-8 grid gap-6 lg:grid-cols-2">
          {smokeScenarios.map((scenario) => (
            <section key={scenario.title} className="rounded-[2rem] border border-white/10 bg-white/5 p-6 shadow-2xl backdrop-blur">
              <h2 className="font-display text-2xl text-white">{scenario.title}</h2>
              <p className="mt-2 text-sm text-stone-300">{scenario.subtitle}</p>
              <div className="mt-5 space-y-3">
                {scenario.users.map((user) => (
                  <button
                    key={user.email}
                    type="button"
                    onClick={() => void handleSmokeLogin(user.email)}
                    disabled={busyEmail !== null}
                    className="flex w-full items-center justify-between rounded-2xl border border-white/10 bg-black/20 px-4 py-3 text-left transition hover:border-amber-300/40 hover:bg-black/30 disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    <span>
                      <span className="block text-sm font-semibold text-white">{user.label}</span>
                      <span className="block text-xs text-stone-400">{user.email}</span>
                    </span>
                    <span className="text-xs font-semibold uppercase tracking-[0.2em] text-amber-300">
                      {busyEmail === user.email ? 'Ingresando' : 'Entrar'}
                    </span>
                  </button>
                ))}
              </div>
            </section>
          ))}
        </div>
      </div>
    </div>
  );
}