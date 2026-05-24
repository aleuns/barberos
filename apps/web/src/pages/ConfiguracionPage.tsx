import axios from 'axios';
import { FormEvent, ReactNode, useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { normalizeWhatsappPhone } from '@barberos/shared';
import { DismissibleErrorNotice } from '../components/DismissibleErrorNotice';
import { ImageUploadCard } from '../components/ImageUploadCard';
import { UpgradePlanCard } from '../components/UpgradePlanCard';
import { api, resolveAssetUrl } from '../lib/api';
import { useAuth } from '../lib/auth';
import { canUseFeature, getPlanLabelKey } from '../lib/accountPlan';
import { describeApiError, humanizeApiError } from '../lib/humanizeApiError';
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

function formatConfigurationLoadError(surfaceLabel: string, error: unknown) {
  const fallback = `No pudimos cargar ${surfaceLabel}.`;
  const descriptor = describeApiError(error, { fallback });

  if (axios.isAxiosError(error) && error.response) {
    const payload = typeof error.response.data === 'object' && error.response.data !== null
      ? error.response.data as { message?: unknown; fields?: Record<string, string> }
      : null;
    const fieldMessage = payload?.fields ? Object.values(payload.fields)[0] : null;
    const backendMessage = typeof payload?.message === 'string' ? payload.message.trim() : null;
    const detail = fieldMessage || backendMessage || descriptor.message;

    return `Error al cargar ${surfaceLabel} (HTTP ${error.response.status}): ${detail}`;
  }

  return `Error al cargar ${surfaceLabel}: ${descriptor.message}`;
}

function humanizePlanHistoryNote(note: string | null | undefined, t: (key: string) => string) {
  if (!note) {
    return t('settingsPage.notAvailable');
  }

  switch (note) {
    case 'upgrade_requested':
      return t('settingsPage.planHistory.notes.upgradeRequested');
    case 'downgrade_scheduled':
      return t('settingsPage.planHistory.notes.downgradeScheduled');
    case 'downgrade_to_initial_scheduled':
      return t('settingsPage.planHistory.notes.downgradeToInitialScheduled');
    case 'scheduled_downgrade_applied':
      return t('settingsPage.planHistory.notes.scheduledDowngradeApplied');
    case 'cancellation_scheduled':
      return t('settingsPage.planHistory.notes.cancellationScheduled');
    case 'scheduled_cancellation_applied':
      return t('settingsPage.planHistory.notes.scheduledCancellationApplied');
    case 'reactivation_requested':
      return t('settingsPage.planHistory.notes.reactivationRequested');
    case 'downgrade_to_initial_applied':
      return t('settingsPage.planHistory.notes.downgradeToInitialApplied');
    case 'downgrade_applied':
      return t('settingsPage.planHistory.notes.downgradeApplied');
    case 'cancellation_applied':
      return t('settingsPage.planHistory.notes.cancellationApplied');
    default:
      break;
  }

  if (note.startsWith('mercadopago_authorized_payment_approved') || note.startsWith('mercadopago_payment_approved') || note.includes('accredited')) {
    return t('settingsPage.planHistory.notes.paymentApproved');
  }

  if (note.startsWith('mercadopago_authorized_payment_rejected') || note.startsWith('mercadopago_payment_rejected') || note.includes('cc_rejected')) {
    return t('settingsPage.planHistory.notes.paymentRejected');
  }

  if (note.startsWith('mercadopago_preapproval_authorized')) {
    return t('settingsPage.planHistory.notes.subscriptionAuthorized');
  }

  if (note.startsWith('mercadopago_preapproval_cancelled')) {
    return t('settingsPage.planHistory.notes.subscriptionCancelled');
  }

  if (note.startsWith('mercadopago_preapproval_pending')) {
    return t('settingsPage.planHistory.notes.subscriptionPending');
  }

  if (note.startsWith('mercadopago_preapproval_paused')) {
    return t('settingsPage.planHistory.notes.subscriptionPaused');
  }

  return t('settingsPage.planHistory.notes.technicalEvent');
}

type SettingsSection = 'plan' | 'barberias' | 'landing' | 'appointments' | 'public-booking' | 'preferences' | 'security';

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
  sucursales?: SucursalRow[];
};

type SucursalRow = {
  id: string;
  nombre: string;
  direccion?: string | null;
  telefono?: string | null;
  deleted: boolean;
  deletedAt?: string | null;
};

type BarberiaFormState = {
  nombre: string;
  pais: string;
  ciudad: string;
  direccion: string;
  telefono: string;
  email: string;
};

type SucursalFormState = {
  nombre: string;
  direccion: string;
  telefono: string;
};

type LandingConfigFormState = {
  landingEnabled: boolean;
  bookingEnabled: boolean;
  bookingMode: 'WHATSAPP' | 'CALENDAR_REQUEST' | 'CALENDAR_AUTO';
  bookingWhatsapp: string;
  bookingWhatsappText: string;
  showAboutSection: boolean;
  showPrices: boolean;
  showBarbers: boolean;
  showServices: boolean;
  showGallery: boolean;
  showAddress: boolean;
  showBookingButton: boolean;
  showWhatsappButton: boolean;
  landingSlug: string;
  landingTitle: string;
  landingSubtitle: string;
  landingBannerImageUrl: string;
  landingBannerPhrase: string;
  landingAboutEyebrow: string;
  landingAboutTitle: string;
  landingAboutText: string;
  landingAboutMarca: string;
  landingAboutEquipo: string;
  landingAboutTurnos: string;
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
  galleryItems: LandingGalleryItemFormState[];
};

type LandingGalleryItemFormState = {
  imageUrl: string;
  title: string;
  subtitle: string;
};

type AppointmentSettingsFormState = {
  appointmentOverlapPolicy: 'BLOCK' | 'WARN' | 'ALLOW';
  appointmentGridIntervalMinutes: 15 | 30;
  appointmentDefaultStatus: 'PENDIENTE' | 'CONFIRMADO' | 'EN_ATENCION' | 'ATENDIDO' | 'CANCELADO' | 'NO_ASISTIO' | 'BLOQUEADO';
  createDraftSaleFromAppointment: boolean;
};

type PublicBookingSettingsFormState = {
  publicBookingHoldMinutes: number;
  publicBookingDefaultAppointmentStatus: 'PENDIENTE' | 'CONFIRMADO' | 'EN_ATENCION' | 'ATENDIDO' | 'CANCELADO' | 'NO_ASISTIO' | 'BLOQUEADO';
  publicBookingCreateDraftSale: boolean;
  publicBookingAllowChooseBranch: boolean;
  publicBookingAllowChooseBarber: boolean;
  publicBookingAllowAnyBarber: boolean;
  publicBookingBranchMode: 'CHOOSE_BRANCH' | 'DEFAULT_BRANCH' | 'AUTO_BY_AVAILABILITY';
  defaultSucursalId: string;
  publicRequestBlocksSlot: boolean;
  publicBookingRequirePhone: boolean;
  publicBookingRequireEmail: boolean;
  publicBookingRequireTransactionalConsent: boolean;
  publicBookingAskMarketingConsent: boolean;
};

type LandingBranchRow = {
  id: string;
  name: string;
  address?: string | null;
  phone?: string | null;
  active: boolean;
  isPublicVisible: boolean;
  acceptsPublicBookings: boolean;
  publicBookingModeOverride?: 'WHATSAPP' | 'CALENDAR_REQUEST' | 'CALENDAR_AUTO' | null;
  publicWhatsappPhone?: string | null;
  publicAddressVisible: boolean;
  publicOpeningHours?: unknown;
};

type PublicBookingRequestRow = {
  id: string;
  customerName: string;
  customerPhone: string;
  customerEmail?: string | null;
  requestedStartsAt: string;
  requestedEndsAt: string;
  status: 'PENDING' | 'APPROVED' | 'REJECTED' | 'CANCELLED' | 'EXPIRED';
  message?: string | null;
  rejectionReason?: string | null;
  barber?: { id: string; nombre: string; apellido: string } | null;
  service: { id: string; nombre: string; duracionMinutos: number; precio: number };
  sucursal: { id: string; nombre: string };
};

type SubscriptionHistoryRow = {
  id: string;
  type: 'UPGRADE' | 'DOWNGRADE' | 'CANCELLATION' | 'REACTIVATION' | 'WEBHOOK_SYNC' | 'PAYMENT_APPROVED' | 'PAYMENT_FAILED' | 'REPLACED';
  status?: 'NONE' | 'UPGRADE_PENDING' | 'DOWNGRADE_SCHEDULED' | 'CANCELLATION_SCHEDULED' | 'CANCELLED' | 'REACTIVATION_PENDING' | null;
  fromPlan?: 'INITIAL' | 'PROFESSIONAL' | 'MULTI_BRANCH' | null;
  toPlan?: 'INITIAL' | 'PROFESSIONAL' | 'MULTI_BRANCH' | null;
  effectiveAt?: string | null;
  note?: string | null;
  processedAt?: string | null;
  createdAt: string;
};

type SecurityTrustedDeviceRow = {
  id: string;
  deviceLabel?: string | null;
  userAgent?: string | null;
  ip?: string | null;
  expiresAt: string;
  createdAt: string;
  lastUsedAt?: string | null;
  revokedAt?: string | null;
};

type SecurityStatus = {
  email: string;
  emailVerified: boolean;
  emailVerifiedAt?: string | null;
  twoFactorEnabled: boolean;
  twoFactorMethod: 'TOTP' | 'EMAIL' | null;
  recoveryCodesRemaining: number;
  trustedDevices: SecurityTrustedDeviceRow[];
};

function createEmptyLandingGalleryItems(): LandingGalleryItemFormState[] {
  return Array.from({ length: 3 }, () => ({ imageUrl: '', title: '', subtitle: '' }));
}

const sectionPathMap: Record<SettingsSection, string> = {
  plan: '/app/configuracion/plan/estado',
  barberias: '/app/configuracion/sucursales',
  landing: '/app/configuracion/landing',
  appointments: '/app/configuracion/turnos',
  'public-booking': '/app/configuracion/reservas-publicas',
  preferences: '/app/configuracion/preferencias',
  security: '/app/configuracion/seguridad',
};

function createEmptyLandingForm(defaultSlug = ''): LandingConfigFormState {
  return {
    landingEnabled: false,
    bookingEnabled: false,
    bookingMode: 'WHATSAPP',
    bookingWhatsapp: '',
    bookingWhatsappText: '',
    showAboutSection: true,
    showPrices: true,
    showBarbers: true,
    showServices: true,
    showGallery: true,
    showAddress: true,
    showBookingButton: true,
    showWhatsappButton: true,
    landingSlug: defaultSlug,
    landingTitle: '',
    landingSubtitle: '',
    landingBannerImageUrl: '',
    landingBannerPhrase: '',
    landingAboutEyebrow: 'Sobre la barbería',
    landingAboutTitle: 'Una presencia pública pensada para vender la experiencia',
    landingAboutText: '',
    landingAboutMarca: 'Hero visual con CTA directo a turno',
    landingAboutEquipo: 'Staff visible por sucursal para generar confianza',
    landingAboutTurnos: 'Reserva real, pero en una sección propia',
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
    galleryItems: createEmptyLandingGalleryItems(),
  };
}

function createEmptyAppointmentSettingsForm(): AppointmentSettingsFormState {
  return {
    appointmentOverlapPolicy: 'BLOCK',
    appointmentGridIntervalMinutes: 15,
    appointmentDefaultStatus: 'PENDIENTE',
    createDraftSaleFromAppointment: false,
  };
}

