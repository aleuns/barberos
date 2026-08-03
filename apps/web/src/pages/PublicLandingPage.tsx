import { useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import { DEFAULT_BUSINESS_TIME_ZONE, buildRegisterPath, buildUtcDateTimeValue, buildWhatsappBookingMessage, buildWhatsappBookingUrl, getLocalDateString, normalizeInternationalPhone, normalizeWhatsappPhone, resolveBrandTheme, resolveRegisterEntry, type AccountPlan } from '@barberos/shared';
import { BrandThemeScope } from '../components/BrandThemeScope';
import { LandingAssistantWidget } from '../features/public-landing/LandingAssistantWidget';
import { api, resolveAssetUrl } from '../lib/api';
import { resolvePublicLandingSlug } from '../lib/publicLandingRouting';

type BookingMode = 'WHATSAPP' | 'CALENDAR_REQUEST' | 'CALENDAR_AUTO';
type MobileBookingStep = 'barber' | 'services' | 'datetime' | 'summary';

type PublicLandingResponse = {
  account: {
    id: string;
    name: string;
    slug: string;
    publicSlug: string;
    plan: AccountPlan;
    realPlan?: AccountPlan | null;
    effectivePlan?: AccountPlan | null;
    features?: {
      customBranding?: boolean;
      publicBooking?: boolean;
      multiBranch?: boolean;
    };
    publicBookingEnabled: boolean;
    bookingPath: string;
    productProfile?: {
      specialty: {
        slug: string;
        area: {
          slug: string;
        };
      };
    } | null;
  };
  landing: {
    title: string;
    subtitle?: string | null;
    bannerImageUrl?: string | null;
    bannerPhrase?: string | null;
    aboutEyebrow?: string | null;
    aboutTitle?: string | null;
    aboutText?: string | null;
    aboutMarca?: string | null;
    aboutEquipo?: string | null;
    aboutTurnos?: string | null;
    galleryItems: Array<{
      imageUrl?: string | null;
      title?: string | null;
      subtitle?: string | null;
    }>;
    primaryColor?: string | null;
    socialLinks: {
      instagram?: string | null;
      facebook?: string | null;
      tiktok?: string | null;
      website?: string | null;
      whatsapp?: string | null;
    };
    contact: {
      email?: string | null;
      phone?: string | null;
      address?: string | null;
      city?: string | null;
      province?: string | null;
      branchName?: string | null;
    };
    booking: {
      enabled: boolean;
      mode: BookingMode;
      confirmationMode: 'CALENDAR_REQUEST' | 'CALENDAR_AUTO';
      opensWhatsappAtEnd: boolean;
      assistantEnabled: boolean;
      assistantEntryUrl?: string | null;
      whatsappDestination: 'BUSINESS' | 'ASSISTED';
      whatsapp?: string | null;
      whatsappText?: string | null;
      showAboutSection: boolean;
      showPrices: boolean;
      showBarbers: boolean;
      showServices: boolean;
      showGallery: boolean;
      showAddress: boolean;
      showBookingButton: boolean;
      showWhatsappButton: boolean;
      settings: {
        publicBookingAllowChooseBranch: boolean;
        publicBookingAllowChooseBarber: boolean;
        publicBookingAllowAnyBarber: boolean;
        publicBookingRequirePhone: boolean;
        publicBookingRequireEmail: boolean;
        publicBookingRequireTransactionalConsent: boolean;
        publicBookingAskMarketingConsent: boolean;
      };
    };
    assistant: {
      enabled: boolean;
      assistantName: string;
      welcomeMessage: string;
      collapsedHelpText: string;
      handoffEnabled: boolean;
      askPhoneBeforeHandoff: boolean;
      defaultPrimaryOptions: string[];
      accentColor?: string | null;
      assets: Record<'GREETING' | 'RESTING' | 'WAITING' | 'ALERT' | 'RESPONDING' | 'SCARED' | 'PROBLEM' | 'SUCCESS', string | null>;
    };
  };
  branches: Array<{
    sucursalId: string;
    name: string;
    address?: string | null;
    phone?: string | null;
    active: boolean;
    bookingMode: BookingMode;
  }>;
  categories: string[];
  services: Array<{
    serviceId: string;
    name: string;
    category: string;
    description?: string | null;
    durationMinutes: number;
    publicPrice: number;
    imageUrl?: string | null;
    active: boolean;
    isPublicVisible: boolean;
    isPublicBookable: boolean;
    requiresApproval: boolean;
    showPricePublicly: boolean;
  }>;
  professionals: Array<{
    professionalId: string;
    sucursalId: string;
    sucursalName: string;
    displayName: string;
    publicRole?: string | null;
    bioShort?: string | null;
    photoUrl?: string | null;
    activeForPublicBooking: boolean;
    acceptsPublicBookings: boolean;
    publicCanChoose: boolean;
    maxSimultaneousAppointments: number;
    serviceIds: string[];
  }>;
};

type PublicAvailabilityResponse = {
  mode: BookingMode;
  branch: {
    sucursalId: string;
    name: string;
  };
  service: PublicLandingResponse['services'][number];
  services: PublicLandingResponse['services'];
  totalDurationMinutes: number;
  totalEstimatedPrice: number;
  professionals: PublicLandingResponse['professionals'];
  slots: Array<{
    horaInicio: string;
    horaFin: string;
    professionalId: string;
    professionalName: string;
    status: 'AVAILABLE' | 'UNAVAILABLE';
    startsAtUtc: string;
    endsAtUtc: string;
    displayDate: string;
    displayTime: string;
    timezone: string;
    label: string;
  }>;
  settings: PublicLandingResponse['landing']['booking']['settings'] & {
    publicBookingHoldMinutes: number;
  };
};

type PublicBookingUnavailableSlot = {
  key: string;
  date: string;
  horaInicio: string;
  horaFin: string;
  professionalId: string;
  professionalName: string;
};

type PublicBookingHoldResponse = {
  hold: {
    id: string;
    expiresAt: string;
    startsAt: string;
    endsAt: string;
  };
  branch: {
    sucursalId: string;
    name: string;
  };
  service: PublicLandingResponse['services'][number];
  services: PublicLandingResponse['services'];
  totalDurationMinutes: number;
  totalEstimatedPrice: number;
  professional: PublicLandingResponse['professionals'][number];
  settings: PublicAvailabilityResponse['settings'];
};

type PublicBookingResponse = {
  customer: {
    id: string;
    fullName: string;
    phone?: string | null;
    email?: string | null;
  };
  branch: {
    sucursalId: string;
    name: string;
  };
  professional: {
    professionalId: string;
    displayName: string;
  };
  service: PublicLandingResponse['services'][number];
  turno: {
    id: string;
    date: string;
    horaInicio: string;
    horaFin: string;
    servicioPrincipalId: string;
    estado?: string;
  };
  sale?: {
    id: string;
    estado: string;
    total: number;
    items: number;
  } | null;
};

type PublicBookingRequestResponse = {
  request: {
    id: string;
    status: string;
    requestedStartsAt: string;
    requestedEndsAt: string;
    publicRef?: string | null;
    publicRefExpiresAt?: string | null;
    whatsappHandoffStatus?: string | null;
  };
  branch: {
    sucursalId: string;
    name: string;
  };
  service: PublicLandingResponse['services'][number];
  services: PublicLandingResponse['services'];
  handoff?: {
    destination: 'ASSISTED';
    publicRef: string;
    expiresAt: string;
    whatsappPhone: string;
    whatsappMessage: string;
    whatsappUrl: string | null;
  } | null;
};

type PublicBookingLeadResponse = {
  lead: {
    id: string;
    status: string;
    createdAt: string;
  };
};

export function resolvePublicLandingBadge(account: PublicLandingResponse['account']) {
  if (account.features?.multiBranch || account.effectivePlan === 'MULTI_BRANCH') {
    return 'Barbería multi sucursal';
  }

  if (account.effectivePlan === 'PROFESSIONAL') {
    return 'Barbería profesional';
  }

  return 'Barbería en línea';
}

export function resolvePublicLandingTheme(account: Pick<PublicLandingResponse['account'], 'productProfile'> | null | undefined) {
  return resolveBrandTheme(account?.productProfile);
}

type CustomerForm = {
  customerName: string;
  customerPhone: string;
  customerEmail: string;
  message: string;
  acceptsTransactionalNotifications: boolean;
  acceptsMarketingNotifications: boolean;
};

type PublicBookingWhatsappHandoff = NonNullable<PublicBookingRequestResponse['handoff']>;

const INVALID_PUBLIC_PHONE_MESSAGE = 'Ingresá un número válido con código de país. Ejemplo: +54 9 291 123 4567.';

const mobileBookingSteps: MobileBookingStep[] = ['barber', 'services', 'datetime', 'summary'];

const mobileBookingStepLabels: Record<MobileBookingStep, string> = {
  barber: 'Barberos y profesionales',
  services: 'Servicios seleccionados',
  datetime: 'Día y horarios',
  summary: 'Resumen y envío',
};

function useIsMobileLayout() {
  const [isMobile, setIsMobile] = useState(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return false;
    }

    return window.matchMedia('(max-width: 1023px)').matches;
  });

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return;
    }

    const mediaQuery = window.matchMedia('(max-width: 1023px)');
    const onChange = (event: MediaQueryListEvent) => setIsMobile(event.matches);

    setIsMobile(mediaQuery.matches);
    if (typeof mediaQuery.addEventListener === 'function') {
      mediaQuery.addEventListener('change', onChange);
      return () => mediaQuery.removeEventListener('change', onChange);
    }

    mediaQuery.addListener(onChange);
    return () => mediaQuery.removeListener(onChange);
  }, []);

  return isMobile;
}

function getTodayString() {
  return getLocalDateString(new Date(), DEFAULT_BUSINESS_TIME_ZONE);
}

function shiftDate(value: string, deltaDays: number) {
  const date = new Date(`${value}T12:00:00`);
  date.setDate(date.getDate() + deltaDays);
  return getLocalDateString(date, DEFAULT_BUSINESS_TIME_ZONE);
}

function getUpcomingDateOptions(days = 7) {
  const today = getTodayString();
  return Array.from({ length: days }, (_, index) => {
    const value = shiftDate(today, index);
    const date = new Date(`${value}T12:00:00`);

    return {
      value,
      shortLabel: new Intl.DateTimeFormat('es-AR', {
        weekday: 'short',
        day: 'numeric',
      }).format(date),
    };
  });
}

function formatDateLabel(value: string) {
  if (!value) {
    return 'Elegi una fecha';
  }

  const date = new Date(`${value}T00:00:00`);
  return new Intl.DateTimeFormat('es-AR', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  }).format(date);
}

function formatCurrency(value: number) {
  return new Intl.NumberFormat('es-AR', {
    style: 'currency',
    currency: 'ARS',
    maximumFractionDigits: 0,
  }).format(value);
}

function getBookingModeLabel(mode: BookingMode) {
  switch (mode) {
    case 'WHATSAPP':
      return 'WhatsApp al finalizar';
    case 'CALENDAR_AUTO':
      return 'Confirmación automática';
    case 'CALENDAR_REQUEST':
      return 'Solicitud para aprobar';
    default:
      return 'Reserva pública';
  }
}

