import crypto from 'node:crypto';
import { BookingOperationStatus, Prisma, type BarberiaSettings, type LandingConfig, type ProfessionalAvailability, type PublicBookingMode, type Sucursal, type TurnoEstado } from '@prisma/client';
import { buildLandingAssistantPublicConfig, getLandingAssistantPlatformConfig } from './landing-assistant-config.service';
import { DEFAULT_BUSINESS_TIME_ZONE, buildNaiveDateStartValue, buildUtcDateTime, buildWhatsappBookingHandoffMessage, buildWhatsappBookingUrl, formatLocalDateInputValueForTimezone, formatLocalTimeInputValueForTimezone, formatNaiveTimeInputValue, formatUtcDateInputValue, formatUtcTimeInputValue, getBusinessNowForNaiveTimestamp, getLocalDateString, getLocalTimeMinutes, hasAccountFeature, normalizeArgentinaCustomerPhone, normalizeCustomerEmail, normalizeInternationalPhone, normalizeWhatsappPhone, resolveBookingTimezone } from '@barberos/shared';
import { parseGalleryItems } from '../lib/landing-gallery';
import { DEFAULT_PUBLIC_BOOKING_AVAILABILITY, calculateBookingSummary, fromMinutes, resolveProfessionalServiceIds, splitFullName, toMinutes } from '../lib/public-booking';
import { resolveAccountEntitlements } from '../lib/account';
import { prisma } from '../lib/prisma';
import { createAppointmentRequestNotifications, createAppointmentRequestUpdatedNotifications, createPendingTurnoNotifications, createPublicWhatsappLeadNotifications } from './notifications';
import { issuePublicBookingCustomerPortalToken } from './public-booking-access';
import { assertTurnoFitsBarberoConfiguration, enforceOverlapPolicy, validateTurnoReferences } from './turno-reschedule.service';
import { getActiveTenantAccountWhatsAppChannel } from './whatsapp-channel.service';
import { enqueueAndDeliverAppointmentNotification } from './appointment-notification-orchestrator.service';

type LoadedPublicLanding = NonNullable<Awaited<ReturnType<typeof loadPublicLandingContext>>>;

type WeeklyAvailability = Record<number, Array<{ start: string; end: string }>>;

function buildBookingOperationFingerprint(input: Record<string, unknown>) {
  return crypto.createHash('sha256').update(JSON.stringify(input)).digest('hex');
}

function bookingOperationConflict() {
  const conflict = new Error('La clave de operación fue reutilizada con datos diferentes.');
  conflict.name = 'BOOKING_OPERATION_PAYLOAD_MISMATCH';
  return conflict;
}

function bookingSlotUnavailable() {
  const unavailable = new Error('El horario solicitado ya no está disponible.');
  unavailable.name = 'BOOKING_SLOT_UNAVAILABLE';
  return unavailable;
}

async function claimBookingOperation(input: {
  cuentaId: string;
  barberiaId: string;
  operationKey: string;
  origin: string;
  fingerprint: string;
}) {
  try {
    return await prisma.bookingOperation.create({ data: { ...input, leaseOwner: crypto.randomUUID(), leaseExpiresAt: new Date(Date.now() + 60_000) } });
  } catch (error) {
    if (!(error instanceof Prisma.PrismaClientKnownRequestError) || error.code !== 'P2002') {
      throw error;
    }

    const existing = await prisma.bookingOperation.findUniqueOrThrow({
      where: {
        barberiaId_origin_operationKey: {
          barberiaId: input.barberiaId,
          origin: input.origin,
          operationKey: input.operationKey,
        },
      },
    });
    if (existing.fingerprint !== input.fingerprint) {
      throw bookingOperationConflict();
    }
    if (existing.status === BookingOperationStatus.PROCESSING && (!existing.leaseExpiresAt || existing.leaseExpiresAt < new Date())) {
      // Pre-lease rows have no live owner and are therefore safely recoverable.
      const leaseOwner = crypto.randomUUID();
      const claimed = await prisma.bookingOperation.updateMany({ where: { id: existing.id, status: BookingOperationStatus.PROCESSING, OR: [{ leaseExpiresAt: null }, { leaseExpiresAt: { lt: new Date() } }] }, data: { leaseOwner, leaseExpiresAt: new Date(Date.now() + 60_000) } });
      if (claimed.count === 1) return prisma.bookingOperation.findUniqueOrThrow({ where: { id: existing.id } });
    }
    return existing;
  }
}

async function acquireBookingLock(tx: Prisma.TransactionClient, key: string) {
  await tx.$executeRaw(Prisma.sql`SELECT pg_advisory_xact_lock(hashtext(${key}))`);
}

async function loadLockedBookingOperation(tx: Prisma.TransactionClient, input: {
  id: string;
  fingerprint: string;
  lockKey: string;
}) {
  await acquireBookingLock(tx, input.lockKey);
  const operation = await tx.bookingOperation.findUniqueOrThrow({ where: { id: input.id } });
  if (operation.fingerprint !== input.fingerprint) {
    throw bookingOperationConflict();
  }
  return operation;
}

async function completeBookingOperation(tx: Prisma.TransactionClient, id: string, leaseOwner: string | null, data: { turnoId?: string | null; status: BookingOperationStatus }) {
  const result = await tx.bookingOperation.updateMany({ where: { id, status: BookingOperationStatus.PROCESSING, leaseOwner }, data: { ...data, leaseOwner: null, leaseExpiresAt: null } });
  if (result.count !== 1) throw new Error('BOOKING_OPERATION_LEASE_LOST');
}

async function revalidateProfessionalSlot(tx: Prisma.TransactionClient, params: {
  barberiaId: string;
  sucursalId: string;
  barberoId: string;
  fecha: string;
  horaInicio: string;
  horaFin: string;
  capacity: number;
}) {
  // A professional-day lock serializes competing operations before inspecting ranges.
  await acquireBookingLock(tx, `booking-slot:${params.barberiaId}:${params.barberoId}:${params.fecha}`);
  const turnos = await tx.turno.findMany({
    where: {
      barberiaId: params.barberiaId,
      sucursalId: params.sucursalId,
      barberoId: params.barberoId,
      fecha: { gte: toDayStart(params.fecha), lte: toDayEnd(params.fecha) },
      estado: { notIn: ['CANCELADO', 'NO_ASISTIO'] },
    },
    select: { horaInicio: true, horaFin: true },
  });
  const start = toMinutes(params.horaInicio);
  const end = toMinutes(params.horaFin);
  for (let checkpoint = start; checkpoint < end; checkpoint += 1) {
    const overlaps = turnos.filter((turno) => rangesOverlap(checkpoint, checkpoint + 1, toMinutes(turno.horaInicio), toMinutes(turno.horaFin))).length;
    if (overlaps >= Math.max(1, params.capacity)) {
      return false;
    }
  }
  return true;
}

