import { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { buildWhatsappBookingMessage, buildWhatsappBookingUrl } from '@barberia/shared';
import { api, resolveAssetUrl } from '../lib/api';
import { resolveLandingSlugFromHost } from '../lib/publicLanding';

type BookingMode = 'WHATSAPP' | 'CALENDAR_REQUEST' | 'CALENDAR_AUTO';

type PublicLandingResponse = {
  account: {
    id: string;
    name: string;
    slug: string;
    publicSlug: string;
    plan: 'INITIAL' | 'PROFESSIONAL' | 'MULTI_BRANCH';
    publicBookingEnabled: boolean;
    bookingPath: string;
  };
  landing: {
    title: string;
    subtitle?: string | null;
    bannerImageUrl?: string | null;
    bannerPhrase?: string | null;
    aboutText?: string | null;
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
      whatsapp?: string | null;
      whatsappText?: string | null;
      showPrices: boolean;
      showBarbers: boolean;
      showServices: boolean;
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
  professionals: PublicLandingResponse['professionals'];
  slots: Array<{
    horaInicio: string;
    horaFin: string;
    professionalId: string;
    professionalName: string;
  }>;
  settings: PublicLandingResponse['landing']['booking']['settings'] & {
    publicBookingHoldMinutes: number;
  };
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
  };
  branch: {
    sucursalId: string;
    name: string;
  };
  service: PublicLandingResponse['services'][number];
};

type PublicBookingLeadResponse = {
  lead: {
    id: string;
    status: string;
    createdAt: string;
  };
};

type CustomerForm = {
  customerName: string;
  customerPhone: string;
  customerEmail: string;
  message: string;
  acceptsTransactionalNotifications: boolean;
  acceptsMarketingNotifications: boolean;
};

function getTodayString() {
  return new Date().toISOString().slice(0, 10);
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

function combineDateAndTime(date: string, time: string) {
  return new Date(`${date}T${time}:00`).toISOString();
}

function SocialLinks({ links }: { links: PublicLandingResponse['landing']['socialLinks'] }) {
  const items = [
    links.instagram ? { label: 'Instagram', href: links.instagram } : null,
    links.facebook ? { label: 'Facebook', href: links.facebook } : null,
    links.tiktok ? { label: 'TikTok', href: links.tiktok } : null,
    links.website ? { label: 'Sitio', href: links.website } : null,
    links.whatsapp ? { label: 'WhatsApp', href: links.whatsapp } : null,
  ].filter(Boolean) as Array<{ label: string; href: string }>;

  if (items.length === 0) {
    return null;
  }

  return (
    <div className="mt-6 flex flex-wrap gap-3">
      {items.map((item) => (
        <a
          key={item.label}
          href={item.href}
          target="_blank"
          rel="noreferrer"
          className="rounded-full border border-white/15 bg-white/10 px-4 py-2 text-xs font-semibold uppercase tracking-[0.16em] text-white/85"
        >
          {item.label}
        </a>
      ))}
    </div>
  );
}

function PublicBookingPanel({ data, primaryColor }: { data: PublicLandingResponse; primaryColor: string }) {
  const bookingConfig = data.landing.booking;
  const settings = bookingConfig.settings;
  const activeMode = bookingConfig.mode;
  const bookableBranches = data.branches.filter((branch) => branch.active);
  const visibleServices = data.services.filter((service) => service.isPublicVisible && service.isPublicBookable);

  const [selectedBranchId, setSelectedBranchId] = useState(bookableBranches[0]?.sucursalId ?? '');
  const [selectedServiceId, setSelectedServiceId] = useState('');
  const [selectedProfessionalId, setSelectedProfessionalId] = useState('');
  const [selectedDate, setSelectedDate] = useState(getTodayString());
  const [selectedSlotKey, setSelectedSlotKey] = useState('');
  const [anyBarber, setAnyBarber] = useState(false);
  const [availability, setAvailability] = useState<PublicAvailabilityResponse | null>(null);
  const [availabilityLoading, setAvailabilityLoading] = useState(false);
  const [availabilityError, setAvailabilityError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [customer, setCustomer] = useState<CustomerForm>({
    customerName: '',
    customerPhone: '',
    customerEmail: '',
    message: '',
    acceptsTransactionalNotifications: !settings.publicBookingRequireTransactionalConsent,
    acceptsMarketingNotifications: false,
  });

  const selectedBranch = useMemo(
    () => bookableBranches.find((branch) => branch.sucursalId === selectedBranchId) ?? bookableBranches[0] ?? null,
    [bookableBranches, selectedBranchId],
  );

  const selectedService = useMemo(
    () => visibleServices.find((service) => service.serviceId === selectedServiceId) ?? null,
    [selectedServiceId, visibleServices],
  );

  const branchProfessionals = useMemo(() => {
    return data.professionals.filter((professional) => {
      if (!professional.activeForPublicBooking || !professional.acceptsPublicBookings) {
        return false;
      }
      if (selectedBranch && professional.sucursalId !== selectedBranch.sucursalId) {
        return false;
      }
      if (selectedService && !professional.serviceIds.includes(selectedService.serviceId)) {
        return false;
      }
      return true;
    });
  }, [data.professionals, selectedBranch, selectedService]);

  const selectableProfessionals = useMemo(
    () => branchProfessionals.filter((professional) => professional.publicCanChoose),
    [branchProfessionals],
  );

  const selectedProfessional = useMemo(
    () => branchProfessionals.find((professional) => professional.professionalId === selectedProfessionalId) ?? null,
    [branchProfessionals, selectedProfessionalId],
  );

  const selectedSlot = useMemo(
    () => availability?.slots.find((slot) => `${slot.professionalId}:${slot.horaInicio}` === selectedSlotKey) ?? null,
    [availability, selectedSlotKey],
  );

  const canChooseBarber = settings.publicBookingAllowChooseBarber && selectableProfessionals.length > 0;
  const canChooseBranch = settings.publicBookingAllowChooseBranch && bookableBranches.length > 1;

  useEffect(() => {
    setSelectedSlotKey('');
    setSuccessMessage(null);
    setSubmitError(null);
  }, [selectedBranchId, selectedServiceId, selectedProfessionalId, selectedDate, anyBarber]);

  useEffect(() => {
    if (!selectedBranchId && bookableBranches[0]) {
      setSelectedBranchId(bookableBranches[0].sucursalId);
    }
  }, [bookableBranches, selectedBranchId]);

  useEffect(() => {
    if (!selectedService) {
      setAvailability(null);
      setAvailabilityError(null);
      return;
    }

    if (activeMode === 'WHATSAPP') {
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
      serviceId: selectedService.serviceId,
      sucursalId: selectedBranch.sucursalId,
    });

    if (canChooseBarber && selectedProfessionalId) {
      params.set('barberId', selectedProfessionalId);
    }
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
    activeMode,
    canChooseBarber,
    data.account.publicSlug,
    selectedBranch,
    selectedDate,
    selectedProfessionalId,
    selectedService,
    settings.publicBookingAllowAnyBarber,
    anyBarber,
  ]);

  const whatsappUrl = useMemo(() => {
    if (activeMode !== 'WHATSAPP' || !bookingConfig.whatsapp || !selectedService) {
      return null;
    }

    const message = buildWhatsappBookingMessage({
      customerName: customer.customerName || null,
      professionalName: selectedProfessional?.displayName ?? (anyBarber ? 'Cualquier profesional disponible' : 'Profesional a definir'),
      serviceNames: [selectedService.name],
      totalDurationMinutes: selectedService.durationMinutes,
      totalEstimatedPrice: selectedService.publicPrice,
      branchName: selectedBranch?.name ?? null,
      branchAddress: selectedBranch?.address ?? null,
    });

    return buildWhatsappBookingUrl(
      bookingConfig.whatsapp,
      [bookingConfig.whatsappText?.trim(), customer.message.trim(), message].filter(Boolean).join('\n\n'),
    );
  }, [activeMode, anyBarber, bookingConfig.whatsapp, bookingConfig.whatsappText, customer.customerName, customer.message, selectedBranch, selectedProfessional, selectedService]);

  function isCustomerValid() {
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

  async function handleContinueWhatsapp() {
    if (!selectedService || !selectedBranch || !isCustomerValid() || !whatsappUrl) {
      return;
    }

    try {
      setSubmitting(true);
      setSubmitError(null);
      await api.post<PublicBookingLeadResponse>(`/public/landing/by-slug/${data.account.publicSlug}/whatsapp-leads`, {
        serviceId: selectedService.serviceId,
        sucursalId: selectedBranch.sucursalId,
        barberId: selectedProfessional?.professionalId ?? null,
        requestedStartsAt: selectedSlot ? combineDateAndTime(selectedDate, selectedSlot.horaInicio) : null,
        customerName: customer.customerName || null,
        customerPhone: customer.customerPhone || null,
        customerEmail: customer.customerEmail || null,
        message: customer.message,
      });
      window.open(whatsappUrl, '_blank', 'noopener,noreferrer');
      setSuccessMessage('Te abrimos WhatsApp para continuar la coordinacion del turno.');
    } catch (error) {
      setSubmitError('No pudimos preparar la conversacion de WhatsApp.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleSubmitBooking() {
    if (!selectedService || !selectedBranch || !selectedSlot || !isCustomerValid()) {
      return;
    }

    try {
      setSubmitting(true);
      setSubmitError(null);
      setSuccessMessage(null);

      if (activeMode === 'CALENDAR_AUTO') {
        const holdResponse = await api.post<PublicBookingHoldResponse>(`/public/landing/by-slug/${data.account.publicSlug}/booking-holds`, {
          serviceId: selectedService.serviceId,
          sucursalId: selectedBranch.sucursalId,
          barberId: selectedSlot.professionalId,
          startsAt: combineDateAndTime(selectedDate, selectedSlot.horaInicio),
          anyBarber,
        });

        const bookingResponse = await api.post<PublicBookingResponse>(`/public/landing/by-slug/${data.account.publicSlug}/bookings`, {
          holdId: holdResponse.data.hold.id,
          customerName: customer.customerName,
          customerPhone: customer.customerPhone,
          customerEmail: customer.customerEmail || null,
          acceptsTransactionalNotifications: customer.acceptsTransactionalNotifications,
          acceptsMarketingNotifications: customer.acceptsMarketingNotifications,
          preferredChannel: 'WHATSAPP',
        });

        setSuccessMessage(`Reserva confirmada para el ${bookingResponse.data.turno.date} a las ${bookingResponse.data.turno.horaInicio}.`);
        return;
      }

      const requestResponse = await api.post<PublicBookingRequestResponse>(`/public/landing/by-slug/${data.account.publicSlug}/booking-requests`, {
        serviceId: selectedService.serviceId,
        sucursalId: selectedBranch.sucursalId,
        barberId: selectedSlot.professionalId,
        requestedStartsAt: combineDateAndTime(selectedDate, selectedSlot.horaInicio),
        customerName: customer.customerName,
        customerPhone: customer.customerPhone,
        customerEmail: customer.customerEmail || null,
        message: customer.message || null,
        acceptsTransactionalNotifications: customer.acceptsTransactionalNotifications,
        acceptsMarketingNotifications: customer.acceptsMarketingNotifications,
        preferredChannel: 'WHATSAPP',
        anyBarber,
      });

      setSuccessMessage(`Solicitud enviada. Estado inicial: ${requestResponse.data.request.status}.`);
    } catch (error: unknown) {
      const message = typeof error === 'object' && error !== null && 'response' in error
        ? ((error as { response?: { data?: { message?: string } } }).response?.data?.message ?? null)
        : null;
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
          <h2 className="mt-2 text-2xl font-semibold">
            {activeMode === 'WHATSAPP' ? 'Coordina tu turno por WhatsApp' : activeMode === 'CALENDAR_AUTO' ? 'Reserva instantanea' : 'Solicitud de turno'}
          </h2>
        </div>
        <span className="rounded-full border border-white/15 px-3 py-1 text-[10px] font-semibold uppercase tracking-[0.18em] text-white/65">
          {activeMode === 'WHATSAPP' ? 'WhatsApp' : activeMode === 'CALENDAR_AUTO' ? 'Auto' : 'Request'}
        </span>
      </div>

      <div className="mt-5 space-y-4">
        {canChooseBranch ? (
          <div>
            <p className="mb-2 text-xs uppercase tracking-[0.18em] text-white/45">Sucursal</p>
            <div className="grid gap-2 sm:grid-cols-2">
              {bookableBranches.map((branch) => (
                <button
                  key={branch.sucursalId}
                  type="button"
                  onClick={() => setSelectedBranchId(branch.sucursalId)}
                  className={`rounded-2xl border px-4 py-3 text-left text-sm ${selectedBranchId === branch.sucursalId ? 'border-transparent text-white' : 'border-white/10 bg-white/5 text-stone-200'}`}
                  style={selectedBranchId === branch.sucursalId ? { backgroundColor: primaryColor } : undefined}
                >
                  <span className="block font-semibold">{branch.name}</span>
                  {branch.address ? <span className="mt-1 block text-xs opacity-75">{branch.address}</span> : null}
                </button>
              ))}
            </div>
          </div>
        ) : null}

        <div>
          <p className="mb-2 text-xs uppercase tracking-[0.18em] text-white/45">Servicio</p>
          <div className="grid gap-2 sm:grid-cols-2">
            {visibleServices.map((service) => (
              <button
                key={service.serviceId}
                type="button"
                onClick={() => setSelectedServiceId(service.serviceId)}
                className={`rounded-2xl border px-4 py-3 text-left text-sm ${selectedServiceId === service.serviceId ? 'border-transparent text-white' : 'border-white/10 bg-white/5 text-stone-200'}`}
                style={selectedServiceId === service.serviceId ? { backgroundColor: primaryColor } : undefined}
              >
                <span className="block font-semibold">{service.name}</span>
                <span className="mt-1 block text-xs opacity-75">
                  {service.durationMinutes} min{bookingConfig.showPrices && service.showPricePublicly ? ` · ${formatCurrency(service.publicPrice)}` : ''}
                </span>
              </button>
            ))}
          </div>
        </div>

        {canChooseBarber && selectedService ? (
          <div>
            <div className="mb-2 flex items-center justify-between gap-3">
              <p className="text-xs uppercase tracking-[0.18em] text-white/45">Profesional</p>
              {settings.publicBookingAllowAnyBarber ? (
                <label className="flex items-center gap-2 text-xs text-white/70">
                  <input
                    type="checkbox"
                    checked={anyBarber}
                    onChange={(event) => {
                      setAnyBarber(event.target.checked);
                      if (event.target.checked) {
                        setSelectedProfessionalId('');
                      }
                    }}
                  />
                  Cualquiera disponible
                </label>
              ) : null}
            </div>
            <div className="grid gap-2 sm:grid-cols-2">
              {selectableProfessionals.map((professional) => (
                <button
                  key={professional.professionalId}
                  type="button"
                  onClick={() => {
                    setAnyBarber(false);
                    setSelectedProfessionalId(professional.professionalId);
                  }}
                  className={`rounded-2xl border px-4 py-3 text-left text-sm ${selectedProfessionalId === professional.professionalId ? 'border-transparent text-white' : 'border-white/10 bg-white/5 text-stone-200'}`}
                  style={selectedProfessionalId === professional.professionalId ? { backgroundColor: primaryColor } : undefined}
                >
                  <span className="block font-semibold">{professional.displayName}</span>
                  <span className="mt-1 block text-xs opacity-75">{professional.publicRole || 'Profesional'}</span>
                </button>
              ))}
            </div>
          </div>
        ) : null}

        {activeMode !== 'WHATSAPP' && selectedService ? (
          <div className="space-y-3 rounded-[1.5rem] border border-white/10 bg-white/5 p-4">
            <div className="grid gap-3 md:grid-cols-[220px,1fr]">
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
                  className="mt-2 w-full rounded-2xl border border-white/10 bg-[#171513] px-4 py-3 text-sm text-white outline-none"
                />
                <p className="mt-2 text-xs text-stone-300">{formatDateLabel(selectedDate)}</p>
              </div>
              <div>
                <div className="flex items-center justify-between gap-3">
                  <p className="text-xs uppercase tracking-[0.18em] text-white/45">Horarios</p>
                  {availabilityLoading ? <span className="text-xs text-white/60">Calculando...</span> : null}
                </div>
                {availabilityError ? <p className="mt-3 text-sm text-rose-300">{availabilityError}</p> : null}
                {!availabilityLoading && !availabilityError && availability && availability.slots.length === 0 ? (
                  <p className="mt-3 text-sm text-stone-300">No hay horarios disponibles para esa fecha.</p>
                ) : null}
                <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3">
                  {availability?.slots.map((slot) => {
                    const slotKey = `${slot.professionalId}:${slot.horaInicio}`;
                    return (
                      <button
                        key={slotKey}
                        type="button"
                        onClick={() => setSelectedSlotKey(slotKey)}
                        className={`rounded-2xl border px-4 py-3 text-left text-sm ${selectedSlotKey === slotKey ? 'border-transparent text-white' : 'border-white/10 bg-[#171513] text-stone-200'}`}
                        style={selectedSlotKey === slotKey ? { backgroundColor: primaryColor } : undefined}
                      >
                        <span className="block font-semibold">{slot.horaInicio}</span>
                        <span className="mt-1 block text-xs opacity-75">{slot.professionalName}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        ) : null}

        {(activeMode === 'WHATSAPP' ? Boolean(selectedService) : Boolean(selectedSlot)) ? (
          <div className="space-y-3 rounded-[1.5rem] border border-white/10 bg-white/5 p-4">
            <p className="text-xs uppercase tracking-[0.18em] text-white/45">Tus datos</p>
            <div className="grid gap-3 sm:grid-cols-2">
              <input
                value={customer.customerName}
                onChange={(event) => setCustomer((current) => ({ ...current, customerName: event.target.value }))}
                placeholder="Nombre y apellido"
                className="rounded-2xl border border-white/10 bg-[#171513] px-4 py-3 text-sm text-white outline-none sm:col-span-2"
              />
              <input
                value={customer.customerPhone}
                onChange={(event) => setCustomer((current) => ({ ...current, customerPhone: event.target.value }))}
                placeholder="Telefono"
                className="rounded-2xl border border-white/10 bg-[#171513] px-4 py-3 text-sm text-white outline-none"
              />
              <input
                type="email"
                value={customer.customerEmail}
                onChange={(event) => setCustomer((current) => ({ ...current, customerEmail: event.target.value }))}
                placeholder="Email"
                className="rounded-2xl border border-white/10 bg-[#171513] px-4 py-3 text-sm text-white outline-none"
              />
              <textarea
                value={customer.message}
                onChange={(event) => setCustomer((current) => ({ ...current, message: event.target.value }))}
                placeholder="Mensaje o nota"
                className="min-h-[100px] rounded-2xl border border-white/10 bg-[#171513] px-4 py-3 text-sm text-white outline-none sm:col-span-2"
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

            {submitError ? <p className="text-sm text-rose-300">{submitError}</p> : null}
            {successMessage ? <p className="text-sm text-emerald-300">{successMessage}</p> : null}

            <div className="flex flex-wrap gap-3">
              {activeMode === 'WHATSAPP' ? (
                <button
                  type="button"
                  onClick={() => {
                    void handleContinueWhatsapp();
                  }}
                  disabled={submitting || !isCustomerValid() || !selectedService}
                  className="rounded-full px-5 py-3 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-45"
                  style={{ backgroundColor: primaryColor }}
                >
                  {submitting ? 'Preparando...' : 'Continuar por WhatsApp'}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    void handleSubmitBooking();
                  }}
                  disabled={submitting || !isCustomerValid() || !selectedSlot}
                  className="rounded-full px-5 py-3 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-45"
                  style={{ backgroundColor: primaryColor }}
                >
                  {submitting ? 'Procesando...' : activeMode === 'CALENDAR_AUTO' ? 'Confirmar reserva' : 'Enviar solicitud'}
                </button>
              )}
            </div>
          </div>
        ) : null}

        <div className="rounded-[1.5rem] border border-white/10 bg-black/20 p-4">
          <p className="text-xs uppercase tracking-[0.18em] text-white/45">Resumen</p>
          <div className="mt-3 grid gap-3 sm:grid-cols-2 text-sm">
            <div>
              <p className="text-white/45">Sucursal</p>
              <p className="mt-1 font-semibold text-white">{selectedBranch?.name ?? 'Sin definir'}</p>
            </div>
            <div>
              <p className="text-white/45">Servicio</p>
              <p className="mt-1 font-semibold text-white">{selectedService?.name ?? 'Elegi un servicio'}</p>
            </div>
            <div>
              <p className="text-white/45">Profesional</p>
              <p className="mt-1 font-semibold text-white">{selectedProfessional?.displayName ?? (anyBarber ? 'Cualquiera disponible' : 'Sin definir')}</p>
            </div>
            <div>
              <p className="text-white/45">Horario</p>
              <p className="mt-1 font-semibold text-white">{selectedSlot ? `${selectedDate} · ${selectedSlot.horaInicio}` : activeMode === 'WHATSAPP' ? 'Se coordina por chat' : 'Elegi un horario'}</p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export function PublicLandingPage() {
  const { publicSlug } = useParams();
  const [data, setData] = useState<PublicLandingResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedCategory, setSelectedCategory] = useState<string | null>(null);

  const resolvedSlug = publicSlug ?? (typeof window !== 'undefined' ? resolveLandingSlugFromHost(window.location.hostname) : null);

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

  const primaryColor = data?.landing.primaryColor || '#9a5a2b';

  const heroStyle = useMemo(() => {
    const imageUrl = resolveAssetUrl(data?.landing.bannerImageUrl);
    if (imageUrl) {
      return {
        backgroundImage: `linear-gradient(135deg, rgba(16, 16, 16, 0.82), rgba(78, 44, 20, 0.56)), url(${imageUrl})`,
        backgroundSize: 'cover',
        backgroundPosition: 'center',
      };
    }

    return {
      backgroundImage: `radial-gradient(circle at 20% 20%, ${primaryColor}22, transparent 32%), linear-gradient(135deg, #120f0c, #2d1c11 52%, #f6efe5 170%)`,
    };
  }, [data?.landing.bannerImageUrl, primaryColor]);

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
            <Link to="/register?plan=professional" className="rounded-2xl border border-stone-300 px-5 py-3 text-sm font-semibold text-stone-700">Crear cuenta</Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[linear-gradient(180deg,_#fbf7f1_0%,_#fffdf9_34%,_#f5ede3_100%)] text-stone-900">
      <section className="relative overflow-hidden px-6 py-8 md:px-10 lg:px-16">
        <div className="absolute inset-0 opacity-95" style={heroStyle} />
        <div className="absolute -right-16 top-12 h-56 w-56 rounded-full bg-white/10 blur-3xl" />
        <div className="absolute bottom-0 left-0 h-40 w-full bg-[linear-gradient(180deg,_transparent,_rgba(255,248,241,0.9))]" />

        <div className="relative mx-auto grid max-w-7xl gap-8 lg:grid-cols-[1.1fr,0.9fr] lg:items-end">
          <div className="rounded-[2rem] border border-white/10 bg-black/15 p-8 text-white backdrop-blur-sm">
            <p className="text-sm uppercase tracking-[0.34em] text-white/70">{data.account.plan === 'MULTI_BRANCH' ? 'Multi sucursal' : 'Profesional'}</p>
            <h1 className="mt-4 max-w-3xl text-5xl font-semibold leading-tight md:text-6xl">{data.landing.title}</h1>
            <p className="mt-4 max-w-2xl text-base leading-8 text-white/80">{data.landing.subtitle || 'Presencia publica y turnos reales desde una sola agenda operativa.'}</p>
            {data.landing.bannerPhrase ? <p className="mt-6 inline-flex rounded-full border border-white/15 bg-white/10 px-4 py-2 text-sm font-semibold text-white/90">{data.landing.bannerPhrase}</p> : null}
            <SocialLinks links={data.landing.socialLinks} />
          </div>

          <PublicBookingPanel data={data} primaryColor={primaryColor} />
        </div>
      </section>

      <section className="mx-auto grid max-w-7xl gap-6 px-6 py-12 md:px-10 lg:grid-cols-[0.95fr,1.05fr] lg:px-16">
        <div className="rounded-[2rem] border border-stone-200 bg-white p-8 shadow-sm">
          <p className="text-sm uppercase tracking-[0.2em]" style={{ color: primaryColor }}>Sobre la marca</p>
          <h2 className="mt-3 text-4xl font-semibold text-stone-900">Una landing conectada a la operacion real</h2>
          <p className="mt-4 text-sm leading-8 text-stone-600">{data.landing.aboutText || `${data.account.name} ya puede mostrar servicios, profesionales y contacto desde una URL publica propia sin crear una agenda paralela.`}</p>
          <div className="mt-6 space-y-2 text-sm text-stone-600">
            {data.landing.contact.branchName ? <p><strong className="text-stone-900">Sucursal:</strong> {data.landing.contact.branchName}</p> : null}
            {data.landing.contact.phone ? <p><strong className="text-stone-900">Telefono:</strong> {data.landing.contact.phone}</p> : null}
            {data.landing.contact.email ? <p><strong className="text-stone-900">Email:</strong> {data.landing.contact.email}</p> : null}
            {data.landing.booking.showAddress && data.landing.contact.address ? <p><strong className="text-stone-900">Direccion:</strong> {data.landing.contact.address}</p> : null}
          </div>
        </div>

        <div className="grid gap-4 md:grid-cols-3">
          <div className="rounded-[2rem] border border-stone-200 bg-stone-50 p-6">
            <p className="text-xs uppercase tracking-[0.2em] text-stone-500">Servicios</p>
            <p className="mt-3 text-4xl font-semibold text-stone-900">{data.services.length}</p>
          </div>
          <div className="rounded-[2rem] border border-stone-200 bg-stone-50 p-6">
            <p className="text-xs uppercase tracking-[0.2em] text-stone-500">Profesionales</p>
            <p className="mt-3 text-4xl font-semibold text-stone-900">{visibleProfessionals.length}</p>
          </div>
          <div className="rounded-[2rem] border border-stone-200 bg-stone-50 p-6">
            <p className="text-xs uppercase tracking-[0.2em] text-stone-500">Categorias</p>
            <p className="mt-3 text-4xl font-semibold text-stone-900">{data.categories.length}</p>
          </div>
        </div>
      </section>

      {data.landing.booking.showServices ? (
        <section className="mx-auto max-w-7xl px-6 py-6 md:px-10 lg:px-16">
          <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
            <div>
              <p className="text-sm uppercase tracking-[0.2em]" style={{ color: primaryColor }}>Servicios</p>
              <h2 className="mt-2 text-4xl font-semibold text-stone-900">Catalogo publico</h2>
            </div>
            <div className="flex flex-wrap gap-2">
              {data.categories.map((category) => (
                <button
                  key={category}
                  type="button"
                  onClick={() => setSelectedCategory(category)}
                  className={`rounded-full px-4 py-2 text-sm font-semibold ${selectedCategory === category ? 'text-white' : 'border border-stone-300 text-stone-700'}`}
                  style={selectedCategory === category ? { backgroundColor: primaryColor } : undefined}
                >
                  {category}
                </button>
              ))}
            </div>
          </div>

          <div className="mt-6 grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {visibleServices.map((service) => (
              <article key={service.serviceId} className="rounded-[2rem] border border-stone-200 bg-white p-6 shadow-sm">
                <p className="text-xs uppercase tracking-[0.2em] text-stone-500">{service.category}</p>
                <h3 className="mt-3 text-3xl font-semibold text-stone-900">{service.name}</h3>
                <p className="mt-3 min-h-[72px] text-sm leading-7 text-stone-600">{service.description || 'Servicio visible en la landing publica.'}</p>
                <div className="mt-5 flex items-center justify-between text-sm text-stone-600">
                  <span>{service.durationMinutes} min</span>
                  <strong className="text-lg text-stone-900">{data.landing.booking.showPrices && service.showPricePublicly ? formatCurrency(service.publicPrice) : 'Consultar'}</strong>
                </div>
              </article>
            ))}
          </div>
        </section>
      ) : null}

      {data.landing.booking.showBarbers ? (
        <section className="mx-auto max-w-7xl px-6 py-14 md:px-10 lg:px-16">
          <p className="text-sm uppercase tracking-[0.2em]" style={{ color: primaryColor }}>Equipo</p>
          <h2 className="mt-2 text-4xl font-semibold text-stone-900">Profesionales visibles</h2>
          <div className="mt-6 grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {visibleProfessionals.map((professional) => (
              <article key={professional.professionalId} className="rounded-[2rem] border border-stone-200 bg-white p-6 shadow-sm">
                <div className="flex items-center gap-4">
                  {professional.photoUrl ? (
                    <img src={resolveAssetUrl(professional.photoUrl) ?? undefined} alt={professional.displayName} className="h-20 w-20 rounded-[1.5rem] object-cover" />
                  ) : (
                    <div className="grid h-20 w-20 place-items-center rounded-[1.5rem] bg-stone-100 text-lg font-semibold text-stone-500">
                      {professional.displayName.slice(0, 2).toUpperCase()}
                    </div>
                  )}
                  <div>
                    <h3 className="text-3xl font-semibold text-stone-900">{professional.displayName}</h3>
                    <p className="text-sm font-semibold" style={{ color: primaryColor }}>{professional.publicRole || 'Profesional'}</p>
                    <p className="text-xs uppercase tracking-[0.18em] text-stone-500">{professional.sucursalName}</p>
                  </div>
                </div>
                <p className="mt-4 text-sm leading-7 text-stone-600">{professional.bioShort || 'Disponible para reservas publicas desde esta landing.'}</p>
              </article>
            ))}
          </div>
        </section>
      ) : null}
    </div>
  );
}