export function resolvePublicBookingHeader(mode: BookingMode) {
  switch (mode) {
    case 'WHATSAPP':
      return {
        title: 'Cargá tu reserva y seguí por WhatsApp',
        badge: 'WhatsApp al finalizar',
      };
    case 'CALENDAR_AUTO':
      return {
        title: 'Reserva con confirmación automática',
        badge: 'Confirmación automática',
      };
    case 'CALENDAR_REQUEST':
      return {
        title: 'Reserva para aprobar',
        badge: 'Solicitud para aprobar',
      };
    default:
      return {
        title: 'Reserva pública',
        badge: 'Reserva pública',
      };
  }
}

function createEmptyCustomerForm(settings: PublicLandingResponse['landing']['booking']['settings']): CustomerForm {
  return {
    customerName: '',
    customerPhone: '',
    customerEmail: '',
    message: '',
    acceptsTransactionalNotifications: !settings.publicBookingRequireTransactionalConsent,
    acceptsMarketingNotifications: false,
  };
}

function combineDateAndTime(date: string, time: string) {
  return buildUtcDateTimeValue(date, time);
}

function hexToRgba(hex: string, alpha: number) {
  const normalized = hex.replace('#', '');
  const expanded = normalized.length === 3
    ? normalized.split('').map((char) => `${char}${char}`).join('')
    : normalized;

  if (!/^[0-9a-fA-F]{6}$/.test(expanded)) {
    return `rgba(154, 90, 43, ${alpha})`;
  }

  const value = Number.parseInt(expanded, 16);
  const red = (value >> 16) & 255;
  const green = (value >> 8) & 255;
  const blue = value & 255;

  return `rgba(${red}, ${green}, ${blue}, ${alpha})`;
}

function getInitials(value: string) {
  return value
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('');
}

function scrollToSection(sectionId: string) {
  if (typeof document === 'undefined') {
    return;
  }

  document.getElementById(sectionId)?.scrollIntoView({
    behavior: 'smooth',
    block: 'start',
  });
}

const galleryFallbackItems = [
  {
    title: 'Textura y movimiento',
    subtitle: 'Espacio editorial listo para campañas, peinados y retratos de marca.',
    gradient: 'linear-gradient(145deg, #1b1411 0%, #6b4327 48%, #edd1ad 100%)',
  },
  {
    title: 'Look comercial',
    subtitle: 'Una segunda pieza para reforzar identidad visual y diferencial estético.',
    gradient: 'linear-gradient(145deg, #181412 0%, #4a3024 46%, #e8d9c2 100%)',
  },
  {
    title: 'Colección de estilo',
    subtitle: 'La galería puede vivir incluso antes de cargar material definitivo.',
    gradient: 'linear-gradient(145deg, #17110f 0%, #7d4d2f 44%, #f1dfc3 100%)',
  },
];

function buildDirectWhatsappUrl(phone?: string | null) {
  const normalizedPhone = normalizeWhatsappPhone(phone);
  return normalizedPhone ? `https://wa.me/${normalizedPhone}` : null;
}

function openWhatsappUrl(url: string) {
  const popup = typeof globalThis.open === 'function'
    ? globalThis.open(url, '_blank', 'noopener,noreferrer')
    : null;

  if (!popup) {
    window.location.href = url;
  }
}

function isValidWhatsappHandoffUrl(value: string | null | undefined) {
  return typeof value === 'string' && value.startsWith('https://wa.me/');
}

function SocialLinks({
  links,
  bookingWhatsapp,
}: {
  links: PublicLandingResponse['landing']['socialLinks'];
  bookingWhatsapp?: string | null;
}) {
  const items = [
    links.instagram ? { label: 'Instagram', href: links.instagram } : null,
    links.facebook ? { label: 'Facebook', href: links.facebook } : null,
    links.tiktok ? { label: 'TikTok', href: links.tiktok } : null,
    links.website ? { label: 'Sitio', href: links.website } : null,
    (bookingWhatsapp || links.whatsapp) ? { label: 'WhatsApp', href: buildDirectWhatsappUrl(bookingWhatsapp ?? links.whatsapp) } : null,
  ].filter(Boolean) as Array<{ label: string; href: string }>;

  if (items.length === 0) {
    return null;
  }

  return (
    <div className="mt-6 flex flex-wrap gap-2.5">
      {items.map((item) => (
        <a
          key={item.label}
          href={item.href}
          target="_blank"
          rel="noreferrer"
          className="rounded-full border border-white/12 bg-black/15 px-3.5 py-1.5 text-[11px] font-semibold uppercase tracking-[0.18em] text-white/72 transition hover:border-white/25 hover:text-white"
        >
          {item.label}
        </a>
      ))}
    </div>
  );
}

