import { Prisma, type BarberiaSettings, type LandingConfig, type ProfessionalAvailability, type PublicBookingMode, type Sucursal, type TurnoEstado } from '@prisma/client';
import { hasAccountFeature, normalizeWhatsappPhone } from '@barberia/shared';
import { DEFAULT_PUBLIC_BOOKING_AVAILABILITY, fromMinutes, resolveProfessionalServiceIds, splitFullName, toMinutes } from '../lib/public-booking';
import { prisma } from '../lib/prisma';

type LoadedPublicLanding = NonNullable<Awaited<ReturnType<typeof loadPublicLandingContext>>>;

type WeeklyAvailability = Record<number, Array<{ start: string; end: string }>>;

type PublicBookingSettingsSnapshot = {
  appointmentOverlapPolicy: 'BLOCK' | 'WARN' | 'ALLOW';
  appointmentGridIntervalMinutes: number;
  appointmentDefaultStatus: TurnoEstado;
  createDraftSaleFromAppointment: boolean;
  publicBookingHoldMinutes: number;
  publicBookingDefaultAppointmentStatus: TurnoEstado;
  publicBookingCreateDraftSale: boolean;
  publicBookingAllowChooseBranch: boolean;
  publicBookingAllowChooseBarber: boolean;
  publicBookingAllowAnyBarber: boolean;
  publicBookingBranchMode: 'CHOOSE_BRANCH' | 'DEFAULT_BRANCH' | 'AUTO_BY_AVAILABILITY';
  defaultSucursalId: string | null;
  publicRequestBlocksSlot: boolean;
  publicBookingRequirePhone: boolean;
  publicBookingRequireEmail: boolean;
  publicBookingRequireTransactionalConsent: boolean;
  publicBookingAskMarketingConsent: boolean;
};

type SerializedService = {
  serviceId: string;
  name: string;
  category: string;
  description: string | null;
  durationMinutes: number;
  publicPrice: number;
  imageUrl: null;
  active: boolean;
  isPublicVisible: boolean;
  isPublicBookable: boolean;
  requiresApproval: boolean;
  showPricePublicly: boolean;
};

type SerializedProfessional = {
  professionalId: string;
  sucursalId: string;
  sucursalName: string;
  displayName: string;
  publicRole: string;
  bioShort: string | null;
  photoUrl: string | null;
  activeForPublicBooking: boolean;
  acceptsPublicBookings: boolean;
  publicCanChoose: boolean;
  maxSimultaneousAppointments: number;
  serviceIds: string[];
};

type AvailabilitySlot = {
  horaInicio: string;
  horaFin: string;
  professionalId: string;
  professionalName: string;
};

type BusyRange = {
  start: number;
  end: number;
};

const DEFAULT_SETTINGS: PublicBookingSettingsSnapshot = {
  appointmentOverlapPolicy: 'BLOCK',
  appointmentGridIntervalMinutes: 15,
  appointmentDefaultStatus: 'PENDIENTE',
  createDraftSaleFromAppointment: false,
  publicBookingHoldMinutes: 10,
  publicBookingDefaultAppointmentStatus: 'PENDIENTE',
  publicBookingCreateDraftSale: false,
  publicBookingAllowChooseBranch: true,
  publicBookingAllowChooseBarber: true,
  publicBookingAllowAnyBarber: false,
  publicBookingBranchMode: 'CHOOSE_BRANCH',
  defaultSucursalId: null,
  publicRequestBlocksSlot: false,
  publicBookingRequirePhone: true,
  publicBookingRequireEmail: false,
  publicBookingRequireTransactionalConsent: true,
  publicBookingAskMarketingConsent: true,
};

function normalizePhone(value: string | null | undefined) {
  const digits = (value ?? '').replace(/\D+/g, '');
  return digits.length >= 6 ? digits : null;
}

function toDateOnly(value: Date | string) {
  const date = typeof value === 'string' ? new Date(value) : value;
  return date.toISOString().slice(0, 10);
}

function toDayStart(value: string) {
  return new Date(`${value}T00:00:00`);
}

function toDayEnd(value: string) {
  return new Date(`${value}T23:59:59.999`);
}

function addMinutes(date: Date, minutes: number) {
  return new Date(date.getTime() + minutes * 60_000);
}

