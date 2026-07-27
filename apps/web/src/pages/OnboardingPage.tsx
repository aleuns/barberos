import { applyServicePresetResultSchema, resolveServicePreset, type ApplyServicePresetResult } from '@barberos/shared';
import { FormEvent, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { humanizeApiError } from '../lib/humanizeApiError';
import { useOnboarding } from '../lib/onboarding';
import { useI18n } from '../shared/i18n/i18n';

const totalSteps = 5;

type OnboardingAccountPlan = 'INITIAL' | 'PROFESSIONAL' | 'MULTI_BRANCH';

export function resolveOnboardingPlanBadge(
  account: { plan: OnboardingAccountPlan; realPlan?: OnboardingAccountPlan | null; effectivePlan?: OnboardingAccountPlan | null } | null,
  t: (key: string, params?: Record<string, string | number>) => string,
) {
  if (!account) {
    return null;
  }

  const realPlan = account.realPlan ?? account.plan;
  const effectivePlan = account.effectivePlan ?? realPlan;
  const realPlanLabel = t(`auth.register.plans.${realPlan}`);
  const effectivePlanLabel = t(`auth.register.plans.${effectivePlan}`);

  if (effectivePlan !== realPlan) {
    return `Plan contratado: ${realPlanLabel} · Acceso actual: ${effectivePlanLabel}`;
  }

  return t('onboarding.planBadge', { plan: effectivePlanLabel });
}

export function OnboardingPage() {
  const navigate = useNavigate();
  const { account, activeBarberiaId, barberias, createBarberia } = useAuth();
  const { t } = useI18n();
  const {
    currentStep,
    skipped,
    completed,
    createdBarberiaName,
    createdBarberoName,
    createdServicioName,
    setCurrentStep,
    updateDraft,
    markCompleted,
    markSkipped,
  } = useOnboarding();

  const [skipTour, setSkipTour] = useState(false);
  const [barberiaForm, setBarberiaForm] = useState({ nombre: '', telefono: '', direccion: '', email: '' });
  const [barberoForm, setBarberoForm] = useState({ nombre: '', apellido: '', telefono: '', email: '' });
  const [servicioForm, setServicioForm] = useState({ nombre: '', categoria: '', duracionMinutos: '30', precio: '0' });
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [presetResult, setPresetResult] = useState<ApplyServicePresetResult | null>(null);
  const planBadge = resolveOnboardingPlanBadge(account, t);
  const specialty = account?.productProfile?.specialty ?? null;
  const preset = useMemo(() => resolveServicePreset({
    areaSlug: specialty?.area.slug,
    specialtySlug: specialty?.slug,
  }), [specialty?.area.slug, specialty?.slug]);
  const presetCategories = useMemo(() => {
    const categories = new Map<string, typeof preset.services[number][] >();
    for (const service of preset.services) {
      const category = service.category ?? 'Servicios sugeridos';
      categories.set(category, [...(categories.get(category) ?? []), service]);
    }
    return [...categories.entries()];
  }, [preset]);
  const hasPresetProposal = Boolean(specialty && preset.services.length > 0);
  const nextStepAfterBasics = hasPresetProposal ? 4 : 5;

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
      { label: t('onboarding.summary.branchCreated'), value: createdBarberiaName || barberias.find((item) => item.id === activeBarberiaId)?.nombre || t('common.pending') },
      { label: t('onboarding.summary.firstBarber'), value: createdBarberoName || t('common.notLoaded') },
      { label: t('onboarding.summary.firstService'), value: createdServicioName || t('common.notLoaded') },
      { label: 'Primer destino recomendado', value: 'Agenda diaria / Turnos' },
    ],
    [activeBarberiaId, barberias, createdBarberiaName, createdBarberoName, createdServicioName, t],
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
      setError(humanizeApiError(createError, { fallback: t('onboarding.createBranchFallback') }));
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

      setCurrentStep(nextStepAfterBasics);
    } catch (saveError) {
      setError(humanizeApiError(saveError, { fallback: t('onboarding.basicDataFallback') }));
    } finally {
      setSubmitting(false);
    }
  }

  async function handleApplyPreset() {
    setSubmitting(true);
    setError('');
    try {
      const response = await api.post('/servicios/presets/aplicar', {
        presetId: preset.id,
        presetVersion: preset.version,
        confirmed: true,
      });
      setPresetResult(applyServicePresetResultSchema.parse(response.data));
    } catch (applyError) {
      setError(humanizeApiError(applyError, { fallback: 'No pudimos agregar los servicios sugeridos.' }));
    } finally {
      setSubmitting(false);
    }
  }

  function finish(destination: '/app/dashboard' | '/app/turnos' | '/app/ventas' = '/app/turnos') {
    markCompleted();
    navigate(destination, { replace: true });
  }

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div className="rounded-[2rem] border border-stone-200 bg-white p-8 shadow-sm">
        <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
          <div>
            <p className="text-sm uppercase tracking-[0.25em] text-copper">Onboarding</p>
            <h1 className="font-display text-4xl text-ink">{t('onboarding.title')}</h1>
            {planBadge ? <p className="mt-3 text-sm font-semibold text-stone-500">{planBadge}</p> : null}
          </div>
          <span className="rounded-full bg-sand px-4 py-2 text-sm font-semibold text-copper">{t('onboarding.step', { current: currentStep, total: totalSteps })}</span>
        </div>
      </div>

      <div className="rounded-[2rem] border border-stone-200 bg-white p-8 shadow-sm">
        {currentStep === 1 ? (
          <div className="space-y-6">
            <div>
              <h2 className="font-display text-3xl text-ink">{t('onboarding.welcomeTitle')}</h2>
              <p className="mt-3 max-w-2xl text-stone-600">Dejá lista la estructura mínima para empezar a operar sin configurar todo ahora. En pocos pasos vas a poder usar la agenda y pasar al facturador cuando lo necesites.</p>
            </div>
            <label className="flex items-center gap-3 rounded-2xl bg-sand px-4 py-4 text-sm text-stone-700">
              <input type="checkbox" checked={skipTour} onChange={(event) => setSkipTour(event.target.checked)} />
              {t('onboarding.skipTour')}
            </label>
            <div className="flex gap-3">
              <button className="rounded-2xl bg-ink px-5 py-3 font-semibold text-white" onClick={() => setCurrentStep(activeBarberiaId ? 3 : 2)}>
                Empezar
              </button>
              <button
                className="rounded-2xl border border-stone-300 px-5 py-3 font-semibold text-stone-700 disabled:cursor-not-allowed disabled:opacity-50"
                disabled={!skipTour}
                onClick={() => void handleSkip()}
              >
                {t('common.actions.continueWithoutTour')}
              </button>
            </div>
          </div>
        ) : null}

        {currentStep === 2 ? (
          <form className="space-y-5" onSubmit={handleCreateBarberia}>
            <div>
              <h2 className="font-display text-3xl text-ink">Creá tu espacio de trabajo</h2>
              <p className="mt-2 text-stone-600">Primero dejá lista la barbería para que el sistema pueda abrir el contexto operativo correcto.</p>
            </div>
            <div className="grid gap-4 md:grid-cols-2">
              <input className="rounded-2xl border border-stone-300 px-4 py-3 md:col-span-2" placeholder={t('onboarding.branchNamePlaceholder')} value={barberiaForm.nombre} onChange={(e) => setBarberiaForm((c) => ({ ...c, nombre: e.target.value }))} required />
              <input className="rounded-2xl border border-stone-300 px-4 py-3" placeholder={t('onboarding.fields.phone')} value={barberiaForm.telefono} onChange={(e) => setBarberiaForm((c) => ({ ...c, telefono: e.target.value }))} />
              <input className="rounded-2xl border border-stone-300 px-4 py-3" placeholder={t('onboarding.fields.email')} value={barberiaForm.email} onChange={(e) => setBarberiaForm((c) => ({ ...c, email: e.target.value }))} />
              <input className="rounded-2xl border border-stone-300 px-4 py-3 md:col-span-2" placeholder={t('settingsPage.fields.address')} value={barberiaForm.direccion} onChange={(e) => setBarberiaForm((c) => ({ ...c, direccion: e.target.value }))} />
            </div>
            {error ? <p className="text-sm text-red-600">{error}</p> : null}
            <div className="flex gap-3">
              <button type="button" className="rounded-2xl border border-stone-300 px-5 py-3 font-semibold text-stone-700" onClick={() => setCurrentStep(1)}>
                {t('common.actions.back')}
              </button>
              <button className="rounded-2xl bg-ink px-5 py-3 font-semibold text-white" disabled={submitting}>
                {submitting ? t('common.status.saving') : 'Guardar y seguir'}
              </button>
            </div>
          </form>
        ) : null}

        {currentStep === 3 ? (
          <form className="space-y-5" onSubmit={handleCreateBasics}>
            <div>
              <h2 className="font-display text-3xl text-ink">Cargá lo mínimo para atender</h2>
              <p className="mt-2 text-stone-600">Para usar la agenda necesitás al menos un barbero y un servicio. El resto lo podés completar más adelante.</p>
            </div>
            <div className="grid gap-6 xl:grid-cols-2">
              <div className="space-y-3 rounded-3xl bg-sand p-5">
                <h3 className="font-display text-2xl">{t('onboarding.firstBarberTitle')}</h3>
                <input className="w-full rounded-2xl border border-stone-300 px-4 py-3" placeholder={t('onboarding.fields.firstName')} value={barberoForm.nombre} onChange={(e) => setBarberoForm((c) => ({ ...c, nombre: e.target.value }))} />
                <input className="w-full rounded-2xl border border-stone-300 px-4 py-3" placeholder={t('onboarding.fields.lastName')} value={barberoForm.apellido} onChange={(e) => setBarberoForm((c) => ({ ...c, apellido: e.target.value }))} />
                <input className="w-full rounded-2xl border border-stone-300 px-4 py-3" placeholder={t('onboarding.fields.phone')} value={barberoForm.telefono} onChange={(e) => setBarberoForm((c) => ({ ...c, telefono: e.target.value }))} />
                <input className="w-full rounded-2xl border border-stone-300 px-4 py-3" placeholder={t('onboarding.fields.email')} value={barberoForm.email} onChange={(e) => setBarberoForm((c) => ({ ...c, email: e.target.value }))} />
              </div>
              <div className="space-y-3 rounded-3xl bg-sand p-5">
                <h3 className="font-display text-2xl">{t('onboarding.firstServiceTitle')}</h3>
                <input className="w-full rounded-2xl border border-stone-300 px-4 py-3" placeholder={t('settingsPage.fields.name')} value={servicioForm.nombre} onChange={(e) => setServicioForm((c) => ({ ...c, nombre: e.target.value }))} />
                <input className="w-full rounded-2xl border border-stone-300 px-4 py-3" placeholder={t('onboarding.fields.category')} value={servicioForm.categoria} onChange={(e) => setServicioForm((c) => ({ ...c, categoria: e.target.value }))} />
                <input className="w-full rounded-2xl border border-stone-300 px-4 py-3" placeholder={t('onboarding.fields.durationMinutes')} type="number" value={servicioForm.duracionMinutos} onChange={(e) => setServicioForm((c) => ({ ...c, duracionMinutos: e.target.value }))} />
                <input className="w-full rounded-2xl border border-stone-300 px-4 py-3" placeholder={t('onboarding.fields.price')} type="number" value={servicioForm.precio} onChange={(e) => setServicioForm((c) => ({ ...c, precio: e.target.value }))} />
              </div>
            </div>
            {error ? <p className="text-sm text-red-600">{error}</p> : null}
            <div className="flex flex-wrap gap-3">
              <button type="button" className="rounded-2xl border border-stone-300 px-5 py-3 font-semibold text-stone-700" onClick={() => setCurrentStep(2)}>
                {t('common.actions.back')}
              </button>
              <button className="rounded-2xl bg-ink px-5 py-3 font-semibold text-white" disabled={submitting}>
                Guardar y seguir
              </button>
              <button type="button" className="rounded-2xl border border-stone-300 px-5 py-3 font-semibold text-stone-700" onClick={() => setCurrentStep(nextStepAfterBasics)}>
                {t('common.actions.skipForNow')}
              </button>
            </div>
          </form>
        ) : null}

        {currentStep === 4 ? (
          <div className="space-y-6">
            <div>
              <p className="text-sm font-semibold text-copper">{specialty?.name ?? 'Tu especialidad'}</p>
              <h2 className="mt-1 font-display text-3xl text-ink">Servicios sugeridos para tu negocio</h2>
              <p className="mt-2 max-w-3xl text-stone-600">Podés agregarlos ahora o seguir sin hacerlo. Son sugerencias editables y se crean sin precio configurado.</p>
            </div>

            {hasPresetProposal ? (
              <div className="divide-y divide-stone-200 border-y border-stone-200">
                {presetCategories.map(([category, services]) => (
                  <section key={category} className="py-5">
                    <h3 className="font-display text-2xl text-ink">{category}</h3>
                    <ul className="mt-3 grid gap-x-8 gap-y-3 md:grid-cols-2">
                      {services.map((service) => (
                        <li key={service.key} className="flex items-baseline justify-between gap-4 text-sm">
                          <span className="font-medium text-stone-800">{service.name}</span>
                          <span className="shrink-0 text-stone-500">{service.durationMinutes} min · Sin precio</span>
                        </li>
                      ))}
                    </ul>
                  </section>
                ))}
              </div>
            ) : (
              <p className="rounded-2xl bg-stone-50 p-4 text-sm text-stone-600">Todavía no hay servicios sugeridos para esta especialidad. Podés cargarlos desde Servicios cuando quieras.</p>
            )}

            {presetResult ? (
              <div className="border-l-4 border-emerald-600 bg-emerald-50 px-5 py-4" role="status">
                <p className="font-semibold text-emerald-900">Servicios procesados correctamente</p>
                <p className="mt-1 text-sm text-emerald-800">
                  {presetResult.counts.created} creados · {presetResult.counts.existing} ya existentes · {presetResult.counts.skipped} omitidos por coincidencia
                </p>
                <p className="mt-2 text-sm text-emerald-800">Revisá precios, duraciones y visibilidad antes de publicarlos.</p>
              </div>
            ) : null}

            {error ? <p className="text-sm text-red-600">{error}</p> : null}
            <div className="flex flex-wrap gap-3">
              <button type="button" className="rounded-2xl border border-stone-300 px-5 py-3 font-semibold text-stone-700" onClick={() => setCurrentStep(3)}>
                {t('common.actions.back')}
              </button>
              {!presetResult && hasPresetProposal ? (
                <button type="button" className="rounded-2xl bg-copper px-5 py-3 font-semibold text-white disabled:opacity-60" disabled={submitting} onClick={() => void handleApplyPreset()}>
                  {submitting ? 'Agregando servicios...' : 'Agregar servicios sugeridos'}
                </button>
              ) : null}
              <button type="button" className="rounded-2xl border border-stone-300 px-5 py-3 font-semibold text-stone-700" onClick={() => setCurrentStep(5)}>
                {presetResult ? 'Continuar' : 'Omitir por ahora'}
              </button>
            </div>
          </div>
        ) : null}

        {currentStep === 5 ? (
          <div className="space-y-6">
            <div>
              <h2 className="font-display text-3xl text-ink">Ya podés empezar a operar</h2>
              <p className="mt-2 text-stone-600">La estructura mínima ya quedó lista. Lo mejor ahora es hacer una primera acción real dentro del sistema y dejar el resto para más tarde.</p>
            </div>
            <div className="grid gap-3 md:grid-cols-2">
              {summary.map((item) => (
                <div key={item.label} className="rounded-2xl bg-sand p-4">
                  <p className="text-xs uppercase tracking-[0.2em] text-copper">{item.label}</p>
                  <p className="mt-2 font-semibold text-ink">{item.value}</p>
                </div>
              ))}
            </div>
            <div className="rounded-3xl border border-stone-200 bg-stone-50 p-5">
              <p className="text-xs uppercase tracking-[0.22em] text-copper">Qué sigue</p>
              <div className="mt-4 grid gap-3 md:grid-cols-2">
                <div className="rounded-2xl border border-stone-200 bg-white p-4">
                  <p className="font-semibold text-ink">Primera acción recomendada</p>
                  <p className="mt-2 text-sm text-stone-600">Abrí Turnos para crear tu primer turno y empezar a usar la agenda real.</p>
                </div>
                <div className="rounded-2xl border border-stone-200 bg-white p-4">
                  <p className="font-semibold text-ink">Más tarde podés completar</p>
                  <p className="mt-2 text-sm text-stone-600">Caja inicial, productos, proveedores, reservas públicas y usuarios adicionales.</p>
                </div>
              </div>
            </div>
            <div className="flex flex-wrap gap-3">
              <button type="button" className="rounded-2xl border border-stone-300 px-5 py-3 font-semibold text-stone-700" onClick={() => setCurrentStep(hasPresetProposal ? 4 : 3)}>
                {t('common.actions.back')}
              </button>
              <button className="rounded-2xl bg-copper px-5 py-3 font-semibold text-white" onClick={() => finish('/app/turnos')}>
                Ir a Turnos
              </button>
              <button type="button" className="rounded-2xl border border-stone-300 px-5 py-3 font-semibold text-stone-700" onClick={() => finish('/app/ventas')}>
                Ir al facturador
              </button>
              <button type="button" className="rounded-2xl border border-stone-300 px-5 py-3 font-semibold text-stone-700" onClick={() => finish('/app/dashboard')}>
                Ir al dashboard
              </button>
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}