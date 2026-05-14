import { FormEvent, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { humanizeApiError } from '../lib/humanizeApiError';
import { useOnboarding } from '../lib/onboarding';

const totalSteps = 5;

export function OnboardingPage() {
  const navigate = useNavigate();
  const { activeBarberiaId, barberias, createBarberia, selectBarberia } = useAuth();
  const {
    currentStep,
    skipped,
    completed,
    createdBarberiaName,
    createdBarberoName,
    createdServicioName,
    openingBalance,
    setCurrentStep,
    updateDraft,
    markCompleted,
    markSkipped,
  } = useOnboarding();

  const [skipTour, setSkipTour] = useState(false);
  const [barberiaForm, setBarberiaForm] = useState({ nombre: '', telefono: '', direccion: '', email: '' });
  const [barberoForm, setBarberoForm] = useState({ nombre: '', apellido: '', telefono: '', email: '' });
  const [servicioForm, setServicioForm] = useState({ nombre: '', categoria: '', duracionMinutos: '30', precio: '0' });
  const [cajaForm, setCajaForm] = useState({ fecha: new Date().toISOString().slice(0, 10), monto: '', observacion: 'Saldo inicial de caja' });
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (completed && activeBarberiaId) {
      navigate('/app/dashboard', { replace: true });
    }
    if (skipped && !activeBarberiaId) {
      navigate('/app/configuracion', { replace: true });
    }
    if (skipped && activeBarberiaId) {
      navigate('/app/dashboard', { replace: true });
    }
  }, [completed, skipped, activeBarberiaId, navigate]);

  useEffect(() => {
    if (activeBarberiaId && currentStep < 3) {
      setCurrentStep(3);
    }
  }, [activeBarberiaId, currentStep, setCurrentStep]);

  const summary = useMemo(
    () => [
      { label: 'Barbería creada', value: createdBarberiaName || barberias.find((item) => item.id === activeBarberiaId)?.nombre || 'Pendiente' },
      { label: 'Primer barbero', value: createdBarberoName || 'No cargado' },
      { label: 'Primer servicio', value: createdServicioName || 'No cargado' },
      { label: 'Saldo inicial', value: openingBalance ? `$ ${openingBalance}` : 'No cargado' },
    ],
    [createdBarberiaName, createdBarberoName, createdServicioName, openingBalance, barberias, activeBarberiaId],
  );

  async function handleSkip() {
    markSkipped();
    if (activeBarberiaId) {
      navigate('/app/dashboard', { replace: true });
      return;
    }
    navigate('/app/configuracion', { replace: true });
  }

  async function handleCreateBarberia(event: FormEvent) {
    event.preventDefault();
    setSubmitting(true);
    setError('');
    try {
      const barberia = await createBarberia(barberiaForm);
      updateDraft({ createdBarberiaName: barberia.nombre });
      setCurrentStep(3);
    } catch (createError) {
      setError(humanizeApiError(createError, { fallback: 'No pudimos crear la barbería inicial. Revisá los datos e intentá nuevamente.' }));
    } finally {
      setSubmitting(false);
    }
  }

  async function handleCreateBasics(event: FormEvent) {
    event.preventDefault();
    setSubmitting(true);
    setError('');
    try {
      if (barberoForm.nombre && barberoForm.apellido && barberoForm.telefono) {
        await api.post('/barberos', {
          ...barberoForm,
          porcentajeComision: 0,
          colorCalendario: '#a95d2d',
        });
        updateDraft({ createdBarberoName: `${barberoForm.nombre} ${barberoForm.apellido}` });
      }

      if (servicioForm.nombre && servicioForm.categoria) {
        await api.post('/servicios', {
          nombre: servicioForm.nombre,
          categoria: servicioForm.categoria,
          duracionMinutos: Number(servicioForm.duracionMinutos),
          precio: Number(servicioForm.precio),
        });
        updateDraft({ createdServicioName: servicioForm.nombre });
      }

      setCurrentStep(4);
    } catch (saveError) {
      setError(humanizeApiError(saveError, { fallback: 'No pudimos guardar los datos básicos. Revisá los campos e intentá nuevamente.' }));
    } finally {
      setSubmitting(false);
    }
  }

  async function handleCajaInicial(event: FormEvent) {
    event.preventDefault();
    setSubmitting(true);
    setError('');
    try {
      const amount = Number(cajaForm.monto || 0);
      if (amount > 0) {
        await api.post('/movimientos-caja', {
          fecha: cajaForm.fecha,
          tipo: 'INGRESO',
          categoria: 'OTRO',
          descripcion: cajaForm.observacion || 'Saldo inicial de caja',
          importe: amount,
          medioPago: 'EFECTIVO',
          estado: 'CONFIRMADO',
        });
        updateDraft({ openingBalance: amount });
      }
      setCurrentStep(5);
    } catch (cashError) {
      setError(humanizeApiError(cashError, { fallback: 'No pudimos registrar la caja inicial. Intentá nuevamente.' }));
    } finally {
      setSubmitting(false);
    }
  }

  function finish() {
    markCompleted();
    navigate('/app/dashboard', { replace: true });
  }

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div className="rounded-[2rem] border border-stone-200 bg-white p-8 shadow-sm">
        <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
          <div>
            <p className="text-sm uppercase tracking-[0.25em] text-copper">Onboarding</p>
            <h1 className="font-display text-4xl text-ink">Configura tu barbería inicial</h1>
          </div>
          <span className="rounded-full bg-sand px-4 py-2 text-sm font-semibold text-copper">Paso {currentStep} de {totalSteps}</span>
        </div>
      </div>

      <div className="rounded-[2rem] border border-stone-200 bg-white p-8 shadow-sm">
        {currentStep === 1 ? (
          <div className="space-y-6">
            <div>
              <h2 className="font-display text-3xl text-ink">Bienvenido a Barbería Manager</h2>
              <p className="mt-3 max-w-2xl text-stone-600">Vamos a dejar lista tu barbería inicial para que el dashboard y los módulos operativos inicialmente se configuren.</p>
            </div>
            <label className="flex items-center gap-3 rounded-2xl bg-sand px-4 py-4 text-sm text-stone-700">
              <input type="checkbox" checked={skipTour} onChange={(event) => setSkipTour(event.target.checked)} />
              Saltear tour y configurar manualmente
            </label>
            <div className="flex gap-3">
              <button className="rounded-2xl bg-ink px-5 py-3 font-semibold text-white" onClick={() => setCurrentStep(activeBarberiaId ? 3 : 2)}>
                Comenzar
              </button>
              <button
                className="rounded-2xl border border-stone-300 px-5 py-3 font-semibold text-stone-700 disabled:cursor-not-allowed disabled:opacity-50"
                disabled={!skipTour}
                onClick={() => void handleSkip()}
              >
                Continuar sin tour
              </button>
            </div>
          </div>
        ) : null}

        {currentStep === 2 ? (
          <form className="space-y-5" onSubmit={handleCreateBarberia}>
            <div>
              <h2 className="font-display text-3xl text-ink">Crear barbería</h2>
              <p className="mt-2 text-stone-600">Este paso es obligatorio para habilitar el tenant activo.</p>
            </div>
            <div className="grid gap-4 md:grid-cols-2">
              <input className="rounded-2xl border border-stone-300 px-4 py-3 md:col-span-2" placeholder="Nombre de barbería" value={barberiaForm.nombre} onChange={(e) => setBarberiaForm((c) => ({ ...c, nombre: e.target.value }))} required />
              <input className="rounded-2xl border border-stone-300 px-4 py-3" placeholder="Teléfono" value={barberiaForm.telefono} onChange={(e) => setBarberiaForm((c) => ({ ...c, telefono: e.target.value }))} />
              <input className="rounded-2xl border border-stone-300 px-4 py-3" placeholder="Email" value={barberiaForm.email} onChange={(e) => setBarberiaForm((c) => ({ ...c, email: e.target.value }))} />
              <input className="rounded-2xl border border-stone-300 px-4 py-3 md:col-span-2" placeholder="Dirección" value={barberiaForm.direccion} onChange={(e) => setBarberiaForm((c) => ({ ...c, direccion: e.target.value }))} />
            </div>
            {error ? <p className="text-sm text-red-600">{error}</p> : null}
            <div className="flex gap-3">
              <button type="button" className="rounded-2xl border border-stone-300 px-5 py-3 font-semibold text-stone-700" onClick={() => setCurrentStep(1)}>
                Anterior
              </button>
              <button className="rounded-2xl bg-ink px-5 py-3 font-semibold text-white" disabled={submitting}>
                {submitting ? 'Guardando...' : 'Crear y continuar'}
              </button>
            </div>
          </form>
        ) : null}

        {currentStep === 3 ? (
          <form className="space-y-5" onSubmit={handleCreateBasics}>
            <div>
              <h2 className="font-display text-3xl text-ink">Datos básicos opcionales</h2>
              <p className="mt-2 text-stone-600">Puedes crear un primer barbero y un primer servicio ahora, o dejarlo para después.</p>
            </div>
            <div className="grid gap-6 xl:grid-cols-2">
              <div className="space-y-3 rounded-3xl bg-sand p-5">
                <h3 className="font-display text-2xl">Primer barbero</h3>
                <input className="w-full rounded-2xl border border-stone-300 px-4 py-3" placeholder="Nombre" value={barberoForm.nombre} onChange={(e) => setBarberoForm((c) => ({ ...c, nombre: e.target.value }))} />
                <input className="w-full rounded-2xl border border-stone-300 px-4 py-3" placeholder="Apellido" value={barberoForm.apellido} onChange={(e) => setBarberoForm((c) => ({ ...c, apellido: e.target.value }))} />
                <input className="w-full rounded-2xl border border-stone-300 px-4 py-3" placeholder="Teléfono" value={barberoForm.telefono} onChange={(e) => setBarberoForm((c) => ({ ...c, telefono: e.target.value }))} />
                <input className="w-full rounded-2xl border border-stone-300 px-4 py-3" placeholder="Email" value={barberoForm.email} onChange={(e) => setBarberoForm((c) => ({ ...c, email: e.target.value }))} />
              </div>
              <div className="space-y-3 rounded-3xl bg-sand p-5">
                <h3 className="font-display text-2xl">Primer servicio</h3>
                <input className="w-full rounded-2xl border border-stone-300 px-4 py-3" placeholder="Nombre" value={servicioForm.nombre} onChange={(e) => setServicioForm((c) => ({ ...c, nombre: e.target.value }))} />
                <input className="w-full rounded-2xl border border-stone-300 px-4 py-3" placeholder="Categoría" value={servicioForm.categoria} onChange={(e) => setServicioForm((c) => ({ ...c, categoria: e.target.value }))} />
                <input className="w-full rounded-2xl border border-stone-300 px-4 py-3" placeholder="Duración en minutos" type="number" value={servicioForm.duracionMinutos} onChange={(e) => setServicioForm((c) => ({ ...c, duracionMinutos: e.target.value }))} />
                <input className="w-full rounded-2xl border border-stone-300 px-4 py-3" placeholder="Precio" type="number" value={servicioForm.precio} onChange={(e) => setServicioForm((c) => ({ ...c, precio: e.target.value }))} />
              </div>
            </div>
            {error ? <p className="text-sm text-red-600">{error}</p> : null}
            <div className="flex flex-wrap gap-3">
              <button type="button" className="rounded-2xl border border-stone-300 px-5 py-3 font-semibold text-stone-700" onClick={() => setCurrentStep(2)}>
                Anterior
              </button>
              <button className="rounded-2xl bg-ink px-5 py-3 font-semibold text-white" disabled={submitting}>
                Guardar y continuar
              </button>
              <button type="button" className="rounded-2xl border border-stone-300 px-5 py-3 font-semibold text-stone-700" onClick={() => setCurrentStep(4)}>
                Omitir por ahora
              </button>
            </div>
          </form>
        ) : null}

        {currentStep === 4 ? (
          <form className="space-y-5" onSubmit={handleCajaInicial}>
            <div>
              <h2 className="font-display text-3xl text-ink">Caja inicial opcional</h2>
              <p className="mt-2 text-stone-600">Si quieres, registra un saldo inicial para arrancar con caja diaria y mensual.</p>
            </div>
            <div className="grid gap-4 md:grid-cols-2">
              <input className="rounded-2xl border border-stone-300 px-4 py-3" type="date" value={cajaForm.fecha} onChange={(e) => setCajaForm((c) => ({ ...c, fecha: e.target.value }))} />
              <input className="rounded-2xl border border-stone-300 px-4 py-3" type="number" placeholder="Monto inicial" value={cajaForm.monto} onChange={(e) => setCajaForm((c) => ({ ...c, monto: e.target.value }))} />
              <input className="rounded-2xl border border-stone-300 px-4 py-3 md:col-span-2" placeholder="Observación" value={cajaForm.observacion} onChange={(e) => setCajaForm((c) => ({ ...c, observacion: e.target.value }))} />
            </div>
            {error ? <p className="text-sm text-red-600">{error}</p> : null}
            <div className="flex flex-wrap gap-3">
              <button type="button" className="rounded-2xl border border-stone-300 px-5 py-3 font-semibold text-stone-700" onClick={() => setCurrentStep(3)}>
                Anterior
              </button>
              <button className="rounded-2xl bg-ink px-5 py-3 font-semibold text-white" disabled={submitting}>
                Guardar y continuar
              </button>
              <button type="button" className="rounded-2xl border border-stone-300 px-5 py-3 font-semibold text-stone-700" onClick={() => setCurrentStep(5)}>
                Omitir por ahora
              </button>
            </div>
          </form>
        ) : null}

        {currentStep === 5 ? (
          <div className="space-y-6">
            <div>
              <h2 className="font-display text-3xl text-ink">Todo listo</h2>
              <p className="mt-2 text-stone-600">Este es el resumen inicial de tu configuración.</p>
            </div>
            <div className="grid gap-3 md:grid-cols-2">
              {summary.map((item) => (
                <div key={item.label} className="rounded-2xl bg-sand p-4">
                  <p className="text-xs uppercase tracking-[0.2em] text-copper">{item.label}</p>
                  <p className="mt-2 font-semibold text-ink">{item.value}</p>
                </div>
              ))}
            </div>
            <div className="flex flex-wrap gap-3">
              <button type="button" className="rounded-2xl border border-stone-300 px-5 py-3 font-semibold text-stone-700" onClick={() => setCurrentStep(4)}>
                Anterior
              </button>
              <button className="rounded-2xl bg-copper px-5 py-3 font-semibold text-white" onClick={finish}>
                Ir al dashboard
              </button>
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}