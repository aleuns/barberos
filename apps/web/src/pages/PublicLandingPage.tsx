import { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api, resolveAssetUrl } from '../lib/api';
import { resolveLandingSlugFromHost } from '../lib/publicLanding';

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
  };
  branches: Array<{
    sucursalId: string;
    name: string;
    address?: string | null;
    phone?: string | null;
    active: boolean;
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
    serviceIds: string[];
  }>;
};

type PublicAvailabilityResponse = {
  branch: {
    sucursalId: string;
    name: string;
  };
  professional: PublicLandingResponse['professionals'][number];
  services: PublicLandingResponse['services'];
  summary: {
    totalDurationMinutes: number;
    totalEstimatedPrice: number;
  };
  slots: Array<{
    horaInicio: string;
    horaFin: string;
  }>;
};

type PublicBookingResponse = {
  customer: {
    id: string;
    fullName: string;
    phone: string;
    email?: string | null;
  };
  branch: {
    sucursalId: string;
    name: string;
  };
  professional: PublicLandingResponse['professionals'][number];
  services: PublicLandingResponse['services'];
  summary: {
    totalDurationMinutes: number;
    totalEstimatedPrice: number;
  };
  turno: {
    id: string;
    date: string;
    horaInicio: string;
    horaFin: string;
    servicioPrincipalId: string;
  };
  sale: {
    id: string;
    estado: string;
    total: number;
    items: number;
  };
};

function formatCurrency(value: number) {
  return new Intl.NumberFormat('es-AR', { style: 'currency', currency: 'ARS', maximumFractionDigits: 0 }).format(value);
}

