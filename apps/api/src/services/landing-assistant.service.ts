import crypto from 'node:crypto';
import { ConversationDirection, ConversationMessageKind, ConversationModeType, ConversationParticipantKind, type Prisma } from '@prisma/client';
import { DEFAULT_BUSINESS_TIME_ZONE, buildUtcDateTime, getLocalDateString, normalizeArgentinaCustomerPhone, normalizeCustomerEmail, normalizeInternationalPhone } from '@barberos/shared';
import { env } from '../lib/env';
import { normalizePhone } from '../lib/phone';
import { prisma } from '../lib/prisma';
import { createAppointmentRequestUpdatedNotifications } from './notifications';
import { getLandingAssistantPlatformConfig, buildLandingAssistantPublicConfig } from './landing-assistant-config.service';
import { createWhatsAppAssistantHandoffNotifications } from './notifications';
import { confirmPublicAutoBooking, createPublicBookingHold, createPublicPendingBooking, getPublicAvailability, loadPublicLandingContext, resolveBranchRequirement, resolveProfessionalCandidates, resolveServicesForLanding, resolveVisibleBranches } from './public-booking';
import { cancelTurnoWithSideEffects } from './turno-management.service';

type LoadedLanding = NonNullable<Awaited<ReturnType<typeof loadPublicLandingContext>>>;

type BookingStep = 'AWAITING_BRANCH' | 'AWAITING_SERVICE' | 'AWAITING_PROFESSIONAL' | 'AWAITING_DATE' | 'AWAITING_SLOT' | 'AWAITING_NAME' | 'AWAITING_PHONE' | 'AWAITING_EMAIL';

function resolveCuentaId(landing: LoadedLanding) {
  const cuentaId = landing.barberia.cuentaId ?? landing.barberia.cuenta?.id ?? null;
  if (!cuentaId) {
    throw new Error('LANDING_ASSISTANT_ACCOUNT_REQUIRED');
  }

  return cuentaId;
}

type LandingAssistantMetadata = {
  landingSlug?: string;
  assistantName?: string;
  identifiedClienteId?: string | null;
  visitorName?: string | null;
  visitorPhone?: string | null;
  visitorEmail?: string | null;
  state?: 'IDLE' | 'AWAITING_NAME' | 'AWAITING_PHONE' | 'HANDED_OFF';
  supportFlow?: {
    step: 'AWAITING_PHONE_FOR_MODIFY' | 'AWAITING_PHONE_FOR_CANCEL' | 'AWAITING_CANCELLATION_SELECTION' | 'AWAITING_CANCELLATION_CONFIRMATION';
    candidates?: Array<{
      kind: 'REQUEST' | 'TURNO';
      id: string;
      label: string;
      summary: string;
      successMessage: string;
    }> | null;
    selectedCandidateId?: string | null;
  } | null;
  session?: {
    status?: 'ACTIVE' | 'WARNING' | 'EXPIRED' | null;
    startedAt?: string | null;
    lastActivityAt?: string | null;
    warningAt?: string | null;
    expiresAt?: string | null;
    closedAt?: string | null;
    closeReason?: string | null;
  } | null;
  lastIntent?: string | null;
  bookingPath?: string | null;
  servicesPath?: string | null;
  hoursPath?: string | null;
  publicBookingRequestId?: string | null;
  publicTurnoId?: string | null;
  bookingFlow?: {
    completed: boolean;
    result: 'REQUEST' | 'BOOKING';
    completedAt?: string | null;
  } | null;
  booking?: {
    step: BookingStep;
    branchId?: string | null;
    serviceId?: string | null;
    barberId?: string | null;
    anyBarber?: boolean;
    requestedDate?: string | null;
    selectedStartsAt?: string | null;
    requestId?: string | null;
    slotPage?: number | null;
  } | null;
};

type SerializedAssistantMessage = {
  id: string;
  direction: 'INBOUND' | 'OUTBOUND';
  senderType: 'CUSTOMER' | 'BOT' | 'STAFF' | 'SYSTEM';
  textBody: string | null;
  visualState: 'GREETING' | 'RESTING' | 'WAITING' | 'ALERT' | 'RESPONDING' | 'SCARED' | 'PROBLEM' | 'SUCCESS';
  quickActions: Array<{
    id: string;
    label: string;
    actionGroup?: 'primary' | 'secondary';
    actionKind?: 'professional' | 'navigation' | 'handoff' | 'generic';
  }>;
  createdAt: string;
};

type AssistantQuickAction = {
  id: string;
  label: string;
  actionGroup?: 'primary' | 'secondary';
  actionKind?: 'professional' | 'navigation' | 'handoff' | 'generic';
};

type SerializedAssistantConversation = {
  id: string;
  channel: 'LANDING_ASSISTANT';
  mode: 'BOT_ACTIVE' | 'WAITING_USER' | 'HANDOFF_REQUESTED' | 'HUMAN_ACTIVE' | 'RESOLVED' | 'ERROR_RECOVERABLE';
  visitorDisplayName: string;
  visitorPhone: string | null;
  sessionToken: string;
  assistantName: string;
  welcomeMessage: string;
  collapsedHelpText: string;
  accentColor: string | null;
  visualAssets: Record<string, string | null>;
  metadata: LandingAssistantMetadata;
};

type VerifiedLandingAssistantThread = Awaited<ReturnType<typeof prisma.conversationThread.findFirst>> & {
  id: string;
  externalContactId: string;
  barberiaId: string;
  cuentaId: string | null;
  metadataJson: Prisma.JsonValue | null;
  messages: Array<{
    id: string;
    direction: ConversationDirection;
    textBody: string | null;
    payloadJson: Prisma.JsonValue | null;
    actorKind: ConversationParticipantKind;
    createdAt: Date;
  }>;
};

const quickActions = {
  default: [
    { id: 'BOOK', label: 'Reservar turno' },
    { id: 'MODIFY_BOOKING', label: 'Modificar reserva' },
    { id: 'CANCEL_EXISTING_BOOKING', label: 'Cancelar reserva' },
    { id: 'HUMAN', label: 'Hablar con el salón' },
  ],
  handoff: [
    { id: 'HUMAN', label: 'Hablar con el salón' },
  ],
} as const;

const bookingFlowActions = {
  changeBranch: { id: 'CHANGE_BRANCH', label: 'Cambiar sucursal' },
  changeService: { id: 'CHANGE_SERVICE', label: 'Cambiar servicio' },
  changeProfessional: { id: 'CHANGE_PROFESSIONAL', label: 'Cambiar profesional' },
  changeDate: { id: 'CHANGE_DATE', label: 'Cambiar fecha' },
  otherDate: { id: 'OTHER_DATE', label: 'Otra fecha' },
  moreSlots: { id: 'MORE_SLOTS', label: 'Ver más horarios' },
  cancel: { id: 'CANCEL_BOOKING', label: 'Cancelar reserva' },
  human: { id: 'HUMAN', label: 'Hablar con el salón' },
} as const;

const LANDING_ASSISTANT_DATE_OPTIONS = 3;
const LANDING_ASSISTANT_SLOT_OPTIONS = 6;
const LANDING_ASSISTANT_INACTIVITY_WARNING_MS = 4 * 60 * 1000;
const LANDING_ASSISTANT_INACTIVITY_CLOSE_GRACE_MS = 30 * 1000;
const LANDING_ASSISTANT_SESSION_CLOSE_MS = LANDING_ASSISTANT_INACTIVITY_WARNING_MS + LANDING_ASSISTANT_INACTIVITY_CLOSE_GRACE_MS;

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : null;
}

async function getAssistantConfig(landing: LoadedLanding) {
  const ownerEnabled = Boolean(
    landing.assistantConfigJson
    && typeof landing.assistantConfigJson === 'object'
    && !Array.isArray(landing.assistantConfigJson)
    && landing.assistantConfigJson.enabled === true,
  );

  return buildLandingAssistantPublicConfig({
    platformConfig: await getLandingAssistantPlatformConfig(),
    ownerEnabled,
    accentColor: landing.primaryColor ?? null,
  });
}

function buildDefaultQuickActions(assistantConfig: Awaited<ReturnType<typeof getAssistantConfig>>) {
  const defaultIds = ['BOOK', 'MODIFY_BOOKING', 'CANCEL_EXISTING_BOOKING', 'HUMAN'] as const;
  return assistantConfig.defaultPrimaryOptions.map((label, index) => ({
    id: defaultIds[index] ?? `OPTION_${index + 1}`,
    label,
  }));
}

function createSessionLifecycleMetadata(now = new Date()): NonNullable<LandingAssistantMetadata['session']> {
  return {
    status: 'ACTIVE',
    startedAt: now.toISOString(),
    lastActivityAt: now.toISOString(),
    warningAt: new Date(now.getTime() + LANDING_ASSISTANT_INACTIVITY_WARNING_MS).toISOString(),
    expiresAt: new Date(now.getTime() + LANDING_ASSISTANT_SESSION_CLOSE_MS).toISOString(),
    closedAt: null,
    closeReason: null,
  };
}

function refreshSessionLifecycleMetadata(metadata: LandingAssistantMetadata, now = new Date()): LandingAssistantMetadata {
  return {
    ...metadata,
    session: {
      ...(metadata.session ?? {}),
      status: 'ACTIVE',
      startedAt: metadata.session?.startedAt ?? now.toISOString(),
      lastActivityAt: now.toISOString(),
      warningAt: new Date(now.getTime() + LANDING_ASSISTANT_INACTIVITY_WARNING_MS).toISOString(),
      expiresAt: new Date(now.getTime() + LANDING_ASSISTANT_SESSION_CLOSE_MS).toISOString(),
      closedAt: null,
      closeReason: null,
    },
  };
}

function markSessionExpired(metadata: LandingAssistantMetadata, now = new Date()): LandingAssistantMetadata {
  return {
    ...metadata,
    booking: null,
    supportFlow: null,
    session: {
      ...(metadata.session ?? {}),
      status: 'EXPIRED',
      closedAt: now.toISOString(),
      closeReason: 'INACTIVITY',
      expiresAt: metadata.session?.expiresAt ?? now.toISOString(),
      lastActivityAt: metadata.session?.lastActivityAt ?? now.toISOString(),
    },
  };
}