function extractSettings(settings: BarberiaSettings | null | undefined): PublicBookingSettingsSnapshot {
  if (!settings) {
    return DEFAULT_SETTINGS;
  }

  return {
    appointmentOverlapPolicy: settings.appointmentOverlapPolicy,
    appointmentGridIntervalMinutes: settings.appointmentGridIntervalMinutes,
    appointmentDefaultStatus: settings.appointmentDefaultStatus,
    createDraftSaleFromAppointment: settings.createDraftSaleFromAppointment,
    publicBookingHoldMinutes: settings.publicBookingHoldMinutes,
    publicBookingDefaultAppointmentStatus: settings.publicBookingDefaultAppointmentStatus,
    publicBookingCreateDraftSale: settings.publicBookingCreateDraftSale,
    publicBookingAllowChooseBranch: settings.publicBookingAllowChooseBranch,
    publicBookingAllowChooseBarber: settings.publicBookingAllowChooseBarber,
    publicBookingAllowAnyBarber: settings.publicBookingAllowAnyBarber,
    publicBookingBranchMode: settings.publicBookingBranchMode,
    defaultSucursalId: settings.defaultSucursalId,
    publicRequestBlocksSlot: settings.publicRequestBlocksSlot,
    publicBookingRequirePhone: settings.publicBookingRequirePhone,
    publicBookingRequireEmail: settings.publicBookingRequireEmail,
    publicBookingRequireTransactionalConsent: settings.publicBookingRequireTransactionalConsent,
    publicBookingAskMarketingConsent: settings.publicBookingAskMarketingConsent,
  };
}

function parsePublicOpeningHours(branch?: Pick<Sucursal, 'publicOpeningHours'> | null): WeeklyAvailability | undefined {
  if (!branch) {
    return undefined;
  }

  if (!branch.publicOpeningHours || typeof branch.publicOpeningHours !== 'object' || Array.isArray(branch.publicOpeningHours)) {
    return undefined;
  }

  const value = branch.publicOpeningHours as Record<string, unknown>;
  const schedule: WeeklyAvailability = {};

  for (const [dayOfWeek, entries] of Object.entries(value)) {
    if (!Array.isArray(entries)) {
      continue;
    }

    const normalizedEntries = entries.flatMap((entry) => {
      if (!entry || typeof entry !== 'object') {
        return [];
      }

      const candidate = entry as Record<string, unknown>;
      if (typeof candidate.start !== 'string' || typeof candidate.end !== 'string') {
        return [];
      }

      return [{ start: candidate.start, end: candidate.end }];
    });

    schedule[Number(dayOfWeek)] = normalizedEntries;
  }

  return Object.keys(schedule).length > 0 ? schedule : undefined;
}

function buildProfessionalAvailability(professional: { publicAvailability: ProfessionalAvailability[] }, branch?: Pick<Sucursal, 'publicOpeningHours'> | null) {
  if (professional.publicAvailability.length > 0) {
    return professional.publicAvailability.reduce<WeeklyAvailability>((schedule, range) => {
      schedule[range.dayOfWeek] = [
        ...(schedule[range.dayOfWeek] ?? []),
        { start: range.startTime, end: range.endTime },
      ];
      return schedule;
    }, {});
  }

  return parsePublicOpeningHours(branch ?? null) ?? DEFAULT_PUBLIC_BOOKING_AVAILABILITY;
}

function getBranchSpecificService(service: LoadedPublicLanding['barberia']['servicios'][number], sucursalId: string) {
  const override = service.branchAvailabilities.find((item) => item.sucursalId === sucursalId) ?? null;
  if (override && !override.isAvailable) {
    return null;
  }

  return {
    serviceId: service.id,
    name: service.nombre,
    category: service.categoria,
    description: service.descripcion,
    durationMinutes: override?.durationOverride ?? service.duracionMinutos,
    publicPrice: override?.priceOverride ?? service.precio,
    imageUrl: null,
    active: service.activo,
    isPublicVisible: service.isPublicVisible,
    isPublicBookable: service.isPublicBookable,
    requiresApproval: service.requiresApproval,
    showPricePublicly: service.showPricePublicly,
  } satisfies SerializedService;
}

function resolveBranchRequirement(landing: LoadedPublicLanding, sucursalId?: string | null) {
  const settings = extractSettings(landing.barberia.settings);
  const visibleBranches = landing.barberia.sucursales.filter((branch) => branch.activa && branch.isPublicVisible && branch.acceptsPublicBookings);

  if (sucursalId) {
    const branch = visibleBranches.find((item) => item.id === sucursalId) ?? null;
    if (!branch) {
      throw new Error('La sucursal elegida no está disponible para reservas públicas.');
    }
    return branch;
  }

  if (settings.publicBookingBranchMode === 'DEFAULT_BRANCH' && settings.defaultSucursalId) {
    const defaultBranch = visibleBranches.find((item) => item.id === settings.defaultSucursalId) ?? null;
    if (defaultBranch) {
      return defaultBranch;
    }
  }

  if (settings.publicBookingBranchMode === 'CHOOSE_BRANCH' && settings.publicBookingAllowChooseBranch && visibleBranches.length > 1) {
    return null;
  }

  return visibleBranches[0] ?? null;
}

function resolveServicesForLanding(landing: LoadedPublicLanding, branch: Sucursal | null) {
  return landing.barberia.servicios
    .map((service) => (branch ? getBranchSpecificService(service, branch.id) : {
      serviceId: service.id,
      name: service.nombre,
      category: service.categoria,
      description: service.descripcion,
      durationMinutes: service.duracionMinutos,
      publicPrice: service.precio,
      imageUrl: null,
      active: service.activo,
      isPublicVisible: service.isPublicVisible,
      isPublicBookable: service.isPublicBookable,
      requiresApproval: service.requiresApproval,
      showPricePublicly: service.showPricePublicly,
    }))
    .filter((service): service is SerializedService => Boolean(service && service.active && service.isPublicVisible));
}

