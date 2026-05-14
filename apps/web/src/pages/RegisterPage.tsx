import { FormEvent, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../lib/auth';
import { humanizeApiError } from '../lib/humanizeApiError';

export function RegisterPage() {
  const { register } = useAuth();
  const navigate = useNavigate();
  const [form, setForm] = useState({ nombre: '', apellido: '', email: '', password: '' });
  const [error, setError] = useState('');

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    try {
      setError('');
      await register(form);
      navigate('/login');
    } catch (error) {
      setError(humanizeApiError(error, { fallback: 'No pudimos crear la cuenta. Revisá los datos e intentá nuevamente.' }));
    }
  }

  return (
    <div className="grid min-h-screen place-items-center bg-sand px-6">
      <form onSubmit={handleSubmit} className="w-full max-w-lg rounded-[2rem] bg-white p-8 shadow-xl">
        <p className="text-sm uppercase tracking-[0.3em] text-copper">Alta inicial</p>
        <h1 className="mt-3 font-display text-4xl text-ink">Crear cuenta</h1>
        <div className="mt-6 grid gap-4 md:grid-cols-2">
          <input className="rounded-2xl border border-stone-300 px-4 py-3" placeholder="Nombre" value={form.nombre} onChange={(e) => setForm((c) => ({ ...c, nombre: e.target.value }))} />
          <input className="rounded-2xl border border-stone-300 px-4 py-3" placeholder="Apellido" value={form.apellido} onChange={(e) => setForm((c) => ({ ...c, apellido: e.target.value }))} />
          <input className="rounded-2xl border border-stone-300 px-4 py-3 md:col-span-2" placeholder="Email" value={form.email} onChange={(e) => setForm((c) => ({ ...c, email: e.target.value }))} />
          <input className="rounded-2xl border border-stone-300 px-4 py-3 md:col-span-2" type="password" placeholder="Contraseña" value={form.password} onChange={(e) => setForm((c) => ({ ...c, password: e.target.value }))} />
        </div>
        {error ? <p className="mt-4 text-sm text-red-600">{error}</p> : null}
        <button className="mt-6 w-full rounded-2xl bg-copper px-4 py-3 font-semibold text-white">Crear usuario</button>
        <p className="mt-4 text-sm text-stone-600">
          ¿Ya tienes cuenta? <Link className="text-copper" to="/login">Ingresar</Link>
        </p>
      </form>
    </div>
  );
}