function isCompletedBookingOperation(status: BookingOperationStatus) {
  return status !== BookingOperationStatus.PROCESSING;
}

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
  status: 'AVAILABLE' | 'UNAVAILABLE';
  startsAtUtc: string;
  endsAtUtc: string;
  displayDate: string;
  displayTime: string;
  timezone: string;
  label: string;
};

type BusyRange = {
  start: number;
  end: number;
  source?: 'TURNO' | 'HOLD';
};

type SelectedServiceSummary = {
  primaryService: SerializedService;
  services: SerializedService[];
  totalDurationMinutes: number;
  totalEstimatedPrice: number;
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
  publicBookingRequirePhone: true,
  publicBookingRequireEmail: false,
  publicBookingRequireTransactionalConsent: true,
  publicBookingAskMarketingConsent: true,
};

const PUBLIC_BOOKING_WHATSAPP_REF_PREFIX = 'BF';
const PUBLIC_BOOKING_WHATSAPP_REF_LENGTH = 6;
const PUBLIC_BOOKING_WHATSAPP_REF_TTL_MINUTES = 90;
const PUBLIC_BOOKING_WHATSAPP_RECENT_LOOKUP_HOURS = 24;
const publicBookingRefPattern = /\b(?:c[oó]digo[:\s-]*)?(BF-[A-Z0-9]{6})\b/i;
const LANDING_WHATSAPP_SOURCE_CODE = 'LANDING_WHATSAPP';

function buildAssistantEntryMessage(input: { businessName: string; sourceCode: string }) {
  return [
    `Hola, quiero reservar un turno en ${input.businessName}.`,
    `Origen: ${input.sourceCode}`,
  ].join('\n');
}

function toDateOnly(value: Date | string) {
  const date = typeof value === 'string' ? new Date(value) : value;
  return formatUtcDateInputValue(date);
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

function formatPublicBookingHandoffDate(value: Date) {
  return new Intl.DateTimeFormat('es-AR', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  }).format(value);
}

function formatPublicBookingHandoffTime(value: Date) {
  return new Intl.DateTimeFormat('es-AR', {
    hour: '2-digit',
    minute: '2-digit',
  }).format(value);
}

function resolveLandingBookingTimezone(landing: LoadedPublicLanding, _branch?: Pick<Sucursal, 'id'> | null): string {
  return resolveBookingTimezone(
    landing.barberia.cuenta ? { countryCode: landing.barberia.cuenta.countryCode } : null,
    { pais: landing.barberia.pais },
    null,
    null,
  );
}

function validatePublicCustomerPhone(phone: string) {
  const normalized = normalizeArgentinaCustomerPhone(phone) ?? normalizeInternationalPhone(phone);
  if (!normalized) {
    throw new Error('No pude reconocer ese teléfono. Probá con característica, por ejemplo: 291 504 4843.');
  }

  return normalized;
}

function resolveBookingConfirmationMode(landing: Pick<LandingConfig, 'bookingMode' | 'bookingConfirmationMode'>) {
  if (landing.bookingMode === 'WHATSAPP') {
    return landing.bookingConfirmationMode === 'CALENDAR_AUTO' ? 'CALENDAR_AUTO' : 'CALENDAR_REQUEST';
  }

  return landing.bookingMode === 'CALENDAR_AUTO' ? 'CALENDAR_AUTO' : 'CALENDAR_REQUEST';
}

type AssistantAutoConfirmEligibilityResult =
  | { kind: 'AUTO_CONFIRM' }
  | { kind: 'CREATE_PENDING_TURNO'; reason: 'CUSTOMER_PHONE_REQUIRED' | 'OVERLAP_WARNING' }
  | { kind: 'ASK_RESLOT'; reason: 'SLOT_UNAVAILABLE' | 'OVERLAP_BLOCKED'; message: string };

export async function evaluateAssistantAutoConfirmEligibility(params: {
  landing: LoadedPublicLanding;
  sucursalId: string;
  serviceId: string;
  barberId: string;
  requestedStartsAt: Date;
  customerPhone: string | null;
}): Promise<AssistantAutoConfirmEligibilityResult> {
  if (!params.customerPhone) {
    return { kind: 'CREATE_PENDING_TURNO', reason: 'CUSTOMER_PHONE_REQUIRED' };
  }

  const bookingTimezone = resolveLandingBookingTimezone(params.landing);
  const availability = await getPublicAvailability({
    landing: params.landing,
    date: formatLocalDateInputValueForTimezone(params.requestedStartsAt, bookingTimezone),
    serviceId: params.serviceId,
    sucursalId: params.sucursalId,
    barberId: params.barberId,
    anyBarber: false,
  });
  const slot = findMatchingAvailabilitySlot(availability.slots, params.requestedStartsAt, params.barberId);
  if (!slot) {
    return { kind: 'ASK_RESLOT', reason: 'SLOT_UNAVAILABLE', message: 'El horario solicitado ya no está disponible.' };
  }

  const overlap = await enforceOverlapPolicy({
    barberiaId: params.landing.barberiaId,
    barberoId: slot.professionalId,
    fecha: formatLocalDateInputValueForTimezone(params.requestedStartsAt, bookingTimezone),
    horaInicio: formatLocalTimeInputValueForTimezone(params.requestedStartsAt, bookingTimezone),
    horaFin: formatLocalTimeInputValueForTimezone(addMinutes(params.requestedStartsAt, availability.totalDurationMinutes), bookingTimezone),
  });
  if (!overlap) {
    return { kind: 'AUTO_CONFIRM' };
  }
  if (overlap.overlapPolicy === 'WARN') {
    return { kind: 'CREATE_PENDING_TURNO', reason: 'OVERLAP_WARNING' };
  }
  return { kind: 'ASK_RESLOT', reason: 'OVERLAP_BLOCKED', message: overlap.message };
}

export async function runPublicBookingMaintenance() {
  await cleanupExpiredPublicBookingHolds();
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
    publicBookingRequirePhone: settings.publicBookingRequirePhone,
    publicBookingRequireEmail: settings.publicBookingRequireEmail,
    publicBookingRequireTransactionalConsent: settings.publicBookingRequireTransactionalConsent,
    publicBookingAskMarketingConsent: settings.publicBookingAskMarketingConsent,
  };
}

