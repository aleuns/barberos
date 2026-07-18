import { FormEvent, useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { DismissibleErrorNotice } from '../components/DismissibleErrorNotice';
import { UpgradePlanCard } from '../components/UpgradePlanCard';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { canManageOwnerWhatsAppSettings, canUseFeature, getPlanLabelKey } from '../lib/accountPlan';
import { describeApiError, humanizeApiError, type ApiErrorDescriptor } from '../lib/humanizeApiError';
import type { LandingAssistantMetricsSnapshot } from '../lib/insights';
import { useOnboarding } from '../lib/onboarding';
import { buildPublicLandingUrl, validateLandingSlug } from '../lib/publicLanding';
import { BranchOrBarberiaSettings } from './configuration/BranchOrBarberiaSettings';
import { NotificationsSettingsSection } from './configuration/NotificationsSettingsSection';
import { OwnerWhatsAppSettings } from './configuration/OwnerWhatsAppSettings';
import { PlanSubscriptionSettings } from './configuration/PlanSubscriptionSettings';
import { PublicLandingSettings } from './configuration/PublicLandingSettings';
import { SecuritySettings } from './configuration/SecuritySettings';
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

function formatConfigurationLoadError(surfaceLabel: string, error: unknown, options?: { isSuperadmin?: boolean; accountId?: string | null }): ApiErrorDescriptor {
  const fallback = `No pudimos cargar ${surfaceLabel}.`;
  const descriptor = describeApiError(error, {
    fallback,
    planErrorContext: {
      isSuperadmin: options?.isSuperadmin,
      accountId: options?.accountId ?? null,
    },
  });

  return {
    message: `Error al cargar ${surfaceLabel}: ${descriptor.message}`,
    action: descriptor.action,
  };
}

type SettingsSection = 'plan' | 'barberias' | 'landing' | 'appointments' | 'public-booking' | 'whatsapp' | 'preferences' | 'security';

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
  bookingConfirmationMode: 'CALENDAR_REQUEST' | 'CALENDAR_AUTO';
  bookingWhatsappDestination: 'BUSINESS' | 'ASSISTED';
  bookingWhatsapp: string;
  bookingWhatsappText: string;
  whatsappAssistantEnabled: boolean;
  landingAssistantEnabled: boolean;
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

type BookingManagementChannel = 'ACCOUNT_WHATSAPP' | 'EMAIL';

type OwnerWhatsAppChannel = {
  id: string | null;
  source: 'database' | 'legacy_runtime';
  ownerType: 'ACCOUNT';
  useCase: 'TENANT_BOOKING';
  provider: 'META_CLOUD';
  status: string;
  accountId: string | null;
  barberiaId: string | null;
  wabaIdMasked: string | null;
  phoneNumberIdMasked: string | null;
  displayPhoneNumber: string | null;
  verifiedName: string | null;
  connectedAt: string | null;
  disconnectedAt: string | null;
  webhookSubscribedAt: string | null;
  lastError: string | null;
  metadataJson: unknown;
  operational: boolean;
  secretEnvironment: string | null;
  hasStoredAccessToken: boolean;
  usesLegacyFallback: boolean;
};

type OwnerWhatsAppChannelResponse = {
  provider: 'META_CLOUD';
  ownerType: 'ACCOUNT';
  useCase: 'TENANT_BOOKING';
  channel: OwnerWhatsAppChannel | null;
  activeChannelFound: boolean;
  activeChannel: OwnerWhatsAppChannel | null;
  latestDisconnectedChannel: OwnerWhatsAppChannel | null;
  diagnostic: {
    activeChannelFound: boolean;
    activeChannelId: string | null;
    ownerType: 'ACCOUNT';
    accountId: string | null;
    barberiaId: string | null;
    phoneNumberId: string | null;
    businessAccountId: string | null;
    displayPhoneNumber: string | null;
    verifiedName: string | null;
    status: string;
    hasChannelSecret: boolean;
    channelSecretLastFour: string | null;
    webhookSubscriptionStatus: string;
    lastError: string | null;
    disconnectedAt: string | null;
    replacedByChannelId: string | null;
  };
};

type OwnerWhatsAppEmbeddedSignupStartResponse = {
  ok: boolean;
  embeddedSignup: {
    provider: 'META_CLOUD';
    ownerType: 'ACCOUNT';
    useCase: 'TENANT_BOOKING';
    launchMode: 'EMBEDDED_SIGNUP';
    state: string;
    callbackPath: string;
    statusPath: string;
    disconnectPath: string;
    testSendPath: string;
    graphApiVersion: string;
    redirectUri: string;
    clientConfig: {
      appId: string | null;
      configId: string | null;
    };
  };
};

type OwnerWhatsAppEmbeddedSignupCallbackResponse = {
  ok: boolean;
  channel: OwnerWhatsAppChannel | null;
};

type OwnerWhatsAppDisconnectResponse = {
  ok: boolean;
  channel: OwnerWhatsAppChannel | null;
};

type OwnerWhatsAppAuditRequest = {
  action: 'OWNER_WHATSAPP_FB_SDK_READY' | 'OWNER_WHATSAPP_EMBEDDED_SIGNUP_RESULT';
  metadata: Record<string, unknown>;
};

type OwnerWhatsAppTestResponse = {
  ok: boolean;
  channel: OwnerWhatsAppChannel;
  result: {
    providerMessageId: string | null;
    usedPlatformFallback: boolean;
  };
  defaults: {
    defaultMessageUsed: boolean;
    allowlistEnforced: boolean;
  };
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
  whatsapp: '/app/configuracion/whatsapp',
  preferences: '/app/configuracion/preferencias',
  security: '/app/configuracion/seguridad',
};

function formatDateTime(value: string | null | undefined, locale: string) {
  if (!value) {
    return null;
  }

  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) {
    return null;
  }

  return parsed.toLocaleString(locale, {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function getOwnerWhatsAppStatusLabel(status: string | null | undefined) {
  switch (status) {
    case 'CONECTADO':
      return 'Conectado';
    case 'CONECTANDO':
      return 'Conectando';
    case 'PENDIENTE_VERIFICACION':
      return 'Pendiente de verificación';
    case 'FALTA_METODO_PAGO':
      return 'Falta método de pago';
    case 'ERROR_PERMISOS':
      return 'Error de permisos';
    case 'DESCONECTADO':
      return 'Desconectado';
    default:
      return 'No conectado';
  }
}

function createEmptyLandingForm(defaultSlug = ''): LandingConfigFormState {
  return {
    landingEnabled: false,
    bookingEnabled: false,
    bookingMode: 'CALENDAR_REQUEST',
    bookingConfirmationMode: 'CALENDAR_REQUEST',
    bookingWhatsappDestination: 'BUSINESS',
    bookingWhatsapp: '',
    bookingWhatsappText: '',
    whatsappAssistantEnabled: false,
    landingAssistantEnabled: false,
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

  if (pathname.endsWith('/configuracion/whatsapp')) {
    return 'whatsapp';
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
  const { barberias, activeBarberiaId, account, accessDecision, refresh, user } = useAuth();
  const { skipped, completed, checklistHidden, setChecklistHidden } = useOnboarding();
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
  const [seedingLandingDemo, setSeedingLandingDemo] = useState(false);
  const [savingAppointmentSettings, setSavingAppointmentSettings] = useState(false);
  const [savingPublicBookingSettings, setSavingPublicBookingSettings] = useState(false);
  const [savingBannerImage, setSavingBannerImage] = useState(false);
  const [bannerPreviewUrl, setBannerPreviewUrl] = useState<string | null>(null);
  const [savingGalleryImageIndex, setSavingGalleryImageIndex] = useState<number | null>(null);
  const [galleryPreviewUrls, setGalleryPreviewUrls] = useState<string[]>(['', '', '']);
  const [landingLinkMessage, setLandingLinkMessage] = useState<string | null>(null);
  const [landingAssistantMetrics, setLandingAssistantMetrics] = useState<LandingAssistantMetricsSnapshot | null>(null);
  const [bookingManagementChannel, setBookingManagementChannel] = useState<BookingManagementChannel>('EMAIL');
  const [loadingOwnerWhatsApp, setLoadingOwnerWhatsApp] = useState(false);
  const [startingOwnerWhatsApp, setStartingOwnerWhatsApp] = useState(false);
  const [disconnectingOwnerWhatsApp, setDisconnectingOwnerWhatsApp] = useState(false);
  const [sendingOwnerWhatsAppTest, setSendingOwnerWhatsAppTest] = useState(false);
  const [ownerWhatsAppMessage, setOwnerWhatsAppMessage] = useState<string | null>(null);
  const [ownerWhatsAppChannel, setOwnerWhatsAppChannel] = useState<OwnerWhatsAppChannel | null>(null);
  const [ownerWhatsAppLatestDisconnectedChannel, setOwnerWhatsAppLatestDisconnectedChannel] = useState<OwnerWhatsAppChannel | null>(null);
  const [processingPlanAction, setProcessingPlanAction] = useState<string | null>(null);
  const [planActionMessage, setPlanActionMessage] = useState<string | null>(null);
  const [planHistory, setPlanHistory] = useState<SubscriptionHistoryRow[]>([]);
  const [loadingPlanHistory, setLoadingPlanHistory] = useState(false);
  const [landingForm, setLandingForm] = useState<LandingConfigFormState>(createEmptyLandingForm(account?.slug ?? ''));
  const [appointmentSettingsForm, setAppointmentSettingsForm] = useState<AppointmentSettingsFormState>(createEmptyAppointmentSettingsForm());
  const [publicBookingSettingsForm, setPublicBookingSettingsForm] = useState<PublicBookingSettingsFormState>(createEmptyPublicBookingSettingsForm());
  const [landingBranches, setLandingBranches] = useState<LandingBranchRow[]>([]);
  const [error, setError] = useState<string | ApiErrorDescriptor | null>(null);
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
  const effectiveAccessSource = account?.accessSource ?? account?.accessReason ?? null;
  const activeOverlayDisplayName = account?.activeOverlay?.displayName ?? null;
  const canConfigureLanding = account?.canConfigureLanding ?? canUseFeature(account, 'ACCOUNT_LANDING');
  const canConfigurePublicBooking = account?.canConfigurePublicBooking ?? canUseFeature(account, 'PUBLIC_BOOKING');
  const canManageOwnerWhatsApp = useMemo(
    () => canManageOwnerWhatsAppSettings(account, accessDecision),
    [account, accessDecision],
  );
  const landingBlockedDescription = useMemo(() => {
    if (!account) {
      return 'No encontramos el acceso efectivo de la cuenta para habilitar la landing pública.';
    }

    if (effectiveAccessSource === 'ACCESS_OVERLAY' && activeOverlayDisplayName) {
      return `La landing pública no está habilitada en el acceso efectivo actual. Revisá el beneficio activo ${activeOverlayDisplayName} o el plan vigente de la cuenta.`;
    }

    return 'La landing pública depende de las features efectivas de la cuenta. Revisá el plan y los beneficios activos para esta cuenta.';
  }, [account, activeOverlayDisplayName, effectiveAccessSource]);
  const planErrorContext = useMemo(() => ({
    isSuperadmin: user?.platformRole === 'SUPERADMIN',
    accountId: account?.id ?? null,
  }), [account?.id, user?.platformRole]);
  const canSeedLandingDemo = canConfigureLanding && (availableRoles.has('OWNER') || user?.platformRole === 'SUPERADMIN');
  const landingSlugValidation = validateLandingSlug(landingForm.landingSlug);
  const shouldUseSubdomainPreview = !import.meta.env.DEV;
  const landingPreviewUrl = landingSlugValidation.ok
    ? buildPublicLandingUrl(landingSlugValidation.slug, shouldUseSubdomainPreview
      ? { useSubdomain: true, baseDomain: 'turnogestor.com' }
      : { localOrigin: typeof window !== 'undefined' ? window.location.origin : null })
    : null;
  const canPreviewLanding = Boolean(landingPreviewUrl) && landingForm.landingEnabled;
  const canShowGettingStartedCard = !isSecurityOnlyConfigurationMode
    && checklistHidden
    && (completed || skipped)
    && (availableRoles.has('OWNER') || availableRoles.has('ADMIN'));
  const ownerWhatsAppChannelStatus = useMemo(() => ({
    connected: ownerWhatsAppChannel?.status === 'CONECTADO',
    statusLabel: getOwnerWhatsAppStatusLabel(ownerWhatsAppChannel?.status),
    displayPhoneNumber: ownerWhatsAppChannel?.status === 'CONECTADO' ? ownerWhatsAppChannel.displayPhoneNumber ?? null : null,
  }), [ownerWhatsAppChannel]);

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
    if (visibleSection !== 'security') {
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
  }, [visibleSection]);

  useEffect(() => {
    if (!activeBarberiaId || !['landing', 'appointments', 'public-booking'].includes(activeSection)) {
      return;
    }

    let cancelled = false;

    async function loadConfigurationSurfaces() {
      try {
        setLoadingLanding(true);
        setError(null);
        const [landingResponse, appointmentResponse, publicBookingResponse, landingAssistantMetricsResponse] = await Promise.allSettled([
          canConfigureLanding ? api.get('/landing-config') : Promise.resolve({ data: null }),
          api.get('/appointment-settings'),
          canConfigurePublicBooking ? api.get('/public-booking-settings') : Promise.resolve({ data: null }),
          canConfigureLanding && activeSection === 'landing' ? api.get('/landing/assistant/metrics', { params: { range: 'today' } }) : Promise.resolve({ data: null }),
        ]);

        if (cancelled) {
          return;
        }

        const loadErrors: ApiErrorDescriptor[] = [];

        if (landingResponse.status === 'fulfilled' && landingResponse.value.data) {
          const landingData = landingResponse.value.data;
          setLandingForm(landingData.config ? {
            ...createEmptyLandingForm(account?.slug ?? ''),
            ...landingData.config,
            bookingEnabled: landingData.config.bookingEnabled ?? false,
            bookingMode: landingData.config.bookingMode ?? 'WHATSAPP',
            bookingConfirmationMode: landingData.config.bookingConfirmationMode ?? 'CALENDAR_REQUEST',
            bookingWhatsappDestination: landingData.config.bookingWhatsappDestination ?? 'BUSINESS',
            bookingWhatsapp: landingData.config.bookingWhatsapp ?? '',
            bookingWhatsappText: landingData.config.bookingWhatsappText ?? '',
            whatsappAssistantEnabled: landingData.config.whatsappAssistantEnabled ?? false,
            landingAssistantEnabled: landingData.config.landingAssistantEnabled ?? false,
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
          loadErrors.push(formatConfigurationLoadError('/landing-config', landingResponse.reason, planErrorContext));
        }

        if (appointmentResponse.status === 'fulfilled' && appointmentResponse.value.data) {
          setAppointmentSettingsForm(appointmentResponse.value.data);
        } else if (appointmentResponse.status === 'rejected') {
          loadErrors.push(formatConfigurationLoadError('/appointment-settings', appointmentResponse.reason, planErrorContext));
        }

        if (publicBookingResponse.status === 'fulfilled' && publicBookingResponse.value.data) {
          setPublicBookingSettingsForm({
            ...createEmptyPublicBookingSettingsForm(),
            ...publicBookingResponse.value.data,
            defaultSucursalId: publicBookingResponse.value.data.defaultSucursalId ?? '',
          });
        } else if (publicBookingResponse.status === 'rejected') {
          loadErrors.push(formatConfigurationLoadError('/public-booking-settings', publicBookingResponse.reason, planErrorContext));
        }

        if (landingAssistantMetricsResponse.status === 'fulfilled') {
          setLandingAssistantMetrics((landingAssistantMetricsResponse.value?.data as LandingAssistantMetricsSnapshot | null) ?? null);
        } else {
          setLandingAssistantMetrics(null);
        }

        if (loadErrors.length > 0) {
          setError(loadErrors.length === 1
            ? loadErrors[0]
            : {
                message: loadErrors.map((item) => item.message).join(' '),
                action: loadErrors[0]?.action,
              });
        }
      } catch (loadError) {
        if (!cancelled) {
          setError(describeApiError(loadError, {
            fallback: 'No pudimos cargar la configuración operativa.',
            planErrorContext,
          }));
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
  }, [account?.slug, activeBarberiaId, activeSection, canConfigureLanding, canConfigurePublicBooking]);

  useEffect(() => {
    if (!activeBarberiaId || !['landing', 'whatsapp'].includes(activeSection) || (activeSection === 'landing' ? !canConfigureLanding : !canManageOwnerWhatsApp)) {
      return;
    }

    let cancelled = false;

    async function loadOwnerWhatsAppChannelStatus() {
      try {
        setLoadingOwnerWhatsApp(true);
        const response = await api.get<OwnerWhatsAppChannelResponse>('/me/communications/whatsapp/channel');
        if (cancelled) {
          return;
        }

        const nextChannel = response.data.channel ?? null;
        setOwnerWhatsAppChannel(nextChannel);
        setOwnerWhatsAppLatestDisconnectedChannel(response.data.latestDisconnectedChannel ?? null);
        if (!nextChannel || nextChannel.status !== 'CONECTADO') {
          setBookingManagementChannel('EMAIL');
        }
      } catch (loadError) {
        if (!cancelled) {
          setError(describeApiError(loadError, {
            fallback: 'No pudimos cargar el estado del WhatsApp del salón.',
            planErrorContext,
          }));
        }
      } finally {
        if (!cancelled) {
          setLoadingOwnerWhatsApp(false);
        }
      }
    }

    void loadOwnerWhatsAppChannelStatus();

    return () => {
      cancelled = true;
    };
  }, [activeBarberiaId, activeSection, canConfigureLanding, canManageOwnerWhatsApp, planErrorContext]);

  async function refreshOwnerWhatsAppChannelStatus() {
    if (!canManageOwnerWhatsApp) {
      return;
    }

    const response = await api.get<OwnerWhatsAppChannelResponse>('/me/communications/whatsapp/channel');
    const nextChannel = response.data.channel ?? null;
    setOwnerWhatsAppChannel(nextChannel);
    setOwnerWhatsAppLatestDisconnectedChannel(response.data.latestDisconnectedChannel ?? null);
    if (!nextChannel || nextChannel.status !== 'CONECTADO') {
      setBookingManagementChannel('EMAIL');
    }
  }

  async function handleConnectOwnerWhatsApp() {
      try {
        setError(null);
        setOwnerWhatsAppMessage(null);
        setStartingOwnerWhatsApp(true);
        const response = await api.post<OwnerWhatsAppEmbeddedSignupStartResponse>('/me/communications/whatsapp/embedded-signup/start');
        return response.data.embeddedSignup;
      } catch (connectError) {
        throw describeApiError(connectError, {
          fallback: 'No pudimos iniciar la conexión del WhatsApp del salón.',
          planErrorContext,
        });
      } finally {
        setStartingOwnerWhatsApp(false);
      }
    }

    async function handleCompleteOwnerWhatsAppEmbeddedSignup(input: {
      code: string;
      redirectUri?: string | null;
      sessionInfo?: {
        wabaId?: string | null;
        phoneNumberId?: string | null;
        businessId?: string | null;
      } | null;
    }) {
      try {
        setError(null);
        setOwnerWhatsAppMessage(null);
        setStartingOwnerWhatsApp(true);
        const callbackResponse = await api.post<OwnerWhatsAppEmbeddedSignupCallbackResponse>('/me/communications/whatsapp/embedded-signup/callback', {
          code: input.code,
          redirectUri: input.redirectUri ?? null,
          sessionInfo: input.sessionInfo ?? null,
        });
        setOwnerWhatsAppChannel(callbackResponse.data.channel ?? null);
        setOwnerWhatsAppMessage('WhatsApp del salón conectado correctamente.');
        await refreshOwnerWhatsAppChannelStatus();
      } catch (callbackError) {
        setError(describeApiError(callbackError, {
          fallback: 'No pudimos completar la conexión del WhatsApp del salón con Meta.',
          planErrorContext,
        }));
      } finally {
        setStartingOwnerWhatsApp(false);
      }
  }

  async function handleDisconnectOwnerWhatsApp() {
    try {
      setError(null);
      setOwnerWhatsAppMessage(null);
      setDisconnectingOwnerWhatsApp(true);
      const response = await api.post<OwnerWhatsAppDisconnectResponse>('/me/communications/whatsapp/channel/disconnect', {
        reason: 'Desconectado desde Configuración del Owner.',
      });
      setOwnerWhatsAppChannel(response.data.channel ?? null);
      setOwnerWhatsAppMessage('WhatsApp del salón desconectado.');
      await refreshOwnerWhatsAppChannelStatus();
    } catch (disconnectError) {
      setError(describeApiError(disconnectError, {
        fallback: 'No pudimos desconectar el WhatsApp del salón.',
        planErrorContext,
      }));
    } finally {
      setDisconnectingOwnerWhatsApp(false);
    }
  }

  async function handleOwnerWhatsAppAuditEvent(input: OwnerWhatsAppAuditRequest) {
    try {
      await api.post('/me/communications/whatsapp/audit', input);
    } catch {
      // Best-effort telemetry only.
    }
  }

  async function handleSendOwnerWhatsAppTest(input: { to: string; message?: string }) {
    try {
      setError(null);
      setOwnerWhatsAppMessage(null);
      setSendingOwnerWhatsAppTest(true);
      const response = await api.post<OwnerWhatsAppTestResponse>('/me/communications/whatsapp/test', {
        to: input.to,
        ...(input.message ? { message: input.message } : {}),
      });
      setOwnerWhatsAppChannel(response.data.channel ?? null);
      setOwnerWhatsAppMessage(response.data.result.providerMessageId
        ? `Mensaje de prueba enviado. ID proveedor: ${response.data.result.providerMessageId}.`
        : 'Mensaje de prueba enviado desde el WhatsApp del salón.');
      await refreshOwnerWhatsAppChannelStatus();
    } catch (testError) {
      setError(describeApiError(testError, {
        fallback: 'No pudimos enviar el mensaje de prueba desde el WhatsApp del salón.',
        planErrorContext,
      }));
    } finally {
      setSendingOwnerWhatsAppTest(false);
    }
  }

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
        { id: 'whatsapp' as const, label: 'WhatsApp' },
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

    if (landingForm.bookingEnabled && bookingManagementChannel === 'ACCOUNT_WHATSAPP' && !ownerWhatsAppChannelStatus?.connected) {
      setError('Conectá el WhatsApp del salón antes de usarlo como canal de gestión de turnos.');
      return;
    }

    try {
      setError(null);
      setLandingLinkMessage(null);
      setSavingLanding(true);
      const useAccountWhatsApp = landingForm.bookingEnabled && bookingManagementChannel === 'ACCOUNT_WHATSAPP';
      const whatsappAssistantEnabled = useAccountWhatsApp && landingForm.whatsappAssistantEnabled;
      await api.put('/landing-config', {
        ...landingForm,
        bookingMode: landingForm.bookingEnabled ? landingForm.bookingConfirmationMode : landingForm.bookingMode,
        bookingConfirmationMode: landingForm.bookingConfirmationMode,
        bookingWhatsappDestination: whatsappAssistantEnabled ? 'ASSISTED' : 'BUSINESS',
        whatsappAssistantEnabled,
        landingAssistantEnabled: landingForm.landingAssistantEnabled,
      });
    } catch (saveError) {
      setError(describeApiError(saveError, {
        fallback: 'No pudimos guardar la landing. Revisá el slug y los datos públicos.',
        planErrorContext,
      }));
    } finally {
      setSavingLanding(false);
    }
  }

  async function handleSeedLandingDemo() {
    try {
      setError(null);
      setLandingLinkMessage(null);
      setSeedingLandingDemo(true);
      const response = await api.post('/landing-config/demo-seed');
      const payload = response.data as {
        bannerImageUrl?: string;
        galleryItems?: Array<{ imageUrl?: string; title?: string | null; subtitle?: string | null }>;
      };

      setLandingForm((current) => ({
        ...current,
        landingBannerImageUrl: payload.bannerImageUrl ?? current.landingBannerImageUrl,
        galleryItems: current.galleryItems.map((galleryItem, index) => {
          const nextItem = payload.galleryItems?.[index];
          if (!nextItem) {
            return galleryItem;
          }

          return {
            ...galleryItem,
            imageUrl: typeof nextItem.imageUrl === 'string' ? nextItem.imageUrl : galleryItem.imageUrl,
            title: typeof nextItem.title === 'string' ? nextItem.title : galleryItem.title,
            subtitle: typeof nextItem.subtitle === 'string' ? nextItem.subtitle : galleryItem.subtitle,
          };
        }),
      }));
      setBannerPreviewUrl(null);
      setGalleryPreviewUrls(['', '', '']);
      setLandingLinkMessage('Se cargaron imágenes demo al azar desde assets/landing-seed.');
    } catch (seedError) {
      setError(humanizeApiError(seedError, { fallback: 'No pudimos cargar la demo de landing con assets locales.' }));
    } finally {
      setSeedingLandingDemo(false);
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
      setError(describeApiError(saveError, {
        fallback: 'No pudimos guardar la configuración de reservas públicas.',
        planErrorContext,
      }));
    } finally {
      setSavingPublicBookingSettings(false);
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

      {canShowGettingStartedCard ? (
        <div className="rounded-3xl border border-stone-200 bg-white p-6 shadow-sm">
          <p className="text-sm uppercase tracking-[0.18em] text-copper">Guía de primeros pasos</p>
          <h2 className="mt-2 font-display text-3xl text-ink">Volver a mostrar checklist</h2>
          <p className="mt-2 max-w-3xl text-sm text-stone-600">Podés volver a mostrar el checklist inicial en el dashboard.</p>
          <div className="mt-5">
            <button
              type="button"
              className="rounded-2xl bg-ink px-5 py-3 text-sm font-semibold text-white"
              onClick={() => setChecklistHidden(false)}
            >
              Mostrar checklist de primeros pasos
            </button>
          </div>
        </div>
      ) : null}

      {visibleSection === 'plan' && canViewPlan ? (
        <PlanSubscriptionSettings
          account={account ? {
            plan: account.plan,
            subscription: account.subscription
              ? {
                  status: account.subscription.status,
                  nextBillingAt: account.subscription.nextBillingAt ?? null,
                  gracePeriodEndsAt: account.subscription.gracePeriodEndsAt ?? null,
                  pendingPlan: account.subscription.pendingPlan ?? null,
                  changeStatus: account.subscription.changeStatus ?? null,
                  changeEffectiveAt: account.subscription.changeEffectiveAt ?? null,
                  provider: account.subscription.provider ?? null,
                  checkoutUrl: account.subscription.checkoutUrl ?? null,
                }
              : null,
          } : null}
          locale={locale}
          t={t}
          canManagePlan={canManagePlan}
          planLabelKey={planLabelKey}
          pendingPlanLabelKey={pendingPlanLabelKey}
          planAction={planAction}
          planActionMessage={planActionMessage}
          processingPlanAction={processingPlanAction}
          loadingPlanHistory={loadingPlanHistory}
          planHistory={planHistory}
          onPlanChange={handlePlanChange}
          onCancelSubscription={handleCancelSubscription}
          onReactivateSubscription={handleReactivateSubscription}
        />
      ) : null}

      {visibleSection === 'barberias' ? (
        <BranchOrBarberiaSettings
          t={t}
          locale={locale}
          introDescription={isSecurityOnlyConfigurationMode
            ? 'Como Administrator podés cambiar la cuenta activa y entrar a la vista operativa de cada cuenta.'
            : 'La barbería activa define los datos de cuenta. Desde esta sección el Owner administra el alta, edición y borrado lógico de sucursales.'}
          showDeletedSucursales={showDeletedSucursales}
          canManageSucursales={canManageSucursales}
          canToggleSucursalState={availableRoles.has('OWNER') || isSecurityOnlyConfigurationMode}
          loadingBarberias={loadingBarberias}
          visibleSucursales={visibleSucursales}
          processingSucursalId={processingSucursalId}
          onShowDeletedChange={setShowDeletedSucursales}
          onOpenCreateSucursal={openCreateSucursalDialog}
          onOpenEditSucursal={openEditSucursalDialog}
          onSelectDeleteTarget={setDeleteTarget}
        />
      ) : null}

      {visibleSection === 'landing' ? (
        <PublicLandingSettings
          canConfigureLanding={canConfigureLanding}
          canConfigurePublicBooking={canConfigurePublicBooking}
          accessSource={effectiveAccessSource}
          activeOverlayDisplayName={activeOverlayDisplayName}
          landingBlockedDescription={landingBlockedDescription}
          canSeedLandingDemo={canSeedLandingDemo}
          loadingLanding={loadingLanding}
          savingLanding={savingLanding}
          seedingLandingDemo={seedingLandingDemo}
          savingBannerImage={savingBannerImage}
          savingGalleryImageIndex={savingGalleryImageIndex}
          canPreviewLanding={canPreviewLanding}
          landingPreviewUrl={landingPreviewUrl}
          landingLinkMessage={landingLinkMessage}
          landingSlugValidation={landingSlugValidation}
          landingForm={landingForm}
          landingAssistantMetrics={landingAssistantMetrics}
          bookingManagementChannel={bookingManagementChannel}
          ownerWhatsAppChannelStatus={ownerWhatsAppChannelStatus}
          bannerPreviewUrl={bannerPreviewUrl}
          galleryPreviewUrls={galleryPreviewUrls}
          setLandingForm={setLandingForm}
          setBookingManagementChannel={setBookingManagementChannel}
          onSaveLanding={handleSaveLanding}
          onSeedLandingDemo={handleSeedLandingDemo}
          onCopyLandingLink={handleCopyLandingLink}
          onUploadBannerImage={handleUploadBannerImage}
          onRemoveBannerImage={handleRemoveBannerImage}
          onUploadGalleryImage={handleUploadGalleryImage}
          onRemoveGalleryImage={handleRemoveGalleryImage}
        />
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
        canConfigurePublicBooking ? (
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

              <p className="mt-3 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
                Las solicitudes públicas pendientes bloquean siempre el horario en la disponibilidad pública. Ya no es una opción configurable.
              </p>

              <div className="mt-6 flex justify-end">
                <button type="submit" disabled={savingPublicBookingSettings} className="rounded-2xl bg-ink px-5 py-3 text-sm font-semibold text-white disabled:opacity-60">
                  {savingPublicBookingSettings ? 'Guardando...' : 'Guardar reglas públicas'}
                </button>
              </div>
            </form>

            <div className="rounded-3xl border border-stone-200 bg-white p-6 shadow-sm">
              <p className="text-sm uppercase tracking-[0.18em] text-copper">Solicitudes pendientes</p>
              <h2 className="font-display text-3xl text-ink">Bandeja de aprobación manual</h2>
              <p className="mt-3 text-sm text-stone-600">La aprobación manual ahora vive como vista operativa en el menú lateral para que Owner y soporte trabajen el mismo flujo.</p>
              <Link to="/app/solicitudes-publicas" className="mt-5 inline-flex rounded-2xl bg-ink px-5 py-3 text-sm font-semibold text-white">
                Abrir bandeja de solicitudes
              </Link>
            </div>
          </div>
        ) : (
          <UpgradePlanCard
            eyebrow="Reservas públicas"
            title="Tu acceso efectivo actual no habilita la gestión de reservas públicas"
            description="Las reservas públicas dependen de las features efectivas de la cuenta. Revisá el plan y los beneficios activos para habilitar modos públicos, holds, solicitudes manuales y reglas operativas desde la landing."
            ctaLabel="Ver plan y estado"
            ctaTo="/app/configuracion/plan/estado"
            badgeLabel="Acceso efectivo requerido"
            note={effectiveAccessSource === 'ACCESS_OVERLAY' && activeOverlayDisplayName ? `Beneficio activo detectado: ${activeOverlayDisplayName}.` : null}
          />
        )
      ) : null}

      {visibleSection === 'whatsapp' ? (
        <OwnerWhatsAppSettings
          canManageOwnerWhatsApp={canManageOwnerWhatsApp}
          realPlan={account?.realPlan ?? account?.plan ?? null}
          effectivePlan={account?.effectivePlan ?? account?.plan ?? null}
          accessDecisionStatus={accessDecision?.status ?? null}
          accessSource={accessDecision?.reason ?? effectiveAccessSource}
          activeOverlayDisplayName={activeOverlayDisplayName}
          loading={loadingOwnerWhatsApp}
          starting={startingOwnerWhatsApp}
          disconnecting={disconnectingOwnerWhatsApp}
          sendingTest={sendingOwnerWhatsAppTest}
          channel={ownerWhatsAppChannel ? {
            statusLabel: getOwnerWhatsAppStatusLabel(ownerWhatsAppChannel.status),
            status: ownerWhatsAppChannel.status,
            displayPhoneNumber: ownerWhatsAppChannel.displayPhoneNumber,
            verifiedName: ownerWhatsAppChannel.verifiedName,
            phoneNumberIdMasked: ownerWhatsAppChannel.phoneNumberIdMasked,
            businessAccountIdMasked: ownerWhatsAppChannel.wabaIdMasked,
            lastError: ownerWhatsAppChannel.lastError,
            connectedAtLabel: formatDateTime(ownerWhatsAppChannel.connectedAt, locale),
            webhookSubscribedAtLabel: formatDateTime(ownerWhatsAppChannel.webhookSubscribedAt, locale),
          } : null}
          latestDisconnectedChannel={ownerWhatsAppLatestDisconnectedChannel ? {
            statusLabel: getOwnerWhatsAppStatusLabel(ownerWhatsAppLatestDisconnectedChannel.status),
            status: ownerWhatsAppLatestDisconnectedChannel.status,
            displayPhoneNumber: ownerWhatsAppLatestDisconnectedChannel.displayPhoneNumber,
            verifiedName: ownerWhatsAppLatestDisconnectedChannel.verifiedName,
            phoneNumberIdMasked: ownerWhatsAppLatestDisconnectedChannel.phoneNumberIdMasked,
            businessAccountIdMasked: ownerWhatsAppLatestDisconnectedChannel.wabaIdMasked,
            lastError: ownerWhatsAppLatestDisconnectedChannel.lastError,
            connectedAtLabel: formatDateTime(ownerWhatsAppLatestDisconnectedChannel.connectedAt, locale),
            webhookSubscribedAtLabel: formatDateTime(ownerWhatsAppLatestDisconnectedChannel.webhookSubscribedAt, locale),
            disconnectedAtLabel: formatDateTime(ownerWhatsAppLatestDisconnectedChannel.disconnectedAt, locale),
          } : null}
          message={ownerWhatsAppMessage}
          onStartEmbeddedSignup={handleConnectOwnerWhatsApp}
          onCompleteEmbeddedSignup={handleCompleteOwnerWhatsAppEmbeddedSignup}
          onAuditEvent={handleOwnerWhatsAppAuditEvent}
          onDisconnect={handleDisconnectOwnerWhatsApp}
          onSendTest={handleSendOwnerWhatsAppTest}
        />
      ) : null}

      {visibleSection === 'preferences' ? (
        <div className="space-y-6">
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

          <NotificationsSettingsSection />
        </div>
      ) : null}

      {visibleSection === 'security' ? (
        <SecuritySettings
          t={t}
          locale={locale}
          user={user ? {
            email: user.email,
            emailVerified: user.emailVerified,
            emailVerifiedAt: user.emailVerifiedAt ?? null,
          } : null}
          securityStatus={securityStatus}
          loadingSecurity={loadingSecurity}
          sendingVerification={sendingVerification}
          verificationMessage={verificationMessage}
          securityActionLoading={securityActionLoading}
          securityMessage={securityMessage}
          recoveryCodesPreview={recoveryCodesPreview}
          totpSetup={totpSetup}
          totpCode={totpCode}
          isSuperadminWithoutTwoFactor={isSuperadminWithoutTwoFactor}
          onSendVerificationEmail={handleSendVerificationEmail}
          onDisableTwoFactor={handleDisableTwoFactor}
          onStartTotpSetup={handleStartTotpSetup}
          onEnableEmailTwoFactor={handleEnableEmailTwoFactor}
          onConfirmTotpSetup={handleConfirmTotpSetup}
          onRegenerateRecoveryCodes={handleRegenerateRecoveryCodes}
          onRevokeTrustedDevice={handleRevokeTrustedDevice}
          onTotpCodeChange={setTotpCode}
        />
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
