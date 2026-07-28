import type { PublicSpecialty, PublicSpecialtyArea } from '@barberos/api-client';
import { buildRegisterPath, DEFAULT_BILLING_COUNTRY, DEFAULT_BILLING_CURRENCY, listBillingCountryOptions, normalizeBenefitCode, normalizeCountryCode, normalizeReferralCode, publicMarketingSiteSupportsArea, resolvePublicMarketingSiteById, resolveRegisterEntry, trackMetaEvent, type AccountPlan } from '@barberos/shared';
import { FormEvent, useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { describeApiError } from '../lib/humanizeApiError';
import { useI18n } from '../shared/i18n/i18n';

const publicProfessionalTrialBenefitCode = 'LANDING30';

const specialtyPrioritySlugs = [
  'barberia',
  'peluqueria',
  'manicuria-y-unas',
  'pedicuria',
  'pestanas-y-cejas',
  'depilacion-con-cera',
  'estetica',
  'cosmetologia',
  'kinesiologia',
  'psicologia',
  'nutricion',
  'fonoaudiologia',
  'terapia-ocupacional',
] as const;

const specialtyPriority = new Map<string, number>(specialtyPrioritySlugs.map((slug, index) => [slug, index]));

const minimumSpecialtyFallback: PublicSpecialtyArea[] = [
  {
    id: 'fallback-salon',
    slug: 'estetica-y-bienestar',
    name: 'Salón',
    description: 'Belleza y cuidado personal',
    displayOrder: 10,
    specialties: [{ id: 'fallback-barberia', areaId: 'fallback-salon', slug: 'barberia', name: 'Barbería', pluralName: null, summary: null, displayOrder: 10 }],
  },
  {
    id: 'fallback-consulta',
    slug: 'salud',
    name: 'Consulta',
    description: 'Profesionales de salud',
    displayOrder: 20,
    specialties: [{ id: 'fallback-kinesiologia', areaId: 'fallback-consulta', slug: 'kinesiologia', name: 'Kinesiología', pluralName: null, summary: null, displayOrder: 10 }],
  },
];

type RegisterAccessDecision = {
  canAccessDashboard: boolean;
  redirectTo?: '/app' | '/payment/pending' | '/payment/suspended' | '/payment/cancelled' | null;
};

type RegisterSubscription = {
  status: string;
  provider?: string | null;
} | null;

type PostRegisterDestination = {
  to: string;
  replace: boolean;
};

function isValidEmail(value: string) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

function resolveLegacyRegisterFallback(subscription: RegisterSubscription): PostRegisterDestination {
  if (!subscription || subscription.status === 'TRIAL' || subscription.status === 'ACTIVE') {
    return { to: '/app/onboarding', replace: false };
  }

  if (subscription.status === 'PENDING_PAYMENT') {
    return { to: '/payment/pending?provider=mercado_pago', replace: true };
  }

  if (subscription.status === 'PENDING_ACTIVATION') {
    return { to: '/payment/pending?provider=manual', replace: true };
  }

  return { to: '/payment/failure?provider=mercado_pago', replace: true };
}

export function resolvePostRegisterDestination(input: {
  accessDecision?: RegisterAccessDecision | null;
  subscription?: RegisterSubscription;
}): PostRegisterDestination {
  const accessDecision = input.accessDecision;
  const subscription = input.subscription ?? null;

  if (accessDecision) {
    if (accessDecision.canAccessDashboard) {
      return { to: '/app/onboarding', replace: false };
    }

    if (accessDecision.redirectTo === '/payment/pending') {
      return {
        to: subscription?.provider === 'MANUAL' ? '/payment/pending?provider=manual' : '/payment/pending?provider=mercado_pago',
        replace: true,
      };
    }

    if (accessDecision.redirectTo === '/payment/suspended') {
      return { to: '/payment/suspended', replace: true };
    }

    if (accessDecision.redirectTo === '/payment/cancelled') {
      return { to: '/payment/cancelled', replace: true };
    }

    return { to: '/app/onboarding', replace: false };
  }

  // Temporary compatibility fallback for legacy sessions that do not yet include accessDecision.
  return resolveLegacyRegisterFallback(subscription);
}

const countryOptions = listBillingCountryOptions();

export function buildRegisterAttribution(entry: ReturnType<typeof resolveRegisterEntry>) {
  return {
    referralCode: entry.referralCode || undefined,
    benefitCode: entry.benefitCode || undefined,
    campaignCode: entry.campaignCode || undefined,
    specialtySlug: entry.specialtySlug || undefined,
    acquisitionSiteId: entry.acquisitionSiteId || undefined,
    prospectId: entry.prospectId || undefined,
    utmSource: entry.utmSource || undefined,
    utmMedium: entry.utmMedium || undefined,
    utmCampaign: entry.utmCampaign || undefined,
    utmContent: entry.utmContent || undefined,
    utmTerm: entry.utmTerm || undefined,
    fbclid: entry.fbclid || undefined,
  };
}

function prioritizeSpecialtyAreas(areas: readonly PublicSpecialtyArea[]) {
  return areas
    .map((area) => ({
      ...area,
      specialties: [...area.specialties].sort((left, right) => {
        const leftPriority = specialtyPriority.get(left.slug) ?? Number.MAX_SAFE_INTEGER;
        const rightPriority = specialtyPriority.get(right.slug) ?? Number.MAX_SAFE_INTEGER;
        return leftPriority - rightPriority || left.displayOrder - right.displayOrder || left.name.localeCompare(right.name, 'es');
      }),
    }))
    .sort((left, right) => left.displayOrder - right.displayOrder || left.name.localeCompare(right.name, 'es'));
}

function resolveSpecialtyAreasFallback(acquisitionSiteId?: string) {
  const site = resolvePublicMarketingSiteById(acquisitionSiteId);
  if (!site) {
    return minimumSpecialtyFallback;
  }

  return minimumSpecialtyFallback.filter((area) => publicMarketingSiteSupportsArea(site, area.slug));
}

export function resolveRegisterSpecialtySelection(params: {
  areas: readonly PublicSpecialtyArea[];
  specialtySlug?: string | null;
}) {
  const selectedArea = params.areas.find((area) => area.specialties.some((specialty) => specialty.slug === params.specialtySlug))
    ?? params.areas[0]
    ?? null;
  const selectedSpecialty = selectedArea?.specialties.find((specialty) => specialty.slug === params.specialtySlug)
    ?? selectedArea?.specialties[0]
    ?? null;

  return {
    areaSlug: selectedArea?.slug ?? null,
    specialtySlug: selectedSpecialty?.slug ?? null,
  };
}

export function RegisterPage() {
  const { register, logout, token } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const { t } = useI18n();
  const registerEntry = useMemo(() => resolveRegisterEntry(searchParams), [searchParams]);
  const registerAttribution = useMemo(() => buildRegisterAttribution(registerEntry), [registerEntry]);
  const hasExplicitPlanParam = searchParams.has('plan');
  const selectedPlan = registerEntry.plan;
  const initialReferralCode = registerEntry.referralCode;
  const initialBenefitCode = registerEntry.benefitCode;
  const isPublicProfessionalTrial = selectedPlan === 'PROFESSIONAL' && initialBenefitCode === publicProfessionalTrialBenefitCode;
  const [form, setForm] = useState<{
    nombre: string;
    apellido: string;
    email: string;
    telefono: string;
    businessName: string;
    countryCode: string;
    plan: AccountPlan;
    password: string;
    referralCode: string;
    benefitCode: string;
  }>({
    nombre: '',
    apellido: '',
    email: '',
    telefono: '',
    businessName: '',
    countryCode: DEFAULT_BILLING_COUNTRY,
    plan: (selectedPlan ?? 'INITIAL') as AccountPlan,
    password: '',
    referralCode: initialReferralCode,
    benefitCode: initialBenefitCode,
  });
  const [error, setError] = useState('');
  const [errorAction, setErrorAction] = useState<{ to: string; label: string } | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [referralState, setReferralState] = useState<{ status: 'idle' | 'checking' | 'valid' | 'invalid'; message: string }>({ status: initialReferralCode ? 'checking' : 'idle', message: '' });
  const [benefitCodeState, setBenefitCodeState] = useState<{
    status: 'idle' | 'checking' | 'valid' | 'invalid';
    message: string;
    benefitName?: string;
  }>({ status: initialBenefitCode ? 'checking' : 'idle', message: '' });
  const [registerNotice, setRegisterNotice] = useState<{ tone: 'success' | 'warning'; message: string } | null>(null);
  const [invitationEditorOpen, setInvitationEditorOpen] = useState(false);
  const [specialtyAreas, setSpecialtyAreas] = useState<PublicSpecialtyArea[]>(() => prioritizeSpecialtyAreas(resolveSpecialtyAreasFallback(registerAttribution.acquisitionSiteId)));
  const [specialtyCatalogError, setSpecialtyCatalogError] = useState('');
  const [selectedAreaSlug, setSelectedAreaSlug] = useState<string | null>(null);
  const [selectedSpecialtySlug, setSelectedSpecialtySlug] = useState<string | null>(null);
  const metaDebug = import.meta.env.DEV;

  const activeInvitationCode = normalizeReferralCode(form.referralCode);
  const selectedArea = specialtyAreas.find((area) => area.slug === selectedAreaSlug) ?? specialtyAreas[0] ?? null;
  const selectedSpecialty = selectedArea?.specialties.find((specialty) => specialty.slug === selectedSpecialtySlug) ?? null;

  function choosePlan(plan: AccountPlan) {
    navigate(buildRegisterPath({
      plan,
      referralCode: initialReferralCode || undefined,
      benefitCode: initialBenefitCode || undefined,
      campaignCode: registerAttribution.campaignCode,
      specialtySlug: registerAttribution.specialtySlug,
      acquisitionSiteId: registerAttribution.acquisitionSiteId,
      prospectId: registerAttribution.prospectId,
      utmSource: registerAttribution.utmSource,
      utmMedium: registerAttribution.utmMedium,
      utmCampaign: registerAttribution.utmCampaign,
      utmContent: registerAttribution.utmContent,
      utmTerm: registerAttribution.utmTerm,
      fbclid: registerAttribution.fbclid,
    }));
  }

  function choosePublicProfessionalTrial() {
    navigate(buildRegisterPath({
      plan: 'PROFESSIONAL',
      referralCode: initialReferralCode || undefined,
      benefitCode: initialBenefitCode || publicProfessionalTrialBenefitCode,
      campaignCode: registerAttribution.campaignCode,
      specialtySlug: registerAttribution.specialtySlug,
      acquisitionSiteId: registerAttribution.acquisitionSiteId,
      prospectId: registerAttribution.prospectId,
      utmSource: registerAttribution.utmSource,
      utmMedium: registerAttribution.utmMedium,
      utmCampaign: registerAttribution.utmCampaign,
      utmContent: registerAttribution.utmContent,
      utmTerm: registerAttribution.utmTerm,
      fbclid: registerAttribution.fbclid,
    }));
  }

  function openInvitationEditor() {
    setInvitationEditorOpen(true);
  }

  function closeInvitationEditor() {
    setForm((current) => ({
      ...current,
      referralCode: initialReferralCode,
    }));
    setInvitationEditorOpen(false);
  }

  useEffect(() => {
    if (!selectedPlan) {
      return;
    }

    setForm((current) => (current.plan === selectedPlan ? current : { ...current, plan: selectedPlan }));
  }, [selectedPlan]);

  useEffect(() => {
    if (!initialReferralCode) {
      return;
    }

    setForm((current) => (current.referralCode ? current : { ...current, referralCode: initialReferralCode }));
  }, [initialReferralCode]);

  useEffect(() => {
    if (!initialBenefitCode) {
      return;
    }

    setForm((current) => (current.benefitCode ? current : { ...current, benefitCode: initialBenefitCode }));
  }, [initialBenefitCode]);

  useEffect(() => {
    let cancelled = false;

    void api.get<{ items: PublicSpecialtyArea[] }>('/public/specialty-areas', {
      params: registerAttribution.acquisitionSiteId
        ? { site: registerAttribution.acquisitionSiteId }
        : undefined,
    })
      .then((response) => {
        if (cancelled) {
          return;
        }

        const nextAreas = response.data.items?.length
          ? prioritizeSpecialtyAreas(response.data.items)
          : prioritizeSpecialtyAreas(resolveSpecialtyAreasFallback(registerAttribution.acquisitionSiteId));
        setSpecialtyAreas(nextAreas);
        setSpecialtyCatalogError('');
      })
      .catch(() => {
        if (cancelled) {
          return;
        }

        setSpecialtyAreas(prioritizeSpecialtyAreas(resolveSpecialtyAreasFallback(registerAttribution.acquisitionSiteId)));
        setSpecialtyCatalogError('No pudimos cargar todas las especialidades. Podés continuar con un catálogo reducido.');
      });

    return () => {
      cancelled = true;
    };
  }, [registerAttribution.acquisitionSiteId]);

  useEffect(() => {
    const initialSelection = resolveRegisterSpecialtySelection({
      areas: specialtyAreas,
      specialtySlug: registerAttribution.specialtySlug,
    });

    setSelectedAreaSlug((current) => (
      current && specialtyAreas.some((area) => area.slug === current)
        ? current
        : initialSelection.areaSlug
    ));
    setSelectedSpecialtySlug((current) => {
      const area = specialtyAreas.find((item) => item.slug === (selectedAreaSlug ?? initialSelection.areaSlug)) ?? specialtyAreas[0] ?? null;
      if (current && area?.specialties.some((specialty) => specialty.slug === current)) {
        return current;
      }

      if (registerAttribution.specialtySlug && area?.specialties.some((specialty) => specialty.slug === registerAttribution.specialtySlug)) {
        return registerAttribution.specialtySlug;
      }

      return area?.specialties[0]?.slug ?? null;
    });
  }, [registerAttribution.specialtySlug, selectedAreaSlug, specialtyAreas]);

  useEffect(() => {
    if (!hasExplicitPlanParam || !selectedPlan || !selectedSpecialtySlug) {
      return;
    }

    const nextPath = buildRegisterPath({
      plan: form.plan,
      referralCode: initialReferralCode || undefined,
      benefitCode: initialBenefitCode || undefined,
      campaignCode: registerAttribution.campaignCode,
      specialtySlug: selectedSpecialtySlug,
      acquisitionSiteId: registerAttribution.acquisitionSiteId,
      prospectId: registerAttribution.prospectId,
      utmSource: registerAttribution.utmSource,
      utmMedium: registerAttribution.utmMedium,
      utmCampaign: registerAttribution.utmCampaign,
      utmContent: registerAttribution.utmContent,
      utmTerm: registerAttribution.utmTerm,
      fbclid: registerAttribution.fbclid,
    });

    if (`${location.pathname}${location.search}` !== nextPath) {
      navigate(nextPath, { replace: true });
    }
  }, [
    form.plan,
    initialBenefitCode,
    initialReferralCode,
    location.pathname,
    location.search,
    navigate,
    registerAttribution.acquisitionSiteId,
    registerAttribution.campaignCode,
    registerAttribution.fbclid,
    registerAttribution.prospectId,
    registerAttribution.utmCampaign,
    registerAttribution.utmContent,
    registerAttribution.utmMedium,
    registerAttribution.utmSource,
    registerAttribution.utmTerm,
    selectedSpecialtySlug,
  ]);

  useEffect(() => {
    const normalizedCode = normalizeReferralCode(form.referralCode);

    if (!normalizedCode) {
      setReferralState({ status: 'idle', message: '' });
      return;
    }

    let cancelled = false;
    const timer = window.setTimeout(() => {
      setReferralState({ status: 'checking', message: t('auth.register.referralChecking') });
      void api.get(`/referrals/codes/${encodeURIComponent(normalizedCode)}/validate`)
        .then((response) => {
          if (cancelled) {
            return;
          }

          setReferralState({
            status: response.data.valid ? 'valid' : 'invalid',
            message: response.data.message,
          });
        })
        .catch(() => {
          if (cancelled) {
            return;
          }

          setReferralState({
            status: 'invalid',
            message: t('auth.register.referralInvalid'),
          });
        });
    }, 350);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [form.referralCode, t]);

  useEffect(() => {
    const normalizedCode = normalizeBenefitCode(form.benefitCode);

    if (!normalizedCode) {
      setBenefitCodeState({ status: 'idle', message: '' });
      return;
    }

    let cancelled = false;
    const timer = window.setTimeout(() => {
      setBenefitCodeState({ status: 'checking', message: 'Validando código promocional...' });
      void api.get(`/public/benefit-codes/${encodeURIComponent(normalizedCode)}/preview`)
        .then((response) => {
          if (cancelled) {
            return;
          }

          const data = response.data as {
            valid: boolean;
            message: string;
            benefit?: { name?: string | null };
          };
          if (data.valid) {
            setBenefitCodeState({
              status: 'valid',
              message: 'Beneficio comercial disponible para esta cuenta.',
              benefitName: data.benefit?.name ?? undefined,
            });
            return;
          }

          setBenefitCodeState({
            status: 'invalid',
            message: data.message,
          });
        })
        .catch(() => {
          if (cancelled) {
            return;
          }

          setBenefitCodeState({
            status: 'invalid',
            message: 'No pudimos validar el código promocional en este momento.',
          });
        });
    }, 350);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [form.benefitCode]);

  function navigateAfterRegister(session: {
    account: { subscription: { status: string; provider?: string | null } | null } | null;
    accessDecision?: { canAccessDashboard: boolean; redirectTo: '/app' | '/payment/pending' | '/payment/suspended' | '/payment/cancelled' } | null;
    registerBenefitCode?: { applied: boolean; message: string } | null;
  }) {
    const destination = resolvePostRegisterDestination({
      accessDecision: session.accessDecision,
      subscription: session.account?.subscription,
    });

    if (session.registerBenefitCode) {
      setRegisterNotice({
        tone: session.registerBenefitCode.applied ? 'success' : 'warning',
        message: session.registerBenefitCode.message,
      });
      window.setTimeout(() => {
        navigate(destination.to, { replace: destination.replace });
      }, 900);
      return true;
    }

    navigate(destination.to, { replace: destination.replace });
    return false;
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    const trimmedEmail = form.email.trim();

    if (!selectedSpecialty?.slug) {
      setError('Elegí el área y la especialidad principal de tu cuenta.');
      return;
    }

    if (!isValidEmail(trimmedEmail)) {
      setError('Ingresá un email válido.');
      return;
    }

    if (!form.password.trim()) {
      setError('Ingresá tu contraseña.');
      return;
    }

    let redirectScheduled = false;

    try {
      setSubmitting(true);
      setError('');
      setErrorAction(null);
      setRegisterNotice(null);
      const normalizedCountryCode = normalizeCountryCode(form.countryCode);
      const session = await register({
        ...form,
        email: trimmedEmail,
        countryCode: normalizedCountryCode,
        referralCode: normalizeReferralCode(form.referralCode) || undefined,
        benefitCode: normalizeBenefitCode(form.benefitCode) || undefined,
        campaignCode: registerAttribution.campaignCode,
        specialtySlug: selectedSpecialty.slug,
        acquisitionSiteId: registerAttribution.acquisitionSiteId,
        prospectId: registerAttribution.prospectId,
        utmSource: registerAttribution.utmSource,
        utmMedium: registerAttribution.utmMedium,
        utmCampaign: registerAttribution.utmCampaign,
        utmContent: registerAttribution.utmContent,
        utmTerm: registerAttribution.utmTerm,
      });
      const resolvedBenefitCode = session.registerBenefitCode?.code ?? normalizeBenefitCode(form.benefitCode) ?? undefined;

      trackMetaEvent('CompleteRegistration', {
        source_app: 'web',
        register_plan: form.plan,
        country_code: normalizedCountryCode,
        benefit_code: resolvedBenefitCode,
        referral_present: Boolean(normalizeReferralCode(form.referralCode)),
        campaign_code: registerEntry.campaignCode || undefined,
        utm_source: registerEntry.utmSource || undefined,
        utm_medium: registerEntry.utmMedium || undefined,
        utm_campaign: registerEntry.utmCampaign || undefined,
      }, {
        debug: metaDebug,
      });

      const benefitCode = session.registerBenefitCode?.applied
        ? session.registerBenefitCode.code
        : resolvedBenefitCode;
      const qualifiesForTrial = session.account?.subscription?.status === 'TRIAL'
        || session.accessDecision?.reason === 'ACCESS_OVERLAY'
        || benefitCode === publicProfessionalTrialBenefitCode;

      if (qualifiesForTrial) {
        trackMetaEvent('StartTrial', {
          source_app: 'web',
          register_plan: form.plan,
          subscription_status: session.account?.subscription?.status || undefined,
          access_reason: session.accessDecision?.reason || undefined,
          benefit_code: benefitCode || undefined,
          redirect_to: session.accessDecision?.redirectTo || undefined,
        }, {
          debug: metaDebug,
        });
      }

      redirectScheduled = navigateAfterRegister(session);
    } catch (error) {
      const descriptor = describeApiError(error, { fallback: t('auth.register.fallback') });
      setError(descriptor.message);
      setErrorAction(descriptor.action ? { to: descriptor.action.to, label: 'Ingresar para continuar el pago' } : null);
    } finally {
      if (!redirectScheduled) {
        setSubmitting(false);
      }
    }
  }

  function continueWithCurrentSession() {
    navigate('/app', { replace: true });
  }

  function closeSessionAndContinueRegister() {
    logout();
    navigate(`${location.pathname}${location.search}`, { replace: true });
  }

  if (!hasExplicitPlanParam) {
    return (
      <div className="grid min-h-screen place-items-center bg-sand px-6">
        <div className="w-full max-w-5xl rounded-[2rem] bg-white p-8 shadow-xl">
          <p className="text-sm uppercase tracking-[0.3em] text-copper">Alta inicial</p>
          <h1 className="mt-3 font-display text-4xl text-ink">Elegí tu plan para continuar</h1>
          <p className="mt-3 max-w-3xl text-sm leading-6 text-stone-600">
            Primero definí el plan comercial y después completás el alta. Si llegaste con un referido, lo conservamos automáticamente durante todo el proceso.
          </p>
          <div className="mt-5 flex flex-wrap gap-3">
            <div className="inline-flex rounded-full bg-stone-100 px-4 py-2 text-xs font-semibold uppercase tracking-[0.2em] text-copper">
              {initialReferralCode ? `Invitación ${initialReferralCode}` : 'Alta sin invitación'}
            </div>
            {initialBenefitCode ? (
              <div className="inline-flex rounded-full bg-stone-100 px-4 py-2 text-xs font-semibold uppercase tracking-[0.2em] text-copper">
                Promo {initialBenefitCode}
              </div>
            ) : null}
          </div>
          <div className="mt-8 grid gap-4 lg:grid-cols-3">
            <button type="button" onClick={choosePublicProfessionalTrial} className="rounded-[1.75rem] border border-stone-200 bg-stone-50 p-6 text-left transition hover:border-copper/40 hover:bg-white hover:shadow-lg">
              <p className="text-xs uppercase tracking-[0.18em] text-copper">Prueba gratis</p>
              <h2 className="mt-3 font-display text-3xl text-ink">Professional</h2>
              <p className="mt-3 text-sm leading-6 text-stone-600">Probá Professional por 30 días con acceso comercial completo y sin tarjeta para empezar.</p>
              <p className="mt-5 text-sm font-semibold text-ink">Probar Professional gratis</p>
            </button>
            <button type="button" onClick={() => choosePlan('PROFESSIONAL')} className="rounded-[1.75rem] border border-stone-200 bg-stone-50 p-6 text-left transition hover:border-copper/40 hover:bg-white hover:shadow-lg">
              <p className="text-xs uppercase tracking-[0.18em] text-copper">Plan pago</p>
              <h2 className="mt-3 font-display text-3xl text-ink">Profesional</h2>
              <p className="mt-3 text-sm leading-6 text-stone-600">Para una barbería operativa con agenda, ventas, caja e inventario desde el primer día.</p>
              <p className="mt-5 text-sm font-semibold text-ink">Continuar con Profesional</p>
            </button>
            <button type="button" onClick={() => choosePlan('MULTI_BRANCH')} className="rounded-[1.75rem] border border-stone-200 bg-stone-50 p-6 text-left transition hover:border-copper/40 hover:bg-white hover:shadow-lg">
              <p className="text-xs uppercase tracking-[0.18em] text-copper">Escala</p>
              <h2 className="mt-3 font-display text-3xl text-ink">Multi sucursal</h2>
              <p className="mt-3 text-sm leading-6 text-stone-600">Pensado para operación con más de una sucursal y seguimiento centralizado.</p>
              <p className="mt-5 text-sm font-semibold text-ink">Continuar con Multi sucursal</p>
            </button>
          </div>
          <p className="mt-6 text-sm text-stone-600">
            ¿Ya tienes cuenta? <Link className="text-copper" to="/login">Ingresar</Link>
          </p>
        </div>
      </div>
    );
  }

  if (token) {
    return (
      <div className="grid min-h-screen place-items-center bg-sand px-6">
        <div className="w-full max-w-xl rounded-[2rem] bg-white p-8 shadow-xl">
          <p className="text-sm uppercase tracking-[0.3em] text-copper">Registro público</p>
          <h1 className="mt-3 font-display text-4xl text-ink">Ya tenés una sesión iniciada</h1>
          <p className="mt-3 text-sm leading-6 text-stone-600">
            {isPublicProfessionalTrial
              ? 'Este alta pública conserva la prueba Professional por 30 días y el código comercial LANDING30. Podés cerrar tu sesión actual para continuar el registro o seguir con tu sesión activa.'
              : `Este alta pública conserva el plan ${selectedPlan}, la invitación ${initialReferralCode || 'sin invitación'} y el código comercial ${initialBenefitCode || 'sin campaña'}. Podés cerrar tu sesión actual para continuar el registro o seguir con tu sesión activa.`}
          </p>
          <div className="mt-5 inline-flex rounded-full bg-stone-100 px-4 py-2 text-xs font-semibold uppercase tracking-[0.2em] text-copper">
            {isPublicProfessionalTrial
              ? 'Acceso inicial: Professional · 30 días gratis'
              : `Plan: ${selectedPlan} ${initialReferralCode ? `· Invitación ${initialReferralCode}` : ''} ${initialBenefitCode ? `· Promo ${initialBenefitCode}` : ''}`}
          </div>
          <div className="mt-6 flex flex-col gap-3 sm:flex-row">
            <button type="button" onClick={closeSessionAndContinueRegister} className="rounded-2xl bg-stone-950 px-4 py-3 text-sm font-semibold text-white transition hover:bg-black">
              Cerrar sesión y continuar registro
            </button>
            <button type="button" onClick={continueWithCurrentSession} className="rounded-2xl border border-stone-300 bg-white px-4 py-3 text-sm font-semibold text-stone-700 transition hover:bg-stone-50">
              Continuar con esta sesión
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="grid min-h-screen place-items-center bg-sand px-6">
      <form onSubmit={handleSubmit} className="w-full max-w-lg rounded-[2rem] bg-white p-8 shadow-xl">
        <p className="text-sm uppercase tracking-[0.3em] text-copper">{t('auth.register.eyebrow')}</p>
        <h1 className="mt-3 font-display text-4xl text-ink">{t('auth.register.title')}</h1>
        <p className="mt-3 text-sm leading-6 text-stone-600">{isPublicProfessionalTrial ? 'Probás Professional gratis por 30 días.' : t('auth.register.subtitle')}</p>
        <div className="mt-5 inline-flex rounded-full bg-stone-100 px-4 py-2 text-xs font-semibold uppercase tracking-[0.2em] text-copper">
          {isPublicProfessionalTrial ? 'Acceso inicial: Professional' : `${t('auth.register.selectedPlan')}: ${t(`auth.register.plans.${form.plan}`)}`}
        </div>
        {(initialReferralCode || initialBenefitCode) ? (
          <div className="mt-3 flex flex-wrap gap-2 text-xs font-semibold uppercase tracking-[0.18em] text-copper">
            {initialReferralCode ? <span className="rounded-full bg-stone-100 px-3 py-2">Invitación {initialReferralCode}</span> : null}
            {initialBenefitCode ? <span className="rounded-full bg-stone-100 px-3 py-2">{isPublicProfessionalTrial ? 'Promoción de 30 días gratis' : `Promo ${initialBenefitCode}`}</span> : null}
          </div>
        ) : null}
        <div className="mt-6 rounded-[1.75rem] border border-stone-200 bg-stone-50 p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="text-sm font-semibold text-stone-900">Actividad principal</p>
              <p className="mt-1 text-xs leading-5 text-stone-500">La usamos para personalizar el onboarding, la terminología inicial y las sugerencias de servicios. Podés ajustarla ahora antes de crear la cuenta.</p>
            </div>
            {registerAttribution.acquisitionSiteId ? (
              <span className="rounded-full bg-white px-3 py-2 text-[11px] font-semibold uppercase tracking-[0.18em] text-copper">
                Origen {registerAttribution.acquisitionSiteId}
              </span>
            ) : null}
          </div>
          <div className="mt-4 flex flex-wrap gap-2">
            {specialtyAreas.map((area) => (
              <button
                key={area.id}
                type="button"
                className={`rounded-full border px-4 py-2 text-sm font-semibold transition ${selectedArea?.slug === area.slug ? 'border-copper bg-white text-copper shadow-sm' : 'border-stone-300 bg-transparent text-stone-600 hover:bg-white'}`}
                onClick={() => {
                  setSelectedAreaSlug(area.slug);
                  setSelectedSpecialtySlug(area.specialties[0]?.slug ?? null);
                }}
              >
                {area.name}
              </button>
            ))}
          </div>
          {selectedArea ? (
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              {selectedArea.specialties.map((specialty) => {
                const isSelected = selectedSpecialtySlug === specialty.slug;

                return (
                  <button
                    key={specialty.id}
                    type="button"
                    className={`rounded-[1.25rem] border p-4 text-left transition ${isSelected ? 'border-copper bg-white shadow-sm' : 'border-stone-200 bg-white/70 hover:border-copper/40 hover:bg-white'}`}
                    onClick={() => setSelectedSpecialtySlug(specialty.slug)}
                  >
                    <p className="text-sm font-semibold text-stone-900">{specialty.name}</p>
                    {specialty.summary ? <p className="mt-1 text-xs leading-5 text-stone-500">{specialty.summary}</p> : null}
                    {isSelected ? <p className="mt-3 text-[11px] font-semibold uppercase tracking-[0.18em] text-copper">Especialidad seleccionada</p> : null}
                  </button>
                );
              })}
            </div>
          ) : null}
          {specialtyCatalogError ? <p className="mt-3 text-sm text-amber-700">{specialtyCatalogError}</p> : null}
        </div>
        <div className="mt-6 grid gap-4 md:grid-cols-2">
          <input className="rounded-2xl border border-stone-300 px-4 py-3" placeholder={t('auth.register.firstNamePlaceholder')} value={form.nombre} onChange={(e) => setForm((c) => ({ ...c, nombre: e.target.value }))} />
          <input className="rounded-2xl border border-stone-300 px-4 py-3" placeholder={t('auth.register.lastNamePlaceholder')} value={form.apellido} onChange={(e) => setForm((c) => ({ ...c, apellido: e.target.value }))} />
          <input className="rounded-2xl border border-stone-300 px-4 py-3 md:col-span-2" type="email" placeholder={t('auth.register.emailPlaceholder')} value={form.email} onChange={(e) => setForm((c) => ({ ...c, email: e.target.value }))} />
          <input className="rounded-2xl border border-stone-300 px-4 py-3" placeholder={t('auth.register.phonePlaceholder')} value={form.telefono} onChange={(e) => setForm((c) => ({ ...c, telefono: e.target.value }))} />
          <input className="rounded-2xl border border-stone-300 px-4 py-3" placeholder={t('auth.register.businessNamePlaceholder')} value={form.businessName} onChange={(e) => setForm((c) => ({ ...c, businessName: e.target.value }))} required minLength={2} />
          <select className="rounded-2xl border border-stone-300 px-4 py-3 md:col-span-2" value={form.countryCode} onChange={(e) => setForm((c) => ({ ...c, countryCode: e.target.value }))}>
            {countryOptions.map((option) => (
              <option key={option.value} value={option.value} disabled={!option.activeInWeb}>{option.activeInWeb ? option.label : `${option.label} · próximamente`}</option>
            ))}
          </select>
          <p className="-mt-1 text-xs leading-5 text-stone-500 md:col-span-2">Operación comercial actual: Argentina / {DEFAULT_BILLING_CURRENCY} / pesos argentinos. Superadmin puede seguir configurando otros países, pero en la web quedan inactivos por ahora.</p>
          <div className="md:col-span-2">
            {activeInvitationCode && !invitationEditorOpen ? (
              <div className="rounded-2xl border border-stone-200 bg-stone-50 px-4 py-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-semibold text-stone-900">Invitación aplicada: {activeInvitationCode}</p>
                    <p className="mt-1 text-xs leading-5 text-stone-500">Código de invitación. Sólo si alguien te invitó a TurnoGestor.</p>
                  </div>
                  <button type="button" className="rounded-2xl border border-stone-300 bg-white px-4 py-2 text-sm font-semibold text-stone-700 transition hover:bg-stone-50" onClick={openInvitationEditor}>
                    Cambiar código
                  </button>
                </div>
                {referralState.status === 'invalid' ? (
                  <p className="mt-3 text-sm text-rose-600">{referralState.message}</p>
                ) : null}
              </div>
            ) : invitationEditorOpen ? (
              <div className="rounded-2xl border border-stone-200 bg-stone-50 px-4 py-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-semibold text-stone-900">Código de invitación</p>
                    <p className="mt-1 text-xs leading-5 text-stone-500">Sólo si alguien te invitó a TurnoGestor.</p>
                  </div>
                  <button type="button" className="rounded-2xl border border-stone-300 bg-white px-4 py-2 text-sm font-semibold text-stone-700 transition hover:bg-stone-50" onClick={closeInvitationEditor}>
                    Cancelar
                  </button>
                </div>
                <input
                  className={`mt-4 w-full rounded-2xl border px-4 py-3 ${referralState.status === 'valid' ? 'border-emerald-400 bg-emerald-50/40' : referralState.status === 'invalid' ? 'border-rose-400 bg-rose-50/40' : 'border-stone-300'}`}
                  placeholder="Código de invitación"
                  value={form.referralCode}
                  onChange={(e) => setForm((current) => ({ ...current, referralCode: normalizeReferralCode(e.target.value) }))}
                />
                {referralState.status !== 'idle' ? (
                  <p className={`mt-2 text-sm ${referralState.status === 'valid' ? 'text-emerald-700' : referralState.status === 'invalid' ? 'text-rose-600' : 'text-stone-500'}`}>
                    {referralState.message}
                  </p>
                ) : null}
              </div>
            ) : (
              <div className="rounded-2xl border border-stone-200 bg-stone-50 px-4 py-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-semibold text-stone-900">¿Tenés un código de invitación?</p>
                    <p className="mt-1 text-xs leading-5 text-stone-500">Sólo si alguien te compartió un código de invitación.</p>
                  </div>
                  <button type="button" className="rounded-2xl border border-stone-300 bg-white px-4 py-2 text-sm font-semibold text-stone-700 transition hover:bg-stone-50" onClick={openInvitationEditor}>
                    Agregar código
                  </button>
                </div>
              </div>
            )}
          </div>
          <div className="md:col-span-2">
            <p className="text-sm font-semibold text-stone-900">Código promocional o cortesía</p>
            <p className="mt-1 text-xs leading-5 text-stone-500">Usalo si recibiste días gratis, una campaña o una cortesía.</p>
            <input
              className={`mt-3 w-full rounded-2xl border px-4 py-3 ${benefitCodeState.status === 'valid' ? 'border-emerald-400 bg-emerald-50/40' : benefitCodeState.status === 'invalid' ? 'border-amber-400 bg-amber-50/50' : 'border-stone-300'}`}
              placeholder="Código promocional o cortesía"
              value={form.benefitCode}
              onChange={(e) => setForm((current) => ({ ...current, benefitCode: normalizeBenefitCode(e.target.value) }))}
            />
            {benefitCodeState.status !== 'idle' ? (
              <p className={`mt-2 text-sm ${benefitCodeState.status === 'valid' ? 'text-emerald-700' : benefitCodeState.status === 'invalid' ? 'text-amber-700' : 'text-stone-500'}`}>
                {benefitCodeState.status === 'valid' && benefitCodeState.benefitName
                  ? `${benefitCodeState.message} ${benefitCodeState.benefitName}.`
                  : benefitCodeState.message}
              </p>
            ) : null}
          </div>
          <input className="rounded-2xl border border-stone-300 px-4 py-3 md:col-span-2" type="password" placeholder={t('auth.register.passwordPlaceholder')} value={form.password} onChange={(e) => setForm((c) => ({ ...c, password: e.target.value }))} />
        </div>
        {registerNotice ? (
          <p className={`mt-4 text-sm ${registerNotice.tone === 'success' ? 'text-emerald-700' : 'text-amber-700'}`}>
            {registerNotice.message}
          </p>
        ) : null}
        {error ? (
          <div className="mt-4 space-y-3">
            <p className="text-sm text-red-600">{error}</p>
            {errorAction ? (
              <Link to={errorAction.to} className="inline-flex rounded-2xl border border-copper px-4 py-3 text-sm font-semibold text-copper transition hover:bg-copper/5">
                {errorAction.label}
              </Link>
            ) : null}
          </div>
        ) : null}
        <button className="mt-6 w-full rounded-2xl bg-copper px-4 py-3 font-semibold text-white disabled:opacity-60" disabled={submitting}>{submitting ? 'Preparando cuenta...' : t('auth.register.submit')}</button>
        <p className="mt-4 text-sm text-stone-600">
          {t('auth.register.loginPrompt')} <Link className="text-copper" to="/login">{t('auth.register.loginLink')}</Link>
        </p>
      </form>
    </div>
  );
}