function createEmptyPublicBookingSettingsForm(): PublicBookingSettingsFormState {
  return {
    publicBookingHoldMinutes: 10,
    publicBookingDefaultAppointmentStatus: 'PENDIENTE',
    publicBookingCreateDraftSale: false,
    publicBookingAllowChooseBranch: true,
    publicBookingAllowChooseBarber: true,
    publicBookingAllowAnyBarber: false,
    publicBookingBranchMode: 'CHOOSE_BRANCH',
    defaultSucursalId: '',
    publicRequestBlocksSlot: false,
    publicBookingRequirePhone: true,
    publicBookingRequireEmail: false,
    publicBookingRequireTransactionalConsent: true,
    publicBookingAskMarketingConsent: true,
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

function createEmptySucursalForm(): SucursalFormState {
  return {
    nombre: '',
    direccion: '',
    telefono: '',
  };
}

function LandingGroup({
  eyebrow,
  title,
  description,
  children,
}: {
  eyebrow: string;
  title: string;
  description: string;
  children: ReactNode;
}) {
  return (
    <section className="rounded-[1.75rem] border border-stone-200 bg-stone-50 p-5 md:col-span-2">
      <div className="flex flex-col gap-1.5 md:flex-row md:items-start md:justify-between">
        <div>
          <p className="text-xs uppercase tracking-[0.24em] text-copper">{eyebrow}</p>
          <h3 className="mt-1 text-xl font-semibold text-ink">{title}</h3>
          <p className="mt-2 max-w-3xl text-sm text-stone-500">{description}</p>
        </div>
      </div>
      <div className="mt-5 grid gap-4 md:grid-cols-2">{children}</div>
    </section>
  );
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

function buildSucursalForm(sucursal?: SucursalRow | null): SucursalFormState {
  if (!sucursal) {
    return createEmptySucursalForm();
  }

  return {
    nombre: sucursal.nombre,
    direccion: sucursal.direccion || '',
    telefono: sucursal.telefono || '',
  };
}

function resolveActiveSection(pathname: string, canViewPlan: boolean): SettingsSection {
  if (pathname.endsWith('/configuracion/barberias')) {
    return 'barberias';
  }

  if (pathname.endsWith('/configuracion/sucursales')) {
    return 'barberias';
  }

  if (pathname.endsWith('/configuracion/landing')) {
    return 'landing';
  }

  if (pathname.endsWith('/configuracion/turnos')) {
    return 'appointments';
  }

  if (pathname.endsWith('/configuracion/reservas-publicas')) {
    return 'public-booking';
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
  const { barberias, activeBarberiaId, account, refresh, user } = useAuth();
  const { skipped, completed } = useOnboarding();
  const { locale, setLocale, t } = useI18n();
  const location = useLocation();
  const navigate = useNavigate();
  const [barberiaRows, setBarberiaRows] = useState<BarberiaRow[]>([]);
  const [loadingBarberias, setLoadingBarberias] = useState(false);
  const [dialogOpen, setDialogOpen] = useState<'edit' | null>(null);
  const [editingBarberia, setEditingBarberia] = useState<BarberiaRow | null>(null);
  const [form, setForm] = useState<BarberiaFormState>(createEmptyBarberiaForm());
  const [sucursalDialogOpen, setSucursalDialogOpen] = useState<'create' | 'edit' | null>(null);
  const [editingSucursal, setEditingSucursal] = useState<SucursalRow | null>(null);
  const [sucursalForm, setSucursalForm] = useState<SucursalFormState>(createEmptySucursalForm());
  const [savingBarberia, setSavingBarberia] = useState(false);
  const [savingSucursal, setSavingSucursal] = useState(false);
  const [showDeletedSucursales, setShowDeletedSucursales] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<SucursalRow | null>(null);
  const [processingSucursalId, setProcessingSucursalId] = useState<string | null>(null);
  const [barberiasReloadKey, setBarberiasReloadKey] = useState(0);
  const [sendingVerification, setSendingVerification] = useState(false);
  const [verificationMessage, setVerificationMessage] = useState<string | null>(null);
  const [securityStatus, setSecurityStatus] = useState<SecurityStatus | null>(null);
  const [loadingSecurity, setLoadingSecurity] = useState(false);
  const [securityActionLoading, setSecurityActionLoading] = useState<string | null>(null);
  const [totpSetup, setTotpSetup] = useState<{ challengeId: string; manualEntryKey: string; otpauthUrl: string; expiresAt: string } | null>(null);
  const [totpCode, setTotpCode] = useState('');
  const [securityMessage, setSecurityMessage] = useState<string | null>(null);
  const [recoveryCodesPreview, setRecoveryCodesPreview] = useState<string[]>([]);
  const [loadingLanding, setLoadingLanding] = useState(false);
  const [savingLanding, setSavingLanding] = useState(false);
  const [savingAppointmentSettings, setSavingAppointmentSettings] = useState(false);
  const [savingPublicBookingSettings, setSavingPublicBookingSettings] = useState(false);
  const [savingBannerImage, setSavingBannerImage] = useState(false);
  const [bannerPreviewUrl, setBannerPreviewUrl] = useState<string | null>(null);
  const [savingGalleryImageIndex, setSavingGalleryImageIndex] = useState<number | null>(null);
  const [galleryPreviewUrls, setGalleryPreviewUrls] = useState<string[]>(['', '', '']);
  const [processingPublicBookingRequestId, setProcessingPublicBookingRequestId] = useState<string | null>(null);
  const [landingLinkMessage, setLandingLinkMessage] = useState<string | null>(null);
  const [processingPlanAction, setProcessingPlanAction] = useState<string | null>(null);
  const [planActionMessage, setPlanActionMessage] = useState<string | null>(null);
  const [planHistory, setPlanHistory] = useState<SubscriptionHistoryRow[]>([]);
  const [loadingPlanHistory, setLoadingPlanHistory] = useState(false);
  const [landingForm, setLandingForm] = useState<LandingConfigFormState>(createEmptyLandingForm(account?.slug ?? ''));
  const [appointmentSettingsForm, setAppointmentSettingsForm] = useState<AppointmentSettingsFormState>(createEmptyAppointmentSettingsForm());
  const [publicBookingSettingsForm, setPublicBookingSettingsForm] = useState<PublicBookingSettingsFormState>(createEmptyPublicBookingSettingsForm());
  const [landingBranches, setLandingBranches] = useState<LandingBranchRow[]>([]);
  const [publicBookingRequests, setPublicBookingRequests] = useState<PublicBookingRequestRow[]>([]);
  const [error, setError] = useState<string | null>(null);
  const { configurationView } = useAuth();
  const isSecurityOnlyConfigurationMode = configurationView === 'SECURITY_ONLY';
  const availableRoles = useMemo(() => new Set(barberias.map((item) => item.rol)), [barberias]);
  const canManagePlan = isSecurityOnlyConfigurationMode || availableRoles.has('OWNER');
  const canViewPlan = canManagePlan || availableRoles.has('ADMIN');
  const canManageSucursales = isSecurityOnlyConfigurationMode || availableRoles.has('OWNER') || availableRoles.has('ADMIN');
  const activeSection = resolveActiveSection(location.pathname, canViewPlan);
  const visibleSection: SettingsSection = isSecurityOnlyConfigurationMode ? 'security' : activeSection;
  const isSuperadminWithoutTwoFactor = isSecurityOnlyConfigurationMode && !loadingSecurity && !securityStatus?.twoFactorEnabled;

  const planLabelKey = getPlanLabelKey(account?.plan);
  const pendingPlanLabelKey = getPlanLabelKey(account?.subscription?.pendingPlan ?? null);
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
  const currentSucursales = currentBarberia?.sucursales ?? [];
  const visibleSucursales = useMemo(
    () => showDeletedSucursales ? currentSucursales.filter((item) => item.deleted) : currentSucursales.filter((item) => !item.deleted),
    [currentSucursales, showDeletedSucursales],
  );
  const canUseAccountLanding = canUseFeature(account?.plan, 'ACCOUNT_LANDING');
  const canUsePublicBooking = canUseFeature(account?.plan, 'PUBLIC_BOOKING');
  const landingSlugValidation = validateLandingSlug(landingForm.landingSlug);
  const shouldUseSubdomainPreview = !import.meta.env.DEV;
  const landingPreviewUrl = landingSlugValidation.ok
    ? buildPublicLandingUrl(landingSlugValidation.slug, shouldUseSubdomainPreview
      ? { useSubdomain: true }
      : { localOrigin: typeof window !== 'undefined' ? window.location.origin : null })
    : null;
  const canPreviewLanding = Boolean(landingPreviewUrl) && landingForm.landingEnabled;

  useEffect(() => {
    async function loadBarberias() {
      try {
        setLoadingBarberias(true);
        setError(null);
        const [barberiasResponse, currentResponse] = await Promise.all([
          api.get('/barberias'),
          activeBarberiaId ? api.get('/barberias/actual') : Promise.resolve({ data: { barberia: null } }),
        ]);
        const currentData = currentResponse.data?.barberia;
        const rows = barberiasResponse.data.map((item: BarberiaRow) => (
          currentData && item.id === currentData.id
            ? { ...item, sucursales: currentData.sucursales ?? [] }
            : item
        ));
        setBarberiaRows(rows);
      } catch (loadError) {
        setError(humanizeApiError(loadError, { fallback: t('settingsPage.loadBranchesFallback') }));
      } finally {
        setLoadingBarberias(false);
      }
    }

    void loadBarberias();
  }, [activeBarberiaId, barberiasReloadKey, t]);

  useEffect(() => {
    if (!dialogOpen) {
      setForm(createEmptyBarberiaForm());
      setEditingBarberia(null);
      return;
    }

    setForm(buildBarberiaForm(editingBarberia));
  }, [dialogOpen, editingBarberia]);

  useEffect(() => {
    if (!sucursalDialogOpen) {
      setSucursalForm(createEmptySucursalForm());
      setEditingSucursal(null);
      return;
    }

    setSucursalForm(buildSucursalForm(editingSucursal));
  }, [editingSucursal, sucursalDialogOpen]);

  useEffect(() => {
    if (activeSection !== 'plan' || !account?.id) {
      return;
    }

    let cancelled = false;

    async function loadPlanHistory() {
      try {
        setLoadingPlanHistory(true);
        const response = await api.get('/payments/subscription/history');
        if (!cancelled) {
          setPlanHistory(response.data?.changes ?? []);
        }
      } catch (loadError) {
        if (!cancelled) {
          setError(humanizeApiError(loadError, { fallback: t('settingsPage.planHistory.loadFailed') }));
        }
      } finally {
        if (!cancelled) {
          setLoadingPlanHistory(false);
        }
      }
    }

    void loadPlanHistory();

    return () => {
      cancelled = true;
    };
  }, [account?.id, account?.subscription?.changeStatus, account?.subscription?.status, activeSection, t]);

  useEffect(() => {
    if (activeSection !== 'security') {
      return;
    }

    let cancelled = false;

    async function loadSecurityStatus() {
      try {
        setLoadingSecurity(true);
        setError(null);
        const response = await api.get<SecurityStatus>('/auth/security');
        if (!cancelled) {
          setSecurityStatus(response.data);
        }
      } catch (loadError) {
        if (!cancelled) {
          setError(humanizeApiError(loadError, { fallback: 'No pudimos cargar la configuración de seguridad.' }));
        }
      } finally {
        if (!cancelled) {
          setLoadingSecurity(false);
        }
      }
    }

    void loadSecurityStatus();

    return () => {
      cancelled = true;
    };
  }, [activeSection]);

  useEffect(() => {
    if (!activeBarberiaId || !['landing', 'appointments', 'public-booking'].includes(activeSection)) {
      return;
    }

    let cancelled = false;

    async function loadConfigurationSurfaces() {
      try {
        setLoadingLanding(true);
        setError(null);
        const [landingResponse, appointmentResponse, publicBookingResponse, requestsResponse] = await Promise.allSettled([
          canUseAccountLanding ? api.get('/landing-config') : Promise.resolve({ data: null }),
          api.get('/appointment-settings'),
          canUsePublicBooking ? api.get('/public-booking-settings') : Promise.resolve({ data: null }),
          canUsePublicBooking ? api.get('/public-booking-requests', { params: { status: 'PENDING' } }) : Promise.resolve({ data: [] }),
        ]);

        if (cancelled) {
          return;
        }

        const loadErrors: string[] = [];

        if (landingResponse.status === 'fulfilled' && landingResponse.value.data) {
          const landingData = landingResponse.value.data;
          setLandingForm(landingData.config ? {
            ...createEmptyLandingForm(account?.slug ?? ''),
            ...landingData.config,
            bookingEnabled: landingData.config.bookingEnabled ?? false,
            bookingMode: landingData.config.bookingMode ?? 'WHATSAPP',
            bookingWhatsapp: landingData.config.bookingWhatsapp ?? '',
            bookingWhatsappText: landingData.config.bookingWhatsappText ?? '',
            showAboutSection: landingData.config.showAboutSection ?? true,
            showPrices: landingData.config.showPrices ?? true,
            showBarbers: landingData.config.showBarbers ?? true,
            showServices: landingData.config.showServices ?? true,
            showGallery: landingData.config.showGallery ?? true,
            showAddress: landingData.config.showAddress ?? true,
            showBookingButton: landingData.config.showBookingButton ?? true,
            showWhatsappButton: landingData.config.showWhatsappButton ?? true,
            landingTitle: landingData.config.landingTitle ?? '',
            landingSubtitle: landingData.config.landingSubtitle ?? '',
            landingBannerImageUrl: landingData.config.landingBannerImageUrl ?? '',
            landingBannerPhrase: landingData.config.landingBannerPhrase ?? '',
            landingAboutEyebrow: landingData.config.landingAboutEyebrow ?? 'Sobre la barbería',
            landingAboutTitle: landingData.config.landingAboutTitle ?? 'Una presencia pública pensada para vender la experiencia',
            landingAboutText: landingData.config.landingAboutText ?? '',
            landingAboutMarca: landingData.config.landingAboutMarca ?? 'Hero visual con CTA directo a turno',
            landingAboutEquipo: landingData.config.landingAboutEquipo ?? 'Staff visible por sucursal para generar confianza',
            landingAboutTurnos: landingData.config.landingAboutTurnos ?? 'Reserva real, pero en una sección propia',
            landingPrimaryColor: landingData.config.landingPrimaryColor ?? '#9a5a2b',
            landingWhatsapp: landingData.config.landingWhatsapp ?? '',
            landingInstagram: landingData.config.landingInstagram ?? '',
            landingFacebook: landingData.config.landingFacebook ?? '',
            landingTiktok: landingData.config.landingTiktok ?? '',
            landingWebsite: landingData.config.landingWebsite ?? '',
            landingEmail: landingData.config.landingEmail ?? '',
            landingPhone: landingData.config.landingPhone ?? '',
            landingAddress: landingData.config.landingAddress ?? '',
            landingCity: landingData.config.landingCity ?? '',
            landingProvince: landingData.config.landingProvince ?? '',
            galleryItems: createEmptyLandingGalleryItems().map((emptyItem, index) => ({
              ...emptyItem,
              ...(landingData.config.galleryItems?.[index] ?? {}),
            })),
          } : createEmptyLandingForm(account?.slug ?? ''));
          setLandingBranches(landingData.branches ?? []);
          if (landingData.appointmentSettings) {
            setAppointmentSettingsForm(landingData.appointmentSettings);
          }
          if (landingData.publicBookingSettings) {
            setPublicBookingSettingsForm({
              ...createEmptyPublicBookingSettingsForm(),
              ...landingData.publicBookingSettings,
              defaultSucursalId: landingData.publicBookingSettings.defaultSucursalId ?? '',
            });
          }
        } else if (landingResponse.status === 'rejected') {
          loadErrors.push(formatConfigurationLoadError('/landing-config', landingResponse.reason));
        }

        if (appointmentResponse.status === 'fulfilled' && appointmentResponse.value.data) {
          setAppointmentSettingsForm(appointmentResponse.value.data);
        } else if (appointmentResponse.status === 'rejected') {
          loadErrors.push(formatConfigurationLoadError('/appointment-settings', appointmentResponse.reason));
        }

        if (publicBookingResponse.status === 'fulfilled' && publicBookingResponse.value.data) {
          setPublicBookingSettingsForm({
            ...createEmptyPublicBookingSettingsForm(),
            ...publicBookingResponse.value.data,
            defaultSucursalId: publicBookingResponse.value.data.defaultSucursalId ?? '',
          });
        } else if (publicBookingResponse.status === 'rejected') {
          loadErrors.push(formatConfigurationLoadError('/public-booking-settings', publicBookingResponse.reason));
        }

        if (requestsResponse.status === 'fulfilled') {
          setPublicBookingRequests(requestsResponse.value.data ?? []);
        } else {
          setPublicBookingRequests([]);
          loadErrors.push(formatConfigurationLoadError('/public-booking-requests', requestsResponse.reason));
        }

        if (loadErrors.length > 0) {
          setError(loadErrors.join(' '));
        }
      } catch (loadError) {
        if (!cancelled) {
          setError(humanizeApiError(loadError, { fallback: 'No pudimos cargar la configuración operativa.' }));
        }
      } finally {
        if (!cancelled) {
          setLoadingLanding(false);
        }
      }
    }

    void loadConfigurationSurfaces();

    return () => {
      cancelled = true;
    };
  }, [account?.slug, activeBarberiaId, activeSection, canUseAccountLanding, canUsePublicBooking]);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    try {
      setError(null);
      setSavingBarberia(true);

      if (dialogOpen === 'edit' && editingBarberia) {
        await api.patch(`/barberias/${editingBarberia.id}`, form);
        await refresh();
      }

      setDialogOpen(null);
      setEditingBarberia(null);
      setForm(createEmptyBarberiaForm());
      await refresh();
      setBarberiasReloadKey((current) => current + 1);
    } catch (submitError) {
      const fallback = t('settingsPage.updateBranchFallback');
      setError(humanizeApiError(submitError, { fallback }));
    } finally {
      setSavingBarberia(false);
    }
  }

  async function handleSubmitSucursal(event: FormEvent) {
    event.preventDefault();
    try {
      setError(null);
      setSavingSucursal(true);

      if (sucursalDialogOpen === 'edit' && editingSucursal) {
        await api.patch(`/sucursales/${editingSucursal.id}`, sucursalForm);
      } else {
        await api.post('/sucursales', sucursalForm);
      }

      setSucursalDialogOpen(null);
      setEditingSucursal(null);
      setSucursalForm(createEmptySucursalForm());
      await refresh();
      setBarberiasReloadKey((current) => current + 1);
    } catch (submitError) {
      setError(humanizeApiError(submitError, { fallback: sucursalDialogOpen === 'edit' ? 'No pudimos actualizar la sucursal.' : 'No pudimos crear la sucursal.' }));
    } finally {
      setSavingSucursal(false);
    }
  }

  async function handleToggleSucursalState() {
    if (!deleteTarget) {
      return;
    }

    try {
      setError(null);
      setProcessingSucursalId(deleteTarget.id);
      await api.post(`/sucursales/${deleteTarget.id}/${deleteTarget.deleted ? 'restaurar' : 'eliminar'}`);
      setDeleteTarget(null);
      await refresh();
      setBarberiasReloadKey((current) => current + 1);
    } catch (submitError) {
      setError(humanizeApiError(submitError, { fallback: deleteTarget.deleted ? 'No pudimos restaurar la sucursal.' : 'No pudimos eliminar la sucursal.' }));
    } finally {
      setProcessingSucursalId(null);
    }
  }

  function openEditDialog(barberia: BarberiaRow) {
    setEditingBarberia(barberia);
    setDialogOpen('edit');
  }

  function openCreateSucursalDialog() {
    setEditingSucursal(null);
    setSucursalDialogOpen('create');
  }

  function openEditSucursalDialog(sucursal: SucursalRow) {
    setEditingSucursal(sucursal);
    setSucursalDialogOpen('edit');
  }

  function navigateToSection(section: SettingsSection) {
    navigate(sectionPathMap[section], { replace: location.pathname === '/app/configuracion' });
  }

  const sectionTabs = (isSecurityOnlyConfigurationMode
    ? [{ id: 'security' as const, label: t('settingsPage.tabs.security') }]
    : [
        canViewPlan ? { id: 'plan' as const, label: t('settingsPage.tabs.plan') } : null,
        { id: 'barberias' as const, label: 'Sucursales' },
        { id: 'landing' as const, label: 'Landing' },
        { id: 'appointments' as const, label: 'Turnos y agenda' },
        { id: 'public-booking' as const, label: 'Reservas públicas' },
        { id: 'preferences' as const, label: t('settingsPage.tabs.preferences') },
        { id: 'security' as const, label: t('settingsPage.tabs.security') },
      ].filter(Boolean)) as Array<{ id: SettingsSection; label: string }>;

  async function refreshSecurityStatus() {
    const response = await api.get<SecurityStatus>('/auth/security');
    setSecurityStatus(response.data);
  }

  async function handleSendVerificationEmail() {
    try {
      setError(null);
      setVerificationMessage(null);
      setSendingVerification(true);
      await api.post('/auth/email-verification/send');
      setVerificationMessage(t('settingsPage.security.emailVerificationSent'));
      await refresh();
      await refreshSecurityStatus();
    } catch (sendError) {
      setError(humanizeApiError(sendError, { fallback: t('settingsPage.security.sendVerificationFallback') }));
    } finally {
      setSendingVerification(false);
    }
  }

  async function handleStartTotpSetup() {
    try {
      setError(null);
      setSecurityMessage(null);
      setRecoveryCodesPreview([]);
      setSecurityActionLoading('totp:start');
      const response = await api.post('/auth/2fa/setup/totp/start');
      setTotpSetup(response.data);
      setTotpCode('');
    } catch (setupError) {
      setError(humanizeApiError(setupError, { fallback: 'No pudimos iniciar la configuración de Authenticator.' }));
    } finally {
      setSecurityActionLoading(null);
    }
  }

  async function handleConfirmTotpSetup() {
    if (!totpSetup) {
      return;
    }

    try {
      setError(null);
      setSecurityMessage(null);
      setSecurityActionLoading('totp:confirm');
      const response = await api.post('/auth/2fa/setup/totp/confirm', {
        challengeId: totpSetup.challengeId,
        code: totpCode,
      });
      setSecurityStatus(response.data.security);
      setRecoveryCodesPreview(response.data.recoveryCodes ?? []);
      setSecurityMessage('Authenticator activado. Guardá tus códigos de recuperación antes de salir.');
      setTotpSetup(null);
      setTotpCode('');
      await refresh();
    } catch (confirmError) {
      setError(humanizeApiError(confirmError, { fallback: 'No pudimos confirmar la app Authenticator.' }));
    } finally {
      setSecurityActionLoading(null);
    }
  }

  async function handleEnableEmailTwoFactor() {
    try {
      setError(null);
      setSecurityMessage(null);
      setRecoveryCodesPreview([]);
      setSecurityActionLoading('email:enable');
      const response = await api.post('/auth/2fa/email/enable');
      setSecurityStatus(response.data.security);
      setRecoveryCodesPreview(response.data.recoveryCodes ?? []);
      setSecurityMessage('Activamos el segundo factor por email. Guardá tus códigos de recuperación.');
      await refresh();
    } catch (enableError) {
      setError(humanizeApiError(enableError, { fallback: 'No pudimos activar 2FA por email.' }));
    } finally {
      setSecurityActionLoading(null);
    }
  }

  async function handleDisableTwoFactor() {
    try {
      setError(null);
      setSecurityMessage(null);
      setSecurityActionLoading('disable');
      const response = await api.post('/auth/2fa/disable');
      setSecurityStatus(response.data.security);
      setRecoveryCodesPreview([]);
      setTotpSetup(null);
      setSecurityMessage('Desactivamos el segundo factor y revocamos los equipos confiables.');
      await refresh();
    } catch (disableError) {
      setError(humanizeApiError(disableError, { fallback: 'No pudimos desactivar 2FA.' }));
    } finally {
      setSecurityActionLoading(null);
    }
  }

  async function handleRegenerateRecoveryCodes() {
    try {
      setError(null);
      setSecurityMessage(null);
      setSecurityActionLoading('recovery:regenerate');
      const response = await api.post('/auth/2fa/recovery-codes/regenerate');
      setSecurityStatus(response.data.security);
      setRecoveryCodesPreview(response.data.recoveryCodes ?? []);
      setSecurityMessage('Generamos nuevos códigos de recuperación. Los anteriores dejaron de servir.');
    } catch (recoveryError) {
      setError(humanizeApiError(recoveryError, { fallback: 'No pudimos regenerar los códigos de recuperación.' }));
    } finally {
      setSecurityActionLoading(null);
    }
  }

  async function handleRevokeTrustedDevice(deviceId: string) {
    try {
      setError(null);
      setSecurityMessage(null);
      setSecurityActionLoading(`device:${deviceId}`);
      const response = await api.delete(`/auth/trusted-devices/${deviceId}`);
      setSecurityStatus(response.data.security);
      setSecurityMessage('El equipo confiable fue revocado.');
    } catch (deviceError) {
      setError(humanizeApiError(deviceError, { fallback: 'No pudimos revocar el equipo confiable.' }));
    } finally {
      setSecurityActionLoading(null);
    }
  }

  async function handlePlanChange(targetPlan: 'INITIAL' | 'PROFESSIONAL' | 'MULTI_BRANCH') {
    if (!account) {
      return;
    }

    try {
      setError(null);
      setPlanActionMessage(null);
      setProcessingPlanAction(`change:${targetPlan}`);
      const response = await api.post('/payments/subscription/change-plan', {
        accountId: account.id,
        targetPlan,
        billingCycle: 'monthly',
        country: account.countryCode,
      });

      if (response.data?.checkoutUrl) {
        window.location.href = response.data.checkoutUrl;
        return;
      }

      setPlanActionMessage(response.data?.message ?? t('settingsPage.planMessages.changeAppliedFallback'));
      await refresh();
    } catch (planError) {
      setError(humanizeApiError(planError, { fallback: t('settingsPage.planMessages.changeFailedFallback') }));
    } finally {
      setProcessingPlanAction(null);
    }
  }

  async function handleCancelSubscription() {
    if (!account) {
      return;
    }

    try {
      setError(null);
      setPlanActionMessage(null);
      setProcessingPlanAction('cancel');
      const response = await api.post('/payments/subscription/cancel', { accountId: account.id });
      setPlanActionMessage(response.data?.message ?? t('settingsPage.planMessages.cancelScheduled'));
      await refresh();
    } catch (cancelError) {
      setError(humanizeApiError(cancelError, { fallback: t('settingsPage.planMessages.cancelFailedFallback') }));
    } finally {
      setProcessingPlanAction(null);
    }
  }

  async function handleReactivateSubscription() {
    if (!account) {
      return;
    }

    try {
      setError(null);
      setPlanActionMessage(null);
      setProcessingPlanAction('reactivate');
      const response = await api.post('/payments/subscription/reactivate', { accountId: account.id });
      setPlanActionMessage(response.data?.message ?? t('settingsPage.planMessages.reactivated'));
      await refresh();
    } catch (reactivateError) {
      setError(humanizeApiError(reactivateError, { fallback: t('settingsPage.planMessages.reactivateFailedFallback') }));
    } finally {
      setProcessingPlanAction(null);
    }
  }

  async function handleSaveLanding(event: FormEvent) {
    event.preventDefault();

    if (!landingSlugValidation.ok) {
      setError(landingSlugValidation.message);
      return;
    }

    if (landingForm.bookingEnabled && landingForm.bookingMode === 'WHATSAPP' && !normalizeWhatsappPhone(landingForm.bookingWhatsapp)) {
      setError('Ingresá un WhatsApp válido en formato internacional para usar reservas por WhatsApp.');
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

  async function handleSaveAppointmentSettings(event: FormEvent) {
    event.preventDefault();

    try {
      setError(null);
      setSavingAppointmentSettings(true);
      await api.put('/appointment-settings', appointmentSettingsForm);
    } catch (saveError) {
      setError(humanizeApiError(saveError, { fallback: 'No pudimos guardar la configuración de agenda.' }));
    } finally {
      setSavingAppointmentSettings(false);
    }
  }

  async function handleSavePublicBookingSettings(event: FormEvent) {
    event.preventDefault();

    try {
      setError(null);
      setSavingPublicBookingSettings(true);
      await api.put('/public-booking-settings', {
        ...publicBookingSettingsForm,
        defaultSucursalId: publicBookingSettingsForm.defaultSucursalId || null,
      });
    } catch (saveError) {
      setError(humanizeApiError(saveError, { fallback: 'No pudimos guardar la configuración de reservas públicas.' }));
    } finally {
      setSavingPublicBookingSettings(false);
    }
  }

  async function handleApprovePublicBookingRequest(requestId: string, forceOverlap = false) {
    try {
      setError(null);
      setProcessingPublicBookingRequestId(requestId);
      await api.post(`/public-booking-requests/${requestId}/approve`, { forceOverlap });
      setPublicBookingRequests((current) => current.filter((item) => item.id !== requestId));
    } catch (approveError) {
      setError(humanizeApiError(approveError, { fallback: 'No pudimos aprobar la solicitud pública.' }));
    } finally {
      setProcessingPublicBookingRequestId(null);
    }
  }

  async function handleRejectPublicBookingRequest(requestId: string) {
    try {
      setError(null);
      setProcessingPublicBookingRequestId(requestId);
      await api.post(`/public-booking-requests/${requestId}/reject`, { rejectionReason: null });
      setPublicBookingRequests((current) => current.filter((item) => item.id !== requestId));
    } catch (rejectError) {
      setError(humanizeApiError(rejectError, { fallback: 'No pudimos rechazar la solicitud pública.' }));
    } finally {
      setProcessingPublicBookingRequestId(null);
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

  async function handleUploadBannerImage(file: File | null, previewUrl: string | null) {
    if (!file) {
      return;
    }

    try {
      setError(null);
      setSavingBannerImage(true);
      setBannerPreviewUrl(previewUrl);
      const formData = new FormData();
      formData.append('photo', file);
      const response = await api.post('/landing-config/banner-image', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });

      setLandingForm((current) => ({
        ...current,
        landingBannerImageUrl: response.data.imageUrl ?? current.landingBannerImageUrl,
      }));
      setBannerPreviewUrl(null);
    } catch (uploadError) {
      setError(humanizeApiError(uploadError, { fallback: 'No pudimos subir la imagen principal de la landing.' }));
    } finally {
      setSavingBannerImage(false);
    }
  }

  async function handleRemoveBannerImage() {
    try {
      setError(null);
      setSavingBannerImage(true);
      await api.delete('/landing-config/banner-image');
      setLandingForm((current) => ({
        ...current,
        landingBannerImageUrl: '',
      }));
      setBannerPreviewUrl(null);
    } catch (removeError) {
      setError(humanizeApiError(removeError, { fallback: 'No pudimos quitar la imagen principal de la landing.' }));
    } finally {
      setSavingBannerImage(false);
    }
  }

  async function handleUploadGalleryImage(index: number, file: File | null, previewUrl: string | null) {
    if (!file) {
      return;
    }

    try {
      setError(null);
      setSavingGalleryImageIndex(index);
      setGalleryPreviewUrls((current) => current.map((item, currentIndex) => currentIndex === index ? (previewUrl ?? '') : item));
      const formData = new FormData();
      formData.append('photo', file);
      const response = await api.post(`/landing-config/gallery/${index}/image`, formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });

      setLandingForm((current) => ({
        ...current,
        galleryItems: current.galleryItems.map((galleryItem, galleryIndex) => galleryIndex === index ? {
          ...galleryItem,
          imageUrl: response.data.imageUrl ?? galleryItem.imageUrl,
        } : galleryItem),
      }));
      setGalleryPreviewUrls((current) => current.map((item, currentIndex) => currentIndex === index ? '' : item));
    } catch (uploadError) {
      setError(humanizeApiError(uploadError, { fallback: `No pudimos subir la imagen de la pieza ${index + 1}.` }));
    } finally {
      setSavingGalleryImageIndex(null);
    }
  }

  async function handleRemoveGalleryImage(index: number) {
    try {
      setError(null);
      setSavingGalleryImageIndex(index);
      await api.delete(`/landing-config/gallery/${index}/image`);
      setLandingForm((current) => ({
        ...current,
        galleryItems: current.galleryItems.map((galleryItem, galleryIndex) => galleryIndex === index ? {
          ...galleryItem,
          imageUrl: '',
        } : galleryItem),
      }));
      setGalleryPreviewUrls((current) => current.map((item, currentIndex) => currentIndex === index ? '' : item));
    } catch (removeError) {
      setError(humanizeApiError(removeError, { fallback: `No pudimos quitar la imagen de la pieza ${index + 1}.` }));
    } finally {
      setSavingGalleryImageIndex(null);
    }
  }

  const planAction = paymentActionPath
    ? { type: 'internal' as const, to: paymentActionPath, label: t('settingsPage.reviewPaymentAction') }
    : account?.subscription?.checkoutUrl
      ? { type: 'external' as const, to: account.subscription.checkoutUrl, label: t('settingsPage.openCheckoutAction') }
      : null;

  return (
    <div className="space-y-6">
      <div>
        <p className="text-sm uppercase tracking-[0.2em] text-copper">{isSecurityOnlyConfigurationMode ? 'Superadmin' : 'Tenant'}</p>
        <h1 className="font-display text-4xl">{isSecurityOnlyConfigurationMode ? t('settingsPage.tabs.security') : t('settingsPage.title')}</h1>
        {isSecurityOnlyConfigurationMode ? (
          <p className="mt-2 text-sm text-stone-600">Configuración de acceso del usuario técnico actual. En modo Superadmin no se muestran secciones operativas de tenant.</p>
        ) : null}
        {!isSecurityOnlyConfigurationMode && !activeBarberiaId && (skipped || completed) ? (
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
              className={`rounded-2xl px-4 py-3 text-sm font-semibold ${visibleSection === tab.id ? 'bg-ink text-white' : 'border border-stone-300 text-stone-700'}`}
              onClick={() => navigateToSection(tab.id)}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {visibleSection === 'plan' && canViewPlan ? (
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
            <div className="rounded-2xl border border-stone-100 bg-stone-50 px-4 py-4">
              <p className="text-xs font-semibold uppercase tracking-[0.2em] text-stone-500">{t('settingsPage.pendingPlanLabel')}</p>
              <p className="mt-2 text-lg font-semibold text-ink">{pendingPlanLabelKey ? t(pendingPlanLabelKey) : t('settingsPage.notAvailable')}</p>
            </div>
            <div className="rounded-2xl border border-stone-100 bg-stone-50 px-4 py-4">
              <p className="text-xs font-semibold uppercase tracking-[0.2em] text-stone-500">{t('settingsPage.changeStatusLabel')}</p>
              <p className="mt-2 text-lg font-semibold text-ink">{account?.subscription?.changeStatus ?? t('settingsPage.notAvailable')}</p>
            </div>
            <div className="rounded-2xl border border-stone-100 bg-stone-50 px-4 py-4">
              <p className="text-xs font-semibold uppercase tracking-[0.2em] text-stone-500">{t('settingsPage.changeEffectiveAtLabel')}</p>
              <p className="mt-2 text-lg font-semibold text-ink">{formatDate(account?.subscription?.changeEffectiveAt, locale) ?? t('settingsPage.notAvailable')}</p>
            </div>
          </div>

          <div className="mt-4 grid gap-4 lg:grid-cols-2">
            <div className="rounded-2xl border border-stone-100 bg-white px-4 py-4 text-sm text-stone-700">
              <p><strong>{t('settingsPage.providerLabel')}:</strong> {account?.subscription?.provider ?? t('settingsPage.notConfigured')}</p>
              <p className="mt-2"><strong>{t('settingsPage.checkoutLabel')}:</strong> {account?.subscription?.checkoutUrl ?? t('settingsPage.notAvailable')}</p>
              {planActionMessage ? <p className="mt-3 rounded-2xl border border-emerald-200 bg-emerald-50 px-3 py-3 text-emerald-800">{planActionMessage}</p> : null}
              {account?.subscription?.changeStatus === 'UPGRADE_PENDING' ? <p className="mt-3 text-amber-700">{t('settingsPage.planMessages.upgradePending')}</p> : null}
              {account?.subscription?.changeStatus === 'DOWNGRADE_SCHEDULED' ? <p className="mt-3 text-amber-700">{t('settingsPage.planMessages.downgradeScheduled')}</p> : null}
              {account?.subscription?.changeStatus === 'CANCELLATION_SCHEDULED' ? <p className="mt-3 text-amber-700">{t('settingsPage.planMessages.cancellationScheduled')}</p> : null}
            </div>
            <div className="rounded-2xl border border-dashed border-stone-200 bg-stone-50 px-4 py-4 text-sm text-stone-600">
              <p className="font-semibold text-ink">{t('settingsPage.planManagementTitle')}</p>
              <p className="mt-2">{t('settingsPage.planManagementDescription')}</p>
              {canManagePlan ? (
                <div className="mt-4 flex flex-wrap gap-3">
                  {account?.plan === 'INITIAL' ? (
                    <>
                      <button type="button" className="rounded-2xl bg-ink px-4 py-3 font-semibold text-white disabled:opacity-60" disabled={processingPlanAction !== null} onClick={() => void handlePlanChange('PROFESSIONAL')}>
                        {processingPlanAction === 'change:PROFESSIONAL' ? t('common.status.saving') : t('settingsPage.actions.upgradeToProfessional')}
                      </button>
                      <button type="button" className="rounded-2xl border border-stone-300 px-4 py-3 font-semibold text-stone-700 disabled:opacity-60" disabled={processingPlanAction !== null} onClick={() => void handlePlanChange('MULTI_BRANCH')}>
                        {processingPlanAction === 'change:MULTI_BRANCH' ? t('common.status.saving') : t('settingsPage.actions.upgradeToMultiBranch')}
                      </button>
                    </>
                  ) : null}
                  {account?.plan === 'PROFESSIONAL' ? (
                    <>
                      <button type="button" className="rounded-2xl bg-ink px-4 py-3 font-semibold text-white disabled:opacity-60" disabled={processingPlanAction !== null} onClick={() => void handlePlanChange('MULTI_BRANCH')}>
                        {processingPlanAction === 'change:MULTI_BRANCH' ? t('common.status.saving') : t('settingsPage.actions.upgradeToMultiBranch')}
                      </button>
                      <button type="button" className="rounded-2xl border border-stone-300 px-4 py-3 font-semibold text-stone-700 disabled:opacity-60" disabled={processingPlanAction !== null} onClick={() => void handlePlanChange('INITIAL')}>
                        {processingPlanAction === 'change:INITIAL' ? t('common.status.saving') : t('settingsPage.actions.downgradeToInitial')}
                      </button>
                    </>
                  ) : null}
                  {account?.plan === 'MULTI_BRANCH' ? (
                    <>
                      <button type="button" className="rounded-2xl border border-stone-300 px-4 py-3 font-semibold text-stone-700 disabled:opacity-60" disabled={processingPlanAction !== null} onClick={() => void handlePlanChange('PROFESSIONAL')}>
                        {processingPlanAction === 'change:PROFESSIONAL' ? t('common.status.saving') : t('settingsPage.actions.downgradeToProfessional')}
                      </button>
                      <button type="button" className="rounded-2xl border border-stone-300 px-4 py-3 font-semibold text-stone-700 disabled:opacity-60" disabled={processingPlanAction !== null} onClick={() => void handlePlanChange('INITIAL')}>
                        {processingPlanAction === 'change:INITIAL' ? t('common.status.saving') : t('settingsPage.actions.downgradeToInitial')}
                      </button>
                    </>
                  ) : null}
                  {account?.plan !== 'INITIAL' && account?.subscription?.changeStatus !== 'CANCELLATION_SCHEDULED' ? (
                    <button type="button" className="rounded-2xl border border-red-200 px-4 py-3 font-semibold text-red-700 disabled:opacity-60" disabled={processingPlanAction !== null} onClick={() => void handleCancelSubscription()}>
                      {processingPlanAction === 'cancel' ? t('common.status.saving') : t('settingsPage.actions.cancelSubscription')}
                    </button>
                  ) : null}
                  {account?.subscription?.changeStatus === 'CANCELLATION_SCHEDULED' ? (
                    <button type="button" className="rounded-2xl border border-emerald-300 px-4 py-3 font-semibold text-emerald-800 disabled:opacity-60" disabled={processingPlanAction !== null} onClick={() => void handleReactivateSubscription()}>
                      {processingPlanAction === 'reactivate' ? t('common.status.saving') : t('settingsPage.actions.reactivateSubscription')}
                    </button>
                  ) : null}
                </div>
              ) : null}
            </div>
          </div>

          <div className="mt-6 rounded-2xl border border-stone-100 bg-stone-50 px-4 py-4">
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.2em] text-stone-500">{t('settingsPage.planHistory.title')}</p>
                <p className="mt-2 text-sm text-stone-600">{t('settingsPage.planHistory.description')}</p>
              </div>
            </div>
            {loadingPlanHistory ? <p className="mt-4 text-sm text-stone-500">{t('settingsPage.planHistory.loading')}</p> : null}
            {!loadingPlanHistory && planHistory.length === 0 ? <p className="mt-4 text-sm text-stone-500">{t('settingsPage.planHistory.empty')}</p> : null}
            {!loadingPlanHistory && planHistory.length > 0 ? (
              <div className="mt-4 overflow-x-auto">
                <table className="min-w-full text-left text-sm text-stone-700">
                  <thead>
                    <tr className="border-b border-stone-200 text-xs uppercase tracking-[0.18em] text-stone-500">
                      <th className="px-3 py-3 font-semibold">{t('settingsPage.planHistory.columns.type')}</th>
                      <th className="px-3 py-3 font-semibold">{t('settingsPage.planHistory.columns.fromPlan')}</th>
                      <th className="px-3 py-3 font-semibold">{t('settingsPage.planHistory.columns.toPlan')}</th>
                      <th className="px-3 py-3 font-semibold">{t('settingsPage.planHistory.columns.status')}</th>
                      <th className="px-3 py-3 font-semibold">{t('settingsPage.planHistory.columns.effectiveAt')}</th>
                      <th className="px-3 py-3 font-semibold">{t('settingsPage.planHistory.columns.note')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {planHistory.map((item) => {
                      const fromPlanLabelKey = getPlanLabelKey(item.fromPlan ?? null);
                      const toPlanLabelKey = getPlanLabelKey(item.toPlan ?? null);

                      return (
                        <tr key={item.id} className="border-b border-stone-100 last:border-b-0">
                          <td className="px-3 py-3 font-medium text-ink">{t(`settingsPage.planHistory.types.${item.type}`)}</td>
                          <td className="px-3 py-3">{fromPlanLabelKey ? t(fromPlanLabelKey) : t('settingsPage.notAvailable')}</td>
                          <td className="px-3 py-3">{toPlanLabelKey ? t(toPlanLabelKey) : t('settingsPage.notAvailable')}</td>
                          <td className="px-3 py-3">{item.status ? t(`settingsPage.planHistory.statuses.${item.status}`) : t('settingsPage.notAvailable')}</td>
                          <td className="px-3 py-3">{formatDate(item.effectiveAt ?? item.processedAt ?? item.createdAt, locale) ?? t('settingsPage.notAvailable')}</td>
                          <td className="px-3 py-3">{humanizePlanHistoryNote(item.note, t)}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ) : null}
          </div>
        </div>
      ) : null}

      {visibleSection === 'barberias' ? (
        <div className="space-y-6">
          <div className="rounded-3xl border border-stone-200 bg-white p-6 shadow-sm">
            <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
              <div>
                <p className="text-sm uppercase tracking-[0.18em] text-copper">Operación</p>
                <h2 className="font-display text-3xl text-ink">Sucursales</h2>
                <p className="mt-2 max-w-3xl text-sm text-stone-600">
                  {isSecurityOnlyConfigurationMode
                    ? 'Como Administrator podés cambiar la cuenta activa y entrar a la vista operativa de cada cuenta.'
                    : 'La barbería activa define los datos de cuenta. Desde esta sección el Owner administra el alta, edición y borrado lógico de sucursales.'}
                </p>
              </div>
              <div className="flex flex-col gap-3 sm:flex-row">
                <label className="flex items-center gap-3 rounded-2xl border border-stone-300 bg-white px-4 py-3 text-sm text-stone-700">
                  <input type="checkbox" checked={showDeletedSucursales} onChange={(event) => setShowDeletedSucursales(event.target.checked)} />
                  Ver eliminadas
                </label>
                {canManageSucursales ? (
                  <button type="button" className="rounded-2xl bg-ink px-4 py-3 text-sm font-semibold text-white" onClick={openCreateSucursalDialog}>
                    + Crear sucursal
                  </button>
                ) : null}
              </div>
            </div>

            <div className="mt-6 overflow-x-auto rounded-[1.75rem] border border-stone-200">
              <table className="min-w-full divide-y divide-stone-200 text-sm">
                <thead className="bg-stone-50 text-left text-xs uppercase tracking-[0.18em] text-stone-500">
                  <tr>
                    <th className="px-4 py-3">{t('settingsPage.table.name')}</th>
                    <th className="px-4 py-3">{t('settingsPage.table.address')}</th>
                    <th className="px-4 py-3">{t('settingsPage.table.phone')}</th>
                    <th className="px-4 py-3 text-right">{t('settingsPage.table.actions')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100 bg-white">
                  {loadingBarberias ? (
                    <tr>
                      <td colSpan={4} className="px-4 py-8 text-center text-stone-500">Cargando sucursales...</td>
                    </tr>
                  ) : visibleSucursales.length ? visibleSucursales.map((item) => {
                    const canEdit = canManageSucursales;

                    return (
                      <tr key={item.id}>
                        <td className="px-4 py-4 font-medium text-ink">
                          <div className="flex flex-col gap-1">
                            <div className="flex items-center gap-3">
                              <span>{item.nombre}</span>
                              {item.deleted ? <span className="inline-flex rounded-full bg-stone-200 px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.12em] text-stone-700">Eliminada</span> : null}
                            </div>
                            {item.deleted && item.deletedAt ? <span className="text-xs font-normal text-stone-500">Eliminada el {formatDate(item.deletedAt, locale)}</span> : null}
                          </div>
                        </td>
                        <td className="px-4 py-4 text-stone-600">{item.direccion || t('common.noAddress')}</td>
                        <td className="px-4 py-4 text-stone-600">{item.telefono || t('settingsPage.notAvailable')}</td>
                        <td className="px-4 py-4">
                          <div className="flex justify-end gap-2">
                            {canEdit && !item.deleted ? (
                              <button type="button" className="rounded-2xl border border-stone-300 px-3 py-2 text-xs font-semibold text-stone-700" onClick={() => openEditSucursalDialog(item)}>
                                Editar
                              </button>
                            ) : null}
                            {availableRoles.has('OWNER') || isSecurityOnlyConfigurationMode ? (
                              <button
                                type="button"
                                disabled={processingSucursalId === item.id}
                                className={`rounded-2xl px-3 py-2 text-xs font-semibold disabled:cursor-not-allowed disabled:opacity-50 ${item.deleted ? 'border border-emerald-200 text-emerald-700' : 'border border-red-200 text-red-700'}`}
                                onClick={() => setDeleteTarget(item)}
                              >
                                {item.deleted ? 'Restaurar' : 'Eliminar'}
                              </button>
                            ) : null}
                            {!canEdit ? <span className="px-3 py-2 text-xs text-stone-400">{t('settingsPage.noRowActions')}</span> : null}
                          </div>
                        </td>
                      </tr>
                    );
                  }) : (
                    <tr>
                      <td colSpan={4} className="px-4 py-8 text-center text-stone-500">{showDeletedSucursales ? 'No hay sucursales eliminadas para esta barbería.' : 'No hay sucursales visibles para esta barbería.'}</td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      ) : null}

      {visibleSection === 'landing' ? (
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
                <LandingGroup
                  eyebrow="Publicación"
                  title="Visibilidad y reservas"
                  description="Definí si la landing está publicada, cómo reserva el cliente y qué bloques se muestran públicamente."
                >
                  <label className="rounded-2xl border border-stone-200 bg-white px-4 py-4 text-sm text-stone-700 md:col-span-2">
                    <span className="flex items-center gap-3 font-medium text-ink">
                      <input type="checkbox" checked={landingForm.landingEnabled} onChange={(event) => setLandingForm((current) => ({ ...current, landingEnabled: event.target.checked }))} />
                      Publicar landing pública
                    </span>
                    <span className="mt-2 block text-stone-500">Cuando esta opción está activa, la landing queda visible en el slug configurado.</span>
                  </label>

                  <div className="rounded-2xl border border-stone-200 bg-white px-4 py-4 text-sm text-stone-700 md:col-span-2">
                    <span className="flex items-center gap-3 font-medium text-ink">
                      <input
                        type="checkbox"
                        checked={landingForm.bookingEnabled}
                        disabled={!canUsePublicBooking}
                        onChange={(event) => setLandingForm((current) => ({ ...current, bookingEnabled: event.target.checked }))}
                      />
                      Habilitar reserva pública
                    </span>
                    <span className="mt-2 block text-stone-500">
                      {canUsePublicBooking
                        ? 'Elegí si la landing deriva por WhatsApp, toma solicitudes manuales o confirma turnos automáticamente.'
                        : 'Tu plan actual no permite habilitar reservas públicas desde la landing.'}
                    </span>

                    {canUsePublicBooking ? (
                      <div className="mt-4 space-y-4">
                        <div className="grid gap-3 md:grid-cols-3">
                          <label className={`rounded-2xl border px-4 py-4 ${landingForm.bookingMode === 'CALENDAR_AUTO' ? 'border-ink bg-stone-50' : 'border-stone-200 bg-white'}`}>
                            <span className="flex items-start gap-3">
                              <input
                                type="radio"
                                name="bookingMode"
                                checked={landingForm.bookingMode === 'CALENDAR_AUTO'}
                                onChange={() => setLandingForm((current) => ({ ...current, bookingMode: 'CALENDAR_AUTO' }))}
                                disabled={!landingForm.bookingEnabled}
                              />
                              <span>
                                <span className="block font-medium text-ink">Calendar Auto</span>
                                <span className="mt-1 block text-sm text-stone-500">El cliente toma un hold, confirma datos y el turno real se crea automáticamente.</span>
                              </span>
                            </span>
                          </label>

                          <label className={`rounded-2xl border px-4 py-4 ${landingForm.bookingMode === 'CALENDAR_REQUEST' ? 'border-ink bg-stone-50' : 'border-stone-200 bg-white'}`}>
                            <span className="flex items-start gap-3">
                              <input
                                type="radio"
                                name="bookingMode"
                                checked={landingForm.bookingMode === 'CALENDAR_REQUEST'}
                                onChange={() => setLandingForm((current) => ({ ...current, bookingMode: 'CALENDAR_REQUEST' }))}
                                disabled={!landingForm.bookingEnabled}
                              />
                              <span>
                                <span className="block font-medium text-ink">Calendar Request</span>
                                <span className="mt-1 block text-sm text-stone-500">El público propone horario y el equipo lo aprueba desde el panel interno.</span>
                              </span>
                            </span>
                          </label>

                          <label className={`rounded-2xl border px-4 py-4 ${landingForm.bookingMode === 'WHATSAPP' ? 'border-ink bg-stone-50' : 'border-stone-200 bg-white'}`}>
                            <span className="flex items-start gap-3">
                              <input
                                type="radio"
                                name="bookingMode"
                                checked={landingForm.bookingMode === 'WHATSAPP'}
                                onChange={() => setLandingForm((current) => ({ ...current, bookingMode: 'WHATSAPP' }))}
                                disabled={!landingForm.bookingEnabled}
                              />
                              <span>
                                <span className="block font-medium text-ink">WhatsApp</span>
                                <span className="mt-1 block text-sm text-stone-500">El cliente elige profesional y servicios, ve el resumen y continúa la conversación por WhatsApp.</span>
                              </span>
                            </span>
                          </label>
                        </div>
                      </div>
                    ) : null}
                  </div>

                  <div className="md:col-span-2">
                    <p className="mb-3 text-sm font-medium text-ink">Secciones visibles</p>
                    <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
                      {[
                        ['showAboutSection', 'Mostrar Acerca Section'],
                        ['showPrices', 'Mostrar precios'],
                        ['showBarbers', 'Mostrar profesionales'],
                        ['showServices', 'Mostrar servicios'],
                        ['showGallery', 'Mostrar galería'],
                        ['showAddress', 'Mostrar dirección'],
                        ['showBookingButton', 'Mostrar botón de reserva'],
                        ['showWhatsappButton', 'Mostrar botón de WhatsApp'],
                      ].map(([field, label]) => (
                        <label key={field} className="rounded-2xl border border-stone-200 bg-white px-4 py-3 text-sm text-stone-700">
                          <span className="flex items-center gap-3 font-medium text-ink">
                            <input
                              type="checkbox"
                              checked={landingForm[field as keyof Pick<LandingConfigFormState, 'showAboutSection' | 'showPrices' | 'showBarbers' | 'showServices' | 'showGallery' | 'showAddress' | 'showBookingButton' | 'showWhatsappButton'>]}
                              onChange={(event) => setLandingForm((current) => ({ ...current, [field]: event.target.checked }))}
                            />
                            {label}
                          </span>
                        </label>
                      ))}
                    </div>
                  </div>

                  {landingForm.bookingEnabled && landingForm.bookingMode === 'WHATSAPP' ? (
                    <>
                      <label className="text-sm text-stone-700 md:col-span-2">
                        <span className="mb-2 block font-medium">WhatsApp para reservas</span>
                        <input
                          className="w-full rounded-2xl border border-stone-300 px-4 py-3"
                          placeholder="5491155554444"
                          value={landingForm.bookingWhatsapp}
                          onChange={(event) => setLandingForm((current) => ({ ...current, bookingWhatsapp: event.target.value }))}
                        />
                        <span className="mt-2 block text-stone-500">Usá formato internacional sin `00`. Ejemplo: 5491155554444.</span>
                        {landingForm.bookingWhatsapp && !normalizeWhatsappPhone(landingForm.bookingWhatsapp) ? <span className="mt-2 block text-red-700">Ingresá un WhatsApp válido en formato internacional.</span> : null}
                      </label>

                      <label className="text-sm text-stone-700 md:col-span-2">
                        <span className="mb-2 block font-medium">Texto inicial opcional para WhatsApp</span>
                        <textarea
                          className="min-h-[120px] w-full rounded-2xl border border-stone-300 px-4 py-3"
                          value={landingForm.bookingWhatsappText}
                          onChange={(event) => setLandingForm((current) => ({ ...current, bookingWhatsappText: event.target.value }))}
                          placeholder="Hola, quiero coordinar un turno desde la landing."
                        />
                        <span className="mt-2 block text-stone-500">Se antepone al resumen automático con profesional, servicios, duración, total y Sucursal.</span>
                      </label>
                    </>
                  ) : null}
                </LandingGroup>

                <LandingGroup
                  eyebrow="Hero"
                  title="Marca principal"
                  description="Ordená el bloque superior: URL pública, color, textos y la imagen principal del hero."
                >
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
                  <div className="md:col-span-2">
                    <ImageUploadCard
                      title="Imagen principal"
                      helperText="JPG, PNG o WEBP. Máximo 2 MB. El recorte se optimiza para un hero horizontal de landing."
                      preview={landingForm.landingBannerImageUrl || bannerPreviewUrl ? (
                        <div className="overflow-hidden rounded-[1.5rem] border border-stone-200 bg-stone-100">
                          <img
                            src={bannerPreviewUrl || resolveAssetUrl(landingForm.landingBannerImageUrl) || landingForm.landingBannerImageUrl || undefined}
                            alt={landingForm.landingTitle || 'Imagen principal de la landing'}
                            className="h-72 w-full object-cover"
                          />
                        </div>
                      ) : (
                        <div className="grid h-72 place-items-center rounded-[1.5rem] border border-dashed border-stone-300 bg-white text-sm text-stone-500">
                          Subí la imagen principal del hero
                        </div>
                      )}
                      currentImageUrl={landingForm.landingBannerImageUrl}
                      previewUrl={bannerPreviewUrl}
                      onImageChange={(file, previewUrl) => {
                        void handleUploadBannerImage(file, previewUrl);
                      }}
                      onRemove={() => {
                        void handleRemoveBannerImage();
                      }}
                      disabled={savingLanding || savingBannerImage}
                      aspect={16 / 9}
                      cropShape="rect"
                      cropTitle="Ajustá la imagen principal"
                      cropDescription="Priorizá el plano horizontal que va detrás del título principal. Buscá aire lateral y foco en el look o ambiente."
                      fileNameBase="landing-banner"
                    />
                  </div>
                </LandingGroup>

                <LandingGroup
                  eyebrow="Acerca"
                  title="Relato comercial"
                  description="Editá el bloque narrativo de la landing: bajada principal y las tres tarjetas que refuerzan marca, equipo y turnos."
                >
                  <label className="text-sm text-stone-700 md:col-span-2">
                    <span className="mb-2 block font-medium">Acerca: encabezado</span>
                    <input className="w-full rounded-2xl border border-stone-300 px-4 py-3" value={landingForm.landingAboutEyebrow} onChange={(event) => setLandingForm((current) => ({ ...current, landingAboutEyebrow: event.target.value }))} />
                  </label>
                  <label className="text-sm text-stone-700 md:col-span-2">
                    <span className="mb-2 block font-medium">Acerca: título</span>
                    <input className="w-full rounded-2xl border border-stone-300 px-4 py-3" value={landingForm.landingAboutTitle} onChange={(event) => setLandingForm((current) => ({ ...current, landingAboutTitle: event.target.value }))} />
                  </label>
                  <label className="text-sm text-stone-700 md:col-span-2">
                    <span className="mb-2 block font-medium">Acerca</span>
                    <textarea className="min-h-[160px] w-full rounded-2xl border border-stone-300 px-4 py-3" value={landingForm.landingAboutText} onChange={(event) => setLandingForm((current) => ({ ...current, landingAboutText: event.target.value }))} />
                  </label>
                  <label className="text-sm text-stone-700">
                    <span className="mb-2 block font-medium">Acerca Marca</span>
                    <textarea className="min-h-[110px] w-full rounded-2xl border border-stone-300 px-4 py-3" value={landingForm.landingAboutMarca} onChange={(event) => setLandingForm((current) => ({ ...current, landingAboutMarca: event.target.value }))} />
                  </label>
                  <label className="text-sm text-stone-700">
                    <span className="mb-2 block font-medium">Acerca Equipo</span>
                    <textarea className="min-h-[110px] w-full rounded-2xl border border-stone-300 px-4 py-3" value={landingForm.landingAboutEquipo} onChange={(event) => setLandingForm((current) => ({ ...current, landingAboutEquipo: event.target.value }))} />
                  </label>
                  <label className="text-sm text-stone-700 md:col-span-2">
                    <span className="mb-2 block font-medium">Acerca Turnos</span>
                    <textarea className="min-h-[110px] w-full rounded-2xl border border-stone-300 px-4 py-3" value={landingForm.landingAboutTurnos} onChange={(event) => setLandingForm((current) => ({ ...current, landingAboutTurnos: event.target.value }))} />
                  </label>
                </LandingGroup>

                <LandingGroup
                  eyebrow="Galería"
                  title="Piezas editoriales"
                  description="Cargá hasta tres imágenes grandes con título y texto corto para la grilla comercial de la landing."
                >
                  <div className="md:col-span-2">
                    <p className="text-xs uppercase tracking-[0.18em] text-stone-500">Formato recomendado: fotos verticales o retratos de campaña</p>
                    <div className="mt-4 grid gap-4 xl:grid-cols-3">
                      {landingForm.galleryItems.map((item, index) => (
                        <div key={`gallery-item-${index}`} className="rounded-[1.5rem] border border-stone-200 bg-white p-4">
                          <p className="text-xs uppercase tracking-[0.18em] text-copper">Pieza {index + 1}</p>
                          <div className="mt-4 space-y-3">
                            <ImageUploadCard
                              title="Imagen de campaña"
                              helperText="JPG, PNG o WEBP. Máximo 2 MB. El recorte se optimiza para una pieza editorial vertical."
                              preview={item.imageUrl || galleryPreviewUrls[index] ? (
                                <div className="overflow-hidden rounded-[1.25rem] border border-stone-200 bg-stone-100">
                                  <img
                                    src={galleryPreviewUrls[index] || resolveAssetUrl(item.imageUrl) || item.imageUrl || undefined}
                                    alt={item.title || `Pieza ${index + 1}`}
                                    className="h-72 w-full object-cover"
                                  />
                                </div>
                              ) : (
                                <div className="grid h-72 place-items-center rounded-[1.25rem] border border-dashed border-stone-300 bg-stone-50 text-sm text-stone-500">
                                  Subí una imagen vertical para la galería
                                </div>
                              )}
                              currentImageUrl={item.imageUrl}
                              previewUrl={galleryPreviewUrls[index] || null}
                              onImageChange={(file, previewUrl) => {
                                void handleUploadGalleryImage(index, file, previewUrl);
                              }}
                              onRemove={() => {
                                void handleRemoveGalleryImage(index);
                              }}
                              disabled={savingLanding || savingGalleryImageIndex === index}
                              aspect={4 / 5}
                              cropShape="rect"
                              cropTitle="Ajustá la pieza editorial"
                              cropDescription="Priorizá el encuadre vertical de la modelo, el peinado o el look. Esta pieza sale grande en la landing pública."
                              fileNameBase={`landing-gallery-${index + 1}`}
                            />
                            <label className="block text-sm text-stone-700">
                              <span className="mb-2 block font-medium">Título</span>
                              <input
                                className="w-full rounded-2xl border border-stone-300 px-4 py-3"
                                value={item.title}
                                maxLength={80}
                                onChange={(event) => setLandingForm((current) => ({
                                  ...current,
                                  galleryItems: current.galleryItems.map((galleryItem, galleryIndex) => galleryIndex === index ? {
                                    ...galleryItem,
                                    title: event.target.value,
                                  } : galleryItem),
                                }))}
                              />
                            </label>
                            <label className="block text-sm text-stone-700">
                              <span className="mb-2 block font-medium">Texto corto</span>
                              <textarea
                                className="min-h-[110px] w-full rounded-2xl border border-stone-300 px-4 py-3"
                                value={item.subtitle}
                                maxLength={180}
                                onChange={(event) => setLandingForm((current) => ({
                                  ...current,
                                  galleryItems: current.galleryItems.map((galleryItem, galleryIndex) => galleryIndex === index ? {
                                    ...galleryItem,
                                    subtitle: event.target.value,
                                  } : galleryItem),
                                }))}
                              />
                            </label>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </LandingGroup>

                <LandingGroup
                  eyebrow="Contacto"
                  title="Datos públicos y redes"
                  description="Completá los canales visibles en la landing. El WhatsApp de reservas se define arriba cuando el modo es WhatsApp."
                >
                  <label className="text-sm text-stone-700">
                    <span className="mb-2 block font-medium">WhatsApp institucional</span>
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
                  <div className="hidden md:block" />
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
                </LandingGroup>
              </div>

              <div className="mt-6 flex justify-end">
                <button type="submit" disabled={savingLanding || !landingSlugValidation.ok} className="rounded-2xl bg-ink px-5 py-3 text-sm font-semibold text-white disabled:opacity-60">
                  {savingLanding ? 'Guardando...' : 'Guardar landing'}
                </button>
              </div>
            </form>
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

      {visibleSection === 'appointments' ? (
        <form onSubmit={handleSaveAppointmentSettings} className="rounded-3xl border border-stone-200 bg-white p-6 shadow-sm">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
            <div>
              <p className="text-sm uppercase tracking-[0.18em] text-copper">Turnos y agenda</p>
              <h2 className="font-display text-3xl text-ink">Política de agenda interna</h2>
              <p className="mt-2 max-w-3xl text-sm text-stone-600">Definí cómo se comporta la agenda administrativa frente a superposiciones y qué cadencia base usa la grilla.</p>
            </div>
          </div>

          <div className="mt-6 grid gap-4 md:grid-cols-2">
            <div className="rounded-2xl border border-stone-200 bg-stone-50 p-4 md:col-span-2">
              <p className="text-sm font-medium text-ink">Política de solapamiento</p>
              <div className="mt-4 grid gap-3 md:grid-cols-3">
                {[
                  ['BLOCK', 'Bloquear', 'No permite guardar turnos superpuestos.'],
                  ['WARN', 'Advertir', 'Muestra conflicto y deja forzar el guardado.'],
                  ['ALLOW', 'Permitir', 'Guarda turnos superpuestos sin confirmación extra.'],
                ].map(([value, title, description]) => (
                  <label key={value} className={`rounded-2xl border px-4 py-4 ${appointmentSettingsForm.appointmentOverlapPolicy === value ? 'border-ink bg-white' : 'border-stone-200 bg-white/70'}`}>
                    <span className="flex items-start gap-3">
                      <input type="radio" name="appointmentOverlapPolicy" checked={appointmentSettingsForm.appointmentOverlapPolicy === value} onChange={() => setAppointmentSettingsForm((current) => ({ ...current, appointmentOverlapPolicy: value as AppointmentSettingsFormState['appointmentOverlapPolicy'] }))} />
                      <span>
                        <span className="block font-medium text-ink">{title}</span>
                        <span className="mt-1 block text-sm text-stone-500">{description}</span>
                      </span>
                    </span>
                  </label>
                ))}
              </div>
            </div>

            <label className="text-sm text-stone-700">
              <span className="mb-2 block font-medium">Intervalo base de la grilla</span>
              <select className="w-full rounded-2xl border border-stone-300 px-4 py-3" value={appointmentSettingsForm.appointmentGridIntervalMinutes} onChange={(event) => setAppointmentSettingsForm((current) => ({ ...current, appointmentGridIntervalMinutes: Number(event.target.value) as 15 | 30 }))}>
                <option value={15}>15 minutos</option>
                <option value={30}>30 minutos</option>
              </select>
            </label>

            <label className="text-sm text-stone-700">
              <span className="mb-2 block font-medium">Estado por defecto del turno</span>
              <select className="w-full rounded-2xl border border-stone-300 px-4 py-3" value={appointmentSettingsForm.appointmentDefaultStatus} onChange={(event) => setAppointmentSettingsForm((current) => ({ ...current, appointmentDefaultStatus: event.target.value as AppointmentSettingsFormState['appointmentDefaultStatus'] }))}>
                {['PENDIENTE', 'CONFIRMADO', 'EN_ATENCION', 'ATENDIDO', 'BLOQUEADO'].map((value) => <option key={value} value={value}>{value}</option>)}
              </select>
            </label>

            <label className="rounded-2xl border border-stone-200 bg-stone-50 px-4 py-4 text-sm text-stone-700 md:col-span-2">
              <span className="flex items-center gap-3 font-medium text-ink">
                <input type="checkbox" checked={appointmentSettingsForm.createDraftSaleFromAppointment} onChange={(event) => setAppointmentSettingsForm((current) => ({ ...current, createDraftSaleFromAppointment: event.target.checked }))} />
                Crear venta borrador al generar turnos internos
              </span>
            </label>
          </div>

          <div className="mt-6 flex justify-end">
            <button type="submit" disabled={savingAppointmentSettings} className="rounded-2xl bg-ink px-5 py-3 text-sm font-semibold text-white disabled:opacity-60">
              {savingAppointmentSettings ? 'Guardando...' : 'Guardar agenda'}
            </button>
          </div>
        </form>
      ) : null}

      {visibleSection === 'public-booking' ? (
        canUsePublicBooking ? (
          <div className="space-y-6">
            <form onSubmit={handleSavePublicBookingSettings} className="rounded-3xl border border-stone-200 bg-white p-6 shadow-sm">
              <div>
                <p className="text-sm uppercase tracking-[0.18em] text-copper">Reservas públicas</p>
                <h2 className="font-display text-3xl text-ink">Reglas operativas para la landing</h2>
                <p className="mt-2 max-w-3xl text-sm text-stone-600">Definí cómo se comportan los holds, qué datos pide el formulario público y cómo se resuelven las solicitudes manuales.</p>
              </div>

              <div className="mt-6 grid gap-4 md:grid-cols-2 xl:grid-cols-3">
                <label className="text-sm text-stone-700">
                  <span className="mb-2 block font-medium">Duración del hold</span>
                  <input type="number" min={5} max={30} className="w-full rounded-2xl border border-stone-300 px-4 py-3" value={publicBookingSettingsForm.publicBookingHoldMinutes} onChange={(event) => setPublicBookingSettingsForm((current) => ({ ...current, publicBookingHoldMinutes: Number(event.target.value) }))} />
                </label>
                <label className="text-sm text-stone-700">
                  <span className="mb-2 block font-medium">Estado inicial del turno público</span>
                  <select className="w-full rounded-2xl border border-stone-300 px-4 py-3" value={publicBookingSettingsForm.publicBookingDefaultAppointmentStatus} onChange={(event) => setPublicBookingSettingsForm((current) => ({ ...current, publicBookingDefaultAppointmentStatus: event.target.value as PublicBookingSettingsFormState['publicBookingDefaultAppointmentStatus'] }))}>
                    {['PENDIENTE', 'CONFIRMADO', 'BLOQUEADO'].map((value) => <option key={value} value={value}>{value}</option>)}
                  </select>
                </label>
                <label className="text-sm text-stone-700">
                  <span className="mb-2 block font-medium">Modo de sucursal</span>
                  <select className="w-full rounded-2xl border border-stone-300 px-4 py-3" value={publicBookingSettingsForm.publicBookingBranchMode} onChange={(event) => setPublicBookingSettingsForm((current) => ({ ...current, publicBookingBranchMode: event.target.value as PublicBookingSettingsFormState['publicBookingBranchMode'] }))}>
                    <option value="CHOOSE_BRANCH">El público elige sucursal</option>
                    <option value="DEFAULT_BRANCH">Usar sucursal por defecto</option>
                    <option value="AUTO_BY_AVAILABILITY">Resolver por disponibilidad</option>
                  </select>
                </label>
                <label className="text-sm text-stone-700 md:col-span-2 xl:col-span-1">
                  <span className="mb-2 block font-medium">Sucursal por defecto</span>
                  <select className="w-full rounded-2xl border border-stone-300 px-4 py-3" value={publicBookingSettingsForm.defaultSucursalId} onChange={(event) => setPublicBookingSettingsForm((current) => ({ ...current, defaultSucursalId: event.target.value }))}>
                    <option value="">Sin forzar</option>
                    {landingBranches.map((branch) => <option key={branch.id} value={branch.id}>{branch.name}</option>)}
                  </select>
                </label>
              </div>

              <div className="mt-4 grid gap-3 md:grid-cols-2 xl:grid-cols-3">
                {[
                  ['publicBookingCreateDraftSale', 'Crear venta borrador al confirmar reserva pública'],
                  ['publicBookingAllowChooseBranch', 'Permitir elegir sucursal'],
                  ['publicBookingAllowChooseBarber', 'Permitir elegir profesional'],
                  ['publicBookingAllowAnyBarber', 'Permitir cualquier profesional disponible'],
                  ['publicRequestBlocksSlot', 'Hacer que solicitudes pendientes bloqueen slots'],
                  ['publicBookingRequirePhone', 'Exigir teléfono'],
                  ['publicBookingRequireEmail', 'Exigir email'],
                  ['publicBookingRequireTransactionalConsent', 'Exigir consentimiento transaccional'],
                  ['publicBookingAskMarketingConsent', 'Pedir consentimiento comercial'],
                ].map(([field, label]) => (
                  <label key={field} className="rounded-2xl border border-stone-200 bg-stone-50 px-4 py-3 text-sm text-stone-700">
                    <span className="flex items-center gap-3 font-medium text-ink">
                      <input type="checkbox" checked={publicBookingSettingsForm[field as keyof Omit<PublicBookingSettingsFormState, 'publicBookingHoldMinutes' | 'publicBookingDefaultAppointmentStatus' | 'publicBookingBranchMode' | 'defaultSucursalId'>] as boolean} onChange={(event) => setPublicBookingSettingsForm((current) => ({ ...current, [field]: event.target.checked }))} />
                      {label}
                    </span>
                  </label>
                ))}
              </div>

              <div className="mt-6 flex justify-end">
                <button type="submit" disabled={savingPublicBookingSettings} className="rounded-2xl bg-ink px-5 py-3 text-sm font-semibold text-white disabled:opacity-60">
                  {savingPublicBookingSettings ? 'Guardando...' : 'Guardar reglas públicas'}
                </button>
              </div>
            </form>

            <div className="rounded-3xl border border-stone-200 bg-white p-6 shadow-sm">
              <p className="text-sm uppercase tracking-[0.18em] text-copper">Solicitudes pendientes</p>
              <h2 className="font-display text-3xl text-ink">Bandeja de aprobación manual</h2>
              <div className="mt-6 space-y-4">
                {publicBookingRequests.length === 0 ? <p className="text-sm text-stone-500">No hay solicitudes públicas pendientes.</p> : publicBookingRequests.map((item) => (
                  <article key={item.id} className="rounded-[1.75rem] border border-stone-200 bg-stone-50 p-5">
                    <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                      <div>
                        <p className="text-xs uppercase tracking-[0.18em] text-copper">{item.sucursal.nombre}</p>
                        <h3 className="mt-2 text-xl font-semibold text-ink">{item.customerName}</h3>
                        <p className="mt-1 text-sm text-stone-600">{new Date(item.requestedStartsAt).toLocaleString('es-AR')} · {item.service.nombre} · {item.barber ? `${item.barber.nombre} ${item.barber.apellido}` : 'Sin profesional fijo'}</p>
                        <p className="mt-1 text-sm text-stone-500">{item.customerPhone}{item.customerEmail ? ` · ${item.customerEmail}` : ''}</p>
                        {item.message ? <p className="mt-3 text-sm leading-7 text-stone-600">{item.message}</p> : null}
                      </div>
                      <div className="flex flex-wrap gap-2">
                        <button type="button" disabled={processingPublicBookingRequestId === item.id} className="rounded-2xl border border-stone-300 px-4 py-3 text-sm font-semibold text-stone-700 disabled:opacity-60" onClick={() => void handleRejectPublicBookingRequest(item.id)}>Rechazar</button>
                        <button type="button" disabled={processingPublicBookingRequestId === item.id} className="rounded-2xl bg-ink px-4 py-3 text-sm font-semibold text-white disabled:opacity-60" onClick={() => void handleApprovePublicBookingRequest(item.id)}>Aprobar</button>
                      </div>
                    </div>
                  </article>
                ))}
              </div>
            </div>
          </div>
        ) : (
          <UpgradePlanCard
            eyebrow="Reservas públicas"
            title="Tu plan actual no habilita la gestión de reservas públicas"
            description="Actualizá el plan para configurar modos públicos, holds, solicitudes manuales y reglas operativas desde la landing."
            ctaLabel="Ver plan y estado"
            ctaTo="/app/configuracion/plan/estado"
          />
        )
      ) : null}

      {visibleSection === 'preferences' ? (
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

      {visibleSection === 'security' ? (
        <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr),320px]">
          <div className="rounded-3xl border border-stone-200 bg-white p-6 shadow-sm">
            <p className="text-sm uppercase tracking-[0.18em] text-copper">{t('settingsPage.security.eyebrow')}</p>
            <h2 className="font-display text-3xl text-ink">{t('settingsPage.security.title')}</h2>
            <p className="mt-2 text-sm text-stone-600">{t('settingsPage.security.description')}</p>

            <div className="mt-6 grid gap-4 md:grid-cols-2">
              <div className="rounded-2xl border border-stone-200 bg-stone-50 px-4 py-4">
                <p className="text-xs font-semibold uppercase tracking-[0.2em] text-stone-500">{t('settingsPage.security.emailLabel')}</p>
                <p className="mt-2 text-lg font-semibold text-ink">{securityStatus?.email ?? user?.email ?? t('settingsPage.notAvailable')}</p>
              </div>
              <div className="rounded-2xl border border-stone-200 bg-stone-50 px-4 py-4">
                <p className="text-xs font-semibold uppercase tracking-[0.2em] text-stone-500">{t('settingsPage.security.statusLabel')}</p>
                <p className={`mt-2 inline-flex rounded-full px-3 py-1 text-sm font-semibold ${securityStatus?.emailVerified ?? user?.emailVerified ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'}`}>
                  {securityStatus?.emailVerified ?? user?.emailVerified ? t('settingsPage.security.verifiedBadge') : t('settingsPage.security.unverifiedBadge')}
                </p>
                {(securityStatus?.emailVerifiedAt ?? user?.emailVerifiedAt) ? <p className="mt-2 text-sm text-stone-600">{t('settingsPage.security.verifiedAtLabel')}: {formatDate(securityStatus?.emailVerifiedAt ?? user?.emailVerifiedAt, locale) ?? securityStatus?.emailVerifiedAt ?? user?.emailVerifiedAt}</p> : null}
              </div>
            </div>

            <div className="mt-6 rounded-[1.75rem] border border-dashed border-stone-200 bg-stone-50 p-5 text-sm text-stone-700">
              <p className="font-semibold text-ink">{t('settingsPage.security.validationTitle')}</p>
              <p className="mt-2">{securityStatus?.emailVerified ?? user?.emailVerified ? t('settingsPage.security.validationVerifiedDescription') : t('settingsPage.security.validationPendingDescription')}</p>
              {!(securityStatus?.emailVerified ?? user?.emailVerified) ? (
                <button type="button" disabled={sendingVerification} className="mt-4 rounded-2xl bg-ink px-4 py-3 text-sm font-semibold text-white disabled:opacity-60" onClick={() => void handleSendVerificationEmail()}>
                  {sendingVerification ? t('common.status.saving') : t('settingsPage.security.sendVerificationAction')}
                </button>
              ) : null}
              {verificationMessage ? <p className="mt-3 text-sm text-emerald-700">{verificationMessage}</p> : null}
            </div>

            <div className="mt-6 rounded-[1.75rem] border border-stone-200 bg-stone-50 p-5 text-sm text-stone-700">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <p className="font-semibold text-ink">Segundo factor</p>
                  <p className="mt-2">
                    {loadingSecurity
                      ? 'Cargando configuración de seguridad...'
                      : securityStatus?.twoFactorEnabled
                        ? `Activo por ${securityStatus.twoFactorMethod === 'TOTP' ? 'app Authenticator' : 'email'}. Códigos de recuperación disponibles: ${securityStatus.recoveryCodesRemaining}.`
                        : 'Todavía no activaste un segundo factor para este usuario.'}
                  </p>
                </div>
                {securityStatus?.twoFactorEnabled ? (
                  <button type="button" className="rounded-2xl border border-red-200 px-4 py-3 text-sm font-semibold text-red-700 disabled:opacity-60" disabled={securityActionLoading === 'disable'} onClick={() => void handleDisableTwoFactor()}>
                    {securityActionLoading === 'disable' ? t('common.status.saving') : 'Desactivar 2FA'}
                  </button>
                ) : null}
              </div>

              <div className="mt-4 rounded-2xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950">
                <p className="font-semibold">Aviso operativo</p>
                <p className="mt-2">La obligatoriedad de 2FA para usuarios Superadmin todavía no está forzada automáticamente por política en el login.</p>
                <p className="mt-1">Hasta aplicar esa validación, la recomendación operativa es usar Authenticator en toda cuenta Superadmin y tratar email sólo como fallback.</p>
              </div>

              {isSuperadminWithoutTwoFactor ? (
                <div className="mt-4 rounded-2xl border border-rose-300 bg-rose-50 p-4 text-sm text-rose-900">
                  <p className="font-semibold">Pendiente crítico para este usuario</p>
                  <p className="mt-2">Tu cuenta es Superadmin y todavía no tiene 2FA activo. La base soporta 2FA, pero la exigencia obligatoria por rol aún no quedó validada en el acceso.</p>
                  <p className="mt-1">Activá Authenticator antes de seguir operando con privilegios de sistema.</p>
                </div>
              ) : null}

              {!securityStatus?.twoFactorEnabled ? (
                <div className="mt-4 flex flex-wrap gap-3">
                  <button type="button" className="rounded-2xl bg-ink px-4 py-3 text-sm font-semibold text-white disabled:opacity-60" disabled={securityActionLoading === 'totp:start'} onClick={() => void handleStartTotpSetup()}>
                    {securityActionLoading === 'totp:start' ? t('common.status.saving') : 'Activar con Authenticator'}
                  </button>
                  <button type="button" className="rounded-2xl border border-stone-300 px-4 py-3 text-sm font-semibold text-stone-700 disabled:opacity-60" disabled={securityActionLoading === 'email:enable' || !(securityStatus?.emailVerified ?? user?.emailVerified)} onClick={() => void handleEnableEmailTwoFactor()}>
                    {securityActionLoading === 'email:enable' ? t('common.status.saving') : 'Activar con email'}
                  </button>
                </div>
              ) : (
                <div className="mt-4 flex flex-wrap gap-3">
                  <button type="button" className="rounded-2xl border border-stone-300 px-4 py-3 text-sm font-semibold text-stone-700 disabled:opacity-60" disabled={securityActionLoading === 'recovery:regenerate'} onClick={() => void handleRegenerateRecoveryCodes()}>
                    {securityActionLoading === 'recovery:regenerate' ? t('common.status.saving') : 'Regenerar recovery codes'}
                  </button>
                </div>
              )}

              {totpSetup ? (
                <div className="mt-5 rounded-2xl border border-stone-200 bg-white p-4">
                  <p className="font-semibold text-ink">Configurar app Authenticator</p>
                  <p className="mt-2 text-sm text-stone-600">Usá la clave manual o el link `otpauth` en tu app. Luego ingresá el código actual para confirmar.</p>
                  <p className="mt-3 rounded-xl bg-stone-100 px-3 py-2 font-mono text-sm text-stone-800 break-all">{totpSetup.manualEntryKey}</p>
                  <p className="mt-2 text-xs text-stone-500 break-all">{totpSetup.otpauthUrl}</p>
                  <div className="mt-4 flex flex-col gap-3 md:flex-row">
                    <input className="w-full rounded-2xl border border-stone-300 px-4 py-3" value={totpCode} onChange={(event) => setTotpCode(event.target.value)} placeholder="Código de 6 dígitos" />
                    <button type="button" className="rounded-2xl bg-ink px-4 py-3 text-sm font-semibold text-white disabled:opacity-60" disabled={securityActionLoading === 'totp:confirm'} onClick={() => void handleConfirmTotpSetup()}>
                      {securityActionLoading === 'totp:confirm' ? t('common.status.saving') : 'Confirmar Authenticator'}
                    </button>
                  </div>
                </div>
              ) : null}

              {securityMessage ? <p className="mt-4 text-sm text-emerald-700">{securityMessage}</p> : null}
              {recoveryCodesPreview.length > 0 ? (
                <div className="mt-5 rounded-2xl border border-amber-200 bg-amber-50 p-4">
                  <p className="font-semibold text-amber-900">Guardá estos códigos de recuperación</p>
                  <p className="mt-2 text-sm text-amber-900/80">Cada código sirve una sola vez. Copialos ahora; esta vista puede desaparecer al refrescar.</p>
                  <div className="mt-3 grid gap-2 md:grid-cols-2">
                    {recoveryCodesPreview.map((code) => <p key={code} className="rounded-xl bg-white px-3 py-2 font-mono text-sm text-stone-800">{code}</p>)}
                  </div>
                </div>
              ) : null}
            </div>

            <div className="mt-6 rounded-[1.75rem] border border-stone-200 bg-stone-50 p-5 text-sm text-stone-700">
              <p className="font-semibold text-ink">Equipos confiables</p>
              <p className="mt-2">Si marcás “recordar este equipo” en el login, el sistema puede omitir el segundo factor por 30 días en ese navegador.</p>
              <div className="mt-4 space-y-3">
                {securityStatus?.trustedDevices?.length ? securityStatus.trustedDevices.map((device) => (
                  <div key={device.id} className="rounded-2xl border border-stone-200 bg-white px-4 py-4">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <p className="font-semibold text-ink">{device.deviceLabel || 'Equipo sin nombre'}</p>
                        <p className="mt-1 text-xs text-stone-500">{device.userAgent || 'User-Agent no disponible'}</p>
                        <p className="mt-1 text-xs text-stone-500">Último uso: {formatDate(device.lastUsedAt ?? device.createdAt, locale) ?? device.lastUsedAt ?? device.createdAt}</p>
                        <p className="mt-1 text-xs text-stone-500">Vence: {formatDate(device.expiresAt, locale) ?? device.expiresAt}</p>
                      </div>
                      <button type="button" className="rounded-2xl border border-red-200 px-4 py-2 text-sm font-semibold text-red-700 disabled:opacity-60" disabled={securityActionLoading === `device:${device.id}`} onClick={() => void handleRevokeTrustedDevice(device.id)}>
                        {securityActionLoading === `device:${device.id}` ? t('common.status.saving') : 'Revocar'}
                      </button>
                    </div>
                  </div>
                )) : <p className="text-sm text-stone-500">Todavía no hay equipos confiables registrados.</p>}
              </div>
            </div>
          </div>

          <div className="rounded-3xl border border-stone-200 bg-white p-6 shadow-sm">
            <p className="text-sm uppercase tracking-[0.18em] text-copper">{t('settingsPage.security.nextStepEyebrow')}</p>
            <h2 className="font-display text-2xl text-ink">{t('settingsPage.security.nextStepTitle')}</h2>
            <p className="mt-3 text-sm text-stone-600">La base ya queda lista para exigir 2FA obligatorio por rol, revocar sesiones sensibles y sumar políticas por cuenta. Esa validación obligatoria para Superadmin sigue pendiente de enforcement en login. Email sirve como fallback; Authenticator es la opción recomendada para Superadmin.</p>
          </div>
        </div>
      ) : null}

      <BarberiaDialog
        open={Boolean(dialogOpen)}
        title="Editar barbería activa"
        submitLabel="Guardar cambios"
        form={form}
        submitting={savingBarberia}
        onClose={() => setDialogOpen(null)}
        onSubmit={handleSubmit}
        onChange={(patch) => setForm((current) => ({ ...current, ...patch }))}
        t={t}
      />

      <div className={sucursalDialogOpen ? 'fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4' : 'hidden'}>
        <div className="w-full max-w-xl rounded-[2rem] bg-white p-6 shadow-2xl">
          <div className="flex items-start justify-between gap-4">
            <div>
              <p className="text-sm uppercase tracking-[0.18em] text-copper">Operación</p>
              <h2 className="font-display text-3xl text-ink">{sucursalDialogOpen === 'edit' ? 'Editar sucursal' : 'Crear sucursal'}</h2>
            </div>
            <button type="button" className="rounded-2xl border border-stone-300 px-4 py-2 text-sm font-semibold text-stone-700" onClick={() => setSucursalDialogOpen(null)}>
              Cancelar
            </button>
          </div>

          <form onSubmit={handleSubmitSucursal} className="mt-6 space-y-4">
            <label className="block text-sm text-stone-700">
              <span className="mb-2 block">Nombre</span>
              <input className="w-full rounded-2xl border border-stone-300 px-4 py-3" value={sucursalForm.nombre} onChange={(event) => setSucursalForm((current) => ({ ...current, nombre: event.target.value }))} />
            </label>
            <label className="block text-sm text-stone-700">
              <span className="mb-2 block">Teléfono</span>
              <input className="w-full rounded-2xl border border-stone-300 px-4 py-3" value={sucursalForm.telefono} onChange={(event) => setSucursalForm((current) => ({ ...current, telefono: event.target.value }))} />
            </label>
            <label className="block text-sm text-stone-700">
              <span className="mb-2 block">Dirección</span>
              <input className="w-full rounded-2xl border border-stone-300 px-4 py-3" value={sucursalForm.direccion} onChange={(event) => setSucursalForm((current) => ({ ...current, direccion: event.target.value }))} />
            </label>

            <div className="flex justify-end gap-3">
              <button type="button" className="rounded-2xl border border-stone-300 px-4 py-3 text-sm font-semibold text-stone-700" onClick={() => setSucursalDialogOpen(null)}>
                Cancelar
              </button>
              <button type="submit" disabled={savingSucursal} className="rounded-2xl bg-ink px-5 py-3 text-sm font-semibold text-white disabled:opacity-60">
                {savingSucursal ? t('common.status.saving') : sucursalDialogOpen === 'edit' ? 'Guardar cambios' : 'Crear sucursal'}
              </button>
            </div>
          </form>
        </div>
      </div>

      {deleteTarget ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4">
          <div className="w-full max-w-lg rounded-[2rem] bg-white p-6 shadow-2xl">
            <p className="text-sm uppercase tracking-[0.18em] text-copper">Operación</p>
            <h2 className="mt-2 font-display text-3xl text-ink">{deleteTarget.deleted ? 'Restaurar sucursal' : 'Eliminar sucursal'}</h2>
            <p className="mt-3 text-sm text-stone-600">
              {deleteTarget.deleted
                ? `Vas a restaurar ${deleteTarget.nombre}. La sucursal volverá a quedar visible en la cuenta con todo su historial intacto.`
                : `Vas a eliminar lógicamente ${deleteTarget.nombre}. No se borra de la base de datos: queda oculta, con fecha de borrado, y luego podés restaurarla.`}
            </p>

            <div className="mt-6 flex justify-end gap-3">
              <button type="button" className="rounded-2xl border border-stone-300 px-4 py-3 text-sm font-semibold text-stone-700" onClick={() => setDeleteTarget(null)}>
                {t('settingsPage.cancelAction')}
              </button>
              <button type="button" disabled={processingSucursalId === deleteTarget.id} className={`rounded-2xl px-4 py-3 text-sm font-semibold text-white disabled:opacity-60 ${deleteTarget.deleted ? 'bg-emerald-600' : 'bg-red-600'}`} onClick={() => void handleToggleSucursalState()}>
                {deleteTarget.deleted ? 'Restaurar sucursal' : 'Eliminar sucursal'}
              </button>
            </div>
          </div>
        </div>
      ) : null}

    </div>
  );
}