function parseSessionDate(value?: string | null) {
  if (!value) {
    return null;
  }

  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function hasSessionExpired(metadata: LandingAssistantMetadata, now = new Date()) {
  const expiresAt = parseSessionDate(metadata.session?.expiresAt);
  return Boolean(expiresAt && expiresAt.getTime() <= now.getTime());
}

function isSessionWarningDue(metadata: LandingAssistantMetadata, now = new Date()) {
  const warningAt = parseSessionDate(metadata.session?.warningAt);
  const expiresAt = parseSessionDate(metadata.session?.expiresAt);
  return Boolean(warningAt && expiresAt && warningAt.getTime() <= now.getTime() && expiresAt.getTime() > now.getTime());
}

function shouldHideExpiredBotOnlyThread(thread: {
  channel: string;
  mode: ConversationModeType;
  metadataJson: Prisma.JsonValue | null;
  messages?: Array<{ actorKind: ConversationParticipantKind }>;
}) {
  if (thread.channel !== 'LANDING_ASSISTANT') {
    return false;
  }

  if (thread.mode === ConversationModeType.HANDOFF_REQUESTED || thread.mode === ConversationModeType.HUMAN_ACTIVE) {
    return false;
  }

  const metadata = normalizeMetadata(thread.metadataJson);
  if (metadata.session?.status !== 'EXPIRED' || metadata.session?.closeReason !== 'INACTIVITY') {
    return false;
  }

  if (metadata.publicBookingRequestId || metadata.publicTurnoId) {
    return false;
  }

  return !(thread.messages ?? []).some((message) => message.actorKind === ConversationParticipantKind.OWNER);
}

function buildReservationSupportActions() {
  return [
    { id: 'VIEW_BOOKING', label: 'Ver reserva' },
    { id: 'CHANGE_DATE_EXISTING', label: 'Cambiar fecha' },
    { id: 'CHANGE_SLOT_EXISTING', label: 'Cambiar horario' },
    { id: 'BOOK_ANOTHER', label: 'Reservar otro turno' },
    { id: 'HUMAN', label: 'Hablar con el salón' },
  ];
}

function buildCancellationSupportActions() {
  return [
    { id: 'CONFIRM_CANCELLATION', label: 'Sí, cancelar reserva' },
    { id: 'KEEP_RESERVATION', label: 'No, mantener reserva' },
    { id: 'HUMAN', label: 'Hablar con el salón' },
  ];
}

function buildPostCancellationActions() {
  return [
    { id: 'BOOK_ANOTHER', label: 'Reservar nuevo turno' },
    { id: 'HUMAN', label: 'Hablar con el salón' },
  ];
}

function canChooseBookingBranch(landing: LoadedLanding) {
  return resolveBranchRequirement(landing) === null && resolveVisibleBranches(landing).length > 1;
}

function getBookingBranch(landing: LoadedLanding, branchId: string | null | undefined) {
  if (!branchId) {
    return null;
  }

  return resolveVisibleBranches(landing).find((item) => item.id === branchId) ?? null;
}

function getBookableServicesForBranch(landing: LoadedLanding, branchId: string | null | undefined) {
  const branch = getBookingBranch(landing, branchId);
  if (!branch) {
    return [];
  }

  return resolveServicesForLanding(landing, branch).filter((service) => service.isPublicBookable);
}

function resolveProfessionalSelectionState(landing: LoadedLanding, branchId: string | null | undefined, serviceId: string | null | undefined) {
  const branch = getBookingBranch(landing, branchId);
  if (!branch || !serviceId) {
    return {
      selection: null,
      choosableProfessionals: [],
      canChooseProfessional: false,
    };
  }

  const selection = resolveProfessionalCandidates(landing, {
    branch,
    serviceId,
  });
  const preferences = resolveBookingPreferences(landing);
  const choosableProfessionals = selection.professionals.filter((item) => item.serialized.publicCanChoose);

  return {
    selection,
    choosableProfessionals,
    canChooseProfessional: preferences.allowChooseBarber && choosableProfessionals.length > 1,
  };
}

function appendSupportQuickActions(
  primaryActions: AssistantQuickAction[],
  supportActions: AssistantQuickAction[],
) {
  const seen = new Set<string>();
  const result: AssistantQuickAction[] = [];

  for (const action of [...primaryActions, ...supportActions]) {
    if (seen.has(action.id)) {
      continue;
    }

    seen.add(action.id);
    result.push(action);
  }

  return result;
}

function withQuickActionMetadata(action: { id: string; label: string }): AssistantQuickAction {
  if (action.id === 'HUMAN') {
    return { ...action, actionGroup: 'secondary', actionKind: 'handoff' };
  }

  if (action.id.startsWith('CHANGE_') || action.id === 'OTHER_DATE' || action.id === 'MORE_SLOTS') {
    return { ...action, actionGroup: 'secondary', actionKind: 'navigation' };
  }

  return { ...action, actionGroup: 'primary', actionKind: 'generic' };
}

function buildProfessionalChoiceQuickActions(input: {
  professionals: Array<{ id: string; name: string }>;
  allowAnyBarber: boolean;
  supportActions: Array<{ id: string; label: string }>;
}) {
  const primaryActions: AssistantQuickAction[] = [
    ...input.professionals.map((professional) => ({
      id: professional.id,
      label: professional.name,
      actionGroup: 'primary' as const,
      actionKind: 'professional' as const,
    })),
    ...(input.allowAnyBarber
      ? [{
        id: 'ANY_BARBER',
        label: 'Cualquier profesional',
        actionGroup: 'primary' as const,
        actionKind: 'professional' as const,
      }]
      : []),
  ];

  const secondaryActions = input.supportActions.map((action) => withQuickActionMetadata(action));
  return appendSupportQuickActions(primaryActions, secondaryActions);
}

function buildBookingFlowSupportActions(input: {
  landing: LoadedLanding;
  metadata: LandingAssistantMetadata;
  excludeIds?: string[];
}) {
  const booking = input.metadata.booking;
  if (!booking) {
    return [] as Array<{ id: string; label: string }>;
  }

  const excluded = new Set(input.excludeIds ?? []);
  const actions: Array<{ id: string; label: string }> = [];
  const services = getBookableServicesForBranch(input.landing, booking.branchId ?? null);
  const professionalState = resolveProfessionalSelectionState(input.landing, booking.branchId ?? null, booking.serviceId ?? null);

  if (canChooseBookingBranch(input.landing) && booking.step !== 'AWAITING_BRANCH') {
    actions.push(bookingFlowActions.changeBranch);
  }

  if (services.length > 1 && booking.step !== 'AWAITING_SERVICE') {
    actions.push(bookingFlowActions.changeService);
  }

  if (professionalState.canChooseProfessional && booking.step !== 'AWAITING_PROFESSIONAL') {
    actions.push(bookingFlowActions.changeProfessional);
  }

  if (
    booking.branchId
    && booking.serviceId
    && booking.step !== 'AWAITING_BRANCH'
    && booking.step !== 'AWAITING_SERVICE'
    && booking.step !== 'AWAITING_PROFESSIONAL'
  ) {
    actions.push(bookingFlowActions.changeDate);
  }

  actions.push(bookingFlowActions.cancel, bookingFlowActions.human);

  return actions.filter((action) => !excluded.has(action.id));
}

function buildAssistantSecret() {
  return env.JWT_SECRET;
}

function createSessionToken(input: { threadId: string; slug: string; sessionId: string }) {
  const payload = JSON.stringify({
    threadId: input.threadId,
    slug: input.slug,
    sessionId: input.sessionId,
  });
  const encodedPayload = Buffer.from(payload, 'utf8').toString('base64url');
  const signature = crypto.createHmac('sha256', buildAssistantSecret()).update(encodedPayload).digest('base64url');
  return `${encodedPayload}.${signature}`;
}

function verifySessionToken(token: string, input: { threadId: string; slug: string; sessionId: string }) {
  const [encodedPayload, signature] = token.split('.');
  if (!encodedPayload || !signature) {
    return false;
  }

  const expectedSignature = crypto.createHmac('sha256', buildAssistantSecret()).update(encodedPayload).digest('base64url');
  if (signature !== expectedSignature) {
    return false;
  }

  const parsed = JSON.parse(Buffer.from(encodedPayload, 'base64url').toString('utf8')) as {
    threadId?: string;
    slug?: string;
    sessionId?: string;
  };

  return parsed.threadId === input.threadId
    && parsed.slug === input.slug
    && parsed.sessionId === input.sessionId;
}

function buildThreadKey(barberiaId: string, sessionId: string) {
  return `landing_assistant:${barberiaId}:${sessionId}`;
}

function normalizeMetadata(value: Prisma.JsonValue | null | undefined): LandingAssistantMetadata {
  const record = asRecord(value);
  const bookingRecord = asRecord(record?.booking);
  const supportFlowRecord = asRecord(record?.supportFlow);
  const sessionRecord = asRecord(record?.session);
  return {
    landingSlug: typeof record?.landingSlug === 'string' ? record.landingSlug : undefined,
    assistantName: typeof record?.assistantName === 'string' ? record.assistantName : undefined,
    identifiedClienteId: typeof record?.identifiedClienteId === 'string' ? record.identifiedClienteId : null,
    visitorName: typeof record?.visitorName === 'string' ? record.visitorName : null,
    visitorPhone: typeof record?.visitorPhone === 'string' ? record.visitorPhone : null,
    visitorEmail: typeof record?.visitorEmail === 'string' ? record.visitorEmail : null,
    state: record?.state === 'AWAITING_NAME' || record?.state === 'AWAITING_PHONE' || record?.state === 'HANDED_OFF' ? record.state : 'IDLE',
    supportFlow: supportFlowRecord && (
      supportFlowRecord.step === 'AWAITING_PHONE_FOR_MODIFY'
      || supportFlowRecord.step === 'AWAITING_PHONE_FOR_CANCEL'
      || supportFlowRecord.step === 'AWAITING_CANCELLATION_SELECTION'
      || supportFlowRecord.step === 'AWAITING_CANCELLATION_CONFIRMATION'
    )
      ? {
        step: supportFlowRecord.step,
        candidates: Array.isArray(supportFlowRecord.candidates)
          ? supportFlowRecord.candidates
              .map((value) => asRecord(value))
              .filter((value): value is Record<string, unknown> => Boolean(value))
              .filter((value) => (value.kind === 'REQUEST' || value.kind === 'TURNO') && typeof value.id === 'string' && typeof value.label === 'string' && typeof value.summary === 'string' && typeof value.successMessage === 'string')
              .map((value) => ({
                kind: value.kind as 'REQUEST' | 'TURNO',
                id: value.id as string,
                label: value.label as string,
                summary: value.summary as string,
                successMessage: value.successMessage as string,
              }))
          : null,
        selectedCandidateId: typeof supportFlowRecord.selectedCandidateId === 'string' ? supportFlowRecord.selectedCandidateId : null,
      }
      : null,
    session: sessionRecord
      ? {
        status: sessionRecord.status === 'WARNING' || sessionRecord.status === 'EXPIRED' ? sessionRecord.status : 'ACTIVE',
        startedAt: typeof sessionRecord.startedAt === 'string' ? sessionRecord.startedAt : null,
        lastActivityAt: typeof sessionRecord.lastActivityAt === 'string' ? sessionRecord.lastActivityAt : null,
        warningAt: typeof sessionRecord.warningAt === 'string' ? sessionRecord.warningAt : null,
        expiresAt: typeof sessionRecord.expiresAt === 'string' ? sessionRecord.expiresAt : null,
        closedAt: typeof sessionRecord.closedAt === 'string' ? sessionRecord.closedAt : null,
        closeReason: typeof sessionRecord.closeReason === 'string' ? sessionRecord.closeReason : null,
      }
      : null,
    lastIntent: typeof record?.lastIntent === 'string' ? record.lastIntent : null,
    bookingPath: typeof record?.bookingPath === 'string' ? record.bookingPath : null,
    servicesPath: typeof record?.servicesPath === 'string' ? record.servicesPath : null,
    hoursPath: typeof record?.hoursPath === 'string' ? record.hoursPath : null,
    publicBookingRequestId: typeof record?.publicBookingRequestId === 'string' ? record.publicBookingRequestId : null,
    publicTurnoId: typeof record?.publicTurnoId === 'string' ? record.publicTurnoId : null,
    bookingFlow: asRecord(record?.bookingFlow) && asRecord(record?.bookingFlow)?.completed === true
      ? {
        completed: true,
        result: asRecord(record?.bookingFlow)?.result === 'BOOKING' ? 'BOOKING' : 'REQUEST',
        completedAt: typeof asRecord(record?.bookingFlow)?.completedAt === 'string' ? asRecord(record?.bookingFlow)?.completedAt as string : null,
      }
      : null,
    booking: bookingRecord && typeof bookingRecord.step === 'string'
      ? {
        step: bookingRecord.step as BookingStep,
        branchId: typeof bookingRecord.branchId === 'string' ? bookingRecord.branchId : null,
        serviceId: typeof bookingRecord.serviceId === 'string' ? bookingRecord.serviceId : null,
        barberId: typeof bookingRecord.barberId === 'string' ? bookingRecord.barberId : null,
        anyBarber: bookingRecord.anyBarber === true,
        requestedDate: typeof bookingRecord.requestedDate === 'string' ? bookingRecord.requestedDate : null,
        selectedStartsAt: typeof bookingRecord.selectedStartsAt === 'string' ? bookingRecord.selectedStartsAt : null,
        requestId: typeof bookingRecord.requestId === 'string' ? bookingRecord.requestId : null,
        slotPage: typeof bookingRecord.slotPage === 'number' ? bookingRecord.slotPage : null,
      }
      : null,
  };
}

function normalizeComparableText(value: string) {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const monthIndexByName: Record<string, number> = {
  enero: 1,
  ene: 1,
  febrero: 2,
  feb: 2,
  marzo: 3,
  mar: 3,
  abril: 4,
  abr: 4,
  mayo: 5,
  junio: 6,
  jun: 6,
  julio: 7,
  jul: 7,
  agosto: 8,
  ago: 8,
  septiembre: 9,
  sep: 9,
  sept: 9,
  setiembre: 9,
  octubre: 10,
  oct: 10,
  noviembre: 11,
  nov: 11,
  diciembre: 12,
  dic: 12,
};

const weekdayIndexByName: Record<string, number> = {
  domingo: 0,
  lunes: 1,
  martes: 2,
  miercoles: 3,
  miércoles: 3,
  jueves: 4,
  viernes: 5,
  sabado: 6,
  sábado: 6,
};

function addDaysToDateOnly(dateOnly: string, days: number) {
  const value = new Date(`${dateOnly}T12:00:00.000Z`);
  value.setUTCDate(value.getUTCDate() + days);
  return getLocalDateString(value, DEFAULT_BUSINESS_TIME_ZONE);
}

function isValidDateOnly(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false;
  }

  const candidate = new Date(`${value}T12:00:00.000Z`);
  return !Number.isNaN(candidate.getTime()) && getLocalDateString(candidate, DEFAULT_BUSINESS_TIME_ZONE) === value;
}

function buildDateOnly(year: number, month: number, day: number) {
  const formatted = `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  return isValidDateOnly(formatted) ? formatted : null;
}

function parseAssistantDateInput(value: string, occurredAt = new Date()) {
  const rawValue = value.trim();
  const normalized = normalizeComparableText(value);
  const normalizedQuickAction = normalized.replace(/[·.,;:!?()\[\]{}|\\-]+/g, ' ').replace(/\s+/g, ' ').trim();
  const today = getLocalDateString(occurredAt, DEFAULT_BUSINESS_TIME_ZONE);

  if (!normalizedQuickAction) {
    return null;
  }

  if (normalizedQuickAction === 'hoy' || normalizedQuickAction.startsWith('hoy ')) {
    return today;
  }

  if (normalizedQuickAction === 'manana' || normalizedQuickAction === 'mañana' || normalizedQuickAction.startsWith('manana ')) {
    return addDaysToDateOnly(today, 1);
  }

  if (normalizedQuickAction === 'pasado manana' || normalizedQuickAction === 'pasadomanana' || normalizedQuickAction === 'pasado mañana' || normalizedQuickAction.startsWith('pasado manana ')) {
    return addDaysToDateOnly(today, 2);
  }

  const weekday = weekdayIndexByName[normalizedQuickAction];
  if (typeof weekday === 'number') {
    const todayDate = new Date(`${today}T12:00:00.000Z`);
    const delta = (weekday - todayDate.getUTCDay() + 7) % 7;
    return addDaysToDateOnly(today, delta);
  }

  if (/^\d{4}-\d{2}-\d{2}$/.test(rawValue)) {
    return rawValue;
  }

  const slashMatch = normalized.match(/^(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?$/);
  if (slashMatch) {
    const [, dayRaw, monthRaw, yearRaw] = slashMatch;
    const currentYear = Number(today.slice(0, 4));
    let year = yearRaw
      ? Number(yearRaw.length === 2 ? `20${yearRaw}` : yearRaw)
      : currentYear;
    const month = Number(monthRaw);
    const day = Number(dayRaw);
    let parsed = buildDateOnly(year, month, day);
    if (!parsed) {
      return null;
    }
    if (!yearRaw && parsed < today) {
      parsed = buildDateOnly(year + 1, month, day);
    }
    return parsed;
  }

  const monthTextMatch = normalizedQuickAction.match(/^(\d{1,2})\s+de\s+([a-záéíóú]+)(?:\s+de\s+(\d{2,4}))?$/);
  if (monthTextMatch) {
    const [, dayRaw, monthNameRaw, yearRaw] = monthTextMatch;
    const month = monthIndexByName[monthNameRaw];
    if (!month) {
      return null;
    }
    const currentYear = Number(today.slice(0, 4));
    let year = yearRaw
      ? Number(yearRaw.length === 2 ? `20${yearRaw}` : yearRaw)
      : currentYear;
    const day = Number(dayRaw);
    let parsed = buildDateOnly(year, month, day);
    if (!parsed) {
      return null;
    }
    if (!yearRaw && parsed < today) {
      parsed = buildDateOnly(year + 1, month, day);
    }
    return parsed;
  }

  const compactLabelMatch = normalizedQuickAction.match(/^(?:(?:hoy|manana|pasado manana)\s+)?(?:(?:dom|lun|mar|mie|mier|jue|vie|sab)\s+)?(\d{1,2})\s+([a-z]+)$/);
  if (compactLabelMatch) {
    const [, dayRaw, monthNameRaw] = compactLabelMatch;
    const month = monthIndexByName[monthNameRaw];
    if (!month) {
      return null;
    }

    const currentYear = Number(today.slice(0, 4));
    const day = Number(dayRaw);
    let parsed = buildDateOnly(currentYear, month, day);
    if (!parsed) {
      return null;
    }

    if (parsed < today) {
      parsed = buildDateOnly(currentYear + 1, month, day);
    }

    return parsed;
  }

  return null;
}

function buildSlotStartsAt(date: string, horaInicio: string) {
  return buildUtcDateTime(date, horaInicio, DEFAULT_BUSINESS_TIME_ZONE);
}

function assistantBookingRequiresEmail(landing: LoadedLanding) {
  return landing.bookingMode === 'CALENDAR_REQUEST';
}

function buildBookingEmailPrompt() {
  return 'Pasame un email para avisarte si el salón confirma o cambia la solicitud. Ej: nombre@mail.com.';
}

function buildBookingInvalidEmailMessage() {
  return 'No pude reconocer ese email. Probá con uno como nombre@mail.com.';
}

function formatBookingDateLabel(date: string) {
  return new Intl.DateTimeFormat('es-AR', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  }).format(new Date(`${date}T12:00:00`));
}

function formatCompactBookingDate(date: string) {
  return new Intl.DateTimeFormat('es-AR', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  }).format(new Date(`${date}T12:00:00.000Z`)).replace(',', '');
}

function buildDateQuickActions(occurredAt: Date) {
  const today = getLocalDateString(occurredAt, DEFAULT_BUSINESS_TIME_ZONE);

  return [0, 1, 2].slice(0, LANDING_ASSISTANT_DATE_OPTIONS).map((offset) => {
    const date = addDaysToDateOnly(today, offset);
    const label = offset === 0
      ? `Hoy · ${formatCompactBookingDate(date)}`
      : offset === 1
        ? `Mañana · ${formatCompactBookingDate(date)}`
        : `Pasado mañana · ${formatCompactBookingDate(date)}`;

    return {
      id: `DATE_OPTION:${date}`,
      label,
    };
  });
}

function buildPromptDateQuickActions(input: {
  occurredAt?: Date;
  landing: LoadedLanding;
  metadata: LandingAssistantMetadata;
  excludeIds?: string[];
}) {
  return appendSupportQuickActions(
    [...buildDateQuickActions(input.occurredAt ?? new Date()), bookingFlowActions.otherDate].map((action) => withQuickActionMetadata(action)),
    buildBookingFlowSupportActions({
      landing: input.landing,
      metadata: input.metadata,
      excludeIds: input.excludeIds,
    }).map((action) => withQuickActionMetadata(action)),
  );
}

function isOtherDateAction(text: string) {
  return isAssistantAction(text, bookingFlowActions.otherDate.label);
}

function isMoreSlotsAction(text: string) {
  return isAssistantAction(text, bookingFlowActions.moreSlots.label);
}

function buildSlotLabel(slot: { horaInicio: string; professionalName: string }, includeProfessional: boolean) {
  return includeProfessional ? `${slot.horaInicio} · ${slot.professionalName}` : slot.horaInicio;
}

function buildSlotQuickActions(input: {
  slots: Array<{ horaInicio: string; horaFin: string; professionalId: string; professionalName: string; status: 'AVAILABLE' | 'UNAVAILABLE' }>;
  date: string;
  includeProfessional: boolean;
  page?: number | null;
  landing: LoadedLanding;
  metadata: LandingAssistantMetadata;
}) {
  const availableSlots = input.slots.filter((slot) => slot.status === 'AVAILABLE');
  const page = Math.max(0, input.page ?? 0);
  const pageStart = page * LANDING_ASSISTANT_SLOT_OPTIONS;
  const visibleSlots = availableSlots.slice(pageStart, pageStart + LANDING_ASSISTANT_SLOT_OPTIONS);

  const primaryActions = visibleSlots.map((slot) => withQuickActionMetadata({
    id: `${input.date}:${slot.professionalId}:${slot.horaInicio}`,
    label: buildSlotLabel(slot, input.includeProfessional),
  }));

  if (pageStart + LANDING_ASSISTANT_SLOT_OPTIONS < availableSlots.length) {
    primaryActions.push(withQuickActionMetadata(bookingFlowActions.moreSlots));
  }

  return appendSupportQuickActions(
    primaryActions,
    buildBookingFlowSupportActions({
      landing: input.landing,
      metadata: input.metadata,
    }).map((action) => withQuickActionMetadata(action)),
  );
}

function diffDateOnlyInDays(fromDate: string, toDate: string) {
  const fromValue = new Date(`${fromDate}T12:00:00.000Z`);
  const toValue = new Date(`${toDate}T12:00:00.000Z`);
  return Math.round((toValue.getTime() - fromValue.getTime()) / 86_400_000);
}

function buildSuggestedDateLabel(date: string, occurredAt: Date) {
  const today = getLocalDateString(occurredAt, DEFAULT_BUSINESS_TIME_ZONE);
  const delta = diffDateOnlyInDays(today, date);

  if (delta === 0) {
    return `Hoy · ${formatCompactBookingDate(date)}`;
  }

  if (delta === 1) {
    return `Mañana · ${formatCompactBookingDate(date)}`;
  }

  if (delta === 2) {
    return `Pasado mañana · ${formatCompactBookingDate(date)}`;
  }

  return formatCompactBookingDate(date);
}

async function findNextAvailableBookingDates(input: {
  landing: LoadedLanding;
  branchId: string;
  serviceId: string;
  barberId?: string | null;
  anyBarber?: boolean;
  fromDate?: string;
  fromDateTime?: Date;
  maxDays?: number;
  maxDates?: number;
}) {
  const startDate = input.fromDate ?? getLocalDateString(input.fromDateTime ?? new Date(), DEFAULT_BUSINESS_TIME_ZONE);
  const maxDays = Math.max(1, input.maxDays ?? 30);
  const maxDates = Math.max(1, input.maxDates ?? 3);
  const matches: Array<{
    date: string;
    slots: Array<{ horaInicio: string; horaFin: string; professionalId: string; professionalName: string; status: 'AVAILABLE' | 'UNAVAILABLE' }>;
  }> = [];

  for (let offset = 0; offset < maxDays && matches.length < maxDates; offset += 1) {
    const date = addDaysToDateOnly(startDate, offset);
    const availability = await getPublicAvailability({
      landing: input.landing,
      date,
      sucursalId: input.branchId,
      serviceId: input.serviceId,
      barberId: input.barberId ?? null,
      anyBarber: input.anyBarber === true,
    });

    if (availability.mode === 'WHATSAPP') {
      throw new Error('La landing está configurada para derivar reservas por WhatsApp.');
    }

    const slots = availability.slots.filter((slot) => slot.status === 'AVAILABLE');
    if (slots.length > 0) {
      matches.push({ date, slots: availability.slots });
    }
  }

  return matches;
}

async function findNextAvailableSlotSet(input: {
  landing: LoadedLanding;
  branchId: string;
  serviceId: string;
  barberId?: string | null;
  anyBarber?: boolean;
  afterDate: string;
  maxDays?: number;
}) {
  const nextStartDate = addDaysToDateOnly(input.afterDate, 1);
  const matches = await findNextAvailableBookingDates({
    landing: input.landing,
    branchId: input.branchId,
    serviceId: input.serviceId,
    barberId: input.barberId ?? null,
    anyBarber: input.anyBarber,
    fromDate: nextStartDate,
    maxDays: input.maxDays ?? 30,
    maxDates: 1,
  });

  return matches[0] ?? null;
}

function resolveBookingPreferences(landing: LoadedLanding) {
  const settings = asRecord(landing.barberia.settings);
  return {
    allowChooseBarber: settings?.publicBookingAllowChooseBarber !== false,
    allowAnyBarber: settings?.publicBookingAllowAnyBarber === true,
  };
}

function clearBookingState(metadata: LandingAssistantMetadata): LandingAssistantMetadata {
  return {
    ...metadata,
    booking: null,
  };
}

function isBookingFlowCompleted(metadata: LandingAssistantMetadata) {
  return metadata.bookingFlow?.completed === true || Boolean(metadata.publicBookingRequestId || metadata.publicTurnoId);
}

async function appendCompletedBookingSummary(input: {
  landing: LoadedLanding;
  threadId: string;
  metadata: LandingAssistantMetadata;
  intent?: 'BOOK' | 'CHANGE_CANCEL' | 'HUMAN' | 'UNKNOWN' | 'MENU' | 'SERVICES' | 'HOURS';
}) {
  const cuentaId = resolveCuentaId(input.landing);
  const quickActions = [
    ...(input.metadata.bookingPath ? [{ id: 'OPEN_BOOKING_PATH', label: 'Ver opciones de cambio' }] : []),
    { id: 'HUMAN', label: 'Hablar con el salón' },
  ];

  if (input.metadata.publicTurnoId) {
    const turno = await prisma.turno.findUnique({
      where: { id: input.metadata.publicTurnoId },
      select: { estado: true },
    });
    const alreadyConfirmed = turno?.estado === 'CONFIRMADO';

    await createThreadMessage({
      threadId: input.threadId,
      barberiaId: input.landing.barberiaId,
      cuentaId,
      direction: ConversationDirection.OUTBOUND,
      senderType: 'SYSTEM',
      textBody: alreadyConfirmed ? 'Tu turno ya está confirmado.' : 'Tu turno está pendiente de aprobación.',
      visualState: 'SUCCESS',
      quickActions,
    });
    return;
  }

  if (input.metadata.publicBookingRequestId) {
    await createThreadMessage({
      threadId: input.threadId,
      barberiaId: input.landing.barberiaId,
      cuentaId,
      direction: ConversationDirection.OUTBOUND,
      senderType: 'SYSTEM',
      textBody: 'Tu solicitud ya fue enviada al salón.',
      visualState: 'SUCCESS',
      quickActions,
    });
  }
}

async function resolveLatestCompletionMetadata(threadId: string) {
  const thread = await prisma.conversationThread.findUnique({
    where: { id: threadId },
    select: { metadataJson: true },
  });

  return normalizeMetadata(thread?.metadataJson ?? null);
}

function isChangeDateAction(text: string) {
  return normalizeComparableText(text) === normalizeComparableText('Cambiar fecha');
}

function buildChangeDateQuickAction() {
  return bookingFlowActions.changeDate;
}

function isAssistantAction(text: string, label: string) {
  return normalizeComparableText(text) === normalizeComparableText(label);
}

function isChangeBranchAction(text: string) {
  return isAssistantAction(text, bookingFlowActions.changeBranch.label);
}

function isChangeServiceAction(text: string) {
  return isAssistantAction(text, bookingFlowActions.changeService.label);
}

function isChangeProfessionalAction(text: string) {
  return isAssistantAction(text, bookingFlowActions.changeProfessional.label);
}

function isCancelBookingAction(text: string) {
  return isAssistantAction(text, bookingFlowActions.cancel.label);
}

function isModifyBookingMenuAction(text: string) {
  return isAssistantAction(text, 'Modificar reserva');
}

function isCancelExistingBookingMenuAction(text: string) {
  return isAssistantAction(text, 'Cancelar reserva');
}

function isBookAnotherAction(text: string) {
  return isAssistantAction(text, 'Reservar otro turno');
}

function isRequestCancellationAction(text: string) {
  return isAssistantAction(text, 'Sí, cancelar reserva');
}

function isKeepReservationAction(text: string) {
  return isAssistantAction(text, 'No, mantener reserva');
}

function isKeepAliveAction(text: string) {
  return text.trim() === '__KEEPALIVE__';
}

function formatTurnoDateTime(fecha: Date, horaInicio: string) {
  const dateOnly = fecha.toISOString().slice(0, 10);
  return `${formatBookingDateLabel(dateOnly)} a las ${horaInicio}`;
}

function formatCandidateChipLabel(input: { startsAt: Date; serviceName: string }) {
  const dateOnly = input.startsAt.toISOString().slice(0, 10);
  return `${formatCompactBookingDate(dateOnly)} ${input.startsAt.toISOString().slice(11, 16)} · ${input.serviceName}`;
}

function buildCancellationQuestion(summary: string) {
  return `Encontré esta reserva:\n${summary}\n\n¿Querés cancelarla?`;
}

function buildBookingPhonePrompt(bookingMode: LoadedLanding['bookingMode']) {
  return bookingMode === 'CALENDAR_AUTO'
    ? 'Pasame tu WhatsApp con característica. Ej: 291 504 4843 o +54 9 291 504 4843.'
    : 'Pasame tu WhatsApp con característica. Ej: 291 504 4843 o +54 9 291 504 4843.';
}

async function findCancelableReservationsByPhone(input: {
  landing: LoadedLanding;
  phone: string;
}) {
  const normalized = normalizeArgentinaCustomerPhone(input.phone) ?? normalizeInternationalPhone(input.phone) ?? normalizePhone(input.phone);
  if (!normalized) {
    return [] as Array<{
      kind: 'REQUEST' | 'TURNO';
      id: string;
      clienteId: string | null;
      phone: string;
      label: string;
      summary: string;
      successMessage: string;
    }>;
  }

  const now = new Date();
  const startOfToday = new Date(`${getLocalDateString(now, DEFAULT_BUSINESS_TIME_ZONE)}T00:00:00.000Z`);
  const [turnos, requests] = await prisma.$transaction([
    prisma.turno.findMany({
      where: {
        barberiaId: input.landing.barberiaId,
        fecha: { gte: startOfToday },
        estado: { in: ['PENDIENTE', 'CONFIRMADO'] },
        estadoAtencion: { notIn: ['ATENDIDO', 'EN_ATENCION', 'CANCELADO', 'NO_ASISTIO'] },
        venta: null,
        cliente: {
          OR: [
            { telefono: normalized },
            { normalizedPhone: normalized },
          ],
        },
      },
      orderBy: [{ fecha: 'asc' }, { horaInicio: 'asc' }],
      select: {
        id: true,
        clienteId: true,
        fecha: true,
        horaInicio: true,
        estado: true,
        sucursal: { select: { nombre: true } },
        servicio: { select: { nombre: true } },
        barbero: { select: { nombre: true, apellido: true } },
        cliente: { select: { nombre: true, apellido: true, telefono: true } },
      },
    }),
    prisma.publicBookingRequest.findMany({
      where: {
        barberiaId: input.landing.barberiaId,
        contactPhoneNormalized: normalized,
        status: 'PENDING',
        customerCancelledAt: null,
        approvedTurnoId: null,
      },
      orderBy: { requestedStartsAt: 'asc' },
      select: {
        id: true,
        customerId: true,
        customerName: true,
        customerPhone: true,
        requestedStartsAt: true,
        sucursal: { select: { nombre: true } },
        service: { select: { nombre: true } },
        barber: { select: { nombre: true, apellido: true } },
      },
    }),
  ]);

  const turnoCandidates = turnos
    .map((turno) => {
      const startsAt = new Date(`${turno.fecha.toISOString().slice(0, 10)}T${turno.horaInicio}:00.000Z`);
      if (startsAt.getTime() <= now.getTime()) {
        return null;
      }

      const professionalName = `${turno.barbero.nombre} ${turno.barbero.apellido}`.trim();
      return {
        kind: 'TURNO' as const,
        id: turno.id,
        clienteId: turno.clienteId,
        phone: turno.cliente.telefono,
        label: formatCandidateChipLabel({ startsAt, serviceName: turno.servicio.nombre }),
        summary: `${turno.servicio.nombre}\n${formatBookingDateLabel(turno.fecha.toISOString().slice(0, 10))} ${turno.horaInicio}\n${turno.sucursal.nombre}\nProfesional: ${professionalName}`,
        successMessage: `Listo, cancelé tu turno del ${formatBookingDateLabel(turno.fecha.toISOString().slice(0, 10))} a las ${turno.horaInicio}.`,
      };
    })
    .filter((value): value is NonNullable<typeof value> => Boolean(value));

  const requestCandidates = requests
    .filter((request) => request.requestedStartsAt.getTime() > now.getTime())
    .map((request) => ({
      kind: 'REQUEST' as const,
      id: request.id,
      clienteId: request.customerId ?? null,
      phone: request.customerPhone ?? normalized,
      label: formatCandidateChipLabel({ startsAt: request.requestedStartsAt, serviceName: request.service.nombre }),
      summary: `${request.service.nombre}\n${formatBookingDateLabel(request.requestedStartsAt.toISOString().slice(0, 10))} ${request.requestedStartsAt.toISOString().slice(11, 16)}\n${request.sucursal.nombre}${request.barber ? `\nProfesional: ${`${request.barber.nombre} ${request.barber.apellido}`.trim()}` : ''}`,
      successMessage: 'Listo, cancelé tu solicitud de turno.',
    }));

  return [...requestCandidates, ...turnoCandidates]
    .sort((left, right) => left.label.localeCompare(right.label, 'es-AR'));
}

async function cancelReservationCandidate(input: {
  landing: LoadedLanding;
  cuentaId: string;
  candidate: {
    kind: 'REQUEST' | 'TURNO';
    id: string;
    successMessage: string;
  };
}) {
  if (input.candidate.kind === 'REQUEST') {
    const current = await prisma.publicBookingRequest.findFirst({
      where: {
        id: input.candidate.id,
        barberiaId: input.landing.barberiaId,
        status: 'PENDING',
        customerCancelledAt: null,
        approvedTurnoId: null,
      },
      include: {
        barberia: {
          include: {
            cuenta: { select: { id: true } },
          },
        },
      },
    });

    if (!current || current.requestedStartsAt.getTime() <= Date.now()) {
      return false;
    }

    await prisma.$transaction(async (tx) => {
      const cancelledAt = new Date();
      await tx.publicBookingRequest.update({
        where: { id: current.id },
        data: {
          status: 'CANCELLED',
          customerCancelledAt: cancelledAt,
        },
      });

      await createAppointmentRequestUpdatedNotifications(tx, {
        barberiaId: current.barberiaId,
        cuentaId: current.barberia.cuenta?.id ?? input.cuentaId,
        requestId: current.id,
        title: 'Cliente canceló una solicitud desde LANDING_ASSISTANT',
        message: `${current.customerName} canceló desde la landing la solicitud para ${current.requestedStartsAt.toISOString()}.`,
        severity: 'ACTION_REQUIRED',
      });

      await tx.technicalAuditLog.create({
        data: {
          actorUserId: null,
          action: 'PUBLIC_BOOKING_REQUEST_CUSTOMER_CANCELLED',
          entityType: 'PublicBookingRequest',
          entityId: current.id,
          metadataJson: {
            source: 'LANDING_ASSISTANT',
          },
        },
      });
    });

    return true;
  }

  const current = await prisma.turno.findFirst({
    where: {
      id: input.candidate.id,
      barberiaId: input.landing.barberiaId,
      estado: { in: ['PENDIENTE', 'CONFIRMADO'] },
      estadoAtencion: { notIn: ['ATENDIDO', 'EN_ATENCION', 'CANCELADO', 'NO_ASISTIO'] },
      venta: null,
    },
    select: {
      id: true,
      fecha: true,
      horaInicio: true,
    },
  });

  if (!current) {
    return false;
  }

  const startsAt = new Date(`${current.fecha.toISOString().slice(0, 10)}T${current.horaInicio}:00.000Z`);
  if (startsAt.getTime() <= Date.now()) {
    return false;
  }

  await cancelTurnoWithSideEffects({
    turnoId: current.id,
    barberiaId: input.landing.barberiaId,
    cuentaId: input.cuentaId,
    requestedByUserId: null,
    observationNote: 'Cancelado por el cliente desde LANDING_ASSISTANT.',
    auditAction: 'TURNO_CANCELLED_FROM_LANDING_ASSISTANT',
    auditMetadata: {
      source: 'LANDING_ASSISTANT',
    },
  });

  return true;
}

async function expireLandingAssistantThread(thread: VerifiedLandingAssistantThread) {
  const metadata = normalizeMetadata(thread.metadataJson);
  if (metadata.session?.status === 'EXPIRED') {
    return thread;
  }

  return prisma.conversationThread.update({
    where: { id: thread.id },
    data: {
      mode: ConversationModeType.RESOLVED,
      metadataJson: markSessionExpired(metadata) as Prisma.InputJsonValue,
    },
    include: {
      messages: {
        orderBy: { createdAt: 'asc' },
      },
    },
  }) as Promise<VerifiedLandingAssistantThread>;
}

async function promptReservationLookupByPhone(input: {
  landing: LoadedLanding;
  threadId: string;
  metadata: LandingAssistantMetadata;
  cuentaId: string;
  step: 'AWAITING_PHONE_FOR_MODIFY' | 'AWAITING_PHONE_FOR_CANCEL';
}) {
  const nextMetadata = {
    ...clearBookingState(input.metadata),
    supportFlow: { step: input.step },
  } satisfies LandingAssistantMetadata;
  await updateThreadMetadata(input.threadId, nextMetadata, ConversationModeType.BOT_ACTIVE);
  await createThreadMessage({
    threadId: input.threadId,
    barberiaId: input.landing.barberiaId,
    cuentaId: input.cuentaId,
    direction: ConversationDirection.OUTBOUND,
    senderType: 'BOT',
    textBody: 'Decime tu WhatsApp para buscar tus reservas.',
    visualState: 'ALERT',
    quickActions: [{ id: 'HUMAN', label: 'Hablar con el salón' }],
  });
}

async function respondWithReservationLookup(input: {
  landing: LoadedLanding;
  threadId: string;
  metadata: LandingAssistantMetadata;
  cuentaId: string;
  phone: string;
  kind: 'MODIFY' | 'CANCEL';
}) {
  const reservations = input.kind === 'CANCEL'
    ? await findCancelableReservationsByPhone({
      landing: input.landing,
      phone: input.phone,
    })
    : await findCancelableReservationsByPhone({
      landing: input.landing,
      phone: input.phone,
    });
  const reservation = reservations[0] ?? null;

  const nextMetadata = {
    ...input.metadata,
    visitorPhone: input.phone,
    identifiedClienteId: reservation?.clienteId ?? input.metadata.identifiedClienteId ?? null,
    supportFlow: null,
    lastIntent: input.kind === 'MODIFY' ? 'MODIFY_BOOKING' : 'CANCEL_EXISTING_BOOKING',
  } satisfies LandingAssistantMetadata;
  await updateThreadMetadata(input.threadId, nextMetadata, ConversationModeType.BOT_ACTIVE);

  if (!reservation) {
    await createThreadMessage({
      threadId: input.threadId,
      barberiaId: input.landing.barberiaId,
      cuentaId: input.cuentaId,
      direction: ConversationDirection.OUTBOUND,
      senderType: 'BOT',
      textBody: input.kind === 'CANCEL'
        ? 'No encontré reservas activas para cancelar con ese WhatsApp.'
        : 'No encontré reservas activas con ese WhatsApp.',
      visualState: 'PROBLEM',
      quickActions: [
        { id: 'BOOK_ANOTHER', label: 'Reservar nuevo turno' },
        { id: 'HUMAN', label: 'Hablar con el salón' },
      ],
    });
    return;
  }

  if (input.kind === 'CANCEL') {
    if (reservations.length === 1) {
      const nextCancelMetadata = {
        ...nextMetadata,
        supportFlow: {
          step: 'AWAITING_CANCELLATION_CONFIRMATION',
          candidates: reservations.map((item) => ({
            kind: item.kind,
            id: item.id,
            label: item.label,
            summary: item.summary,
            successMessage: item.successMessage,
          })),
          selectedCandidateId: reservation.id,
        },
      } satisfies LandingAssistantMetadata;
      await updateThreadMetadata(input.threadId, nextCancelMetadata, ConversationModeType.BOT_ACTIVE);
      await createThreadMessage({
        threadId: input.threadId,
        barberiaId: input.landing.barberiaId,
        cuentaId: input.cuentaId,
        direction: ConversationDirection.OUTBOUND,
        senderType: 'BOT',
        textBody: buildCancellationQuestion(reservation.summary),
        visualState: 'WAITING',
        quickActions: buildCancellationSupportActions(),
      });
      return;
    }

    const nextCancelMetadata = {
      ...nextMetadata,
      supportFlow: {
        step: 'AWAITING_CANCELLATION_SELECTION',
        candidates: reservations.map((item) => ({
          kind: item.kind,
          id: item.id,
          label: item.label,
          summary: item.summary,
          successMessage: item.successMessage,
        })),
        selectedCandidateId: null,
      },
    } satisfies LandingAssistantMetadata;
    await updateThreadMetadata(input.threadId, nextCancelMetadata, ConversationModeType.BOT_ACTIVE);
    await createThreadMessage({
      threadId: input.threadId,
      barberiaId: input.landing.barberiaId,
      cuentaId: input.cuentaId,
      direction: ConversationDirection.OUTBOUND,
      senderType: 'BOT',
      textBody: 'Encontré estas reservas. Elegí cuál querés cancelar:',
      visualState: 'WAITING',
      quickActions: [...reservations.map((item) => ({ id: item.id, label: item.label })), { id: 'HUMAN', label: 'Hablar con el salón' }],
    });
    return;
  }

  await createThreadMessage({
    threadId: input.threadId,
    barberiaId: input.landing.barberiaId,
    cuentaId: input.cuentaId,
    direction: ConversationDirection.OUTBOUND,
    senderType: 'BOT',
    textBody: reservation.summary,
    visualState: 'RESPONDING',
    quickActions: input.kind === 'MODIFY' ? buildReservationSupportActions() : buildCancellationSupportActions(),
  });
}

async function promptBookingService(input: {
  landing: LoadedLanding;
  thread: VerifiedLandingAssistantThread;
  sessionToken: string;
  metadata: LandingAssistantMetadata;
  branchId: string;
}) {
  const cuentaId = resolveCuentaId(input.landing);
  const branch = resolveVisibleBranches(input.landing).find((item) => item.id === input.branchId) ?? null;
  if (!branch) {
    throw new Error('La sucursal elegida ya no está disponible.');
  }

  const services = resolveServicesForLanding(input.landing, branch).filter((service) => service.isPublicBookable);
  if (services.length === 0) {
    const nextMetadata = clearBookingState(input.metadata);
    await updateThreadMetadata(input.thread.id, nextMetadata, ConversationModeType.BOT_ACTIVE);
    await createThreadMessage({
      threadId: input.thread.id,
      barberiaId: input.landing.barberiaId,
      cuentaId,
      direction: ConversationDirection.OUTBOUND,
      senderType: 'BOT',
      textBody: 'Esta sucursal no tiene servicios públicos reservables en este momento.',
      visualState: 'PROBLEM',
      quickActions: appendSupportQuickActions([], buildBookingFlowSupportActions({
        landing: input.landing,
        metadata: nextMetadata,
      })),
    });
    return getLandingAssistantConversation({
      landing: input.landing,
      conversationId: input.thread.id,
      sessionToken: input.sessionToken,
    });
  }

  if (services.length === 1) {
    return promptBookingProfessionalOrDate({
      landing: input.landing,
      thread: input.thread,
      sessionToken: input.sessionToken,
      metadata: {
        ...input.metadata,
        booking: {
          step: 'AWAITING_SERVICE',
          branchId: branch.id,
          serviceId: services[0].serviceId,
        },
      },
      branchId: branch.id,
      serviceId: services[0].serviceId,
    });
  }

  const nextMetadata = {
    ...input.metadata,
    booking: {
      step: 'AWAITING_SERVICE',
      branchId: branch.id,
    },
  } satisfies LandingAssistantMetadata;

  await updateThreadMetadata(input.thread.id, nextMetadata, ConversationModeType.BOT_ACTIVE);
  await createThreadMessage({
    threadId: input.thread.id,
    barberiaId: input.landing.barberiaId,
    cuentaId,
    direction: ConversationDirection.OUTBOUND,
    senderType: 'BOT',
    textBody: `Perfecto, te ayudo a reservar.\n\n¿Qué servicio querés?`,
    visualState: 'RESPONDING',
    quickActions: appendSupportQuickActions(
      services.slice(0, 6).map((service) => ({ id: service.serviceId, label: service.name })),
      buildBookingFlowSupportActions({
        landing: input.landing,
        metadata: nextMetadata,
        excludeIds: [bookingFlowActions.changeService.id],
      }),
    ),
  });

  return getLandingAssistantConversation({
    landing: input.landing,
    conversationId: input.thread.id,
    sessionToken: input.sessionToken,
  });
}

async function promptBookingDate(input: {
  landing: LoadedLanding;
  thread: VerifiedLandingAssistantThread;
  sessionToken: string;
  metadata: LandingAssistantMetadata;
  branchId: string;
  serviceId: string;
  barberId?: string | null;
  anyBarber?: boolean;
  introText?: string | null;
}) {
  const cuentaId = resolveCuentaId(input.landing);
  const branch = resolveVisibleBranches(input.landing).find((item) => item.id === input.branchId) ?? null;
  const service = branch
    ? resolveServicesForLanding(input.landing, branch).find((item) => item.serviceId === input.serviceId && item.isPublicBookable) ?? null
    : null;
  if (!branch || !service) {
    throw new Error('La selección de reserva ya no está disponible.');
  }

  const professionals = resolveProfessionalCandidates(input.landing, {
    branch,
    serviceId: service.serviceId,
    barberId: input.barberId ?? null,
    anyBarber: input.anyBarber,
  }).professionals;
  const selectedProfessional = input.barberId
    ? professionals.find((item) => item.serialized.professionalId === input.barberId) ?? null
    : null;
  const professionalLabel = input.anyBarber
    ? 'el primer profesional disponible'
    : selectedProfessional?.serialized.displayName ?? 'el profesional seleccionado';

  const nextMetadata = {
    ...input.metadata,
    booking: {
      step: 'AWAITING_DATE',
      branchId: branch.id,
      serviceId: service.serviceId,
      barberId: input.barberId ?? null,
      anyBarber: input.anyBarber === true,
      requestedDate: null,
      selectedStartsAt: null,
      slotPage: 0,
    },
  } satisfies LandingAssistantMetadata;

  const suggestedDates = await findNextAvailableBookingDates({
    landing: input.landing,
    branchId: branch.id,
    serviceId: service.serviceId,
    barberId: input.barberId ?? null,
    anyBarber: input.anyBarber === true,
    fromDateTime: new Date(),
    maxDays: 30,
    maxDates: LANDING_ASSISTANT_DATE_OPTIONS,
  });

  if (suggestedDates.length === 0) {
    await updateThreadMetadata(input.thread.id, nextMetadata, ConversationModeType.BOT_ACTIVE);
    await createThreadMessage({
      threadId: input.thread.id,
      barberiaId: input.landing.barberiaId,
      cuentaId,
      direction: ConversationDirection.OUTBOUND,
      senderType: 'BOT',
      textBody: 'No encontré horarios disponibles para este servicio en los próximos días.',
      visualState: 'PROBLEM',
      quickActions: buildBookingFlowSupportActions({
        landing: input.landing,
        metadata: nextMetadata,
      }),
    });
    return getLandingAssistantConversation({
      landing: input.landing,
      conversationId: input.thread.id,
      sessionToken: input.sessionToken,
    });
  }

  await updateThreadMetadata(input.thread.id, nextMetadata, ConversationModeType.BOT_ACTIVE);
  await createThreadMessage({
    threadId: input.thread.id,
    barberiaId: input.landing.barberiaId,
    cuentaId,
    direction: ConversationDirection.OUTBOUND,
    senderType: 'BOT',
    textBody: `${input.introText ? `${input.introText}\n\n` : ''}Elegí una fecha:\n\nServicio: ${service.name}\nSucursal: ${branch.nombre}\nProfesional: ${professionalLabel}.`,
    visualState: 'WAITING',
    quickActions: appendSupportQuickActions(
      [
        ...suggestedDates.map((match) => ({
          id: `DATE_OPTION:${match.date}`,
          label: buildSuggestedDateLabel(match.date, new Date()),
        })),
        bookingFlowActions.otherDate,
      ],
      buildBookingFlowSupportActions({
        landing: input.landing,
        metadata: nextMetadata,
        excludeIds: [bookingFlowActions.changeDate.id],
      }),
    ),
  });

  return getLandingAssistantConversation({
    landing: input.landing,
    conversationId: input.thread.id,
    sessionToken: input.sessionToken,
  });
}

async function promptBookingProfessionalOrDate(input: {
  landing: LoadedLanding;
  thread: VerifiedLandingAssistantThread;
  sessionToken: string;
  metadata: LandingAssistantMetadata;
  branchId: string;
  serviceId: string;
}) {
  const branch = resolveVisibleBranches(input.landing).find((item) => item.id === input.branchId) ?? null;
  if (!branch) {
    throw new Error('La sucursal elegida ya no está disponible.');
  }

  const selection = resolveProfessionalCandidates(input.landing, {
    branch,
    serviceId: input.serviceId,
  });
  const preferences = resolveBookingPreferences(input.landing);
  const choosableProfessionals = selection.professionals.filter((item) => item.serialized.publicCanChoose);

  if (selection.professionals.length === 0) {
    throw new Error('No hay profesionales disponibles para el servicio elegido.');
  }

  if (selection.professionals.length === 1) {
    const selectedProfessional = selection.professionals[0]!;
    return promptBookingDate({
      landing: input.landing,
      thread: input.thread,
      sessionToken: input.sessionToken,
      metadata: input.metadata,
      branchId: input.branchId,
      serviceId: input.serviceId,
      barberId: selectedProfessional.serialized.professionalId,
      introText: `Perfecto, ese servicio lo atiende ${selectedProfessional.serialized.displayName}.`,
    });
  }

  if (preferences.allowChooseBarber && choosableProfessionals.length > 1) {
    const cuentaId = resolveCuentaId(input.landing);
    const nextMetadata = {
      ...input.metadata,
      booking: {
        step: 'AWAITING_PROFESSIONAL',
        branchId: input.branchId,
        serviceId: input.serviceId,
      },
    } satisfies LandingAssistantMetadata;
    await updateThreadMetadata(input.thread.id, nextMetadata, ConversationModeType.BOT_ACTIVE);
    await createThreadMessage({
      threadId: input.thread.id,
      barberiaId: input.landing.barberiaId,
      cuentaId,
      direction: ConversationDirection.OUTBOUND,
      senderType: 'BOT',
      textBody: 'Perfecto. ¿Con quién te querés atender?',
      visualState: 'WAITING',
      quickActions: buildProfessionalChoiceQuickActions({
        professionals: choosableProfessionals.slice(0, 5).map((professional) => ({
          id: professional.serialized.professionalId,
          name: professional.serialized.displayName,
        })),
        allowAnyBarber: preferences.allowAnyBarber,
        supportActions: buildBookingFlowSupportActions({
          landing: input.landing,
          metadata: nextMetadata,
          excludeIds: [bookingFlowActions.changeProfessional.id, bookingFlowActions.cancel.id],
        }),
      }),
    });
    return getLandingAssistantConversation({
      landing: input.landing,
      conversationId: input.thread.id,
      sessionToken: input.sessionToken,
    });
  }

  return promptBookingDate({
    landing: input.landing,
    thread: input.thread,
    sessionToken: input.sessionToken,
    metadata: input.metadata,
    branchId: input.branchId,
    serviceId: input.serviceId,
    anyBarber: selection.professionals.length > 1,
    introText: selection.professionals.length > 1
      ? 'Perfecto, voy a buscar el primer profesional disponible para ese servicio.'
      : null,
  });
}

async function finalizeBookingRequest(input: {
  landing: LoadedLanding;
  thread: VerifiedLandingAssistantThread;
  sessionToken: string;
  metadata: LandingAssistantMetadata;
}) {
  const latestMetadata = await resolveLatestCompletionMetadata(input.thread.id);
  if (isBookingFlowCompleted(latestMetadata)) {
    await appendCompletedBookingSummary({
      landing: input.landing,
      threadId: input.thread.id,
      metadata: latestMetadata,
      intent: 'BOOK',
    });
    return getLandingAssistantConversation({
      landing: input.landing,
      conversationId: input.thread.id,
      sessionToken: input.sessionToken,
    });
  }

  const cuentaId = resolveCuentaId(input.landing);
  const booking = input.metadata.booking;
  if (!booking?.branchId || !booking.serviceId || !booking.selectedStartsAt || !input.metadata.visitorName || !input.metadata.visitorPhone) {
    throw new Error('Faltan datos para generar el turno público.');
  }

  const result = await createPublicPendingBooking({
    landing: input.landing,
    sucursalId: booking.branchId,
    serviceId: booking.serviceId,
    barberId: booking.barberId ?? null,
    requestedStartsAt: new Date(booking.selectedStartsAt),
    customerName: input.metadata.visitorName,
    customerPhone: input.metadata.visitorPhone,
    customerEmail: input.metadata.visitorEmail ?? null,
    message: 'Reserva creada desde LANDING_ASSISTANT.',
    acceptsTransactionalNotifications: true,
    acceptsMarketingNotifications: false,
    preferredChannel: 'WHATSAPP',
  });

  await prisma.conversationThread.update({
    where: { id: input.thread.id },
    data: {
      displayName: input.metadata.visitorName.trim() || 'Visitante landing',
      participantPhone: input.metadata.visitorPhone,
      participantNormalizedPhone: normalizePhone(input.metadata.visitorPhone),
      metadataJson: {
        ...clearBookingState(input.metadata),
        visitorName: input.metadata.visitorName,
        visitorPhone: input.metadata.visitorPhone,
        publicBookingRequestId: null,
        publicTurnoId: result.result.turno.id,
        bookingFlow: {
          completed: true,
          result: 'PENDING_TURNO',
          completedAt: new Date().toISOString(),
        },
      } as Prisma.InputJsonValue,
      lastMessageAt: new Date(),
    },
  });

  await createThreadMessage({
    threadId: input.thread.id,
    barberiaId: input.landing.barberiaId,
    cuentaId,
    direction: ConversationDirection.OUTBOUND,
    senderType: 'BOT',
    textBody: '¡Listo! Tu turno quedó pendiente de aprobación. Te avisarán cuando lo confirmen.',
    visualState: 'SUCCESS',
    quickActions: [{ id: 'HUMAN', label: 'Hablar con el salón' }],
  });

  return getLandingAssistantConversation({
    landing: input.landing,
    conversationId: input.thread.id,
    sessionToken: input.sessionToken,
  });
}

async function finalizeAutoBooking(input: {
  landing: LoadedLanding;
  thread: VerifiedLandingAssistantThread;
  sessionToken: string;
  metadata: LandingAssistantMetadata;
}) {
  const latestMetadata = await resolveLatestCompletionMetadata(input.thread.id);
  if (isBookingFlowCompleted(latestMetadata)) {
    await appendCompletedBookingSummary({
      landing: input.landing,
      threadId: input.thread.id,
      metadata: latestMetadata,
      intent: 'BOOK',
    });
    return getLandingAssistantConversation({
      landing: input.landing,
      conversationId: input.thread.id,
      sessionToken: input.sessionToken,
    });
  }

  const cuentaId = resolveCuentaId(input.landing);
  const booking = input.metadata.booking;
  if (!booking?.branchId || !booking.serviceId || !booking.selectedStartsAt || !input.metadata.visitorName || !input.metadata.visitorPhone) {
    throw new Error('Faltan datos para confirmar el turno.');
  }

  const startsAt = new Date(booking.selectedStartsAt);
  let hold: Awaited<ReturnType<typeof createPublicBookingHold>>;
  try {
    hold = await createPublicBookingHold({
      landing: input.landing,
      serviceId: booking.serviceId,
      sucursalId: booking.branchId,
      barberId: booking.barberId ?? null,
      startsAt,
      anyBarber: false,
    });
  } catch (error) {
    if (error instanceof Error && error.message === 'El horario elegido ya no está disponible.') {
      await updateThreadMetadata(input.thread.id, {
        ...input.metadata,
        booking: {
          ...booking,
          step: 'AWAITING_DATE',
          selectedStartsAt: null,
        },
      }, ConversationModeType.BOT_ACTIVE);
      await createThreadMessage({
        threadId: input.thread.id,
        barberiaId: input.landing.barberiaId,
        cuentaId,
        direction: ConversationDirection.OUTBOUND,
        senderType: 'BOT',
        textBody: 'No encontré horarios disponibles para esa fecha. Podés probar otra fecha o pedir hablar con el salón.',
        visualState: 'PROBLEM',
        quickActions: [buildChangeDateQuickAction(), { id: 'HUMAN', label: 'Hablar con el salón' }],
      });
      return getLandingAssistantConversation({
        landing: input.landing,
        conversationId: input.thread.id,
        sessionToken: input.sessionToken,
      });
    }

    throw error;
  }

  const bookingResult = await confirmPublicAutoBooking({
    landing: input.landing,
    holdId: hold.hold.id,
    serviceId: booking.serviceId,
    customerName: input.metadata.visitorName,
    customerPhone: input.metadata.visitorPhone,
    customerEmail: input.metadata.visitorEmail ?? null,
    acceptsTransactionalNotifications: true,
    acceptsMarketingNotifications: false,
    preferredChannel: 'WHATSAPP',
  });

  await prisma.conversationThread.update({
    where: { id: input.thread.id },
    data: {
      mode: ConversationModeType.RESOLVED,
      resolvedAt: new Date(),
      displayName: input.metadata.visitorName.trim() || 'Visitante landing',
      participantPhone: input.metadata.visitorPhone,
      participantNormalizedPhone: normalizePhone(input.metadata.visitorPhone),
      clienteId: bookingResult.result.cliente.id,
      barberoId: bookingResult.hold.barberId,
      sucursalId: bookingResult.hold.sucursalId,
      handoffReason: null,
      botPausedAt: null,
      metadataJson: {
        ...clearBookingState(input.metadata),
        visitorName: input.metadata.visitorName,
        visitorPhone: input.metadata.visitorPhone,
        publicBookingRequestId: null,
        publicTurnoId: bookingResult.result.turno.id,
        bookingFlow: {
          completed: true,
          result: 'BOOKING',
          completedAt: new Date().toISOString(),
        },
      } as Prisma.InputJsonValue,
      lastMessageAt: new Date(),
    },
  });

  await createThreadMessage({
    threadId: input.thread.id,
    barberiaId: input.landing.barberiaId,
    cuentaId,
    direction: ConversationDirection.OUTBOUND,
    senderType: 'BOT',
    textBody: '¡Listo! Tu turno quedó confirmado.',
    visualState: 'SUCCESS',
  });

  return getLandingAssistantConversation({
    landing: input.landing,
    conversationId: input.thread.id,
    sessionToken: input.sessionToken,
  });
}

async function finalizeLandingAssistantBooking(input: {
  landing: LoadedLanding;
  thread: VerifiedLandingAssistantThread;
  sessionToken: string;
  metadata: LandingAssistantMetadata;
}) {
  if (input.landing.bookingMode === 'CALENDAR_AUTO') {
    return finalizeAutoBooking(input);
  }

  return finalizeBookingRequest(input);
}

async function continueLandingAssistantBooking(input: {
  landing: LoadedLanding;
  thread: VerifiedLandingAssistantThread;
  sessionToken: string;
  metadata: LandingAssistantMetadata;
  messageText: string;
}) {
  const cuentaId = resolveCuentaId(input.landing);
  const booking = input.metadata.booking;
  if (!booking) {
    return getLandingAssistantConversation({
      landing: input.landing,
      conversationId: input.thread.id,
      sessionToken: input.sessionToken,
    });
  }

  try {
    if (isCancelBookingAction(input.messageText)) {
      const assistantConfig = await getAssistantConfig(input.landing);
      const nextMetadata = clearBookingState(input.metadata);
      await updateThreadMetadata(input.thread.id, nextMetadata, ConversationModeType.BOT_ACTIVE);
      await createThreadMessage({
        threadId: input.thread.id,
        barberiaId: input.landing.barberiaId,
        cuentaId,
        direction: ConversationDirection.OUTBOUND,
        senderType: 'BOT',
        textBody: 'Listo, cancelé esta reserva en curso. Si querés, podemos empezar de nuevo.',
        visualState: 'RESTING',
        quickActions: buildDefaultQuickActions(assistantConfig),
      });
      return getLandingAssistantConversation({
        landing: input.landing,
        conversationId: input.thread.id,
        sessionToken: input.sessionToken,
      });
    }

    if (isChangeBranchAction(input.messageText)) {
      const nextMetadata = {
        ...input.metadata,
        booking: {
          step: 'AWAITING_BRANCH',
        },
      } satisfies LandingAssistantMetadata;
      await updateThreadMetadata(input.thread.id, nextMetadata, ConversationModeType.BOT_ACTIVE);
      await createThreadMessage({
        threadId: input.thread.id,
        barberiaId: input.landing.barberiaId,
        cuentaId,
        direction: ConversationDirection.OUTBOUND,
        senderType: 'BOT',
        textBody: 'Dale, cambiemos la sucursal. Elegí dónde querés reservar.',
        visualState: 'RESPONDING',
        quickActions: appendSupportQuickActions(
          resolveVisibleBranches(input.landing).slice(0, 6).map((branchOption) => ({ id: branchOption.id, label: branchOption.nombre })),
          buildBookingFlowSupportActions({
            landing: input.landing,
            metadata: nextMetadata,
            excludeIds: [bookingFlowActions.changeBranch.id],
          }),
        ),
      });
      return getLandingAssistantConversation({
        landing: input.landing,
        conversationId: input.thread.id,
        sessionToken: input.sessionToken,
      });
    }

    if (isChangeServiceAction(input.messageText) && booking.branchId) {
      return promptBookingService({
        landing: input.landing,
        thread: input.thread,
        sessionToken: input.sessionToken,
        metadata: {
          ...input.metadata,
          booking: {
            step: 'AWAITING_SERVICE',
            branchId: booking.branchId,
          },
        },
        branchId: booking.branchId,
      });
    }

    if (isChangeProfessionalAction(input.messageText) && booking.branchId && booking.serviceId) {
      return promptBookingProfessionalOrDate({
        landing: input.landing,
        thread: input.thread,
        sessionToken: input.sessionToken,
        metadata: {
          ...input.metadata,
          booking: {
            step: 'AWAITING_PROFESSIONAL',
            branchId: booking.branchId,
            serviceId: booking.serviceId,
          },
        },
        branchId: booking.branchId,
        serviceId: booking.serviceId,
      });
    }

    if (isChangeDateAction(input.messageText) && booking.branchId && booking.serviceId) {
      const nextMetadata = {
        ...input.metadata,
        booking: {
          ...booking,
          step: 'AWAITING_DATE',
          requestedDate: null,
          selectedStartsAt: null,
          slotPage: 0,
        },
      } satisfies LandingAssistantMetadata;
      await updateThreadMetadata(input.thread.id, nextMetadata, ConversationModeType.BOT_ACTIVE);
      await createThreadMessage({
        threadId: input.thread.id,
        barberiaId: input.landing.barberiaId,
        cuentaId,
        direction: ConversationDirection.OUTBOUND,
        senderType: 'BOT',
        textBody: 'Elegí una fecha:',
        visualState: 'WAITING',
        quickActions: buildPromptDateQuickActions({
          landing: input.landing,
          metadata: nextMetadata,
          excludeIds: [bookingFlowActions.changeDate.id],
        }),
      });
      return getLandingAssistantConversation({
        landing: input.landing,
        conversationId: input.thread.id,
        sessionToken: input.sessionToken,
      });
    }

    if (booking.step === 'AWAITING_BRANCH') {
      const branch = resolveVisibleBranches(input.landing).find((item) => normalizeComparableText(item.nombre) === normalizeComparableText(input.messageText)) ?? null;
      if (!branch) {
        await createThreadMessage({
          threadId: input.thread.id,
          barberiaId: input.landing.barberiaId,
          cuentaId,
          direction: ConversationDirection.OUTBOUND,
          senderType: 'BOT',
          textBody: 'Elegí una de las sucursales sugeridas para seguir con la reserva.',
          visualState: 'SCARED',
          quickActions: appendSupportQuickActions(
            resolveVisibleBranches(input.landing).slice(0, 6).map((branchOption) => ({ id: branchOption.id, label: branchOption.nombre })),
            buildBookingFlowSupportActions({
              landing: input.landing,
              metadata: input.metadata,
              excludeIds: [bookingFlowActions.changeBranch.id],
            }),
          ),
        });
        return getLandingAssistantConversation({
          landing: input.landing,
          conversationId: input.thread.id,
          sessionToken: input.sessionToken,
        });
      }
      return promptBookingService({
        landing: input.landing,
        thread: input.thread,
        sessionToken: input.sessionToken,
        metadata: input.metadata,
        branchId: branch.id,
      });
    }

    if (!booking.branchId) {
      throw new Error('La reserva quedó sin sucursal seleccionada.');
    }

    if (booking.step === 'AWAITING_SERVICE') {
      const branch = resolveVisibleBranches(input.landing).find((item) => item.id === booking.branchId) ?? null;
      const service = branch
        ? resolveServicesForLanding(input.landing, branch).find((item) => item.isPublicBookable && normalizeComparableText(item.name) === normalizeComparableText(input.messageText)) ?? null
        : null;
      if (!branch || !service) {
        await createThreadMessage({
          threadId: input.thread.id,
          barberiaId: input.landing.barberiaId,
          cuentaId,
          direction: ConversationDirection.OUTBOUND,
          senderType: 'BOT',
          textBody: 'Elegí uno de los servicios sugeridos para continuar.',
          visualState: 'SCARED',
          quickActions: appendSupportQuickActions(
            (branch ? resolveServicesForLanding(input.landing, branch) : []).filter((item) => item.isPublicBookable).slice(0, 6).map((item) => ({ id: item.serviceId, label: item.name })),
            buildBookingFlowSupportActions({
              landing: input.landing,
              metadata: input.metadata,
              excludeIds: [bookingFlowActions.changeService.id],
            }),
          ),
        });
        return getLandingAssistantConversation({
          landing: input.landing,
          conversationId: input.thread.id,
          sessionToken: input.sessionToken,
        });
      }

      return promptBookingProfessionalOrDate({
        landing: input.landing,
        thread: input.thread,
        sessionToken: input.sessionToken,
        metadata: {
          ...input.metadata,
          booking: {
            ...booking,
            serviceId: service.serviceId,
          },
        },
        branchId: booking.branchId,
        serviceId: service.serviceId,
      });
    }

    if (!booking.serviceId) {
      throw new Error('La reserva quedó sin servicio seleccionado.');
    }

    if (booking.step === 'AWAITING_PROFESSIONAL') {
      const branch = resolveVisibleBranches(input.landing).find((item) => item.id === booking.branchId) ?? null;
      const selection = branch
        ? resolveProfessionalCandidates(input.landing, {
          branch,
          serviceId: booking.serviceId,
        })
        : null;
      const requestedAnyBarber = normalizeComparableText(input.messageText) === normalizeComparableText('Cualquier profesional');
      const professional = selection?.professionals.find((item) => normalizeComparableText(item.serialized.displayName) === normalizeComparableText(input.messageText)) ?? null;
      if (!branch || (!requestedAnyBarber && !professional)) {
        await createThreadMessage({
          threadId: input.thread.id,
          barberiaId: input.landing.barberiaId,
          cuentaId,
          direction: ConversationDirection.OUTBOUND,
          senderType: 'BOT',
          textBody: 'Elegí una de las opciones sugeridas para seguir con la reserva.',
          visualState: 'SCARED',
          quickActions: buildProfessionalChoiceQuickActions({
            professionals: (selection?.professionals ?? []).filter((item) => item.serialized.publicCanChoose).slice(0, 5).map((item) => ({
              id: item.serialized.professionalId,
              name: item.serialized.displayName,
            })),
            allowAnyBarber: resolveBookingPreferences(input.landing).allowAnyBarber,
            supportActions: buildBookingFlowSupportActions({
              landing: input.landing,
              metadata: input.metadata,
              excludeIds: [bookingFlowActions.changeProfessional.id, bookingFlowActions.cancel.id],
            }),
          }),
        });
        return getLandingAssistantConversation({
          landing: input.landing,
          conversationId: input.thread.id,
          sessionToken: input.sessionToken,
        });
      }

      return promptBookingDate({
        landing: input.landing,
        thread: input.thread,
        sessionToken: input.sessionToken,
        metadata: input.metadata,
        branchId: booking.branchId,
        serviceId: booking.serviceId,
        barberId: professional?.serialized.professionalId ?? null,
        anyBarber: requestedAnyBarber,
      });
    }

    if (booking.step === 'AWAITING_DATE') {
      if (isChangeDateAction(input.messageText)) {
        const suggestedDates = await findNextAvailableBookingDates({
          landing: input.landing,
          branchId: booking.branchId,
          serviceId: booking.serviceId,
          barberId: booking.barberId ?? null,
          anyBarber: booking.anyBarber === true,
          fromDateTime: new Date(),
          maxDays: 30,
          maxDates: LANDING_ASSISTANT_DATE_OPTIONS,
        });
        await createThreadMessage({
          threadId: input.thread.id,
          barberiaId: input.landing.barberiaId,
          cuentaId,
          direction: ConversationDirection.OUTBOUND,
          senderType: 'BOT',
          textBody: 'Elegí una fecha:',
          visualState: 'WAITING',
          quickActions: appendSupportQuickActions(
            [
              ...suggestedDates.map((match) => ({
                id: `DATE_OPTION:${match.date}`,
                label: buildSuggestedDateLabel(match.date, new Date()),
              })),
              bookingFlowActions.otherDate,
            ],
            buildBookingFlowSupportActions({
              landing: input.landing,
              metadata: input.metadata,
              excludeIds: [bookingFlowActions.changeDate.id],
            }),
          ),
        });
        return getLandingAssistantConversation({
          landing: input.landing,
          conversationId: input.thread.id,
          sessionToken: input.sessionToken,
        });
      }

      if (isOtherDateAction(input.messageText)) {
        await createThreadMessage({
          threadId: input.thread.id,
          barberiaId: input.landing.barberiaId,
          cuentaId,
          direction: ConversationDirection.OUTBOUND,
          senderType: 'BOT',
          textBody: 'Decime la fecha como hoy, mañana, pasado mañana, lunes, DD/MM o 5 de julio.',
          visualState: 'WAITING',
          quickActions: buildBookingFlowSupportActions({
            landing: input.landing,
            metadata: input.metadata,
            excludeIds: [bookingFlowActions.changeDate.id],
          }),
        });
        return getLandingAssistantConversation({
          landing: input.landing,
          conversationId: input.thread.id,
          sessionToken: input.sessionToken,
        });
      }

      const parsedDate = parseAssistantDateInput(input.messageText);
      if (!parsedDate) {
        const suggestedDates = await findNextAvailableBookingDates({
          landing: input.landing,
          branchId: booking.branchId,
          serviceId: booking.serviceId,
          barberId: booking.barberId ?? null,
          anyBarber: booking.anyBarber === true,
          fromDateTime: new Date(),
          maxDays: 30,
          maxDates: LANDING_ASSISTANT_DATE_OPTIONS,
        });
        await createThreadMessage({
          threadId: input.thread.id,
          barberiaId: input.landing.barberiaId,
          cuentaId,
          direction: ConversationDirection.OUTBOUND,
          senderType: 'BOT',
          textBody: 'Necesito una fecha válida. Probá con hoy, mañana, pasado mañana, lunes, DD/MM o 5 de julio.',
          visualState: 'SCARED',
          quickActions: appendSupportQuickActions(
            [
              ...suggestedDates.map((match) => ({
                id: `DATE_OPTION:${match.date}`,
                label: buildSuggestedDateLabel(match.date, new Date()),
              })),
              bookingFlowActions.otherDate,
            ],
            buildBookingFlowSupportActions({
              landing: input.landing,
              metadata: input.metadata,
              excludeIds: [bookingFlowActions.changeDate.id],
            }),
          ),
        });
        return getLandingAssistantConversation({
          landing: input.landing,
          conversationId: input.thread.id,
          sessionToken: input.sessionToken,
        });
      }

      const availability = await getPublicAvailability({
        landing: input.landing,
        date: parsedDate,
        sucursalId: booking.branchId,
        serviceId: booking.serviceId,
        barberId: booking.barberId ?? null,
        anyBarber: booking.anyBarber === true,
      });
      if (availability.mode === 'WHATSAPP') {
        throw new Error('La landing está configurada para derivar reservas por WhatsApp.');
      }

      const availableSlots = availability.slots.filter((slot) => slot.status === 'AVAILABLE');
      if (availableSlots.length === 0) {
        const nextAvailable = await findNextAvailableSlotSet({
          landing: input.landing,
          branchId: booking.branchId,
          serviceId: booking.serviceId,
          barberId: booking.barberId ?? null,
          anyBarber: booking.anyBarber === true,
          afterDate: parsedDate,
          maxDays: 30,
        });

        if (nextAvailable) {
          const includeProfessional = !booking.barberId;
          const nextMetadata = {
            ...input.metadata,
            booking: {
              ...booking,
              step: 'AWAITING_SLOT',
              requestedDate: nextAvailable.date,
              selectedStartsAt: null,
              slotPage: 0,
            },
          } satisfies LandingAssistantMetadata;
          await updateThreadMetadata(input.thread.id, nextMetadata, ConversationModeType.BOT_ACTIVE);
          await createThreadMessage({
            threadId: input.thread.id,
            barberiaId: input.landing.barberiaId,
            cuentaId,
            direction: ConversationDirection.OUTBOUND,
            senderType: 'BOT',
            textBody: `Para ${formatBookingDateLabel(parsedDate)} no encontré horarios disponibles. El próximo día con turnos es ${formatBookingDateLabel(nextAvailable.date)}:`,
            visualState: 'WAITING',
            quickActions: buildSlotQuickActions({
              slots: nextAvailable.slots,
              date: nextAvailable.date,
              includeProfessional,
              page: 0,
              landing: input.landing,
              metadata: nextMetadata,
            }),
          });
          return getLandingAssistantConversation({
            landing: input.landing,
            conversationId: input.thread.id,
            sessionToken: input.sessionToken,
          });
        }

        await createThreadMessage({
          threadId: input.thread.id,
          barberiaId: input.landing.barberiaId,
          cuentaId,
          direction: ConversationDirection.OUTBOUND,
          senderType: 'BOT',
          textBody: 'No encontré horarios disponibles para este servicio en los próximos 30 días.',
          visualState: 'PROBLEM',
          quickActions: buildBookingFlowSupportActions({
            landing: input.landing,
            metadata: input.metadata,
          }),
        });
        return getLandingAssistantConversation({
          landing: input.landing,
          conversationId: input.thread.id,
          sessionToken: input.sessionToken,
        });
      }

      const includeProfessional = !booking.barberId;
      const nextMetadata = {
        ...input.metadata,
        booking: {
          ...booking,
          step: 'AWAITING_SLOT',
          requestedDate: parsedDate,
          selectedStartsAt: null,
          slotPage: 0,
        },
      } satisfies LandingAssistantMetadata;
      await updateThreadMetadata(input.thread.id, nextMetadata, ConversationModeType.BOT_ACTIVE);
      await createThreadMessage({
        threadId: input.thread.id,
        barberiaId: input.landing.barberiaId,
        cuentaId,
        direction: ConversationDirection.OUTBOUND,
        senderType: 'BOT',
        textBody: `Estos son algunos horarios disponibles para ${formatBookingDateLabel(parsedDate)}:`,
        visualState: 'WAITING',
        quickActions: buildSlotQuickActions({
          slots: availability.slots,
          date: parsedDate,
          includeProfessional,
          page: 0,
          landing: input.landing,
          metadata: nextMetadata,
        }),
      });
      return getLandingAssistantConversation({
        landing: input.landing,
        conversationId: input.thread.id,
        sessionToken: input.sessionToken,
      });
    }

    if (booking.step === 'AWAITING_SLOT') {
      if (!booking.requestedDate) {
        throw new Error('La reserva quedó sin fecha seleccionada.');
      }
      if (isChangeDateAction(input.messageText)) {
        const nextMetadata = {
          ...input.metadata,
          booking: {
            ...booking,
            step: 'AWAITING_DATE',
            selectedStartsAt: null,
            slotPage: 0,
          },
        } satisfies LandingAssistantMetadata;
        await updateThreadMetadata(input.thread.id, nextMetadata, ConversationModeType.BOT_ACTIVE);
        await createThreadMessage({
          threadId: input.thread.id,
          barberiaId: input.landing.barberiaId,
          cuentaId,
          direction: ConversationDirection.OUTBOUND,
          senderType: 'BOT',
          textBody: 'Elegí una fecha:',
          visualState: 'WAITING',
          quickActions: buildPromptDateQuickActions({
            landing: input.landing,
            metadata: nextMetadata,
            excludeIds: [bookingFlowActions.changeDate.id],
          }),
        });
        return getLandingAssistantConversation({
          landing: input.landing,
          conversationId: input.thread.id,
          sessionToken: input.sessionToken,
        });
      }

      if (isMoreSlotsAction(input.messageText)) {
        const availability = await getPublicAvailability({
          landing: input.landing,
          date: booking.requestedDate,
          sucursalId: booking.branchId,
          serviceId: booking.serviceId,
          barberId: booking.barberId ?? null,
          anyBarber: booking.anyBarber === true,
        });
        if (availability.mode === 'WHATSAPP') {
          throw new Error('La landing está configurada para derivar reservas por WhatsApp.');
        }

        const includeProfessional = !booking.barberId;
        const nextPage = Math.max(0, booking.slotPage ?? 0) + 1;
        const nextMetadata = {
          ...input.metadata,
          booking: {
            ...booking,
            slotPage: nextPage,
          },
        } satisfies LandingAssistantMetadata;
        await updateThreadMetadata(input.thread.id, nextMetadata, ConversationModeType.BOT_ACTIVE);
        await createThreadMessage({
          threadId: input.thread.id,
          barberiaId: input.landing.barberiaId,
          cuentaId,
          direction: ConversationDirection.OUTBOUND,
          senderType: 'BOT',
          textBody: `Estos son algunos horarios disponibles para ${formatBookingDateLabel(booking.requestedDate)}:`,
          visualState: 'WAITING',
          quickActions: buildSlotQuickActions({
            slots: availability.slots,
            date: booking.requestedDate,
            includeProfessional,
            page: nextPage,
            landing: input.landing,
            metadata: nextMetadata,
          }),
        });
        return getLandingAssistantConversation({
          landing: input.landing,
          conversationId: input.thread.id,
          sessionToken: input.sessionToken,
        });
      }

      const availability = await getPublicAvailability({
        landing: input.landing,
        date: booking.requestedDate,
        sucursalId: booking.branchId,
        serviceId: booking.serviceId,
        barberId: booking.barberId ?? null,
        anyBarber: booking.anyBarber === true,
      });
      const includeProfessional = !booking.barberId;
      const matchedSlot = availability.slots
        .filter((slot) => slot.status === 'AVAILABLE')
        .find((slot) => normalizeComparableText(buildSlotLabel(slot, includeProfessional)) === normalizeComparableText(input.messageText)) ?? null;
      if (!matchedSlot) {
        await createThreadMessage({
          threadId: input.thread.id,
          barberiaId: input.landing.barberiaId,
          cuentaId,
          direction: ConversationDirection.OUTBOUND,
          senderType: 'BOT',
          textBody: input.landing.bookingMode === 'CALENDAR_AUTO'
            ? 'Elegí uno de los horarios sugeridos para confirmar el turno.'
            : 'Elegí uno de los horarios sugeridos para generar la solicitud.',
          visualState: 'SCARED',
          quickActions: buildSlotQuickActions({
            slots: availability.slots,
            date: booking.requestedDate,
            includeProfessional,
            page: booking.slotPage ?? 0,
            landing: input.landing,
            metadata: input.metadata,
          }),
        });
        return getLandingAssistantConversation({
          landing: input.landing,
          conversationId: input.thread.id,
          sessionToken: input.sessionToken,
        });
      }

      const nextMetadata = {
        ...input.metadata,
        booking: {
          ...booking,
          barberId: matchedSlot.professionalId,
          selectedStartsAt: matchedSlot.startsAtUtc,
          slotPage: booking.slotPage ?? 0,
        },
      } satisfies LandingAssistantMetadata;
      if (!input.metadata.visitorName) {
        await updateThreadMetadata(input.thread.id, {
          ...nextMetadata,
          booking: {
            ...nextMetadata.booking!,
            step: 'AWAITING_NAME',
          },
        }, ConversationModeType.BOT_ACTIVE);
        await createThreadMessage({
          threadId: input.thread.id,
          barberiaId: input.landing.barberiaId,
          cuentaId,
          direction: ConversationDirection.OUTBOUND,
          senderType: 'BOT',
          textBody: input.landing.bookingMode === 'CALENDAR_AUTO'
            ? '¿A nombre de quién dejamos el turno?'
            : '¿A nombre de quién dejamos la solicitud?',
          visualState: 'ALERT',
          quickActions: buildBookingFlowSupportActions({
            landing: input.landing,
            metadata: {
              ...input.metadata,
              booking: {
                ...nextMetadata.booking!,
                step: 'AWAITING_NAME',
              },
            },
          }),
        });
        return getLandingAssistantConversation({
          landing: input.landing,
          conversationId: input.thread.id,
          sessionToken: input.sessionToken,
        });
      }

      if (!input.metadata.visitorPhone) {
        await updateThreadMetadata(input.thread.id, {
          ...nextMetadata,
          booking: {
            ...nextMetadata.booking!,
            step: 'AWAITING_PHONE',
          },
        }, ConversationModeType.BOT_ACTIVE);
        await createThreadMessage({
          threadId: input.thread.id,
          barberiaId: input.landing.barberiaId,
          cuentaId,
          direction: ConversationDirection.OUTBOUND,
          senderType: 'BOT',
          textBody: buildBookingPhonePrompt(input.landing.bookingMode),
          visualState: 'ALERT',
          quickActions: buildBookingFlowSupportActions({
            landing: input.landing,
            metadata: {
              ...input.metadata,
              booking: {
                ...nextMetadata.booking!,
                step: 'AWAITING_PHONE',
              },
            },
          }),
        });
        return getLandingAssistantConversation({
          landing: input.landing,
          conversationId: input.thread.id,
          sessionToken: input.sessionToken,
        });
      }

      if (assistantBookingRequiresEmail(input.landing) && !input.metadata.visitorEmail) {
        await updateThreadMetadata(input.thread.id, {
          ...nextMetadata,
          booking: {
            ...nextMetadata.booking!,
            step: 'AWAITING_EMAIL',
          },
        }, ConversationModeType.BOT_ACTIVE);
        await createThreadMessage({
          threadId: input.thread.id,
          barberiaId: input.landing.barberiaId,
          cuentaId,
          direction: ConversationDirection.OUTBOUND,
          senderType: 'BOT',
          textBody: buildBookingEmailPrompt(),
          visualState: 'ALERT',
          quickActions: buildBookingFlowSupportActions({
            landing: input.landing,
            metadata: {
              ...input.metadata,
              booking: {
                ...nextMetadata.booking!,
                step: 'AWAITING_EMAIL',
              },
            },
          }),
        });
        return getLandingAssistantConversation({
          landing: input.landing,
          conversationId: input.thread.id,
          sessionToken: input.sessionToken,
        });
      }

      return finalizeLandingAssistantBooking({
        landing: input.landing,
        thread: input.thread,
        sessionToken: input.sessionToken,
        metadata: {
          ...input.metadata,
          booking: {
            ...nextMetadata.booking!,
          },
        },
      });
    }

    if (booking.step === 'AWAITING_NAME') {
      const nextStep: BookingStep = assistantBookingRequiresEmail(input.landing) && input.metadata.visitorPhone && !input.metadata.visitorEmail
        ? 'AWAITING_EMAIL'
        : 'AWAITING_PHONE';
      const nextMetadata = {
        ...input.metadata,
        visitorName: input.messageText,
        booking: {
          ...booking,
          step: nextStep,
        },
      } satisfies LandingAssistantMetadata;
      await updateThreadMetadata(input.thread.id, nextMetadata, ConversationModeType.BOT_ACTIVE);
      await createThreadMessage({
        threadId: input.thread.id,
        barberiaId: input.landing.barberiaId,
        cuentaId,
        direction: ConversationDirection.OUTBOUND,
        senderType: 'BOT',
        textBody: nextStep === 'AWAITING_EMAIL' ? buildBookingEmailPrompt() : buildBookingPhonePrompt(input.landing.bookingMode),
        visualState: 'ALERT',
        quickActions: buildBookingFlowSupportActions({
          landing: input.landing,
          metadata: nextMetadata,
        }),
      });
      return getLandingAssistantConversation({
        landing: input.landing,
        conversationId: input.thread.id,
        sessionToken: input.sessionToken,
      });
    }

    if (booking.step === 'AWAITING_PHONE') {
      const normalizedVisitorPhone = normalizeArgentinaCustomerPhone(input.messageText) ?? normalizeInternationalPhone(input.messageText) ?? normalizePhone(input.messageText);
      if (!normalizedVisitorPhone) {
        await createThreadMessage({
          threadId: input.thread.id,
          barberiaId: input.landing.barberiaId,
          cuentaId,
          direction: ConversationDirection.OUTBOUND,
          senderType: 'BOT',
          textBody: 'No pude reconocer ese teléfono. Probá con característica, por ejemplo: 291 504 4843.',
          visualState: 'PROBLEM',
          quickActions: buildBookingFlowSupportActions({
            landing: input.landing,
            metadata: input.metadata,
          }),
        });
        return getLandingAssistantConversation({
          landing: input.landing,
          conversationId: input.thread.id,
          sessionToken: input.sessionToken,
        });
      }

      const nextMetadata = {
        ...input.metadata,
        visitorPhone: normalizedVisitorPhone,
      } satisfies LandingAssistantMetadata;

      if (assistantBookingRequiresEmail(input.landing) && !input.metadata.visitorEmail) {
        const emailMetadata = {
          ...nextMetadata,
          booking: {
            ...booking,
            step: 'AWAITING_EMAIL',
          },
        } satisfies LandingAssistantMetadata;
        await updateThreadMetadata(input.thread.id, emailMetadata, ConversationModeType.BOT_ACTIVE);
        await createThreadMessage({
          threadId: input.thread.id,
          barberiaId: input.landing.barberiaId,
          cuentaId,
          direction: ConversationDirection.OUTBOUND,
          senderType: 'BOT',
          textBody: buildBookingEmailPrompt(),
          visualState: 'ALERT',
          quickActions: buildBookingFlowSupportActions({
            landing: input.landing,
            metadata: emailMetadata,
          }),
        });
        return getLandingAssistantConversation({
          landing: input.landing,
          conversationId: input.thread.id,
          sessionToken: input.sessionToken,
        });
      }

      return finalizeLandingAssistantBooking({
        landing: input.landing,
        thread: input.thread,
        sessionToken: input.sessionToken,
        metadata: nextMetadata,
      });
    }

    if (booking.step === 'AWAITING_EMAIL') {
      const normalizedVisitorEmail = normalizeCustomerEmail(input.messageText);
      if (!normalizedVisitorEmail) {
        await createThreadMessage({
          threadId: input.thread.id,
          barberiaId: input.landing.barberiaId,
          cuentaId,
          direction: ConversationDirection.OUTBOUND,
          senderType: 'BOT',
          textBody: buildBookingInvalidEmailMessage(),
          visualState: 'PROBLEM',
          quickActions: buildBookingFlowSupportActions({
            landing: input.landing,
            metadata: input.metadata,
          }),
        });
        return getLandingAssistantConversation({
          landing: input.landing,
          conversationId: input.thread.id,
          sessionToken: input.sessionToken,
        });
      }

      return finalizeLandingAssistantBooking({
        landing: input.landing,
        thread: input.thread,
        sessionToken: input.sessionToken,
        metadata: {
          ...input.metadata,
          visitorEmail: normalizedVisitorEmail,
        },
      });
    }
  } catch (error) {
    const message = error instanceof Error
      ? (error.message.startsWith('La ') || error.message.startsWith('No ') || error.message.startsWith('El ') || error.message.startsWith('Ingresá')
        ? error.message
        : 'Tuve un problema consultando la agenda. Probá de nuevo o pedí hablar con el salón.')
      : 'Tuve un problema consultando la agenda. Probá de nuevo o pedí hablar con el salón.';
    await createThreadMessage({
      threadId: input.thread.id,
      barberiaId: input.landing.barberiaId,
      cuentaId,
      direction: ConversationDirection.OUTBOUND,
      senderType: 'BOT',
      textBody: message,
      visualState: 'PROBLEM',
      quickActions: input.metadata.booking
        ? buildBookingFlowSupportActions({
          landing: input.landing,
          metadata: input.metadata,
        })
        : [{ id: 'HUMAN', label: 'Hablar con el salón' }],
    });
    return getLandingAssistantConversation({
      landing: input.landing,
      conversationId: input.thread.id,
      sessionToken: input.sessionToken,
    });
  }

  return getLandingAssistantConversation({
    landing: input.landing,
    conversationId: input.thread.id,
    sessionToken: input.sessionToken,
  });
}

function serializeAssistantMessage(message: {
  id: string;
  direction: ConversationDirection;
  textBody: string | null;
  payloadJson: Prisma.JsonValue | null;
  actorKind: ConversationParticipantKind;
  createdAt: Date;
}): SerializedAssistantMessage {
  const payload = asRecord(message.payloadJson);
  const metadata = asRecord(payload?.metadata);
  const senderType = metadata?.senderType === 'BOT'
    || metadata?.senderType === 'STAFF'
    || metadata?.senderType === 'SYSTEM'
    || metadata?.senderType === 'CUSTOMER'
    ? metadata.senderType as SerializedAssistantMessage['senderType']
    : message.direction === ConversationDirection.INBOUND
      ? 'CUSTOMER'
      : message.actorKind === ConversationParticipantKind.OWNER || message.actorKind === ConversationParticipantKind.PROFESIONAL || message.actorKind === ConversationParticipantKind.ADMINISTRATOR
        ? 'STAFF'
        : 'BOT';
  const visualState = metadata?.visualState === 'GREETING'
    || metadata?.visualState === 'RESTING'
    || metadata?.visualState === 'WAITING'
    || metadata?.visualState === 'ALERT'
    || metadata?.visualState === 'RESPONDING'
    || metadata?.visualState === 'SCARED'
    || metadata?.visualState === 'PROBLEM'
    || metadata?.visualState === 'SUCCESS'
    ? metadata.visualState as SerializedAssistantMessage['visualState']
    : 'RESPONDING';
  const actionList = Array.isArray(metadata?.quickActions)
    ? metadata.quickActions
      .map((item) => asRecord(item))
      .filter((item): item is Record<string, unknown> => Boolean(item && typeof item.id === 'string' && typeof item.label === 'string'))
      .map((item) => ({
        id: item.id as string,
        label: item.label as string,
        actionGroup: item.actionGroup === 'primary' || item.actionGroup === 'secondary'
          ? item.actionGroup as 'primary' | 'secondary'
          : undefined,
        actionKind: item.actionKind === 'professional' || item.actionKind === 'navigation' || item.actionKind === 'handoff' || item.actionKind === 'generic'
          ? item.actionKind as 'professional' | 'navigation' | 'handoff' | 'generic'
          : undefined,
      }))
    : [];

  return {
    id: message.id,
    direction: message.direction === ConversationDirection.INBOUND ? 'INBOUND' : 'OUTBOUND',
    senderType,
    textBody: message.textBody,
    visualState,
    quickActions: actionList,
    createdAt: message.createdAt.toISOString(),
  };
}

async function serializeAssistantConversation(input: {
  landing: LoadedLanding;
  thread: {
    id: string;
    externalContactId: string | null;
    participantPhone: string | null;
    mode: ConversationModeType;
    metadataJson: Prisma.JsonValue | null;
  };
  sessionToken: string;
}) : Promise<SerializedAssistantConversation> {
  const assistantConfig = await getAssistantConfig(input.landing);
  const metadata = normalizeMetadata(input.thread.metadataJson);
  const visitorDisplayName = metadata.visitorName?.trim()
    || 'Visitante landing';

  return {
    id: input.thread.id,
    channel: 'LANDING_ASSISTANT',
    mode: input.thread.mode,
    visitorDisplayName,
    visitorPhone: metadata.visitorPhone ?? input.thread.participantPhone ?? null,
    sessionToken: input.sessionToken,
    assistantName: assistantConfig.assistantName,
    welcomeMessage: assistantConfig.welcomeMessage,
    collapsedHelpText: assistantConfig.collapsedHelpText,
    accentColor: assistantConfig.accentColor ?? input.landing.primaryColor ?? null,
    visualAssets: assistantConfig.assets,
    metadata,
  };
}

async function createThreadMessage(input: {
  threadId: string;
  barberiaId: string;
  cuentaId: string;
  textBody: string;
  direction: 'INBOUND' | 'OUTBOUND';
  senderType: 'CUSTOMER' | 'BOT' | 'STAFF' | 'SYSTEM';
  visualState: SerializedAssistantMessage['visualState'];
  quickActions?: AssistantQuickAction[];
}) {
  const actorKind = input.senderType === 'CUSTOMER'
    ? ConversationParticipantKind.CLIENTE
    : input.senderType === 'STAFF'
      ? ConversationParticipantKind.OWNER
      : ConversationParticipantKind.UNKNOWN;

  return prisma.$transaction(async (tx) => {
    const thread = await tx.conversationThread.findUnique({
      where: { id: input.threadId },
      select: { metadataJson: true },
    });
    const nextMetadata = refreshSessionLifecycleMetadata(normalizeMetadata(thread?.metadataJson ?? null));
    const message = await tx.conversationMessage.create({
      data: {
        threadId: input.threadId,
        channel: 'LANDING_ASSISTANT',
        provider: 'INTERNAL',
        direction: input.direction,
        kind: ConversationMessageKind.TEXT,
        textBody: input.textBody,
        actorKind,
        cuentaId: input.cuentaId,
        barberiaId: input.barberiaId,
        payloadJson: {
          metadata: {
            senderType: input.senderType,
            visualState: input.visualState,
            quickActions: input.quickActions ?? [],
          },
        } as Prisma.InputJsonValue,
      },
    });

    await tx.conversationThread.update({
      where: { id: input.threadId },
      data: {
        metadataJson: nextMetadata as Prisma.InputJsonValue,
        lastMessageAt: message.createdAt,
        ...(input.direction === ConversationDirection.INBOUND
          ? { lastInboundAt: message.createdAt }
          : { lastOutboundAt: message.createdAt }),
      },
    });

    return message;
  });
}

async function updateThreadMetadata(threadId: string, metadata: LandingAssistantMetadata, mode?: ConversationModeType) {
  const nextMetadata = refreshSessionLifecycleMetadata(metadata);
  return prisma.conversationThread.update({
    where: { id: threadId },
    data: {
      metadataJson: nextMetadata as Prisma.InputJsonValue,
      ...(mode ? { mode } : {}),
      lastMessageAt: new Date(),
      ...(mode === ConversationModeType.HANDOFF_REQUESTED ? { botPausedAt: new Date(), handoffReason: 'CUSTOMER_REQUESTED_HUMAN' } : {}),
    },
  });
}

function extractIntent(text: string) {
  const raw = text.trim().toLowerCase();
  const normalized = normalizeComparableText(text);
  if (!normalized) {
    return 'MENU' as const;
  }

  if (normalized === '1') {
    return 'BOOK' as const;
  }

  if (normalized === '2') {
    return 'SERVICES' as const;
  }

  if (normalized === '3') {
    return 'CHANGE_CANCEL' as const;
  }

  if (normalized === '4') {
    return 'HOURS' as const;
  }

  if (normalized === '5') {
    return 'HUMAN' as const;
  }

  if (['reservar', 'reserva', 'turno'].some((item) => raw.includes(item))) {
    return 'BOOK' as const;
  }

  if (['servicios', 'precios'].some((item) => raw.includes(item))) {
    return 'SERVICES' as const;
  }

  if (['cambiar', 'cancelar', 'reprogramar'].some((item) => raw.includes(item))) {
    return 'CHANGE_CANCEL' as const;
  }

  if (['horario', 'horarios', 'disponibilidad'].some((item) => raw.includes(item))) {
    return 'HOURS' as const;
  }

  if (['humano', 'persona', 'salón', 'salon', 'alguien', 'hablar'].some((item) => raw.includes(item))) {
    return 'HUMAN' as const;
  }

  return 'UNKNOWN' as const;
}

async function finalizeHandoff(input: {
  landing: LoadedLanding;
  threadId: string;
  metadata: LandingAssistantMetadata;
  preview: string;
}) {
  const cuentaId = resolveCuentaId(input.landing);
  const normalizedPhone = normalizePhone(input.metadata.visitorPhone ?? null);
  const linkedCliente = normalizedPhone
    ? await prisma.cliente.findFirst({
      where: {
        barberiaId: input.landing.barberiaId,
        activo: true,
        OR: [
          { normalizedPhone },
          { telefono: input.metadata.visitorPhone ?? normalizedPhone },
        ],
      },
      select: { id: true },
    })
    : null;

  await prisma.conversationThread.update({
    where: { id: input.threadId },
    data: {
      mode: ConversationModeType.HANDOFF_REQUESTED,
      metadataJson: {
        ...input.metadata,
        state: 'HANDED_OFF',
      } as Prisma.InputJsonValue,
      displayName: input.metadata.visitorName?.trim() || 'Visitante landing',
      participantPhone: input.metadata.visitorPhone ?? null,
      participantNormalizedPhone: normalizedPhone,
      clienteId: linkedCliente?.id ?? null,
      handoffReason: 'CUSTOMER_REQUESTED_HUMAN',
      botPausedAt: new Date(),
      lastMessageAt: new Date(),
    },
  });

  await createThreadMessage({
    threadId: input.threadId,
    barberiaId: input.landing.barberiaId,
    cuentaId,
    direction: ConversationDirection.OUTBOUND,
    senderType: 'BOT',
    textBody: 'Perfecto. Te derivé con el salón. En cuanto alguien esté disponible, te responderán por acá.',
    visualState: 'WAITING',
  });

  await createWhatsAppAssistantHandoffNotifications(prisma, {
    barberiaId: input.landing.barberiaId,
    cuentaId: input.landing.barberia.cuentaId,
    sessionId: input.threadId,
    customerName: input.metadata.visitorName ?? null,
    customerPhone: input.metadata.visitorPhone ?? null,
    messagePreview: input.preview,
    occurredAt: new Date(),
    sourceChannel: 'LANDING_ASSISTANT',
    targetUrl: `/app/conversaciones?thread=${encodeURIComponent(input.threadId)}`,
    metadata: {
      conversationId: input.threadId,
      landingSlug: input.landing.slug,
      handoffReason: 'CUSTOMER_REQUESTED_HUMAN',
    },
  });
}

async function loadVerifiedLandingAssistantThread(input: {
  landing: LoadedLanding;
  conversationId: string;
  sessionToken: string;
}) {
  const thread = await prisma.conversationThread.findFirst({
    where: {
      id: input.conversationId,
      channel: 'LANDING_ASSISTANT',
      barberiaId: input.landing.barberiaId,
    },
    include: {
      messages: {
        orderBy: { createdAt: 'asc' },
      },
    },
  });

  if (!thread || !thread.externalContactId || !verifySessionToken(input.sessionToken, {
    threadId: thread.id,
    slug: input.landing.slug,
    sessionId: thread.externalContactId,
  })) {
    const error = new Error('LANDING_ASSISTANT_FORBIDDEN');
    error.name = 'LANDING_ASSISTANT_FORBIDDEN';
    throw error;
  }

  const metadata = normalizeMetadata(thread.metadataJson);
  if (hasSessionExpired(metadata)) {
    await expireLandingAssistantThread(thread as VerifiedLandingAssistantThread);
    const error = new Error('LANDING_ASSISTANT_SESSION_EXPIRED');
    error.name = 'LANDING_ASSISTANT_SESSION_EXPIRED';
    throw error;
  }

  return thread as VerifiedLandingAssistantThread;
}

async function continueLandingAssistantHandoff(input: {
  landing: LoadedLanding;
  thread: VerifiedLandingAssistantThread;
  metadata: LandingAssistantMetadata;
  preview: string;
  visitorName?: string | null;
  visitorPhone?: string | null;
}) {
  const cuentaId = resolveCuentaId(input.landing);
  const assistantConfig = await getAssistantConfig(input.landing);
  const nextMetadata = {
    ...input.metadata,
    visitorName: input.visitorName?.trim() || input.metadata.visitorName || null,
    visitorPhone: input.visitorPhone?.trim() || input.metadata.visitorPhone || null,
    lastIntent: 'HUMAN',
  } satisfies LandingAssistantMetadata;

  if (!assistantConfig.handoffEnabled) {
    await createThreadMessage({
      threadId: input.thread.id,
      barberiaId: input.landing.barberiaId,
      cuentaId,
      direction: ConversationDirection.OUTBOUND,
      senderType: 'BOT',
      textBody: 'Por ahora esta landing no tiene derivación humana habilitada. Si necesitás ayuda, usá los datos de contacto visibles del salón.',
      visualState: 'PROBLEM',
      quickActions: buildDefaultQuickActions(assistantConfig),
    });
    return getLandingAssistantConversation({
      landing: input.landing,
      conversationId: input.thread.id,
      sessionToken: input.thread.externalContactId ? createSessionToken({ threadId: input.thread.id, slug: input.landing.slug, sessionId: input.thread.externalContactId }) : '',
    });
  }

  if (!nextMetadata.visitorName) {
    await updateThreadMetadata(input.thread.id, {
      ...nextMetadata,
      state: 'AWAITING_NAME',
    }, ConversationModeType.BOT_ACTIVE);
    await createThreadMessage({
      threadId: input.thread.id,
      barberiaId: input.landing.barberiaId,
      cuentaId,
      direction: ConversationDirection.OUTBOUND,
      senderType: 'BOT',
      textBody: 'Perfecto, te derivo con el salón. Antes decime tu nombre para que puedan responderte por acá.',
      visualState: 'ALERT',
      quickActions: [...quickActions.handoff],
    });
    return getLandingAssistantConversation({
      landing: input.landing,
      conversationId: input.thread.id,
      sessionToken: createSessionToken({ threadId: input.thread.id, slug: input.landing.slug, sessionId: input.thread.externalContactId }),
    });
  }

  if (assistantConfig.askPhoneBeforeHandoff && !nextMetadata.visitorPhone) {
    await prisma.conversationThread.update({
      where: { id: input.thread.id },
      data: {
        displayName: nextMetadata.visitorName?.trim() || 'Visitante landing',
        metadataJson: {
          ...nextMetadata,
          state: 'AWAITING_PHONE',
        } as Prisma.InputJsonValue,
        mode: ConversationModeType.BOT_ACTIVE,
        lastMessageAt: new Date(),
      },
    });
    await createThreadMessage({
      threadId: input.thread.id,
      barberiaId: input.landing.barberiaId,
      cuentaId,
      direction: ConversationDirection.OUTBOUND,
      senderType: 'BOT',
      textBody: 'Gracias. ¿Cuál es tu WhatsApp o teléfono?',
      visualState: 'ALERT',
      quickActions: [...quickActions.handoff],
    });
    return getLandingAssistantConversation({
      landing: input.landing,
      conversationId: input.thread.id,
      sessionToken: createSessionToken({ threadId: input.thread.id, slug: input.landing.slug, sessionId: input.thread.externalContactId }),
    });
  }

  await finalizeHandoff({
    landing: input.landing,
    threadId: input.thread.id,
    metadata: nextMetadata,
    preview: input.preview,
  });

  return getLandingAssistantConversation({
    landing: input.landing,
    conversationId: input.thread.id,
    sessionToken: createSessionToken({ threadId: input.thread.id, slug: input.landing.slug, sessionId: input.thread.externalContactId }),
  });
}

function buildPaths(landing: LoadedLanding) {
  const bookingPath = `/turnos/${landing.barberia.cuenta!.slug}`;
  return {
    bookingPath,
    servicesPath: `${bookingPath}#servicios`,
    hoursPath: `${bookingPath}#turno-branches`,
  };
}

