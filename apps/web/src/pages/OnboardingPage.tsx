import { applyServicePresetResultSchema, isValidWhatsappPhone, resolveBrandForProductProfile, resolveBrandTheme, resolveServicePreset, type ApplyServicePresetResult } from '@barberos/shared';
import { FormEvent, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { humanizeApiError } from '../lib/humanizeApiError';
import { useOnboarding } from '../lib/onboarding';
import { useI18n } from '../shared/i18n/i18n';
import { BrandThemeScope } from '../components/BrandThemeScope';

const totalSteps = 5;

type OnboardingAccountPlan = 'INITIAL' | 'PROFESSIONAL' | 'MULTI_BRANCH';

function toLowerLabel(value: string) {
  return value.charAt(0).toLocaleLowerCase('es-AR') + value.slice(1);
}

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
  const { account, activeBarberiaId, activeSucursalId, barberias, createBarberia } = useAuth();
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
  const [editingBusiness, setEditingBusiness] = useState(false);
  const [barberiaForm, setBarberiaForm] = useState({ nombre: '', telefono: '', direccion: '', email: '' });
  const [barberoForm, setBarberoForm] = useState({ nombre: '', apellido: '', telefono: '', email: '' });
  const [servicioForm, setServicioForm] = useState({ nombre: '', categoria: '', duracionMinutos: '30', precio: '0' });
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [presetResult, setPresetResult] = useState<ApplyServicePresetResult | null>(null);
  const planBadge = resolveOnboardingPlanBadge(account, t);
  const specialty = account?.productProfile?.specialty ?? null;
  const onboardingBrand = resolveBrandForProductProfile(account?.productProfile);
  const onboardingTheme = resolveBrandTheme(account?.productProfile);
  const onboardingTitle = specialty
    ? t('onboarding.specialtyTitle', { specialty: specialty.name })
    : t('onboarding.title');
  const terminology = account?.productProfile?.terminology;
  const professionalSingular = terminology?.professional.singular ?? 'Profesional';
  const professionalPlural = terminology?.professional.plural ?? 'Profesionales';
  const serviceSingular = terminology?.service.singular ?? 'Servicio';
  const servicePlural = terminology?.service.plural ?? 'Servicios';
  const appointmentPlural = terminology?.appointment.plural ?? 'Turnos';
  const appointmentLabel = terminology?.agenda.label ?? 'Agenda';
  const preset = useMemo(() => resolveServicePreset({
    areaSlug: specialty?.area.slug,
    specialtySlug: specialty?.slug,
  }), [specialty?.area.slug, specialty?.slug]);
  const presetCategories = useMemo(() => {
    const categories = new Map<string, typeof preset.services[number][] >();
    for (const service of preset.services) {
      const category = service.category ?? `${servicePlural} sugeridos`;
      categories.set(category, [...(categories.get(category) ?? []), service]);
    }
    return [...categories.entries()];
  }, [preset, servicePlural]);
  const hasPresetProposal = Boolean(specialty && preset.services.length > 0);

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
    if (activeBarberiaId && currentStep < 3 && !editingBusiness) {
      setCurrentStep(3);
    }
  }, [activeBarberiaId, currentStep, editingBusiness, setCurrentStep]);

  const summary = useMemo(
    () => [
      { label: 'Negocio y sucursal principal', value: createdBarberiaName || barberias.find((item) => item.id === activeBarberiaId)?.nombre || t('common.pending') },
      { label: `Primer ${toLowerLabel(professionalSingular)}`, value: createdBarberoName || t('common.notLoaded') },
      { label: `Primer ${toLowerLabel(serviceSingular)}`, value: createdServicioName || (presetResult ? `${presetResult.counts.created} ${toLowerLabel(servicePlural)} sugeridos` : t('common.notLoaded')) },
      { label: 'Primer destino recomendado', value: `${appointmentLabel} / ${appointmentPlural}` },
    ],
    [activeBarberiaId, appointmentLabel, appointmentPlural, barberias, createdBarberiaName, createdBarberoName, createdServicioName, presetResult, professionalSingular, servicePlural, serviceSingular, t],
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
    if (!isValidWhatsappPhone(barberiaForm.telefono)) {
      setError('Ingresá un número de WhatsApp válido. Ejemplo: +54 9 291 123 4567.');
      return;
    }
    setSubmitting(true);
    setError('');
    try {
      if (activeBarberiaId) {
        await api.patch(`/barberias/${activeBarberiaId}`, barberiaForm);
        if (activeSucursalId) {
          await api.patch(`/sucursales/${activeSucursalId}`, {
            nombre: 'Sucursal Principal',
            telefono: barberiaForm.telefono,
            direccion: barberiaForm.direccion,
          });
        }
        updateDraft({ createdBarberiaName: barberiaForm.nombre });
      } else {
        const barberia = await createBarberia(barberiaForm);
        updateDraft({ createdBarberiaName: barberia.nombre });
      }
      setEditingBusiness(false);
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

      setCurrentStep(5);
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
    <BrandThemeScope className="mx-auto max-w-5xl space-y-6" theme={onboardingTheme}>
      <div className="rounded-[2rem] border border-stone-200 bg-white p-8 shadow-sm">
        <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
          <div>
            <img src={onboardingBrand.logoHorizontal} alt={onboardingBrand.name} className="h-11 w-auto max-w-full object-contain" />
            <p className="text-sm uppercase tracking-[0.25em] text-copper">Onboarding</p>
            <h1 className="font-display text-4xl text-ink">{onboardingTitle}</h1>
            {planBadge ? <p className="mt-3 text-sm font-semibold text-stone-500">{planBadge}</p> : null}
          </div>
          <span className="inline-flex shrink-0 whitespace-nowrap rounded-full bg-sand px-4 py-2 text-sm font-semibold text-copper">{t('onboarding.step', { current: currentStep, total: totalSteps })}</span>
        </div>
      </div>

      <div className="rounded-[2rem] border border-stone-200 bg-white p-8 shadow-sm">
        {currentStep === 1 ? (
          <div className="space-y-6">
            <div>
              <h2 className="font-display text-3xl text-ink">{t('onboarding.welcomeTitle')}</h2>
              <p className="mt-3 max-w-2xl text-stone-600">Dejá lista la configuración mínima para empezar a operar sin cargar todo ahora. En pocos pasos vas a poder usar {appointmentLabel.toLocaleLowerCase('es-AR')}, sumar tu primer {toLowerLabel(professionalSingular)} y revisar los {toLowerLabel(servicePlural)} sugeridos para {specialty?.name ?? 'tu actividad'}.</p>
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
              <h2 className="font-display text-3xl text-ink">Completá los datos del negocio y tu sucursal principal</h2>
              <p className="mt-2 text-stone-600">Primero dejamos listo el contexto operativo para abrir la cuenta con un negocio y una Sucursal inicial.</p>
            </div>
            <div className="grid gap-4 md:grid-cols-2">
              <input className="rounded-2xl border border-stone-300 px-4 py-3 md:col-span-2" placeholder={t('onboarding.branchNamePlaceholder')} value={barberiaForm.nombre} onChange={(e) => setBarberiaForm((c) => ({ ...c, nombre: e.target.value }))} required />
              <input className="rounded-2xl border border-stone-300 px-4 py-3" placeholder={t('onboarding.fields.phone')} value={barberiaForm.telefono} onChange={(e) => setBarberiaForm((c) => ({ ...c, telefono: e.target.value }))} />
              <input className="rounded-2xl border border-stone-300 px-4 py-3" placeholder={t('onboarding.fields.email')} value={barberiaForm.email} onChange={(e) => setBarberiaForm((c) => ({ ...c, email: e.target.value }))} />
              <input className="rounded-2xl border border-stone-300 px-4 py-3 md:col-span-2" placeholder={t('settingsPage.fields.address')} value={barberiaForm.direccion} onChange={(e) => setBarberiaForm((c) => ({ ...c, direccion: e.target.value }))} />
            </div>
            {error ? <p className="text-sm text-red-600">{error}</p> : null}
            <div className="flex gap-3">
              <button type="button" className="rounded-2xl border border-stone-300 px-5 py-3 font-semibold text-stone-700" onClick={() => {
                setEditingBusiness(false);
                setCurrentStep(1);
              }}>
                {t('common.actions.back')}
              </button>
              <button className="rounded-2xl bg-ink px-5 py-3 font-semibold text-white" disabled={submitting}>
                {submitting ? t('common.status.saving') : 'Guardar y seguir'}
              </button>
            </div>
          </form>
        ) : null}

        {currentStep === 3 ? (
          <div className="space-y-6">
            <div>
              <p className="text-sm font-semibold text-copper">{specialty?.name ?? 'Tu especialidad'}</p>
              <h2 className="mt-1 font-display text-3xl text-ink">Prepará tu configuración inicial</h2>
              <p className="mt-2 max-w-3xl text-stone-600">Antes de cargar personas y precios, revisá el preset inicial para {toLowerLabel(specialty?.name ?? servicePlural)}. Podés aplicarlo ahora o seguir sin hacerlo.</p>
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
              <p className="rounded-2xl bg-stone-50 p-4 text-sm text-stone-600">Todavía no hay {toLowerLabel(servicePlural)} sugeridos para esta especialidad. Podés seguir y cargar la configuración inicial manualmente.</p>
            )}

            {presetResult ? (
              <div className="border-l-4 border-emerald-600 bg-emerald-50 px-5 py-4" role="status">
                <p className="font-semibold text-emerald-900">{servicePlural} procesados correctamente</p>
                <p className="mt-1 text-sm text-emerald-800">
                  {presetResult.counts.created} creados · {presetResult.counts.existing} ya existentes · {presetResult.counts.skipped} omitidos por coincidencia
                </p>
                <p className="mt-2 text-sm text-emerald-800">Revisá precios, duraciones y visibilidad antes de publicarlos.</p>
              </div>
            ) : null}

            {error ? <p className="text-sm text-red-600">{error}</p> : null}
            <div className="flex flex-wrap gap-3">
              <button type="button" className="rounded-2xl border border-stone-300 px-5 py-3 font-semibold text-stone-700" onClick={() => {
                setEditingBusiness(true);
                setCurrentStep(2);
              }}>
                {t('common.actions.back')}
              </button>
              {!presetResult && hasPresetProposal ? (
                <button type="button" className="rounded-2xl bg-copper px-5 py-3 font-semibold text-white disabled:opacity-60" disabled={submitting} onClick={() => void handleApplyPreset()}>
                  {submitting ? `Agregando ${toLowerLabel(servicePlural)}...` : `Agregar ${toLowerLabel(servicePlural)} sugeridos`}
                </button>
              ) : null}
              <button type="button" className="rounded-2xl border border-stone-300 px-5 py-3 font-semibold text-stone-700" onClick={() => setCurrentStep(4)}>
                {presetResult || !hasPresetProposal ? 'Continuar' : 'Omitir por ahora'}
              </button>
            </div>
          </div>
        ) : null}

        {currentStep === 4 ? (
          <form className="space-y-5" onSubmit={handleCreateBasics}>
            <div>
              <h2 className="font-display text-3xl text-ink">Sumá tu primer {toLowerLabel(professionalSingular)} y revisá tus {toLowerLabel(servicePlural)}</h2>
              <p className="mt-2 text-stone-600">Cargá el primer perfil operativo y, si todavía lo necesitás, dejá creado un {toLowerLabel(serviceSingular)} base con duración y precio inicial. Después vas a poder editar todo desde el sistema.</p>
            </div>
            <div className="grid gap-6 xl:grid-cols-2">
              <div className="space-y-3 rounded-3xl bg-sand p-5">
                <h3 className="font-display text-2xl">Primer {professionalSingular}</h3>
                <input className="w-full rounded-2xl border border-stone-300 px-4 py-3" placeholder={t('onboarding.fields.firstName')} value={barberoForm.nombre} onChange={(e) => setBarberoForm((c) => ({ ...c, nombre: e.target.value }))} />
                <input className="w-full rounded-2xl border border-stone-300 px-4 py-3" placeholder={t('onboarding.fields.lastName')} value={barberoForm.apellido} onChange={(e) => setBarberoForm((c) => ({ ...c, apellido: e.target.value }))} />
                <input className="w-full rounded-2xl border border-stone-300 px-4 py-3" placeholder={t('onboarding.fields.phone')} value={barberoForm.telefono} onChange={(e) => setBarberoForm((c) => ({ ...c, telefono: e.target.value }))} />
                <input className="w-full rounded-2xl border border-stone-300 px-4 py-3" placeholder={t('onboarding.fields.email')} value={barberoForm.email} onChange={(e) => setBarberoForm((c) => ({ ...c, email: e.target.value }))} />
              </div>
              <div className="space-y-3 rounded-3xl bg-sand p-5">
                <h3 className="font-display text-2xl">{hasPresetProposal ? `Agregar un ${toLowerLabel(serviceSingular)} extra` : `Primer ${serviceSingular}`}</h3>
                <input className="w-full rounded-2xl border border-stone-300 px-4 py-3" placeholder={t('settingsPage.fields.name')} value={servicioForm.nombre} onChange={(e) => setServicioForm((c) => ({ ...c, nombre: e.target.value }))} />
                <input className="w-full rounded-2xl border border-stone-300 px-4 py-3" placeholder={t('onboarding.fields.category')} value={servicioForm.categoria} onChange={(e) => setServicioForm((c) => ({ ...c, categoria: e.target.value }))} />
                <input className="w-full rounded-2xl border border-stone-300 px-4 py-3" placeholder={t('onboarding.fields.durationMinutes')} type="number" value={servicioForm.duracionMinutos} onChange={(e) => setServicioForm((c) => ({ ...c, duracionMinutos: e.target.value }))} />
                <input className="w-full rounded-2xl border border-stone-300 px-4 py-3" placeholder={t('onboarding.fields.price')} type="number" value={servicioForm.precio} onChange={(e) => setServicioForm((c) => ({ ...c, precio: e.target.value }))} />
              </div>
            </div>
            {error ? <p className="text-sm text-red-600">{error}</p> : null}
            <div className="flex flex-wrap gap-3">
              <button type="button" className="rounded-2xl border border-stone-300 px-5 py-3 font-semibold text-stone-700" onClick={() => setCurrentStep(3)}>
                {t('common.actions.back')}
              </button>
              <button className="rounded-2xl bg-ink px-5 py-3 font-semibold text-white" disabled={submitting}>
                Guardar y seguir
              </button>
              <button type="button" className="rounded-2xl border border-stone-300 px-5 py-3 font-semibold text-stone-700" onClick={() => setCurrentStep(5)}>
                {t('common.actions.skipForNow')}
              </button>
            </div>
          </form>
        ) : null}

        {currentStep === 5 ? (
          <div className="space-y-6">
            <div>
              <h2 className="font-display text-3xl text-ink">Ya podés empezar a operar</h2>
              <p className="mt-2 text-stone-600">La configuración mínima ya quedó lista. El siguiente paso recomendado es hacer una primera acción real dentro de {appointmentLabel} y terminar los ajustes finos más adelante.</p>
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
                  <p className="mt-2 text-sm text-stone-600">Abrí {appointmentLabel} para crear tu primera gestión y empezar a usar la operación real.</p>
                </div>
                <div className="rounded-2xl border border-stone-200 bg-white p-4">
                  <p className="font-semibold text-ink">Más tarde podés completar</p>
                  <p className="mt-2 text-sm text-stone-600">Caja inicial, productos, proveedores, reservas públicas y usuarios adicionales.</p>
                </div>
              </div>
            </div>
            <div className="flex flex-wrap gap-3">
              <button type="button" className="rounded-2xl border border-stone-300 px-5 py-3 font-semibold text-stone-700" onClick={() => setCurrentStep(4)}>
                {t('common.actions.back')}
              </button>
              <button className="rounded-2xl bg-copper px-5 py-3 font-semibold text-white" onClick={() => finish('/app/turnos')}>
                Ir a {appointmentPlural}
              </button>
              <button type="button" className="rounded-2xl border border-stone-300 px-5 py-3 font-semibold text-stone-700" onClick={() => finish('/app/ventas')}>
                Ir a {serviceSingular === 'Prestación' ? 'Cobros' : 'Facturación'}
              </button>
              <button type="button" className="rounded-2xl border border-stone-300 px-5 py-3 font-semibold text-stone-700" onClick={() => finish('/app/dashboard')}>
                Ir al dashboard
              </button>
            </div>
          </div>
        ) : null}
      </div>
    </BrandThemeScope>
  );
}