function resolveProfessionalCandidates(landing: LoadedPublicLanding, params: { branch: Sucursal; serviceId: string; barberId?: string | null; anyBarber?: boolean }) {
  const services = resolveServicesForLanding(landing, params.branch);
  const service = services.find((item) => item.serviceId === params.serviceId && item.isPublicBookable);
  if (!service) {
    throw new Error('El servicio elegido no está disponible para reservas públicas.');
  }

  const allActiveServiceIds = services.map((item) => item.serviceId);
  const professionals = landing.barberia.barberos
    .filter((professional) => professional.activo && professional.sucursalId === params.branch.id && professional.activeForPublicBooking && professional.acceptsPublicBookings)
    .map((professional) => ({
      source: professional,
      serialized: {
        professionalId: professional.id,
        sucursalId: professional.sucursalId,
        sucursalName: professional.sucursal.nombre,
        displayName: `${professional.nombre} ${professional.apellido}`.trim(),
        publicRole: professional.publicRole ?? 'Profesional',
        bioShort: professional.bioShort,
        photoUrl: professional.fotoUrl,
        activeForPublicBooking: professional.activeForPublicBooking,
        acceptsPublicBookings: professional.acceptsPublicBookings,
        publicCanChoose: professional.publicCanChoose,
        maxSimultaneousAppointments: professional.maxSimultaneousAppointments,
        serviceIds: resolveProfessionalServiceIds(professional.professionalServices.map((assignment) => assignment.serviceId), allActiveServiceIds),
      } satisfies SerializedProfessional,
    }))
    .filter((entry) => entry.serialized.serviceIds.includes(service.serviceId));

  if (params.barberId) {
    const selected = professionals.find((entry) => entry.serialized.professionalId === params.barberId) ?? null;
    if (!selected) {
      throw new Error('El profesional elegido no está disponible para el servicio y sucursal seleccionados.');
    }
    return { service, professionals: [selected] };
  }

  if (params.anyBarber) {
    return { service, professionals };
  }

  return { service, professionals };
}

function rangesOverlap(startA: number, endA: number, startB: number, endB: number) {
  return startA < endB && endA > startB;
}

function canFitRange(params: { busyRanges: BusyRange[]; capacity: number; start: number; end: number }) {
  const checkpoints = new Set<number>([params.start, params.end]);
  for (const range of params.busyRanges) {
    if (rangesOverlap(params.start, params.end, range.start, range.end)) {
      checkpoints.add(Math.max(params.start, range.start));
      checkpoints.add(Math.min(params.end, range.end));
    }
  }

  for (const checkpoint of checkpoints) {
    const overlapping = params.busyRanges.filter((range) => rangesOverlap(checkpoint, checkpoint + 1, range.start, range.end)).length;
    if (overlapping >= params.capacity) {
      return false;
    }
  }

  return true;
}

function suggestSlotsForProfessional(params: {
  date: string;
  durationMinutes: number;
  incrementMinutes: number;
  busyRanges: BusyRange[];
  availability: WeeklyAvailability;
  capacity: number;
  now?: Date;
}) {
  const weekday = new Date(`${params.date}T12:00:00`).getDay();
  const intervals = params.availability[weekday] ?? [];
  const suggestions: Array<{ horaInicio: string; horaFin: string }> = [];
  const now = params.now ?? new Date();
  const isToday = toDateOnly(now) === params.date;
  const minStart = isToday ? Math.ceil((now.getHours() * 60 + now.getMinutes() + params.incrementMinutes) / params.incrementMinutes) * params.incrementMinutes : null;

  for (const interval of intervals) {
    const intervalStart = toMinutes(interval.start);
    const intervalEnd = toMinutes(interval.end);

    for (let candidateStart = intervalStart; candidateStart + params.durationMinutes <= intervalEnd; candidateStart += params.incrementMinutes) {
      if (minStart !== null && candidateStart < minStart) {
        continue;
      }

      const candidateEnd = candidateStart + params.durationMinutes;
      if (!canFitRange({ busyRanges: params.busyRanges, capacity: params.capacity, start: candidateStart, end: candidateEnd })) {
        continue;
      }

      suggestions.push({
        horaInicio: fromMinutes(candidateStart),
        horaFin: fromMinutes(candidateEnd),
      });
    }
  }

  return suggestions;
}

function getEffectiveBookingMode(landing: Pick<LandingConfig, 'bookingMode'>, branch?: Pick<Sucursal, 'publicBookingModeOverride'> | null): PublicBookingMode {
  return branch?.publicBookingModeOverride ?? landing.bookingMode;
}

