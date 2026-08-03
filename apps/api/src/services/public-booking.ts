import { Prisma, type BarberiaSettings, type LandingConfig, type ProfessionalAvailability, type PublicBookingMode, type Sucursal, type TurnoEstado } from '@prisma/client';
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
  source?: 'TURNO' | 'HOLD' | 'REQUEST';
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

function normalizePublicBookingRef(value: string | null | undefined) {
  const normalized = (value ?? '').trim().toUpperCase().replace(/[^A-Z0-9-]/g, '');
  return /^BF-[A-Z0-9]{6}$/.test(normalized) ? normalized : null;
}

function extractPublicBookingRefFromText(text: string | null | undefined) {
  const match = (text ?? '').match(publicBookingRefPattern);
  return normalizePublicBookingRef(match?.[1] ?? null);
}

function buildRandomPublicBookingRef() {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let token = '';

  for (let index = 0; index < PUBLIC_BOOKING_WHATSAPP_REF_LENGTH; index += 1) {
    token += alphabet[Math.floor(Math.random() * alphabet.length)];
  }

  return `${PUBLIC_BOOKING_WHATSAPP_REF_PREFIX}-${token}`;
}

async function generateUniquePublicBookingRef(tx: Prisma.TransactionClient) {
  for (let attempt = 0; attempt < 10; attempt += 1) {
    const candidate = buildRandomPublicBookingRef();
    const existing = await tx.publicBookingRequest.findFirst({
      where: { publicRef: candidate },
      select: { id: true },
    });

    if (!existing) {
      return candidate;
    }
  }

  throw new Error('No pudimos generar un código público único para la solicitud.');
}

function resolveBookingConfirmationMode(landing: Pick<LandingConfig, 'bookingMode' | 'bookingConfirmationMode'>) {
  if (landing.bookingMode === 'WHATSAPP') {
    return landing.bookingConfirmationMode === 'CALENDAR_AUTO' ? 'CALENDAR_AUTO' : 'CALENDAR_REQUEST';
  }

  return landing.bookingMode === 'CALENDAR_AUTO' ? 'CALENDAR_AUTO' : 'CALENDAR_REQUEST';
}

export function isAssistedWhatsappBookingFlow(landing: Pick<LandingConfig, 'bookingMode' | 'bookingConfirmationMode' | 'bookingWhatsappDestination'>) {
  return landing.bookingMode === 'WHATSAPP'
    && landing.bookingWhatsappDestination === 'ASSISTED'
    && resolveBookingConfirmationMode(landing) === 'CALENDAR_REQUEST';
}

function resolveAssistedWhatsappPhone(landing: Pick<LandingConfig, 'bookingWhatsapp' | 'whatsapp'>) {
  return normalizeInternationalPhone(landing.bookingWhatsapp ?? landing.whatsapp ?? null);
}

function normalizeIncomingWhatsappPhone(value: string | null | undefined) {
  const raw = (value ?? '').trim();
  if (!raw || /[a-z]/i.test(raw)) {
    return null;
  }

  const strict = normalizeInternationalPhone(raw);
  if (strict) {
    return strict;
  }

  const digits = raw.replace(/\D+/g, '');
  return /^[1-9]\d{7,14}$/.test(digits) ? `+${digits}` : null;
}

function validatePublicCustomerPhone(phone: string) {
  const normalized = normalizeArgentinaCustomerPhone(phone) ?? normalizeInternationalPhone(phone);
  if (!normalized) {
    throw new Error('No pude reconocer ese teléfono. Probá con característica, por ejemplo: 291 504 4843.');
  }

  return normalized;
}

export async function cleanupExpiredWaitingPublicBookingRequests(now = new Date()) {
  await prisma.publicBookingRequest.updateMany({
    where: {
      status: 'WAITING_WHATSAPP_CONFIRMATION',
      publicRefExpiresAt: { lt: now },
      whatsappHandoffStatus: 'WAITING',
    },
    data: {
      whatsappHandoffStatus: 'EXPIRED',
    },
  });
}

export async function cleanupExpiredOperationalPublicBookingRequests(now = new Date()) {
  const businessNow = getBusinessNowForNaiveTimestamp(now, DEFAULT_BUSINESS_TIME_ZONE);

  await prisma.publicBookingRequest.updateMany({
    where: {
      status: { in: ['PENDING', 'WAITING_WHATSAPP_CONFIRMATION'] },
      requestedEndsAt: { lt: businessNow },
    },
    data: {
      status: 'EXPIRED',
    },
  });
}