async function ensureAssistantThread(input: { landing: LoadedLanding; sessionId: string }) {
  const cuentaId = resolveCuentaId(input.landing);
  const externalContactKey = buildThreadKey(input.landing.barberiaId, input.sessionId);
  const existing = await prisma.conversationThread.findUnique({
    where: { externalContactKey },
    include: {
      messages: {
        orderBy: { createdAt: 'asc' },
      },
    },
  });

  if (existing) {
    const metadata = normalizeMetadata(existing.metadataJson);
    if (!hasSessionExpired(metadata)) {
      return existing;
    }

    await prisma.conversationThread.update({
      where: { id: existing.id },
      data: {
        externalContactKey: `${existing.externalContactKey}:expired:${Date.now()}`,
        metadataJson: markSessionExpired(metadata) as Prisma.InputJsonValue,
        mode: ConversationModeType.RESOLVED,
      },
    });
  }

  const assistantConfig = await getAssistantConfig(input.landing);
  const defaultQuickActions = buildDefaultQuickActions(assistantConfig);
  const paths = buildPaths(input.landing);
  const thread = await prisma.conversationThread.create({
    data: {
      channel: 'LANDING_ASSISTANT',
      provider: 'INTERNAL',
      mode: ConversationModeType.BOT_ACTIVE,
      externalContactKey,
      externalContactId: input.sessionId,
      displayName: 'Visitante landing',
      participantKind: ConversationParticipantKind.CLIENTE,
      resolutionStatus: 'UNRESOLVED',
      resolutionSource: 'LANDING_ASSISTANT_SESSION',
      cuentaId,
      barberiaId: input.landing.barberiaId,
      metadataJson: {
        landingSlug: input.landing.slug,
        assistantName: assistantConfig.assistantName,
        state: 'IDLE',
        supportFlow: null,
        bookingPath: paths.bookingPath,
        servicesPath: paths.servicesPath,
        hoursPath: paths.hoursPath,
        session: createSessionLifecycleMetadata(),
      },
      lastMessageAt: new Date(),
    },
    include: {
      messages: {
        orderBy: { createdAt: 'asc' },
      },
    },
  });

  await createThreadMessage({
    threadId: thread.id,
    barberiaId: input.landing.barberiaId,
    cuentaId,
    direction: ConversationDirection.OUTBOUND,
    senderType: 'BOT',
    textBody: assistantConfig.welcomeMessage,
    visualState: 'GREETING',
    quickActions: defaultQuickActions,
  });

  return prisma.conversationThread.findUniqueOrThrow({
    where: { id: thread.id },
    include: {
      messages: {
        orderBy: { createdAt: 'asc' },
      },
    },
  });
}