export async function loadPublicLandingContext(slug: string) {
  return prisma.landingConfig.findUnique({
    where: { slug },
    include: {
      barberia: {
        include: {
          cuenta: {
            include: {
              branding: true,
            },
          },
          settings: true,
          sucursales: {
            where: { activa: true },
            orderBy: { createdAt: 'asc' },
          },
          servicios: {
            where: { activo: true },
            orderBy: [{ categoria: 'asc' }, { nombre: 'asc' }],
            include: {
              branchAvailabilities: true,
            },
          },
          barberos: {
            where: { activo: true },
            orderBy: [{ nombre: 'asc' }, { apellido: 'asc' }],
            include: {
              professionalServices: {
                select: { serviceId: true },
              },
              publicAvailability: {
                orderBy: [{ dayOfWeek: 'asc' }, { startTime: 'asc' }],
              },
              sucursal: {
                select: {
                  id: true,
                  nombre: true,
                  publicOpeningHours: true,
                },
              },
            },
          },
        },
      },
    },
  });
}

export function isPublishedLanding(landing: Awaited<ReturnType<typeof loadPublicLandingContext>> | null): landing is LoadedPublicLanding {
  if (!landing || !landing.enabled || !landing.barberia.activa || !landing.barberia.cuenta || !landing.barberia.cuenta.isActive) {
    return false;
  }

  return true;
}

export function hasPublishedLandingAccess(landing: Awaited<ReturnType<typeof loadPublicLandingContext>> | null): landing is LoadedPublicLanding {
  if (!isPublishedLanding(landing)) {
    return false;
  }

  return hasAccountFeature(landing.barberia.cuenta!.plan, 'ACCOUNT_LANDING');
}

export function hasPublicBookingFeature(landing: LoadedPublicLanding) {
  return hasAccountFeature(landing.barberia.cuenta!.plan, 'PUBLIC_BOOKING');
}

export function isPublicBookingEnabled(landing: LoadedPublicLanding) {
  return hasPublicBookingFeature(landing) && landing.bookingEnabled;
}

export function serializePublicLanding(landing: LoadedPublicLanding) {
  const settings = extractSettings(landing.barberia.settings);
  const visibleBranches = landing.barberia.sucursales.filter((branch) => branch.activa && branch.isPublicVisible && branch.acceptsPublicBookings);
  const branchForServices = resolveBranchRequirement(landing, settings.defaultSucursalId) ?? visibleBranches[0] ?? null;
  const services = resolveServicesForLanding(landing, branchForServices);
  const allActiveServiceIds = services.map((service) => service.serviceId);
  const categories = [...new Set(services.map((service) => service.category))];
  const mainBranch = visibleBranches[0] ?? null;
  const account = landing.barberia.cuenta!;
  const galleryItems = Array.isArray(landing.galleryItems)
    ? landing.galleryItems
      .filter((item): item is Record<string, unknown> => typeof item === 'object' && item !== null)
      .map((item) => ({
        imageUrl: typeof item.imageUrl === 'string' ? item.imageUrl : null,
        title: typeof item.title === 'string' ? item.title : null,
        subtitle: typeof item.subtitle === 'string' ? item.subtitle : null,
      }))
      .slice(0, 3)
    : [];

  return {
    account: {
      id: account.id,
      name: account.businessName,
      slug: account.slug,
      publicSlug: landing.slug,
      plan: account.plan,
      publicBookingEnabled: hasPublicBookingFeature(landing),
      bookingPath: `/turnos/${account.slug}`,
    },
    landing: {
      title: landing.title ?? landing.barberia.nombre,
      subtitle: landing.subtitle ?? account.branding?.welcomeText ?? null,
      bannerImageUrl: landing.bannerImageUrl,
      bannerPhrase: landing.bannerPhrase,
      aboutEyebrow: landing.aboutEyebrow,
      aboutTitle: landing.aboutTitle,
      aboutText: landing.aboutText,
      aboutMarca: landing.aboutMarca,
      aboutEquipo: landing.aboutEquipo,
      aboutTurnos: landing.aboutTurnos,
      galleryItems,
      primaryColor: landing.primaryColor ?? account.branding?.primaryColor ?? null,
      socialLinks: {
        instagram: landing.instagramUrl,
        facebook: landing.facebookUrl,
        tiktok: landing.tiktokUrl,
        website: landing.websiteUrl,
        whatsapp: landing.whatsapp,
      },
      contact: {
        email: landing.publicEmail,
        phone: landing.publicPhone ?? landing.barberia.telefono,
        address: landing.showAddress ? landing.address ?? landing.barberia.direccion ?? mainBranch?.direccion ?? null : null,
        city: landing.city ?? landing.barberia.ciudad ?? null,
        province: landing.province ?? landing.barberia.provincia ?? null,
        branchName: mainBranch?.nombre ?? null,
      },
      booking: {
        enabled: isPublicBookingEnabled(landing),
        mode: branchForServices ? getEffectiveBookingMode(landing, branchForServices) : landing.bookingMode,
        whatsapp: landing.bookingWhatsapp,
        whatsappText: landing.bookingWhatsappText,
        showAboutSection: landing.showAboutSection,
        showPrices: landing.showPrices,
        showBarbers: landing.showBarbers,
        showServices: landing.showServices,
        showGallery: landing.showGallery,
        showAddress: landing.showAddress,
        showBookingButton: landing.showBookingButton,
        showWhatsappButton: landing.showWhatsappButton,
        settings,
      },
    },
    branches: visibleBranches.map((branch) => ({
      sucursalId: branch.id,
      name: branch.nombre,
      address: branch.publicAddressVisible ? branch.direccion : null,
      phone: branch.publicWhatsappPhone ?? branch.telefono,
      active: branch.activa,
      bookingMode: getEffectiveBookingMode(landing, branch),
    })),
    categories,
    services,
    professionals: landing.barberia.barberos
      .filter((professional) => professional.activo && professional.activeForPublicBooking)
      .map((professional) => ({
        professionalId: professional.id,
        sucursalId: professional.sucursalId,
        sucursalName: professional.sucursal.nombre,
        displayName: `${professional.nombre} ${professional.apellido}`.trim(),
        publicRole: professional.publicRole ?? 'Profesional',
        bioShort: professional.bioShort,
        photoUrl: professional.fotoUrl,
        activeForPublicBooking: professional.activeForPublicBooking,
        acceptsPublicBookings: professional.acceptsPublicBookings,
        publicCanChoose: professional.publicCanChoose,
        maxSimultaneousAppointments: professional.maxSimultaneousAppointments,
        serviceIds: resolveProfessionalServiceIds(professional.professionalServices.map((assignment) => assignment.serviceId), allActiveServiceIds),
      })),
  };
}