function getTodayString() {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function buildBookingSummary(services: PublicLandingResponse['services']) {
  return services.reduce(
    (summary, service) => ({
      totalDurationMinutes: summary.totalDurationMinutes + service.durationMinutes,
      totalEstimatedPrice: summary.totalEstimatedPrice + service.publicPrice,
    }),
    { totalDurationMinutes: 0, totalEstimatedPrice: 0 },
  );
}

type BookingStep = 'professional' | 'services' | 'schedule' | 'details';

function PublicBookingPanel({ data, primaryColor }: { data: PublicLandingResponse; primaryColor: string }) {
  const branches = useMemo(() => data.branches.filter((branch) => branch.active), [data.branches]);
  const requiresBranchSelection = data.account.plan === 'MULTI_BRANCH' && branches.length > 1;
  const [selectedBranchId, setSelectedBranchId] = useState<string | null>(requiresBranchSelection ? null : branches[0]?.sucursalId ?? null);
  const [step, setStep] = useState<BookingStep>('professional');
  const [selectedProfessionalId, setSelectedProfessionalId] = useState<string | null>(null);
  const [selectedServiceIds, setSelectedServiceIds] = useState<string[]>([]);
  const [expandedServiceId, setExpandedServiceId] = useState<string | null>(null);
  const [selectedDate, setSelectedDate] = useState(getTodayString());
  const [selectedSlotStart, setSelectedSlotStart] = useState<string | null>(null);
  const [availability, setAvailability] = useState<PublicAvailabilityResponse | null>(null);
  const [availabilityLoading, setAvailabilityLoading] = useState(false);
  const [availabilityError, setAvailabilityError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [bookingResult, setBookingResult] = useState<PublicBookingResponse | null>(null);
  const professionals = useMemo(
    () => data.professionals.filter((professional) => professional.activeForPublicBooking && (!selectedBranchId || professional.sucursalId === selectedBranchId)),
    [data.professionals, selectedBranchId],
  );
  const [customer, setCustomer] = useState({
    fullName: '',
    phone: '',
    email: '',
    note: '',
  });

  const selectedProfessional = useMemo(
    () => professionals.find((professional) => professional.professionalId === selectedProfessionalId) ?? null,
    [professionals, selectedProfessionalId],
  );
  const selectedBranch = useMemo(
    () => branches.find((branch) => branch.sucursalId === selectedBranchId) ?? null,
    [branches, selectedBranchId],
  );

  useEffect(() => {
    if (!requiresBranchSelection && branches[0] && !selectedBranchId) {
      setSelectedBranchId(branches[0].sucursalId);
    }
  }, [branches, requiresBranchSelection, selectedBranchId]);

  const availableServices = useMemo(() => {
    if (!selectedProfessional) {
      return [] as PublicLandingResponse['services'];
    }

    return data.services.filter((service) => selectedProfessional.serviceIds.includes(service.serviceId));
  }, [data.services, selectedProfessional]);

  const selectedServices = useMemo(
    () => availableServices.filter((service) => selectedServiceIds.includes(service.serviceId)),
    [availableServices, selectedServiceIds],
  );

  const serviceSummary = useMemo(() => buildBookingSummary(selectedServices), [selectedServices]);
  const servicesByCategory = useMemo(() => {
    return availableServices.reduce<Record<string, PublicLandingResponse['services']>>((grouped, service) => {
      grouped[service.category] = [...(grouped[service.category] ?? []), service];
      return grouped;
    }, {});
  }, [availableServices]);
  const selectedSlot = availability?.slots.find((slot) => slot.horaInicio === selectedSlotStart) ?? null;

  useEffect(() => {
    if (!selectedProfessional || selectedServiceIds.length === 0) {
      setAvailability(null);
      setAvailabilityError(null);
      setSelectedSlotStart(null);
      return;
    }

    const controller = new AbortController();
    const params = new URLSearchParams({
      ...(selectedBranchId ? { sucursalId: selectedBranchId } : {}),
      professionalId: selectedProfessional.professionalId,
      date: selectedDate,
    });

    selectedServiceIds.forEach((serviceId) => {
      params.append('serviceIds', serviceId);
    });

    setAvailabilityLoading(true);
    setAvailabilityError(null);

    void api.get<PublicAvailabilityResponse>(`/public/landing/by-slug/${data.account.publicSlug}/availability?${params.toString()}`, {
      signal: controller.signal,
    }).then((response) => {
      setAvailability(response.data);
      setSelectedSlotStart((current) => response.data.slots.some((slot) => slot.horaInicio === current) ? current : null);
    }).catch(() => {
      if (controller.signal.aborted) {
        return;
      }

      setAvailability(null);
      setSelectedSlotStart(null);
      setAvailabilityError('No pudimos cargar horarios disponibles para esta combinación.');
    }).finally(() => {
      if (!controller.signal.aborted) {
        setAvailabilityLoading(false);
      }
    });

    return () => {
      controller.abort();
    };
  }, [data.account.publicSlug, selectedBranchId, selectedDate, selectedProfessional, selectedServiceIds]);

  const handleBranchPick = (branchId: string) => {
    if (branchId === selectedBranchId) {
      return;
    }

    setSelectedBranchId(branchId);
    setSelectedProfessionalId(null);
    setSelectedServiceIds([]);
    setSelectedSlotStart(null);
    setAvailability(null);
    setAvailabilityError(null);
    setSubmitError(null);
    setBookingResult(null);
    setStep('professional');
  };

  const handleProfessionalPick = (professionalId: string) => {
    const nextProfessional = professionals.find((professional) => professional.professionalId === professionalId);
    if (!nextProfessional) {
      return;
    }

    const allowedServices = new Set(nextProfessional.serviceIds);
    setSelectedProfessionalId(professionalId);
    setSelectedServiceIds((current) => current.filter((serviceId) => allowedServices.has(serviceId)));
    setSelectedSlotStart(null);
    setAvailability(null);
    setAvailabilityError(null);
    setSubmitError(null);
    setBookingResult(null);
    setStep('services');
  };

  const toggleService = (serviceId: string) => {
    setSelectedServiceIds((current) => current.includes(serviceId)
      ? current.filter((item) => item !== serviceId)
      : [...current, serviceId]);
    setSelectedSlotStart(null);
    setSubmitError(null);
    setBookingResult(null);
  };

  const handleSubmit = async () => {
    if (!selectedProfessional || !selectedSlot || selectedServices.length === 0) {
      return;
    }

    setSubmitting(true);
    setSubmitError(null);

    try {
      const response = await api.post<PublicBookingResponse>(`/public/landing/by-slug/${data.account.publicSlug}/bookings`, {
        ...(selectedBranchId ? { sucursalId: selectedBranchId } : {}),
        professionalId: selectedProfessional.professionalId,
        serviceIds: selectedServices.map((service) => service.serviceId),
        date: selectedDate,
        horaInicio: selectedSlot.horaInicio,
        customer,
      });

      setBookingResult(response.data);
      setStep('details');
    } catch (submitBookingError) {
      setSubmitError('No pudimos confirmar la reserva. Reintentá con otro horario o verificá tus datos.');
    } finally {
      setSubmitting(false);
    }
  };

  if (!data.account.publicBookingEnabled) {
    return (
      <div className="rounded-[2rem] border border-white/12 bg-[#11100e]/88 p-6 text-stone-100 shadow-2xl backdrop-blur-sm">
        <p className="text-xs uppercase tracking-[0.26em] text-white/55">Reservas públicas</p>
        <h2 className="mt-3 font-display text-3xl text-white">La landing ya está lista</h2>
        <p className="mt-3 text-sm leading-7 text-stone-300">La cuenta todavía no tiene activa la reserva pública. Podés usar esta landing para mostrar servicios, profesionales y contacto.</p>
      </div>
    );
  }

  return (
    <div className="rounded-[2rem] border border-white/12 bg-[#11100e]/90 p-6 text-stone-100 shadow-2xl backdrop-blur-sm">
      <div className="flex items-start justify-between gap-4">
        <div>
          <p className="text-xs uppercase tracking-[0.26em] text-white/55">Reserva online</p>
          <h2 className="mt-3 font-display text-3xl text-white">Reservá desde la landing</h2>
        </div>
        <div className="rounded-full border border-white/10 px-3 py-2 text-[11px] font-semibold uppercase tracking-[0.22em] text-white/55">
          Paso {step === 'professional' ? '1' : step === 'services' ? '2' : step === 'schedule' ? '3' : '4'} / 4
        </div>
      </div>

      {requiresBranchSelection ? (
        <div className="mt-5 rounded-[1.6rem] border border-white/10 bg-white/5 p-4">
          <p className="text-[11px] uppercase tracking-[0.22em] text-white/45">Sucursal</p>
          <div className="mt-3 flex flex-wrap gap-2">
            {branches.map((branch) => {
              const selected = selectedBranchId === branch.sucursalId;

              return (
                <button
                  key={branch.sucursalId}
                  type="button"
                  className={`rounded-full border px-4 py-2 text-sm font-semibold ${selected ? 'border-transparent text-white' : 'border-white/15 text-white/75'}`}
                  style={selected ? { backgroundColor: primaryColor } : undefined}
                  onClick={() => handleBranchPick(branch.sucursalId)}
                >
                  {branch.name}
                </button>
              );
            })}
          </div>
          {selectedBranch?.address ? <p className="mt-3 text-sm text-stone-300">{selectedBranch.address}</p> : null}
        </div>
      ) : null}

      {selectedProfessional ? (
        <div className="mt-5 rounded-[1.6rem] border border-white/10 bg-white/5 p-4">
          <div className="flex items-start justify-between gap-4">
            <div>
              <p className="text-[11px] uppercase tracking-[0.22em] text-white/45">Profesional elegido</p>
              <h3 className="mt-2 text-xl font-semibold text-white">{selectedProfessional.displayName}</h3>
              <p className="mt-1 text-sm" style={{ color: primaryColor }}>{selectedProfessional.publicRole || 'Profesional'}</p>
              <p className="mt-1 text-xs uppercase tracking-[0.18em] text-white/45">{selectedProfessional.sucursalName}</p>
            </div>
            <button
              type="button"
              className="rounded-full border border-white/15 px-4 py-2 text-xs font-semibold uppercase tracking-[0.2em] text-white/75"
              onClick={() => setStep('professional')}
            >
              Cambiar
            </button>
          </div>
          {selectedProfessional.bioShort ? <p className="mt-3 text-sm leading-7 text-stone-300">{selectedProfessional.bioShort}</p> : null}
        </div>
      ) : null}

      {bookingResult ? (
        <div className="mt-5 rounded-[1.6rem] border border-emerald-500/25 bg-emerald-500/10 p-5 text-emerald-50">
          <p className="text-xs uppercase tracking-[0.24em] text-emerald-200/80">Reserva recibida</p>
          <h3 className="mt-2 text-2xl font-semibold">{bookingResult.customer.fullName}, ya quedó tomada tu reserva.</h3>
          <p className="mt-3 text-sm leading-7 text-emerald-100/80">{bookingResult.turno.date} · {bookingResult.turno.horaInicio} a {bookingResult.turno.horaFin} · {bookingResult.professional.displayName} · {bookingResult.branch.name}</p>
          <p className="mt-2 text-sm leading-7 text-emerald-100/80">Quedó una venta en borrador por {formatCurrency(bookingResult.sale.total)} con {bookingResult.sale.items} items para continuar el circuito operativo interno.</p>
        </div>
      ) : null}

      {step === 'professional' ? (
        <div className="mt-5 grid gap-3">
          {requiresBranchSelection && !selectedBranch ? <p className="rounded-[1.4rem] border border-white/10 bg-white/5 p-4 text-sm text-stone-300">Elegí primero una Sucursal para ver qué profesionales atienden ahí.</p> : null}
          {professionals.map((professional) => (
            <button
              key={professional.professionalId}
              type="button"
              className="rounded-[1.5rem] border border-white/10 bg-white/5 p-4 text-left transition hover:border-white/20 hover:bg-white/[0.08]"
              onClick={() => handleProfessionalPick(professional.professionalId)}
            >
              <div className="flex items-center justify-between gap-4">
                <div>
                  <h3 className="text-lg font-semibold text-white">{professional.displayName}</h3>
                  <p className="mt-1 text-sm" style={{ color: primaryColor }}>{professional.publicRole || 'Profesional'}</p>
                  <p className="mt-1 text-xs uppercase tracking-[0.18em] text-white/45">{professional.sucursalName}</p>
                </div>
                <span className="rounded-full border border-white/10 px-3 py-2 text-[11px] font-semibold uppercase tracking-[0.2em] text-white/55">
                  {professional.serviceIds.length} servicios
                </span>
              </div>
              <p className="mt-3 text-sm leading-7 text-stone-300">{professional.bioShort || 'Disponible para reservas públicas en esta landing.'}</p>
            </button>
          ))}
        </div>
      ) : null}

      {step === 'services' ? (
        <div className="mt-5 space-y-4">
          {Object.entries(servicesByCategory).map(([category, services]) => (
            <div key={category} className="space-y-3">
              <p className="text-[11px] uppercase tracking-[0.22em] text-white/45">{category}</p>
              {services.map((service) => {
                const selected = selectedServiceIds.includes(service.serviceId);
                const expanded = expandedServiceId === service.serviceId || selected;

                return (
                  <div key={service.serviceId} className="rounded-[1.4rem] border border-white/10 bg-white/5 p-4">
                    <div className="flex items-start gap-3">
                      <input
                        id={service.serviceId}
                        type="checkbox"
                        checked={selected}
                        onChange={() => toggleService(service.serviceId)}
                        className="mt-1 h-4 w-4 rounded border-white/30 bg-transparent text-current"
                        style={{ accentColor: primaryColor }}
                      />
                      <div className="min-w-0 flex-1">
                        <button
                          type="button"
                          className="flex w-full items-start justify-between gap-4 text-left"
                          onClick={() => setExpandedServiceId((current) => current === service.serviceId ? null : service.serviceId)}
                        >
                          <div>
                            <label htmlFor={service.serviceId} className="cursor-pointer text-base font-semibold text-white">{service.name}</label>
                            <p className="mt-1 text-sm text-stone-300">{service.durationMinutes} min · {formatCurrency(service.publicPrice)}</p>
                          </div>
                          <span className="text-xs uppercase tracking-[0.2em] text-white/45">{expanded ? 'Ocultar' : 'Detalle'}</span>
                        </button>
                        {expanded ? <p className="mt-3 text-sm leading-7 text-stone-300">{service.description || 'Servicio disponible para reserva pública desde esta landing.'}</p> : null}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          ))}

          <div className="flex items-center justify-between gap-3 pt-2">
            <button
              type="button"
              className="rounded-full border border-white/15 px-4 py-2 text-xs font-semibold uppercase tracking-[0.2em] text-white/70"
              onClick={() => setStep('professional')}
            >
              Volver
            </button>
            <button
              type="button"
              className="rounded-full px-5 py-3 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-45"
              style={{ backgroundColor: primaryColor }}
              disabled={selectedServices.length === 0}
              onClick={() => setStep('schedule')}
            >
              Elegir día y hora
            </button>
          </div>
        </div>
      ) : null}

      {step === 'schedule' ? (
        <div className="mt-5 space-y-4">
          <div className="rounded-[1.4rem] border border-white/10 bg-white/5 p-4">
            <label className="text-[11px] uppercase tracking-[0.22em] text-white/45" htmlFor="booking-date">Día</label>
            <input
              id="booking-date"
              type="date"
              min={getTodayString()}
              value={selectedDate}
              onChange={(event) => {
                setSelectedDate(event.target.value);
                setSelectedSlotStart(null);
              }}
              className="mt-3 w-full rounded-2xl border border-white/10 bg-[#171513] px-4 py-3 text-sm text-white outline-none"
            />
          </div>

          <div className="rounded-[1.4rem] border border-white/10 bg-white/5 p-4">
            <div className="flex items-center justify-between gap-4">
              <p className="text-[11px] uppercase tracking-[0.22em] text-white/45">Horarios sugeridos</p>
              {availabilityLoading ? <span className="text-xs text-white/55">Buscando...</span> : null}
            </div>

            {availabilityError ? <p className="mt-4 text-sm text-rose-300">{availabilityError}</p> : null}
            {!availabilityLoading && !availabilityError && availability?.slots.length === 0 ? <p className="mt-4 text-sm text-stone-300">No hay horarios sugeridos para este día. Probá otra fecha o ajustá la selección.</p> : null}

            <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3">
              {availability?.slots.map((slot) => {
                const selected = selectedSlotStart === slot.horaInicio;

                return (
                  <button
                    key={slot.horaInicio}
                    type="button"
                    className={`rounded-2xl border px-4 py-3 text-left transition ${selected ? 'border-transparent text-white' : 'border-white/10 bg-[#171513] text-stone-200 hover:border-white/20'}`}
                    style={selected ? { backgroundColor: primaryColor } : undefined}
                    onClick={() => setSelectedSlotStart(slot.horaInicio)}
                  >
                    <span className="block text-sm font-semibold">{slot.horaInicio}</span>
                    <span className="block text-xs opacity-75">hasta {slot.horaFin}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex items-center justify-between gap-3">
            <button
              type="button"
              className="rounded-full border border-white/15 px-4 py-2 text-xs font-semibold uppercase tracking-[0.2em] text-white/70"
              onClick={() => setStep('services')}
            >
              Volver
            </button>
            <button
              type="button"
              className="rounded-full px-5 py-3 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-45"
              style={{ backgroundColor: primaryColor }}
              disabled={!selectedSlot}
              onClick={() => setStep('details')}
            >
              Completar datos
            </button>
          </div>
        </div>
      ) : null}

      {step === 'details' ? (
        <div className="mt-5 space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label className="text-[11px] uppercase tracking-[0.22em] text-white/45" htmlFor="booking-full-name">Nombre y apellido</label>
              <input
                id="booking-full-name"
                value={customer.fullName}
                onChange={(event) => setCustomer((current) => ({ ...current, fullName: event.target.value }))}
                className="mt-3 w-full rounded-2xl border border-white/10 bg-[#171513] px-4 py-3 text-sm text-white outline-none"
                placeholder="Ej. Valentina Rojas"
              />
            </div>
            <div>
              <label className="text-[11px] uppercase tracking-[0.22em] text-white/45" htmlFor="booking-phone">Teléfono</label>
              <input
                id="booking-phone"
                value={customer.phone}
                onChange={(event) => setCustomer((current) => ({ ...current, phone: event.target.value }))}
                className="mt-3 w-full rounded-2xl border border-white/10 bg-[#171513] px-4 py-3 text-sm text-white outline-none"
                placeholder="Ej. 54911..."
              />
            </div>
            <div>
              <label className="text-[11px] uppercase tracking-[0.22em] text-white/45" htmlFor="booking-email">Email</label>
              <input
                id="booking-email"
                type="email"
                value={customer.email}
                onChange={(event) => setCustomer((current) => ({ ...current, email: event.target.value }))}
                className="mt-3 w-full rounded-2xl border border-white/10 bg-[#171513] px-4 py-3 text-sm text-white outline-none"
                placeholder="Opcional"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="text-[11px] uppercase tracking-[0.22em] text-white/45" htmlFor="booking-note">Nota</label>
              <textarea
                id="booking-note"
                value={customer.note}
                onChange={(event) => setCustomer((current) => ({ ...current, note: event.target.value }))}
                className="mt-3 min-h-[110px] w-full rounded-[1.4rem] border border-white/10 bg-[#171513] px-4 py-3 text-sm text-white outline-none"
                placeholder="Preferencias, observaciones o aclaraciones."
              />
            </div>
          </div>

          {submitError ? <p className="text-sm text-rose-300">{submitError}</p> : null}

          <div className="flex items-center justify-between gap-3">
            <button
              type="button"
              className="rounded-full border border-white/15 px-4 py-2 text-xs font-semibold uppercase tracking-[0.2em] text-white/70"
              onClick={() => setStep('schedule')}
            >
              Volver
            </button>
            <button
              type="button"
              className="rounded-full px-5 py-3 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-45"
              style={{ backgroundColor: primaryColor }}
              disabled={!customer.fullName.trim() || !customer.phone.trim() || !selectedSlot || submitting}
              onClick={() => {
                void handleSubmit();
              }}
            >
              {submitting ? 'Confirmando...' : 'Confirmar reserva'}
            </button>
          </div>
        </div>
      ) : null}

      <div className="mt-5 rounded-[1.6rem] border border-white/10 bg-black/20 p-4">
        <p className="text-[11px] uppercase tracking-[0.22em] text-white/45">Resumen compacto</p>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <div>
            <p className="text-xs text-white/45">Sucursal</p>
            <p className="mt-1 text-sm font-semibold text-white">{selectedBranch?.name || 'Elegí una Sucursal'}</p>
          </div>
          <div>
            <p className="text-xs text-white/45">Profesional</p>
            <p className="mt-1 text-sm font-semibold text-white">{selectedProfessional?.displayName || 'Elegí un profesional'}</p>
          </div>
          <div>
            <p className="text-xs text-white/45">Servicios</p>
            <p className="mt-1 text-sm font-semibold text-white">{selectedServices.length > 0 ? `${selectedServices.length} seleccionados` : 'Elegí uno o más servicios'}</p>
          </div>
          <div>
            <p className="text-xs text-white/45">Duración estimada</p>
            <p className="mt-1 text-sm font-semibold text-white">{serviceSummary.totalDurationMinutes > 0 ? `${serviceSummary.totalDurationMinutes} min` : 'Sin definir'}</p>
          </div>
          <div>
            <p className="text-xs text-white/45">Total estimado</p>
            <p className="mt-1 text-sm font-semibold text-white">{serviceSummary.totalEstimatedPrice > 0 ? formatCurrency(serviceSummary.totalEstimatedPrice) : 'Sin definir'}</p>
          </div>
          <div className="sm:col-span-2">
            <p className="text-xs text-white/45">Horario</p>
            <p className="mt-1 text-sm font-semibold text-white">{selectedSlot ? `${selectedDate} · ${selectedSlot.horaInicio} a ${selectedSlot.horaFin}` : 'Elegí día y hora'}</p>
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
      setError('No encontramos una landing pública para esta dirección.');
      return;
    }

    let cancelled = false;
    setLoading(true);
    setError(null);

    void api.get(`/public/landing/by-slug/${resolvedSlug}`).then((response) => {
      if (cancelled) {
        return;
      }

      setData(response.data);
      setSelectedCategory(response.data.categories[0] ?? null);
      setLoading(false);
    }).catch(() => {
      if (cancelled) {
        return;
      }

      setData(null);
      setError('No encontramos la landing solicitada o todavía no está publicada.');
      setLoading(false);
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
      return [];
    }

    return data.services.filter((service) => selectedCategory ? service.category === selectedCategory : true);
  }, [data, selectedCategory]);

  const highlightedProfessionals = useMemo(() => {
    if (!data) {
      return [];
    }

    return data.professionals.filter((professional) => professional.activeForPublicBooking);
  }, [data]);

  if (loading) {
    return <div className="grid min-h-screen place-items-center bg-[radial-gradient(circle_at_top,_#f1e7d8,_#f7f1e7_40%,_#fcfbf7)] px-6 text-stone-500">Cargando landing pública...</div>;
  }

  if (!data) {
    return (
      <div className="grid min-h-screen place-items-center bg-[radial-gradient(circle_at_top,_#f1e7d8,_#f7f1e7_40%,_#fcfbf7)] px-6">
        <div className="w-full max-w-xl rounded-[2rem] border border-stone-200 bg-white p-8 text-center shadow-xl">
          <p className="text-sm uppercase tracking-[0.28em] text-copper">Landing pública</p>
          <h1 className="mt-3 font-display text-4xl text-ink">Landing no disponible</h1>
          <p className="mt-4 text-sm leading-7 text-stone-600">{error ?? 'No encontramos una landing publicada para este slug.'}</p>
          <div className="mt-6 flex justify-center gap-3">
            <Link to="/login" className="rounded-2xl bg-ink px-5 py-3 text-sm font-semibold text-white">Ir al login</Link>
            <Link to="/register?plan=professional" className="rounded-2xl border border-stone-300 px-5 py-3 text-sm font-semibold text-stone-700">Crear cuenta Profesional</Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[linear-gradient(180deg,_#fbf7f1_0%,_#fffdf9_34%,_#f5ede3_100%)] text-ink">
      <section className="relative overflow-hidden px-6 py-8 md:px-10 lg:px-16">
        <div className="absolute inset-0 opacity-95" style={heroStyle} />
        <div className="absolute -right-16 top-12 h-56 w-56 rounded-full bg-white/10 blur-3xl" />
        <div className="absolute bottom-0 left-0 h-40 w-full bg-[linear-gradient(180deg,_transparent,_rgba(255,248,241,0.9))]" />

        <div className="relative mx-auto grid max-w-7xl gap-8 lg:grid-cols-[1.15fr,0.85fr] lg:items-end">
          <div className="rounded-[2rem] border border-white/10 bg-black/15 p-8 text-white backdrop-blur-sm">
            <p className="text-sm uppercase tracking-[0.34em] text-white/70">{data.account.plan === 'MULTI_BRANCH' ? 'Multi Sucursal' : 'Profesional'}</p>
            <h1 className="mt-4 max-w-3xl font-display text-5xl leading-tight md:text-6xl">{data.landing.title}</h1>
            <p className="mt-4 max-w-2xl text-base leading-8 text-white/80">{data.landing.subtitle || 'Experiencia, agenda ordenada y una identidad pública lista para convertir visitas en reservas.'}</p>
            {data.landing.bannerPhrase ? <p className="mt-6 inline-flex rounded-full border border-white/15 bg-white/10 px-4 py-2 text-sm font-semibold text-white/90">{data.landing.bannerPhrase}</p> : null}

            <div className="mt-8 flex flex-wrap gap-3">
              <a href="#servicios" className="rounded-2xl border border-white/20 px-5 py-3 text-sm font-semibold text-white/90">
                Ver servicios
              </a>
            </div>
          </div>

          <div className="grid gap-4">
            <PublicBookingPanel data={data} primaryColor={primaryColor} />

            <div className="rounded-[2rem] border border-white/12 bg-white/92 p-6 shadow-xl">
              <p className="text-xs uppercase tracking-[0.24em] text-stone-500">Contacto</p>
              <div className="mt-4 space-y-3 text-sm text-stone-600">
                {data.landing.contact.branchName ? <p><strong className="text-ink">Sucursal:</strong> {data.landing.contact.branchName}</p> : null}
                {data.landing.contact.phone ? <p><strong className="text-ink">Teléfono:</strong> {data.landing.contact.phone}</p> : null}
                {data.landing.contact.email ? <p><strong className="text-ink">Email:</strong> {data.landing.contact.email}</p> : null}
                {data.landing.contact.address ? <p><strong className="text-ink">Dirección:</strong> {data.landing.contact.address}</p> : null}
                {(data.landing.contact.city || data.landing.contact.province) ? <p><strong className="text-ink">Ubicación:</strong> {[data.landing.contact.city, data.landing.contact.province].filter(Boolean).join(', ')}</p> : null}
                {data.branches.length > 1 ? <p><strong className="text-ink">Sucursales activas:</strong> {data.branches.map((branch) => branch.name).join(' · ')}</p> : null}
              </div>
            </div>

            <div className="rounded-[2rem] border border-white/12 bg-white/92 p-6 shadow-xl">
              <p className="text-xs uppercase tracking-[0.24em] text-stone-500">Redes y presencia</p>
              <div className="mt-4 flex flex-wrap gap-3">
                {data.landing.socialLinks.instagram ? <a href={data.landing.socialLinks.instagram} target="_blank" rel="noreferrer" className="rounded-full border border-stone-300 px-4 py-2 text-sm font-semibold text-stone-700">Instagram</a> : null}
                {data.landing.socialLinks.facebook ? <a href={data.landing.socialLinks.facebook} target="_blank" rel="noreferrer" className="rounded-full border border-stone-300 px-4 py-2 text-sm font-semibold text-stone-700">Facebook</a> : null}
                {data.landing.socialLinks.tiktok ? <a href={data.landing.socialLinks.tiktok} target="_blank" rel="noreferrer" className="rounded-full border border-stone-300 px-4 py-2 text-sm font-semibold text-stone-700">TikTok</a> : null}
                {data.landing.socialLinks.website ? <a href={data.landing.socialLinks.website} target="_blank" rel="noreferrer" className="rounded-full border border-stone-300 px-4 py-2 text-sm font-semibold text-stone-700">Sitio web</a> : null}
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="mx-auto grid max-w-7xl gap-6 px-6 py-12 md:px-10 lg:grid-cols-[0.95fr,1.05fr] lg:px-16">
        <div className="rounded-[2rem] border border-stone-200 bg-white p-8 shadow-sm">
          <p className="text-sm uppercase tracking-[0.2em] text-copper">Sobre la marca</p>
          <h2 className="mt-3 font-display text-4xl text-ink">Una presencia pública lista para vender mejor</h2>
          <p className="mt-4 text-sm leading-8 text-stone-600">{data.landing.aboutText || `${data.account.name} ya tiene una vidriera pública propia para mostrar servicios, equipo y vías de contacto sin depender solo de redes sociales.`}</p>
        </div>
        <div className="grid gap-4 md:grid-cols-3">
          <div className="rounded-[2rem] border border-stone-200 bg-stone-50 p-6">
            <p className="text-xs uppercase tracking-[0.2em] text-stone-500">Servicios activos</p>
            <p className="mt-3 font-display text-4xl text-ink">{data.services.length}</p>
          </div>
          <div className="rounded-[2rem] border border-stone-200 bg-stone-50 p-6">
            <p className="text-xs uppercase tracking-[0.2em] text-stone-500">Profesionales</p>
            <p className="mt-3 font-display text-4xl text-ink">{highlightedProfessionals.length}</p>
          </div>
          <div className="rounded-[2rem] border border-stone-200 bg-stone-50 p-6">
            <p className="text-xs uppercase tracking-[0.2em] text-stone-500">Categorías</p>
            <p className="mt-3 font-display text-4xl text-ink">{data.categories.length}</p>
          </div>
        </div>
      </section>

      <section id="servicios" className="mx-auto max-w-7xl px-6 py-6 md:px-10 lg:px-16">
        <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
          <div>
            <p className="text-sm uppercase tracking-[0.2em] text-copper">Servicios</p>
            <h2 className="mt-2 font-display text-4xl text-ink">Catálogo público por categoría</h2>
          </div>
          <div className="flex flex-wrap gap-2">
            {data.categories.map((category) => (
              <button
                key={category}
                type="button"
                className={`rounded-full px-4 py-2 text-sm font-semibold ${selectedCategory === category ? 'text-white' : 'border border-stone-300 text-stone-700'}`}
                style={selectedCategory === category ? { backgroundColor: primaryColor } : undefined}
                onClick={() => setSelectedCategory(category)}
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
              <h3 className="mt-3 font-display text-3xl text-ink">{service.name}</h3>
              <p className="mt-3 min-h-[72px] text-sm leading-7 text-stone-600">{service.description || 'Servicio publicado y listo para formar parte de la experiencia pública de la marca.'}</p>
              <div className="mt-5 flex items-center justify-between text-sm text-stone-600">
                <span>{service.durationMinutes} min</span>
                <strong className="text-lg text-ink">{formatCurrency(service.publicPrice)}</strong>
              </div>
            </article>
          ))}
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-6 py-14 md:px-10 lg:px-16">
        <p className="text-sm uppercase tracking-[0.2em] text-copper">Equipo</p>
        <h2 className="mt-2 font-display text-4xl text-ink">Profesionales visibles para tu audiencia</h2>
        <div className="mt-6 grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {highlightedProfessionals.map((professional) => {
            const professionalServices = data.services.filter((service) => professional.serviceIds.includes(service.serviceId)).slice(0, 4);

            return (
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
                    <h3 className="font-display text-3xl text-ink">{professional.displayName}</h3>
                    <p className="text-sm font-semibold" style={{ color: primaryColor }}>{professional.publicRole || 'Profesional'}</p>
                    <p className="text-xs uppercase tracking-[0.18em] text-stone-500">{professional.sucursalName}</p>
                  </div>
                </div>
                <p className="mt-4 text-sm leading-7 text-stone-600">{professional.bioShort || 'Especialista disponible para formar parte de la experiencia pública y de la futura reserva online.'}</p>
                <div className="mt-5 flex flex-wrap gap-2">
                  {professionalServices.map((service) => (
                    <span key={service.serviceId} className="rounded-full bg-stone-100 px-3 py-2 text-xs font-semibold text-stone-700">{service.name}</span>
                  ))}
                </div>
              </article>
            );
          })}
        </div>
      </section>

      <footer className="mx-auto max-w-7xl px-6 pb-12 md:px-10 lg:px-16">
        <div className="flex flex-col gap-4 rounded-[2rem] border border-stone-200 bg-white p-6 shadow-sm md:flex-row md:items-center md:justify-between">
          <div>
            <p className="text-sm uppercase tracking-[0.22em] text-copper">Landing pública</p>
            <p className="mt-2 text-sm leading-7 text-stone-600">{data.account.publicBookingEnabled ? 'La marca ya puede combinar presencia pública y ruta de turnos online.' : 'La presencia pública ya está lista. La reserva online puede activarse en la siguiente etapa.'}</p>
          </div>
          <a href="https://barberos.fashion" target="_blank" rel="noreferrer" className="rounded-[1.5rem] border border-stone-300 px-5 py-4 text-right text-sm font-semibold text-stone-700">
            <span className="block">Haga crecer su Marca</span>
            <span className="block">con BarberOS.fashion</span>
            <span className="block">Obtenga su cuenta gratuita</span>
          </a>
        </div>
      </footer>
    </div>
  );
}