export async function createOrRecoverLandingAssistantConversation(input: {
  landing: LoadedLanding;
  sessionId?: string | null;
}) {
  const assistantConfig = await getAssistantConfig(input.landing);
  if (!assistantConfig.enabled) {
    const error = new Error('LANDING_ASSISTANT_DISABLED');
    error.name = 'LANDING_ASSISTANT_DISABLED';
    throw error;
  }

  const sessionId = input.sessionId?.trim() || crypto.randomUUID();
  const thread = await ensureAssistantThread({
    landing: input.landing,
    sessionId,
  });
  const sessionToken = createSessionToken({
    threadId: thread.id,
    slug: input.landing.slug,
    sessionId,
  });

  return {
    conversation: await serializeAssistantConversation({
      landing: input.landing,
      thread,
      sessionToken,
    }),
    messages: thread.messages.map((message) => serializeAssistantMessage(message)),
  };
}

export async function getLandingAssistantConversation(input: {
  landing: LoadedLanding;
  conversationId: string;
  sessionToken: string;
}) {
  const thread = await loadVerifiedLandingAssistantThread(input);

  return {
    conversation: await serializeAssistantConversation({
      landing: input.landing,
      thread,
      sessionToken: input.sessionToken,
    }),
    messages: thread.messages.map((message) => serializeAssistantMessage(message)),
  };
}

