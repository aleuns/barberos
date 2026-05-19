import { FormEvent, useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { DismissibleErrorNotice } from '../components/DismissibleErrorNotice';
import { UpgradePlanCard } from '../components/UpgradePlanCard';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { canUseFeature, getPlanLabelKey } from '../lib/accountPlan';
import { humanizeApiError } from '../lib/humanizeApiError';
import { useOnboarding } from '../lib/onboarding';
import { buildPublicLandingUrl, validateLandingSlug } from '../lib/publicLanding';
import { getRoleLabel } from '../shared/domain/labels';
import { useI18n } from '../shared/i18n/i18n';

function formatDate(value: string | null | undefined, locale: string) {
  if (!value) {
    return null;
  }

  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) {
    return null;
  }

  return parsed.toLocaleDateString(locale, {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
}

type SettingsSection = 'plan' | 'barberias' | 'landing' | 'preferences' | 'security';

type BarberiaRow = {
  id: string;
  nombre: string;
  rol: string;
  activa: boolean;
  telefono?: string | null;
  email?: string | null;
  direccion?: string | null;
  ciudad?: string | null;
  pais?: string | null;
};

type BarberiaFormState = {
  nombre: string;
  pais: string;
  ciudad: string;
  direccion: string;
  telefono: string;
  email: string;
};

type LandingConfigFormState = {
  landingEnabled: boolean;
  landingSlug: string;
  landingTitle: string;
  landingSubtitle: string;
  landingBannerImageUrl: string;
  landingBannerPhrase: string;
  landingAboutText: string;
  landingPrimaryColor: string;
  landingWhatsapp: string;
  landingInstagram: string;
  landingFacebook: string;
  landingTiktok: string;
  landingWebsite: string;
  landingEmail: string;
  landingPhone: string;
  landingAddress: string;
  landingCity: string;
  landingProvince: string;
};

type LandingServiceRow = {
  id: string;
  name: string;
  category: string;
  durationMinutes: number;
  publicPrice: number;
  description?: string | null;
};

type LandingProfessionalRow = {
  id: string;
  displayName: string;
  photoUrl?: string | null;
  publicRole?: string | null;
  bioShort?: string | null;
  activeForPublicBooking: boolean;
  serviceIds: string[];
  availability: Array<{
    dayOfWeek: number;
    startTime: string;
    endTime: string;
  }>;
};

const weekdayOptions = [
  { dayOfWeek: 1, label: 'Lunes' },
  { dayOfWeek: 2, label: 'Martes' },
  { dayOfWeek: 3, label: 'Miércoles' },
  { dayOfWeek: 4, label: 'Jueves' },
  { dayOfWeek: 5, label: 'Viernes' },
  { dayOfWeek: 6, label: 'Sábado' },
  { dayOfWeek: 0, label: 'Domingo' },
];

const sectionPathMap: Record<SettingsSection, string> = {
  plan: '/app/configuracion/plan/estado',
  barberias: '/app/configuracion/barberias',
  landing: '/app/configuracion/landing',
  preferences: '/app/configuracion/preferencias',
  security: '/app/configuracion/seguridad',
};

function createEmptyLandingForm(defaultSlug = ''): LandingConfigFormState {
  return {
    landingEnabled: false,
    landingSlug: defaultSlug,
    landingTitle: '',
    landingSubtitle: '',
    landingBannerImageUrl: '',
    landingBannerPhrase: '',
    landingAboutText: '',
    landingPrimaryColor: '#9a5a2b',
    landingWhatsapp: '',
    landingInstagram: '',
    landingFacebook: '',
    landingTiktok: '',
    landingWebsite: '',
    landingEmail: '',
    landingPhone: '',
    landingAddress: '',
    landingCity: '',
    landingProvince: '',
  };
}

function createEmptyBarberiaForm(): BarberiaFormState {
  return {
    nombre: '',
    pais: 'Argentina',
    ciudad: '',
    direccion: '',
    telefono: '',
    email: '',
  };
}

function buildBarberiaForm(barberia?: BarberiaRow | null): BarberiaFormState {
  if (!barberia) {
    return createEmptyBarberiaForm();
  }

  return {
    nombre: barberia.nombre,
    pais: barberia.pais || 'Argentina',
    ciudad: barberia.ciudad || '',
    direccion: barberia.direccion || '',
    telefono: barberia.telefono || '',
    email: barberia.email || '',
  };
}

function resolveActiveSection(pathname: string, canViewPlan: boolean): SettingsSection {
  if (pathname.endsWith('/configuracion/barberias')) {
    return 'barberias';
  }

  if (pathname.endsWith('/configuracion/landing')) {
    return 'landing';
  }

  if (pathname.endsWith('/configuracion/seguridad')) {
    return 'security';
  }

  if (pathname.endsWith('/configuracion/preferencias') || pathname.endsWith('/configuracion/accesibilidad/idioma')) {
    return 'preferences';
  }

  return canViewPlan ? 'plan' : 'barberias';
}

type BarberiaDialogProps = {
  open: boolean;
  title: string;
  submitLabel: string;
  form: BarberiaFormState;
  submitting: boolean;
  onClose: () => void;
  onSubmit: (event: FormEvent) => void;
  onChange: (patch: Partial<BarberiaFormState>) => void;
  t: (key: string, values?: Record<string, string | number>) => string;
};

function BarberiaDialog({ open, title, submitLabel, form, submitting, onClose, onSubmit, onChange, t }: BarberiaDialogProps) {
  if (!open) {
    return null;
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4">
      <div className="w-full max-w-2xl rounded-[2rem] bg-white p-6 shadow-2xl">
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="text-sm uppercase tracking-[0.18em] text-copper">{t('settingsPage.barbershopsEyebrow')}</p>
            <h2 className="font-display text-3xl text-ink">{title}</h2>
          </div>
          <button type="button" className="rounded-2xl border border-stone-300 px-4 py-2 text-sm font-semibold text-stone-700" onClick={onClose}>
            {t('settingsPage.cancelAction')}
          </button>
        </div>

        <form onSubmit={onSubmit} className="mt-6 space-y-4">
          <div className="grid gap-4 md:grid-cols-2">
            <label className="text-sm text-stone-700">
              <span className="mb-2 block">{t('settingsPage.fields.name')}</span>
              <input className="w-full rounded-2xl border border-stone-300 px-4 py-3" value={form.nombre} onChange={(event) => onChange({ nombre: event.target.value })} />
            </label>
            <label className="text-sm text-stone-700">
              <span className="mb-2 block">{t('settingsPage.fields.phone')}</span>
              <input className="w-full rounded-2xl border border-stone-300 px-4 py-3" value={form.telefono} onChange={(event) => onChange({ telefono: event.target.value })} />
            </label>
            <label className="text-sm text-stone-700">
              <span className="mb-2 block">{t('settingsPage.fields.email')}</span>
              <input className="w-full rounded-2xl border border-stone-300 px-4 py-3" value={form.email} onChange={(event) => onChange({ email: event.target.value })} />
            </label>
            <label className="text-sm text-stone-700">
              <span className="mb-2 block">{t('settingsPage.fields.country')}</span>
              <input className="w-full rounded-2xl border border-stone-300 px-4 py-3" value={form.pais} onChange={(event) => onChange({ pais: event.target.value })} />
            </label>
            <label className="text-sm text-stone-700">
              <span className="mb-2 block">{t('settingsPage.fields.city')}</span>
              <input className="w-full rounded-2xl border border-stone-300 px-4 py-3" value={form.ciudad} onChange={(event) => onChange({ ciudad: event.target.value })} />
            </label>
            <label className="text-sm text-stone-700">
              <span className="mb-2 block">{t('settingsPage.fields.address')}</span>
              <input className="w-full rounded-2xl border border-stone-300 px-4 py-3" value={form.direccion} onChange={(event) => onChange({ direccion: event.target.value })} />
            </label>
          </div>

          <div className="flex justify-end gap-3">
            <button type="button" className="rounded-2xl border border-stone-300 px-4 py-3 text-sm font-semibold text-stone-700" onClick={onClose}>
              {t('settingsPage.cancelAction')}
            </button>
            <button type="submit" disabled={submitting} className="rounded-2xl bg-ink px-5 py-3 text-sm font-semibold text-white disabled:opacity-60">
              {submitting ? t('common.status.saving') : submitLabel}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export function ConfiguracionPage() {
  const { barberias, activeBarberiaId, account, refresh, createBarberia, selectBarberia, user } = useAuth();
  const { skipped, completed } = useOnboarding();
  const { locale, setLocale, t } = useI18n();
  const location = useLocation();
  const navigate = useNavigate();
  const [barberiaRows, setBarberiaRows] = useState<BarberiaRow[]>([]);
  const [loadingBarberias, setLoadingBarberias] = useState(false);
  const [dialogOpen, setDialogOpen] = useState<'create' | 'edit' | null>(null);
  const [editingBarberia, setEditingBarberia] = useState<BarberiaRow | null>(null);
  const [form, setForm] = useState<BarberiaFormState>(createEmptyBarberiaForm());
  const [savingBarberia, setSavingBarberia] = useState(false);
  const [deactivateTarget, setDeactivateTarget] = useState<BarberiaRow | null>(null);
  const [processingBarberiaId, setProcessingBarberiaId] = useState<string | null>(null);
  const [sendingVerification, setSendingVerification] = useState(false);
  const [verificationMessage, setVerificationMessage] = useState<string | null>(null);
  const [loadingLanding, setLoadingLanding] = useState(false);
  const [savingLanding, setSavingLanding] = useState(false);
  const [savingProfessionalId, setSavingProfessionalId] = useState<string | null>(null);
  const [savingProfessionalAvailabilityId, setSavingProfessionalAvailabilityId] = useState<string | null>(null);
  const [landingLinkMessage, setLandingLinkMessage] = useState<string | null>(null);
  const [landingForm, setLandingForm] = useState<LandingConfigFormState>(createEmptyLandingForm(account?.slug ?? ''));
  const [landingServices, setLandingServices] = useState<LandingServiceRow[]>([]);
  const [landingProfessionals, setLandingProfessionals] = useState<LandingProfessionalRow[]>([]);
  const [error, setError] = useState<string | null>(null);
  const isPlatformSuperadmin = false;
  const availableRoles = useMemo(() => new Set(barberias.map((item) => item.rol)), [barberias]);
  const canManagePlan = isPlatformSuperadmin || availableRoles.has('OWNER');
  const canViewPlan = canManagePlan || availableRoles.has('ADMIN');
  const canCreateBarberias = isPlatformSuperadmin || availableRoles.has('OWNER');
  const activeSection = resolveActiveSection(location.pathname, canViewPlan);

  const planLabelKey = getPlanLabelKey(account?.plan);
  const paymentActionPath = useMemo(() => {
    switch (account?.subscription?.status) {
      case 'PENDING_PAYMENT':
      case 'PENDING_ACTIVATION':
      case 'PAST_DUE':
      case 'PAYMENT_FAILED':
        return '/payment/pending';
      case 'SUSPENDED':
        return '/payment/suspended';
      case 'CANCELLED':
        return '/payment/cancelled';
      default:
        return null;
    }
  }, [account?.subscription?.status]);

  const currentBarberia = useMemo(
    () => barberiaRows.find((item) => item.id === activeBarberiaId) || null,
    [activeBarberiaId, barberiaRows],
  );
  const canUseAccountLanding = canUseFeature(account?.plan, 'ACCOUNT_LANDING');
  const landingSlugValidation = validateLandingSlug(landingForm.landingSlug);
  const shouldUseSubdomainPreview = !import.meta.env.DEV;
  const landingPreviewUrl = landingSlugValidation.ok
    ? buildPublicLandingUrl(landingSlugValidation.slug, shouldUseSubdomainPreview
      ? { useSubdomain: true }
      : { localOrigin: typeof window !== 'undefined' ? window.location.origin : null })
    : null;
  const canPreviewLanding = Boolean(landingPreviewUrl) && landingForm.landingEnabled;
  const activeBarberiaCount = useMemo(
    () => barberiaRows.filter((item) => item.activa).length,
    [barberiaRows],
  );

  useEffect(() => {
    async function loadBarberias() {
      try {
        setLoadingBarberias(true);
        setError(null);
        const { data } = await api.get('/barberias');
        setBarberiaRows(data);
      } catch (loadError) {
        setError(humanizeApiError(loadError, { fallback: t('settingsPage.loadBranchesFallback') }));
      } finally {
        setLoadingBarberias(false);
      }
    }

    void loadBarberias();
  }, [activeBarberiaId, t]);

  useEffect(() => {
    if (!dialogOpen) {
      setForm(createEmptyBarberiaForm());
      setEditingBarberia(null);
      return;
    }

    setForm(buildBarberiaForm(editingBarberia));
  }, [dialogOpen, editingBarberia]);

  useEffect(() => {
    if (!canUseAccountLanding || activeSection !== 'landing' || !activeBarberiaId) {
      return;
    }

    let cancelled = false;

    async function loadLandingConfig() {
      try {
        setLoadingLanding(true);
        setError(null);
        const { data } = await api.get('/landing-config');

        if (cancelled) {
          return;
        }

        setLandingForm(data.config ? {
          ...createEmptyLandingForm(account?.slug ?? ''),
          ...data.config,
          landingTitle: data.config.landingTitle ?? '',
          landingSubtitle: data.config.landingSubtitle ?? '',
          landingBannerImageUrl: data.config.landingBannerImageUrl ?? '',
          landingBannerPhrase: data.config.landingBannerPhrase ?? '',
          landingAboutText: data.config.landingAboutText ?? '',
          landingPrimaryColor: data.config.landingPrimaryColor ?? '#9a5a2b',
          landingWhatsapp: data.config.landingWhatsapp ?? '',
          landingInstagram: data.config.landingInstagram ?? '',
          landingFacebook: data.config.landingFacebook ?? '',
          landingTiktok: data.config.landingTiktok ?? '',
          landingWebsite: data.config.landingWebsite ?? '',
          landingEmail: data.config.landingEmail ?? '',
          landingPhone: data.config.landingPhone ?? '',
          landingAddress: data.config.landingAddress ?? '',
          landingCity: data.config.landingCity ?? '',
          landingProvince: data.config.landingProvince ?? '',
        } : createEmptyLandingForm(account?.slug ?? ''));
        setLandingServices(data.services ?? []);
        setLandingProfessionals(data.professionals ?? []);
      } catch (loadError) {
        if (!cancelled) {
          setError(humanizeApiError(loadError, { fallback: 'No pudimos cargar la configuración de la landing.' }));
        }
      } finally {
        if (!cancelled) {
          setLoadingLanding(false);
        }
      }
    }

    void loadLandingConfig();

    return () => {
      cancelled = true;
    };
  }, [account?.slug, activeBarberiaId, activeSection, canUseAccountLanding]);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    try {
      setError(null);
      setSavingBarberia(true);

      if (dialogOpen === 'edit' && editingBarberia) {
        await api.patch(`/barberias/${editingBarberia.id}`, form);
        await refresh();
      } else {
        await createBarberia(form);
      }

      setDialogOpen(null);
      setEditingBarberia(null);
      setForm(createEmptyBarberiaForm());
      await refresh();
    } catch (submitError) {
      const fallback = dialogOpen === 'edit' ? t('settingsPage.updateBranchFallback') : t('settingsPage.createBranchFallback');
      setError(humanizeApiError(submitError, { fallback }));
    } finally {
      setSavingBarberia(false);
    }
  }

  async function handleSelectBarberia(barberiaId: string) {
    try {
      setError(null);
      setProcessingBarberiaId(barberiaId);
      await selectBarberia(barberiaId);
      await refresh();
    } catch (selectError) {
      setError(humanizeApiError(selectError, { fallback: t('settingsPage.selectBranchFallback') }));
    } finally {
      setProcessingBarberiaId(null);
    }
  }

  async function handleDeactivateBarberia() {
    if (!deactivateTarget) {
      return;
    }

    try {
      setError(null);
      setProcessingBarberiaId(deactivateTarget.id);
      await api.post(`/barberias/${deactivateTarget.id}/desactivar`);
      setDeactivateTarget(null);
      await refresh();
    } catch (deactivateError) {
      setError(humanizeApiError(deactivateError, { fallback: t('settingsPage.deactivateBranchFallback') }));
    } finally {
      setProcessingBarberiaId(null);
    }
  }

  function openCreateDialog() {
    setEditingBarberia(null);
    setDialogOpen('create');
  }

  function openEditDialog(barberia: BarberiaRow) {
    setEditingBarberia(barberia);
    setDialogOpen('edit');
  }

  function navigateToSection(section: SettingsSection) {
    navigate(sectionPathMap[section], { replace: location.pathname === '/app/configuracion' });
  }

  const sectionTabs = [
    canViewPlan ? { id: 'plan' as const, label: t('settingsPage.tabs.plan') } : null,
    { id: 'barberias' as const, label: t('settingsPage.tabs.barberias') },
    { id: 'landing' as const, label: 'Landing' },
    { id: 'preferences' as const, label: t('settingsPage.tabs.preferences') },
    { id: 'security' as const, label: t('settingsPage.tabs.security') },
  ].filter(Boolean) as Array<{ id: SettingsSection; label: string }>;

  async function handleSendVerificationEmail() {
    try {
      setError(null);
      setVerificationMessage(null);
      setSendingVerification(true);
      await api.post('/auth/email-verification/send');
      setVerificationMessage(t('settingsPage.security.emailVerificationSent'));
      await refresh();
    } catch (sendError) {
      setError(humanizeApiError(sendError, { fallback: t('settingsPage.security.sendVerificationFallback') }));
    } finally {
      setSendingVerification(false);
    }
  }

  async function handleSaveLanding(event: FormEvent) {
    event.preventDefault();

    if (!landingSlugValidation.ok) {
      setError(landingSlugValidation.message);
      return;
    }

    try {
      setError(null);
      setLandingLinkMessage(null);
      setSavingLanding(true);
      await api.put('/landing-config', landingForm);
    } catch (saveError) {
      setError(humanizeApiError(saveError, { fallback: 'No pudimos guardar la landing. Revisá el slug y los datos públicos.' }));
    } finally {
      setSavingLanding(false);
    }
  }

  async function handleCopyLandingLink() {
    if (!landingPreviewUrl) {
      return;
    }

    try {
      await navigator.clipboard.writeText(landingPreviewUrl);
      setLandingLinkMessage('Link copiado al portapapeles.');
    } catch {
      setError('No pudimos copiar el link. Podés copiar la URL sugerida manualmente.');
    }
  }

  async function handleSaveProfessionalServices(professionalId: string) {
    const target = landingProfessionals.find((item) => item.id === professionalId);
    if (!target) {
      return;
    }

    try {
      setError(null);
      setSavingProfessionalId(professionalId);
      await api.put(`/landing-config/professional-services/${professionalId}`, { serviceIds: target.serviceIds });
    } catch (saveError) {
      setError(humanizeApiError(saveError, { fallback: 'No pudimos guardar los servicios visibles para este profesional.' }));
    } finally {
      setSavingProfessionalId(null);
    }
  }

  async function handleSaveProfessionalAvailability(professionalId: string) {
    const target = landingProfessionals.find((item) => item.id === professionalId);
    if (!target) {
      return;
    }

    try {
      setError(null);
      setSavingProfessionalAvailabilityId(professionalId);
      await api.put(`/landing-config/professional-availability/${professionalId}`, {
        availability: target.availability.filter((range) => range.startTime && range.endTime),
      });
    } catch (saveError) {
      setError(humanizeApiError(saveError, { fallback: 'No pudimos guardar la disponibilidad pública de este profesional.' }));
    } finally {
      setSavingProfessionalAvailabilityId(null);
    }
  }

  function updateProfessionalAvailability(professionalId: string, dayOfWeek: number, patch: { enabled?: boolean; startTime?: string; endTime?: string }) {
    setLandingProfessionals((current) => current.map((item) => {
      if (item.id !== professionalId) {
        return item;
      }

      const currentRange = item.availability.find((range) => range.dayOfWeek === dayOfWeek);

      if (patch.enabled === false) {
        return {
          ...item,
          availability: item.availability.filter((range) => range.dayOfWeek !== dayOfWeek),
        };
      }

      if (!currentRange) {
        return {
          ...item,
          availability: [...item.availability, {
            dayOfWeek,
            startTime: patch.startTime ?? '09:00',
            endTime: patch.endTime ?? '18:00',
          }].sort((left, right) => left.dayOfWeek - right.dayOfWeek),
        };
      }

      return {
        ...item,
        availability: item.availability.map((range) => range.dayOfWeek === dayOfWeek ? {
          ...range,
          startTime: patch.startTime ?? range.startTime,
          endTime: patch.endTime ?? range.endTime,
        } : range),
      };
    }));
  }

  const planAction = paymentActionPath
    ? { type: 'internal' as const, to: paymentActionPath, label: t('settingsPage.reviewPaymentAction') }
    : account?.subscription?.checkoutUrl
      ? { type: 'external' as const, to: account.subscription.checkoutUrl, label: t('settingsPage.openCheckoutAction') }
      : null;

  return (
    <div className="space-y-6">
      <div>
        <p className="text-sm uppercase tracking-[0.2em] text-copper">Tenant</p>
        <h1 className="font-display text-4xl">{t('settingsPage.title')}</h1>
        {!activeBarberiaId && (skipped || completed) ? (
          <p className="mt-2 text-sm text-stone-600">{t('settingsPage.missingActiveBranch')}</p>
        ) : null}
      </div>
      {error ? <DismissibleErrorNotice error={error} onDismiss={() => setError(null)} /> : null}

      <div className="rounded-3xl border border-stone-200 bg-white p-3 shadow-sm">
        <div className="flex flex-wrap gap-2">
          {sectionTabs.map((tab) => (
            <button
              key={tab.id}
              type="button"
              className={`rounded-2xl px-4 py-3 text-sm font-semibold ${activeSection === tab.id ? 'bg-ink text-white' : 'border border-stone-300 text-stone-700'}`}
              onClick={() => navigateToSection(tab.id)}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {activeSection === 'plan' && canViewPlan ? (
        <div id="plan-estado" className="rounded-3xl border border-stone-200 bg-white p-6 shadow-sm">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
            <div>
              <p className="text-sm uppercase tracking-[0.18em] text-copper">{t('settingsPage.planStatusEyebrow')}</p>
              <h2 className="font-display text-3xl text-ink">{t('settingsPage.planStatusTitle')}</h2>
              <p className="mt-2 max-w-3xl text-sm text-stone-600">{t('settingsPage.planStatusDescription')}</p>
              {!canManagePlan ? <p className="mt-3 text-sm text-stone-500">{t('settingsPage.planReadonlyNote')}</p> : null}
            </div>
            {canManagePlan && planAction ? (
              planAction.type === 'internal' ? (
                <Link to={planAction.to} className="rounded-2xl border border-stone-300 px-4 py-3 text-sm font-semibold text-stone-700">
                  {planAction.label}
                </Link>
              ) : (
                <a href={planAction.to} target="_blank" rel="noreferrer" className="rounded-2xl border border-stone-300 px-4 py-3 text-sm font-semibold text-stone-700">
                  {planAction.label}
                </a>
              )
            ) : null}
          </div>

          <div className="mt-6 grid gap-4 md:grid-cols-2 xl:grid-cols-4">
            <div className="rounded-2xl border border-stone-100 bg-stone-50 px-4 py-4">
              <p className="text-xs font-semibold uppercase tracking-[0.2em] text-stone-500">{t('settingsPage.planLabel')}</p>
              <p className="mt-2 text-lg font-semibold text-ink">{planLabelKey ? t(planLabelKey) : t('settingsPage.notConfigured')}</p>
            </div>
            <div className="rounded-2xl border border-stone-100 bg-stone-50 px-4 py-4">
              <p className="text-xs font-semibold uppercase tracking-[0.2em] text-stone-500">{t('settingsPage.subscriptionStatusLabel')}</p>
              <p className="mt-2 text-lg font-semibold text-ink">{account?.subscription?.status ?? t('settingsPage.notConfigured')}</p>
            </div>
            <div className="rounded-2xl border border-stone-100 bg-stone-50 px-4 py-4">
              <p className="text-xs font-semibold uppercase tracking-[0.2em] text-stone-500">{t('settingsPage.nextBillingAtLabel')}</p>
              <p className="mt-2 text-lg font-semibold text-ink">{formatDate(account?.subscription?.nextBillingAt, locale) ?? t('settingsPage.notAvailable')}</p>
            </div>
            <div className="rounded-2xl border border-stone-100 bg-stone-50 px-4 py-4">
              <p className="text-xs font-semibold uppercase tracking-[0.2em] text-stone-500">{t('settingsPage.gracePeriodEndsAtLabel')}</p>
              <p className="mt-2 text-lg font-semibold text-ink">{formatDate(account?.subscription?.gracePeriodEndsAt, locale) ?? t('settingsPage.notAvailable')}</p>
            </div>
          </div>

          <div className="mt-4 grid gap-4 lg:grid-cols-2">
            <div className="rounded-2xl border border-stone-100 bg-white px-4 py-4 text-sm text-stone-700">
              <p><strong>{t('settingsPage.providerLabel')}:</strong> {account?.subscription?.provider ?? t('settingsPage.notConfigured')}</p>
              <p className="mt-2"><strong>{t('settingsPage.checkoutLabel')}:</strong> {account?.subscription?.checkoutUrl ?? t('settingsPage.notAvailable')}</p>
            </div>
            <div className="rounded-2xl border border-dashed border-stone-200 bg-stone-50 px-4 py-4 text-sm text-stone-600">
              <p className="font-semibold text-ink">{t('settingsPage.planManagementTitle')}</p>
              <p className="mt-2">{t('settingsPage.planManagementDescription')}</p>
            </div>
          </div>
        </div>
      ) : null}

      {activeSection === 'barberias' ? (
        <div className="space-y-6">
          <div className="rounded-3xl border border-stone-200 bg-white p-6 shadow-sm">
            <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
              <div>
                <p className="text-sm uppercase tracking-[0.18em] text-copper">{t('settingsPage.barbershopsEyebrow')}</p>
                <h2 className="font-display text-3xl text-ink">{t('settingsPage.barbershopsTitle')}</h2>
                <p className="mt-2 max-w-3xl text-sm text-stone-600">{t('settingsPage.barbershopsDescription')}</p>
              </div>
              {canCreateBarberias ? (
                <button type="button" className="rounded-2xl bg-ink px-4 py-3 text-sm font-semibold text-white" onClick={openCreateDialog}>
                  {t('settingsPage.createBranchAction')}
                </button>
              ) : null}
            </div>

            <div className="mt-5 grid gap-4 lg:grid-cols-[320px,1fr]">
              <div className="rounded-[1.75rem] border border-stone-200 bg-stone-50 p-5">
                <p className="text-xs uppercase tracking-[0.18em] text-stone-500">{t('settingsPage.activeBranchTitle')}</p>
                {currentBarberia ? (
                  <div className="mt-3 text-sm text-stone-700">
                    <p className="text-lg font-semibold text-ink">{currentBarberia.nombre}</p>
                    <p className="mt-1">{currentBarberia.ciudad || t('common.noCity')} · {currentBarberia.pais || t('settingsPage.notAvailable')}</p>
                    <p className="mt-1">{currentBarberia.direccion || t('common.noAddress')}</p>
                    <p className="mt-1">{currentBarberia.telefono || t('settingsPage.notAvailable')}</p>
                  </div>
                ) : (
                  <p className="mt-3 text-sm text-stone-500">{t('settingsPage.noSelectedBranch')}</p>
                )}
              </div>

              <div className="rounded-[1.75rem] border border-dashed border-stone-200 bg-white p-5 text-sm text-stone-600">
                <p className="font-semibold text-ink">{t('settingsPage.barbershopRulesTitle')}</p>
                <p className="mt-2">{t('settingsPage.barbershopRulesDescription')}</p>
                <p className="mt-3">{t('settingsPage.noDeleteNote')}</p>
              </div>
            </div>

            <div className="mt-6 overflow-x-auto rounded-[1.75rem] border border-stone-200">
              <table className="min-w-full divide-y divide-stone-200 text-sm">
                <thead className="bg-stone-50 text-left text-xs uppercase tracking-[0.18em] text-stone-500">
                  <tr>
                    <th className="px-4 py-3">{t('settingsPage.table.name')}</th>
                    <th className="px-4 py-3">{t('settingsPage.table.city')}</th>
                    <th className="px-4 py-3">{t('settingsPage.table.address')}</th>
                    <th className="px-4 py-3">{t('settingsPage.table.phone')}</th>
                    <th className="px-4 py-3">{t('settingsPage.table.status')}</th>
                    <th className="px-4 py-3">{t('settingsPage.table.current')}</th>
                    <th className="px-4 py-3">{t('settingsPage.table.role')}</th>
                    <th className="px-4 py-3 text-right">{t('settingsPage.table.actions')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100 bg-white">
                  {loadingBarberias ? (
                    <tr>
                      <td colSpan={8} className="px-4 py-8 text-center text-stone-500">{t('settingsPage.loadingBranches')}</td>
                    </tr>
                  ) : barberiaRows.length ? barberiaRows.map((item) => {
                    const canEdit = isPlatformSuperadmin || item.rol === 'OWNER' || item.rol === 'ADMIN';
                    const canDeactivate = (isPlatformSuperadmin || item.rol === 'OWNER') && item.activa;
                    const isCurrent = item.id === activeBarberiaId;

                    return (
                      <tr key={item.id}>
                        <td className="px-4 py-4 font-medium text-ink">{item.nombre}</td>
                        <td className="px-4 py-4 text-stone-600">{item.ciudad || t('common.noCity')}</td>
                        <td className="px-4 py-4 text-stone-600">{item.direccion || t('common.noAddress')}</td>
                        <td className="px-4 py-4 text-stone-600">{item.telefono || t('settingsPage.notAvailable')}</td>
                        <td className="px-4 py-4">
                          <span className={`inline-flex rounded-full px-3 py-1 text-xs font-semibold ${item.activa ? 'bg-emerald-100 text-emerald-700' : 'bg-stone-200 text-stone-700'}`}>
                            {item.activa ? t('settingsPage.activeBadge') : t('settingsPage.inactiveBadge')}
                          </span>
                        </td>
                        <td className="px-4 py-4">
                          {isCurrent ? <span className="inline-flex rounded-full bg-copper/15 px-3 py-1 text-xs font-semibold text-copper">{t('settingsPage.currentBadge')}</span> : <span className="text-stone-400">-</span>}
                        </td>
                        <td className="px-4 py-4 text-stone-600">{getRoleLabel(t, item.rol)}</td>
                        <td className="px-4 py-4">
                          <div className="flex justify-end gap-2">
                            {!isCurrent && item.activa ? (
                              <button type="button" disabled={processingBarberiaId === item.id} className="rounded-2xl border border-stone-300 px-3 py-2 text-xs font-semibold text-stone-700 disabled:opacity-60" onClick={() => void handleSelectBarberia(item.id)}>
                                {t('settingsPage.selectBranchAction')}
                              </button>
                            ) : null}
                            {canEdit ? (
                              <button type="button" className="rounded-2xl border border-stone-300 px-3 py-2 text-xs font-semibold text-stone-700" onClick={() => openEditDialog(item)}>
                                {t('settingsPage.editBranchAction')}
                              </button>
                            ) : null}
                            {canDeactivate ? (
                              <button
                                type="button"
                                disabled={isCurrent || activeBarberiaCount <= 1 || processingBarberiaId === item.id}
                                className="rounded-2xl border border-red-200 px-3 py-2 text-xs font-semibold text-red-700 disabled:cursor-not-allowed disabled:opacity-50"
                                onClick={() => setDeactivateTarget(item)}
                              >
                                {t('settingsPage.deactivateBranchAction')}
                              </button>
                            ) : null}
                            {!(!isCurrent && item.activa) && !canEdit && !canDeactivate ? <span className="px-3 py-2 text-xs text-stone-400">{t('settingsPage.noRowActions')}</span> : null}
                          </div>
                        </td>
                      </tr>
                    );
                  }) : (
                    <tr>
                      <td colSpan={8} className="px-4 py-8 text-center text-stone-500">{t('settingsPage.noBranchesAvailable')}</td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      ) : null}

      {activeSection === 'landing' ? (
        canUseAccountLanding ? (
          <div className="space-y-6">
            <form onSubmit={handleSaveLanding} className="rounded-3xl border border-stone-200 bg-white p-6 shadow-sm">
              <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                <div>
                  <p className="text-sm uppercase tracking-[0.18em] text-copper">Landing pública</p>
                  <h2 className="font-display text-3xl text-ink">Presencia pública por cuenta</h2>
                  <p className="mt-2 max-w-3xl text-sm text-stone-600">Configurá el slug público, el mensaje principal y los datos de contacto que verá el cliente en la ruta pública.</p>
                </div>
                <div className="flex flex-wrap gap-3">
                  <button
                    type="button"
                    disabled={!canPreviewLanding || !landingPreviewUrl}
                    className="rounded-2xl border border-stone-300 px-4 py-3 text-sm font-semibold text-stone-700 disabled:cursor-not-allowed disabled:opacity-50"
                    onClick={() => {
                      if (landingPreviewUrl) {
                        window.open(landingPreviewUrl, '_blank', 'noopener,noreferrer');
                      }
                    }}
                  >
                    Previsualizar
                  </button>
                  <button
                    type="button"
                    disabled={!canPreviewLanding || !landingPreviewUrl}
                    className="rounded-2xl border border-stone-300 px-4 py-3 text-sm font-semibold text-stone-700 disabled:cursor-not-allowed disabled:opacity-50"
                    onClick={() => void handleCopyLandingLink()}
                  >
                    Copiar link
                  </button>
                </div>
              </div>

              {loadingLanding ? <p className="mt-5 text-sm text-stone-500">Cargando configuración de landing...</p> : null}
              {landingPreviewUrl ? <p className="mt-4 text-sm text-stone-600">URL sugerida: <span className="font-semibold text-ink">{landingPreviewUrl}</span></p> : null}
              {!landingForm.landingEnabled && landingPreviewUrl ? <p className="mt-2 text-sm text-amber-700">Activá la landing para publicar y habilitar la previsualización pública.</p> : null}
              {landingLinkMessage ? <p className="mt-2 text-sm text-emerald-700">{landingLinkMessage}</p> : null}

              <div className="mt-6 grid gap-4 md:grid-cols-2">
                <label className="rounded-2xl border border-stone-200 bg-stone-50 px-4 py-4 text-sm text-stone-700 md:col-span-2">
                  <span className="flex items-center gap-3 font-medium text-ink">
                    <input type="checkbox" checked={landingForm.landingEnabled} onChange={(event) => setLandingForm((current) => ({ ...current, landingEnabled: event.target.checked }))} />
                    Publicar landing pública
                  </span>
                  <span className="mt-2 block text-stone-500">Cuando esta opción está activa, la landing queda visible en el slug configurado.</span>
                </label>

                <label className="text-sm text-stone-700">
                  <span className="mb-2 block font-medium">Slug público</span>
                  <input className="w-full rounded-2xl border border-stone-300 px-4 py-3" value={landingForm.landingSlug} onChange={(event) => setLandingForm((current) => ({ ...current, landingSlug: event.target.value.toLowerCase().replace(/[^a-z0-9-]/g, '') }))} required minLength={3} />
                  {!landingSlugValidation.ok ? <span className="mt-2 block text-sm text-red-700">{landingSlugValidation.message}</span> : null}
                </label>
                <label className="text-sm text-stone-700">
                  <span className="mb-2 block font-medium">Color primario</span>
                  <input className="h-[50px] w-full rounded-2xl border border-stone-300 px-2 py-2" type="color" value={landingForm.landingPrimaryColor || '#9a5a2b'} onChange={(event) => setLandingForm((current) => ({ ...current, landingPrimaryColor: event.target.value }))} />
                </label>
                <label className="text-sm text-stone-700 md:col-span-2">
                  <span className="mb-2 block font-medium">Título</span>
                  <input className="w-full rounded-2xl border border-stone-300 px-4 py-3" value={landingForm.landingTitle} onChange={(event) => setLandingForm((current) => ({ ...current, landingTitle: event.target.value }))} />
                </label>
                <label className="text-sm text-stone-700 md:col-span-2">
                  <span className="mb-2 block font-medium">Subtítulo</span>
                  <input className="w-full rounded-2xl border border-stone-300 px-4 py-3" value={landingForm.landingSubtitle} onChange={(event) => setLandingForm((current) => ({ ...current, landingSubtitle: event.target.value }))} />
                </label>
                <label className="text-sm text-stone-700 md:col-span-2">
                  <span className="mb-2 flex items-center justify-between font-medium">
                    <span>Frase destacada</span>
                    <span className="text-xs text-stone-500">{landingForm.landingBannerPhrase.length}/90</span>
                  </span>
                  <input className="w-full rounded-2xl border border-stone-300 px-4 py-3" value={landingForm.landingBannerPhrase} maxLength={90} onChange={(event) => setLandingForm((current) => ({ ...current, landingBannerPhrase: event.target.value }))} />
                </label>
                <label className="text-sm text-stone-700 md:col-span-2">
                  <span className="mb-2 block font-medium">Imagen principal</span>
                  <input className="w-full rounded-2xl border border-stone-300 px-4 py-3" placeholder="https://..." value={landingForm.landingBannerImageUrl} onChange={(event) => setLandingForm((current) => ({ ...current, landingBannerImageUrl: event.target.value }))} />
                </label>
                <label className="text-sm text-stone-700 md:col-span-2">
                  <span className="mb-2 block font-medium">Texto sobre la marca</span>
                  <textarea className="min-h-[160px] w-full rounded-2xl border border-stone-300 px-4 py-3" value={landingForm.landingAboutText} onChange={(event) => setLandingForm((current) => ({ ...current, landingAboutText: event.target.value }))} />
                </label>
                <label className="text-sm text-stone-700">
                  <span className="mb-2 block font-medium">WhatsApp</span>
                  <input className="w-full rounded-2xl border border-stone-300 px-4 py-3" value={landingForm.landingWhatsapp} onChange={(event) => setLandingForm((current) => ({ ...current, landingWhatsapp: event.target.value }))} />
                </label>
                <label className="text-sm text-stone-700">
                  <span className="mb-2 block font-medium">Teléfono público</span>
                  <input className="w-full rounded-2xl border border-stone-300 px-4 py-3" value={landingForm.landingPhone} onChange={(event) => setLandingForm((current) => ({ ...current, landingPhone: event.target.value }))} />
                </label>
                <label className="text-sm text-stone-700">
                  <span className="mb-2 block font-medium">Email público</span>
                  <input className="w-full rounded-2xl border border-stone-300 px-4 py-3" value={landingForm.landingEmail} onChange={(event) => setLandingForm((current) => ({ ...current, landingEmail: event.target.value }))} />
                </label>
                <label className="text-sm text-stone-700">
                  <span className="mb-2 block font-medium">Sitio web</span>
                  <input className="w-full rounded-2xl border border-stone-300 px-4 py-3" value={landingForm.landingWebsite} onChange={(event) => setLandingForm((current) => ({ ...current, landingWebsite: event.target.value }))} />
                </label>
                <label className="text-sm text-stone-700">
                  <span className="mb-2 block font-medium">Instagram</span>
                  <input className="w-full rounded-2xl border border-stone-300 px-4 py-3" value={landingForm.landingInstagram} onChange={(event) => setLandingForm((current) => ({ ...current, landingInstagram: event.target.value }))} />
                </label>
                <label className="text-sm text-stone-700">
                  <span className="mb-2 block font-medium">Facebook</span>
                  <input className="w-full rounded-2xl border border-stone-300 px-4 py-3" value={landingForm.landingFacebook} onChange={(event) => setLandingForm((current) => ({ ...current, landingFacebook: event.target.value }))} />
                </label>
                <label className="text-sm text-stone-700">
                  <span className="mb-2 block font-medium">TikTok</span>
                  <input className="w-full rounded-2xl border border-stone-300 px-4 py-3" value={landingForm.landingTiktok} onChange={(event) => setLandingForm((current) => ({ ...current, landingTiktok: event.target.value }))} />
                </label>
                <label className="text-sm text-stone-700 md:col-span-2">
                  <span className="mb-2 block font-medium">Dirección</span>
                  <input className="w-full rounded-2xl border border-stone-300 px-4 py-3" value={landingForm.landingAddress} onChange={(event) => setLandingForm((current) => ({ ...current, landingAddress: event.target.value }))} />
                </label>
                <label className="text-sm text-stone-700">
                  <span className="mb-2 block font-medium">Ciudad</span>
                  <input className="w-full rounded-2xl border border-stone-300 px-4 py-3" value={landingForm.landingCity} onChange={(event) => setLandingForm((current) => ({ ...current, landingCity: event.target.value }))} />
                </label>
                <label className="text-sm text-stone-700">
                  <span className="mb-2 block font-medium">Provincia</span>
                  <input className="w-full rounded-2xl border border-stone-300 px-4 py-3" value={landingForm.landingProvince} onChange={(event) => setLandingForm((current) => ({ ...current, landingProvince: event.target.value }))} />
                </label>
              </div>

              <div className="mt-6 flex justify-end">
                <button type="submit" disabled={savingLanding || !landingSlugValidation.ok} className="rounded-2xl bg-ink px-5 py-3 text-sm font-semibold text-white disabled:opacity-60">
                  {savingLanding ? 'Guardando...' : 'Guardar landing'}
                </button>
              </div>
            </form>

            <div className="rounded-3xl border border-stone-200 bg-white p-6 shadow-sm">
              <p className="text-sm uppercase tracking-[0.18em] text-copper">Servicios por profesional</p>
              <h2 className="font-display text-3xl text-ink">Qué puede mostrar cada profesional</h2>
              <p className="mt-2 text-sm text-stone-600">Si un profesional no tiene servicios asociados, la landing pública mostrará todos los servicios activos como fallback.</p>

              <div className="mt-6 grid gap-5 xl:grid-cols-2">
                {landingProfessionals.map((professional) => (
                  <article key={professional.id} className="rounded-[1.75rem] border border-stone-200 bg-stone-50 p-5">
                    <div className="flex items-start justify-between gap-4">
                      <div>
                        <h3 className="font-display text-2xl text-ink">{professional.displayName}</h3>
                        <p className="mt-1 text-sm text-stone-600">{professional.publicRole || 'Profesional'} · {professional.activeForPublicBooking ? 'Visible en landing' : 'Oculto para la reserva futura'}</p>
                      </div>
                      <button type="button" disabled={savingProfessionalId === professional.id} className="rounded-2xl border border-stone-300 px-4 py-3 text-xs font-semibold text-stone-700 disabled:opacity-60" onClick={() => void handleSaveProfessionalServices(professional.id)}>
                        {savingProfessionalId === professional.id ? 'Guardando...' : 'Guardar servicios'}
                      </button>
                    </div>

                    <div className="mt-4 grid gap-3">
                      {landingServices.map((service) => {
                        const checked = professional.serviceIds.includes(service.id);

                        return (
                          <label key={service.id} className="flex items-start gap-3 rounded-2xl border border-stone-200 bg-white px-4 py-3 text-sm text-stone-700">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={(event) => setLandingProfessionals((current) => current.map((item) => item.id === professional.id ? {
                                ...item,
                                serviceIds: event.target.checked ? [...item.serviceIds, service.id] : item.serviceIds.filter((serviceId) => serviceId !== service.id),
                              } : item))}
                            />
                            <span>
                              <strong className="text-ink">{service.name}</strong>
                              <span className="block text-xs text-stone-500">{service.category} · {service.durationMinutes} min · ${service.publicPrice}</span>
                            </span>
                          </label>
                        );
                      })}
                    </div>

                    <div className="mt-6 rounded-[1.5rem] border border-stone-200 bg-white p-4">
                      <div className="flex items-start justify-between gap-4">
                        <div>
                          <p className="text-xs uppercase tracking-[0.18em] text-copper">Agenda pública semanal</p>
                          <p className="mt-1 text-sm text-stone-600">Estas franjas reemplazan el horario genérico de la landing para este profesional.</p>
                        </div>
                        <button type="button" disabled={savingProfessionalAvailabilityId === professional.id} className="rounded-2xl border border-stone-300 px-4 py-3 text-xs font-semibold text-stone-700 disabled:opacity-60" onClick={() => void handleSaveProfessionalAvailability(professional.id)}>
                          {savingProfessionalAvailabilityId === professional.id ? 'Guardando...' : 'Guardar agenda'}
                        </button>
                      </div>

                      <div className="mt-4 grid gap-3">
                        {weekdayOptions.map((weekday) => {
                          const range = professional.availability.find((item) => item.dayOfWeek === weekday.dayOfWeek) ?? null;

                          return (
                            <div key={weekday.dayOfWeek} className="grid gap-3 rounded-2xl border border-stone-200 bg-stone-50 p-4 md:grid-cols-[160px,1fr,1fr] md:items-center">
                              <label className="flex items-center gap-3 text-sm font-medium text-ink">
                                <input
                                  type="checkbox"
                                  checked={Boolean(range)}
                                  onChange={(event) => updateProfessionalAvailability(professional.id, weekday.dayOfWeek, { enabled: event.target.checked })}
                                />
                                <span>{weekday.label}</span>
                              </label>

                              <label className="text-sm text-stone-700">
                                <span className="mb-2 block text-xs uppercase tracking-[0.14em] text-stone-500">Desde</span>
                                <input
                                  type="time"
                                  disabled={!range}
                                  value={range?.startTime ?? '09:00'}
                                  onChange={(event) => updateProfessionalAvailability(professional.id, weekday.dayOfWeek, { enabled: true, startTime: event.target.value })}
                                  className="w-full rounded-2xl border border-stone-300 bg-white px-4 py-3 disabled:cursor-not-allowed disabled:opacity-50"
                                />
                              </label>

                              <label className="text-sm text-stone-700">
                                <span className="mb-2 block text-xs uppercase tracking-[0.14em] text-stone-500">Hasta</span>
                                <input
                                  type="time"
                                  disabled={!range}
                                  value={range?.endTime ?? '18:00'}
                                  onChange={(event) => updateProfessionalAvailability(professional.id, weekday.dayOfWeek, { enabled: true, endTime: event.target.value })}
                                  className="w-full rounded-2xl border border-stone-300 bg-white px-4 py-3 disabled:cursor-not-allowed disabled:opacity-50"
                                />
                              </label>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  </article>
                ))}
              </div>
            </div>
          </div>
        ) : (
          <UpgradePlanCard
            eyebrow="Landing pública"
            title="Tu plan actual no publica una landing propia"
            description="La landing pública por cuenta queda disponible en Profesional y Multi Sucursal. Desde ahí vas a mostrar tu marca, servicios, equipo y la futura reserva online desde una URL propia."
            ctaLabel="Ver plan y estado"
            ctaTo="/app/configuracion/plan/estado"
          />
        )
      ) : null}

      {activeSection === 'preferences' ? (
        <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr),320px]">
          <div id="accesibilidad-idioma" className="rounded-3xl border border-stone-200 bg-white p-6 shadow-sm">
            <p className="text-sm uppercase tracking-[0.18em] text-copper">{t('settingsPage.preferencesEyebrow')}</p>
            <h2 className="font-display text-3xl text-ink">{t('settingsPage.preferencesTitle')}</h2>
            <p className="mt-2 text-sm text-stone-600">{t('settingsPage.preferencesDescription')}</p>

            <label className="mt-5 block text-sm text-stone-700">
              <span className="mb-2 block font-medium">{t('settingsPage.platformLanguageLabel')}</span>
              <select
                className="w-full rounded-2xl border border-stone-300 bg-white px-4 py-3"
                value={locale}
                onChange={(event) => setLocale(event.target.value as 'es-AR' | 'en-US')}
              >
                <option value="es-AR">{t('settingsPage.platformLanguageOptions.esAR')}</option>
                <option value="en-US">{t('settingsPage.platformLanguageOptions.enUS')}</option>
              </select>
            </label>
          </div>

          <div className="rounded-3xl border border-stone-200 bg-white p-6 shadow-sm">
            <p className="text-sm uppercase tracking-[0.18em] text-copper">{t('settingsPage.futurePreferencesEyebrow')}</p>
            <h2 className="font-display text-2xl text-ink">{t('settingsPage.futurePreferencesTitle')}</h2>
            <p className="mt-3 text-sm text-stone-600">{t('settingsPage.futurePreferencesDescription')}</p>
          </div>
        </div>
      ) : null}

      {activeSection === 'security' ? (
        <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr),320px]">
          <div className="rounded-3xl border border-stone-200 bg-white p-6 shadow-sm">
            <p className="text-sm uppercase tracking-[0.18em] text-copper">{t('settingsPage.security.eyebrow')}</p>
            <h2 className="font-display text-3xl text-ink">{t('settingsPage.security.title')}</h2>
            <p className="mt-2 text-sm text-stone-600">{t('settingsPage.security.description')}</p>

            <div className="mt-6 grid gap-4 md:grid-cols-2">
              <div className="rounded-2xl border border-stone-200 bg-stone-50 px-4 py-4">
                <p className="text-xs font-semibold uppercase tracking-[0.2em] text-stone-500">{t('settingsPage.security.emailLabel')}</p>
                <p className="mt-2 text-lg font-semibold text-ink">{user?.email ?? t('settingsPage.notAvailable')}</p>
              </div>
              <div className="rounded-2xl border border-stone-200 bg-stone-50 px-4 py-4">
                <p className="text-xs font-semibold uppercase tracking-[0.2em] text-stone-500">{t('settingsPage.security.statusLabel')}</p>
                <p className={`mt-2 inline-flex rounded-full px-3 py-1 text-sm font-semibold ${user?.emailVerified ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'}`}>
                  {user?.emailVerified ? t('settingsPage.security.verifiedBadge') : t('settingsPage.security.unverifiedBadge')}
                </p>
                {user?.emailVerifiedAt ? <p className="mt-2 text-sm text-stone-600">{t('settingsPage.security.verifiedAtLabel')}: {formatDate(user.emailVerifiedAt, locale) ?? user.emailVerifiedAt}</p> : null}
              </div>
            </div>

            <div className="mt-6 rounded-[1.75rem] border border-dashed border-stone-200 bg-stone-50 p-5 text-sm text-stone-700">
              <p className="font-semibold text-ink">{t('settingsPage.security.validationTitle')}</p>
              <p className="mt-2">{user?.emailVerified ? t('settingsPage.security.validationVerifiedDescription') : t('settingsPage.security.validationPendingDescription')}</p>
              {!user?.emailVerified ? (
                <button type="button" disabled={sendingVerification} className="mt-4 rounded-2xl bg-ink px-4 py-3 text-sm font-semibold text-white disabled:opacity-60" onClick={() => void handleSendVerificationEmail()}>
                  {sendingVerification ? t('common.status.saving') : t('settingsPage.security.sendVerificationAction')}
                </button>
              ) : null}
              {verificationMessage ? <p className="mt-3 text-sm text-emerald-700">{verificationMessage}</p> : null}
            </div>
          </div>

          <div className="rounded-3xl border border-stone-200 bg-white p-6 shadow-sm">
            <p className="text-sm uppercase tracking-[0.18em] text-copper">{t('settingsPage.security.nextStepEyebrow')}</p>
            <h2 className="font-display text-2xl text-ink">{t('settingsPage.security.nextStepTitle')}</h2>
            <p className="mt-3 text-sm text-stone-600">{t('settingsPage.security.nextStepDescription')}</p>
          </div>
        </div>
      ) : null}

      <BarberiaDialog
        open={Boolean(dialogOpen)}
        title={dialogOpen === 'edit' ? t('settingsPage.editBranchTitle') : t('settingsPage.createBranchTitle')}
        submitLabel={dialogOpen === 'edit' ? t('settingsPage.editBranchSubmit') : t('settingsPage.createBranchSubmit')}
        form={form}
        submitting={savingBarberia}
        onClose={() => setDialogOpen(null)}
        onSubmit={handleSubmit}
        onChange={(patch) => setForm((current) => ({ ...current, ...patch }))}
        t={t}
      />

      {deactivateTarget ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4">
          <div className="w-full max-w-lg rounded-[2rem] bg-white p-6 shadow-2xl">
            <p className="text-sm uppercase tracking-[0.18em] text-copper">{t('settingsPage.barbershopsEyebrow')}</p>
            <h2 className="mt-2 font-display text-3xl text-ink">{t('settingsPage.deactivateBranchTitle')}</h2>
            <p className="mt-3 text-sm text-stone-600">{t('settingsPage.deactivateBranchDescription', { name: deactivateTarget.nombre })}</p>

            <div className="mt-6 flex justify-end gap-3">
              <button type="button" className="rounded-2xl border border-stone-300 px-4 py-3 text-sm font-semibold text-stone-700" onClick={() => setDeactivateTarget(null)}>
                {t('settingsPage.cancelAction')}
              </button>
              <button type="button" disabled={processingBarberiaId === deactivateTarget.id} className="rounded-2xl bg-red-600 px-4 py-3 text-sm font-semibold text-white disabled:opacity-60" onClick={() => void handleDeactivateBarberia()}>
                {t('settingsPage.confirmDeactivateAction')}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