export async function cleanupExpiredPublicBookingHolds() {
  await prisma.publicBookingHold.updateMany({
    where: {
      status: 'ACTIVE',
      expiresAt: { lt: new Date() },
    },
    data: {
      status: 'EXPIRED',
    },
  });
}

export async function getPublicAvailability(params: {
  landing: LoadedPublicLanding;
  date: string;
  serviceId: string;
  sucursalId?: string | null;
  barberId?: string | null;
  anyBarber?: boolean;
}) {
  await cleanupExpiredPublicBookingHolds();

  const branch = resolveBranchRequirement(params.landing, params.sucursalId);
  if (!branch) {
    throw new Error('Debes elegir una sucursal para consultar disponibilidad.');
  }

  const { service, professionals } = resolveProfessionalCandidates(params.landing, {
    branch,
    serviceId: params.serviceId,
    barberId: params.barberId,
    anyBarber: params.anyBarber,
  });

  if (professionals.length === 0) {
    throw new Error('No hay profesionales disponibles para el servicio y sucursal elegidos.');
  }

  const settings = extractSettings(params.landing.barberia.settings);
  const professionalIds = professionals.map((entry) => entry.serialized.professionalId);
  const [turnos, holds, requests] = await Promise.all([
    prisma.turno.findMany({
      where: {
        barberiaId: params.landing.barberiaId,
        sucursalId: branch.id,
        barberoId: { in: professionalIds },
        fecha: {
          gte: toDayStart(params.date),
          lte: toDayEnd(params.date),
        },
        estado: { notIn: ['CANCELADO', 'NO_ASISTIO'] },
      },
      select: { barberoId: true, horaInicio: true, horaFin: true },
    }),
    prisma.publicBookingHold.findMany({
      where: {
        barberiaId: params.landing.barberiaId,
        sucursalId: branch.id,
        barberId: { in: professionalIds },
        status: 'ACTIVE',
        startsAt: { gte: toDayStart(params.date), lte: toDayEnd(params.date) },
      },
      select: { barberId: true, startsAt: true, endsAt: true },
    }),
    settings.publicRequestBlocksSlot
      ? prisma.publicBookingRequest.findMany({
          where: {
            barberiaId: params.landing.barberiaId,
            sucursalId: branch.id,
            status: 'PENDING',
            requestedStartsAt: { gte: toDayStart(params.date), lte: toDayEnd(params.date) },
            OR: [
              { barberId: { in: professionalIds } },
              { barberId: null },
            ],
          },
          select: { barberId: true, requestedStartsAt: true, requestedEndsAt: true },
        })
      : Promise.resolve([]),
  ]);

  const slots: AvailabilitySlot[] = [];
  for (const professional of professionals) {
    const busyRanges: BusyRange[] = [
      ...turnos.filter((item) => item.barberoId === professional.serialized.professionalId).map((item) => ({ start: toMinutes(item.horaInicio), end: toMinutes(item.horaFin) })),
      ...holds.filter((item) => item.barberId === professional.serialized.professionalId).map((item) => ({ start: item.startsAt.getHours() * 60 + item.startsAt.getMinutes(), end: item.endsAt.getHours() * 60 + item.endsAt.getMinutes() })),
      ...requests
        .filter((item) => item.barberId === null || item.barberId === professional.serialized.professionalId)
        .map((item) => ({ start: item.requestedStartsAt.getHours() * 60 + item.requestedStartsAt.getMinutes(), end: item.requestedEndsAt.getHours() * 60 + item.requestedEndsAt.getMinutes() })),
    ];

    const suggested = suggestSlotsForProfessional({
      date: params.date,
      durationMinutes: service.durationMinutes + serviceRequiresBuffer(service),
      incrementMinutes: settings.appointmentGridIntervalMinutes,
      busyRanges,
      availability: buildProfessionalAvailability(professional.source, professional.source.sucursal),
      capacity: Math.max(1, professional.serialized.maxSimultaneousAppointments),
    });

    for (const slot of suggested) {
      slots.push({
        horaInicio: slot.horaInicio,
        horaFin: slot.horaFin,
        professionalId: professional.serialized.professionalId,
        professionalName: professional.serialized.displayName,
      });
    }
  }

  const dedupedSlots = Array.from(new Map(slots.sort((left, right) => left.horaInicio.localeCompare(right.horaInicio)).map((slot) => [`${slot.horaInicio}:${slot.professionalId}`, slot])).values());
  const effectiveMode = getEffectiveBookingMode(params.landing, branch);

  return {
    mode: effectiveMode,
    branch,
    service,
    professionals: professionals.map((entry) => entry.serialized),
    slots: dedupedSlots,
    settings,
  };
}