export async function appendLandingAssistantMessage(input: {
  landing: LoadedLanding;
  conversationId: string;
  sessionToken: string;
  text: string;
}) {
  const cuentaId = resolveCuentaId(input.landing);
  const thread = await loadVerifiedLandingAssistantThread(input);

  const assistantConfig = await getAssistantConfig(input.landing);
  const defaultQuickActions = buildDefaultQuickActions(assistantConfig);
  const messageText = input.text.trim();
  if (!messageText) {
    return getLandingAssistantConversation(input);
  }

  if (isKeepAliveAction(messageText)) {
    await updateThreadMetadata(thread.id, normalizeMetadata(thread.metadataJson), thread.mode);
    return getLandingAssistantConversation(input);
  }

  await createThreadMessage({
    threadId: thread.id,
    barberiaId: input.landing.barberiaId,
    cuentaId,
    direction: ConversationDirection.INBOUND,
    senderType: 'CUSTOMER',
    textBody: messageText,
    visualState: 'WAITING',
  });

  const metadata = normalizeMetadata(thread.metadataJson);
  const normalizedPhone = normalizeInternationalPhone(messageText) ?? normalizePhone(messageText);
  const contextualIntent = extractIntent(messageText);

  if (thread.mode === ConversationModeType.HANDOFF_REQUESTED || thread.mode === ConversationModeType.HUMAN_ACTIVE) {
    return getLandingAssistantConversation(input);
  }

  if (isBookingFlowCompleted(metadata) && !metadata.booking) {
    const intent = contextualIntent;
    if (intent === 'HUMAN') {
      return continueLandingAssistantHandoff({
        landing: input.landing,
        thread,
        metadata,
        preview: messageText,
      });
    }

    await appendCompletedBookingSummary({
      landing: input.landing,
      threadId: thread.id,
      metadata,
      intent,
    });

    return getLandingAssistantConversation(input);
  }

  if (metadata.state === 'AWAITING_NAME') {
    const nextMetadata = {
      ...metadata,
      visitorName: messageText,
      state: assistantConfig.askPhoneBeforeHandoff ? 'AWAITING_PHONE' : 'HANDED_OFF',
    } satisfies LandingAssistantMetadata;

    await updateThreadMetadata(thread.id, nextMetadata, ConversationModeType.BOT_ACTIVE);

    if (assistantConfig.askPhoneBeforeHandoff) {
      await createThreadMessage({
        threadId: thread.id,
        barberiaId: input.landing.barberiaId,
        cuentaId,
        direction: ConversationDirection.OUTBOUND,
        senderType: 'BOT',
        textBody: 'Gracias. Ahora decime tu WhatsApp o teléfono para que el salón pueda responderte.',
        visualState: 'ALERT',
      });
      return getLandingAssistantConversation(input);
    }

    await finalizeHandoff({
      landing: input.landing,
      threadId: thread.id,
      metadata: nextMetadata,
      preview: messageText,
    });
    return getLandingAssistantConversation(input);
  }

  if (metadata.state === 'AWAITING_PHONE') {
    const nextMetadata = {
      ...metadata,
      visitorPhone: normalizedPhone ?? messageText,
      state: 'HANDED_OFF',
    } satisfies LandingAssistantMetadata;

    await prisma.conversationThread.update({
      where: { id: thread.id },
      data: {
        participantPhone: nextMetadata.visitorPhone ?? null,
        participantNormalizedPhone: normalizePhone(nextMetadata.visitorPhone ?? null),
        displayName: nextMetadata.visitorName?.trim() || 'Visitante landing',
      },
    });

    await finalizeHandoff({
      landing: input.landing,
      threadId: thread.id,
      metadata: nextMetadata,
      preview: messageText,
    });
    return getLandingAssistantConversation(input);
  }

  if (metadata.supportFlow?.step === 'AWAITING_PHONE_FOR_MODIFY' || metadata.supportFlow?.step === 'AWAITING_PHONE_FOR_CANCEL') {
    if (!normalizedPhone) {
      await createThreadMessage({
        threadId: thread.id,
        barberiaId: input.landing.barberiaId,
        cuentaId,
        direction: ConversationDirection.OUTBOUND,
        senderType: 'BOT',
        textBody: 'Necesito un WhatsApp válido para buscar tus reservas.',
        visualState: 'SCARED',
        quickActions: [{ id: 'HUMAN', label: 'Hablar con el salón' }],
      });
      return getLandingAssistantConversation(input);
    }

    await respondWithReservationLookup({
      landing: input.landing,
      threadId: thread.id,
      metadata,
      cuentaId,
      phone: normalizedPhone,
      kind: metadata.supportFlow.step === 'AWAITING_PHONE_FOR_MODIFY' ? 'MODIFY' : 'CANCEL',
    });
    return getLandingAssistantConversation(input);
  }

  if (metadata.supportFlow?.step === 'AWAITING_CANCELLATION_SELECTION') {
    const selectedCandidate = (metadata.supportFlow.candidates ?? []).find((item) => normalizeComparableText(item.label) === normalizeComparableText(messageText)) ?? null;
    if (!selectedCandidate) {
      await createThreadMessage({
        threadId: thread.id,
        barberiaId: input.landing.barberiaId,
        cuentaId,
        direction: ConversationDirection.OUTBOUND,
        senderType: 'BOT',
        textBody: 'Elegí una de las reservas sugeridas para cancelarla.',
        visualState: 'SCARED',
        quickActions: [...(metadata.supportFlow.candidates ?? []).map((item) => ({ id: item.id, label: item.label })), { id: 'HUMAN', label: 'Hablar con el salón' }],
      });
      return getLandingAssistantConversation(input);
    }

    const nextMetadata = {
      ...metadata,
      supportFlow: {
        ...metadata.supportFlow,
        step: 'AWAITING_CANCELLATION_CONFIRMATION',
        selectedCandidateId: selectedCandidate.id,
      },
    } satisfies LandingAssistantMetadata;
    await updateThreadMetadata(thread.id, nextMetadata, ConversationModeType.BOT_ACTIVE);
    await createThreadMessage({
      threadId: thread.id,
      barberiaId: input.landing.barberiaId,
      cuentaId,
      direction: ConversationDirection.OUTBOUND,
      senderType: 'BOT',
      textBody: `¿Confirmás que querés cancelar esta reserva?\n\n${selectedCandidate.summary}`,
      visualState: 'WAITING',
      quickActions: buildCancellationSupportActions(),
    });
    return getLandingAssistantConversation(input);
  }

  if (metadata.supportFlow?.step === 'AWAITING_CANCELLATION_CONFIRMATION') {
    if (isKeepReservationAction(messageText)) {
      await updateThreadMetadata(thread.id, {
        ...metadata,
        supportFlow: null,
      }, ConversationModeType.BOT_ACTIVE);
      await createThreadMessage({
        threadId: thread.id,
        barberiaId: input.landing.barberiaId,
        cuentaId,
        direction: ConversationDirection.OUTBOUND,
        senderType: 'BOT',
        textBody: 'Perfecto, mantenemos tu reserva.',
        visualState: 'RESPONDING',
        quickActions: buildPostCancellationActions(),
      });
      return getLandingAssistantConversation(input);
    }

    if (isRequestCancellationAction(messageText)) {
      const selectedCandidate = (metadata.supportFlow.candidates ?? []).find((item) => item.id === metadata.supportFlow?.selectedCandidateId) ?? null;
      if (!selectedCandidate) {
        await createThreadMessage({
          threadId: thread.id,
          barberiaId: input.landing.barberiaId,
          cuentaId,
          direction: ConversationDirection.OUTBOUND,
          senderType: 'BOT',
          textBody: 'Esta reserva ya no está disponible para cancelar desde el chat.',
          visualState: 'PROBLEM',
          quickActions: buildPostCancellationActions(),
        });
        return getLandingAssistantConversation(input);
      }

      const cancelled = await cancelReservationCandidate({
        landing: input.landing,
        cuentaId,
        candidate: selectedCandidate,
      });

      await updateThreadMetadata(thread.id, {
        ...metadata,
        supportFlow: null,
      }, ConversationModeType.BOT_ACTIVE);
      await createThreadMessage({
        threadId: thread.id,
        barberiaId: input.landing.barberiaId,
        cuentaId,
        direction: ConversationDirection.OUTBOUND,
        senderType: 'BOT',
        textBody: cancelled ? selectedCandidate.successMessage : 'Esta reserva ya no está disponible para cancelar desde el chat.',
        visualState: cancelled ? 'SUCCESS' : 'PROBLEM',
        quickActions: buildPostCancellationActions(),
      });
      return getLandingAssistantConversation(input);
    }

    await createThreadMessage({
      threadId: thread.id,
      barberiaId: input.landing.barberiaId,
      cuentaId,
      direction: ConversationDirection.OUTBOUND,
      senderType: 'BOT',
      textBody: 'Confirmame si querés cancelarla o mantenerla.',
      visualState: 'SCARED',
      quickActions: buildCancellationSupportActions(),
    });
    return getLandingAssistantConversation(input);
  }

  if (isModifyBookingMenuAction(messageText)) {
    await promptReservationLookupByPhone({
      landing: input.landing,
      threadId: thread.id,
      metadata,
      cuentaId,
      step: 'AWAITING_PHONE_FOR_MODIFY',
    });
    return getLandingAssistantConversation(input);
  }

  if (isCancelExistingBookingMenuAction(messageText)) {
    await promptReservationLookupByPhone({
      landing: input.landing,
      threadId: thread.id,
      metadata,
      cuentaId,
      step: 'AWAITING_PHONE_FOR_CANCEL',
    });
    return getLandingAssistantConversation(input);
  }

  if (isBookAnotherAction(messageText)) {
    return appendLandingAssistantMessage({
      ...input,
      text: 'Reservar turno',
    });
  }

  if (isAssistantAction(messageText, 'Cambiar fecha') || isAssistantAction(messageText, 'Cambiar horario') || isAssistantAction(messageText, 'Ver reserva')) {
    const reservation = metadata.visitorPhone
      ? (await findCancelableReservationsByPhone({ landing: input.landing, phone: metadata.visitorPhone }))[0] ?? null
      : null;
    await createThreadMessage({
      threadId: thread.id,
      barberiaId: input.landing.barberiaId,
      cuentaId,
      direction: ConversationDirection.OUTBOUND,
      senderType: 'BOT',
      textBody: reservation?.summary ?? 'Veo que tenés una reserva activa. Si querés cambiarla, te puedo derivar con el salón o ayudarte a reservar otro turno.',
      visualState: 'RESPONDING',
      quickActions: buildReservationSupportActions(),
    });
    return getLandingAssistantConversation(input);
  }

  if (metadata.booking && contextualIntent === 'HUMAN') {
    return continueLandingAssistantHandoff({
      landing: input.landing,
      thread,
      metadata,
      preview: messageText,
    });
  }

  if (metadata.booking) {
    return continueLandingAssistantBooking({
      landing: input.landing,
      thread,
      sessionToken: input.sessionToken,
      metadata,
      messageText,
    });
  }

  const intent = contextualIntent;
  const paths = buildPaths(input.landing);
  const nextMetadata = {
    ...metadata,
    bookingPath: paths.bookingPath,
    servicesPath: paths.servicesPath,
    hoursPath: paths.hoursPath,
    lastIntent: intent,
  } satisfies LandingAssistantMetadata;

  if (intent === 'BOOK') {
    if (input.landing.bookingMode === 'WHATSAPP') {
      await updateThreadMetadata(thread.id, clearBookingState(nextMetadata), ConversationModeType.BOT_ACTIVE);
      await createThreadMessage({
        threadId: thread.id,
        barberiaId: input.landing.barberiaId,
        cuentaId,
        direction: ConversationDirection.OUTBOUND,
        senderType: 'BOT',
        textBody: 'Este salón gestiona los turnos por WhatsApp o atención directa.',
        visualState: 'RESPONDING',
        quickActions: [
          ...(input.landing.bookingWhatsapp || input.landing.whatsapp ? [{ id: 'OPEN_WHATSAPP', label: 'Abrir WhatsApp' }] : []),
          { id: 'HUMAN', label: 'Hablar con el salón' },
        ],
      });
      return getLandingAssistantConversation(input);
    }

    const branch = resolveBranchRequirement(input.landing);
    if (!branch) {
      const branches = resolveVisibleBranches(input.landing);
      await updateThreadMetadata(thread.id, {
        ...nextMetadata,
        booking: {
          step: 'AWAITING_BRANCH',
        },
      }, ConversationModeType.BOT_ACTIVE);
      await createThreadMessage({
        threadId: thread.id,
        barberiaId: input.landing.barberiaId,
        cuentaId,
        direction: ConversationDirection.OUTBOUND,
        senderType: 'BOT',
        textBody: 'Buenísimo. Primero elegí la sucursal donde querés pedir el turno.',
        visualState: 'RESPONDING',
        quickActions: branches.slice(0, 6).map((branchOption) => ({ id: branchOption.id, label: branchOption.nombre })),
      });
      return getLandingAssistantConversation(input);
    }

    return promptBookingService({
      landing: input.landing,
      thread,
      sessionToken: input.sessionToken,
      metadata: nextMetadata,
      branchId: branch.id,
    });
  }

  if (intent === 'SERVICES') {
    await updateThreadMetadata(thread.id, nextMetadata, ConversationModeType.BOT_ACTIVE);
    await createThreadMessage({
      threadId: thread.id,
      barberiaId: input.landing.barberiaId,
      cuentaId,
      direction: ConversationDirection.OUTBOUND,
      senderType: 'BOT',
      textBody: `Podés ver servicios y precios en ${paths.servicesPath}. Si querés, después seguimos con la reserva desde esta misma landing.`,
      visualState: 'RESPONDING',
      quickActions: defaultQuickActions,
    });
    return getLandingAssistantConversation(input);
  }

  if (intent === 'HOURS') {
    await updateThreadMetadata(thread.id, nextMetadata, ConversationModeType.BOT_ACTIVE);
    await createThreadMessage({
      threadId: thread.id,
      barberiaId: input.landing.barberiaId,
      cuentaId,
      direction: ConversationDirection.OUTBOUND,
      senderType: 'BOT',
      textBody: `Los horarios disponibles se consultan desde el calendario público en ${paths.hoursPath}. Ahí ves disponibilidad real antes de confirmar.`,
      visualState: 'RESPONDING',
      quickActions: defaultQuickActions,
    });
    return getLandingAssistantConversation(input);
  }

  if (intent === 'HUMAN') {
    return continueLandingAssistantHandoff({
      landing: input.landing,
      thread,
      metadata: nextMetadata,
      preview: messageText,
    });
  }

  if (intent === 'CHANGE_CANCEL') {
    await promptReservationLookupByPhone({
      landing: input.landing,
      threadId: thread.id,
      metadata: nextMetadata,
      cuentaId,
      step: 'AWAITING_PHONE_FOR_MODIFY',
    });
    return getLandingAssistantConversation(input);
  }

  await updateThreadMetadata(thread.id, nextMetadata, ConversationModeType.BOT_ACTIVE);
  await createThreadMessage({
    threadId: thread.id,
    barberiaId: input.landing.barberiaId,
    cuentaId,
    direction: ConversationDirection.OUTBOUND,
    senderType: 'BOT',
    textBody: 'No terminé de entenderte. Podés elegir una opción o escribir nuevamente qué necesitás.',
    visualState: 'SCARED',
    quickActions: defaultQuickActions,
  });

  return getLandingAssistantConversation(input);
}

