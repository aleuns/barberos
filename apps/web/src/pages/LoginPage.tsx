import { FormEvent, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../lib/auth';
import { humanizeApiError } from '../lib/humanizeApiError';

export function LoginPage() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    try {
      setError('');
      await login(email, password);
      navigate('/app');
    } catch (error) {
      setError(humanizeApiError(error, { authAction: 'login' }));
    }
  }

  return (
    <div className="grid min-h-screen place-items-center bg-[linear-gradient(135deg,_#161616,_#4a2a17,_#a95d2d)] px-6">
      <form onSubmit={handleSubmit} className="w-full max-w-md rounded-[2rem] bg-white p-8 shadow-2xl">
        <p className="text-sm uppercase tracking-[0.3em] text-copper">Barbería Manager</p>
        <h1 className="mt-3 font-display text-4xl text-ink">Ingresar</h1>
        <div className="mt-6 space-y-4">
          <input className="w-full rounded-2xl border border-stone-300 px-4 py-3" placeholder="Email" value={email} onChange={(e) => setEmail(e.target.value)} />
          <input className="w-full rounded-2xl border border-stone-300 px-4 py-3" type="password" placeholder="Contraseña" value={password} onChange={(e) => setPassword(e.target.value)} />
        </div>
        {error ? <p className="mt-4 text-sm text-red-600">{error}</p> : null}
        <button className="mt-6 w-full rounded-2xl bg-ink px-4 py-3 font-semibold text-white">Entrar</button>
        <p className="mt-4 text-sm text-stone-600">
          ¿No tienes cuenta? <Link className="text-copper" to="/registro">Regístrate</Link>
        </p>
      </form>
    </div>
  );
}