function serviceRequiresBuffer(service: SerializedService) {
  return service.isPublicBookable ? 0 : 0;
}

async function upsertPublicClient(tx: Prisma.TransactionClient, params: {
  barberiaId: string;
  sucursalId: string;
  accountId: string;
  fullName: string;
  phone: string;
  email?: string | null;
  note?: string | null;
  acceptsTransactionalNotifications: boolean;
  acceptsMarketingNotifications: boolean;
  preferredChannel?: 'WHATSAPP' | 'EMAIL' | 'SMS' | null;
  source: 'PUBLIC_LANDING' | 'WHATSAPP';
}) {
  const email = params.email?.trim() || null;
  const phone = params.phone.trim();
  const normalizedPhone = normalizePhone(phone);
  const { nombre, apellido } = splitFullName(params.fullName);

  const existing = await tx.cliente.findFirst({
    where: {
      barberiaId: params.barberiaId,
      activo: true,
      OR: [
        normalizedPhone ? { normalizedPhone } : undefined,
        { telefono: phone },
        email ? { email } : undefined,
      ].filter(Boolean) as Array<{ normalizedPhone: string } | { telefono: string } | { email: string }>,
    },
    orderBy: { updatedAt: 'desc' },
  });

  if (existing) {
    return tx.cliente.update({
      where: { id: existing.id },
      data: {
        cuentaId: params.accountId,
        sucursalId: params.sucursalId,
        nombre: existing.nombre || nombre,
        apellido: existing.apellido || apellido,
        telefono: phone,
        normalizedPhone,
        email: email ?? existing.email,
        observaciones: params.note || existing.observaciones,
        source: params.source,
        acceptsTransactionalNotifications: params.acceptsTransactionalNotifications,
        acceptsMarketingNotifications: params.acceptsMarketingNotifications,
        preferredChannel: params.preferredChannel ?? existing.preferredChannel,
      },
    });
  }

  return tx.cliente.create({
    data: {
      cuentaId: params.accountId,
      barberiaId: params.barberiaId,
      sucursalId: params.sucursalId,
      nombre,
      apellido,
      telefono: phone,
      normalizedPhone,
      email,
      observaciones: params.note || null,
      source: params.source,
      acceptsTransactionalNotifications: params.acceptsTransactionalNotifications,
      acceptsMarketingNotifications: params.acceptsMarketingNotifications,
      preferredChannel: params.preferredChannel ?? null,
    },
  });
}

function findMatchingAvailabilitySlot(slots: AvailabilitySlot[], startsAt: Date, barberId?: string | null) {
  const targetStart = `${String(startsAt.getHours()).padStart(2, '0')}:${String(startsAt.getMinutes()).padStart(2, '0')}`;
  return slots.find((slot) => slot.horaInicio === targetStart && (!barberId || slot.professionalId === barberId)) ?? null;
}

export async function createPublicBookingHold(params: {
  landing: LoadedPublicLanding;
  serviceId: string;
  sucursalId: string;
  barberId?: string | null;
  startsAt: Date;
  anyBarber?: boolean;
}) {
  const availability = await getPublicAvailability({
    landing: params.landing,
    date: toDateOnly(params.startsAt),
    serviceId: params.serviceId,
    sucursalId: params.sucursalId,
    barberId: params.barberId,
    anyBarber: params.anyBarber,
  });

  if (availability.mode !== 'CALENDAR_AUTO') {
    throw new Error('La landing no está configurada para confirmación automática de turnos.');
  }

  if (availability.service.requiresApproval) {
    throw new Error('El servicio seleccionado requiere aprobación manual.');
  }

  const slot = findMatchingAvailabilitySlot(availability.slots, params.startsAt, params.barberId);
  if (!slot) {
    throw new Error('El horario elegido ya no está disponible.');
  }

  const settings = availability.settings;
  const hold = await prisma.publicBookingHold.create({
    data: {
      barberiaId: params.landing.barberiaId,
      sucursalId: availability.branch.id,
      barberId: slot.professionalId,
      serviceId: availability.service.serviceId,
      startsAt: params.startsAt,
      endsAt: addMinutes(params.startsAt, availability.service.durationMinutes),
      expiresAt: addMinutes(new Date(), settings.publicBookingHoldMinutes),
      status: 'ACTIVE',
      source: 'PUBLIC_LANDING',
    },
  });

  return {
    hold,
    branch: availability.branch,
    service: availability.service,
    professional: availability.professionals.find((professional) => professional.professionalId === slot.professionalId) ?? null,
    settings,
  };
}