export function getPublicBookingSettingsSnapshot(settings: BarberiaSettings | null | undefined) {
  return extractSettings(settings);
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

export function resolveBranchRequirement(landing: LoadedPublicLanding, sucursalId?: string | null) {
  const settings = extractSettings(landing.barberia.settings);
  const visibleBranches = landing.barberia.sucursales.filter((branch) => !branch.deleted && branch.activa && branch.isPublicVisible && branch.acceptsPublicBookings);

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

export function resolveVisibleBranches(landing: LoadedPublicLanding) {
  return landing.barberia.sucursales.filter((branch) => !branch.deleted && branch.activa && branch.isPublicVisible && branch.acceptsPublicBookings);
}

export function resolveServicesForLanding(landing: LoadedPublicLanding, branch: Sucursal | null) {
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

function normalizeSelectedServiceIds(params: { serviceId?: string | null; serviceIds?: string[] | null }) {
  const selectedIds = params.serviceIds && params.serviceIds.length > 0
    ? params.serviceIds
    : params.serviceId
      ? [params.serviceId]
      : [];

  return Array.from(new Set(selectedIds.filter(Boolean)));
}

function resolveSelectedServices(landing: LoadedPublicLanding, params: { branch: Sucursal; serviceId?: string | null; serviceIds?: string[] | null }) {
  const services = resolveServicesForLanding(landing, params.branch);
  const selectedServiceIds = normalizeSelectedServiceIds({ serviceId: params.serviceId, serviceIds: params.serviceIds });
  if (selectedServiceIds.length === 0) {
    throw new Error('Debes elegir al menos un servicio para continuar.');
  }

  const selectedServices = selectedServiceIds
    .map((serviceId) => services.find((item) => item.serviceId === serviceId && item.isPublicBookable) ?? null)
    .filter((service): service is SerializedService => Boolean(service));

  if (selectedServices.length !== selectedServiceIds.length) {
    throw new Error('El servicio elegido no está disponible para reservas públicas.');
  }

  const summary = calculateBookingSummary(selectedServices);

  return {
    primaryService: selectedServices[0],
    services: selectedServices,
    totalDurationMinutes: summary.totalDurationMinutes,
    totalEstimatedPrice: summary.totalEstimatedPrice,
  } satisfies SelectedServiceSummary;
}

function buildSelectedServicesNote(services: SerializedService[]) {
  if (services.length <= 1) {
    return null;
  }

  return `Servicios seleccionados: ${services.map((service) => service.name).join(', ')}.`;
}

function joinNotes(...parts: Array<string | null | undefined>) {
  const normalizedParts = parts.map((part) => part?.trim()).filter(Boolean);
  return normalizedParts.length > 0 ? normalizedParts.join('\n\n') : null;
}

export function resolveProfessionalCandidates(landing: LoadedPublicLanding, params: { branch: Sucursal; serviceId?: string | null; serviceIds?: string[] | null; barberId?: string | null; anyBarber?: boolean }) {
  const selection = resolveSelectedServices(landing, params);
  const selectedServiceIds = new Set(selection.services.map((service) => service.serviceId));

  const allActiveServiceIds = resolveServicesForLanding(landing, params.branch).map((item) => item.serviceId);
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
    .filter((entry) => Array.from(selectedServiceIds).every((serviceId) => entry.serialized.serviceIds.includes(serviceId)));

  if (params.barberId) {
    const selected = professionals.find((entry) => entry.serialized.professionalId === params.barberId) ?? null;
    if (!selected) {
      throw new Error('El profesional elegido no está disponible para el servicio y sucursal seleccionados.');
    }
    return { ...selection, professionals: [selected] };
  }

  if (params.anyBarber) {
    return { ...selection, professionals };
  }

  return { ...selection, professionals };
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

function buildSlotsForProfessional(params: {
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
  const slots: Array<{ horaInicio: string; horaFin: string; status: 'AVAILABLE' | 'UNAVAILABLE' }> = [];
  const now = params.now ?? new Date();
  const isToday = getLocalDateString(now, DEFAULT_BUSINESS_TIME_ZONE) === params.date;
  const minStart = isToday ? Math.ceil((getLocalTimeMinutes(now, DEFAULT_BUSINESS_TIME_ZONE) + params.incrementMinutes) / params.incrementMinutes) * params.incrementMinutes : null;

  for (const interval of intervals) {
    const intervalStart = toMinutes(interval.start);
    const intervalEnd = toMinutes(interval.end);

    for (let candidateStart = intervalStart; candidateStart + params.durationMinutes <= intervalEnd; candidateStart += params.incrementMinutes) {
      if (minStart !== null && candidateStart < minStart) {
        continue;
      }

      const candidateEnd = candidateStart + params.durationMinutes;
      slots.push({
        horaInicio: fromMinutes(candidateStart),
        horaFin: fromMinutes(candidateEnd),
        status: canFitRange({ busyRanges: params.busyRanges, capacity: params.capacity, start: candidateStart, end: candidateEnd }) ? 'AVAILABLE' : 'UNAVAILABLE',
      });
    }
  }

  return slots;
}

function getEffectiveBookingMode(
  landing: Pick<LandingConfig, 'bookingMode' | 'bookingConfirmationMode'>,
  branch?: Pick<Sucursal, 'publicBookingModeOverride'> | null,
): PublicBookingMode {
  return branch?.publicBookingModeOverride ?? resolveBookingConfirmationMode(landing);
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
              primarySpecialty: {
                select: {
                  slug: true,
                  area: {
                    select: {
                      slug: true,
                    },
                  },
                },
              },
            },
          },
          settings: true,
          sucursales: {
            where: { activa: true, deleted: false },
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

export async function hasPublishedLandingAccess(landing: Awaited<ReturnType<typeof loadPublicLandingContext>> | null): Promise<boolean> {
  if (!isPublishedLanding(landing)) {
    return false;
  }

  const entitlements = await resolveAccountEntitlements(landing.barberia.cuenta!.id);
  return Boolean(entitlements?.accessDecision.canAccessDashboard && entitlements.features.includes('ACCOUNT_LANDING'));
}

export async function hasPublicBookingFeature(landing: LoadedPublicLanding): Promise<boolean> {
  const entitlements = await resolveAccountEntitlements(landing.barberia.cuenta!.id);
  return Boolean(entitlements?.accessDecision.canAccessDashboard && entitlements.features.includes('PUBLIC_BOOKING'));
}

export async function isPublicBookingEnabled(landing: LoadedPublicLanding) {
  return await hasPublicBookingFeature(landing) && landing.bookingEnabled;
}

export async function serializePublicLanding(landing: LoadedPublicLanding) {
  const settings = extractSettings(landing.barberia.settings);
  const visibleBranches = landing.barberia.sucursales.filter((branch) => !branch.deleted && branch.activa && branch.isPublicVisible && branch.acceptsPublicBookings);
  const branchForServices = resolveBranchRequirement(landing, settings.defaultSucursalId) ?? visibleBranches[0] ?? null;
  const services = resolveServicesForLanding(landing, branchForServices);
  const allActiveServiceIds = services.map((service) => service.serviceId);
  const categories = [...new Set(services.map((service) => service.category))];
  const mainBranch = visibleBranches[0] ?? null;
  const account = landing.barberia.cuenta!;
  const entitlements = await resolveAccountEntitlements(account.id);
  const features = new Set(entitlements?.features ?? []);
  const publicBookingEnabled = Boolean(entitlements?.accessDecision.canAccessDashboard && features.has('PUBLIC_BOOKING'));
  const galleryItems = parseGalleryItems(landing.galleryItems).slice(0, 3);
  const assistantEnabled = landing.whatsappAssistantEnabled && landing.bookingWhatsappDestination === 'ASSISTED';
  const accountChannel = assistantEnabled
    ? await getActiveTenantAccountWhatsAppChannel({
        accountId: account.id,
        barberiaId: landing.barberiaId,
      })
    : null;
  const assistantPhone = assistantEnabled
    ? normalizeInternationalPhone(accountChannel?.displayPhoneNumber ?? null)
    : null;
  const assistantEntryUrl = assistantPhone
    ? buildWhatsappBookingUrl(
        assistantPhone,
        buildAssistantEntryMessage({
          businessName: landing.title ?? landing.barberia.nombre,
          sourceCode: LANDING_WHATSAPP_SOURCE_CODE,
        }),
      )
    : null;
  const ownerLandingAssistantEnabled = Boolean(
    landing.assistantConfigJson
    && typeof landing.assistantConfigJson === 'object'
    && !Array.isArray(landing.assistantConfigJson)
    && landing.assistantConfigJson.enabled === true,
  );
  const landingAssistantConfig = buildLandingAssistantPublicConfig({
    platformConfig: await getLandingAssistantPlatformConfig(),
    ownerEnabled: ownerLandingAssistantEnabled,
    accentColor: landing.primaryColor ?? account.branding?.primaryColor ?? null,
  });

  return {
    account: {
      id: account.id,
      name: account.businessName,
      slug: account.slug,
      publicSlug: landing.slug,
      plan: account.plan,
      realPlan: entitlements?.realPlan ?? account.plan,
      effectivePlan: entitlements?.effectivePlan ?? account.plan,
      features: {
        customBranding: features.has('CUSTOM_BRANDING'),
        publicBooking: features.has('PUBLIC_BOOKING'),
        multiBranch: features.has('MULTI_BRANCH'),
      },
      publicBookingEnabled,
      bookingPath: `/turnos/${account.slug}`,
      productProfile: account.primarySpecialty
        ? {
          specialty: {
            slug: account.primarySpecialty.slug,
            area: {
              slug: account.primarySpecialty.area.slug,
            },
          },
        }
        : null,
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
        enabled: publicBookingEnabled && landing.bookingEnabled,
        mode: branchForServices ? getEffectiveBookingMode(landing, branchForServices) : landing.bookingMode,
        confirmationMode: resolveBookingConfirmationMode(landing),
        opensWhatsappAtEnd: landing.bookingMode === 'WHATSAPP',
        assistantEnabled,
        assistantEntryUrl,
        whatsappDestination: landing.bookingWhatsappDestination,
        whatsapp: assistantPhone ?? landing.bookingWhatsapp,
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
      assistant: {
        enabled: landingAssistantConfig.enabled,
        assistantName: landingAssistantConfig.assistantName,
        welcomeMessage: landingAssistantConfig.welcomeMessage,
        collapsedHelpText: landingAssistantConfig.collapsedHelpText,
        handoffEnabled: landingAssistantConfig.handoffEnabled,
        askPhoneBeforeHandoff: landingAssistantConfig.askPhoneBeforeHandoff,
        defaultPrimaryOptions: landingAssistantConfig.defaultPrimaryOptions,
        accentColor: landingAssistantConfig.accentColor,
        assets: landingAssistantConfig.assets,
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
  serviceId?: string | null;
  serviceIds?: string[] | null;
  sucursalId?: string | null;
  barberId?: string | null;
  anyBarber?: boolean;
}) {
  await runPublicBookingMaintenance();

  const branch = resolveBranchRequirement(params.landing, params.sucursalId);
  if (!branch) {
    throw new Error('Debes elegir una sucursal para consultar disponibilidad.');
  }
  const bookingTimezone = resolveLandingBookingTimezone(params.landing, branch);

  const { primaryService, services, totalDurationMinutes, totalEstimatedPrice, professionals } = resolveProfessionalCandidates(params.landing, {
    branch,
    serviceId: params.serviceId,
    serviceIds: params.serviceIds,
    barberId: params.barberId,
    anyBarber: params.anyBarber,
  });

  if (professionals.length === 0) {
    throw new Error('No hay profesionales disponibles para el servicio y sucursal elegidos.');
  }

  const settings = extractSettings(params.landing.barberia.settings);
  const professionalIds = professionals.map((entry) => entry.serialized.professionalId);
  const [turnos, holds] = await Promise.all([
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
        startsAt: {
          gte: buildUtcDateTime(params.date, '00:00', bookingTimezone),
          lte: buildUtcDateTime(params.date, '23:59', bookingTimezone),
        },
      },
      select: { barberId: true, startsAt: true, endsAt: true },
    }),
  ]);

  const slots: AvailabilitySlot[] = [];
  let candidateSlotsCount = 0;
  let blockedByTurnosCount = 0;
  for (const professional of professionals) {
    const busyRanges: BusyRange[] = [
      ...turnos.filter((item) => item.barberoId === professional.serialized.professionalId).map((item) => ({ start: toMinutes(item.horaInicio), end: toMinutes(item.horaFin), source: 'TURNO' as const })),
      ...holds.filter((item) => item.barberId === professional.serialized.professionalId).map((item) => ({ start: toMinutes(formatLocalTimeInputValueForTimezone(item.startsAt, bookingTimezone)), end: toMinutes(formatLocalTimeInputValueForTimezone(item.endsAt, bookingTimezone)), source: 'HOLD' as const })),
    ];

    const suggested = buildSlotsForProfessional({
      date: params.date,
      durationMinutes: totalDurationMinutes + services.reduce((sum, service) => sum + serviceRequiresBuffer(service), 0),
      incrementMinutes: settings.appointmentGridIntervalMinutes,
      busyRanges,
      availability: buildProfessionalAvailability(professional.source, professional.source.sucursal),
      capacity: Math.max(1, professional.serialized.maxSimultaneousAppointments),
    });

    candidateSlotsCount += suggested.length;
    blockedByTurnosCount += suggested.filter((slot) => slot.status === 'UNAVAILABLE' && busyRanges.some((range) => range.source === 'TURNO' && rangesOverlap(toMinutes(slot.horaInicio), toMinutes(slot.horaFin), range.start, range.end))).length;

    for (const slot of suggested) {
      const startsAtUtc = buildUtcDateTime(params.date, slot.horaInicio, bookingTimezone);
      const endsAtUtc = buildUtcDateTime(params.date, slot.horaFin, bookingTimezone);
      slots.push({
        horaInicio: slot.horaInicio,
        horaFin: slot.horaFin,
        professionalId: professional.serialized.professionalId,
        professionalName: professional.serialized.displayName,
        status: slot.status,
        startsAtUtc: startsAtUtc.toISOString(),
        endsAtUtc: endsAtUtc.toISOString(),
        displayDate: params.date,
        displayTime: slot.horaInicio,
        timezone: bookingTimezone,
        label: slot.horaInicio,
      });
    }
  }

  const dedupedSlots = Array.from(new Map(slots.sort((left, right) => left.horaInicio.localeCompare(right.horaInicio)).map((slot) => [`${slot.horaInicio}:${slot.professionalId}`, slot])).values());
  const effectiveMode = getEffectiveBookingMode(params.landing, branch);

  return {
    mode: effectiveMode,
    branch,
    service: primaryService,
    services,
    totalDurationMinutes,
    totalEstimatedPrice,
    professionals: professionals.map((entry) => entry.serialized),
    slots: dedupedSlots,
    settings,
    observability: {
      professionalIds,
      serviceId: primaryService.serviceId,
      sucursalId: branch.id,
      date: params.date,
      serviceDuration: totalDurationMinutes,
      candidateSlotsCount,
      blockedByTurnosCount,
      returnedSlotsCount: dedupedSlots.filter((slot) => slot.status === 'AVAILABLE').length,
    },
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
  preserveDistinctNameOnPhoneMatch?: boolean;
}) {
  const email = normalizeCustomerEmail(params.email);
  const phone = params.phone.trim();
  const normalizedPhone = normalizeArgentinaCustomerPhone(phone) ?? normalizeInternationalPhone(phone);
  const { nombre, apellido } = splitFullName(params.fullName);

  const normalizeComparableCustomerName = (value: string) => value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  const areCustomerNamesEquivalent = (left: string, right: string) => {
    const normalizedLeft = normalizeComparableCustomerName(left);
    const normalizedRight = normalizeComparableCustomerName(right);

    if (!normalizedLeft || !normalizedRight) {
      return false;
    }

    if (normalizedLeft === normalizedRight) {
      return true;
    }

    const leftSplit = splitFullName(left);
    const rightSplit = splitFullName(right);
    const leftFirst = normalizeComparableCustomerName(leftSplit.nombre);
    const leftLast = normalizeComparableCustomerName(leftSplit.apellido);
    const rightFirst = normalizeComparableCustomerName(rightSplit.nombre);
    const rightLast = normalizeComparableCustomerName(rightSplit.apellido);

    return Boolean(
      leftLast
      && rightLast
      && leftLast === rightLast
      && leftFirst.length >= 3
      && rightFirst.length >= 3
      && (leftFirst.startsWith(rightFirst) || rightFirst.startsWith(leftFirst)),
    );
  };

  const buildClienteFullName = (cliente: { nombre: string; apellido: string }) => `${cliente.nombre} ${cliente.apellido}`.trim();

  const matchingWhere = {
    barberiaId: params.barberiaId,
    activo: true,
    OR: [
      normalizedPhone ? { normalizedPhone } : undefined,
      { telefono: phone },
      email ? { email } : undefined,
    ].filter(Boolean) as Array<{ normalizedPhone: string } | { telefono: string } | { email: string }>,
  };

  const matchingCandidates = await tx.cliente.findMany({
    where: matchingWhere,
    orderBy: { updatedAt: 'desc' },
  });

  const existing = params.preserveDistinctNameOnPhoneMatch
    ? matchingCandidates.find((candidate) => areCustomerNamesEquivalent(buildClienteFullName(candidate), params.fullName)) ?? null
    : matchingCandidates[0] ?? null;

  let selectedClient = existing;

  if (!selectedClient && params.preserveDistinctNameOnPhoneMatch) {
    selectedClient = await tx.cliente.findFirst({
      where: {
        barberiaId: params.barberiaId,
        activo: true,
        nombre: { equals: nombre, mode: 'insensitive' },
        apellido: { equals: apellido, mode: 'insensitive' },
      },
      orderBy: { updatedAt: 'desc' },
    });
  }

  if (selectedClient) {
    const shouldUpdateIdentity = params.preserveDistinctNameOnPhoneMatch;

    return tx.cliente.update({
      where: { id: selectedClient.id },
      data: {
        cuentaId: params.accountId,
        sucursalId: params.sucursalId,
        nombre: shouldUpdateIdentity ? nombre : undefined,
        apellido: shouldUpdateIdentity ? apellido : undefined,
        telefono: phone,
        normalizedPhone,
        email: email ?? selectedClient.email,
        observaciones: params.note || selectedClient.observaciones,
        source: params.source,
        acceptsTransactionalNotifications: params.acceptsTransactionalNotifications,
        acceptsMarketingNotifications: params.acceptsMarketingNotifications,
        preferredChannel: params.preferredChannel ?? selectedClient.preferredChannel,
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
  const timeZone = slots[0]?.timezone ?? DEFAULT_BUSINESS_TIME_ZONE;
  const targetStart = formatLocalTimeInputValueForTimezone(startsAt, timeZone);
  return slots.find((slot) => slot.status === 'AVAILABLE' && slot.horaInicio === targetStart && (!barberId || slot.professionalId === barberId)) ?? null;
}

export async function createPublicBookingHold(params: {
  landing: LoadedPublicLanding;
  serviceId?: string | null;
  serviceIds?: string[] | null;
  sucursalId: string;
  barberId?: string | null;
  startsAt: Date;
  anyBarber?: boolean;
}) {
  const bookingTimezone = resolveLandingBookingTimezone(params.landing);
  const availability = await getPublicAvailability({
    landing: params.landing,
    date: formatLocalDateInputValueForTimezone(params.startsAt, bookingTimezone),
    serviceId: params.serviceId,
    serviceIds: params.serviceIds,
    sucursalId: params.sucursalId,
    barberId: params.barberId,
    anyBarber: params.anyBarber,
  });

  if (availability.mode !== 'CALENDAR_AUTO') {
    throw new Error('La landing no está configurada para confirmación automática de turnos.');
  }

  if (availability.services.some((service) => service.requiresApproval)) {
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
      endsAt: addMinutes(params.startsAt, availability.totalDurationMinutes),
      expiresAt: addMinutes(new Date(), settings.publicBookingHoldMinutes),
      status: 'ACTIVE',
      source: 'PUBLIC_LANDING',
    },
  });

  return {
    hold,
    branch: availability.branch,
    service: availability.service,
    services: availability.services,
    totalDurationMinutes: availability.totalDurationMinutes,
    totalEstimatedPrice: availability.totalEstimatedPrice,
    professional: availability.professionals.find((professional) => professional.professionalId === slot.professionalId) ?? null,
    settings,
  };
}

export async function confirmPublicAutoBooking(params: {
  landing: LoadedPublicLanding;
  holdId: string;
  serviceId?: string | null;
  serviceIds?: string[] | null;
  customerName: string;
  customerPhone: string;
  customerEmail?: string | null;
  acceptsTransactionalNotifications: boolean;
  acceptsMarketingNotifications: boolean;
  preferredChannel?: 'WHATSAPP' | 'EMAIL' | 'SMS' | null;
  operationKey?: string | null;
  operationOrigin?: string | null;
}) {
  await cleanupExpiredPublicBookingHolds();
  const normalizedCustomerPhone = validatePublicCustomerPhone(params.customerPhone);
  const normalizedCustomerEmail = normalizeCustomerEmail(params.customerEmail);
  const operationKey = params.operationKey?.trim() || crypto.randomUUID();
  const operationOrigin = params.operationOrigin?.trim() || 'PUBLIC_BOOKING_AUTO';
  const operationFingerprint = buildBookingOperationFingerprint({
    kind: 'AUTO_BOOKING', holdId: params.holdId, serviceId: params.serviceId ?? null,
    serviceIds: [...(params.serviceIds ?? [])].sort(), customerName: params.customerName.trim(),
    customerPhone: normalizedCustomerPhone, customerEmail: normalizedCustomerEmail,
    acceptsTransactionalNotifications: params.acceptsTransactionalNotifications,
    acceptsMarketingNotifications: params.acceptsMarketingNotifications,
    preferredChannel: params.preferredChannel ?? null,
  });
  const operation = await claimBookingOperation({
    cuentaId: params.landing.barberia.cuenta!.id,
    barberiaId: params.landing.barberiaId,
    operationKey,
    origin: operationOrigin,
    fingerprint: operationFingerprint,
  });

  const settings = extractSettings(params.landing.barberia.settings);
  const hold = await prisma.publicBookingHold.findFirst({
    where: { id: params.holdId, barberiaId: params.landing.barberiaId },
    include: {
      barber: true,
      sucursal: true,
      service: { include: { branchAvailabilities: true } },
    },
  });
  if (!hold) {
    throw new Error('La reserva temporal expiró o ya fue utilizada.');
  }

  const branch = params.landing.barberia.sucursales.find((item) => item.id === hold.sucursalId) ?? hold.sucursal;
  const bookingTimezone = resolveLandingBookingTimezone(params.landing, branch);
  const service = getBranchSpecificService(hold.service as LoadedPublicLanding['barberia']['servicios'][number], hold.sucursalId);
  if (!branch || !service) {
    throw new Error('No pudimos reconstruir la reserva pública.');
  }

  const selectedServiceIds = normalizeSelectedServiceIds({
    serviceId: params.serviceId ?? hold.serviceId,
    serviceIds: params.serviceIds,
  });
  const selection = resolveSelectedServices(params.landing, {
    branch,
    serviceId: selectedServiceIds[0] ?? hold.serviceId,
    serviceIds: selectedServiceIds,
  });
  if (selection.primaryService.serviceId !== hold.serviceId) {
    throw new Error('La reserva temporal no coincide con los servicios seleccionados.');
  }
  if (addMinutes(hold.startsAt, selection.totalDurationMinutes).getTime() !== hold.endsAt.getTime()) {
    throw new Error('La reserva temporal no coincide con la duración solicitada.');
  }

  const selectedServicesNote = buildSelectedServicesNote(selection.services);
  const outcome = await prisma.$transaction(async (tx) => {
    const lockedOperation = await loadLockedBookingOperation(tx, {
      id: operation.id,
      fingerprint: operationFingerprint,
      lockKey: `booking-operation:${params.landing.barberiaId}:${operationOrigin}:${operationKey}`,
    });
    if (isCompletedBookingOperation(lockedOperation.status)) {
      if (lockedOperation.status === BookingOperationStatus.SLOT_UNAVAILABLE || !lockedOperation.turnoId) {
        return { kind: 'SLOT_UNAVAILABLE' as const };
      }
      const turno = await tx.turno.findUniqueOrThrow({ where: { id: lockedOperation.turnoId }, include: { cliente: true } });
      return { kind: 'REPLAY' as const, result: { cliente: turno.cliente, turno, venta: null, portalAccess: null } };
    }

    const activeHold = await tx.publicBookingHold.findFirst({
      where: { id: hold.id, barberiaId: params.landing.barberiaId, status: 'ACTIVE', expiresAt: { gt: new Date() } },
    });
    if (!activeHold) {
      throw new Error('La reserva temporal expiró o ya fue utilizada.');
    }

    const bookingDate = formatLocalDateInputValueForTimezone(hold.startsAt, bookingTimezone);
    const fecha = buildNaiveDateStartValue(bookingDate);
    const horaInicio = formatLocalTimeInputValueForTimezone(hold.startsAt, bookingTimezone);
    const horaFin = formatLocalTimeInputValueForTimezone(hold.endsAt, bookingTimezone);
    if (!await revalidateProfessionalSlot(tx, {
      barberiaId: params.landing.barberiaId,
      sucursalId: hold.sucursalId,
      barberoId: hold.barberId,
      fecha: bookingDate,
      horaInicio,
      horaFin,
      capacity: hold.barber.maxSimultaneousAppointments,
    })) {
      await completeBookingOperation(tx, lockedOperation.id, lockedOperation.leaseOwner, { status: BookingOperationStatus.SLOT_UNAVAILABLE });
      return { kind: 'SLOT_UNAVAILABLE' as const };
    }

    const cliente = await upsertPublicClient(tx, {
      barberiaId: params.landing.barberiaId,
      sucursalId: hold.sucursalId,
      accountId: params.landing.barberia.cuenta!.id,
      fullName: params.customerName,
      phone: normalizedCustomerPhone,
      email: normalizedCustomerEmail,
      note: joinNotes(`Reserva pública desde landing ${params.landing.slug}`, selectedServicesNote),
      acceptsTransactionalNotifications: params.acceptsTransactionalNotifications,
      acceptsMarketingNotifications: params.acceptsMarketingNotifications,
      preferredChannel: params.preferredChannel ?? null,
      source: 'PUBLIC_LANDING',
    });
    const turno = await tx.turno.create({
      data: {
        barberiaId: params.landing.barberiaId, sucursalId: hold.sucursalId, clienteId: cliente.id,
        barberoId: hold.barberId, servicioId: hold.serviceId, fecha, horaInicio, horaFin,
        estado: 'CONFIRMADO', estadoAtencion: 'PENDIENTE', estadoCobro: 'PENDIENTE',
        precioEstimado: selection.totalEstimatedPrice,
        observaciones: joinNotes(`Reserva pública automática desde landing ${params.landing.slug}`, selectedServicesNote),
        source: 'PUBLIC_LANDING',
      },
    });
    const portalAccess = await issuePublicBookingCustomerPortalToken(tx, {
      barberiaId: params.landing.barberiaId, turnoId: turno.id, metadata: { source: 'public_landing_auto_booking' },
    });
    await createPendingTurnoNotifications(tx, {
      barberiaId: params.landing.barberiaId, cuentaId: params.landing.barberia.cuenta?.id ?? null,
      turnoId: turno.id, customerName: `${cliente.nombre} ${cliente.apellido}`.trim(), serviceName: service.name,
      barberName: `${hold.barber.nombre} ${hold.barber.apellido}`.trim(), startsAt: hold.startsAt, estado: 'CONFIRMADO',
    });
    const venta = settings.publicBookingCreateDraftSale
      ? await tx.venta.create({
          data: {
            barberiaId: params.landing.barberiaId, sucursalId: hold.sucursalId, clienteId: cliente.id,
            turnoId: turno.id, barberoId: hold.barberId, fecha, estado: 'BORRADOR',
            subtotal: selection.totalEstimatedPrice, descuentoTotal: 0, total: selection.totalEstimatedPrice,
            saldoPendiente: selection.totalEstimatedPrice,
            observacion: joinNotes(`Reserva pública automática desde landing ${params.landing.slug}`, selectedServicesNote),
            items: { create: selection.services.map((selectedService) => ({
              tipoItem: 'SERVICIO', servicioId: selectedService.serviceId, barberoId: hold.barberId,
              descripcion: selectedService.name, cantidad: 1, precioUnitario: selectedService.publicPrice,
              descuento: 0, subtotal: selectedService.publicPrice,
            })) },
          }, include: { items: true },
        })
      : null;
    await tx.publicBookingHold.update({
      where: { id: hold.id }, data: { status: 'CONFIRMED', confirmedAt: new Date(), customerId: cliente.id },
    });
    await completeBookingOperation(tx, lockedOperation.id, lockedOperation.leaseOwner, { turnoId: turno.id, status: BookingOperationStatus.CONFIRMED });
    return { kind: 'CREATED' as const, result: { cliente, turno, venta, portalAccess } };
  });

  if (outcome.kind === 'SLOT_UNAVAILABLE') {
    throw bookingSlotUnavailable();
  }
  if (outcome.kind === 'CREATED') void enqueueAndDeliverAppointmentNotification({ turnoId: outcome.result.turno.id, barberiaId: params.landing.barberiaId, cuentaId: params.landing.barberia.cuenta!.id, event: 'BOOKING_CONFIRMED', version: `${operationOrigin}:${operationKey}` });
  return { hold, branch, service, result: outcome.result, replayed: outcome.kind === 'REPLAY' };
}

export async function createPublicPendingBooking(params: {
  landing: LoadedPublicLanding;
  serviceId?: string | null;
  serviceIds?: string[] | null;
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
  estado?: 'PENDIENTE' | 'CONFIRMADO';
  operationKey?: string | null;
  operationOrigin?: string | null;
}) {
  await runPublicBookingMaintenance();
  const normalizedCustomerPhone = validatePublicCustomerPhone(params.customerPhone);
  const normalizedCustomerEmail = normalizeCustomerEmail(params.customerEmail);
  const operationKey = params.operationKey?.trim() || crypto.randomUUID();
  const operationOrigin = params.operationOrigin?.trim() || 'PUBLIC_BOOKING_PENDING';
  const operationFingerprint = buildBookingOperationFingerprint({
    kind: 'PENDING_BOOKING', sucursalId: params.sucursalId, serviceId: params.serviceId ?? null,
    serviceIds: [...(params.serviceIds ?? [])].sort(), barberId: params.barberId ?? null,
    requestedStartsAt: params.requestedStartsAt.toISOString(), estado: params.estado ?? 'PENDIENTE',
    customerName: params.customerName.trim(), customerPhone: normalizedCustomerPhone, customerEmail: normalizedCustomerEmail,
    message: params.message?.trim() ?? null, acceptsTransactionalNotifications: params.acceptsTransactionalNotifications,
    acceptsMarketingNotifications: params.acceptsMarketingNotifications, preferredChannel: params.preferredChannel ?? null,
    anyBarber: params.anyBarber === true,
  });
  const operation = await claimBookingOperation({
    cuentaId: params.landing.barberia.cuenta!.id, barberiaId: params.landing.barberiaId,
    operationKey, origin: operationOrigin, fingerprint: operationFingerprint,
  });
  const bookingTimezone = resolveLandingBookingTimezone(params.landing);
  const availability = await getPublicAvailability({
    landing: params.landing, date: formatLocalDateInputValueForTimezone(params.requestedStartsAt, bookingTimezone),
    serviceId: params.serviceId, serviceIds: params.serviceIds, sucursalId: params.sucursalId,
    barberId: params.barberId, anyBarber: params.anyBarber,
  });
  const slot = findMatchingAvailabilitySlot(availability.slots, params.requestedStartsAt, params.barberId);
  const horaInicio = formatLocalTimeInputValueForTimezone(params.requestedStartsAt, bookingTimezone);
  const horaFin = formatLocalTimeInputValueForTimezone(addMinutes(params.requestedStartsAt, availability.totalDurationMinutes), bookingTimezone);
  const bookingDate = formatLocalDateInputValueForTimezone(params.requestedStartsAt, bookingTimezone);
  const fecha = buildNaiveDateStartValue(bookingDate);
  const selectedServicesNote = buildSelectedServicesNote(availability.services);
  const capacity = slot
    ? availability.professionals.find((professional) => professional.professionalId === slot.professionalId)?.maxSimultaneousAppointments ?? 1
    : 1;

  const outcome = await prisma.$transaction(async (tx) => {
    const lockedOperation = await loadLockedBookingOperation(tx, {
      id: operation.id, fingerprint: operationFingerprint,
      lockKey: `booking-operation:${params.landing.barberiaId}:${operationOrigin}:${operationKey}`,
    });
    if (isCompletedBookingOperation(lockedOperation.status)) {
      if (lockedOperation.status === BookingOperationStatus.SLOT_UNAVAILABLE || !lockedOperation.turnoId) {
        return { kind: 'SLOT_UNAVAILABLE' as const };
      }
      const turno = await tx.turno.findUniqueOrThrow({ where: { id: lockedOperation.turnoId }, include: { cliente: true } });
      return { kind: 'REPLAY' as const, result: { cliente: turno.cliente, turno, portalAccess: null } };
    }
    if (!slot || !await revalidateProfessionalSlot(tx, {
      barberiaId: params.landing.barberiaId, sucursalId: availability.branch.id, barberoId: slot?.professionalId ?? '',
      fecha: bookingDate, horaInicio, horaFin, capacity,
    })) {
      await completeBookingOperation(tx, lockedOperation.id, lockedOperation.leaseOwner, { status: BookingOperationStatus.SLOT_UNAVAILABLE });
      return { kind: 'SLOT_UNAVAILABLE' as const };
    }
    const cliente = await upsertPublicClient(tx, {
      barberiaId: params.landing.barberiaId, sucursalId: availability.branch.id, accountId: params.landing.barberia.cuenta!.id,
      fullName: params.customerName, phone: normalizedCustomerPhone, email: normalizedCustomerEmail,
      note: joinNotes(params.message || null, selectedServicesNote),
      acceptsTransactionalNotifications: params.acceptsTransactionalNotifications,
      acceptsMarketingNotifications: params.acceptsMarketingNotifications,
      preferredChannel: params.preferredChannel ?? null, source: 'PUBLIC_LANDING',
    });
    const turno = await tx.turno.create({
      data: {
        barberiaId: params.landing.barberiaId, sucursalId: availability.branch.id, clienteId: cliente.id,
        barberoId: slot.professionalId, servicioId: availability.service.serviceId, fecha, horaInicio, horaFin,
        estado: params.estado ?? 'PENDIENTE', estadoAtencion: 'PENDIENTE', estadoCobro: 'PENDIENTE',
        precioEstimado: availability.totalEstimatedPrice,
        observaciones: joinNotes(`Reserva pública desde landing ${params.landing.slug}`, params.message || null, selectedServicesNote),
        source: 'PUBLIC_LANDING',
      },
    });
    const portalAccess = await issuePublicBookingCustomerPortalToken(tx, {
      barberiaId: params.landing.barberiaId, turnoId: turno.id, metadata: { source: 'public_landing_pending_booking' },
    });
    if (turno.estado === 'PENDIENTE') {
      await createPendingTurnoNotifications(tx, {
        barberiaId: params.landing.barberiaId, cuentaId: params.landing.barberia.cuenta?.id ?? null,
        turnoId: turno.id, customerName: `${cliente.nombre} ${cliente.apellido}`.trim(),
        serviceName: availability.service.name, barberName: slot.professionalName, startsAt: params.requestedStartsAt,
      });
    }
    await completeBookingOperation(tx, lockedOperation.id, lockedOperation.leaseOwner, { turnoId: turno.id, status: turno.estado === 'CONFIRMADO' ? BookingOperationStatus.CONFIRMED : BookingOperationStatus.PENDING_APPROVAL });
    return { kind: 'CREATED' as const, result: { cliente, turno, portalAccess } };
  });
  if (outcome.kind === 'SLOT_UNAVAILABLE') {
    throw bookingSlotUnavailable();
  }
  if (outcome.kind === 'CREATED') void enqueueAndDeliverAppointmentNotification({ turnoId: outcome.result.turno.id, barberiaId: params.landing.barberiaId, cuentaId: params.landing.barberia.cuenta!.id, event: outcome.result.turno.estado === 'CONFIRMADO' ? 'BOOKING_CONFIRMED' : 'BOOKING_PENDING_APPROVAL', version: `${operationOrigin}:${operationKey}` });
  return { availability, result: outcome.result, replayed: outcome.kind === 'REPLAY' };
}

export async function createPublicWhatsappLead(params: {
  landing: LoadedPublicLanding;
  serviceId?: string | null;
  serviceIds?: string[] | null;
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
  const selection = branch
    ? resolveSelectedServices(params.landing, {
        branch,
        serviceId: params.serviceId,
        serviceIds: params.serviceIds,
      })
    : null;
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
        note: joinNotes(params.message, buildSelectedServicesNote(selection?.services ?? [])),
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
      serviceId: selection?.primaryService.serviceId ?? params.serviceId ?? null,
      customerId: customer?.id ?? null,
      customerName: params.customerName || null,
      customerPhone: params.customerPhone || null,
      customerEmail: params.customerEmail || null,
      requestedStartsAt: params.requestedStartsAt ?? null,
      requestedEndsAt: params.requestedStartsAt ? addMinutes(params.requestedStartsAt, selection?.totalDurationMinutes ?? 30) : null,
      message: joinNotes(params.message, buildSelectedServicesNote(selection?.services ?? [])) ?? params.message,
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