function PublicBookingPanel({ data, primaryColor }: { data: PublicLandingResponse; primaryColor: string }) {
  const isMobileLayout = useIsMobileLayout();
  const bookingConfig = data.landing.booking;
  const settings = bookingConfig.settings;
  const activeMode = bookingConfig.mode;
  const confirmationMode = bookingConfig.confirmationMode;
  const opensWhatsappAtEnd = bookingConfig.opensWhatsappAtEnd;
  const usesAssistedWhatsappFlow = opensWhatsappAtEnd
    && bookingConfig.whatsappDestination === 'ASSISTED'
    && confirmationMode === 'CALENDAR_REQUEST';
  const usesBusinessWhatsappAtEnd = opensWhatsappAtEnd
    && bookingConfig.whatsappDestination === 'BUSINESS'
    && Boolean(bookingConfig.whatsapp);
  const bookingHeader = resolvePublicBookingHeader(opensWhatsappAtEnd ? 'WHATSAPP' : activeMode);
  const bookableBranches = useMemo(
    () => data.branches.filter((branch) => branch.active),
    [data.branches],
  );
  const visibleServices = useMemo(
    () => data.services.filter((service) => service.isPublicVisible && service.isPublicBookable),
    [data.services],
  );

  const [selectedBranchId, setSelectedBranchId] = useState(bookableBranches[0]?.sucursalId ?? '');
  const [selectedServiceIds, setSelectedServiceIds] = useState<string[]>([]);
  const [selectedProfessionalId, setSelectedProfessionalId] = useState('');
  const [selectedDate, setSelectedDate] = useState(getTodayString());
  const [selectedSlotKey, setSelectedSlotKey] = useState('');
  const [anyBarber, setAnyBarber] = useState(false);
  const [bookingStep, setBookingStep] = useState<'selection' | 'confirm' | 'handoff'>('selection');
  const [mobileBookingStep, setMobileBookingStep] = useState<MobileBookingStep>('barber');
  const [availability, setAvailability] = useState<PublicAvailabilityResponse | null>(null);
  const [availabilityLoading, setAvailabilityLoading] = useState(false);
  const [availabilityError, setAvailabilityError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [unavailableSlotsByDate, setUnavailableSlotsByDate] = useState<Record<string, PublicBookingUnavailableSlot[]>>({});
  const [customer, setCustomer] = useState<CustomerForm>(() => createEmptyCustomerForm(settings));
  const [whatsappHandoff, setWhatsappHandoff] = useState<PublicBookingWhatsappHandoff | null>(null);

  const selectedBranch = useMemo(
    () => bookableBranches.find((branch) => branch.sucursalId === selectedBranchId) ?? bookableBranches[0] ?? null,
    [bookableBranches, selectedBranchId],
  );

  const upcomingDateOptions = useMemo(() => getUpcomingDateOptions(8), []);

  const professionalsByBranch = useMemo(
    () => bookableBranches.map((branch) => ({
      branch,
      professionals: data.professionals.filter((professional) => (
        professional.sucursalId === branch.sucursalId
        && professional.activeForPublicBooking
        && professional.acceptsPublicBookings
      )),
    })),
    [bookableBranches, data.professionals],
  );

  const selectedProfessional = useMemo(
    () => data.professionals.find((professional) => professional.professionalId === selectedProfessionalId) ?? null,
    [data.professionals, selectedProfessionalId],
  );

  const professionalServices = useMemo(() => {
    if (selectedProfessional) {
      return visibleServices.filter((service) => selectedProfessional.serviceIds.includes(service.serviceId));
    }

    return [] as PublicLandingResponse['services'];
  }, [data.professionals, selectedBranch, selectedProfessional, visibleServices]);

  const selectedServices = useMemo(
    () => professionalServices.filter((service) => selectedServiceIds.includes(service.serviceId)),
    [professionalServices, selectedServiceIds],
  );

  const selectedService = selectedServices[0] ?? null;

  const selectedServiceSummary = useMemo(() => selectedServices.reduce((summary, service) => ({
    totalDurationMinutes: summary.totalDurationMinutes + service.durationMinutes,
    totalEstimatedPrice: summary.totalEstimatedPrice + service.publicPrice,
  }), {
    totalDurationMinutes: 0,
    totalEstimatedPrice: 0,
  }), [selectedServices]);

  const selectedSlot = useMemo(
    () => availability?.slots.find((slot) => slot.status === 'AVAILABLE' && `${slot.professionalId}:${slot.horaInicio}` === selectedSlotKey) ?? null,
    [availability, selectedSlotKey],
  );
  const visibleSlots = useMemo(() => {
    const slots = availability?.slots ?? [];
    const localUnavailableSlots = unavailableSlotsByDate[selectedDate] ?? [];
    const localUnavailableMap = new Map(localUnavailableSlots.map((slot) => [slot.key, slot]));

    const normalizedSlots = slots.map((slot) => {
      const slotKey = `${slot.professionalId}:${slot.horaInicio}`;
      const forcedUnavailable = localUnavailableMap.has(slotKey);

      return {
        ...slot,
        status: forcedUnavailable ? 'UNAVAILABLE' as const : slot.status,
        unavailable: forcedUnavailable || slot.status === 'UNAVAILABLE',
      };
    });

    const missingLocalSlots = localUnavailableSlots
      .filter((slot) => !slots.some((currentSlot) => `${currentSlot.professionalId}:${currentSlot.horaInicio}` === slot.key))
      .map((slot) => ({
        horaInicio: slot.horaInicio,
        horaFin: slot.horaFin,
        professionalId: slot.professionalId,
        professionalName: slot.professionalName,
        status: 'UNAVAILABLE' as const,
        unavailable: true,
      }));

    return [...missingLocalSlots, ...normalizedSlots];
  }, [availability, selectedDate, unavailableSlotsByDate]);

  const canChooseBranch = bookableBranches.length > 1;
  const canAdvanceToConfirm = Boolean(
    selectedBranch
      && selectedProfessional
      && selectedServices.length > 0
      && hasRequiredCustomerFields()
      && selectedSlot,
  );

  useEffect(() => {
    if (!selectedSlotKey || !availability) {
      return;
    }

    const stillAvailable = availability.slots.some(
      (slot) => slot.status === 'AVAILABLE' && `${slot.professionalId}:${slot.horaInicio}` === selectedSlotKey,
    );

    if (stillAvailable) {
      return;
    }

    setSelectedSlotKey('');
    if (bookingStep === 'confirm') {
      setBookingStep('selection');
    }
    if (isMobileLayout && mobileBookingStep === 'summary') {
      setMobileBookingStep('datetime');
    }
  }, [availability, bookingStep, isMobileLayout, mobileBookingStep, selectedSlotKey]);

  useEffect(() => {
    setSelectedSlotKey('');
    setSuccessMessage(null);
    setSubmitError(null);
    setBookingStep('selection');
    if (isMobileLayout) {
      setMobileBookingStep((current) => (current === 'summary' ? 'datetime' : current));
    }
  }, [isMobileLayout, selectedDate]);

  useEffect(() => {
    setSelectedSlotKey('');
    setSuccessMessage(null);
    setSubmitError(null);
    setBookingStep('selection');
    setUnavailableSlotsByDate({});
    if (!isMobileLayout) {
      return;
    }

    if (!selectedProfessionalId) {
      setMobileBookingStep('barber');
      return;
    }

    if (selectedServiceIds.length === 0) {
      setMobileBookingStep('services');
      return;
    }

    setMobileBookingStep((current) => (current === 'summary' ? 'datetime' : current));
  }, [anyBarber, isMobileLayout, selectedBranchId, selectedProfessionalId, selectedServiceIds]);

  useEffect(() => {
    if (!selectedBranchId && bookableBranches[0]) {
      setSelectedBranchId(bookableBranches[0].sucursalId);
    }
  }, [bookableBranches, selectedBranchId]);

  useEffect(() => {
    if (selectedProfessional && selectedBranch && selectedProfessional.sucursalId !== selectedBranch.sucursalId) {
      setSelectedProfessionalId('');
      setSelectedServiceIds([]);
    }
  }, [selectedBranch, selectedProfessional]);

  useEffect(() => {
    setSelectedServiceIds((current) => {
      const next = current.filter((serviceId) => professionalServices.some((service) => service.serviceId === serviceId));
      return next.length === current.length && next.every((serviceId, index) => serviceId === current[index])
        ? current
        : next;
    });
  }, [professionalServices]);

  useEffect(() => {
    if (bookingStep !== 'confirm' || typeof window === 'undefined') {
      return;
    }

    if (window.location.hash !== '#turno') {
      window.history.replaceState(null, '', '#turno');
    }

    scrollToSection('turno');
  }, [bookingStep]);

  useEffect(() => {
    if (selectedServices.length === 0 || !selectedProfessional) {
      setAvailability(null);
      setAvailabilityError(null);
      return;
    }

    if (!selectedBranch) {
      return;
    }

    const controller = new AbortController();
    const params = new URLSearchParams({
      date: selectedDate,
      serviceId: selectedService?.serviceId ?? '',
      sucursalId: selectedBranch.sucursalId,
      barberId: selectedProfessional.professionalId,
    });
    selectedServiceIds.forEach((serviceId) => params.append('serviceIds', serviceId));
    if (settings.publicBookingAllowAnyBarber && anyBarber) {
      params.set('anyBarber', 'true');
    }

    setAvailabilityLoading(true);
    setAvailabilityError(null);

    void api
      .get<PublicAvailabilityResponse>(`/public/landing/by-slug/${data.account.publicSlug}/availability?${params.toString()}`, { signal: controller.signal })
      .then((response) => {
        setAvailability(response.data);
      })
      .catch((error: { code?: string; response?: { data?: { message?: string } } }) => {
        if (controller.signal.aborted || error?.code === 'ERR_CANCELED') {
          return;
        }
        setAvailability(null);
        setAvailabilityError(error.response?.data?.message ?? 'No pudimos cargar la disponibilidad.');
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setAvailabilityLoading(false);
        }
      });

    return () => controller.abort();
  }, [
    data.account.publicSlug,
    selectedBranch,
    selectedDate,
    selectedProfessional,
    selectedService,
    selectedServiceIds,
    selectedServices.length,
    settings.publicBookingAllowAnyBarber,
    anyBarber,
  ]);

  const selectedDateLabel = useMemo(() => formatDateLabel(selectedDate), [selectedDate]);

  function buildBusinessWhatsappConversationUrl(input?: { publicRef?: string | null; dateLabel?: string | null; timeLabel?: string | null }) {
    if (!opensWhatsappAtEnd || bookingConfig.whatsappDestination !== 'BUSINESS' || !bookingConfig.whatsapp || selectedServices.length === 0) {
      return null;
    }

    const message = buildWhatsappBookingMessage({
      customerName: customer.customerName || null,
      professionalName: selectedProfessional?.displayName ?? (anyBarber ? 'Cualquier profesional disponible' : 'Profesional a definir'),
      serviceNames: selectedServices.map((service) => service.name),
      totalDurationMinutes: selectedServiceSummary.totalDurationMinutes,
      totalEstimatedPrice: selectedServiceSummary.totalEstimatedPrice,
      branchName: selectedBranch?.name ?? null,
      branchAddress: selectedBranch?.address ?? null,
      branchPhone: selectedBranch?.phone ?? null,
      dateLabel: input?.dateLabel ?? selectedDateLabel,
      timeLabel: input?.timeLabel ?? selectedSlot?.horaInicio ?? null,
      publicRef: input?.publicRef ?? null,
    });

    return buildWhatsappBookingUrl(
      bookingConfig.whatsapp,
      [bookingConfig.whatsappText?.trim(), customer.message.trim(), message].filter(Boolean).join('\n\n'),
    );
  }

  function hasRequiredCustomerFields() {
    if (!customer.customerName.trim()) {
      return false;
    }
    if (settings.publicBookingRequirePhone && !customer.customerPhone.trim()) {
      return false;
    }
    if (settings.publicBookingRequireEmail && !customer.customerEmail.trim()) {
      return false;
    }
    if (settings.publicBookingRequireTransactionalConsent && !customer.acceptsTransactionalNotifications) {
      return false;
    }
    return true;
  }

  function handleSelectProfessional(professional: PublicLandingResponse['professionals'][number]) {
    setAnyBarber(false);
    setSelectedBranchId(professional.sucursalId);
    setSelectedProfessionalId(professional.professionalId);
    setSelectedServiceIds((current) => current.filter((serviceId) => professional.serviceIds.includes(serviceId)));
  }

  function toggleSelectedService(serviceId: string) {
    setSelectedServiceIds((current) => current.includes(serviceId)
      ? current.filter((item) => item !== serviceId)
      : [...current, serviceId]);
  }

  function resetBookingSelection() {
    setSelectedProfessionalId('');
    setSelectedServiceIds([]);
    setSelectedDate(getTodayString());
    setSelectedSlotKey('');
    setAnyBarber(false);
    setBookingStep('selection');
    setMobileBookingStep('barber');
    setAvailability(null);
    setAvailabilityError(null);
    setUnavailableSlotsByDate({});
    setCustomer(createEmptyCustomerForm(settings));
    setWhatsappHandoff(null);
  }

  function validateCustomerPhone() {
    if (!customer.customerPhone.trim()) {
      if (settings.publicBookingRequirePhone) {
        setSubmitError('Ingresá un número de WhatsApp o teléfono para continuar.');
        return false;
      }

      return true;
    }

    if (!normalizeInternationalPhone(customer.customerPhone)) {
      setSubmitError(INVALID_PUBLIC_PHONE_MESSAGE);
      return false;
    }

    return true;
  }

  function canContinueFromStep(step: MobileBookingStep) {
    if (step === 'barber') {
      return Boolean(selectedProfessional);
    }

    if (step === 'services') {
      return selectedServices.length > 0;
    }

    if (step === 'datetime') {
      return Boolean(selectedSlot);
    }

    return canAdvanceToConfirm;
  }

  function goToNextMobileStep() {
    const currentIndex = mobileBookingSteps.indexOf(mobileBookingStep);
    if (currentIndex === -1 || currentIndex === mobileBookingSteps.length - 1 || !canContinueFromStep(mobileBookingStep)) {
      return;
    }

    setMobileBookingStep(mobileBookingSteps[currentIndex + 1]);
  }

  function goToPreviousMobileStep() {
    const currentIndex = mobileBookingSteps.indexOf(mobileBookingStep);
    if (currentIndex <= 0) {
      return;
    }

    setMobileBookingStep(mobileBookingSteps[currentIndex - 1]);
  }

  function renderProfessionalSelectionSection() {
    return (
      <div className="min-w-0 space-y-3">
        {professionalsByBranch.map(({ branch, professionals }) => (
          <section key={branch.sucursalId} className="min-w-0 overflow-hidden rounded-[1.5rem] border border-white/10 bg-white/5 p-4">
            <button
              type="button"
              onClick={() => {
                setSelectedBranchId(branch.sucursalId);
                if (selectedProfessionalId && selectedProfessional?.sucursalId !== branch.sucursalId) {
                  setSelectedProfessionalId('');
                  setSelectedServiceIds([]);
                }
              }}
              className={`w-full rounded-[1.25rem] border px-4 py-4 text-left ${selectedBranchId === branch.sucursalId ? 'border-transparent text-white' : 'border-white/10 text-stone-200'}`}
              style={selectedBranchId === branch.sucursalId ? { backgroundColor: primaryColor } : undefined}
            >
              <span className="block break-words text-base font-semibold">{branch.name}</span>
              {branch.address ? <span className="mt-1 block break-words text-xs opacity-75">{branch.address}</span> : null}
              {branch.phone ? <span className="mt-1 block break-all text-xs opacity-75">{branch.phone}</span> : null}
            </button>

            <div className="mt-3 space-y-2">
              {professionals.map((professional) => {
                const isSelected = selectedProfessionalId === professional.professionalId;
                return (
                  <button
                    key={professional.professionalId}
                    type="button"
                    onClick={() => handleSelectProfessional(professional)}
                    className={`flex w-full min-w-0 items-center gap-3 rounded-[1.25rem] border px-3 py-3 text-left ${isSelected ? 'border-transparent text-white' : 'border-white/10 bg-[#171513] text-stone-200'}`}
                    style={isSelected ? { backgroundColor: hexToRgba(primaryColor, 0.95) } : undefined}
                  >
                    {professional.photoUrl ? (
                      <img src={resolveAssetUrl(professional.photoUrl) ?? undefined} alt={professional.displayName} className="h-16 w-16 shrink-0 rounded-[1rem] object-cover" />
                    ) : (
                      <div className="grid h-16 w-16 shrink-0 place-items-center rounded-[1rem] bg-white/10 text-sm font-semibold text-white/80">
                        {getInitials(professional.displayName) || 'BR'}
                      </div>
                    )}
                    <div className="min-w-0">
                      <span className="block break-words text-sm font-semibold">{professional.displayName}</span>
                      <span className="mt-1 block break-words text-xs opacity-80">{professional.publicRole || 'Especialidad no definida'}</span>
                    </div>
                  </button>
                );
              })}
            </div>
          </section>
        ))}
      </div>
    );
  }

  function renderServicesSelectionSection() {
    return (
      <div className="min-w-0 space-y-4 rounded-[1.5rem] border border-white/10 bg-white/5 p-4">
        <div>
          <p className="mb-2 text-xs uppercase tracking-[0.18em] text-white/45">Servicios</p>
          {!selectedProfessional ? (
            <div className="mb-3 rounded-2xl border border-white/10 bg-[#171513] px-4 py-3 text-sm text-stone-300">
              Primero seleccioná un barbero para ver los servicios disponibles.
            </div>
          ) : null}
          <div className="grid gap-2">
            {professionalServices.map((service) => {
              const checked = selectedServiceIds.includes(service.serviceId);
              return (
                <label
                  key={service.serviceId}
                  className={`flex min-w-0 items-start gap-3 rounded-2xl border px-4 py-3 ${checked ? 'border-transparent text-white' : 'border-white/10 bg-[#171513] text-stone-200'} ${selectedProfessional ? 'cursor-pointer' : 'cursor-not-allowed opacity-60'}`}
                  style={checked ? { backgroundColor: primaryColor } : undefined}
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    disabled={!selectedProfessional}
                    onChange={() => toggleSelectedService(service.serviceId)}
                    className="mt-1 shrink-0"
                  />
                  <span className="min-w-0">
                    <span className="block break-words text-sm font-semibold">{service.name}</span>
                    <span className="mt-1 block break-words text-xs opacity-80">
                      {service.durationMinutes} min{bookingConfig.showPrices && service.showPricePublicly ? ` · ${formatCurrency(service.publicPrice)}` : ''}
                    </span>
                  </span>
                </label>
              );
            })}
          </div>
          {selectedProfessional && professionalServices.length === 0 ? (
            <p className="mt-3 text-xs text-stone-300">Este barbero no tiene servicios compatibles para reservar.</p>
          ) : null}
          {selectedServices.length > 1 ? (
            <p className="mt-3 break-words text-xs text-stone-300">
              {selectedServices.length} servicios seleccionados · {selectedServiceSummary.totalDurationMinutes} min
              {bookingConfig.showPrices ? ` · ${formatCurrency(selectedServiceSummary.totalEstimatedPrice)}` : ''}
            </p>
          ) : null}
        </div>
      </div>
    );
  }

  function renderDateTimeSelectionSection() {
    return (
      <div className="min-w-0 space-y-3 rounded-[1.25rem] border border-white/10 bg-[#171513] p-4">
        <div>
          <label className="text-xs uppercase tracking-[0.18em] text-white/45" htmlFor="public-booking-date">
            Fecha
          </label>
          <input
            id="public-booking-date"
            type="date"
            min={getTodayString()}
            value={selectedDate}
            onChange={(event) => setSelectedDate(event.target.value)}
            className="mt-2 w-full rounded-2xl border border-white/10 bg-[#100d0c] px-4 py-3 text-sm text-white outline-none"
          />
          <div className="mt-3 flex flex-wrap gap-2">
            {upcomingDateOptions.map((option) => (
              <button
                key={option.value}
                type="button"
                onClick={() => setSelectedDate(option.value)}
                className={`rounded-full border px-3 py-1.5 text-xs font-semibold ${selectedDate === option.value ? 'border-transparent text-white' : 'border-white/10 bg-[#100d0c] text-stone-300'}`}
                style={selectedDate === option.value ? { backgroundColor: primaryColor } : undefined}
              >
                {option.shortLabel}
              </button>
            ))}
          </div>
          <p className="mt-2 break-words text-xs text-stone-300">{formatDateLabel(selectedDate)}</p>
        </div>
        <div>
          <div className="flex items-center justify-between gap-3">
            <p className="text-xs uppercase tracking-[0.18em] text-white/45">Horarios</p>
            {availabilityLoading ? <span className="text-xs text-white/60">Calculando...</span> : null}
          </div>
          {availabilityError ? <p className="mt-3 text-sm text-rose-300">{availabilityError}</p> : null}
          {submitError && !selectedSlot ? <p className="mt-3 text-sm text-rose-300">{submitError}</p> : null}
          {!availabilityLoading && !availabilityError && availability && visibleSlots.length === 0 ? (
            <p className="mt-3 text-sm text-stone-300">No hay horarios disponibles para esa fecha.</p>
          ) : null}
          <div className="mt-3 grid grid-cols-2 gap-2">
            {visibleSlots.map((slot) => {
              const slotKey = `${slot.professionalId}:${slot.horaInicio}`;
              const isUnavailable = slot.unavailable;
              return (
                <button
                  key={slotKey}
                  type="button"
                  onClick={() => {
                    if (!isUnavailable) {
                      setSubmitError(null);
                      setSelectedSlotKey(slotKey);
                    }
                  }}
                  disabled={isUnavailable}
                  className={`min-w-0 rounded-2xl border px-4 py-3 text-left text-sm disabled:cursor-not-allowed ${isUnavailable ? 'border-stone-500/40 bg-stone-700/30 text-stone-400' : selectedSlotKey === slotKey ? 'border-transparent text-white' : 'border-white/10 bg-[#100d0c] text-stone-200'}`}
                  style={!isUnavailable && selectedSlotKey === slotKey ? { backgroundColor: primaryColor } : undefined}
                >
                  <span className="block break-words font-semibold">{slot.horaInicio} - {slot.horaFin}</span>
                  <span className="mt-1 block break-words text-xs opacity-75">{slot.professionalName}</span>
                  {isUnavailable ? <span className="mt-2 block text-[11px] font-semibold uppercase tracking-[0.16em] text-stone-400">No disponible</span> : null}
                </button>
              );
            })}
          </div>
        </div>
      </div>
    );
  }

  function renderCustomerFormSection(mode: 'desktop' | 'mobile') {
    return (
      <div className="min-w-0 space-y-3 rounded-[1.25rem] border border-white/10 bg-white/5 p-4">
        <p className="text-xs uppercase tracking-[0.18em] text-white/45">Tus datos</p>
        <div className="grid gap-3 sm:grid-cols-2">
          <input
            value={customer.customerName}
            onChange={(event) => setCustomer((current) => ({ ...current, customerName: event.target.value }))}
            placeholder="Nombre y apellido"
            className="min-w-0 rounded-2xl border border-white/10 bg-[#171513] px-4 py-3 text-sm text-white outline-none sm:col-span-2"
          />
          <input
            value={customer.customerPhone}
            onChange={(event) => {
              setSubmitError((current) => current === INVALID_PUBLIC_PHONE_MESSAGE ? null : current);
              setCustomer((current) => ({ ...current, customerPhone: event.target.value }));
            }}
            aria-label="WhatsApp o teléfono"
            placeholder="Ej: +54 9 291 123 4567"
            className="min-w-0 rounded-2xl border border-white/10 bg-[#171513] px-4 py-3 text-sm text-white outline-none"
          />
          <input
            type="email"
            value={customer.customerEmail}
            onChange={(event) => setCustomer((current) => ({ ...current, customerEmail: event.target.value }))}
            placeholder="Email"
            className="min-w-0 rounded-2xl border border-white/10 bg-[#171513] px-4 py-3 text-sm text-white outline-none"
          />
          <textarea
            value={customer.message}
            onChange={(event) => setCustomer((current) => ({ ...current, message: event.target.value }))}
            placeholder="Mensaje o nota"
            className="min-h-[100px] min-w-0 rounded-2xl border border-white/10 bg-[#171513] px-4 py-3 text-sm text-white outline-none sm:col-span-2"
          />
        </div>

        <label className="flex items-center gap-3 text-sm text-stone-200">
          <input
            type="checkbox"
            checked={customer.acceptsTransactionalNotifications}
            onChange={(event) => setCustomer((current) => ({ ...current, acceptsTransactionalNotifications: event.target.checked }))}
          />
          Acepto recibir avisos relacionados con esta reserva.
        </label>
        {settings.publicBookingAskMarketingConsent ? (
          <label className="flex items-center gap-3 text-sm text-stone-200">
            <input
              type="checkbox"
              checked={customer.acceptsMarketingNotifications}
              onChange={(event) => setCustomer((current) => ({ ...current, acceptsMarketingNotifications: event.target.checked }))}
            />
            Quiero recibir promociones y novedades.
          </label>
        ) : null}

        <p className="text-xs text-stone-300">Ingresá el número con código de país y área.</p>

        {submitError ? <p className="text-sm text-rose-300">{submitError}</p> : null}
        {successMessage ? <p className="text-sm text-emerald-300">{successMessage}</p> : null}

        {mode === 'desktop' ? (
          <button
            type="button"
            onClick={() => {
              if (!validateCustomerPhone()) {
                return;
              }
              setBookingStep('confirm');
            }}
            disabled={!canAdvanceToConfirm}
            className="rounded-full px-5 py-3 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-45"
            style={{ backgroundColor: primaryColor }}
          >
            Revisar resumen
          </button>
        ) : (
          <button
            type="button"
            onClick={() => {
              void handleSubmitBooking();
            }}
            disabled={submitting || !canAdvanceToConfirm}
            className="w-full rounded-full px-5 py-3 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-45 sm:w-auto"
            style={{ backgroundColor: primaryColor }}
          >
            {submitting ? 'Procesando...' : activeMode === 'CALENDAR_AUTO' ? 'Confirmar reserva' : opensWhatsappAtEnd ? 'Enviar por WhatsApp' : 'Enviar solicitud'}
          </button>
        )}
      </div>
    );
  }

  function renderSummaryCards() {
    return (
      <div className="grid gap-4 md:grid-cols-2">
        <div className="min-w-0 rounded-[1.25rem] border border-white/10 bg-[#171513] p-4">
          <p className="text-xs uppercase tracking-[0.18em] text-white/45">Profesional</p>
          <p className="mt-2 break-words text-lg font-semibold text-white">{selectedProfessional?.displayName}</p>
          <p className="mt-1 break-words text-sm text-white/70">{selectedProfessional?.publicRole || 'Especialidad no definida'}</p>
        </div>
        <div className="min-w-0 rounded-[1.25rem] border border-white/10 bg-[#171513] p-4">
          <p className="text-xs uppercase tracking-[0.18em] text-white/45">Sucursal</p>
          <p className="mt-2 break-words text-lg font-semibold text-white">{selectedBranch?.name ?? 'Sin sucursal'}</p>
          {selectedBranch?.address ? <p className="mt-1 break-words text-sm text-white/70">{selectedBranch.address}</p> : null}
          {selectedBranch?.phone ? <p className="mt-1 break-all text-sm text-white/70">{selectedBranch.phone}</p> : null}
        </div>
        <div className="min-w-0 rounded-[1.25rem] border border-white/10 bg-[#171513] p-4">
          <p className="text-xs uppercase tracking-[0.18em] text-white/45">Servicio</p>
          <p className="mt-2 break-words text-lg font-semibold text-white">{selectedServices.map((service) => service.name).join(' + ')}</p>
          <p className="mt-1 break-words text-sm text-white/70">
            {selectedServices.length > 0 ? `${selectedServiceSummary.totalDurationMinutes} min` : ''}
            {selectedServices.length > 0 && bookingConfig.showPrices ? ` · ${formatCurrency(selectedServiceSummary.totalEstimatedPrice)}` : ''}
          </p>
          <p className="mt-3 break-words text-sm text-white/80">
            {selectedSlot ? `${selectedDate} · ${selectedSlot.horaInicio}` : 'Sin horario'}
          </p>
        </div>
        <div className="min-w-0 rounded-[1.25rem] border border-white/10 bg-[#171513] p-4 md:col-span-2">
          <p className="text-xs uppercase tracking-[0.18em] text-white/45">Cliente</p>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <p className="break-words text-sm text-white"><span className="text-white/50">Nombre:</span> {customer.customerName || 'Sin completar'}</p>
            <p className="break-all text-sm text-white"><span className="text-white/50">Teléfono:</span> {customer.customerPhone || 'No informado'}</p>
            <p className="break-all text-sm text-white"><span className="text-white/50">Email:</span> {customer.customerEmail || 'No informado'}</p>
            <p className="break-words text-sm text-white"><span className="text-white/50">Modo:</span> {getBookingModeLabel(opensWhatsappAtEnd ? 'WHATSAPP' : activeMode)}</p>
          </div>
          {customer.message ? <p className="mt-3 break-words text-sm text-white/80">{customer.message}</p> : null}
        </div>
      </div>
    );
  }

  function renderMobileBookingWizard() {
    const currentStepNumber = mobileBookingSteps.indexOf(mobileBookingStep) + 1;

    return (
      <div className="space-y-4 lg:hidden">
        <div className="rounded-[1.25rem] border border-white/10 bg-white/5 p-4">
          <p className="text-xs uppercase tracking-[0.18em] text-white/45">Paso {currentStepNumber} de 4</p>
          <h3 className="mt-2 text-lg font-semibold text-white">{mobileBookingStepLabels[mobileBookingStep]}</h3>
        </div>

        {mobileBookingStep === 'barber' ? renderProfessionalSelectionSection() : null}
        {mobileBookingStep === 'services' ? renderServicesSelectionSection() : null}
        {mobileBookingStep === 'datetime' ? renderDateTimeSelectionSection() : null}
        {mobileBookingStep === 'summary' ? (
          <div className="space-y-4">
            <div className="rounded-[1.5rem] border border-white/10 bg-white/5 p-5">
              <p className="text-xs uppercase tracking-[0.18em] text-white/45">Resumen</p>
              <div className="mt-4">{renderSummaryCards()}</div>
            </div>
            {renderCustomerFormSection('mobile')}
          </div>
        ) : null}

        <div className="flex flex-col gap-3 sm:flex-row sm:justify-between">
          {mobileBookingStep !== 'barber' ? (
            <button
              type="button"
              onClick={goToPreviousMobileStep}
              className="w-full rounded-full border border-white/10 px-5 py-3 text-sm font-semibold text-white sm:w-auto"
            >
              Atrás
            </button>
          ) : null}
          {mobileBookingStep !== 'summary' ? (
            <button
              type="button"
              onClick={goToNextMobileStep}
              disabled={!canContinueFromStep(mobileBookingStep)}
              className="w-full rounded-full px-5 py-3 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-45 sm:ml-auto sm:w-auto"
              style={{ backgroundColor: primaryColor }}
            >
              Continuar
            </button>
          ) : null}
        </div>
      </div>
    );
  }

  function renderSelectionStep() {
    if (isMobileLayout) {
      return renderMobileBookingWizard();
    }

    return (
      <div className="grid gap-4 lg:grid-cols-[minmax(0,0.42fr),minmax(0,0.58fr)]">
        {renderProfessionalSelectionSection()}

        <div className="min-w-0 space-y-4 rounded-[1.5rem] border border-white/10 bg-white/5 p-4">
          {renderServicesSelectionSection()}
          {selectedServices.length > 0 ? renderDateTimeSelectionSection() : null}
          {Boolean(selectedServices.length > 0 && selectedSlot) ? renderCustomerFormSection('desktop') : null}
        </div>
      </div>
    );
  }

  function renderConfirmationStep() {
    return (
      <div className="rounded-[1.5rem] border border-white/10 bg-white/5 p-5">
        <p className="text-xs uppercase tracking-[0.18em] text-white/45">Resumen</p>
        <div className="mt-4">{renderSummaryCards()}</div>

        {submitError ? <p className="mt-4 text-sm text-rose-300">{submitError}</p> : null}
        {successMessage ? <p className="mt-4 text-sm text-emerald-300">{successMessage}</p> : null}

        <div className="mt-5 flex flex-wrap gap-3">
          <button
            type="button"
            onClick={() => setBookingStep('selection')}
            className="rounded-full border border-white/10 px-5 py-3 text-sm font-semibold text-white"
          >
            Volver a editar
          </button>
          <button
            type="button"
            onClick={() => {
              void handleSubmitBooking();
            }}
            disabled={submitting || !canAdvanceToConfirm}
            className="rounded-full px-5 py-3 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-45"
            style={{ backgroundColor: primaryColor }}
          >
            {submitting ? 'Procesando...' : activeMode === 'CALENDAR_AUTO' ? 'Confirmar reserva' : opensWhatsappAtEnd ? 'Preparar WhatsApp' : 'Enviar solicitud'}
          </button>
        </div>
      </div>
    );
  }

  function renderWhatsappHandoffStep() {
    if (!whatsappHandoff) {
      return null;
    }

    const handoffUrl = isValidWhatsappHandoffUrl(whatsappHandoff.whatsappUrl)
      ? whatsappHandoff.whatsappUrl
      : null;

    return (
      <div className="rounded-[1.5rem] border border-white/10 bg-white/5 p-5">
        <p className="text-xs uppercase tracking-[0.18em] text-white/45">Continuidad</p>
        <h3 className="mt-3 text-2xl font-semibold text-white">Confirmá tu solicitud por WhatsApp</h3>
        <p className="mt-3 max-w-2xl text-sm leading-7 text-white/80">
          Te preparamos un mensaje con el resumen de tu turno. Revisalo y tocá Enviar en WhatsApp para que el negocio reciba tu solicitud.
        </p>

        <div className="mt-4 rounded-[1.25rem] border border-white/10 bg-[#171513] p-4">
          <p className="text-xs uppercase tracking-[0.18em] text-white/45">Código</p>
          <p className="mt-2 text-lg font-semibold text-white">{whatsappHandoff.publicRef}</p>
          <p className="mt-2 text-sm text-white/70 whitespace-pre-line">{whatsappHandoff.whatsappMessage}</p>
        </div>

        <div className="mt-5 flex flex-wrap gap-3">
          {handoffUrl ? (
            <a
              href={handoffUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="rounded-full px-5 py-3 text-sm font-semibold text-white"
              style={{ backgroundColor: primaryColor }}
            >
              Enviar por WhatsApp
            </a>
          ) : (
            <div className="space-y-2">
              <span
                className="inline-flex rounded-full px-5 py-3 text-sm font-semibold text-white opacity-45"
                style={{ backgroundColor: primaryColor }}
              >
                Enviar por WhatsApp
              </span>
              <p className="text-sm text-rose-200">No pudimos preparar el enlace de WhatsApp. Probá nuevamente o contactá al negocio.</p>
            </div>
          )}
          <button
            type="button"
            onClick={() => setBookingStep('selection')}
            className="rounded-full border border-white/10 px-5 py-3 text-sm font-semibold text-white"
          >
            Volver a editar
          </button>
        </div>
      </div>
    );
  }

  async function handleSubmitBooking() {
    if (!selectedService || !selectedBranch || selectedServices.length === 0 || !selectedSlot || !hasRequiredCustomerFields()) {
      return;
    }

    try {
      setSubmitting(true);
      setSubmitError(null);
      setSuccessMessage(null);

      if (!validateCustomerPhone()) {
        return;
      }

      if (opensWhatsappAtEnd && bookingConfig.whatsappDestination === 'BUSINESS' && !bookingConfig.whatsapp) {
        setSubmitError('Configurá el WhatsApp del negocio.');
        return;
      }

      if (activeMode === 'CALENDAR_AUTO') {
        const holdResponse = await api.post<PublicBookingHoldResponse>(`/public/landing/by-slug/${data.account.publicSlug}/booking-holds`, {
          serviceId: selectedService.serviceId,
          serviceIds: selectedServiceIds,
          sucursalId: selectedBranch.sucursalId,
          barberId: selectedSlot.professionalId,
          startsAt: selectedSlot.startsAtUtc,
          anyBarber,
        });

        const bookingResponse = await api.post<PublicBookingResponse>(`/public/landing/by-slug/${data.account.publicSlug}/bookings`, {
          holdId: holdResponse.data.hold.id,
          serviceId: selectedService.serviceId,
          serviceIds: selectedServiceIds,
          customerName: customer.customerName,
          customerPhone: customer.customerPhone,
          customerEmail: customer.customerEmail || null,
          acceptsTransactionalNotifications: customer.acceptsTransactionalNotifications,
          acceptsMarketingNotifications: customer.acceptsMarketingNotifications,
          preferredChannel: null,
        });

        const businessWhatsappUrl = usesBusinessWhatsappAtEnd
          ? buildBusinessWhatsappConversationUrl({
              dateLabel: bookingResponse.data.turno.date,
              timeLabel: bookingResponse.data.turno.horaInicio,
            })
          : null;

        if (usesBusinessWhatsappAtEnd && businessWhatsappUrl) {
          openWhatsappUrl(businessWhatsappUrl);
          setSuccessMessage(`Reserva confirmada para el ${bookingResponse.data.turno.date} a las ${bookingResponse.data.turno.horaInicio}. Te abrimos WhatsApp para continuar la conversación.`);
        } else {
          setSuccessMessage(`Reserva confirmada para el ${bookingResponse.data.turno.date} a las ${bookingResponse.data.turno.horaInicio}.`);
        }
        resetBookingSelection();
        return;
      }

      if (activeMode === 'CALENDAR_REQUEST') {
        const bookingResponse = await api.post<PublicBookingResponse>(`/public/landing/by-slug/${data.account.publicSlug}/bookings`, {
          serviceId: selectedService.serviceId,
          serviceIds: selectedServiceIds,
          sucursalId: selectedBranch.sucursalId,
          barberId: selectedSlot.professionalId,
          requestedStartsAt: selectedSlot.startsAtUtc,
          customerName: customer.customerName,
          customerPhone: customer.customerPhone,
          customerEmail: customer.customerEmail || null,
          message: customer.message || null,
          acceptsTransactionalNotifications: customer.acceptsTransactionalNotifications,
          acceptsMarketingNotifications: customer.acceptsMarketingNotifications,
          preferredChannel: null,
          anyBarber,
        });

        setSuccessMessage(`Reserva recibida para el ${bookingResponse.data.turno.date} a las ${bookingResponse.data.turno.horaInicio}. Quedó pendiente de aprobación por la barbería.`);
        resetBookingSelection();
        return;
      }

      const requestResponse = await api.post<PublicBookingRequestResponse>(`/public/landing/by-slug/${data.account.publicSlug}/booking-requests`, {
        serviceId: selectedService.serviceId,
        serviceIds: selectedServiceIds,
        sucursalId: selectedBranch.sucursalId,
        barberId: selectedSlot.professionalId,
        requestedStartsAt: selectedSlot.startsAtUtc,
        customerName: customer.customerName,
        customerPhone: customer.customerPhone,
        customerEmail: customer.customerEmail || null,
        message: customer.message || null,
        acceptsTransactionalNotifications: customer.acceptsTransactionalNotifications,
        acceptsMarketingNotifications: customer.acceptsMarketingNotifications,
        preferredChannel: null,
        anyBarber,
      });

      if (usesAssistedWhatsappFlow && requestResponse.data.handoff) {
        if (requestResponse.data.handoff.whatsappUrl && !isValidWhatsappHandoffUrl(requestResponse.data.handoff.whatsappUrl)) {
          console.warn('Public booking handoff returned an invalid WhatsApp URL.', requestResponse.data.handoff.whatsappUrl);
        }
        setWhatsappHandoff(requestResponse.data.handoff);
        setBookingStep('handoff');
        setSuccessMessage(null);
        return;
      }

      const businessWhatsappUrl = usesBusinessWhatsappAtEnd
        ? buildBusinessWhatsappConversationUrl({
            publicRef: requestResponse.data.request.publicRef ?? null,
          })
        : null;

      if (usesBusinessWhatsappAtEnd && businessWhatsappUrl) {
        openWhatsappUrl(businessWhatsappUrl);
        setSuccessMessage('Solicitud enviada. Te abrimos WhatsApp para continuar la conversación con el negocio.');
        resetBookingSelection();
        return;
      }

      setSuccessMessage('Solicitud enviada. Quedó pendiente de aprobación por la barbería.');
      resetBookingSelection();
    } catch (error: unknown) {
      const message = typeof error === 'object' && error !== null && 'response' in error
        ? ((error as { response?: { data?: { message?: string } } }).response?.data?.message ?? null)
        : null;
      if (message === 'El horario solicitado ya no está disponible.' && selectedSlot) {
        const unavailableKey = `${selectedSlot.professionalId}:${selectedSlot.horaInicio}`;

        setAvailability((current) => {
          if (!current) {
            return current;
          }

          const slotExists = current.slots.some((slot) => `${slot.professionalId}:${slot.horaInicio}` === unavailableKey);

          return {
            ...current,
            slots: slotExists
              ? current.slots.map((slot) => (
                  `${slot.professionalId}:${slot.horaInicio}` === unavailableKey
                    ? { ...slot, status: 'UNAVAILABLE' as const }
                    : slot
                ))
              : [
                  {
                    horaInicio: selectedSlot.horaInicio,
                    horaFin: selectedSlot.horaFin,
                    professionalId: selectedSlot.professionalId,
                    professionalName: selectedSlot.professionalName,
                    status: 'UNAVAILABLE' as const,
                    startsAtUtc: selectedSlot.startsAtUtc,
                    endsAtUtc: selectedSlot.endsAtUtc,
                    displayDate: selectedSlot.displayDate,
                    displayTime: selectedSlot.displayTime,
                    timezone: selectedSlot.timezone,
                    label: selectedSlot.label,
                  },
                  ...current.slots,
                ],
          };
        });
        setUnavailableSlotsByDate((current) => {
          const nextForDate = [
            ...(current[selectedDate] ?? []).filter((slot) => slot.key !== unavailableKey),
            {
              key: unavailableKey,
              date: selectedDate,
              horaInicio: selectedSlot.horaInicio,
              horaFin: selectedSlot.horaFin,
              professionalId: selectedSlot.professionalId,
              professionalName: selectedSlot.professionalName,
            },
          ];

          return {
            ...current,
            [selectedDate]: nextForDate,
          };
        });
        setSelectedSlotKey('');
        setBookingStep('selection');
        setSubmitError('Ese horario acaba de ocuparse. Te lo marcamos en gris para que elijas otro disponible.');
        return;
      }
      setSubmitError(message ?? 'No pudimos registrar la reserva publica.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="rounded-[2rem] border border-white/10 bg-[#120f0c]/90 p-5 text-white shadow-2xl backdrop-blur-sm">
      <div className="flex items-start justify-between gap-4">
        <div>
          <p className="text-[11px] uppercase tracking-[0.24em] text-white/45">Reservas publicas</p>
          <h2 className="mt-2 text-2xl font-semibold">{bookingHeader.title}</h2>
        </div>
        <span className="rounded-full border border-white/15 px-3 py-1 text-[10px] font-semibold uppercase tracking-[0.18em] text-white/65">
          {bookingHeader.badge}
        </span>
      </div>

      <div className="mt-5 space-y-4">
        {bookingStep === 'selection' ? renderSelectionStep() : bookingStep === 'confirm' ? renderConfirmationStep() : renderWhatsappHandoffStep()}
      </div>
    </div>
  );
}

export function PublicLandingPage({ publicSlug: propPublicSlug }: { publicSlug?: string | null }) {
  const { publicSlug: routePublicSlug } = useParams();
  const location = useLocation();
  const [data, setData] = useState<PublicLandingResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedCategory, setSelectedCategory] = useState<string | null>(null);

  const resolvedSlug = resolvePublicLandingSlug({
    propPublicSlug,
    routePublicSlug,
    hostname: typeof window !== 'undefined' ? window.location.hostname : null,
  });
  const registerEntry = useMemo(() => resolveRegisterEntry(location.search), [location.search]);
  const registerLink = useMemo(() => buildRegisterPath({
    plan: 'PROFESSIONAL',
    referralCode: registerEntry.referralCode || undefined,
    benefitCode: registerEntry.benefitCode || undefined,
    campaignCode: registerEntry.campaignCode || undefined,
    specialtySlug: registerEntry.specialtySlug || undefined,
    prospectId: registerEntry.prospectId || undefined,
    utmSource: registerEntry.utmSource || undefined,
    utmMedium: registerEntry.utmMedium || undefined,
    utmCampaign: registerEntry.utmCampaign || undefined,
    utmContent: registerEntry.utmContent || undefined,
    utmTerm: registerEntry.utmTerm || undefined,
    fbclid: registerEntry.fbclid || undefined,
  }), [
    registerEntry.benefitCode,
    registerEntry.campaignCode,
    registerEntry.fbclid,
    registerEntry.prospectId,
    registerEntry.referralCode,
    registerEntry.specialtySlug,
    registerEntry.utmCampaign,
    registerEntry.utmContent,
    registerEntry.utmMedium,
    registerEntry.utmSource,
    registerEntry.utmTerm,
  ]);

  useEffect(() => {
    if (!resolvedSlug) {
      setLoading(false);
      setError('No encontramos una landing publica para esta direccion.');
      return;
    }

    let cancelled = false;
    setLoading(true);
    setError(null);

    void api
      .get<PublicLandingResponse>(`/public/landing/by-slug/${resolvedSlug}`)
      .then((response) => {
        if (cancelled) {
          return;
        }
        setData(response.data);
        setSelectedCategory(response.data.categories[0] ?? null);
      })
      .catch(() => {
        if (cancelled) {
          return;
        }
        setData(null);
        setError('No encontramos la landing solicitada o todavia no esta publicada.');
      })
      .finally(() => {
        if (!cancelled) {
          setLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [resolvedSlug]);

  const publicTheme = resolvePublicLandingTheme(data?.account);
  const primaryColor = data?.landing.primaryColor || publicTheme.primary;

  const heroStyle = useMemo(() => {
    const imageUrl = resolveAssetUrl(data?.landing.bannerImageUrl);
    if (imageUrl) {
      return {
        backgroundImage: `linear-gradient(135deg, ${hexToRgba(publicTheme.text, 0.84)}, ${hexToRgba(primaryColor, 0.56)}), url(${imageUrl})`,
        backgroundSize: 'cover',
        backgroundPosition: 'center',
      };
    }

    return {
      backgroundImage: `radial-gradient(circle at 20% 20%, ${primaryColor}22, transparent 32%), linear-gradient(135deg, ${publicTheme.text}, ${publicTheme.primary} 52%, ${publicTheme.background} 170%)`,
    };
  }, [data?.landing.bannerImageUrl, primaryColor, publicTheme.background, publicTheme.primary, publicTheme.text]);

  const visibleServices = useMemo(() => {
    if (!data) {
      return [] as PublicLandingResponse['services'];
    }
    return data.services.filter((service) => service.isPublicVisible && (selectedCategory ? service.category === selectedCategory : true));
  }, [data, selectedCategory]);

  const visibleProfessionals = useMemo(() => {
    if (!data) {
      return [] as PublicLandingResponse['professionals'];
    }
    return data.professionals.filter((professional) => professional.activeForPublicBooking && professional.acceptsPublicBookings);
  }, [data]);

  const activeBranches = useMemo(() => data?.branches.filter((branch) => branch.active) ?? [], [data]);

  const professionalGroups = useMemo(() => {
    if (!data) {
      return [] as Array<{ branch: PublicLandingResponse['branches'][number] | null; professionals: PublicLandingResponse['professionals'] }>;
    }

    const grouped = new Map<string, PublicLandingResponse['professionals']>();

    for (const professional of visibleProfessionals) {
      const current = grouped.get(professional.sucursalId) ?? [];
      current.push(professional);
      grouped.set(professional.sucursalId, current);
    }

    return Array.from(grouped.entries()).map(([branchId, professionals]) => ({
      branch: data.branches.find((branch) => branch.sucursalId === branchId) ?? null,
      professionals,
    }));
  }, [data, visibleProfessionals]);

  const bookingTargetId = activeBranches.length > 1 ? 'turno-branches' : 'estilistas';
  const heroWhatsappUrl = useMemo(() => buildDirectWhatsappUrl(data?.landing.booking.whatsapp ?? data?.landing.socialLinks.whatsapp), [data]);
  const assistantEntryUrl = data?.landing.booking.assistantEnabled ? data.landing.booking.assistantEntryUrl ?? null : null;

  if (loading) {
    return <div className="grid min-h-screen place-items-center bg-[radial-gradient(circle_at_top,_#f1e7d8,_#f7f1e7_40%,_#fcfbf7)] px-6 text-stone-500">Cargando landing publica...</div>;
  }

  if (!data) {
    return (
      <div className="grid min-h-screen place-items-center bg-[radial-gradient(circle_at_top,_#f1e7d8,_#f7f1e7_40%,_#fcfbf7)] px-6">
        <div className="w-full max-w-xl rounded-[2rem] border border-stone-200 bg-white p-8 text-center shadow-xl">
          <p className="text-sm uppercase tracking-[0.28em] text-[#9a5a2b]">Landing publica</p>
          <h1 className="mt-3 text-4xl font-semibold text-stone-900">Landing no disponible</h1>
          <p className="mt-4 text-sm leading-7 text-stone-600">{error ?? 'No encontramos una landing publicada para este slug.'}</p>
          <div className="mt-6 flex justify-center gap-3">
            <Link to="/login" className="rounded-2xl bg-stone-900 px-5 py-3 text-sm font-semibold text-white">Ir al login</Link>
            <Link to={registerLink} className="rounded-2xl border border-stone-300 px-5 py-3 text-sm font-semibold text-stone-700">Crear cuenta</Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <BrandThemeScope className="min-h-screen text-stone-900" theme={publicTheme} style={{ background: `linear-gradient(180deg, ${publicTheme.background} 0%, ${publicTheme.surface} 55%, ${publicTheme.primarySoft} 100%)` }}>
      <header className="sticky top-0 z-30 border-b border-stone-200/70 bg-[#f7efe5]/85 backdrop-blur-xl">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-6 py-4 md:px-10 lg:px-16">
          <a href="#home" className="flex items-center gap-3" onClick={(event) => {
            event.preventDefault();
            scrollToSection('home');
          }}>
            <div className="grid h-11 w-11 place-items-center rounded-2xl text-sm font-black text-white shadow-lg" style={{ backgroundColor: primaryColor }}>
              {getInitials(data.account.name).slice(0, 2) || 'BR'}
            </div>
            <div>
              <p className="text-[10px] uppercase tracking-[0.28em] text-stone-500">Barber Shop</p>
              <p className="text-sm font-semibold text-stone-900">{data.account.name}</p>
            </div>
          </a>

          <nav className="hidden items-center gap-6 text-sm font-semibold text-stone-700 md:flex">
            <a href="#home" onClick={(event) => {
              event.preventDefault();
              scrollToSection('home');
            }}>Home</a>
            <a href="#estilistas" onClick={(event) => {
              event.preventDefault();
              scrollToSection('estilistas');
            }}>Estilistas</a>
            <a href="#servicios" onClick={(event) => {
              event.preventDefault();
              scrollToSection('servicios');
            }}>Servicios</a>
            <a href="#contacto" onClick={(event) => {
              event.preventDefault();
              scrollToSection('contacto');
            }}>Contáctenos</a>
          </nav>

          {data.landing.booking.enabled && data.landing.booking.showBookingButton ? (
            assistantEntryUrl ? (
              <a
                href={assistantEntryUrl}
                target="_blank"
                rel="noreferrer"
                className="rounded-full px-5 py-3 text-sm font-semibold text-white shadow-lg transition hover:opacity-95"
                style={{ backgroundColor: primaryColor }}
              >
                Reservar por WhatsApp
              </a>
            ) : (
              <button
                type="button"
                onClick={() => scrollToSection(bookingTargetId)}
                className="rounded-full px-5 py-3 text-sm font-semibold text-white shadow-lg transition hover:opacity-95"
                style={{ backgroundColor: primaryColor }}
              >
                Reservar turno
              </button>
            )
          ) : null}
        </div>
      </header>

      <section id="home" className="relative overflow-hidden px-6 pb-14 pt-8 md:px-10 md:pb-20 lg:px-16 lg:pt-10">
        <div className="absolute inset-0 opacity-95" style={heroStyle} />
        <div className="absolute left-[-8rem] top-16 h-64 w-64 rounded-full blur-3xl" style={{ backgroundColor: hexToRgba(primaryColor, 0.24) }} />
        <div className="absolute right-[-5rem] top-10 h-72 w-72 rounded-full bg-white/10 blur-3xl" />
        <div className="absolute bottom-0 left-0 h-40 w-full bg-[linear-gradient(180deg,_transparent,_rgba(247,240,231,0.96))]" />

        <div className="relative mx-auto max-w-7xl">
          <div className="max-w-4xl rounded-[2.25rem] border border-white/10 bg-black/20 p-8 text-white shadow-2xl backdrop-blur-sm md:p-10">
            <p className="text-xs uppercase tracking-[0.38em] text-white/70">{resolvePublicLandingBadge(data.account)}</p>
            <h1 className="mt-4 text-5xl font-semibold leading-[0.95] md:text-6xl lg:text-7xl">{data.landing.title}</h1>
            <p className="mt-5 max-w-2xl text-base leading-8 text-white/82 md:text-lg">
              {data.landing.subtitle || 'Cortes, barba y experiencia de barbería contemporánea con presencia pública y agenda conectada a la operación real.'}
            </p>

            <div className="mt-8 flex flex-wrap gap-3">
              {data.landing.booking.enabled && data.landing.booking.showBookingButton ? (
                assistantEntryUrl ? (
                  <a
                    href={assistantEntryUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="rounded-full px-6 py-3 text-sm font-semibold text-white shadow-lg"
                    style={{ backgroundColor: primaryColor }}
                  >
                    Reservar por WhatsApp
                  </a>
                ) : (
                  <button
                    type="button"
                    onClick={() => scrollToSection(bookingTargetId)}
                    className="rounded-full px-6 py-3 text-sm font-semibold text-white shadow-lg"
                    style={{ backgroundColor: primaryColor }}
                  >
                    Reservar turno
                  </button>
                )
              ) : null}
              {data.landing.booking.showWhatsappButton && heroWhatsappUrl ? (
                <a
                  href={heroWhatsappUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="rounded-full border border-white/24 bg-black/15 px-6 py-3 text-sm font-semibold text-white transition hover:border-white/40 hover:bg-black/25"
                >
                  WhatsApp
                </a>
              ) : null}
              <button
                type="button"
                onClick={() => scrollToSection('servicios')}
                className="rounded-full border border-white/20 bg-white/10 px-6 py-3 text-sm font-semibold text-white"
              >
                Ver servicios
              </button>
            </div>

            {data.landing.bannerPhrase ? (
              <div className="mt-8 inline-flex max-w-xl flex-col rounded-[1.25rem] border border-white/12 bg-black/18 px-4 py-3 text-white/88">
                <span className="text-[10px] uppercase tracking-[0.24em] text-white/55">Frase destacada</span>
                <span className="mt-1 text-sm font-medium leading-6 text-white/88">{data.landing.bannerPhrase}</span>
              </div>
            ) : null}

            <SocialLinks links={data.landing.socialLinks} bookingWhatsapp={data.landing.booking.whatsapp} />
          </div>
        </div>
      </section>

      {data.landing.booking.showAboutSection ? (
        <section className="mx-auto grid max-w-7xl gap-6 px-6 pb-10 md:px-10 lg:grid-cols-[0.95fr,1.05fr] lg:px-16">
        <div className="rounded-[2rem] border border-stone-200 bg-white p-8 shadow-sm">
          <p className="text-sm uppercase tracking-[0.24em]" style={{ color: primaryColor }}>{data.landing.aboutEyebrow || 'Sobre la barbería'}</p>
          <h2 className="mt-3 text-4xl font-semibold text-stone-900">{data.landing.aboutTitle || 'Una presencia pública pensada para vender la experiencia'}</h2>
          <p className="mt-4 text-sm leading-8 text-stone-600">
            {data.landing.aboutText || `${data.account.name} combina estética, confianza y atención real en una landing pública donde la marca se presenta antes de la reserva.`}
          </p>
        </div>

        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          <div className="rounded-[2rem] border border-stone-200 bg-[#f8f1e7] p-6">
            <p className="text-xs uppercase tracking-[0.2em] text-stone-500">Marca</p>
            <p className="mt-3 text-2xl font-semibold text-stone-900">{data.landing.aboutMarca || 'Hero visual con CTA directo a turno'}</p>
          </div>
          <div className="rounded-[2rem] border border-stone-200 bg-[#fbf7f0] p-6">
            <p className="text-xs uppercase tracking-[0.2em] text-stone-500">Equipo</p>
            <p className="mt-3 text-2xl font-semibold text-stone-900">{data.landing.aboutEquipo || 'Staff visible por sucursal para generar confianza'}</p>
          </div>
          <div className="rounded-[2rem] border border-stone-200 bg-[#f0e6d8] p-6 md:col-span-2 xl:col-span-1">
            <p className="text-xs uppercase tracking-[0.2em] text-stone-500">Turnos</p>
            <p className="mt-3 text-2xl font-semibold text-stone-900">{data.landing.aboutTurnos || 'Reserva real, pero en una sección propia'}</p>
          </div>
        </div>
      </section>
      ) : null}

      {data.landing.booking.showBarbers ? (
        <section id="estilistas" className="mx-auto max-w-7xl px-6 py-4 md:px-10 md:py-5 lg:px-16 lg:py-5">
          <div className="flex flex-col gap-2 md:flex-row md:items-end md:justify-between">
            <div>
              <p className="text-sm uppercase tracking-[0.24em]" style={{ color: primaryColor }}>Equipo</p>
              <h2 className="mt-1 text-4xl font-semibold text-stone-900">Estilistas y especialistas</h2>
              <p className="mt-2 max-w-2xl text-sm leading-7 text-stone-600">
                Mostrá tu staff como parte del diferencial comercial. Cada profesional aparece con su rol visible.
              </p>
            </div>
            <button
              type="button"
              onClick={() => scrollToSection(bookingTargetId)}
              className="rounded-full border border-stone-300 bg-white px-4 py-2 text-sm font-semibold text-stone-800"
            >
              Ir a reservar
            </button>
          </div>

          <div className="mt-4 space-y-4">
            {professionalGroups.map((group) => (
              <div key={group.branch?.sucursalId ?? 'default'} className="rounded-[2rem] border border-stone-200 bg-white p-4 shadow-sm md:p-4">
                <div className="flex flex-col gap-1 md:flex-row md:items-center md:justify-between">
                  <div>
                    <h3 className="text-3xl font-semibold text-stone-900">{group.branch?.name ?? 'Equipo principal'}</h3>
                    {group.branch?.address ? <p className="mt-1 text-sm text-stone-600">{group.branch.address}</p> : null}
                  </div>
                </div>

                <div className="mt-4 grid gap-3 md:grid-cols-2 xl:grid-cols-3">
                  {group.professionals.map((professional) => (
                    <article key={professional.professionalId} className="overflow-hidden rounded-[1.75rem] border border-stone-200 bg-[#fbf8f2]">
                      <div className="flex flex-col items-start gap-3 px-4 py-4">
                        {professional.photoUrl ? (
                          <img src={resolveAssetUrl(professional.photoUrl) ?? undefined} alt={professional.displayName} className="h-40 w-40 rounded-[1.75rem] object-cover" />
                        ) : (
                          <div className="grid h-40 w-40 place-items-center rounded-[1.75rem] text-3xl font-semibold text-white" style={{ background: `linear-gradient(145deg, ${hexToRgba(primaryColor, 0.94)}, #1b1713)` }}>
                            {getInitials(professional.displayName) || 'BR'}
                          </div>
                        )}
                        <div>
                          <h4 className="text-2xl font-semibold text-stone-900">{professional.displayName}</h4>
                          <p className="mt-1 text-sm font-semibold" style={{ color: primaryColor }}>{professional.publicRole || 'Especialidad no definida'}</p>
                        </div>
                      </div>
                      <div className="border-t border-stone-200 px-4 py-3">
                        <p className="text-sm leading-6 text-stone-600">
                          {professional.bioShort || 'Perfil visible en la landing pública para reforzar confianza antes de reservar.'}
                        </p>
                      </div>
                    </article>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </section>
      ) : null}

      {data.landing.booking.showServices ? (
        <section id="servicios" className="mx-auto max-w-7xl px-6 py-12 md:px-10 lg:px-16">
          <div className="grid gap-8 lg:grid-cols-[0.42fr,0.58fr] lg:items-start">
            <div className="lg:sticky lg:top-28">
              <p className="text-sm uppercase tracking-[0.24em]" style={{ color: primaryColor }}>Servicios</p>
              <h2 className="mt-2 text-4xl font-semibold text-stone-900">Menú comercial con precios y foco visual</h2>
              <p className="mt-4 text-sm leading-8 text-stone-600">
                La reserva queda disponible, pero primero se presenta el catálogo de la barbería como una propuesta comercial clara.
              </p>

              <div className="mt-6 flex flex-wrap gap-2">
                {data.categories.map((category) => (
                  <button
                    key={category}
                    type="button"
                    onClick={() => setSelectedCategory(category)}
                    className={`rounded-full px-4 py-2 text-sm font-semibold ${selectedCategory === category ? 'text-white' : 'border border-stone-300 bg-white text-stone-700'}`}
                    style={selectedCategory === category ? { backgroundColor: primaryColor } : undefined}
                  >
                    {category}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid gap-4">
              {visibleServices.map((service, index) => (
                <article key={service.serviceId} className="grid gap-4 rounded-[2rem] border border-stone-200 bg-white p-6 shadow-sm md:grid-cols-[0.34fr,0.66fr] md:items-center md:p-7">
                  <div className="rounded-[1.6rem] p-5 text-white" style={{ background: index % 2 === 0 ? `linear-gradient(145deg, #17120f 0%, ${hexToRgba(primaryColor, 0.94)} 100%)` : `linear-gradient(145deg, #2c2118 0%, #0f0f0f 100%)` }}>
                    <p className="text-[11px] uppercase tracking-[0.24em] text-white/60">{service.category}</p>
                    <p className="mt-8 text-3xl font-semibold leading-tight">{service.name}</p>
                  </div>
                  <div>
                    <p className="text-sm leading-7 text-stone-600">{service.description || 'Servicio visible para comunicar la propuesta de valor de la barbería.'}</p>
                    <div className="mt-5 flex flex-wrap items-center gap-3 text-sm text-stone-600">
                      <span className="rounded-full bg-stone-100 px-4 py-2">{service.durationMinutes} min</span>
                      <span className="rounded-full bg-stone-100 px-4 py-2">{service.requiresApproval ? 'Con validación' : 'Reserva directa'}</span>
                    </div>
                    <div className="mt-5 flex items-center justify-between gap-4">
                      <strong className="text-2xl text-stone-900">
                        {data.landing.booking.showPrices && service.showPricePublicly ? formatCurrency(service.publicPrice) : 'Consultar precio'}
                      </strong>
                      <button
                        type="button"
                        onClick={() => scrollToSection(bookingTargetId)}
                        className="rounded-full border border-stone-300 px-4 py-2 text-sm font-semibold text-stone-800"
                      >
                        Reservar
                      </button>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          </div>
        </section>
      ) : null}

      <section id="turno" className="mx-auto max-w-7xl px-6 py-12 md:px-10 lg:px-16">
        <div className="mb-8 max-w-3xl space-y-4">
          <p className="text-sm uppercase tracking-[0.24em]" style={{ color: primaryColor }}>Turnos</p>
          <h2 className="text-4xl font-semibold text-stone-900">La reserva sigue disponible, pero ahora en un flujo más claro</h2>
          <p className="text-sm leading-8 text-stone-600">
            Elegí primero sucursal y profesional desde la columna izquierda. Después completás servicios y datos del lado derecho, y el cierre queda en un resumen limpio antes de confirmar.
          </p>
        </div>

        <div id="turno-branches">
          <PublicBookingPanel data={data} primaryColor={primaryColor} />
        </div>
      </section>

      {data.landing.booking.showGallery ? (
        <section className="mx-auto max-w-7xl px-6 py-12 md:px-10 lg:px-16">
          <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
            <div>
              <p className="text-sm uppercase tracking-[0.24em]" style={{ color: primaryColor }}>Galería</p>
              <h2 className="mt-2 text-4xl font-semibold text-stone-900">Campañas, looks y estilo de marca</h2>
            </div>
            <p className="max-w-xl text-sm leading-7 text-stone-600">
              Piezas visuales cargadas desde Configuración para reforzar estética, confianza y propuesta comercial.
            </p>
          </div>

          <div className="mt-8 grid gap-5 lg:grid-cols-3">
            {(data.landing.galleryItems.filter((item) => item.imageUrl || item.title || item.subtitle).length > 0
              ? data.landing.galleryItems
                .filter((item) => item.imageUrl || item.title || item.subtitle)
                .map((item, index) => ({ kind: 'uploaded' as const, item, index }))
              : galleryFallbackItems.map((item, index) => ({ kind: 'fallback' as const, item, index })))
              .map(({ kind, item, index }) => (
                <article key={`${item.title ?? 'gallery'}-${index}`} className="overflow-hidden rounded-[2rem] border border-stone-200 bg-white shadow-sm">
                  <div className="relative h-[34rem] bg-stone-200" style={kind === 'fallback' ? { background: item.gradient } : undefined}>
                    {kind === 'uploaded' && item.imageUrl ? <img src={resolveAssetUrl(item.imageUrl) ?? item.imageUrl ?? undefined} alt={item.title ?? `Galería ${index + 1}`} className="h-full w-full object-cover" /> : null}
                    <div className="absolute inset-0 bg-[linear-gradient(180deg,_rgba(15,15,15,0.02),_rgba(15,15,15,0.62))]" />
                    <div className="absolute bottom-5 left-5 right-5 rounded-[1.4rem] border border-white/15 bg-black/30 p-5 text-white backdrop-blur-sm">
                      <p className="text-[11px] uppercase tracking-[0.24em] text-white/70">{kind === 'uploaded' ? 'Editorial' : 'Galería lista para configurar'}</p>
                      <h3 className="mt-2 text-3xl font-semibold">{item.title || `Pieza ${index + 1}`}</h3>
                      {item.subtitle ? <p className="mt-3 text-sm leading-7 text-white/82">{item.subtitle}</p> : null}
                    </div>
                  </div>
                </article>
              ))}
          </div>
        </section>
      ) : null}

      <section id="contacto" className="mx-auto max-w-7xl px-6 py-12 md:px-10 lg:px-16">
        <div className="grid gap-6 lg:grid-cols-[0.9fr,1.1fr]">
          <div className="rounded-[2rem] border border-stone-200 bg-[#15110d] p-8 text-white shadow-2xl">
            <p className="text-sm uppercase tracking-[0.24em] text-white/55">Contacto</p>
            <h2 className="mt-3 text-4xl font-semibold">Visitá, escribinos o reservá online</h2>
            <p className="mt-4 text-sm leading-8 text-white/75">
              Centralizá la experiencia comercial de la barbería: contacto, ubicación, servicios y turno desde una sola web pública.
            </p>
            <div className="mt-6 space-y-3 text-sm text-white/78">
              {data.landing.contact.phone ? <p><strong className="text-white">Teléfono:</strong> {data.landing.contact.phone}</p> : null}
              {data.landing.contact.email ? <p><strong className="text-white">Email:</strong> {data.landing.contact.email}</p> : null}
              {data.landing.booking.showAddress && data.landing.contact.address ? <p><strong className="text-white">Dirección:</strong> {data.landing.contact.address}</p> : null}
              {data.landing.contact.city || data.landing.contact.province ? (
                <p><strong className="text-white">Zona:</strong> {[data.landing.contact.city, data.landing.contact.province].filter(Boolean).join(', ')}</p>
              ) : null}
            </div>
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            {activeBranches.length > 0 ? activeBranches.map((branch) => (
              <article key={branch.sucursalId} className="rounded-[2rem] border border-stone-200 bg-white p-6 shadow-sm">
                <p className="text-xs uppercase tracking-[0.22em] text-stone-500">Sucursal</p>
                <h3 className="mt-3 text-3xl font-semibold text-stone-900">{branch.name}</h3>
                {data.landing.booking.showAddress && branch.address ? <p className="mt-3 text-sm leading-7 text-stone-600">{branch.address}</p> : null}
                {branch.phone ? <p className="mt-2 text-sm text-stone-500">{branch.phone}</p> : null}
              </article>
            )) : (
              <article className="rounded-[2rem] border border-stone-200 bg-white p-6 shadow-sm md:col-span-2">
                <p className="text-xs uppercase tracking-[0.22em] text-stone-500">Contacto principal</p>
                <h3 className="mt-3 text-3xl font-semibold text-stone-900">{data.account.name}</h3>
                {data.landing.booking.showAddress && data.landing.contact.address ? <p className="mt-3 text-sm leading-7 text-stone-600">{data.landing.contact.address}</p> : null}
              </article>
            )}
          </div>
        </div>
      </section>

      <footer className="border-t border-stone-200 bg-[#f2e6d7] px-6 py-8 md:px-10 lg:px-16 lg:py-10">
        <div className="mx-auto max-w-7xl space-y-6 text-sm text-stone-600">
          <div className="flex flex-col gap-6 lg:flex-row lg:items-start lg:justify-between">
            <div className="max-w-xl">
              <p className="font-semibold text-stone-900">{data.account.name}</p>
              <p className="mt-2 leading-6 text-stone-600">Sitio web y reservas online impulsadas por <a href="https://turnogestor.com" target="_blank" rel="noopener noreferrer" className="font-semibold text-stone-900 underline decoration-stone-300 underline-offset-4 transition hover:text-copper">TurnoGestor</a>.</p>
            </div>

            <nav className="flex flex-wrap gap-x-5 gap-y-3 text-sm font-medium text-stone-700 lg:justify-end">
              <a href="#home" className="transition hover:text-stone-900" onClick={(event) => {
                event.preventDefault();
                scrollToSection('home');
              }}>Home</a>
              <a href="#servicios" className="transition hover:text-stone-900" onClick={(event) => {
                event.preventDefault();
                scrollToSection('servicios');
              }}>Servicios</a>
              <a href="#turno" className="transition hover:text-stone-900" onClick={(event) => {
                event.preventDefault();
                scrollToSection('turno');
              }}>Turno</a>
              <a href="#contacto" className="transition hover:text-stone-900" onClick={(event) => {
                event.preventDefault();
                scrollToSection('contacto');
              }}>Contacto</a>
            </nav>
          </div>

          <div className="flex flex-col gap-4 rounded-[1.5rem] border border-stone-200/80 bg-white/45 px-4 py-4 backdrop-blur-sm md:px-5 md:py-5 lg:flex-row lg:items-center lg:justify-between">
            <div className="max-w-2xl space-y-2">
              <p className="text-xs font-semibold uppercase tracking-[0.22em] text-stone-500">Powered by TurnoGestor</p>
              <p className="text-sm leading-6 text-stone-700">Ayuda a peluquerías, barberías y salones a gestionar turnos, caja, y mucho más.</p>
            </div>

            <a
              href="https://turnogestor.com"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center justify-center rounded-full border border-stone-300 bg-white px-4 py-2.5 text-sm font-semibold text-stone-900 transition hover:border-copper/45 hover:bg-stone-50 hover:text-copper lg:shrink-0"
            >
              Conocer TurnoGestor
            </a>
          </div>
        </div>
      </footer>

      <LandingAssistantWidget
        slug={data.account.publicSlug}
        assistant={data.landing.assistant}
        salonName={data.account.name || data.landing.title}
        openWhatsappUrl={data.landing.booking.assistantEntryUrl
          ?? (normalizeWhatsappPhone(data.landing.booking.whatsapp ?? null)
            ? buildWhatsappBookingUrl(
              normalizeWhatsappPhone(data.landing.booking.whatsapp ?? null)!,
              data.landing.booking.whatsappText || 'Quiero reservar un turno.',
            )
            : null)}
      />
    </BrandThemeScope>
  );
}