export async function confirmPublicAutoBooking(params: {
  landing: LoadedPublicLanding;
  holdId: string;
  customerName: string;
  customerPhone: string;
  customerEmail?: string | null;
  acceptsTransactionalNotifications: boolean;
  acceptsMarketingNotifications: boolean;
  preferredChannel?: 'WHATSAPP' | 'EMAIL' | 'SMS' | null;
}) {
  await cleanupExpiredPublicBookingHolds();

  const settings = extractSettings(params.landing.barberia.settings);
  const hold = await prisma.publicBookingHold.findFirst({
    where: {
      id: params.holdId,
      barberiaId: params.landing.barberiaId,
      status: 'ACTIVE',
      expiresAt: { gt: new Date() },
    },
    include: {
      barber: true,
      sucursal: true,
      service: {
        include: {
          branchAvailabilities: true,
        },
      },
    },
  });

  if (!hold) {
    throw new Error('La reserva temporal expiró o ya fue utilizada.');
  }

  const branch = params.landing.barberia.sucursales.find((item) => item.id === hold.sucursalId) ?? hold.sucursal;
  const service = getBranchSpecificService(hold.service as LoadedPublicLanding['barberia']['servicios'][number], hold.sucursalId);
  if (!branch || !service) {
    throw new Error('No pudimos reconstruir la reserva pública.');
  }

  const result = await prisma.$transaction(async (tx) => {
    const cliente = await upsertPublicClient(tx, {
      barberiaId: params.landing.barberiaId,
      sucursalId: hold.sucursalId,
      accountId: params.landing.barberia.cuenta!.id,
      fullName: params.customerName,
      phone: params.customerPhone,
      email: params.customerEmail || null,
      note: `Reserva pública desde landing ${params.landing.slug}`,
      acceptsTransactionalNotifications: params.acceptsTransactionalNotifications,
      acceptsMarketingNotifications: params.acceptsMarketingNotifications,
      preferredChannel: params.preferredChannel ?? null,
      source: 'PUBLIC_LANDING',
    });

    const turno = await tx.turno.create({
      data: {
        barberiaId: params.landing.barberiaId,
        sucursalId: hold.sucursalId,
        clienteId: cliente.id,
        barberoId: hold.barberId,
        servicioId: hold.serviceId,
        fecha: new Date(`${toDateOnly(hold.startsAt)}T00:00:00`),
        horaInicio: `${String(hold.startsAt.getHours()).padStart(2, '0')}:${String(hold.startsAt.getMinutes()).padStart(2, '0')}`,
        horaFin: `${String(hold.endsAt.getHours()).padStart(2, '0')}:${String(hold.endsAt.getMinutes()).padStart(2, '0')}`,
        estado: settings.publicBookingDefaultAppointmentStatus,
        estadoAtencion: 'PENDIENTE',
        estadoCobro: 'PENDIENTE',
        precioEstimado: service.publicPrice,
        observaciones: `Reserva pública automática desde landing ${params.landing.slug}`,
        source: 'PUBLIC_LANDING',
      },
    });

    const venta = settings.publicBookingCreateDraftSale
      ? await tx.venta.create({
          data: {
            barberiaId: params.landing.barberiaId,
            sucursalId: hold.sucursalId,
            clienteId: cliente.id,
            turnoId: turno.id,
            barberoId: hold.barberId,
            fecha: new Date(`${toDateOnly(hold.startsAt)}T00:00:00`),
            estado: 'BORRADOR',
            subtotal: service.publicPrice,
            descuentoTotal: 0,
            total: service.publicPrice,
            saldoPendiente: service.publicPrice,
            observacion: `Reserva pública automática desde landing ${params.landing.slug}`,
            items: {
              create: [{
                tipoItem: 'SERVICIO',
                servicioId: hold.serviceId,
                barberoId: hold.barberId,
                descripcion: service.name,
                cantidad: 1,
                precioUnitario: service.publicPrice,
                descuento: 0,
                subtotal: service.publicPrice,
              }],
            },
          },
          include: { items: true },
        })
      : null;

    await tx.publicBookingHold.update({
      where: { id: hold.id },
      data: {
        status: 'CONFIRMED',
        confirmedAt: new Date(),
        customerId: cliente.id,
      },
    });

    return { cliente, turno, venta };
  });

  return {
    hold,
    branch,
    service,
    result,
  };
}