export async function runPublicBookingMaintenance(now = new Date()) {
  await cleanupExpiredPublicBookingHolds();
  await cleanupExpiredWaitingPublicBookingRequests(now);
  await cleanupExpiredOperationalPublicBookingRequests(now);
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

type ApprovePublicBookingRequestResult =
  | {
      ok: true;
      turno: { id: string };
      request: { id: string; status: 'APPROVED'; approvedTurnoId: string };
      portalUrl: string | null;
    }
  | {
      ok: false;
      code: 'NOT_FOUND' | 'INVALID_STATUS' | 'INSUFFICIENT_REQUEST_DATA' | 'INVALID_REFERENCES' | 'TURNO_CONFIGURATION_INVALID' | 'OVERLAP_BLOCKED' | 'OVERLAP_WARNING';
      message: string;
      overlapPolicy?: 'BLOCK' | 'WARN' | 'ALLOW';
      canForce?: boolean;
      conflicts?: Array<Record<string, unknown>>;
    };

type AssistantAutoConfirmEligibilityResult =
  | { kind: 'AUTO_CONFIRM' }
  | { kind: 'FALLBACK_REQUEST'; reason: 'CUSTOMER_PHONE_REQUIRED' | 'OVERLAP_WARNING' }
  | { kind: 'ASK_RESLOT'; reason: 'SLOT_UNAVAILABLE' | 'OVERLAP_BLOCKED'; message: string };

export async function evaluateAssistantAutoConfirmEligibility(params: {
  landing: LoadedPublicLanding;
  sucursalId: string;
  serviceId: string;
  barberId: string;
  requestedStartsAt: Date;
  customerPhone: string | null;
}) : Promise<AssistantAutoConfirmEligibilityResult> {
  if (!params.customerPhone) {
    return {
      kind: 'FALLBACK_REQUEST',
      reason: 'CUSTOMER_PHONE_REQUIRED',
    };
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
    return {
      kind: 'ASK_RESLOT',
      reason: 'SLOT_UNAVAILABLE',
      message: 'El horario solicitado ya no está disponible.',
    };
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
    return {
      kind: 'FALLBACK_REQUEST',
      reason: 'OVERLAP_WARNING',
    };
  }

  return {
    kind: 'ASK_RESLOT',
    reason: 'OVERLAP_BLOCKED',
    message: overlap.message,
  };
}

export async function approvePublicBookingRequestToTurno(params: {
  requestId: string;
  barberiaId: string;
  approvedByUserId?: string | null;
  forceOverlap?: boolean;
  issuePortalAccess?: boolean;
  auditAction?: string | null;
  auditMetadata?: Prisma.InputJsonValue;
}) : Promise<ApprovePublicBookingRequestResult> {
  const bookingRequest = await prisma.publicBookingRequest.findFirst({
    where: {
      id: params.requestId,
      barberiaId: params.barberiaId,
    },
    include: {
      customer: true,
      service: true,
      barberia: { select: { pais: true, cuenta: { select: { businessName: true, countryCode: true } } } },
      barber: {
        select: {
          id: true,
          nombre: true,
          apellido: true,
          professionalServices: { select: { serviceId: true } },
          publicAvailability: {
            select: {
              dayOfWeek: true,
              startTime: true,
              endTime: true,
            },
          },
          sucursal: { select: { publicOpeningHours: true } },
        },
      },
      sucursal: { select: { id: true, nombre: true } },
    },
  });

  if (!bookingRequest) {
    return {
      ok: false,
      code: 'NOT_FOUND',
      message: 'No encontramos la solicitud pública indicada.',
    };
  }

  if (!['PENDING', 'WAITING_WHATSAPP_CONFIRMATION'].includes(bookingRequest.status)) {
    return {
      ok: false,
      code: 'INVALID_STATUS',
      message: 'Esta solicitud ya no se puede aprobar porque ya fue resuelta.',
    };
  }

  if (!bookingRequest.barberId || !bookingRequest.customerId) {
    return {
      ok: false,
      code: 'INSUFFICIENT_REQUEST_DATA',
      message: 'La solicitud pública no tiene suficiente información para aprobarse.',
    };
  }

  const settings = await prisma.barberiaSettings.findUnique({
    where: { barberiaId: params.barberiaId },
  });
  const effectiveSettings = extractSettings(settings);
  const bookingTimezone = resolveBookingTimezone(
    bookingRequest.barberia.cuenta ? { countryCode: bookingRequest.barberia.cuenta.countryCode } : null,
    { pais: bookingRequest.barberia.pais },
    null,
    null,
  );
  const requestedDate = formatLocalDateInputValueForTimezone(bookingRequest.requestedStartsAt, bookingTimezone);
  const requestedStartTime = formatLocalTimeInputValueForTimezone(bookingRequest.requestedStartsAt, bookingTimezone);
  const requestedEndTime = formatLocalTimeInputValueForTimezone(bookingRequest.requestedEndsAt, bookingTimezone);

  const overlap = await enforceOverlapPolicy({
    barberiaId: params.barberiaId,
    barberoId: bookingRequest.barberId,
    fecha: requestedDate,
    horaInicio: requestedStartTime,
    horaFin: requestedEndTime,
    forceOverlap: params.forceOverlap,
  });

  if (overlap) {
    return {
      ok: false,
      code: overlap.overlapPolicy === 'WARN' ? 'OVERLAP_WARNING' : 'OVERLAP_BLOCKED',
      message: overlap.message,
      overlapPolicy: overlap.overlapPolicy,
      canForce: overlap.canForce,
      conflicts: overlap.conflictingAppointments as Array<Record<string, unknown>>,
    };
  }

  const { cliente, barbero, servicio } = await validateTurnoReferences({
    barberiaId: params.barberiaId,
    clienteId: bookingRequest.customerId,
    barberoId: bookingRequest.barberId,
    servicioId: bookingRequest.serviceId,
  });

  if (!cliente || !barbero || !servicio) {
    return {
      ok: false,
      code: 'INVALID_REFERENCES',
      message: 'La solicitud pública ya no tiene referencias válidas para crear el turno.',
    };
  }

  try {
    assertTurnoFitsBarberoConfiguration({
      fecha: requestedDate,
      horaInicio: requestedStartTime,
      horaFin: requestedEndTime,
      servicioId: bookingRequest.serviceId,
      barbero,
    });
  } catch (error) {
    return {
      ok: false,
      code: 'TURNO_CONFIGURATION_INVALID',
      message: error instanceof Error ? error.message : 'El horario ya no encaja con la agenda configurada del profesional.',
    };
  }

  const result = await prisma.$transaction(async (tx) => {
    const turno = await tx.turno.create({
      data: {
        barberiaId: params.barberiaId,
        sucursalId: bookingRequest.sucursalId,
        clienteId: bookingRequest.customerId!,
        barberoId: bookingRequest.barberId!,
        servicioId: bookingRequest.serviceId,
        fecha: buildNaiveDateStartValue(requestedDate),
        horaInicio: requestedStartTime,
        horaFin: requestedEndTime,
        estado: 'CONFIRMADO',
        estadoAtencion: 'PENDIENTE',
        estadoCobro: 'PENDIENTE',
        precioEstimado: bookingRequest.service.precio,
        observaciones: bookingRequest.message || 'Solicitud pública aprobada automáticamente.',
        source: 'PUBLIC_LANDING',
      },
      select: { id: true },
    });

    if (effectiveSettings.publicBookingCreateDraftSale) {
      await tx.venta.create({
        data: {
          barberiaId: params.barberiaId,
          sucursalId: bookingRequest.sucursalId,
          clienteId: bookingRequest.customerId!,
          turnoId: turno.id,
          barberoId: bookingRequest.barberId!,
          fecha: buildNaiveDateStartValue(requestedDate),
          estado: 'BORRADOR',
          subtotal: bookingRequest.service.precio,
          descuentoTotal: 0,
          total: bookingRequest.service.precio,
          saldoPendiente: bookingRequest.service.precio,
          observacion: bookingRequest.message || 'Solicitud pública aprobada',
          items: {
            create: [{
              tipoItem: 'SERVICIO',
              servicioId: bookingRequest.serviceId,
              barberoId: bookingRequest.barberId!,
              descripcion: bookingRequest.service.nombre,
              cantidad: 1,
              precioUnitario: bookingRequest.service.precio,
              descuento: 0,
              subtotal: bookingRequest.service.precio,
            }],
          },
        },
      });
    }

    const updatedRequest = await tx.publicBookingRequest.update({
      where: { id: bookingRequest.id },
      data: {
        status: 'APPROVED',
        approvedAt: new Date(),
        approvedByUserId: params.approvedByUserId ?? null,
        approvedTurnoId: turno.id,
      },
      select: { id: true, status: true, approvedTurnoId: true },
    });

    const issuedPortalToken = params.issuePortalAccess
      ? await issuePublicBookingCustomerPortalToken(tx, {
        barberiaId: params.barberiaId,
        turnoId: turno.id,
        metadata: {
          source: 'whatsapp_booking_assistant_auto_confirm',
        },
      })
      : null;

    return {
      turno,
      request: updatedRequest,
      portalUrl: issuedPortalToken?.portalUrl ?? null,
    };
  });

  if (params.auditAction) {
    await prisma.technicalAuditLog.create({
      data: {
        actorUserId: params.approvedByUserId ?? null,
        action: params.auditAction,
        entityType: 'PublicBookingRequest',
        entityId: bookingRequest.id,
        metadataJson: params.auditMetadata ?? {
          turnoId: result.turno.id,
          approved: true,
        },
      },
    });

  }

  return {
    ok: true,
    turno: result.turno,
    request: {
      id: result.request.id,
      status: 'APPROVED',
      approvedTurnoId: result.request.approvedTurnoId ?? result.turno.id,
    },
    portalUrl: result.portalUrl,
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
        startsAt: {
          gte: buildUtcDateTime(params.date, '00:00', bookingTimezone),
          lte: buildUtcDateTime(params.date, '23:59', bookingTimezone),
        },
      },
      select: { barberId: true, startsAt: true, endsAt: true },
    }),
    prisma.publicBookingRequest.findMany({
      where: {
        barberiaId: params.landing.barberiaId,
        sucursalId: branch.id,
        status: { in: ['WAITING_WHATSAPP_CONFIRMATION', 'PENDING', 'APPROVED'] },
        customerCancelledAt: null,
        requestedStartsAt: {
          gte: buildUtcDateTime(params.date, '00:00', bookingTimezone),
          lte: buildUtcDateTime(params.date, '23:59', bookingTimezone),
        },
        OR: [
          { barberId: { in: professionalIds } },
          { barberId: null },
        ],
      },
      select: { barberId: true, requestedStartsAt: true, requestedEndsAt: true, approvedTurnoId: true },
    }),
  ]);

  const slots: AvailabilitySlot[] = [];
  let candidateSlotsCount = 0;
  let blockedByTurnosCount = 0;
  let blockedByRequestsCount = 0;
  for (const professional of professionals) {
    const busyRanges: BusyRange[] = [
      ...turnos.filter((item) => item.barberoId === professional.serialized.professionalId).map((item) => ({ start: toMinutes(item.horaInicio), end: toMinutes(item.horaFin), source: 'TURNO' as const })),
      ...holds.filter((item) => item.barberId === professional.serialized.professionalId).map((item) => ({ start: toMinutes(formatLocalTimeInputValueForTimezone(item.startsAt, bookingTimezone)), end: toMinutes(formatLocalTimeInputValueForTimezone(item.endsAt, bookingTimezone)), source: 'HOLD' as const })),
      ...requests
        .filter((item) => !item.approvedTurnoId)
        .filter((item) => item.barberId === null || item.barberId === professional.serialized.professionalId)
        .map((item) => ({ start: toMinutes(formatLocalTimeInputValueForTimezone(item.requestedStartsAt, bookingTimezone)), end: toMinutes(formatLocalTimeInputValueForTimezone(item.requestedEndsAt, bookingTimezone)), source: 'REQUEST' as const })),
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
    blockedByRequestsCount += suggested.filter((slot) => slot.status === 'UNAVAILABLE' && busyRanges.some((range) => range.source === 'REQUEST' && rangesOverlap(toMinutes(slot.horaInicio), toMinutes(slot.horaFin), range.start, range.end))).length;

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
      blockedByRequestsCount,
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
}) {
  await cleanupExpiredPublicBookingHolds();
  validatePublicCustomerPhone(params.customerPhone);
  const normalizedCustomerEmail = normalizeCustomerEmail(params.customerEmail);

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
  validatePublicCustomerPhone(params.customerPhone);

  const result = await prisma.$transaction(async (tx) => {
    const cliente = await upsertPublicClient(tx, {
      barberiaId: params.landing.barberiaId,
      sucursalId: hold.sucursalId,
      accountId: params.landing.barberia.cuenta!.id,
      fullName: params.customerName,
      phone: params.customerPhone,
      email: normalizedCustomerEmail,
      note: joinNotes(`Reserva pública desde landing ${params.landing.slug}`, selectedServicesNote),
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
        fecha: buildNaiveDateStartValue(formatLocalDateInputValueForTimezone(hold.startsAt, bookingTimezone)),
        horaInicio: formatLocalTimeInputValueForTimezone(hold.startsAt, bookingTimezone),
        horaFin: formatLocalTimeInputValueForTimezone(hold.endsAt, bookingTimezone),
        estado: 'CONFIRMADO',
        estadoAtencion: 'PENDIENTE',
        estadoCobro: 'PENDIENTE',
        precioEstimado: selection.totalEstimatedPrice,
        observaciones: joinNotes(`Reserva pública automática desde landing ${params.landing.slug}`, selectedServicesNote),
        source: 'PUBLIC_LANDING',
      },
    });

    const portalAccess = await issuePublicBookingCustomerPortalToken(tx, {
      barberiaId: params.landing.barberiaId,
      turnoId: turno.id,
      metadata: {
        source: 'public_landing_auto_booking',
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
            fecha: buildNaiveDateStartValue(formatLocalDateInputValueForTimezone(hold.startsAt, bookingTimezone)),
            estado: 'BORRADOR',
            subtotal: selection.totalEstimatedPrice,
            descuentoTotal: 0,
            total: selection.totalEstimatedPrice,
            saldoPendiente: selection.totalEstimatedPrice,
            observacion: joinNotes(`Reserva pública automática desde landing ${params.landing.slug}`, selectedServicesNote),
            items: {
              create: selection.services.map((selectedService) => ({
                tipoItem: 'SERVICIO',
                servicioId: selectedService.serviceId,
                barberoId: hold.barberId,
                descripcion: selectedService.name,
                cantidad: 1,
                precioUnitario: selectedService.publicPrice,
                descuento: 0,
                subtotal: selectedService.publicPrice,
              })),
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

    return { cliente, turno, venta, portalAccess };
  });

  return {
    hold,
    branch,
    service,
    result,
  };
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
}) {
  await runPublicBookingMaintenance();
  const normalizedCustomerEmail = normalizeCustomerEmail(params.customerEmail);
  const normalizedCustomerPhone = validatePublicCustomerPhone(params.customerPhone);
  const bookingTimezone = resolveLandingBookingTimezone(params.landing);
  const availability = await getPublicAvailability({
    landing: params.landing,
    date: formatLocalDateInputValueForTimezone(params.requestedStartsAt, bookingTimezone),
    serviceId: params.serviceId,
    serviceIds: params.serviceIds,
    sucursalId: params.sucursalId,
    barberId: params.barberId,
    anyBarber: params.anyBarber,
  });

  if (availability.mode !== 'CALENDAR_REQUEST') {
    throw new Error('La landing no está configurada para aprobación de turnos.');
  }

  const slot = findMatchingAvailabilitySlot(availability.slots, params.requestedStartsAt, params.barberId);
  if (!slot) {
    throw new Error('El horario solicitado ya no está disponible.');
  }

  const selectedServicesNote = buildSelectedServicesNote(availability.services);
  const result = await prisma.$transaction(async (tx) => {
    const cliente = await upsertPublicClient(tx, {
      barberiaId: params.landing.barberiaId,
      sucursalId: availability.branch.id,
      accountId: params.landing.barberia.cuenta!.id,
      fullName: params.customerName,
      phone: params.customerPhone,
      email: normalizedCustomerEmail,
      note: joinNotes(params.message || null, selectedServicesNote),
      acceptsTransactionalNotifications: params.acceptsTransactionalNotifications,
      acceptsMarketingNotifications: params.acceptsMarketingNotifications,
      preferredChannel: params.preferredChannel ?? null,
      source: 'PUBLIC_LANDING',
    });

    const turno = await tx.turno.create({
      data: {
        barberiaId: params.landing.barberiaId,
        sucursalId: availability.branch.id,
        clienteId: cliente.id,
        barberoId: slot.professionalId,
        servicioId: availability.service.serviceId,
        fecha: buildNaiveDateStartValue(formatLocalDateInputValueForTimezone(params.requestedStartsAt, bookingTimezone)),
        horaInicio: formatLocalTimeInputValueForTimezone(params.requestedStartsAt, bookingTimezone),
        horaFin: formatLocalTimeInputValueForTimezone(addMinutes(params.requestedStartsAt, availability.totalDurationMinutes), bookingTimezone),
        estado: 'PENDIENTE',
        estadoAtencion: 'PENDIENTE',
        estadoCobro: 'PENDIENTE',
        precioEstimado: availability.totalEstimatedPrice,
        observaciones: joinNotes(`Reserva pública pendiente desde landing ${params.landing.slug}`, params.message || null, selectedServicesNote),
        source: 'PUBLIC_LANDING',
      },
    });

    const portalAccess = await issuePublicBookingCustomerPortalToken(tx, {
      barberiaId: params.landing.barberiaId,
      turnoId: turno.id,
      metadata: {
        source: 'public_landing_pending_booking',
      },
    });

    await createPendingTurnoNotifications(tx, {
      barberiaId: params.landing.barberiaId,
      cuentaId: params.landing.barberia.cuenta?.id ?? null,
      turnoId: turno.id,
      customerName: `${cliente.nombre} ${cliente.apellido}`.trim(),
      serviceName: availability.service.name,
      barberName: slot.professionalName,
      startsAt: params.requestedStartsAt,
    });

    return { cliente, turno, portalAccess };
  });

  return { availability, result };
}

export async function createPublicBookingRequest(params: {
  landing: LoadedPublicLanding;
  serviceId?: string | null;
  serviceIds?: string[] | null;
  sucursalId: string;
  barberId?: string | null;
  requestedStartsAt: Date;
  customerName: string;
  customerPhone?: string | null;
  customerEmail?: string | null;
  message?: string | null;
  acceptsTransactionalNotifications: boolean;
  acceptsMarketingNotifications: boolean;
  preferredChannel?: 'WHATSAPP' | 'EMAIL' | 'SMS' | null;
  anyBarber?: boolean;
  conversationContext?: {
    threadId: string;
    channel: 'WHATSAPP_CLOUD' | 'LANDING_ASSISTANT';
    whatsappContactId?: string | null;
    waId?: string | null;
    occurredAt: Date;
    confirmedAt?: Date;
  } | null;
  whatsappConversationContext?: {
    threadId: string;
    whatsappContactId?: string | null;
    waId?: string | null;
    occurredAt: Date;
    confirmedAt?: Date;
  } | null;
}) {
  await runPublicBookingMaintenance();
  const normalizedCustomerEmail = normalizeCustomerEmail(params.customerEmail);
  const conversationContext = params.conversationContext ?? (params.whatsappConversationContext
    ? {
      ...params.whatsappConversationContext,
      channel: 'WHATSAPP_CLOUD' as const,
    }
    : null);
  const normalizedCustomerPhone = params.customerPhone ? validatePublicCustomerPhone(params.customerPhone) : null;
  if (!normalizedCustomerPhone && !conversationContext?.whatsappContactId) {
    throw new Error('No pude reconocer ese teléfono. Probá con característica, por ejemplo: 291 504 4843.');
  }

  const bookingTimezone = resolveLandingBookingTimezone(params.landing);

  const availability = await getPublicAvailability({
    landing: params.landing,
    date: formatLocalDateInputValueForTimezone(params.requestedStartsAt, bookingTimezone),
    serviceId: params.serviceId,
    serviceIds: params.serviceIds,
    sucursalId: params.sucursalId,
    barberId: params.barberId,
    anyBarber: params.anyBarber,
  });

  const assistedWhatsappFlow = isAssistedWhatsappBookingFlow(params.landing);
  const confirmedFromConversation = Boolean(conversationContext);
  const confirmedFromWhatsappConversation = conversationContext?.channel === 'WHATSAPP_CLOUD';

  if (availability.mode === 'WHATSAPP' && !assistedWhatsappFlow) {
    throw new Error('La landing está configurada para derivar reservas por WhatsApp.');
  }

  const slot = findMatchingAvailabilitySlot(availability.slots, params.requestedStartsAt, params.barberId);
  if (!slot) {
    throw new Error('El horario solicitado ya no está disponible.');
  }

  const requestRecord = await prisma.$transaction(async (tx) => {
    const customer = normalizedCustomerPhone
      ? await upsertPublicClient(tx, {
        barberiaId: params.landing.barberiaId,
        sucursalId: availability.branch.id,
        accountId: params.landing.barberia.cuenta!.id,
        fullName: params.customerName,
        phone: params.customerPhone!,
        email: normalizedCustomerEmail,
        note: joinNotes(params.message || null, buildSelectedServicesNote(availability.services)),
        acceptsTransactionalNotifications: params.acceptsTransactionalNotifications,
        acceptsMarketingNotifications: params.acceptsMarketingNotifications,
        preferredChannel: params.preferredChannel ?? null,
        source: confirmedFromWhatsappConversation ? 'WHATSAPP' : 'PUBLIC_LANDING',
        preserveDistinctNameOnPhoneMatch: confirmedFromConversation,
      })
      : null;

    const publicRef = assistedWhatsappFlow && !confirmedFromConversation ? await generateUniquePublicBookingRef(tx) : null;
    const publicRefExpiresAt = assistedWhatsappFlow && !confirmedFromConversation
      ? addMinutes(new Date(), PUBLIC_BOOKING_WHATSAPP_REF_TTL_MINUTES)
      : null;

    const request = await tx.publicBookingRequest.create({
      data: {
        barberiaId: params.landing.barberiaId,
        sucursalId: availability.branch.id,
        barberId: slot.professionalId,
        serviceId: availability.service.serviceId,
        customerId: customer?.id ?? null,
        customerName: params.customerName,
        customerPhone: params.customerPhone ?? null,
        contactPhoneNormalized: normalizedCustomerPhone,
        customerEmail: normalizedCustomerEmail,
        requestedStartsAt: params.requestedStartsAt,
        requestedEndsAt: addMinutes(params.requestedStartsAt, availability.totalDurationMinutes),
        message: joinNotes(params.message || null, buildSelectedServicesNote(availability.services)),
        status: confirmedFromConversation
          ? 'PENDING'
          : assistedWhatsappFlow
            ? 'WAITING_WHATSAPP_CONFIRMATION'
            : 'PENDING',
        source: 'PUBLIC_LANDING',
        publicRef,
        publicRefExpiresAt,
        whatsappHandoffStatus: confirmedFromWhatsappConversation
          ? 'RECEIVED'
          : assistedWhatsappFlow
            ? 'WAITING'
            : 'NONE',
        whatsappThreadId: conversationContext?.threadId ?? null,
        whatsappContactId: confirmedFromWhatsappConversation ? conversationContext?.whatsappContactId ?? null : null,
        whatsappWaId: confirmedFromWhatsappConversation ? conversationContext?.waId ?? null : null,
        receivedViaWhatsAppAt: confirmedFromWhatsappConversation ? conversationContext?.occurredAt ?? null : null,
        customerConfirmedAt: conversationContext?.confirmedAt ?? conversationContext?.occurredAt ?? null,
      },
      include: {
        barber: true,
        sucursal: true,
        service: true,
      },
    });

    await createAppointmentRequestNotifications(tx, {
      barberiaId: params.landing.barberiaId,
      cuentaId: params.landing.barberia.cuenta?.id ?? null,
      requestId: request.id,
      customerName: request.customerName,
      serviceName: request.service.nombre,
      barberName: request.barber ? `${request.barber.nombre} ${request.barber.apellido}`.trim() : null,
      requestedStartsAt: request.requestedStartsAt,
    });

    return request;
  });

  const assistedWhatsappPhone = assistedWhatsappFlow ? resolveAssistedWhatsappPhone(params.landing) : null;
  const handoff = assistedWhatsappFlow && requestRecord.publicRef && requestRecord.publicRefExpiresAt && assistedWhatsappPhone
    ? (() => {
        const whatsappMessage = buildWhatsappBookingHandoffMessage({
          businessName: params.landing.barberia.nombre,
          branchName: availability.branch.nombre,
          serviceNames: availability.services.map((service) => service.name),
          professionalName: slot.professionalName,
          dateLabel: formatPublicBookingHandoffDate(params.requestedStartsAt),
          timeLabel: formatPublicBookingHandoffTime(params.requestedStartsAt),
          publicRef: requestRecord.publicRef,
        });

        return {
          destination: 'ASSISTED' as const,
          publicRef: requestRecord.publicRef,
          expiresAt: requestRecord.publicRefExpiresAt,
          whatsappPhone: assistedWhatsappPhone,
          whatsappMessage,
          whatsappUrl: buildWhatsappBookingUrl(assistedWhatsappPhone, whatsappMessage),
        };
      })()
    : null;

  return { request: requestRecord, availability, handoff };
}

async function createGeneralWhatsappLead(input: {
  barberiaId: string;
  cuentaId: string | null;
  sucursalId: string | null;
  message: string;
  customerPhone: string | null;
  customerPhoneNormalized: string | null;
  occurredAt: Date;
}) {
  const lead = await prisma.publicBookingLead.create({
    data: {
      barberiaId: input.barberiaId,
      sucursalId: input.sucursalId,
      customerPhone: input.customerPhone,
      message: input.message,
      whatsappPhoneUsed: input.customerPhoneNormalized,
      status: 'NEW',
      source: 'WHATSAPP',
    },
  });

  await createPublicWhatsappLeadNotifications(prisma, {
    barberiaId: input.barberiaId,
    cuentaId: input.cuentaId,
    leadId: lead.id,
    messagePreview: input.message,
    occurredAt: input.occurredAt,
  });

  return lead;
}

async function resolveBarberiaFromWhatsappText(text: string) {
  const normalizedText = text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

  const candidates = await prisma.landingConfig.findMany({
    where: {
      enabled: true,
      bookingEnabled: true,
      bookingMode: 'WHATSAPP',
      bookingWhatsappDestination: 'ASSISTED',
    },
    select: {
      barberiaId: true,
      title: true,
      barberia: {
        select: {
          nombre: true,
          cuentaId: true,
          sucursales: {
            where: { activa: true, deleted: false },
            orderBy: { createdAt: 'asc' },
            select: { id: true },
            take: 1,
          },
        },
      },
    },
  });

  const matches = candidates.filter((candidate) => {
    const names = [candidate.title, candidate.barberia.nombre]
      .filter((value): value is string => Boolean(value))
      .map((value) => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase());

    return names.some((name) => name.length >= 3 && normalizedText.includes(name));
  });

  return matches.length === 1
    ? {
        barberiaId: matches[0].barberiaId,
        cuentaId: matches[0].barberia.cuentaId,
        sucursalId: matches[0].barberia.sucursales[0]?.id ?? null,
      }
    : null;
}

export async function handleIncomingWhatsappAssistedBookingMessage(input: {
  text: string | null;
  phoneNumber: string | null;
  whatsappContactId: string | null;
  waId: string | null;
  threadId: string;
  occurredAt: Date;
}) {
  await runPublicBookingMaintenance(input.occurredAt);

  const text = input.text?.trim() ?? '';
  const normalizedPhone = normalizeIncomingWhatsappPhone(input.phoneNumber ?? input.whatsappContactId ?? input.waId);
  const publicRef = extractPublicBookingRefFromText(text);

  if (publicRef) {
    const matchedByRef = await prisma.publicBookingRequest.findFirst({
      where: {
        publicRef,
        publicRefExpiresAt: { gt: input.occurredAt },
        status: { in: ['WAITING_WHATSAPP_CONFIRMATION', 'PENDING'] },
      },
      select: {
        id: true,
        barberiaId: true,
        sucursalId: true,
        customerId: true,
        status: true,
        customerName: true,
        requestedStartsAt: true,
        barberia: { select: { cuentaId: true } },
      },
    });

    if (matchedByRef) {
      await prisma.publicBookingRequest.update({
        where: { id: matchedByRef.id },
        data: {
          status: matchedByRef.status === 'WAITING_WHATSAPP_CONFIRMATION' ? 'PENDING' : matchedByRef.status,
          contactPhoneNormalized: normalizedPhone,
          whatsappContactId: input.whatsappContactId ?? input.waId,
          whatsappWaId: input.waId,
          whatsappThreadId: input.threadId,
          receivedViaWhatsAppAt: input.occurredAt,
          whatsappHandoffStatus: 'RECEIVED',
          source: 'PUBLIC_LANDING',
        },
      });

      await createAppointmentRequestUpdatedNotifications(prisma, {
        barberiaId: matchedByRef.barberiaId,
        cuentaId: matchedByRef.barberia.cuentaId,
        requestId: matchedByRef.id,
        title: 'Solicitud recibida por WhatsApp',
        message: `${matchedByRef.customerName} confirmó por WhatsApp la solicitud para ${formatPublicBookingHandoffDate(matchedByRef.requestedStartsAt)}.`,
      });

      return {
        kind: 'REQUEST_MATCHED' as const,
        requestId: matchedByRef.id,
        customerId: matchedByRef.customerId,
        barberiaId: matchedByRef.barberiaId,
        sucursalId: matchedByRef.sucursalId,
        matchedBy: 'PUBLIC_REF' as const,
      };
    }
  }

  const recentMatches = normalizedPhone
    ? await prisma.publicBookingRequest.findMany({
        where: {
          contactPhoneNormalized: normalizedPhone,
          status: { in: ['WAITING_WHATSAPP_CONFIRMATION', 'PENDING'] },
          createdAt: { gte: addMinutes(input.occurredAt, -(PUBLIC_BOOKING_WHATSAPP_RECENT_LOOKUP_HOURS * 60)) },
        },
        orderBy: { createdAt: 'desc' },
        take: 3,
        select: {
          id: true,
          barberiaId: true,
          sucursalId: true,
          customerId: true,
          status: true,
          customerName: true,
          requestedStartsAt: true,
          barberia: { select: { cuentaId: true } },
        },
      })
    : [];

  if (recentMatches.length === 1) {
    const matchedRequest = recentMatches[0];
    await prisma.publicBookingRequest.update({
      where: { id: matchedRequest.id },
      data: {
        status: matchedRequest.status === 'WAITING_WHATSAPP_CONFIRMATION' ? 'PENDING' : matchedRequest.status,
        contactPhoneNormalized: normalizedPhone,
        whatsappContactId: input.whatsappContactId ?? input.waId,
        whatsappWaId: input.waId,
        whatsappThreadId: input.threadId,
        receivedViaWhatsAppAt: input.occurredAt,
        whatsappHandoffStatus: 'RECEIVED',
      },
    });

    await createAppointmentRequestUpdatedNotifications(prisma, {
      barberiaId: matchedRequest.barberiaId,
      cuentaId: matchedRequest.barberia.cuentaId,
      requestId: matchedRequest.id,
      title: 'WhatsApp asociado a la solicitud',
      message: `${matchedRequest.customerName} escribió por WhatsApp sobre su solicitud para ${formatPublicBookingHandoffDate(matchedRequest.requestedStartsAt)}.`,
    });

    return {
      kind: 'REQUEST_MATCHED' as const,
      requestId: matchedRequest.id,
      customerId: matchedRequest.customerId,
      barberiaId: matchedRequest.barberiaId,
      sucursalId: matchedRequest.sucursalId,
      matchedBy: 'PHONE' as const,
    };
  }

  const explicitBusiness = text ? await resolveBarberiaFromWhatsappText(text) : null;
  const leadTarget = explicitBusiness
    ?? (recentMatches.length > 0 ? {
      barberiaId: recentMatches[0].barberiaId,
      cuentaId: recentMatches[0].barberia.cuentaId,
      sucursalId: recentMatches[0].sucursalId,
    } : null);

  if (leadTarget && text) {
    const lead = await createGeneralWhatsappLead({
      barberiaId: leadTarget.barberiaId,
      cuentaId: leadTarget.cuentaId,
      sucursalId: leadTarget.sucursalId,
      message: text,
      customerPhone: input.phoneNumber,
      customerPhoneNormalized: normalizedPhone,
      occurredAt: input.occurredAt,
    });

    return {
      kind: 'GENERAL_LEAD_CREATED' as const,
      leadId: lead.id,
      barberiaId: leadTarget.barberiaId,
      sucursalId: leadTarget.sucursalId,
    };
  }

  return { kind: 'UNRESOLVED' as const, publicRef };
}

export { PUBLIC_BOOKING_WHATSAPP_REF_TTL_MINUTES, extractPublicBookingRefFromText };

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