export async function requestLandingAssistantHandoff(input: {
  landing: LoadedLanding;
  conversationId: string;
  sessionToken: string;
  visitorName?: string | null;
  visitorPhone?: string | null;
  reason?: string | null;
}) {
  const cuentaId = resolveCuentaId(input.landing);
  const thread = await loadVerifiedLandingAssistantThread(input);
  const metadata = normalizeMetadata(thread.metadataJson);
  const reason = input.reason?.trim() || 'Hablar con el salón';

  if (input.visitorName?.trim()) {
    await createThreadMessage({
      threadId: thread.id,
      barberiaId: input.landing.barberiaId,
      cuentaId,
      direction: ConversationDirection.INBOUND,
      senderType: 'CUSTOMER',
      textBody: input.visitorName.trim(),
      visualState: 'WAITING',
    });
  }

  if (input.visitorPhone?.trim()) {
    await createThreadMessage({
      threadId: thread.id,
      barberiaId: input.landing.barberiaId,
      cuentaId,
      direction: ConversationDirection.INBOUND,
      senderType: 'CUSTOMER',
      textBody: input.visitorPhone.trim(),
      visualState: 'WAITING',
    });
  }

  return continueLandingAssistantHandoff({
    landing: input.landing,
    thread,
    metadata,
    visitorName: input.visitorName,
    visitorPhone: input.visitorPhone ? (normalizeInternationalPhone(input.visitorPhone) ?? normalizePhone(input.visitorPhone) ?? input.visitorPhone) : null,
    preview: reason,
  });
}