export async function createPublicBookingRequest(params: {
  landing: LoadedPublicLanding;
  serviceId: string;
  sucursalId: string;
  barberId?: string | null;
  requestedStartsAt: Date;
  customerName: string;
  customerPhone: string;
  customerEmail?: string | null;
  message?: string | null;
  acceptsTransactionalNotifications: boolean;
  acceptsMarketingNotifications: boolean;
  preferredChannel?: 'WHATSAPP' | 'EMAIL' | 'SMS' | null;
  anyBarber?: boolean;
}) {
  const availability = await getPublicAvailability({
    landing: params.landing,
    date: toDateOnly(params.requestedStartsAt),
    serviceId: params.serviceId,
    sucursalId: params.sucursalId,
    barberId: params.barberId,
    anyBarber: params.anyBarber,
  });

  if (availability.mode === 'WHATSAPP') {
    throw new Error('La landing está configurada para derivar reservas por WhatsApp.');
  }

  const slot = findMatchingAvailabilitySlot(availability.slots, params.requestedStartsAt, params.barberId);
  if (!slot) {
    throw new Error('El horario solicitado ya no está disponible.');
  }

  const requestRecord = await prisma.$transaction(async (tx) => {
    const customer = await upsertPublicClient(tx, {
      barberiaId: params.landing.barberiaId,
      sucursalId: availability.branch.id,
      accountId: params.landing.barberia.cuenta!.id,
      fullName: params.customerName,
      phone: params.customerPhone,
      email: params.customerEmail || null,
      note: params.message || null,
      acceptsTransactionalNotifications: params.acceptsTransactionalNotifications,
      acceptsMarketingNotifications: params.acceptsMarketingNotifications,
      preferredChannel: params.preferredChannel ?? null,
      source: 'PUBLIC_LANDING',
    });

    return tx.publicBookingRequest.create({
      data: {
        barberiaId: params.landing.barberiaId,
        sucursalId: availability.branch.id,
        barberId: slot.professionalId,
        serviceId: availability.service.serviceId,
        customerId: customer.id,
        customerName: params.customerName,
        customerPhone: params.customerPhone,
        customerEmail: params.customerEmail || null,
        requestedStartsAt: params.requestedStartsAt,
        requestedEndsAt: addMinutes(params.requestedStartsAt, availability.service.durationMinutes),
        message: params.message || null,
        status: 'PENDING',
        source: 'PUBLIC_LANDING',
      },
      include: {
        barber: true,
        sucursal: true,
        service: true,
      },
    });
  });

  return { request: requestRecord, availability };
}

export async function createPublicWhatsappLead(params: {
  landing: LoadedPublicLanding;
  serviceId?: string | null;
  sucursalId?: string | null;
  barberId?: string | null;
  requestedStartsAt?: Date | null;
  customerName?: string | null;
  customerPhone?: string | null;
  customerEmail?: string | null;
  message: string;
}) {
  const branch = params.sucursalId ? params.landing.barberia.sucursales.find((item) => item.id === params.sucursalId) ?? null : null;
  const fallbackSucursalId = branch?.id ?? params.landing.barberia.sucursales[0]?.id ?? null;
  const customerName = params.customerName ?? null;
  const customerPhone = params.customerPhone ?? null;
  const customer = (customerName && customerPhone && fallbackSucursalId)
    ? await prisma.$transaction((tx) => upsertPublicClient(tx, {
        barberiaId: params.landing.barberiaId,
        sucursalId: fallbackSucursalId,
        accountId: params.landing.barberia.cuenta!.id,
        fullName: customerName,
        phone: customerPhone,
        email: params.customerEmail || null,
        note: params.message,
        acceptsTransactionalNotifications: true,
        acceptsMarketingNotifications: false,
        preferredChannel: 'WHATSAPP',
        source: 'WHATSAPP',
      }))
    : null;

  const lead = await prisma.publicBookingLead.create({
    data: {
      barberiaId: params.landing.barberiaId,
      sucursalId: branch?.id ?? null,
      barberId: params.barberId ?? null,
      serviceId: params.serviceId ?? null,
      customerId: customer?.id ?? null,
      customerName: params.customerName || null,
      customerPhone: params.customerPhone || null,
      customerEmail: params.customerEmail || null,
      requestedStartsAt: params.requestedStartsAt ?? null,
      requestedEndsAt: params.requestedStartsAt ? addMinutes(params.requestedStartsAt, 30) : null,
      message: params.message,
      whatsappPhoneUsed: normalizeWhatsappPhone(branch?.publicWhatsappPhone ?? params.landing.bookingWhatsapp ?? params.landing.whatsapp ?? null),
      status: 'NEW',
      source: 'PUBLIC_LANDING',
    },
  });

  return { lead, customer };
}

export async function ensureBarberiaSettings(barberiaId: string) {
  return prisma.barberiaSettings.upsert({
    where: { barberiaId },
    create: {
      barberiaId,
    },
    update: {},
  });
}

export type { LoadedPublicLanding, PublicBookingSettingsSnapshot, SerializedProfessional, SerializedService, AvailabilitySlot };
