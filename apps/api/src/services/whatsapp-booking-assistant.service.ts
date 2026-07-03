import { Prisma, WhatsAppBookingSessionSource, WhatsAppBookingSessionState, type WhatsAppBookingSession } from '@prisma/client';
import { DEFAULT_BUSINESS_TIME_ZONE, getLocalDateString, normalizeInternationalPhone, normalizeWhatsappPhone } from '@barberos/shared';
import { normalizePhone } from '../lib/phone';
import { prisma } from '../lib/prisma';
import { createAppointmentRequestUpdatedNotifications, createWhatsAppAssistantHandoffNotifications } from './notifications';
import { issuePublicBookingCustomerPortalToken } from './public-booking-access';
import { deriveAtencionEstado, deriveCobroEstado } from './turno-management.service';
import {
  approvePublicBookingRequestToTurno,
  createPublicBookingRequest,
  evaluateAssistantAutoConfirmEligibility,
  getPublicAvailability,
  getPublicBookingSettingsSnapshot,
  isPublishedLanding,
  loadPublicLandingContext,
  resolveBranchRequirement,
  resolveProfessionalCandidates,
  resolveServicesForLanding,
  resolveVisibleBranches,
  type LoadedPublicLanding,
} from './public-booking';

const GENERAL_SESSION_EXPIRY_MINUTES = 60;
const SELECTED_SLOT_SESSION_EXPIRY_MINUTES = 15;
const DATE_OPTION_PAGE_SIZE = 3;
const SLOT_OPTION_PAGE_SIZE = 5;
const ACTIVE_FUTURE_PUBLIC_BOOKING_REQUEST_STATUSES = ['WAITING_WHATSAPP_CONFIRMATION', 'PENDING', 'APPROVED'] as const;
const sourceCodePattern = /\b(?:origen|source|c[oó]digo\s+de\s+origen)[:\s-]*(LANDING_WHATSAPP|CTWA_AD|ORGANIC_WHATSAPP)\b/i;

type AssistantCommand = 'BOOK' | 'MANAGE' | 'MENU' | 'HANDOFF' | 'CANCEL' | 'NONE';

type AssistantMenuContext = {
  businessName: string;
  publicBusinessName: string;
  assistantBusinessName: string;
  businessLabel: string;
};

type AssistantFlowContext = AssistantMenuContext & {
  landing: LoadedPublicLanding;
};

type AssistantOption = {
  id: string;
  label: string;
  aliases?: string[];
};

type AssistantDateOption = AssistantOption & {
  date: string;
};

type AssistantSlotOption = {
  id: string;
  label: string;
  startsAt: Date;
  endsAt: Date;
  professionalId: string;
  professionalName: string;
};

type AssistantConfirmationIntent = 'CONFIRM' | 'CHANGE' | 'CANCEL' | 'NONE';

type AssistantResumeIntent = 'CONTINUE' | 'RESTART' | 'CANCEL' | 'NONE';

type SessionExpirationReason = 'INACTIVITY_TIMEOUT' | 'SELECTED_SLOT_TIMEOUT';

type ExistingFutureBookingRecord = Prisma.PublicBookingRequestGetPayload<{
  include: {
    sucursal: { select: { id: true; nombre: true } };
    service: { select: { id: true; nombre: true } };
    barber: { select: { id: true; nombre: true; apellido: true } };
    approvedTurno: { select: { id: true; fecha: true; horaInicio: true; estado: true; estadoAtencion: true } };
  };
}>;

type ExistingFutureBookingSummary = {
  id: string;
  sourceId: string;
  type: 'TURN' | 'PUBLIC_BOOKING_REQUEST';
  status: string;
  requestId: string | null;
  turnoId: string | null;
  startsAt: Date;
  endsAt: Date;
  branchName: string;
  serviceName: string;
  professionalName: string;
  customerName: string | null;
  managementUrl: string | null;
  managementRequestId: string | null;
  subjectLabel: string;
};

type ExistingFutureBookingLookup = {
  selectedBooking: ExistingFutureBookingSummary | null;
  existingFutureBookingsCount: number;
  existingFutureRequestsCount: number;
};

type HandleAccountWhatsAppBookingAssistantInput = {
  whatsappChannelId: string;
  accountId: string;
  barberiaId: string;
  threadId: string;
  inboundMessageId: string;
  phoneNumber: string | null;
  whatsappContactId: string | null;
  waId: string | null;
  displayName: string | null;
  text: string | null;
  occurredAt: Date;
};

function addMinutes(date: Date, minutes: number) {
  return new Date(date.getTime() + minutes * 60_000);
}

function normalizeText(value: string | null | undefined) {
  return (value ?? '').trim();
}

function normalizeCommandText(value: string) {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

function normalizeComparableText(value: string) {
  return normalizeCommandText(value)
    .replace(/[^a-z0-9\s\/-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function resolveSessionSource(text: string, currentSource?: WhatsAppBookingSessionSource | null) {
  const match = text.match(sourceCodePattern);
  if (match?.[1] === 'LANDING_WHATSAPP') {
    return { source: WhatsAppBookingSessionSource.LANDING_WHATSAPP, sourceCode: 'LANDING_WHATSAPP' };
  }
  if (match?.[1] === 'CTWA_AD') {
    return { source: WhatsAppBookingSessionSource.CTWA_AD, sourceCode: 'CTWA_AD' };
  }
  if (match?.[1] === 'ORGANIC_WHATSAPP') {
    return { source: WhatsAppBookingSessionSource.ORGANIC_WHATSAPP, sourceCode: 'ORGANIC_WHATSAPP' };
  }

  if (currentSource && currentSource !== WhatsAppBookingSessionSource.UNKNOWN) {
    return { source: currentSource, sourceCode: null };
  }

  return { source: WhatsAppBookingSessionSource.ORGANIC_WHATSAPP, sourceCode: null };
}

function resolveCommand(text: string): AssistantCommand {
  const normalized = normalizeCommandText(text);

  if (!normalized) {
    return 'NONE';
  }

  if (['humano', 'persona', 'asesor', 'asesora'].some((token) => normalized === token || normalized.includes(token))) {
    return 'HANDOFF';
  }

  if (normalized === 'cancelar' || normalized === 'cancelar asistente') {
    return 'CANCEL';
  }

  if (['reservar', 'reserva', 'turno', 'turnos', 'sacar turno', 'agendar'].some((token) => normalized === token || normalized.includes(token))) {
    return 'BOOK';
  }

  if (['gestionar', 'mi turno', 'ver mi turno', 'ver turno'].some((token) => normalized === token || normalized.includes(token))) {
    return 'MANAGE';
  }

  if (['ayuda', 'menu', 'inicio'].some((token) => normalized === token || normalized.includes(token))) {
    return 'MENU';
  }

  return 'NONE';
}

function resolveStartMenuIntent(text: string) {
  const normalized = normalizeCommandText(text);

  if (!normalized) {
    return 'NONE' as const;
  }

  if (normalized === '1' || ['reservar', 'reserva', 'turno', 'turnos', 'sacar turno', 'agendar'].some((token) => normalized === token || normalized.includes(token))) {
    return 'BOOK' as const;
  }

  if (normalized === '2' || normalized.includes('servicio')) {
    return 'SERVICES' as const;
  }

  if (normalized === '3' || normalized.includes('horario') || normalized.includes('direccion') || normalized.includes('dirección') || normalized.includes('donde') || normalized.includes('dónde')) {
    return 'LOCATION' as const;
  }

  if (normalized === '4' || normalized.includes('hablar con el salon') || normalized.includes('hablar con el salón') || normalized.includes('humano') || normalized.includes('persona')) {
    return 'HANDOFF' as const;
  }

  if (['ayuda', 'menu', 'inicio'].some((token) => normalized === token || normalized.includes(token))) {
    return 'MENU' as const;
  }

  return 'NONE' as const;
}

function isExplicitBookingRestartText(text: string) {
  const normalized = normalizeCommandText(text);
  if (!normalized) {
    return false;
  }

  return ['reservar', 'reserva', 'turno', 'turnos', 'sacar turno', 'agendar']
    .some((token) => normalized === token || normalized.includes(token));
}

function isCompletedBookingSessionState(state: WhatsAppBookingSessionState) {
  return state === WhatsAppBookingSessionState.REQUEST_CREATED
    || state === WhatsAppBookingSessionState.BOOKING_CREATED
    || state === WhatsAppBookingSessionState.HANDED_TO_HUMAN
    || state === WhatsAppBookingSessionState.CANCELLED
    || state === WhatsAppBookingSessionState.EXPIRED;
}

function isResumableIncompleteBookingSession(state: WhatsAppBookingSessionState) {
  return state === WhatsAppBookingSessionState.ASKING_BRANCH
    || state === WhatsAppBookingSessionState.ASKING_SERVICE
    || state === WhatsAppBookingSessionState.ASKING_PROFESSIONAL
    || state === WhatsAppBookingSessionState.ASKING_SLOT
    || state === WhatsAppBookingSessionState.READY_FOR_SLOT_SELECTION
    || state === WhatsAppBookingSessionState.ASKING_CONFIRMATION;
}

function hasTentativeSelectedSlot(session: Pick<WhatsAppBookingSession, 'state' | 'selectedSlotStart' | 'metadataJson'>) {
  if (session.selectedSlotStart) {
    return true;
  }

  const metadata = getSessionMetadataRecord(session.metadataJson);
  const slotSelectionStage = typeof metadata.slotSelectionStage === 'string' ? metadata.slotSelectionStage : null;
  return session.state === WhatsAppBookingSessionState.ASKING_CONFIRMATION || slotSelectionStage === 'SELECTED_SLOT';
}

function resolveSessionExpiryMinutes(session: Pick<WhatsAppBookingSession, 'state' | 'selectedSlotStart' | 'metadataJson'>) {
  return hasTentativeSelectedSlot(session)
    ? SELECTED_SLOT_SESSION_EXPIRY_MINUTES
    : GENERAL_SESSION_EXPIRY_MINUTES;
}

function buildSessionExpiryAt(session: Pick<WhatsAppBookingSession, 'state' | 'selectedSlotStart' | 'metadataJson'>, referenceAt: Date | null) {
  if (!referenceAt || isCompletedBookingSessionState(session.state)) {
    return null;
  }

  return addMinutes(referenceAt, resolveSessionExpiryMinutes(session));
}

function resolveSessionExpirationReason(session: Pick<WhatsAppBookingSession, 'state' | 'selectedSlotStart' | 'metadataJson'>): SessionExpirationReason {
  return hasTentativeSelectedSlot(session) ? 'SELECTED_SLOT_TIMEOUT' : 'INACTIVITY_TIMEOUT';
}

function isSessionExpired(session: Pick<WhatsAppBookingSession, 'state' | 'expiresAt'>, occurredAt: Date) {
  return !isCompletedBookingSessionState(session.state)
    && Boolean(session.expiresAt)
    && (session.expiresAt?.getTime() ?? Number.POSITIVE_INFINITY) <= occurredAt.getTime();
}

function buildResumeBookingPrompt() {
  return [
    'Tenés una reserva en curso. ¿Querés continuar o empezar de nuevo?',
    '',
    '1. Continuar',
    '2. Empezar de nuevo',
    '3. Cancelar',
  ].join('\n');
}

function resolveResumeIntent(text: string): AssistantResumeIntent {
  const normalized = normalizeCommandText(text);

  if (!normalized) {
    return 'NONE';
  }

  if (normalized === '1' || normalized.includes('continuar')) {
    return 'CONTINUE';
  }

  if (normalized === '2' || normalized.includes('empezar de nuevo') || normalized.includes('reiniciar') || normalized === 'nuevo') {
    return 'RESTART';
  }

  if (normalized === '3' || normalized.includes('cancelar')) {
    return 'CANCEL';
  }

  return 'NONE';
}

function buildInitialMenu(context: AssistantMenuContext) {
  return [
    `¡Hola! Bienvenido/a a ${context.publicBusinessName}.`,
    `Soy el asistente de turnos de ${context.assistantBusinessName}.`,
    '',
    '¿En qué puedo ayudarte?',
    '',
    '1. Sacar un turno',
    '2. Ver servicios',
    '3. Ver horarios y dirección',
    '4. Hablar con el salón',
  ].join('\n');
}

function buildBookingWelcome(context: AssistantMenuContext) {
  const lines = [
    `¡Hola! Bienvenido/a a ${context.publicBusinessName}.`,
    `Soy el asistente de turnos de ${context.assistantBusinessName}. Te voy a ayudar a reservar en pocos pasos.`,
  ];

  if (context.publicBusinessName === context.assistantBusinessName) {
    lines[1] = `Soy el asistente de turnos de este ${context.businessLabel}. Te voy a ayudar a reservar en pocos pasos.`;
  }

  return lines.join('\n');
}

function buildNonTextMenuReply(context: AssistantMenuContext) {
  return ['Recibimos tu mensaje. Para ayudarte más rápido, elegí una opción:', '', buildInitialMenu(context)].join('\n');
}

function buildBookingUnavailableReply(context: AssistantMenuContext) {
  return [
    `Todavía no puedo tomar reservas automáticas en ${context.publicBusinessName} desde este chat.`,
    'Si querés, elegí 4 para hablar con el salón.',
    '',
    buildInitialMenu(context),
  ].join('\n');
}

function prependWelcome(welcome: string, prompt: string) {
  return `${welcome}\n\n${prompt}`;
}

function formatDayAndMonth(date: string) {
  return new Intl.DateTimeFormat('es-AR', {
    day: '2-digit',
    month: '2-digit',
  }).format(new Date(`${date}T12:00:00.000Z`));
}

function formatDateLabel(date: string) {
  return new Intl.DateTimeFormat('es-AR', {
    weekday: 'long',
    day: '2-digit',
    month: '2-digit',
  }).format(new Date(`${date}T12:00:00.000Z`));
}

function formatDatePromptExamples(baseDate: string) {
  const tomorrow = new Date(`${baseDate}T12:00:00.000Z`);
  tomorrow.setUTCDate(tomorrow.getUTCDate() + 1);
  return [baseDate, getLocalDateString(tomorrow, DEFAULT_BUSINESS_TIME_ZONE)].map(formatDayAndMonth).join(' o ');
}

function addDays(dateOnly: string, days: number) {
  const value = new Date(`${dateOnly}T12:00:00.000Z`);
  value.setUTCDate(value.getUTCDate() + days);
  return getLocalDateString(value, DEFAULT_BUSINESS_TIME_ZONE);
}

function buildDateOptions(occurredAt: Date, page: number) {
  const today = getLocalDateString(occurredAt, DEFAULT_BUSINESS_TIME_ZONE);
  const startOffset = Math.max(0, page) * DATE_OPTION_PAGE_SIZE;

  return Array.from({ length: DATE_OPTION_PAGE_SIZE }, (_, index) => {
    const dayOffset = startOffset + index;
    const date = addDays(today, dayOffset);
    const primaryLabel = dayOffset === 0
      ? 'Hoy'
      : dayOffset === 1
        ? 'Mañana'
        : formatDateLabel(date);

    return {
      id: `date:${date}`,
      date,
      label: `${primaryLabel} (${formatDayAndMonth(date)})`,
      aliases: [date, formatDayAndMonth(date), primaryLabel],
    } satisfies AssistantDateOption;
  });
}

function parseDateSelection(text: string, occurredAt: Date) {
  const normalized = normalizeComparableText(text);
  if (!normalized) {
    return null;
  }

  const today = getLocalDateString(occurredAt, DEFAULT_BUSINESS_TIME_ZONE);
  if (normalized === 'hoy') {
    return today;
  }
  if (normalized === 'manana' || normalized === 'mañana') {
    const tomorrow = new Date(`${today}T12:00:00.000Z`);
    tomorrow.setUTCDate(tomorrow.getUTCDate() + 1);
    return getLocalDateString(tomorrow, DEFAULT_BUSINESS_TIME_ZONE);
  }

  const isoMatch = normalized.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (isoMatch) {
    return `${isoMatch[1]}-${isoMatch[2]}-${isoMatch[3]}`;
  }

  const localMatch = normalized.match(/^(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?$/);
  if (localMatch) {
    const [, dayRaw, monthRaw, yearRaw] = localMatch;
    const currentYear = Number(today.slice(0, 4));
    const year = yearRaw
      ? Number(yearRaw.length === 2 ? `20${yearRaw}` : yearRaw)
      : currentYear;
    const month = Number(monthRaw);
    const day = Number(dayRaw);
    return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  }

  return null;
}

function resolveDateSelection(text: string, options: AssistantDateOption[], occurredAt: Date) {
  const optionMatch = resolveOptionSelection(text, options);
  if (optionMatch) {
    return { kind: 'DATE' as const, date: (optionMatch as AssistantDateOption).date };
  }

  const normalized = normalizeComparableText(text);
  if (normalized === 'ver mas dias' || normalized === 'mas dias' || normalized === 'ver mas') {
    return { kind: 'MORE_DATES' as const };
  }

  if (/^\d+$/.test(normalized) && Number(normalized) === options.length + 1) {
    return { kind: 'MORE_DATES' as const };
  }

  const parsedDate = parseDateSelection(text, occurredAt);
  if (parsedDate) {
    return { kind: 'DATE' as const, date: parsedDate };
  }

  return { kind: 'INVALID' as const };
}

function isValidDateOnly(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false;
  }

  const candidate = new Date(`${value}T12:00:00.000Z`);
  return !Number.isNaN(candidate.getTime()) && getLocalDateString(candidate, DEFAULT_BUSINESS_TIME_ZONE) === value;
}

function isPastDateSelection(value: string, occurredAt: Date) {
  return value < getLocalDateString(occurredAt, DEFAULT_BUSINESS_TIME_ZONE);
}

function buildDatePrompt(params: { occurredAt: Date; options: AssistantDateOption[]; page: number; retryMessage?: string }) {
  const today = getLocalDateString(params.occurredAt, DEFAULT_BUSINESS_TIME_ZONE);
  const lines = [
    '¿Para qué fecha querés buscar horarios?',
    '',
  ];

  for (const [index, option] of params.options.entries()) {
    lines.push(`${index + 1}. ${option.label}`);
  }

  lines.push(
    `${params.options.length + 1}. Ver más días`,
    '',
    'También podés escribir hoy, mañana o una fecha como YYYY-MM-DD o DD/MM.',
    `Ejemplos: ${formatDatePromptExamples(today)}.`,
  );

  if (params.page > 0 && params.options[0]) {
    lines.push('', `Mostrando más opciones desde ${formatDateLabel(params.options[0].date)}.`);
  }

  if (params.retryMessage) {
    lines.push('', params.retryMessage);
  }

  return lines.join('\n');
}

function buildSlotOptions(slots: Array<{ horaInicio: string; horaFin: string; professionalId: string; professionalName: string; status: 'AVAILABLE' | 'UNAVAILABLE' }>, date: string) {
  return slots
    .filter((slot) => slot.status === 'AVAILABLE')
    .map((slot) => ({
      id: `${date}T${slot.horaInicio}`,
      label: `${slot.horaInicio} con ${slot.professionalName}`,
      startsAt: new Date(`${date}T${slot.horaInicio}:00.000Z`),
      endsAt: new Date(`${date}T${slot.horaFin}:00.000Z`),
      professionalId: slot.professionalId,
      professionalName: slot.professionalName,
    })) satisfies AssistantSlotOption[];
}

function buildSlotPrompt(params: { date: string; options: AssistantSlotOption[]; page: number; retryMessage?: string }) {
  const pageStart = Math.max(0, params.page) * SLOT_OPTION_PAGE_SIZE;
  const visibleOptions = params.options.slice(pageStart, pageStart + SLOT_OPTION_PAGE_SIZE);
  const lines = [`Estos son los próximos horarios para ${formatDateLabel(params.date)}:`, ''];

  for (const [index, option] of visibleOptions.entries()) {
    lines.push(`${index + 1}. ${option.label}`);
  }

  if (pageStart + SLOT_OPTION_PAGE_SIZE < params.options.length) {
    lines.push(`${visibleOptions.length + 1}. Ver más horarios`);
  }

  if (params.page > 0) {
    lines.push('', `Mostrando horarios ${pageStart + 1} a ${pageStart + visibleOptions.length} de ${params.options.length}.`);
  }

  if (params.retryMessage) {
    lines.push('', params.retryMessage);
  }

  return lines.join('\n');
}

function normalizeCustomerName(value: string | null | undefined) {
  return normalizeText(value).replace(/\s+/g, ' ');
}

function normalizeRequestPhone(value: string | null | undefined) {
  const normalized = normalizeText(value).replace(/\s+/g, '');
  if (!normalized || /[a-z]/i.test(normalized)) {
    return null;
  }

  return normalized.startsWith('+') ? normalized : `+${normalized}`;
}

function resolveWhatsAppIdentityType(params: { whatsappContactId: string | null; phoneNumber: string | null }) {
  if (params.phoneNumber) {
    return 'PHONE';
  }

  if (params.whatsappContactId) {
    return 'BSUID';
  }

  return 'UNKNOWN';
}

function hasUsableCustomerName(value: string | null | undefined) {
  const normalized = normalizeCustomerName(value);
  return normalized.length >= 3 && !/^\d+$/.test(normalized);
}

function buildCustomerNamePrompt(retryMessage?: string) {
  const lines = ['¿A nombre de quién dejamos la reserva?'];

  if (!retryMessage) {
    lines.push('', 'Escribí tu nombre y apellido para continuar.');
  }

  if (retryMessage) {
    lines.push('', retryMessage);
  }

  return lines.join('\n');
}

function buildCustomerNameConfirmationPrompt(customerName: string, retryMessage?: string) {
  const lines = [
    `¿Lo agendamos a nombre de ${normalizeCustomerName(customerName)}?`,
    '',
    '1. Sí, ese nombre',
    '2. Cambiar nombre',
    '3. Cancelar',
  ];

  if (retryMessage) {
    lines.push('', retryMessage);
  }

  return lines.join('\n');
}

function buildTimeLabelFromSlot(session: { selectedSlotStart: Date | null; metadataJson: Prisma.JsonValue | null }) {
  const metadata = getSessionMetadataRecord(session.metadataJson);
  if (typeof metadata.selectedSlotLabel === 'string') {
    return metadata.selectedSlotLabel.split(' con ')[0]?.trim() || null;
  }

  if (!session.selectedSlotStart) {
    return null;
  }

  return session.selectedSlotStart.toISOString().slice(11, 16);
}

function resolveConfirmationIntent(text: string): AssistantConfirmationIntent {
  const normalized = normalizeCommandText(text);

  if (!normalized) {
    return 'NONE';
  }

  if (['si', 'sí', 's', '1', 'confirmo', 'confirmar'].some((token) => normalized === token || normalized.includes(token))) {
    return 'CONFIRM';
  }

  if (['no', 'n', '2', 'cambiar', 'modificar'].some((token) => normalized === token || normalized.includes(token))) {
    return 'CHANGE';
  }

  if (['cancelar', '3', 'salir'].some((token) => normalized === token || normalized.includes(token))) {
    return 'CANCEL';
  }

  return 'NONE';
}

function buildConfirmationPrompt(params: {
  context: AssistantFlowContext;
  session: {
    customerName: string | null;
    selectedSucursalId: string | null;
    selectedServiceId: string | null;
    selectedProfessionalId: string | null;
    selectedSlotStart: Date | null;
    metadataJson: Prisma.JsonValue | null;
  };
  retryMessage?: string;
}) {
  const selectedBranchId = params.session.selectedSucursalId;
  const selectedServiceId = params.session.selectedServiceId;
  if (!selectedBranchId || !selectedServiceId || !params.session.selectedSlotStart) {
    throw new Error('La sesión no tiene suficientes datos para confirmar la solicitud.');
  }

  const branch = resolveBranchRequirement(params.context.landing, selectedBranchId);
  if (!branch) {
    throw new Error('La sucursal elegida ya no está disponible.');
  }

  const service = resolveServicesForLanding(params.context.landing, branch)
    .find((item) => item.serviceId === selectedServiceId && item.isPublicBookable);
  if (!service) {
    throw new Error('El servicio elegido ya no está disponible.');
  }

  const professionals = resolveProfessionalCandidates(params.context.landing, { branch, serviceId: selectedServiceId }).professionals;
  const professionalName = professionals
    .find((entry) => entry.serialized.professionalId === params.session.selectedProfessionalId)
    ?.serialized.displayName;

  const selectedDate = getSessionMetadataRecord(params.session.metadataJson).selectedDate;
  const timeLabel = buildTimeLabelFromSlot(params.session);
  if (typeof selectedDate !== 'string' || !selectedDate || !timeLabel) {
    throw new Error('La sesión no tiene un horario válido para confirmar la solicitud.');
  }

  const lines = [
    'Este es el resumen de tu solicitud:',
    '',
    `Sucursal: ${branch.nombre}`,
    `Servicio: ${service.name}`,
    `Profesional: ${professionalName ?? 'A confirmar'}`,
    `Fecha: ${formatDateLabel(selectedDate)}`,
    `Horario: ${timeLabel}`,
    `Nombre: ${normalizeCustomerName(params.session.customerName)}`,
    '',
    'Opciones:',
    '1. Confirmar',
    '2. Cambiar horario',
    '3. Cancelar',
  ];

  if (params.retryMessage) {
    lines.push('', params.retryMessage);
  }

  return lines.join('\n');
}

function buildRequestCreatedReply(params: {
  selectedDate: string;
  timeLabel: string;
  portalUrl?: string | null;
}) {
  const lines = [
    `Listo. Tu solicitud quedó registrada para ${formatDateLabel(params.selectedDate)} a las ${params.timeLabel}. Ya avisamos al salón y te van a responder por este WhatsApp.`,
  ];

  if (params.portalUrl) {
    lines.push('', 'Si querés verla o gestionarla online, usá este enlace:', params.portalUrl);
  }

  return lines.join('\n');
}

function buildBookingCreatedReply(params: {
  context: AssistantFlowContext;
  session: {
    selectedSucursalId: string | null;
    selectedServiceId: string | null;
    selectedProfessionalId: string | null;
    selectedSlotStart: Date | null;
    metadataJson: Prisma.JsonValue | null;
  };
  portalUrl?: string | null;
  alreadyConfirmed?: boolean;
}) {
  const selectedBranchId = params.session.selectedSucursalId;
  const selectedServiceId = params.session.selectedServiceId;
  if (!selectedBranchId || !selectedServiceId || !params.session.selectedSlotStart) {
    return params.alreadyConfirmed
      ? 'Tu turno ya quedó confirmado.'
      : 'Listo. Tu turno quedó confirmado.';
  }

  const branch = resolveBranchRequirement(params.context.landing, selectedBranchId);
  const service = branch
    ? resolveServicesForLanding(params.context.landing, branch).find((item) => item.serviceId === selectedServiceId && item.isPublicBookable)
    : null;
  const professionals = branch
    ? resolveProfessionalCandidates(params.context.landing, { branch, serviceId: selectedServiceId }).professionals
    : [];
  const professionalName = professionals
    .find((entry) => entry.serialized.professionalId === params.session.selectedProfessionalId)
    ?.serialized.displayName;
  const selectedDate = getSessionMetadataRecord(params.session.metadataJson).selectedDate;
  const timeLabel = buildTimeLabelFromSlot(params.session) ?? params.session.selectedSlotStart.toISOString().slice(11, 16);

  const lines = [
    params.alreadyConfirmed ? 'Tu turno ya quedó confirmado. Te dejo nuevamente el detalle:' : 'Listo, tu turno quedó confirmado.',
    '',
    `Servicio: ${service?.name ?? 'A confirmar'}`,
    `Profesional: ${professionalName ?? 'A confirmar'}`,
    `Fecha y hora: ${typeof selectedDate === 'string' && selectedDate ? `${formatDateLabel(selectedDate)} ${timeLabel}` : timeLabel}`,
    `Sucursal: ${branch?.nombre ?? 'A confirmar'}`,
  ];

  if (params.portalUrl) {
    lines.push('', 'Podés gestionar tu turno desde acá:', params.portalUrl);
  }

  return lines.join('\n');
}

function shouldAutoConfirmAssistantBooking(context: AssistantFlowContext) {
  return context.landing.bookingConfirmationMode === 'CALENDAR_AUTO';
}

function buildExistingFutureBookingReply(params: {
  booking: ExistingFutureBookingSummary;
  portalUrl: string | null;
}) {
  const startsAt = `${formatDateLabel(getLocalDateString(params.booking.startsAt, DEFAULT_BUSINESS_TIME_ZONE))} ${params.booking.startsAt.toISOString().slice(11, 16)}`;

  const lines = [
    `Hola${params.booking.customerName ? ` ${params.booking.customerName}` : ''}. ${params.booking.subjectLabel.replace(/:$/, '')} en ${params.booking.branchName}:`,
    '',
    `Fecha y hora: ${startsAt}`,
    `Servicio: ${params.booking.serviceName}`,
    `Profesional: ${params.booking.professionalName}`,
    `Sucursal: ${params.booking.branchName}`,
    '',
    '¿Qué querés hacer?',
    '',
    '1. Ver / gestionar online',
    '2. Cambiar turno',
    '3. Cancelar turno',
    '4. Sacar otro turno',
    '5. Hablar con el salón',
  ];

  if (params.portalUrl) {
    lines.push('', 'Si preferís, también podés abrir este enlace seguro:', params.portalUrl);
  }

  return lines.join('\n');
}

function buildExistingFutureBookingManageReply(portalUrl: string | null, action: 'MANAGE' | 'CHANGE' | 'CANCEL') {
  if (!portalUrl) {
    if (action === 'CHANGE') {
      return 'Encontré tu reserva futura, pero ahora no pude generar el enlace seguro para cambiarla online. Si querés, escribí humano y te derivamos con una persona del salón.';
    }

    if (action === 'CANCEL') {
      return 'Encontré tu reserva futura, pero ahora no pude generar el enlace seguro para cancelarla online. Si querés, escribí humano y te derivamos con una persona del salón.';
    }

    return 'Encontré tu reserva futura, pero ahora no pude generar el enlace seguro. Si querés, escribí humano y te derivamos con una persona del salón.';
  }

  if (action === 'CHANGE') {
    return [
      'Te dejo el enlace seguro para gestionar el cambio de tu turno:',
      portalUrl,
      'Desde ahí podés pedir el cambio sin perder la trazabilidad de esta reserva.',
    ].join('\n\n');
  }

  if (action === 'CANCEL') {
    return [
      'Te dejo el enlace seguro para cancelar tu turno o solicitud:',
      portalUrl,
      'Desde ahí podés confirmar la cancelación si sigue habilitada.',
    ].join('\n\n');
  }

  return [
    'Te dejo el enlace seguro para ver o gestionar tu turno:',
    portalUrl,
    'Desde ahí podés ver el detalle, pedir cambios o cancelar si está habilitado.',
  ].join('\n\n');
}

function buildExistingBookingCancelConfirmationPrompt() {
  return [
    '¿Seguro querés cancelar este turno?',
    '',
    '1. Sí, cancelar',
    '2. No, volver',
  ].join('\n');
}

function buildExistingBookingChangeDatePrompt(params: {
  booking: ExistingFutureBookingSummary;
  occurredAt: Date;
  options: AssistantDateOption[];
  page: number;
  retryMessage?: string;
}) {
  const startsAt = `${formatDateLabel(getLocalDateString(params.booking.startsAt, DEFAULT_BUSINESS_TIME_ZONE))} ${params.booking.startsAt.toISOString().slice(11, 16)}`;

  return [
    'Vamos a cambiar tu turno actual. Primero elegí el nuevo horario. El turno actual no se cancela hasta que confirmemos el nuevo.',
    '',
    `Sucursal: ${params.booking.branchName}`,
    `Fecha y hora: ${startsAt}`,
    `Servicio: ${params.booking.serviceName}`,
    `Profesional: ${params.booking.professionalName}`,
    '',
    buildDatePrompt({
      occurredAt: params.occurredAt,
      options: params.options,
      page: params.page,
      retryMessage: params.retryMessage,
    }),
  ].join('\n');
}

function buildExistingBookingChangeConfirmationPrompt(params: {
  booking: ExistingFutureBookingSummary;
  context: AssistantFlowContext;
  session: {
    selectedSucursalId: string | null;
    selectedServiceId: string | null;
    selectedProfessionalId: string | null;
    selectedSlotStart: Date | null;
    metadataJson: Prisma.JsonValue | null;
  };
  retryMessage?: string;
}) {
  const selectedBranchId = params.session.selectedSucursalId;
  const selectedServiceId = params.session.selectedServiceId;
  if (!selectedBranchId || !selectedServiceId || !params.session.selectedSlotStart) {
    throw new Error('La sesión no tiene suficientes datos para pedir el cambio.');
  }

  const branch = resolveBranchRequirement(params.context.landing, selectedBranchId);
  if (!branch) {
    throw new Error('La sucursal elegida ya no está disponible.');
  }

  const service = resolveServicesForLanding(params.context.landing, branch)
    .find((item) => item.serviceId === selectedServiceId && item.isPublicBookable);
  if (!service) {
    throw new Error('El servicio elegido ya no está disponible.');
  }

  const professionals = resolveProfessionalCandidates(params.context.landing, { branch, serviceId: selectedServiceId }).professionals;
  const professionalName = professionals
    .find((entry) => entry.serialized.professionalId === params.session.selectedProfessionalId)
    ?.serialized.displayName;

  const selectedDate = getSessionMetadataRecord(params.session.metadataJson).selectedDate;
  const timeLabel = buildTimeLabelFromSlot(params.session);
  if (typeof selectedDate !== 'string' || !selectedDate || !timeLabel) {
    throw new Error('La sesión no tiene un horario válido para pedir el cambio.');
  }

  const currentTime = `${formatDateLabel(getLocalDateString(params.booking.startsAt, DEFAULT_BUSINESS_TIME_ZONE))} ${params.booking.startsAt.toISOString().slice(11, 16)}`;
  const lines = [
    'Si confirmás, vamos a cancelar el turno anterior y crear este nuevo.',
    '',
    `Turno actual: ${currentTime}`,
    `Nuevo horario: ${formatDateLabel(selectedDate)} ${timeLabel}`,
    `Servicio: ${service.name}`,
    `Profesional: ${professionalName ?? 'A confirmar'}`,
    `Sucursal: ${branch.nombre}`,
    '',
    'Opciones:',
    '1. Confirmar cambio',
    '2. Elegir otro horario',
    '3. Cancelar operación',
  ];

  if (params.retryMessage) {
    lines.push('', params.retryMessage);
  }

  return lines.join('\n');
}

function buildExistingBookingChangeRecordedReply(params: {
  booking: ExistingFutureBookingSummary;
  selectedDate: string;
  timeLabel: string;
  autoConfirmed: boolean;
}) {
  const baseMessage = params.autoConfirmed
    ? `Listo. Reprogramamos tu turno para ${formatDateLabel(params.selectedDate)} ${params.timeLabel}.`
    : `Listo. Cancelamos el turno anterior y registramos la nueva solicitud para ${formatDateLabel(params.selectedDate)} ${params.timeLabel}.`;

  return [
    baseMessage,
    params.autoConfirmed
      ? 'Cancelamos el turno anterior y ya dejamos confirmado el nuevo horario.'
      : 'El nuevo horario queda pendiente de confirmación del salón y te van a responder por este WhatsApp.',
    'Te van a responder por este WhatsApp.',
  ].join('\n\n');
}

function buildExistingBookingCancelledReply() {
  return 'Listo. Cancelamos tu turno actual. Si querés sacar otro, escribí reservar.';
}

function appendAssistantObservation(existing: string | null | undefined, note: string) {
  const trimmedExisting = existing?.trim() ?? '';
  const trimmedNote = note.trim();

  if (!trimmedNote) {
    return trimmedExisting || null;
  }

  if (trimmedExisting.includes(trimmedNote)) {
    return trimmedExisting || null;
  }

  return trimmedExisting ? `${trimmedExisting}\n\n${trimmedNote}` : trimmedNote;
}

function buildExistingBookingSummaryFromMetadata(metadata: Record<string, Prisma.JsonValue>) {
  if (
    typeof metadata.existingBookingStartsAt !== 'string'
    || typeof metadata.existingBookingBranchName !== 'string'
    || typeof metadata.existingBookingServiceName !== 'string'
    || typeof metadata.existingBookingProfessionalName !== 'string'
    || typeof metadata.existingBookingSubjectLabel !== 'string'
  ) {
    return null;
  }

  return {
    id: typeof metadata.selectedExistingBookingId === 'string' ? metadata.selectedExistingBookingId : metadata.existingBookingRequestId as string ?? 'existing-booking',
    sourceId: typeof metadata.existingBookingSourceId === 'string'
      ? metadata.existingBookingSourceId
      : typeof metadata.selectedExistingBookingId === 'string'
        ? metadata.selectedExistingBookingId
        : typeof metadata.existingBookingRequestId === 'string'
          ? metadata.existingBookingRequestId
          : typeof metadata.existingBookingTurnoId === 'string'
            ? metadata.existingBookingTurnoId
            : 'existing-booking',
    type: metadata.existingBookingType === 'TURN' ? 'TURN' : 'PUBLIC_BOOKING_REQUEST',
    status: typeof metadata.existingBookingStatus === 'string'
      ? metadata.existingBookingStatus
      : typeof metadata.existingBookingTurnoId === 'string'
        ? 'CONFIRMADO'
        : 'PENDING',
    requestId: typeof metadata.existingBookingRequestId === 'string' ? metadata.existingBookingRequestId : null,
    turnoId: typeof metadata.existingBookingTurnoId === 'string' ? metadata.existingBookingTurnoId : null,
    startsAt: new Date(metadata.existingBookingStartsAt),
    endsAt: typeof metadata.existingBookingEndsAt === 'string'
      ? new Date(metadata.existingBookingEndsAt)
      : new Date(metadata.existingBookingStartsAt),
    branchName: metadata.existingBookingBranchName,
    serviceName: metadata.existingBookingServiceName,
    professionalName: metadata.existingBookingProfessionalName,
    customerName: typeof metadata.existingBookingCustomerName === 'string' ? metadata.existingBookingCustomerName : null,
    managementUrl: typeof metadata.existingBookingPortalUrl === 'string' ? metadata.existingBookingPortalUrl : null,
    managementRequestId: typeof metadata.existingBookingRequestId === 'string' ? metadata.existingBookingRequestId : null,
    subjectLabel: metadata.existingBookingSubjectLabel,
  } satisfies ExistingFutureBookingSummary;
}

async function hydrateExistingFutureBookingManagementUrl(barberiaId: string, booking: ExistingFutureBookingSummary) {
  if (!booking.managementRequestId) {
    return booking;
  }

  return {
    ...booking,
    managementUrl: await issuePortalUrlForPublicBookingRequest(barberiaId, booking.managementRequestId),
  } satisfies ExistingFutureBookingSummary;
}

async function requestExistingBookingChangeFromAssistant(params: {
  barberiaId: string;
  requestId: string;
  selectedDate: string;
  timeLabel: string;
  occurredAt: Date;
}) {
  const existingRequest = await prisma.publicBookingRequest.findFirst({
    where: {
      id: params.requestId,
      barberiaId: params.barberiaId,
      status: { in: [...ACTIVE_FUTURE_PUBLIC_BOOKING_REQUEST_STATUSES] },
      customerCancelledAt: null,
    },
    select: {
      id: true,
      status: true,
      approvedTurnoId: true,
      customerName: true,
      requestedStartsAt: true,
      barberiaId: true,
      barberia: { select: { cuentaId: true } },
    },
  });

  if (!existingRequest) {
    throw new Error('No encontré una reserva activa para registrar el cambio.');
  }

  const currentTime = `${formatDateLabel(getLocalDateString(existingRequest.requestedStartsAt, DEFAULT_BUSINESS_TIME_ZONE))} ${existingRequest.requestedStartsAt.toISOString().slice(11, 16)}`;
  const changeMessage = [
    'Pedido de reprogramación recibido por WhatsApp ACCOUNT.',
    `Turno actual: ${currentTime}.`,
    `Nuevo horario pedido: ${formatDateLabel(params.selectedDate)} ${params.timeLabel}.`,
  ].join('\n');

  await prisma.publicBookingRequest.update({
    where: { id: existingRequest.id },
    data: {
      status: existingRequest.approvedTurnoId ? existingRequest.status : 'PENDING',
      customerChangeRequestedAt: params.occurredAt,
      customerChangeRequestMessage: changeMessage,
      customerChangeRequestedDatePreference: params.selectedDate,
      customerChangeRequestedTimePreference: params.timeLabel,
    },
  });

  await createAppointmentRequestUpdatedNotifications(prisma, {
    barberiaId: existingRequest.barberiaId,
    cuentaId: existingRequest.barberia.cuentaId,
    requestId: existingRequest.id,
    title: 'Cliente pidió cambiar su turno',
    message: `${existingRequest.customerName} pidió por WhatsApp mover el turno de ${currentTime} a ${formatDateLabel(params.selectedDate)} ${params.timeLabel}.`,
  });

  await prisma.technicalAuditLog.create({
    data: {
      actorUserId: null,
      action: 'WHATSAPP_BOOKING_EXISTING_CHANGE_REQUESTED',
      entityType: 'PublicBookingRequest',
      entityId: existingRequest.id,
      metadataJson: {
        selectedDate: params.selectedDate,
        selectedTime: params.timeLabel,
        occurredAt: params.occurredAt.toISOString(),
      } satisfies Prisma.InputJsonValue,
    },
  });
}

async function loadExistingBookingActionTarget(params: {
  barberiaId: string;
  booking: ExistingFutureBookingSummary;
}) {
  const request = params.booking.requestId
    ? await prisma.publicBookingRequest.findFirst({
        where: {
          id: params.booking.requestId,
          barberiaId: params.barberiaId,
        },
        select: {
          id: true,
          status: true,
          customerName: true,
          customerId: true,
          customerPhone: true,
          customerEmail: true,
          sucursalId: true,
          serviceId: true,
          barberId: true,
          requestedStartsAt: true,
          requestedEndsAt: true,
          approvedTurnoId: true,
          barberia: { select: { cuentaId: true } },
        },
      })
    : null;

  const turnoId = request?.approvedTurnoId ?? params.booking.turnoId ?? null;
  const turno = turnoId
    ? await prisma.turno.findFirst({
        where: {
          id: turnoId,
          barberiaId: params.barberiaId,
        },
        select: {
          id: true,
          estado: true,
          estadoAtencion: true,
          estadoCobro: true,
          observaciones: true,
          movimientoCajaId: true,
          clienteId: true,
          sucursalId: true,
          servicioId: true,
          barberoId: true,
          fecha: true,
          horaInicio: true,
          horaFin: true,
        },
      })
    : null;

  return {
    request,
    turno,
    accountId: request?.barberia.cuentaId ?? null,
    requestId: request?.id ?? params.booking.requestId ?? null,
    turnoId: turno?.id ?? params.booking.turnoId ?? null,
    sucursalId: request?.sucursalId ?? turno?.sucursalId ?? null,
    serviceId: request?.serviceId ?? turno?.servicioId ?? null,
    professionalId: request?.barberId ?? turno?.barberoId ?? null,
    customerId: request?.customerId ?? turno?.clienteId ?? null,
  };
}

async function cancelExistingBookingAfterReplacement(params: {
  barberiaId: string;
  accountId: string | null;
  requestId: string | null;
  turnoId: string | null;
  requestedByUserId?: string | null;
  reason: string;
  replacementRequestId: string;
  replacementTurnoId: string | null;
  occurredAt: Date;
}) {
  await prisma.$transaction(async (tx) => {
    if (params.turnoId) {
      const currentTurno = await tx.turno.findFirst({
        where: {
          id: params.turnoId,
          barberiaId: params.barberiaId,
        },
        select: {
          id: true,
          estado: true,
          estadoAtencion: true,
          estadoCobro: true,
          observaciones: true,
          movimientoCajaId: true,
        },
      });

      if (currentTurno && currentTurno.estado !== 'CANCELADO') {
        await tx.turno.update({
          where: { id: currentTurno.id },
          data: {
            estado: 'CANCELADO',
            estadoAtencion: deriveAtencionEstado('CANCELADO', currentTurno.estadoAtencion),
            estadoCobro: deriveCobroEstado({
              estado: 'CANCELADO',
              current: currentTurno.estadoCobro,
              movimientoCajaId: currentTurno.movimientoCajaId,
            }),
            observaciones: appendAssistantObservation(currentTurno.observaciones, params.reason),
          },
        });

        await tx.technicalAuditLog.create({
          data: {
            actorUserId: params.requestedByUserId ?? null,
            action: 'WHATSAPP_BOOKING_EXISTING_TURNO_REPLACED',
            entityType: 'Turno',
            entityId: currentTurno.id,
            metadataJson: {
              replacementRequestId: params.replacementRequestId,
              replacementTurnoId: params.replacementTurnoId,
              occurredAt: params.occurredAt.toISOString(),
            } satisfies Prisma.InputJsonValue,
          },
        });
      }
    }

    if (params.requestId) {
      const currentRequest = await tx.publicBookingRequest.findFirst({
        where: {
          id: params.requestId,
          barberiaId: params.barberiaId,
        },
        select: {
          id: true,
          customerName: true,
          requestedStartsAt: true,
        },
      });

      if (currentRequest) {
        await tx.publicBookingRequest.update({
          where: { id: currentRequest.id },
          data: {
            status: 'CANCELLED',
            customerCancelledAt: params.occurredAt,
          },
        });

        await createAppointmentRequestUpdatedNotifications(tx, {
          barberiaId: params.barberiaId,
          cuentaId: params.accountId,
          requestId: currentRequest.id,
          title: 'Cliente reprogramó por WhatsApp',
          message: `${currentRequest.customerName} reprogramó por WhatsApp la reserva de ${formatDateLabel(getLocalDateString(currentRequest.requestedStartsAt, DEFAULT_BUSINESS_TIME_ZONE))} ${currentRequest.requestedStartsAt.toISOString().slice(11, 16)}.`,
        });

        await tx.technicalAuditLog.create({
          data: {
            actorUserId: params.requestedByUserId ?? null,
            action: 'WHATSAPP_BOOKING_EXISTING_REQUEST_REPLACED',
            entityType: 'PublicBookingRequest',
            entityId: currentRequest.id,
            metadataJson: {
              replacementRequestId: params.replacementRequestId,
              replacementTurnoId: params.replacementTurnoId,
              occurredAt: params.occurredAt.toISOString(),
            } satisfies Prisma.InputJsonValue,
          },
        });
      }
    }
  });
}

async function cancelExistingBookingDirectly(params: {
  barberiaId: string;
  accountId: string | null;
  booking: ExistingFutureBookingSummary;
  requestedByUserId?: string | null;
  occurredAt: Date;
}) {
  const target = await loadExistingBookingActionTarget({
    barberiaId: params.barberiaId,
    booking: params.booking,
  });

  await prisma.$transaction(async (tx) => {
    if (target.turnoId) {
      const currentTurno = await tx.turno.findFirst({
        where: {
          id: target.turnoId,
          barberiaId: params.barberiaId,
        },
        select: {
          id: true,
          estado: true,
          estadoAtencion: true,
          estadoCobro: true,
          observaciones: true,
          movimientoCajaId: true,
        },
      });

      if (currentTurno && currentTurno.estado !== 'CANCELADO') {
        await tx.turno.update({
          where: { id: currentTurno.id },
          data: {
            estado: 'CANCELADO',
            estadoAtencion: deriveAtencionEstado('CANCELADO', currentTurno.estadoAtencion),
            estadoCobro: deriveCobroEstado({
              estado: 'CANCELADO',
              current: currentTurno.estadoCobro,
              movimientoCajaId: currentTurno.movimientoCajaId,
            }),
            observaciones: appendAssistantObservation(currentTurno.observaciones, 'Cancelado por el cliente desde WhatsApp ACCOUNT.'),
          },
        });
      }
    }

    if (target.requestId) {
      await tx.publicBookingRequest.update({
        where: { id: target.requestId },
        data: {
          status: 'CANCELLED',
          customerCancelledAt: params.occurredAt,
        },
      });

      await createAppointmentRequestUpdatedNotifications(tx, {
        barberiaId: params.barberiaId,
        cuentaId: params.accountId,
        requestId: target.requestId,
        title: 'Cliente canceló por WhatsApp',
        message: `${params.booking.customerName ?? 'El cliente'} canceló por WhatsApp la reserva prevista para ${formatDateLabel(getLocalDateString(params.booking.startsAt, DEFAULT_BUSINESS_TIME_ZONE))} ${params.booking.startsAt.toISOString().slice(11, 16)}.`,
      });

      await tx.technicalAuditLog.create({
        data: {
          actorUserId: params.requestedByUserId ?? null,
          action: 'WHATSAPP_BOOKING_EXISTING_CANCELLED',
          entityType: 'PublicBookingRequest',
          entityId: target.requestId,
          metadataJson: {
            turnoId: target.turnoId,
            occurredAt: params.occurredAt.toISOString(),
          } satisfies Prisma.InputJsonValue,
        },
      });
    }
  });
}

async function recordBookingStartDecision(params: {
  sessionId: string;
  input: HandleAccountWhatsAppBookingAssistantInput;
  existingFutureBookingsCount: number;
  existingFutureRequestsCount: number;
  selectedExistingBookingId: string | null;
  action: 'SHOW_EXISTING_BOOKING_MENU' | 'START_NEW_BOOKING' | 'ASK_RESUME_ACTIVE_SESSION';
  bypassExistingBooking?: boolean;
}) {
  await prisma.technicalAuditLog.create({
    data: {
      action: 'WHATSAPP_BOOKING_START_DECISION',
      entityType: 'WhatsAppBookingSession',
      entityId: params.sessionId,
      metadataJson: {
        accountId: params.input.accountId,
        barberiaId: params.input.barberiaId,
        whatsappChannelId: params.input.whatsappChannelId,
        waId: params.input.waId,
        normalizedPhone: normalizePhone(params.input.phoneNumber),
        existingFutureBookingsCount: params.existingFutureBookingsCount,
        existingFutureRequestsCount: params.existingFutureRequestsCount,
        selectedExistingBookingId: params.selectedExistingBookingId,
        bypassExistingBooking: params.bypassExistingBooking ?? false,
        action: params.action,
      } satisfies Prisma.InputJsonValue,
    },
  });
}

async function presentExistingFutureBookingOffer(params: {
  session: WhatsAppBookingSession;
  input: HandleAccountWhatsAppBookingAssistantInput;
  bookingLookup: ExistingFutureBookingLookup;
}) {
  const selectedBooking = params.bookingLookup.selectedBooking;
  if (!selectedBooking) {
    return null;
  }

  const booking = await hydrateExistingFutureBookingManagementUrl(params.input.barberiaId, selectedBooking);
  const updatedSession = await updateSessionState(params.session.id, {
    lastInboundAt: params.input.occurredAt,
    metadataJson: mergeSessionMetadata(params.session, {
      existingBookingOfferActive: true,
      existingBookingRequestId: booking.requestId,
      existingBookingTurnoId: booking.turnoId,
      existingBookingPortalUrl: booking.managementUrl,
      existingBookingStartsAt: booking.startsAt.toISOString(),
      existingBookingEndsAt: booking.endsAt.toISOString(),
      existingBookingBranchName: booking.branchName,
      existingBookingServiceName: booking.serviceName,
      existingBookingProfessionalName: booking.professionalName,
      existingBookingCustomerName: booking.customerName,
      existingBookingSubjectLabel: booking.subjectLabel,
      existingBookingType: booking.type,
      existingBookingStatus: booking.status,
      existingBookingSourceId: booking.sourceId,
      selectedExistingBookingId: booking.id,
      existingFutureBookingsCount: params.bookingLookup.existingFutureBookingsCount,
      existingFutureRequestsCount: params.bookingLookup.existingFutureRequestsCount,
      resumePromptActive: false,
    }),
  });

  await recordBookingStartDecision({
    sessionId: params.session.id,
    input: params.input,
    existingFutureBookingsCount: params.bookingLookup.existingFutureBookingsCount,
    existingFutureRequestsCount: params.bookingLookup.existingFutureRequestsCount,
    selectedExistingBookingId: booking.id,
    action: 'SHOW_EXISTING_BOOKING_MENU',
  });

  return buildHandledResponse({
    sessionId: updatedSession.id,
    state: updatedSession.state,
    replyText: buildExistingFutureBookingReply({
      booking,
      portalUrl: booking.managementUrl,
    }),
    metadata: {
      action: 'EXISTING_BOOKING_FOUND',
      publicBookingRequestId: booking.requestId,
    },
  });
}

async function handleBookIntent(params: {
  session: WhatsAppBookingSession;
  input: HandleAccountWhatsAppBookingAssistantInput;
  context: AssistantFlowContext;
  allowExistingBookingBypass?: boolean;
}) {
  let effectiveSession = params.session;

  if (effectiveSession.state === WhatsAppBookingSessionState.EXPIRED) {
    effectiveSession = await updateSessionState(effectiveSession.id, {
      state: WhatsAppBookingSessionState.STARTED,
      selectedSucursalId: null,
      selectedServiceId: null,
      selectedProfessionalId: null,
      selectedAnyProfessional: false,
      selectedSlotStart: null,
      selectedSlotEnd: null,
      createdPublicBookingRequestId: null,
      createdTurnoId: null,
      lastInboundAt: params.input.occurredAt,
      metadataJson: mergeSessionMetadata(effectiveSession, {
        resumePromptActive: false,
        existingBookingOfferActive: false,
        slotSelectionStage: null,
        selectedSlotLabel: null,
        confirmationStage: null,
      }),
    });
  }

  const existingFutureBooking = await findExistingFutureBooking({
    barberiaId: params.input.barberiaId,
    accountId: params.input.accountId,
    occurredAt: params.input.occurredAt,
    threadId: params.input.threadId,
    whatsappChannelId: params.input.whatsappChannelId,
    whatsappContactId: params.input.whatsappContactId,
    waId: params.input.waId,
    phoneNumber: params.input.phoneNumber,
  });

  if (existingFutureBooking.selectedBooking && !params.allowExistingBookingBypass) {
    const response = await presentExistingFutureBookingOffer({
      session: effectiveSession,
      input: params.input,
      bookingLookup: existingFutureBooking,
    });

    if (response) {
      return response;
    }
  }

  if (isResumableIncompleteBookingSession(effectiveSession.state)) {
    const updatedSession = await updateSessionState(effectiveSession.id, {
      lastInboundAt: params.input.occurredAt,
      metadataJson: mergeSessionMetadata(effectiveSession, {
        existingBookingOfferActive: false,
        resumePromptActive: true,
      }),
    });

    await recordBookingStartDecision({
      sessionId: updatedSession.id,
      input: params.input,
      existingFutureBookingsCount: existingFutureBooking.existingFutureBookingsCount,
      existingFutureRequestsCount: existingFutureBooking.existingFutureRequestsCount,
      selectedExistingBookingId: existingFutureBooking.selectedBooking?.id ?? null,
      action: 'ASK_RESUME_ACTIVE_SESSION',
      bypassExistingBooking: params.allowExistingBookingBypass ?? false,
    });

    return buildHandledResponse({
      sessionId: updatedSession.id,
      state: updatedSession.state,
      replyText: buildResumeBookingPrompt(),
      metadata: { action: 'ASK_RESUME_ACTIVE_SESSION' },
    });
  }

  await recordBookingStartDecision({
    sessionId: effectiveSession.id,
    input: params.input,
    existingFutureBookingsCount: existingFutureBooking.existingFutureBookingsCount,
    existingFutureRequestsCount: existingFutureBooking.existingFutureRequestsCount,
    selectedExistingBookingId: existingFutureBooking.selectedBooking?.id ?? null,
    action: 'START_NEW_BOOKING',
    bypassExistingBooking: params.allowExistingBookingBypass ?? false,
  });

  return startBookingFlow({ sessionId: effectiveSession.id, occurredAt: params.input.occurredAt, context: params.context });
}

function resolveExistingBookingPromptIntent(text: string) {
  const normalized = normalizeCommandText(text);

  if (!normalized) {
    return 'NONE' as const;
  }

  if (normalized === '1' || normalized.includes('gestionar') || normalized.includes('online')) {
    return 'MANAGE' as const;
  }

  if (normalized === '2' || normalized.includes('cambiar')) {
    return 'CHANGE' as const;
  }

  if (normalized === '3' || normalized.includes('cancelar')) {
    return 'CANCEL' as const;
  }

  if (normalized === '4' || normalized.includes('reservar otro') || normalized.includes('otro turno')) {
    return 'BOOK' as const;
  }

  if (normalized === '5' || normalized.includes('hablar con el salon') || normalized.includes('hablar con el salón')) {
    return 'HANDOFF' as const;
  }

  if (normalized.includes('humano') || normalized.includes('persona')) {
    return 'HANDOFF' as const;
  }

  return 'NONE' as const;
}

function buildPhoneIdentityVariants(phoneNumber: string | null) {
  const raw = normalizeText(phoneNumber);
  const digits = normalizePhone(raw);
  const normalizedRequestPhone = normalizeRequestPhone(phoneNumber);
  const normalizedInternational = normalizeInternationalPhone(raw);
  const normalizedWhatsapp = normalizeWhatsappPhone(normalizedInternational ?? normalizedRequestPhone ?? raw);
  const values = new Set<string>();

  for (const value of [raw, digits, normalizedRequestPhone, normalizedInternational, normalizedWhatsapp]) {
    if (value) {
      values.add(value);
    }
  }

  if (digits) {
    values.add(`+${digits}`);
    if (digits.startsWith('54') && !digits.startsWith('549')) {
      values.add(`549${digits.slice(2)}`);
      values.add(`+549${digits.slice(2)}`);
    }
    if (digits.startsWith('549')) {
      values.add(`54${digits.slice(3)}`);
      values.add(`+54${digits.slice(3)}`);
    }
  }

  return [...values];
}

async function issuePortalUrlForPublicBookingRequest(barberiaId: string, publicBookingRequestId: string) {
  const issued = await prisma.$transaction((tx) => issuePublicBookingCustomerPortalToken(tx, {
    barberiaId,
    publicBookingRequestId,
  }));

  return issued.portalUrl;
}

function buildTurnoStartsAt(turno: { fecha: Date; horaInicio: string }) {
  return new Date(`${turno.fecha.toISOString().slice(0, 10)}T${turno.horaInicio}:00.000Z`);
}

function buildTurnoEndsAt(turno: { fecha: Date; horaFin: string }) {
  return new Date(`${turno.fecha.toISOString().slice(0, 10)}T${turno.horaFin}:00.000Z`);
}

async function findExistingFutureBooking(params: {
  barberiaId: string;
  accountId: string;
  occurredAt: Date;
  threadId: string;
  whatsappChannelId: string;
  whatsappContactId: string | null;
  waId: string | null;
  phoneNumber: string | null;
}) : Promise<ExistingFutureBookingLookup> {
  const phoneVariants = buildPhoneIdentityVariants(params.phoneNumber);
  const normalizedPhoneVariants = phoneVariants
    .map((value) => normalizePhone(value))
    .filter((value): value is string => Boolean(value));
  const identityFilters: Prisma.PublicBookingRequestWhereInput[] = [];
  const turnoIdentityFilters: Prisma.TurnoWhereInput[] = [];

  const thread = await prisma.conversationThread.findUnique({
    where: { id: params.threadId },
    select: {
      participantPhone: true,
      participantNormalizedPhone: true,
      externalContactId: true,
    },
  });

  const externalIds = Array.from(new Set([
    params.whatsappContactId,
    params.waId,
    thread?.externalContactId ?? null,
  ].filter((value): value is string => Boolean(value))));
  const participantPhones = Array.from(new Set([
    ...phoneVariants,
    thread?.participantPhone ?? null,
    thread?.participantNormalizedPhone ?? null,
  ].filter((value): value is string => Boolean(value))));
  const participantDigits = Array.from(new Set([
    ...normalizedPhoneVariants,
    normalizePhone(thread?.participantPhone ?? null),
    normalizePhone(thread?.participantNormalizedPhone ?? null),
  ].filter((value): value is string => Boolean(value))));

  if (externalIds.length > 0) {
    identityFilters.push({ whatsappContactId: { in: externalIds } });
    identityFilters.push({ whatsappWaId: { in: externalIds } });
    turnoIdentityFilters.push({ approvedPublicBookingRequest: { is: { whatsappContactId: { in: externalIds } } } });
    turnoIdentityFilters.push({ approvedPublicBookingRequest: { is: { whatsappWaId: { in: externalIds } } } });
  }

  if (participantDigits.length > 0 || participantPhones.length > 0) {
    if (participantDigits.length > 0) {
      identityFilters.push({ contactPhoneNormalized: { in: participantDigits } });
    }
    if (participantPhones.length > 0) {
      identityFilters.push({ customerPhone: { in: participantPhones } });
    }
    identityFilters.push({
      customer: {
        is: {
          OR: [
            ...(participantPhones.length > 0 ? [{ telefono: { in: participantPhones } }] : []),
            ...(participantDigits.length > 0 ? [{ normalizedPhone: { in: participantDigits } }] : []),
          ],
        },
      },
    });
    turnoIdentityFilters.push({
      cliente: {
        OR: [
          ...(participantPhones.length > 0 ? [{ telefono: { in: participantPhones } }] : []),
          ...(participantDigits.length > 0 ? [{ normalizedPhone: { in: participantDigits } }] : []),
        ],
      },
    });
  }

  if (identityFilters.length === 0 && turnoIdentityFilters.length === 0) {
    return {
      selectedBooking: null,
      existingFutureBookingsCount: 0,
      existingFutureRequestsCount: 0,
    };
  }

  const requests = await prisma.publicBookingRequest.findMany({
    where: {
      barberiaId: params.barberiaId,
      status: { in: [...ACTIVE_FUTURE_PUBLIC_BOOKING_REQUEST_STATUSES] },
      customerCancelledAt: null,
      requestedStartsAt: { gte: params.occurredAt },
      OR: identityFilters,
    },
    include: {
      sucursal: { select: { id: true, nombre: true } },
      service: { select: { id: true, nombre: true } },
      barber: { select: { id: true, nombre: true, apellido: true } },
      approvedTurno: { select: { id: true, fecha: true, horaInicio: true, estado: true, estadoAtencion: true } },
    },
    orderBy: [{ requestedStartsAt: 'asc' }, { createdAt: 'asc' }],
  });

  const linkedTurnoIds = requests
    .map((request) => request.approvedTurnoId)
    .filter((value): value is string => Boolean(value));

  const turnos = await prisma.turno.findMany({
    where: {
      barberiaId: params.barberiaId,
      estado: { notIn: ['CANCELADO', 'NO_ASISTIO'] },
      fecha: { gte: new Date(params.occurredAt.toISOString().slice(0, 10) + 'T00:00:00.000Z') },
      OR: turnoIdentityFilters,
    },
    include: {
      sucursal: { select: { id: true, nombre: true } },
      servicio: { select: { id: true, nombre: true } },
      barbero: { select: { id: true, nombre: true, apellido: true } },
      approvedPublicBookingRequest: {
        select: {
          id: true,
          whatsappThreadId: true,
        },
      },
    },
    orderBy: [{ fecha: 'asc' }, { horaInicio: 'asc' }],
  });

  const futureTurnos = turnos.filter((turno) => buildTurnoStartsAt(turno).getTime() >= params.occurredAt.getTime());
  const requestSummaries = requests.map((request) => ({
    id: request.id,
    sourceId: request.id,
    type: 'PUBLIC_BOOKING_REQUEST' as const,
    status: request.status,
    requestId: request.id,
    turnoId: request.approvedTurnoId,
    startsAt: request.requestedStartsAt,
    endsAt: request.requestedEndsAt,
    branchName: request.sucursal.nombre,
    serviceName: request.service.nombre,
    professionalName: request.barber ? `${request.barber.nombre} ${request.barber.apellido}`.trim() : 'A confirmar',
    customerName: request.customerName,
    managementUrl: null,
    managementRequestId: request.id,
    subjectLabel: request.approvedTurnoId ? 'Veo que ya tenés una reserva próxima:' : 'Veo que ya tenés una solicitud próxima:',
  }));
  const turnoSummaries = futureTurnos.map((turno) => ({
    id: turno.id,
    sourceId: turno.id,
    type: 'TURN' as const,
    status: turno.estado,
    requestId: turno.approvedPublicBookingRequest?.id ?? null,
    turnoId: turno.id,
    startsAt: buildTurnoStartsAt(turno),
    endsAt: buildTurnoEndsAt(turno),
    branchName: turno.sucursal.nombre,
    serviceName: turno.servicio.nombre,
    professionalName: `${turno.barbero.nombre} ${turno.barbero.apellido}`.trim(),
    customerName: null,
    managementUrl: null,
    managementRequestId: turno.approvedPublicBookingRequest?.id ?? null,
    subjectLabel: 'Veo que ya tenés una reserva próxima:',
  }));

  const selectedBooking = turnoSummaries[0] ?? requestSummaries[0] ?? null;

  return {
    selectedBooking,
    existingFutureBookingsCount: futureTurnos.length,
    existingFutureRequestsCount: requests.length,
  };
}

function parseStoredDateOptions(value: Prisma.JsonValue | null | undefined) {
  if (!Array.isArray(value)) {
    return [] as AssistantDateOption[];
  }

  const parsedOptions: AssistantDateOption[] = [];

  for (const entry of value) {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
      continue;
    }

    const option = entry as Record<string, unknown>;
    if (typeof option.id !== 'string' || typeof option.label !== 'string' || typeof option.date !== 'string') {
      continue;
    }

    parsedOptions.push({
      id: option.id,
      label: option.label,
      date: option.date,
      aliases: Array.isArray(option.aliases)
        ? option.aliases.filter((alias): alias is string => typeof alias === 'string')
        : [],
    });
  }

  return parsedOptions;
}

function parseStoredSlotOptions(value: Prisma.JsonValue | null | undefined) {
  if (!Array.isArray(value)) {
    return [] as AssistantSlotOption[];
  }

  const parsedOptions: AssistantSlotOption[] = [];

  for (const entry of value) {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
      continue;
    }

    const slot = entry as Record<string, unknown>;
    if (
      typeof slot.id !== 'string'
      || typeof slot.label !== 'string'
      || typeof slot.startsAt !== 'string'
      || typeof slot.endsAt !== 'string'
      || typeof slot.professionalId !== 'string'
      || typeof slot.professionalName !== 'string'
    ) {
      continue;
    }

    parsedOptions.push({
      id: slot.id,
      label: slot.label,
      startsAt: new Date(slot.startsAt),
      endsAt: new Date(slot.endsAt),
      professionalId: slot.professionalId,
      professionalName: slot.professionalName,
    });
  }

  return parsedOptions;
}

function getSessionMetadataRecord(value: Prisma.JsonValue | null | undefined) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return {} as Record<string, Prisma.JsonValue>;
  }

  return value as Record<string, Prisma.JsonValue>;
}

function mergeSessionMetadata(session: { metadataJson: Prisma.JsonValue | null }, patch: Record<string, Prisma.JsonValue | null>) {
  return {
    ...getSessionMetadataRecord(session.metadataJson),
    ...patch,
  } as Prisma.InputJsonValue;
}

async function recordBookingSessionObservability(params: {
  sessionId: string;
  previousState: WhatsAppBookingSessionState;
  nextState: WhatsAppBookingSessionState;
  expired: boolean;
  expirationReason: SessionExpirationReason | null;
  selectedSlotWasStillAvailable: boolean | null;
  abandonedBeforeConfirmation: boolean;
  metadata?: Record<string, unknown>;
}) {
  await prisma.technicalAuditLog.create({
    data: {
      action: 'WHATSAPP_BOOKING_SESSION_TRANSITION',
      entityType: 'WhatsAppBookingSession',
      entityId: params.sessionId,
      metadataJson: {
        sessionId: params.sessionId,
        previousState: params.previousState,
        nextState: params.nextState,
        expired: params.expired,
        expirationReason: params.expirationReason,
        selectedSlotWasStillAvailable: params.selectedSlotWasStillAvailable,
        abandonedBeforeConfirmation: params.abandonedBeforeConfirmation,
        ...(params.metadata ?? {}),
      } satisfies Prisma.InputJsonValue,
    },
  });
}

function extractDateUpdateValue(value: unknown, fallback: Date | null) {
  if (value === null) {
    return null;
  }

  if (value instanceof Date) {
    return value;
  }

  if (value && typeof value === 'object' && 'set' in (value as Record<string, unknown>)) {
    const setValue = (value as { set?: unknown }).set;
    return setValue instanceof Date ? setValue : setValue === null ? null : fallback;
  }

  return fallback;
}

function extractStateUpdateValue(value: unknown, fallback: WhatsAppBookingSessionState) {
  if (typeof value === 'string') {
    return value as WhatsAppBookingSessionState;
  }

  if (value && typeof value === 'object' && 'set' in (value as Record<string, unknown>)) {
    const setValue = (value as { set?: unknown }).set;
    return typeof setValue === 'string' ? setValue as WhatsAppBookingSessionState : fallback;
  }

  return fallback;
}

async function expireBookingSession(session: WhatsAppBookingSession, occurredAt: Date) {
  const expirationReason = resolveSessionExpirationReason(session);
  const updatedSession = await prisma.whatsAppBookingSession.update({
    where: { id: session.id },
    data: {
      state: WhatsAppBookingSessionState.EXPIRED,
      lastInboundAt: occurredAt,
      expiresAt: null,
      metadataJson: mergeSessionMetadata(session, {
        resumePromptActive: false,
        slotSelectionStage: null,
        confirmationStage: null,
        lastExpiredAt: occurredAt.toISOString(),
        expirationReason,
      }),
    },
  });

  await recordBookingSessionObservability({
    sessionId: session.id,
    previousState: session.state,
    nextState: updatedSession.state,
    expired: true,
    expirationReason,
    selectedSlotWasStillAvailable: null,
    abandonedBeforeConfirmation: !isCompletedBookingSessionState(session.state),
    metadata: {
      expiredAt: occurredAt.toISOString(),
    },
  });

  return updatedSession;
}

function buildPromptForActiveSession(params: {
  context: AssistantFlowContext;
  session: WhatsAppBookingSession;
  occurredAt: Date;
}) {
  const sessionMetadata = getSessionMetadataRecord(params.session.metadataJson);

  if (params.session.state === WhatsAppBookingSessionState.ASKING_BRANCH) {
    return buildBranchPrompt(params.context).replyText;
  }

  if (params.session.state === WhatsAppBookingSessionState.ASKING_SERVICE) {
    const branchId = params.session.selectedSucursalId ?? resolveBranchRequirement(params.context.landing, null)?.id ?? null;
    if (!branchId) {
      return null;
    }

    return buildServicePrompt(params.context, branchId).replyText;
  }

  if (params.session.state === WhatsAppBookingSessionState.ASKING_PROFESSIONAL) {
    if (!params.session.selectedSucursalId || !params.session.selectedServiceId) {
      return null;
    }

    return buildProfessionalPrompt(params.context, params.session.selectedSucursalId, params.session.selectedServiceId).replyText;
  }

  if (params.session.state === WhatsAppBookingSessionState.ASKING_SLOT || params.session.state === WhatsAppBookingSessionState.READY_FOR_SLOT_SELECTION) {
    const slotSelectionStage = typeof sessionMetadata.slotSelectionStage === 'string' ? sessionMetadata.slotSelectionStage : 'ASKING_DATE';
    if (slotSelectionStage === 'ASKING_DATE') {
      const page = typeof sessionMetadata.dateSelectionPage === 'number' ? sessionMetadata.dateSelectionPage : 0;
      const options = parseStoredDateOptions(sessionMetadata.dateOptions as Prisma.JsonValue | null | undefined);
      return buildDatePrompt({
        occurredAt: params.occurredAt,
        options: options.length > 0 ? options : buildDateOptions(params.occurredAt, page),
        page,
      });
    }

    const slotOptions = parseStoredSlotOptions(sessionMetadata.slotOptions as Prisma.JsonValue | null | undefined);
    if (slotOptions.length === 0 || typeof sessionMetadata.selectedDate !== 'string') {
      return null;
    }

    const page = typeof sessionMetadata.slotPage === 'number' ? sessionMetadata.slotPage : 0;
    return buildSlotPrompt({
      date: sessionMetadata.selectedDate,
      options: slotOptions,
      page,
    });
  }

  if (params.session.state === WhatsAppBookingSessionState.ASKING_CONFIRMATION) {
    if (sessionMetadata.existingBookingActionMode === 'CHANGE') {
      const existingBookingSummary = buildExistingBookingSummaryFromMetadata(sessionMetadata);
      if (!existingBookingSummary) {
        return null;
      }

      return buildExistingBookingChangeConfirmationPrompt({
        booking: existingBookingSummary,
        context: params.context,
        session: params.session,
      });
    }

    const confirmationStage = typeof sessionMetadata.confirmationStage === 'string'
      ? sessionMetadata.confirmationStage
      : hasUsableCustomerName(params.session.customerName)
        ? 'ASKING_NAME_CONFIRMATION'
        : 'ASKING_NAME';

    if (confirmationStage === 'ASKING_NAME_CONFIRMATION') {
      return buildCustomerNameConfirmationPrompt(params.session.customerName ?? '');
    }

    if (confirmationStage === 'ASKING_NAME') {
      return buildCustomerNamePrompt();
    }

    return buildConfirmationPrompt({
      context: params.context,
      session: params.session,
    });
  }

  return null;
}

async function revalidateSelectedSlot(params: {
  context: AssistantFlowContext;
  session: WhatsAppBookingSession;
}) {
  const metadata = getSessionMetadataRecord(params.session.metadataJson);
  const selectedDate = typeof metadata.selectedDate === 'string'
    ? metadata.selectedDate
    : params.session.selectedSlotStart?.toISOString().slice(0, 10)
      ?? null;

  if (!selectedDate || !params.session.selectedSlotStart) {
    return { stillAvailable: false, selectedDate: selectedDate ?? null } as const;
  }

  const availability = await buildAvailabilityForSession({
    context: params.context,
    session: params.session,
    date: selectedDate,
  });
  const slotOptions = buildSlotOptions(availability.slots, selectedDate);

  return {
    stillAvailable: slotOptions.some((slot) => slot.startsAt.getTime() === params.session.selectedSlotStart?.getTime()
      && slot.professionalId === params.session.selectedProfessionalId),
    selectedDate,
  } as const;
}

async function buildAvailabilityForSession(params: {
  context: AssistantFlowContext;
  session: { selectedSucursalId: string | null; selectedServiceId: string | null; selectedProfessionalId: string | null; selectedAnyProfessional: boolean; metadataJson: Prisma.JsonValue | null };
  date: string;
}) {
  if (!params.session.selectedSucursalId || !params.session.selectedServiceId) {
    throw new Error('La sesión no tiene sucursal y servicio seleccionados.');
  }

  return getPublicAvailability({
    landing: params.context.landing,
    date: params.date,
    serviceId: params.session.selectedServiceId,
    sucursalId: params.session.selectedSucursalId,
    barberId: params.session.selectedAnyProfessional ? null : params.session.selectedProfessionalId,
    anyBarber: params.session.selectedAnyProfessional,
  });
}

async function resetToSlotSelection(params: {
  session: {
    id: string;
    selectedSucursalId: string | null;
    selectedServiceId: string | null;
    selectedProfessionalId: string | null;
    selectedAnyProfessional: boolean;
    metadataJson: Prisma.JsonValue | null;
  };
  context: AssistantFlowContext;
  occurredAt: Date;
  sameDateRetryMessage: string;
  unavailableDateRetryMessage?: string;
}) {
  const sessionMetadata = getSessionMetadataRecord(params.session.metadataJson);
  const selectedDate = typeof sessionMetadata.selectedDate === 'string' ? sessionMetadata.selectedDate : null;

  if (selectedDate && isValidDateOnly(selectedDate) && !isPastDateSelection(selectedDate, params.occurredAt)) {
    try {
      const availability = await buildAvailabilityForSession({
        context: params.context,
        session: params.session,
        date: selectedDate,
      });
      const slotOptions = buildSlotOptions(availability.slots, selectedDate);
      if (slotOptions.length > 0) {
        const updatedSession = await updateSessionState(params.session.id, {
          state: WhatsAppBookingSessionState.ASKING_SLOT,
          selectedSlotStart: null,
          selectedSlotEnd: null,
          lastInboundAt: params.occurredAt,
          metadataJson: mergeSessionMetadata(params.session, {
            slotSelectionStage: 'ASKING_SLOT',
            selectedDate,
            slotPage: 0,
            slotOptions: slotOptions.map((slot) => ({
              id: slot.id,
              label: slot.label,
              startsAt: slot.startsAt.toISOString(),
              endsAt: slot.endsAt.toISOString(),
              professionalId: slot.professionalId,
              professionalName: slot.professionalName,
            })) as unknown as Prisma.JsonValue,
            selectedSlotLabel: null,
            confirmationStage: null,
          }),
        });

        return buildHandledResponse({
          sessionId: updatedSession.id,
          state: updatedSession.state,
          replyText: buildSlotPrompt({ date: selectedDate, options: slotOptions, page: 0, retryMessage: params.sameDateRetryMessage }),
          metadata: { action: 'ASK_SLOT', selectedDate },
        });
      }
    } catch {
      // If availability lookup fails here, fall through to re-asking the date.
    }
  }

  const updatedSession = await updateSessionState(params.session.id, {
    state: WhatsAppBookingSessionState.ASKING_SLOT,
    selectedSlotStart: null,
    selectedSlotEnd: null,
    lastInboundAt: params.occurredAt,
    metadataJson: mergeSessionMetadata(params.session, {
      slotSelectionStage: 'ASKING_DATE',
      selectedDate: null,
      dateSelectionPage: 0,
      dateOptions: null,
      slotPage: 0,
      slotOptions: null,
      selectedSlotLabel: null,
      confirmationStage: null,
    }),
  });

  return buildHandledResponse({
    sessionId: updatedSession.id,
    state: updatedSession.state,
    replyText: buildDatePrompt({
      occurredAt: params.occurredAt,
      options: buildDateOptions(params.occurredAt, 0),
      page: 0,
      retryMessage: params.unavailableDateRetryMessage ?? 'Elegí otra fecha para seguir.',
    }),
    metadata: { action: 'ASK_SLOT_DATE' },
  });
}

async function createPendingRequestFromAssistantSession(params: {
  context: AssistantFlowContext;
  session: {
    id: string;
    threadId: string;
    customerWaId: string | null;
    customerPhone: string | null;
    customerName: string | null;
    selectedSucursalId: string | null;
    selectedServiceId: string | null;
    selectedProfessionalId: string | null;
    selectedAnyProfessional: boolean;
    selectedSlotStart: Date | null;
    metadataJson: Prisma.JsonValue | null;
  };
  input: HandleAccountWhatsAppBookingAssistantInput;
  messageOverride?: string | null;
}) {
  if (!params.session.selectedSucursalId || !params.session.selectedServiceId || !params.session.selectedSlotStart || !params.session.customerName) {
    throw new Error('La sesión no tiene suficientes datos para generar la solicitud.');
  }

  const normalizedCustomerName = normalizeCustomerName(params.session.customerName);
  const normalizedDisplayName = normalizeCustomerName(params.input.displayName);
  const contactNote = normalizedDisplayName && normalizedDisplayName !== normalizedCustomerName
    ? `Contacto WhatsApp: ${normalizedDisplayName}. Cliente confirmado para la reserva: ${normalizedCustomerName}.`
    : null;

  const result = await createPublicBookingRequest({
    landing: params.context.landing,
    sucursalId: params.session.selectedSucursalId,
    serviceId: params.session.selectedServiceId,
    barberId: params.session.selectedAnyProfessional ? null : params.session.selectedProfessionalId,
    requestedStartsAt: params.session.selectedSlotStart,
    customerName: normalizedCustomerName,
    customerPhone: normalizeRequestPhone(params.session.customerPhone),
    customerEmail: null,
    message: [
      params.messageOverride?.trim() || 'Solicitud generada desde el asistente de reservas por WhatsApp ACCOUNT.',
      contactNote,
    ].filter((value): value is string => Boolean(value)).join('\n'),
    acceptsTransactionalNotifications: true,
    acceptsMarketingNotifications: false,
    preferredChannel: 'WHATSAPP',
    anyBarber: params.session.selectedAnyProfessional,
    whatsappConversationContext: {
      threadId: params.session.threadId,
      whatsappContactId: params.input.whatsappContactId ?? params.session.customerWaId,
      waId: params.session.customerWaId ?? params.input.waId,
      occurredAt: params.input.occurredAt,
      confirmedAt: params.input.occurredAt,
    },
  });

  return result;
}

function buildNumberedPrompt(question: string, options: AssistantOption[], retryMessage?: string) {
  const lines = [question, ''];

  for (const [index, option] of options.entries()) {
    lines.push(`${index + 1}. ${option.label}`);
  }

  if (retryMessage) {
    lines.push('', retryMessage);
  }

  return lines.join('\n');
}

function resolveOptionSelection(text: string, options: AssistantOption[]) {
  const normalized = normalizeComparableText(text);
  if (!normalized) {
    return null;
  }

  if (/^\d+$/.test(normalized)) {
    const index = Number(normalized);
    if (index >= 1 && index <= options.length) {
      return options[index - 1] ?? null;
    }
  }

  const exact = options.find((option) => {
    const values = [option.label, ...(option.aliases ?? [])].map(normalizeComparableText);
    return values.some((value) => value === normalized);
  });
  if (exact) {
    return exact;
  }

  const matches = options.filter((option) => {
    const values = [option.label, ...(option.aliases ?? [])].map(normalizeComparableText);
    return values.some((value) => value.includes(normalized) || normalized.includes(value));
  });

  return matches.length === 1 ? matches[0] : null;
}

async function loadAssistantMenuContext(barberiaId: string) {
  const barberia = await prisma.barberia.findUnique({
    where: { id: barberiaId },
    select: {
      nombre: true,
      cuenta: {
        select: {
          businessName: true,
        },
      },
    },
  });

  if (!barberia) {
    return {
      businessName: 'tu salón',
      publicBusinessName: 'tu salón',
      assistantBusinessName: 'tu salón',
      businessLabel: 'salón',
    } satisfies AssistantMenuContext;
  }

  const publicBusinessName = barberia.nombre?.trim()
    || barberia.cuenta?.businessName?.trim()
    || 'tu salón';
  const assistantBusinessName = barberia.cuenta?.businessName?.trim()
    || barberia.nombre?.trim()
    || 'tu salón';

  return {
    businessName: assistantBusinessName,
    publicBusinessName,
    assistantBusinessName,
    businessLabel: 'salón',
  } satisfies AssistantMenuContext;
}

async function loadAssistantFlowContext(barberiaId: string) {
  const landingConfig = await prisma.landingConfig.findUnique({
    where: { barberiaId },
    select: {
      slug: true,
      title: true,
      whatsappAssistantEnabled: true,
      bookingEnabled: true,
      bookingWhatsappDestination: true,
      barberia: {
        select: {
          nombre: true,
          cuenta: {
            select: {
              businessName: true,
            },
          },
        },
      },
    },
  });

  if (!landingConfig?.bookingEnabled || !landingConfig.whatsappAssistantEnabled || landingConfig.bookingWhatsappDestination !== 'ASSISTED') {
    return null;
  }

  const landing = landingConfig.slug ? await loadPublicLandingContext(landingConfig.slug) : null;
  if (!isPublishedLanding(landing)) {
    return null;
  }

  const publicBusinessName = landingConfig.title?.trim()
    || landingConfig.barberia.nombre
    || landingConfig.barberia.cuenta?.businessName?.trim()
    || 'tu salón';
  const assistantBusinessName = landingConfig.barberia.cuenta?.businessName?.trim()
    || landingConfig.barberia.nombre
    || landingConfig.title?.trim()
    || 'tu salón';

  return {
    businessName: assistantBusinessName,
    publicBusinessName,
    assistantBusinessName,
    businessLabel: 'salón',
    landing,
  } satisfies AssistantFlowContext;
}

function buildServicesReply(menuContext: AssistantMenuContext, flowContext: AssistantFlowContext | null) {
  if (!flowContext) {
    return ['Estos son los servicios disponibles del salón. Si querés verlos en detalle o reservar, elegí 1 o hablá con el salón con la opción 4.', '', buildInitialMenu(menuContext)].join('\n');
  }

  const branch = resolveBranchRequirement(flowContext.landing, null) ?? resolveVisibleBranches(flowContext.landing)[0] ?? null;
  const services = branch
    ? resolveServicesForLanding(flowContext.landing, branch).filter((service) => service.isPublicBookable)
    : [];

  if (services.length === 0) {
    return ['Ahora no veo servicios públicos configurados para reservar desde este chat.', '', buildInitialMenu(menuContext)].join('\n');
  }

  const serviceLines = services.slice(0, 12).map((service, index) => `${index + 1}. ${service.name}`);
  return ['Estos son algunos servicios disponibles:', '', ...serviceLines, '', 'Si querés sacar un turno, elegí 1.', '', buildInitialMenu(menuContext)].join('\n');
}

function buildLocationReply(menuContext: AssistantMenuContext, flowContext: AssistantFlowContext | null) {
  if (!flowContext) {
    return ['Podés escribirnos por este WhatsApp y el salón te comparte su ubicación y horarios.', '', buildInitialMenu(menuContext)].join('\n');
  }

  const branches = resolveVisibleBranches(flowContext.landing);
  if (branches.length === 0) {
    return ['Ahora no veo sucursales públicas configuradas para mostrar por este chat.', '', buildInitialMenu(menuContext)].join('\n');
  }

  const lines = branches.slice(0, 5).flatMap((branch, index) => [
    `${index + 1}. ${branch.nombre}`,
    branch.publicAddressVisible && branch.direccion ? `Dirección: ${branch.direccion}` : 'Dirección: consultar con el salón',
  ]);

  return ['Estas son las sucursales disponibles:', '', ...lines, '', 'Si querés sacar un turno, elegí 1.', '', buildInitialMenu(menuContext)].join('\n');
}

async function handoffToSalon(params: {
  session: WhatsAppBookingSession;
  input: HandleAccountWhatsAppBookingAssistantInput;
  messagePreview: string;
}) {
  const handedSession = await updateSessionState(params.session.id, {
    state: WhatsAppBookingSessionState.HANDED_TO_HUMAN,
    handedToHumanAt: params.input.occurredAt,
    lastInboundAt: params.input.occurredAt,
  });

  await createWhatsAppAssistantHandoffNotifications(prisma, {
    barberiaId: params.input.barberiaId,
    cuentaId: params.input.accountId,
    sessionId: params.session.id,
    customerName: params.input.displayName,
    customerPhone: params.input.phoneNumber,
    messagePreview: params.messagePreview,
    occurredAt: params.input.occurredAt,
  });

  return buildHandledResponse({
    sessionId: handedSession.id,
    state: handedSession.state,
    replyText: 'Listo, avisamos al salón. Te van a responder por este WhatsApp.',
    metadata: { action: 'HANDOFF' },
  });
}

function buildBranchPrompt(context: AssistantFlowContext, retryMessage?: string) {
  const options = resolveVisibleBranches(context.landing).map((branch) => ({ id: branch.id, label: branch.nombre }));
  return {
    options,
    replyText: buildNumberedPrompt('¿En qué sucursal querés atenderte?', options, retryMessage),
  };
}

function buildServicePrompt(context: AssistantFlowContext, sucursalId: string, retryMessage?: string) {
  const branch = resolveBranchRequirement(context.landing, sucursalId);
  if (!branch) {
    throw new Error('Debes elegir una sucursal antes de continuar.');
  }

  const services = resolveServicesForLanding(context.landing, branch).filter((service) => service.isPublicBookable);
  const options = services.map((service) => ({ id: service.serviceId, label: service.name, aliases: [service.category] }));

  return {
    branch,
    services,
    options,
    replyText: buildNumberedPrompt('¿Qué servicio querés reservar?', options, retryMessage),
  };
}

function buildProfessionalPrompt(context: AssistantFlowContext, sucursalId: string, serviceId: string, retryMessage?: string) {
  const settings = getPublicBookingSettingsSnapshot(context.landing.barberia.settings);
  const branch = resolveBranchRequirement(context.landing, sucursalId);
  if (!branch) {
    throw new Error('Debes elegir una sucursal antes de continuar.');
  }

  const candidates = resolveProfessionalCandidates(context.landing, { branch, serviceId }).professionals;
  const selectableProfessionals = settings.publicBookingAllowChooseBarber
    ? candidates.filter((entry) => entry.serialized.publicCanChoose)
    : [];
  const allowAnyProfessional = settings.publicBookingAllowAnyBarber || !settings.publicBookingAllowChooseBarber;
  const options: AssistantOption[] = selectableProfessionals.map((entry) => ({
    id: entry.serialized.professionalId,
    label: entry.serialized.displayName,
    aliases: [entry.serialized.publicRole],
  }));

  if (allowAnyProfessional) {
    options.push({ id: 'ANY', label: 'Cualquier profesional disponible', aliases: ['cualquiera', 'cualquier profesional', 'indistinto'] });
  }

  return {
    branch,
    options,
    replyText: buildNumberedPrompt('¿Con qué profesional querés atenderte?', options, retryMessage),
  };
}

async function updateSessionState(sessionId: string, data: Prisma.WhatsAppBookingSessionUpdateInput) {
  const currentSession = await prisma.whatsAppBookingSession.findUniqueOrThrow({ where: { id: sessionId } });
  const nextState = extractStateUpdateValue(data.state, currentSession.state);
  const nextSelectedSlotStart = Object.prototype.hasOwnProperty.call(data, 'selectedSlotStart')
    ? extractDateUpdateValue(data.selectedSlotStart, currentSession.selectedSlotStart)
    : currentSession.selectedSlotStart;
  const nextMetadataJson = Object.prototype.hasOwnProperty.call(data, 'metadataJson')
    ? (data.metadataJson as Prisma.JsonValue | null)
    : currentSession.metadataJson;
  const nextLastInboundAt = Object.prototype.hasOwnProperty.call(data, 'lastInboundAt')
    ? extractDateUpdateValue(data.lastInboundAt, currentSession.lastInboundAt)
    : currentSession.lastInboundAt;

  return prisma.whatsAppBookingSession.update({
    where: { id: sessionId },
    data: {
      ...data,
      expiresAt: buildSessionExpiryAt({
        state: nextState,
        selectedSlotStart: nextSelectedSlotStart,
        metadataJson: nextMetadataJson,
      }, nextLastInboundAt),
    },
  });
}

function buildHandledResponse(params: {
  sessionId: string;
  state: WhatsAppBookingSessionState;
  replyText: string | null;
  metadata?: Record<string, unknown>;
}) {
  return {
    handled: true as const,
    sessionId: params.sessionId,
    state: params.state,
    replyText: params.replyText,
    metadata: params.metadata,
  };
}

async function startBookingFlow(params: { sessionId: string; occurredAt: Date; context: AssistantFlowContext }) {
  const existingSession = await prisma.whatsAppBookingSession.findUnique({ where: { id: params.sessionId } });
  const initialBranch = resolveBranchRequirement(params.context.landing, null);

  if (!initialBranch) {
    const prompt = buildBranchPrompt(params.context);
    const session = await updateSessionState(params.sessionId, {
      state: WhatsAppBookingSessionState.ASKING_BRANCH,
      selectedSucursalId: null,
      selectedServiceId: null,
      selectedProfessionalId: null,
      selectedAnyProfessional: false,
      createdPublicBookingRequestId: null,
      lastInboundAt: params.occurredAt,
      metadataJson: mergeSessionMetadata(existingSession ?? { metadataJson: null }, {
        slotSelectionStage: null,
        selectedDate: null,
        dateSelectionPage: 0,
        dateOptions: null,
        slotPage: 0,
        slotOptions: null,
        selectedSlotLabel: null,
        confirmationStage: null,
      }),
    });

    return buildHandledResponse({
      sessionId: session.id,
      state: session.state,
      replyText: prependWelcome(buildBookingWelcome(params.context), prompt.replyText),
      metadata: {
        action: 'ASK_BRANCH',
        branchOptionsCount: prompt.options.length,
        branchOptionsIds: prompt.options.map((option) => option.id),
      },
    });
  }

  const prompt = buildServicePrompt(params.context, initialBranch.id);
  const session = await updateSessionState(params.sessionId, {
    state: WhatsAppBookingSessionState.ASKING_SERVICE,
    selectedSucursalId: initialBranch.id,
    selectedServiceId: null,
    selectedProfessionalId: null,
    selectedAnyProfessional: false,
    createdPublicBookingRequestId: null,
    lastInboundAt: params.occurredAt,
    metadataJson: mergeSessionMetadata(existingSession ?? { metadataJson: null }, {
      slotSelectionStage: null,
      selectedDate: null,
      dateSelectionPage: 0,
      dateOptions: null,
      slotPage: 0,
      slotOptions: null,
      selectedSlotLabel: null,
      confirmationStage: null,
    }),
  });

  return buildHandledResponse({
    sessionId: session.id,
    state: session.state,
    replyText: prependWelcome(buildBookingWelcome(params.context), prompt.replyText),
    metadata: { action: 'ASK_SERVICE', selectedSucursalId: initialBranch.id },
  });
}

export async function handleAccountWhatsAppBookingAssistantInbound(input: HandleAccountWhatsAppBookingAssistantInput) {
  const menuContext = await loadAssistantMenuContext(input.barberiaId);
  const flowContext = await loadAssistantFlowContext(input.barberiaId);

  const text = normalizeText(input.text);
  const startMenuIntent = resolveStartMenuIntent(text);
  const source = resolveSessionSource(text, null);
  const whatsappIdentityType = resolveWhatsAppIdentityType({
    whatsappContactId: input.whatsappContactId,
    phoneNumber: input.phoneNumber,
  });

  const foundSession = await prisma.whatsAppBookingSession.findUnique({ where: { threadId: input.threadId } });
  const existingSession = foundSession && isSessionExpired(foundSession, input.occurredAt)
    ? await expireBookingSession(foundSession, input.occurredAt)
    : foundSession;
  const inboundMetadata = existingSession
    ? mergeSessionMetadata(existingSession, {
      lastInboundText: text || null,
      whatsappContactId: input.whatsappContactId,
      whatsappIdentityType,
    })
    : ({
      lastInboundText: text || null,
      whatsappContactId: input.whatsappContactId,
      whatsappIdentityType,
    } as Prisma.InputJsonValue);
  const preservedCustomerName = hasUsableCustomerName(existingSession?.customerName)
    ? existingSession?.customerName
    : input.displayName;

  const session = await prisma.whatsAppBookingSession.upsert({
    where: { threadId: input.threadId },
    create: {
      threadId: input.threadId,
      accountId: input.accountId,
      barberiaId: input.barberiaId,
      whatsappChannelId: input.whatsappChannelId,
      customerWaId: input.whatsappContactId ?? input.waId,
      customerPhone: input.phoneNumber,
      customerName: preservedCustomerName,
      source: source.source,
      sourceCode: source.sourceCode,
      state: WhatsAppBookingSessionState.STARTED,
      selectedSucursalId: null,
      selectedServiceId: null,
      selectedProfessionalId: null,
      selectedAnyProfessional: false,
      lastInboundMessageId: input.inboundMessageId,
      lastInboundAt: input.occurredAt,
      expiresAt: buildSessionExpiryAt({
        state: WhatsAppBookingSessionState.STARTED,
        selectedSlotStart: null,
        metadataJson: null,
      }, input.occurredAt),
      metadataJson: inboundMetadata,
    },
    update: {
      customerWaId: input.whatsappContactId ?? input.waId,
      customerPhone: input.phoneNumber,
      customerName: preservedCustomerName,
      source: existingSession?.source && existingSession.source !== WhatsAppBookingSessionSource.UNKNOWN ? existingSession.source : source.source,
      sourceCode: existingSession?.sourceCode ?? source.sourceCode,
      lastInboundMessageId: input.inboundMessageId,
      lastInboundAt: input.occurredAt,
      expiresAt: buildSessionExpiryAt({
        state: existingSession?.state ?? WhatsAppBookingSessionState.STARTED,
        selectedSlotStart: existingSession?.selectedSlotStart ?? null,
        metadataJson: existingSession?.metadataJson ?? null,
      }, input.occurredAt),
      metadataJson: inboundMetadata,
    },
  });

  if (session.state === WhatsAppBookingSessionState.HANDED_TO_HUMAN) {
    return buildHandledResponse({ sessionId: session.id, state: session.state, replyText: null });
  }

  const command = resolveCommand(text);
  const sessionMetadata = getSessionMetadataRecord(session.metadataJson);

  if (session.state === WhatsAppBookingSessionState.EXPIRED) {
    if (command === 'BOOK' || isExplicitBookingRestartText(text)) {
      if (flowContext) {
        return handleBookIntent({ session, input, context: flowContext });
      }

      return buildHandledResponse({
        sessionId: session.id,
        state: session.state,
        replyText: buildBookingUnavailableReply(menuContext),
        metadata: { action: 'SHOW_MENU_BOOKING_UNAVAILABLE' },
      });
    }

    const resetSession = await updateSessionState(session.id, {
      state: WhatsAppBookingSessionState.STARTED,
      selectedSucursalId: null,
      selectedServiceId: null,
      selectedProfessionalId: null,
      selectedAnyProfessional: false,
      selectedSlotStart: null,
      selectedSlotEnd: null,
      createdPublicBookingRequestId: null,
      createdTurnoId: null,
      lastInboundAt: input.occurredAt,
      metadataJson: mergeSessionMetadata(session, {
        resumePromptActive: false,
      }),
    });

    return buildHandledResponse({
      sessionId: resetSession.id,
      state: resetSession.state,
      replyText: buildInitialMenu(menuContext),
      metadata: { action: 'SESSION_EXPIRED_MENU' },
    });
  }

  if (sessionMetadata.resumePromptActive === true && isResumableIncompleteBookingSession(session.state)) {
    const resumeIntent = resolveResumeIntent(text);

    if (resumeIntent === 'CONTINUE') {
      const resumedSession = await updateSessionState(session.id, {
        lastInboundAt: input.occurredAt,
        metadataJson: mergeSessionMetadata(session, {
          resumePromptActive: false,
        }),
      });
      if (!flowContext) {
        return buildHandledResponse({
          sessionId: resumedSession.id,
          state: resumedSession.state,
          replyText: buildBookingUnavailableReply(menuContext),
          metadata: { action: 'SHOW_MENU_BOOKING_UNAVAILABLE' },
        });
      }

      const prompt = buildPromptForActiveSession({
        context: flowContext,
        session: resumedSession,
        occurredAt: input.occurredAt,
      });

      if (!prompt) {
        return handleBookIntent({ session: resumedSession, input, context: flowContext, allowExistingBookingBypass: true });
      }

      return buildHandledResponse({
        sessionId: resumedSession.id,
        state: resumedSession.state,
        replyText: prompt,
        metadata: { action: 'RESUME_ACTIVE_SESSION' },
      });
    }

    if (resumeIntent === 'RESTART') {
      const restartedSession = await updateSessionState(session.id, {
        lastInboundAt: input.occurredAt,
        metadataJson: mergeSessionMetadata(session, {
          resumePromptActive: false,
        }),
      });
      await recordBookingSessionObservability({
        sessionId: restartedSession.id,
        previousState: session.state,
        nextState: WhatsAppBookingSessionState.STARTED,
        expired: false,
        expirationReason: null,
        selectedSlotWasStillAvailable: null,
        abandonedBeforeConfirmation: true,
        metadata: { action: 'RESTART_ACTIVE_SESSION' },
      });

      if (flowContext) {
        return handleBookIntent({ session: restartedSession, input, context: flowContext });
      }

      return buildHandledResponse({
        sessionId: restartedSession.id,
        state: restartedSession.state,
        replyText: buildBookingUnavailableReply(menuContext),
        metadata: { action: 'SHOW_MENU_BOOKING_UNAVAILABLE' },
      });
    }

    if (resumeIntent === 'CANCEL') {
      const cancelledSession = await updateSessionState(session.id, {
        state: WhatsAppBookingSessionState.CANCELLED,
        selectedSlotStart: null,
        selectedSlotEnd: null,
        lastInboundAt: input.occurredAt,
        metadataJson: mergeSessionMetadata(session, {
          resumePromptActive: false,
          slotSelectionStage: null,
          selectedSlotLabel: null,
          confirmationStage: null,
        }),
      });
      await recordBookingSessionObservability({
        sessionId: cancelledSession.id,
        previousState: session.state,
        nextState: cancelledSession.state,
        expired: false,
        expirationReason: null,
        selectedSlotWasStillAvailable: null,
        abandonedBeforeConfirmation: true,
        metadata: { action: 'CANCEL_ACTIVE_SESSION' },
      });

      return buildHandledResponse({
        sessionId: cancelledSession.id,
        state: cancelledSession.state,
        replyText: 'Listo. Cancelamos esta operación y no vamos a generar ninguna solicitud. Si más adelante querés empezar de nuevo, escribí reservar.',
        metadata: { action: 'CANCEL_ACTIVE_SESSION' },
      });
    }

    return buildHandledResponse({
      sessionId: session.id,
      state: session.state,
      replyText: buildResumeBookingPrompt(),
      metadata: { action: 'RETRY_RESUME_ACTIVE_SESSION' },
    });
  }

  if (session.state === WhatsAppBookingSessionState.STARTED && sessionMetadata.existingBookingOfferActive === true) {
    const promptIntent = resolveExistingBookingPromptIntent(text);

    if (promptIntent === 'BOOK') {
      const clearedSession = await updateSessionState(session.id, {
        lastInboundAt: input.occurredAt,
        metadataJson: mergeSessionMetadata(session, {
          existingBookingOfferActive: false,
        }),
      });

      if (flowContext) {
        const response = await handleBookIntent({ session: clearedSession, input, context: flowContext, allowExistingBookingBypass: true });
        return {
          ...response,
          replyText: response.replyText
            ? `Perfecto. Vamos a sacar otro turno sin modificar el que ya tenés.\n\n${response.replyText}`
            : 'Perfecto. Vamos a sacar otro turno sin modificar el que ya tenés.',
        };
      }

      return buildHandledResponse({
        sessionId: clearedSession.id,
        state: clearedSession.state,
        replyText: buildBookingUnavailableReply(menuContext),
        metadata: { action: 'SHOW_MENU_BOOKING_UNAVAILABLE' },
      });
    }

    if (promptIntent === 'MANAGE') {
      const updatedSession = await updateSessionState(session.id, {
        lastInboundAt: input.occurredAt,
        metadataJson: mergeSessionMetadata(session, {
          existingBookingOfferActive: false,
        }),
      });

      return buildHandledResponse({
        sessionId: updatedSession.id,
        state: updatedSession.state,
        replyText: buildExistingFutureBookingManageReply(typeof sessionMetadata.existingBookingPortalUrl === 'string' ? sessionMetadata.existingBookingPortalUrl : null, 'MANAGE'),
        metadata: {
          action: 'EXISTING_BOOKING_PORTAL',
          publicBookingRequestId: typeof sessionMetadata.existingBookingRequestId === 'string' ? sessionMetadata.existingBookingRequestId : null,
        },
      });
    }

    if (promptIntent === 'CHANGE') {
      const existingBookingSummary = buildExistingBookingSummaryFromMetadata(sessionMetadata);

      if (!existingBookingSummary) {
        const updatedSession = await updateSessionState(session.id, {
          lastInboundAt: input.occurredAt,
          metadataJson: mergeSessionMetadata(session, {
            existingBookingOfferActive: false,
          }),
        });

        return buildHandledResponse({
          sessionId: updatedSession.id,
          state: updatedSession.state,
          replyText: buildExistingFutureBookingManageReply(typeof sessionMetadata.existingBookingPortalUrl === 'string' ? sessionMetadata.existingBookingPortalUrl : null, 'CHANGE'),
          metadata: {
            action: 'EXISTING_BOOKING_CHANGE',
            publicBookingRequestId: typeof sessionMetadata.existingBookingRequestId === 'string' ? sessionMetadata.existingBookingRequestId : null,
          },
        });
      }

      const target = await loadExistingBookingActionTarget({
        barberiaId: input.barberiaId,
        booking: existingBookingSummary,
      });

      if (!flowContext || !target.sucursalId || !target.serviceId || !target.professionalId) {
        const updatedSession = await updateSessionState(session.id, {
          lastInboundAt: input.occurredAt,
          metadataJson: mergeSessionMetadata(session, {
            existingBookingOfferActive: false,
          }),
        });

        return buildHandledResponse({
          sessionId: updatedSession.id,
          state: updatedSession.state,
          replyText: buildExistingFutureBookingManageReply(typeof sessionMetadata.existingBookingPortalUrl === 'string' ? sessionMetadata.existingBookingPortalUrl : null, 'CHANGE'),
          metadata: {
            action: 'EXISTING_BOOKING_CHANGE',
            publicBookingRequestId: target.requestId,
          },
        });
      }

      const dateOptions = buildDateOptions(input.occurredAt, 0);
      const updatedSession = await updateSessionState(session.id, {
        state: WhatsAppBookingSessionState.ASKING_SLOT,
        selectedSucursalId: target.sucursalId,
        selectedServiceId: target.serviceId,
        selectedProfessionalId: target.professionalId,
        selectedAnyProfessional: false,
        selectedSlotStart: null,
        selectedSlotEnd: null,
        lastInboundAt: input.occurredAt,
        metadataJson: mergeSessionMetadata(session, {
          existingBookingOfferActive: false,
          existingBookingActionMode: 'CHANGE',
          existingBookingChangeRequestId: target.requestId,
          existingBookingChangeTurnoId: target.turnoId,
          slotSelectionStage: 'ASKING_DATE',
          selectedDate: null,
          dateSelectionPage: 0,
          dateOptions: dateOptions.map((option) => ({
            id: option.id,
            label: option.label,
            date: option.date,
            aliases: option.aliases ?? [],
          })) as unknown as Prisma.JsonValue,
          slotPage: 0,
          slotOptions: null,
          selectedSlotLabel: null,
          confirmationStage: 'ASKING_CONFIRMATION',
        }),
      });

      return buildHandledResponse({
        sessionId: updatedSession.id,
        state: updatedSession.state,
        replyText: buildExistingBookingChangeDatePrompt({
          booking: existingBookingSummary,
          occurredAt: input.occurredAt,
          options: dateOptions,
          page: 0,
        }),
        metadata: {
          action: 'EXISTING_BOOKING_CHANGE',
          publicBookingRequestId: target.requestId,
        },
      });
    }

    if (promptIntent === 'CANCEL') {
      const updatedSession = await updateSessionState(session.id, {
        lastInboundAt: input.occurredAt,
        metadataJson: mergeSessionMetadata(session, {
          existingBookingOfferActive: false,
          existingBookingCancelConfirmActive: true,
        }),
      });

      return buildHandledResponse({
        sessionId: updatedSession.id,
        state: updatedSession.state,
        replyText: buildExistingBookingCancelConfirmationPrompt(),
        metadata: {
          action: 'EXISTING_BOOKING_CANCEL',
          publicBookingRequestId: typeof sessionMetadata.existingBookingRequestId === 'string' ? sessionMetadata.existingBookingRequestId : null,
        },
      });
    }

    if (promptIntent === 'HANDOFF') {
      const clearedSession = await updateSessionState(session.id, {
        lastInboundAt: input.occurredAt,
        metadataJson: mergeSessionMetadata(session, {
          existingBookingOfferActive: false,
        }),
      });

      return handoffToSalon({ session: clearedSession, input, messagePreview: text || 'Cliente pidió hablar con el salón.' });
    }

    if (promptIntent === 'NONE') {
      const existingBookingSummary = buildExistingBookingSummaryFromMetadata(sessionMetadata);
      return buildHandledResponse({
        sessionId: session.id,
        state: session.state,
        replyText: existingBookingSummary
          ? buildExistingFutureBookingReply({
            booking: existingBookingSummary,
            portalUrl: typeof sessionMetadata.existingBookingPortalUrl === 'string' ? sessionMetadata.existingBookingPortalUrl : null,
          })
          : 'Encontré una reserva futura asociada a este WhatsApp. Si querés gestionarla online, elegí 1. Si no, respondé 4 para sacar otro turno.',
        metadata: {
          action: 'EXISTING_BOOKING_PROMPT',
          publicBookingRequestId: typeof sessionMetadata.existingBookingRequestId === 'string' ? sessionMetadata.existingBookingRequestId : null,
        },
      });
    }
  }

  if (session.state === WhatsAppBookingSessionState.STARTED && sessionMetadata.existingBookingCancelConfirmActive === true) {
    const confirmationIntent = resolveConfirmationIntent(text);
    const existingBookingSummary = buildExistingBookingSummaryFromMetadata(sessionMetadata);

    if (confirmationIntent === 'CONFIRM') {
      if (existingBookingSummary) {
        await cancelExistingBookingDirectly({
          barberiaId: input.barberiaId,
          accountId: input.accountId,
          booking: existingBookingSummary,
          occurredAt: input.occurredAt,
        });
      }

      const updatedSession = await updateSessionState(session.id, {
        lastInboundAt: input.occurredAt,
        metadataJson: mergeSessionMetadata(session, {
          existingBookingCancelConfirmActive: false,
          existingBookingOfferActive: false,
        }),
      });

      return buildHandledResponse({
        sessionId: updatedSession.id,
        state: updatedSession.state,
        replyText: buildExistingBookingCancelledReply(),
        metadata: {
          action: 'EXISTING_BOOKING_CANCEL',
          publicBookingRequestId: typeof sessionMetadata.existingBookingRequestId === 'string' ? sessionMetadata.existingBookingRequestId : null,
        },
      });
    }

    if (confirmationIntent === 'CHANGE' || confirmationIntent === 'CANCEL') {
      const updatedSession = await updateSessionState(session.id, {
        lastInboundAt: input.occurredAt,
        metadataJson: mergeSessionMetadata(session, {
          existingBookingCancelConfirmActive: false,
          existingBookingOfferActive: true,
        }),
      });

      return buildHandledResponse({
        sessionId: updatedSession.id,
        state: updatedSession.state,
        replyText: existingBookingSummary
          ? buildExistingFutureBookingReply({
            booking: existingBookingSummary,
            portalUrl: typeof sessionMetadata.existingBookingPortalUrl === 'string' ? sessionMetadata.existingBookingPortalUrl : null,
          })
          : 'Perfecto. Mantenemos el turno actual sin cambios.',
        metadata: {
          action: 'EXISTING_BOOKING_PROMPT',
          publicBookingRequestId: typeof sessionMetadata.existingBookingRequestId === 'string' ? sessionMetadata.existingBookingRequestId : null,
        },
      });
    }

    return buildHandledResponse({
      sessionId: session.id,
      state: session.state,
      replyText: buildExistingBookingCancelConfirmationPrompt(),
      metadata: {
        action: 'EXISTING_BOOKING_CANCEL',
        publicBookingRequestId: typeof sessionMetadata.existingBookingRequestId === 'string' ? sessionMetadata.existingBookingRequestId : null,
      },
    });
  }

  if (
    sessionMetadata.existingBookingOfferActive !== true
    && (
      session.state === WhatsAppBookingSessionState.STARTED
      || session.state === WhatsAppBookingSessionState.REQUEST_CREATED
      || session.state === WhatsAppBookingSessionState.BOOKING_CREATED
    )
  ) {
    const existingFutureBooking = await findExistingFutureBooking({
      barberiaId: input.barberiaId,
      accountId: input.accountId,
      occurredAt: input.occurredAt,
      threadId: input.threadId,
      whatsappChannelId: input.whatsappChannelId,
      whatsappContactId: input.whatsappContactId,
      waId: input.waId,
      phoneNumber: input.phoneNumber,
    });

    if (existingFutureBooking.selectedBooking) {
      const response = await presentExistingFutureBookingOffer({
        session,
        input,
        bookingLookup: existingFutureBooking,
      });

      if (response) {
        return response;
      }
    }
  }

  if (session.state === WhatsAppBookingSessionState.BOOKING_CREATED && command !== 'BOOK' && command !== 'MENU') {
    if (!flowContext) {
      return buildHandledResponse({
        sessionId: session.id,
        state: session.state,
        replyText: buildBookingUnavailableReply(menuContext),
        metadata: { action: 'SHOW_MENU_BOOKING_UNAVAILABLE' },
      });
    }

    return buildHandledResponse({
      sessionId: session.id,
      state: session.state,
      replyText: buildBookingCreatedReply({
        context: flowContext,
        session,
        portalUrl: typeof sessionMetadata.confirmedPortalUrl === 'string' ? sessionMetadata.confirmedPortalUrl : null,
        alreadyConfirmed: true,
      }),
      metadata: { action: 'BOOKING_ALREADY_CREATED', createdTurnoId: session.createdTurnoId },
    });
  }

  if (command === 'HANDOFF') {
    return handoffToSalon({ session, input, messagePreview: text || 'Cliente pidió hablar con el salón.' });
  }

  if (isExplicitBookingRestartText(text) && isResumableIncompleteBookingSession(session.state)) {
    if (flowContext) {
      return handleBookIntent({ session, input, context: flowContext });
    }

    return buildHandledResponse({
      sessionId: session.id,
      state: session.state,
      replyText: buildBookingUnavailableReply(menuContext),
      metadata: { action: 'SHOW_MENU_BOOKING_UNAVAILABLE' },
    });
  }

  if (session.state === WhatsAppBookingSessionState.STARTED) {
    if (startMenuIntent === 'HANDOFF') {
      return handoffToSalon({ session, input, messagePreview: text || 'Cliente pidió hablar con el salón.' });
    }

    if (startMenuIntent === 'BOOK' || command === 'BOOK') {
      if (flowContext) {
        return handleBookIntent({ session, input, context: flowContext, allowExistingBookingBypass: true });
      }

      return buildHandledResponse({
        sessionId: session.id,
        state: session.state,
        replyText: buildBookingUnavailableReply(menuContext),
        metadata: { action: 'SHOW_MENU_BOOKING_UNAVAILABLE' },
      });
    }

    if (startMenuIntent === 'SERVICES') {
      return buildHandledResponse({
        sessionId: session.id,
        state: session.state,
        replyText: buildServicesReply(menuContext, flowContext),
        metadata: { action: 'SHOW_SERVICES' },
      });
    }

    if (startMenuIntent === 'LOCATION') {
      return buildHandledResponse({
        sessionId: session.id,
        state: session.state,
        replyText: buildLocationReply(menuContext, flowContext),
        metadata: { action: 'SHOW_LOCATION' },
      });
    }

    return buildHandledResponse({
      sessionId: session.id,
      state: session.state,
      replyText: text ? buildInitialMenu(menuContext) : buildNonTextMenuReply(menuContext),
      metadata: { action: text ? 'SHOW_MENU' : 'SHOW_NON_TEXT_MENU' },
    });
  }

  if (!flowContext) {
    return buildHandledResponse({
      sessionId: session.id,
      state: session.state,
      replyText: buildBookingUnavailableReply(menuContext),
      metadata: { action: 'SHOW_MENU_BOOKING_UNAVAILABLE' },
    });
  }

  const bookingFlowContext = flowContext;

  if (session.state === WhatsAppBookingSessionState.ASKING_CONFIRMATION) {
    const sessionMetadata = getSessionMetadataRecord(session.metadataJson);
    const existingBookingSummary = buildExistingBookingSummaryFromMetadata(sessionMetadata);

    if (sessionMetadata.existingBookingActionMode === 'CHANGE') {
      const confirmationIntent = resolveConfirmationIntent(text);

      if (!existingBookingSummary) {
        throw new Error('Falta el resumen de la reserva actual para pedir el cambio.');
      }

      if (confirmationIntent === 'CHANGE') {
        return resetToSlotSelection({
          session,
          context: bookingFlowContext,
          occurredAt: input.occurredAt,
          sameDateRetryMessage: 'Elegí otro horario para cambiar el turno actual.',
          unavailableDateRetryMessage: 'Elegí otra fecha para cambiar el turno actual.',
        });
      }

      if (confirmationIntent === 'CANCEL') {
        const updatedSession = await updateSessionState(session.id, {
          state: WhatsAppBookingSessionState.STARTED,
          selectedSucursalId: null,
          selectedServiceId: null,
          selectedProfessionalId: null,
          selectedAnyProfessional: false,
          selectedSlotStart: null,
          selectedSlotEnd: null,
          lastInboundAt: input.occurredAt,
          metadataJson: mergeSessionMetadata(session, {
            existingBookingActionMode: null,
            existingBookingChangeRequestId: null,
            existingBookingChangeTurnoId: null,
            slotSelectionStage: null,
            selectedDate: null,
            dateSelectionPage: 0,
            dateOptions: null,
            slotPage: 0,
            slotOptions: null,
            selectedSlotLabel: null,
            confirmationStage: null,
          }),
        });

        return buildHandledResponse({
          sessionId: updatedSession.id,
          state: updatedSession.state,
          replyText: 'Perfecto. Mantenemos tu turno actual sin cambios.',
          metadata: { action: 'EXISTING_BOOKING_CHANGE_CANCELLED' },
        });
      }

      if (confirmationIntent !== 'CONFIRM') {
        return buildHandledResponse({
          sessionId: session.id,
          state: session.state,
          replyText: buildExistingBookingChangeConfirmationPrompt({
            booking: existingBookingSummary,
            context: bookingFlowContext,
            session,
            retryMessage: 'Elegí una opción válida: 1 confirmar cambio, 2 elegir otro horario, 3 mantener tu turno actual.',
          }),
          metadata: { action: 'RETRY_EXISTING_BOOKING_CHANGE_CONFIRMATION' },
        });
      }

      const selectedDate = getSessionMetadataRecord(session.metadataJson).selectedDate;
      const timeLabel = buildTimeLabelFromSlot(session);
      const originalRequestId = typeof sessionMetadata.existingBookingChangeRequestId === 'string'
        ? sessionMetadata.existingBookingChangeRequestId
        : typeof sessionMetadata.existingBookingRequestId === 'string'
          ? sessionMetadata.existingBookingRequestId
          : null;
      const originalTurnoId = typeof sessionMetadata.existingBookingChangeTurnoId === 'string'
        ? sessionMetadata.existingBookingChangeTurnoId
        : typeof sessionMetadata.existingBookingTurnoId === 'string'
          ? sessionMetadata.existingBookingTurnoId
          : null;

      if (typeof selectedDate !== 'string' || !selectedDate || !timeLabel) {
        throw new Error('No pudimos registrar el cambio porque faltan datos del horario elegido.');
      }

      const originalBookingTarget = await loadExistingBookingActionTarget({
        barberiaId: input.barberiaId,
        booking: existingBookingSummary,
      });

      if (!originalBookingTarget.sucursalId || !originalBookingTarget.serviceId || !originalBookingTarget.professionalId) {
        if (!originalRequestId) {
          throw new Error('No pudimos identificar la reserva actual para reprogramarla automáticamente.');
        }

        await requestExistingBookingChangeFromAssistant({
          barberiaId: input.barberiaId,
          requestId: originalRequestId,
          selectedDate,
          timeLabel,
          occurredAt: input.occurredAt,
        });

        const updatedSession = await updateSessionState(session.id, {
          state: WhatsAppBookingSessionState.STARTED,
          selectedSucursalId: null,
          selectedServiceId: null,
          selectedProfessionalId: null,
          selectedAnyProfessional: false,
          selectedSlotStart: null,
          selectedSlotEnd: null,
          lastInboundAt: input.occurredAt,
          metadataJson: mergeSessionMetadata(session, {
            existingBookingActionMode: null,
            existingBookingChangeRequestId: null,
            existingBookingChangeTurnoId: null,
            slotSelectionStage: null,
            selectedDate: null,
            dateSelectionPage: 0,
            dateOptions: null,
            slotPage: 0,
            slotOptions: null,
            selectedSlotLabel: null,
            confirmationStage: null,
            existingBookingOfferActive: false,
          }),
        });

        return buildHandledResponse({
          sessionId: updatedSession.id,
          state: updatedSession.state,
          replyText: 'No pude aplicar el cambio automático con los datos actuales. Ya registré el pedido para que el salón lo tome desde BarberOS y te responda por este WhatsApp.',
          metadata: { action: 'EXISTING_BOOKING_CHANGE_FALLBACK', publicBookingRequestId: originalRequestId },
        });
      }

      const slotValidation = await revalidateSelectedSlot({
        context: bookingFlowContext,
        session,
      });

      if (!slotValidation.stillAvailable) {
        const resetResponse = await resetToSlotSelection({
          session,
          context: bookingFlowContext,
          occurredAt: input.occurredAt,
          sameDateRetryMessage: 'Ese horario ya no está disponible. Elegí otro horario y tu turno actual sigue intacto.',
          unavailableDateRetryMessage: 'Ese horario ya no está disponible. Elegí otra fecha y tu turno actual sigue intacto.',
        });

        return {
          ...resetResponse,
          replyText: resetResponse.replyText
            ? `Ese horario ya no está disponible. No tocamos tu turno actual.\n\n${resetResponse.replyText}`
            : 'Ese horario ya no está disponible. No tocamos tu turno actual.',
          metadata: { action: 'RESET_UNAVAILABLE_SLOT' },
        };
      }

      const replacementMessage = [
        'Solicitud generada desde el asistente de reservas por WhatsApp ACCOUNT para reprogramar una reserva existente.',
        `Reserva original: request ${originalRequestId ?? 'sin-request'} / turno ${originalTurnoId ?? 'sin-turno'}.`,
      ].join('\n');

      const autoConfirmEnabled = shouldAutoConfirmAssistantBooking(bookingFlowContext);
      const normalizedCustomerPhone = normalizeRequestPhone(session.customerPhone);
      let eligibility: Awaited<ReturnType<typeof evaluateAssistantAutoConfirmEligibility>> | null = null;

      if (autoConfirmEnabled && session.selectedProfessionalId) {
        eligibility = await evaluateAssistantAutoConfirmEligibility({
          landing: bookingFlowContext.landing,
          sucursalId: session.selectedSucursalId!,
          serviceId: session.selectedServiceId!,
          barberId: session.selectedProfessionalId,
          requestedStartsAt: session.selectedSlotStart!,
          customerPhone: normalizedCustomerPhone,
        });

        if (eligibility.kind === 'ASK_RESLOT') {
          const resetResponse = await resetToSlotSelection({
            session,
            context: bookingFlowContext,
            occurredAt: input.occurredAt,
            sameDateRetryMessage: 'Ese horario ya no se puede confirmar automáticamente. Elegí otro horario y tu turno actual sigue intacto.',
            unavailableDateRetryMessage: 'Ese horario ya no se puede confirmar automáticamente. Elegí otra fecha y tu turno actual sigue intacto.',
          });

          return {
            ...resetResponse,
            replyText: resetResponse.replyText
              ? `${eligibility.message}\n\nNo tocamos tu turno actual.\n\n${resetResponse.replyText}`
              : `${eligibility.message}\n\nNo tocamos tu turno actual.`,
            metadata: { action: 'RESET_UNAVAILABLE_SLOT' },
          };
        }
      }

      const createdRequest = await createPendingRequestFromAssistantSession({
        context: bookingFlowContext,
        session,
        input,
        messageOverride: replacementMessage,
      });

      let createdTurnoId: string | null = null;
      let portalUrl: string | null = null;

      if (eligibility?.kind === 'AUTO_CONFIRM') {
          const approval = await approvePublicBookingRequestToTurno({
            requestId: createdRequest.request.id,
            barberiaId: input.barberiaId,
            issuePortalAccess: true,
            auditAction: 'WHATSAPP_BOOKING_ASSISTANT_REBOOKED',
            auditMetadata: {
              source: 'whatsapp_booking_assistant',
              replacedRequestId: originalRequestId,
              replacedTurnoId: originalTurnoId,
            },
          });

          if (approval.ok) {
            createdTurnoId = approval.turno.id;
            portalUrl = approval.portalUrl;
          } else if (approval.code === 'OVERLAP_BLOCKED') {
            await prisma.publicBookingRequest.delete({
              where: { id: createdRequest.request.id },
            });

            const resetResponse = await resetToSlotSelection({
              session,
              context: bookingFlowContext,
              occurredAt: input.occurredAt,
              sameDateRetryMessage: 'Ese horario ya no se puede confirmar automáticamente. Elegí otro horario y tu turno actual sigue intacto.',
              unavailableDateRetryMessage: 'Ese horario ya no se puede confirmar automáticamente. Elegí otra fecha y tu turno actual sigue intacto.',
            });

            return {
              ...resetResponse,
              replyText: resetResponse.replyText
                ? `${approval.message}\n\nNo tocamos tu turno actual.\n\n${resetResponse.replyText}`
                : `${approval.message}\n\nNo tocamos tu turno actual.`,
              metadata: { action: 'RESET_UNAVAILABLE_SLOT' },
            };
          }
      }

      await cancelExistingBookingAfterReplacement({
        barberiaId: input.barberiaId,
        accountId: originalBookingTarget.accountId,
        requestId: originalRequestId,
        turnoId: originalTurnoId,
        replacementRequestId: createdRequest.request.id,
        replacementTurnoId: createdTurnoId,
        occurredAt: input.occurredAt,
        reason: `Reprogramado por WhatsApp ACCOUNT. Nuevo horario: ${formatDateLabel(selectedDate)} ${timeLabel}.`,
      });

      const requestPortalUrl = createdTurnoId ? null : await issuePortalUrlForPublicBookingRequest(input.barberiaId, createdRequest.request.id);

      const updatedSession = await updateSessionState(session.id, {
        state: createdTurnoId ? WhatsAppBookingSessionState.BOOKING_CREATED : WhatsAppBookingSessionState.REQUEST_CREATED,
        selectedSucursalId: null,
        selectedServiceId: null,
        selectedProfessionalId: null,
        selectedAnyProfessional: false,
        selectedSlotStart: null,
        selectedSlotEnd: null,
        createdPublicBookingRequestId: createdRequest.request.id,
        createdTurnoId,
        lastInboundAt: input.occurredAt,
        metadataJson: mergeSessionMetadata(session, {
          existingBookingActionMode: null,
          existingBookingChangeRequestId: null,
          existingBookingChangeTurnoId: null,
          slotSelectionStage: null,
          selectedDate: null,
          dateSelectionPage: 0,
          dateOptions: null,
          slotPage: 0,
          slotOptions: null,
          selectedSlotLabel: null,
          confirmationStage: createdTurnoId ? 'BOOKING_CREATED' : 'REQUEST_CREATED',
          existingBookingOfferActive: false,
          requestPortalUrl,
          confirmedPortalUrl: portalUrl,
        }),
      });

      return buildHandledResponse({
        sessionId: updatedSession.id,
        state: updatedSession.state,
        replyText: buildExistingBookingChangeRecordedReply({
          booking: existingBookingSummary,
          selectedDate,
          timeLabel,
          autoConfirmed: Boolean(createdTurnoId),
        }),
        metadata: {
          action: 'EXISTING_BOOKING_CHANGE_REQUESTED',
          publicBookingRequestId: createdRequest.request.id,
          createdTurnoId,
        },
      });
    }

    const confirmationStage = typeof sessionMetadata.confirmationStage === 'string'
      ? sessionMetadata.confirmationStage
      : hasUsableCustomerName(session.customerName)
        ? 'ASKING_NAME_CONFIRMATION'
        : 'ASKING_NAME';

    if (confirmationStage === 'ASKING_NAME_CONFIRMATION') {
      const nameIntent = resolveConfirmationIntent(text);

      if (nameIntent === 'CONFIRM') {
        const updatedSession = await updateSessionState(session.id, {
          lastInboundAt: input.occurredAt,
          metadataJson: mergeSessionMetadata(session, {
            confirmationStage: 'ASKING_CONFIRMATION',
          }),
        });

        return buildHandledResponse({
          sessionId: updatedSession.id,
          state: updatedSession.state,
          replyText: buildConfirmationPrompt({
            context: bookingFlowContext,
            session: updatedSession,
          }),
          metadata: { action: 'ASK_CONFIRMATION' },
        });
      }

      if (nameIntent === 'CHANGE') {
        const updatedSession = await updateSessionState(session.id, {
          lastInboundAt: input.occurredAt,
          metadataJson: mergeSessionMetadata(session, {
            confirmationStage: 'ASKING_NAME',
          }),
        });

        return buildHandledResponse({
          sessionId: updatedSession.id,
          state: updatedSession.state,
          replyText: buildCustomerNamePrompt(),
          metadata: { action: 'ASK_CUSTOMER_NAME' },
        });
      }

      if (nameIntent === 'CANCEL') {
        const cancelledSession = await updateSessionState(session.id, {
          state: WhatsAppBookingSessionState.CANCELLED,
          selectedSlotStart: null,
          selectedSlotEnd: null,
          lastInboundAt: input.occurredAt,
          metadataJson: mergeSessionMetadata(session, {
            slotSelectionStage: null,
            selectedSlotLabel: null,
            confirmationStage: null,
          }),
        });

        return buildHandledResponse({
          sessionId: cancelledSession.id,
          state: cancelledSession.state,
          replyText: 'Listo. Cancelamos esta operación y no vamos a generar ninguna solicitud. Si más adelante querés empezar de nuevo, escribí reservar.',
          metadata: { action: 'CANCEL_CONFIRMATION' },
        });
      }

      return buildHandledResponse({
        sessionId: session.id,
        state: session.state,
        replyText: buildCustomerNameConfirmationPrompt(session.customerName ?? '', 'No entendí tu respuesta. Elegí una de las opciones: 1 confirmar nombre, 2 cambiarlo, 3 cancelar.'),
        metadata: { action: 'RETRY_CUSTOMER_NAME_CONFIRMATION' },
      });
    }

    if (confirmationStage === 'ASKING_NAME') {
      const customerName = normalizeCustomerName(text);
      if (!hasUsableCustomerName(customerName)) {
        return buildHandledResponse({
          sessionId: session.id,
          state: session.state,
          replyText: buildCustomerNamePrompt('Escribí un nombre válido para continuar.'),
          metadata: { action: 'RETRY_CUSTOMER_NAME' },
        });
      }

      const updatedSession = await updateSessionState(session.id, {
        customerName,
        lastInboundAt: input.occurredAt,
        metadataJson: mergeSessionMetadata(session, {
          confirmationStage: 'ASKING_CONFIRMATION',
        }),
      });

      return buildHandledResponse({
        sessionId: updatedSession.id,
        state: updatedSession.state,
        replyText: buildConfirmationPrompt({
          context: bookingFlowContext,
          session: updatedSession,
        }),
        metadata: { action: 'ASK_CONFIRMATION' },
      });
    }

    const confirmationIntent = resolveConfirmationIntent(text);
    if (confirmationIntent === 'CHANGE') {
      return resetToSlotSelection({
        session,
        context: bookingFlowContext,
        occurredAt: input.occurredAt,
        sameDateRetryMessage: 'Elegí otro horario disponible o escribí la opción que prefieras.',
        unavailableDateRetryMessage: 'Ese horario ya no sigue seleccionado. Elegí otra fecha para continuar.',
      });
    }

    if (confirmationIntent === 'CANCEL') {
      const cancelledSession = await updateSessionState(session.id, {
        state: WhatsAppBookingSessionState.CANCELLED,
        selectedSlotStart: null,
        selectedSlotEnd: null,
        lastInboundAt: input.occurredAt,
        metadataJson: mergeSessionMetadata(session, {
          slotSelectionStage: null,
          selectedSlotLabel: null,
          confirmationStage: null,
        }),
      });

      return buildHandledResponse({
        sessionId: cancelledSession.id,
        state: cancelledSession.state,
        replyText: 'Listo. Cancelamos esta operación y no vamos a generar ninguna solicitud. Si más adelante querés empezar de nuevo, escribí reservar.',
        metadata: { action: 'CANCEL_CONFIRMATION' },
      });
    }

    if (confirmationIntent !== 'CONFIRM') {
      return buildHandledResponse({
        sessionId: session.id,
        state: session.state,
        replyText: buildConfirmationPrompt({
          context: bookingFlowContext,
          session,
          retryMessage: 'No entendí tu respuesta. Elegí una de las opciones: 1 confirmar, 2 cambiar, 3 cancelar.',
        }),
        metadata: { action: 'RETRY_CONFIRMATION' },
      });
    }

    if (!session.selectedSucursalId || !session.selectedServiceId || !session.selectedSlotStart || !session.customerName) {
      return startBookingFlow({ sessionId: session.id, occurredAt: input.occurredAt, context: bookingFlowContext });
    }

    try {
      const selectedDate = String(sessionMetadata.selectedDate ?? '');
      const timeLabel = buildTimeLabelFromSlot(session) ?? 'el horario elegido';
      const autoConfirmEnabled = shouldAutoConfirmAssistantBooking(bookingFlowContext);
      const normalizedCustomerPhone = normalizeRequestPhone(session.customerPhone);
      const slotValidation = await revalidateSelectedSlot({
        context: bookingFlowContext,
        session,
      });

      if (!slotValidation.stillAvailable) {
        await recordBookingSessionObservability({
          sessionId: session.id,
          previousState: session.state,
          nextState: WhatsAppBookingSessionState.ASKING_SLOT,
          expired: false,
          expirationReason: null,
          selectedSlotWasStillAvailable: false,
          abandonedBeforeConfirmation: false,
          metadata: {
            action: 'SELECTED_SLOT_UNAVAILABLE_ON_CONFIRM',
            selectedDate: slotValidation.selectedDate ?? selectedDate,
          },
        });

        const resetResponse = await resetToSlotSelection({
          session,
          context: bookingFlowContext,
          occurredAt: input.occurredAt,
          sameDateRetryMessage: 'Ese horario ya no está disponible. Elegí otro horario cercano de la lista.',
          unavailableDateRetryMessage: 'Ese horario ya no está disponible. Elegí otra fecha para seguir.',
        });

        return {
          ...resetResponse,
          replyText: resetResponse.replyText
            ? `Ese horario ya no está disponible. Te muestro alternativas cercanas.\n\n${resetResponse.replyText}`
            : 'Ese horario ya no está disponible. Te muestro alternativas cercanas.',
          metadata: { action: 'RESET_UNAVAILABLE_SLOT' },
        };
      }

      await recordBookingSessionObservability({
        sessionId: session.id,
        previousState: session.state,
        nextState: autoConfirmEnabled ? WhatsAppBookingSessionState.BOOKING_CREATED : WhatsAppBookingSessionState.REQUEST_CREATED,
        expired: false,
        expirationReason: null,
        selectedSlotWasStillAvailable: true,
        abandonedBeforeConfirmation: false,
        metadata: {
          action: 'SELECTED_SLOT_CONFIRMED',
          selectedDate,
        },
      });

      if (autoConfirmEnabled && session.selectedProfessionalId) {
        const eligibility = await evaluateAssistantAutoConfirmEligibility({
          landing: bookingFlowContext.landing,
          sucursalId: session.selectedSucursalId,
          serviceId: session.selectedServiceId,
          barberId: session.selectedProfessionalId,
          requestedStartsAt: session.selectedSlotStart,
          customerPhone: normalizedCustomerPhone,
        });

        if (eligibility.kind === 'ASK_RESLOT') {
          const resetResponse = await resetToSlotSelection({
            session,
            context: bookingFlowContext,
            occurredAt: input.occurredAt,
            sameDateRetryMessage: 'Ese horario ya no se puede confirmar automáticamente. Elegí otro horario disponible.',
            unavailableDateRetryMessage: 'Ese horario ya no se puede confirmar automáticamente. Elegí otra fecha para seguir.',
          });

          return {
            ...resetResponse,
            replyText: resetResponse.replyText
              ? `${eligibility.message}\n\n${resetResponse.replyText}`
              : eligibility.message,
            metadata: { action: 'RESET_UNAVAILABLE_SLOT' },
          };
        }

        if (eligibility.kind === 'AUTO_CONFIRM') {
          const createdRequest = await createPendingRequestFromAssistantSession({
            context: bookingFlowContext,
            session,
            input,
          });
          const approval = await approvePublicBookingRequestToTurno({
            requestId: createdRequest.request.id,
            barberiaId: input.barberiaId,
            issuePortalAccess: true,
            auditAction: 'WHATSAPP_BOOKING_ASSISTANT_AUTO_CONFIRMED',
            auditMetadata: {
              turnoAutoConfirmed: true,
              source: 'whatsapp_booking_assistant',
            },
          });

          if (approval.ok) {
            const updatedSession = await updateSessionState(session.id, {
              state: WhatsAppBookingSessionState.BOOKING_CREATED,
              createdPublicBookingRequestId: createdRequest.request.id,
              createdTurnoId: approval.turno.id,
              lastInboundAt: input.occurredAt,
              metadataJson: mergeSessionMetadata(session, {
                confirmationStage: 'BOOKING_CREATED',
                createdPublicBookingRequestId: createdRequest.request.id,
                createdTurnoId: approval.turno.id,
                confirmedPortalUrl: approval.portalUrl,
              }),
            });

            await prisma.technicalAuditLog.create({
              data: {
                action: 'WHATSAPP_BOOKING_CONFIRMATION_RESULT',
                entityType: 'WhatsAppBookingSession',
                entityId: session.id,
                metadataJson: {
                  selectedSlot: session.selectedSlotStart.toISOString(),
                  availabilityRevalidated: true,
                  slotStillAvailable: true,
                  createdRequestId: createdRequest.request.id,
                  createdTurnoId: approval.turno.id,
                } satisfies Prisma.InputJsonValue,
              },
            });

            return buildHandledResponse({
              sessionId: updatedSession.id,
              state: updatedSession.state,
              replyText: buildBookingCreatedReply({
                context: bookingFlowContext,
                session: updatedSession,
                portalUrl: approval.portalUrl,
              }),
              metadata: {
                action: 'BOOKING_CREATED',
                createdTurnoId: approval.turno.id,
                publicBookingRequestId: createdRequest.request.id,
              },
            });
          }

          if (approval.code === 'OVERLAP_BLOCKED') {
            const resetResponse = await resetToSlotSelection({
              session,
              context: bookingFlowContext,
              occurredAt: input.occurredAt,
              sameDateRetryMessage: 'Ese horario ya no se puede confirmar automáticamente. Elegí otro horario disponible.',
              unavailableDateRetryMessage: 'Ese horario ya no se puede confirmar automáticamente. Elegí otra fecha para seguir.',
            });

            return {
              ...resetResponse,
              replyText: resetResponse.replyText
                ? `${approval.message}\n\n${resetResponse.replyText}`
                : approval.message,
              metadata: { action: 'RESET_UNAVAILABLE_SLOT' },
            };
          }

          const fallbackSession = await updateSessionState(session.id, {
            state: WhatsAppBookingSessionState.REQUEST_CREATED,
            createdPublicBookingRequestId: createdRequest.request.id,
            lastInboundAt: input.occurredAt,
            metadataJson: mergeSessionMetadata(session, {
              confirmationStage: 'REQUEST_CREATED',
              createdPublicBookingRequestId: createdRequest.request.id,
            }),
          });
          const portalUrl = await issuePortalUrlForPublicBookingRequest(input.barberiaId, createdRequest.request.id);
          const fallbackSessionWithPortal = await updateSessionState(fallbackSession.id, {
            metadataJson: mergeSessionMetadata(fallbackSession, {
              requestPortalUrl: portalUrl,
            }),
          });

          return buildHandledResponse({
            sessionId: fallbackSessionWithPortal.id,
            state: fallbackSessionWithPortal.state,
            replyText: buildRequestCreatedReply({ selectedDate, timeLabel, portalUrl }),
            metadata: {
              action: 'REQUEST_CREATED',
              publicBookingRequestId: createdRequest.request.id,
            },
          });
        }
      }

      const result = await createPendingRequestFromAssistantSession({
        context: bookingFlowContext,
        session,
        input,
      });

      const updatedSession = await updateSessionState(session.id, {
        state: WhatsAppBookingSessionState.REQUEST_CREATED,
        createdPublicBookingRequestId: result.request.id,
        lastInboundAt: input.occurredAt,
        metadataJson: mergeSessionMetadata(session, {
          confirmationStage: 'REQUEST_CREATED',
          createdPublicBookingRequestId: result.request.id,
        }),
      });
      await prisma.technicalAuditLog.create({
        data: {
          action: 'WHATSAPP_BOOKING_CONFIRMATION_RESULT',
          entityType: 'WhatsAppBookingSession',
          entityId: session.id,
          metadataJson: {
            selectedSlot: session.selectedSlotStart.toISOString(),
            availabilityRevalidated: true,
            slotStillAvailable: true,
            createdRequestId: result.request.id,
            createdTurnoId: null,
          } satisfies Prisma.InputJsonValue,
        },
      });
      const portalUrl = await issuePortalUrlForPublicBookingRequest(input.barberiaId, result.request.id);
      const updatedSessionWithPortal = await updateSessionState(updatedSession.id, {
        metadataJson: mergeSessionMetadata(updatedSession, {
          requestPortalUrl: portalUrl,
        }),
      });

      return buildHandledResponse({
        sessionId: updatedSessionWithPortal.id,
        state: updatedSessionWithPortal.state,
        replyText: buildRequestCreatedReply({ selectedDate, timeLabel, portalUrl }),
        metadata: {
          action: 'REQUEST_CREATED',
          publicBookingRequestId: result.request.id,
        },
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'No pudimos generar la solicitud.';
      if (message === 'El horario solicitado ya no está disponible.') {
        await recordBookingSessionObservability({
          sessionId: session.id,
          previousState: session.state,
          nextState: WhatsAppBookingSessionState.ASKING_SLOT,
          expired: false,
          expirationReason: null,
          selectedSlotWasStillAvailable: false,
          abandonedBeforeConfirmation: false,
          metadata: {
            action: 'SELECTED_SLOT_UNAVAILABLE_ON_CREATE',
          },
        });
        const resetResponse = await resetToSlotSelection({
          session,
          context: bookingFlowContext,
          occurredAt: input.occurredAt,
          sameDateRetryMessage: 'Ese horario ya no está disponible. Elegí otro horario de la lista.',
          unavailableDateRetryMessage: 'Ese horario ya no está disponible. Elegí otra fecha para seguir.',
        });

        return {
          ...resetResponse,
          replyText: resetResponse.replyText
            ? `Ese horario ya no está disponible.\n\n${resetResponse.replyText}`
            : 'Ese horario ya no está disponible.',
          metadata: { action: 'RESET_UNAVAILABLE_SLOT' },
        };
      }

      return buildHandledResponse({
        sessionId: session.id,
        state: session.state,
        replyText: `${message} Si querés, elegí 1 para confirmar, 2 para cambiar o 3 para cancelar.`,
        metadata: { action: 'REQUEST_CREATE_ERROR' },
      });
    }
  }

  if (session.state === WhatsAppBookingSessionState.REQUEST_CREATED && command !== 'BOOK' && command !== 'MENU') {
    return buildHandledResponse({
      sessionId: session.id,
      state: session.state,
      replyText: 'Tu solicitud ya fue recibida y ya la asociamos a este chat. Si querés iniciar otra reserva, escribí reservar.',
      metadata: { action: 'REQUEST_ALREADY_CREATED', publicBookingRequestId: session.createdPublicBookingRequestId },
    });
  }

  if (command === 'CANCEL') {
    const cancelledSession = await updateSessionState(session.id, {
      state: WhatsAppBookingSessionState.CANCELLED,
      selectedSucursalId: null,
      selectedServiceId: null,
      selectedProfessionalId: null,
      selectedAnyProfessional: false,
      createdPublicBookingRequestId: null,
      lastInboundAt: input.occurredAt,
      metadataJson: mergeSessionMetadata(session, {
        slotSelectionStage: null,
        selectedDate: null,
        dateSelectionPage: 0,
        dateOptions: null,
        slotPage: 0,
        slotOptions: null,
        selectedSlotLabel: null,
        confirmationStage: null,
      }),
    });

    return buildHandledResponse({
      sessionId: cancelledSession.id,
      state: cancelledSession.state,
      replyText: 'Listo. Frenamos el asistente por este chat. Si querés retomarlo más tarde, escribí reservar o ayuda.',
      metadata: { action: 'CANCEL' },
    });
  }

  if (session.state === WhatsAppBookingSessionState.ASKING_BRANCH) {
    const prompt = buildBranchPrompt(bookingFlowContext, 'Elegí una opción válida de sucursal para seguir.');
    const selectedBranch = resolveOptionSelection(text, prompt.options);
    if (!selectedBranch) {
      return buildHandledResponse({
        sessionId: session.id,
        state: session.state,
        replyText: prompt.replyText,
        metadata: {
          action: 'RETRY_BRANCH',
          branchOptionsCount: prompt.options.length,
          branchOptionsIds: prompt.options.map((option) => option.id),
        },
      });
    }

    const servicePrompt = buildServicePrompt(bookingFlowContext, selectedBranch.id);
    const updatedSession = await updateSessionState(session.id, {
      state: WhatsAppBookingSessionState.ASKING_SERVICE,
      selectedSucursalId: selectedBranch.id,
      selectedServiceId: null,
      selectedProfessionalId: null,
      selectedAnyProfessional: false,
      lastInboundAt: input.occurredAt,
    });

    return buildHandledResponse({
      sessionId: updatedSession.id,
      state: updatedSession.state,
      replyText: servicePrompt.replyText,
      metadata: { action: 'ASK_SERVICE', selectedSucursalId: selectedBranch.id },
    });
  }

  if (session.state === WhatsAppBookingSessionState.ASKING_SERVICE) {
    const selectedBranchId = session.selectedSucursalId ?? resolveBranchRequirement(bookingFlowContext.landing, null)?.id ?? null;
    if (!selectedBranchId) {
      return startBookingFlow({ sessionId: session.id, occurredAt: input.occurredAt, context: bookingFlowContext });
    }

    const prompt = buildServicePrompt(bookingFlowContext, selectedBranchId, 'Elegí un servicio válido para seguir.');
    const selectedService = resolveOptionSelection(text, prompt.options);
    if (!selectedService) {
      return buildHandledResponse({
        sessionId: session.id,
        state: session.state,
        replyText: prompt.replyText,
        metadata: { action: 'RETRY_SERVICE' },
      });
    }

    const professionalPrompt = buildProfessionalPrompt(bookingFlowContext, selectedBranchId, selectedService.id);
    if (professionalPrompt.options.length === 0) {
      return buildHandledResponse({
        sessionId: session.id,
        state: session.state,
        replyText: 'Ese servicio no tiene profesionales disponibles para reserva pública en este momento. Elegí otro servicio.',
        metadata: { action: 'RETRY_SERVICE' },
      });
    }

    const updatedSession = await updateSessionState(session.id, {
      state: WhatsAppBookingSessionState.ASKING_PROFESSIONAL,
      selectedSucursalId: selectedBranchId,
      selectedServiceId: selectedService.id,
      selectedProfessionalId: null,
      selectedAnyProfessional: false,
      lastInboundAt: input.occurredAt,
    });

    return buildHandledResponse({
      sessionId: updatedSession.id,
      state: updatedSession.state,
      replyText: professionalPrompt.replyText,
      metadata: {
        action: 'ASK_PROFESSIONAL',
        selectedSucursalId: selectedBranchId,
        selectedServiceId: selectedService.id,
      },
    });
  }

  if (session.state === WhatsAppBookingSessionState.ASKING_PROFESSIONAL) {
    const selectedBranchId = session.selectedSucursalId;
    const selectedServiceId = session.selectedServiceId;
    if (!selectedBranchId || !selectedServiceId) {
      return startBookingFlow({ sessionId: session.id, occurredAt: input.occurredAt, context: bookingFlowContext });
    }

    const prompt = buildProfessionalPrompt(bookingFlowContext, selectedBranchId, selectedServiceId, 'Elegí un profesional válido para seguir.');
    const selectedProfessional = resolveOptionSelection(text, prompt.options);
    if (!selectedProfessional) {
      return buildHandledResponse({
        sessionId: session.id,
        state: session.state,
        replyText: prompt.replyText,
        metadata: { action: 'RETRY_PROFESSIONAL' },
      });
    }

    const branch = resolveBranchRequirement(bookingFlowContext.landing, selectedBranchId);
    if (!branch) {
      return startBookingFlow({ sessionId: session.id, occurredAt: input.occurredAt, context: bookingFlowContext });
    }

    const service = resolveServicesForLanding(bookingFlowContext.landing, branch).find((item) => item.serviceId === selectedServiceId && item.isPublicBookable);
    if (!service) {
      const servicePrompt = buildServicePrompt(bookingFlowContext, selectedBranchId, 'Ese servicio ya no está disponible. Elegí otro servicio.');
      const resetSession = await updateSessionState(session.id, {
        state: WhatsAppBookingSessionState.ASKING_SERVICE,
        selectedServiceId: null,
        selectedProfessionalId: null,
        selectedAnyProfessional: false,
        lastInboundAt: input.occurredAt,
      });

      return buildHandledResponse({
        sessionId: resetSession.id,
        state: resetSession.state,
        replyText: servicePrompt.replyText,
        metadata: { action: 'ASK_SERVICE' },
      });
    }

    const updatedSession = await updateSessionState(session.id, {
      state: WhatsAppBookingSessionState.ASKING_SLOT,
      selectedProfessionalId: selectedProfessional.id === 'ANY' ? null : selectedProfessional.id,
      selectedAnyProfessional: selectedProfessional.id === 'ANY',
      selectedSlotStart: null,
      selectedSlotEnd: null,
      lastInboundAt: input.occurredAt,
      metadataJson: mergeSessionMetadata(session, {
        slotSelectionStage: 'ASKING_DATE',
        selectedDate: null,
        dateSelectionPage: 0,
        dateOptions: buildDateOptions(input.occurredAt, 0).map((option) => ({
          id: option.id,
          label: option.label,
          date: option.date,
          aliases: option.aliases ?? [],
        })) as unknown as Prisma.JsonValue,
        slotPage: 0,
      }),
    });
    const professionalLabel = selectedProfessional.id === 'ANY' ? 'cualquier profesional disponible' : selectedProfessional.label;

    return buildHandledResponse({
      sessionId: updatedSession.id,
      state: updatedSession.state,
      replyText: [
        `Perfecto. Elegiste ${service.name} con ${professionalLabel} en ${branch.nombre}.`,
        '',
        buildDatePrompt({
          occurredAt: input.occurredAt,
          options: buildDateOptions(input.occurredAt, 0),
          page: 0,
        }),
      ].join('\n'),
      metadata: {
        action: 'ASK_SLOT_DATE',
        selectedSucursalId: selectedBranchId,
        selectedServiceId: selectedServiceId,
        selectedProfessionalId: updatedSession.selectedProfessionalId,
        selectedAnyProfessional: updatedSession.selectedAnyProfessional,
      },
    });
  }

  if (session.state === WhatsAppBookingSessionState.ASKING_SLOT || session.state === WhatsAppBookingSessionState.READY_FOR_SLOT_SELECTION) {
    const sessionMetadata = getSessionMetadataRecord(session.metadataJson);
    const slotSelectionStage = typeof sessionMetadata.slotSelectionStage === 'string'
      ? sessionMetadata.slotSelectionStage
      : 'ASKING_DATE';

    if (slotSelectionStage === 'ASKING_DATE') {
      const currentDatePage = typeof sessionMetadata.dateSelectionPage === 'number'
        ? sessionMetadata.dateSelectionPage
        : 0;
      const storedDateOptions = parseStoredDateOptions(sessionMetadata.dateOptions as Prisma.JsonValue | null | undefined);
      const dateOptions = storedDateOptions.length > 0
        ? storedDateOptions
        : buildDateOptions(input.occurredAt, currentDatePage);
      const dateSelection = resolveDateSelection(text, dateOptions, input.occurredAt);

      if (dateSelection.kind === 'MORE_DATES') {
        const nextDatePage = currentDatePage + 1;
        const nextDateOptions = buildDateOptions(input.occurredAt, nextDatePage);
        const updatedSession = await updateSessionState(session.id, {
          lastInboundAt: input.occurredAt,
          metadataJson: mergeSessionMetadata(session, {
            dateSelectionPage: nextDatePage,
            dateOptions: nextDateOptions.map((option) => ({
              id: option.id,
              label: option.label,
              date: option.date,
              aliases: option.aliases ?? [],
            })) as unknown as Prisma.JsonValue,
          }),
        });

        return buildHandledResponse({
          sessionId: updatedSession.id,
          state: updatedSession.state,
          replyText: buildDatePrompt({
            occurredAt: input.occurredAt,
            options: nextDateOptions,
            page: nextDatePage,
          }),
          metadata: { action: 'ASK_SLOT_DATE_MORE' },
        });
      }

      const selectedDate = dateSelection.kind === 'DATE' ? dateSelection.date : null;
      if (!selectedDate || !isValidDateOnly(selectedDate) || isPastDateSelection(selectedDate, input.occurredAt)) {
        return buildHandledResponse({
          sessionId: session.id,
          state: session.state,
          replyText: buildDatePrompt({
            occurredAt: input.occurredAt,
            options: dateOptions,
            page: currentDatePage,
            retryMessage: 'Escribí una fecha válida de hoy en adelante para seguir.',
          }),
          metadata: { action: 'RETRY_SLOT_DATE' },
        });
      }

      let availability;
      try {
        availability = await buildAvailabilityForSession({
          context: bookingFlowContext,
          session,
          date: selectedDate,
        });
        await prisma.technicalAuditLog.create({
          data: {
            action: 'WHATSAPP_BOOKING_SLOT_GENERATION',
            entityType: 'WhatsAppBookingSession',
            entityId: session.id,
            metadataJson: {
              accountId: input.accountId,
              barberiaId: input.barberiaId,
              whatsappChannelId: input.whatsappChannelId,
              professionalId: session.selectedAnyProfessional ? null : session.selectedProfessionalId,
              serviceId: session.selectedServiceId,
              sucursalId: session.selectedSucursalId,
              date: selectedDate,
              serviceDuration: availability.totalDurationMinutes,
              candidateSlotsCount: availability.observability?.candidateSlotsCount ?? null,
              blockedByTurnosCount: availability.observability?.blockedByTurnosCount ?? null,
              blockedByRequestsCount: availability.observability?.blockedByRequestsCount ?? null,
              returnedSlotsCount: availability.observability?.returnedSlotsCount ?? null,
            } satisfies Prisma.InputJsonValue,
          },
        });
      } catch (error) {
        return buildHandledResponse({
          sessionId: session.id,
          state: session.state,
          replyText: error instanceof Error ? error.message : 'No pudimos obtener la disponibilidad para esa fecha.',
          metadata: { action: 'SLOT_AVAILABILITY_ERROR' },
        });
      }

      const slotOptions = buildSlotOptions(availability.slots, selectedDate);
      if (slotOptions.length === 0) {
        return buildHandledResponse({
          sessionId: session.id,
          state: session.state,
          replyText: [
            `No encontramos horarios disponibles para ${formatDateLabel(selectedDate)}.`,
            '',
            buildDatePrompt({
              occurredAt: input.occurredAt,
              options: dateOptions,
              page: currentDatePage,
              retryMessage: 'Probá con otra fecha.',
            }),
          ].join('\n'),
          metadata: { action: 'NO_SLOTS_FOR_DATE', selectedDate },
        });
      }

      const updatedSession = await updateSessionState(session.id, {
        state: WhatsAppBookingSessionState.ASKING_SLOT,
        lastInboundAt: input.occurredAt,
        metadataJson: mergeSessionMetadata(session, {
          slotSelectionStage: 'ASKING_SLOT',
          selectedDate,
          dateSelectionPage: currentDatePage,
          dateOptions: dateOptions.map((option) => ({
            id: option.id,
            label: option.label,
            date: option.date,
            aliases: option.aliases ?? [],
          })) as unknown as Prisma.JsonValue,
          slotPage: 0,
          slotOptions: slotOptions.map((slot) => ({
            id: slot.id,
            label: slot.label,
            startsAt: slot.startsAt.toISOString(),
            endsAt: slot.endsAt.toISOString(),
            professionalId: slot.professionalId,
            professionalName: slot.professionalName,
          })) as unknown as Prisma.JsonValue,
        }),
      });

      return buildHandledResponse({
        sessionId: updatedSession.id,
        state: updatedSession.state,
        replyText: buildSlotPrompt({ date: selectedDate, options: slotOptions, page: 0 }),
        metadata: { action: 'ASK_SLOT', selectedDate },
      });
    }

    const slotOptions = parseStoredSlotOptions(sessionMetadata.slotOptions as Prisma.JsonValue | null | undefined);

    const slotPage = typeof sessionMetadata.slotPage === 'number'
      ? sessionMetadata.slotPage
      : 0;
    const pageStart = Math.max(0, slotPage) * SLOT_OPTION_PAGE_SIZE;
    const visibleSlotOptions = slotOptions.slice(pageStart, pageStart + SLOT_OPTION_PAGE_SIZE);
    const normalizedSlotText = normalizeComparableText(text);

    if ((normalizedSlotText === 'ver mas horarios' || normalizedSlotText === 'mas horarios' || (/^\d+$/.test(normalizedSlotText) && Number(normalizedSlotText) === visibleSlotOptions.length + 1))
      && pageStart + SLOT_OPTION_PAGE_SIZE < slotOptions.length) {
      const nextSlotPage = slotPage + 1;
      const updatedSession = await updateSessionState(session.id, {
        lastInboundAt: input.occurredAt,
        metadataJson: mergeSessionMetadata(session, {
          slotPage: nextSlotPage,
        }),
      });

      return buildHandledResponse({
        sessionId: updatedSession.id,
        state: updatedSession.state,
        replyText: buildSlotPrompt({
          date: String(sessionMetadata.selectedDate ?? ''),
          options: slotOptions,
          page: nextSlotPage,
        }),
        metadata: { action: 'ASK_SLOT_MORE', selectedDate: String(sessionMetadata.selectedDate ?? '') },
      });
    }

    const selectedSlot = resolveOptionSelection(text, visibleSlotOptions.map((slot) => ({ id: slot.id, label: slot.label })));
    if (!selectedSlot) {
      return buildHandledResponse({
        sessionId: session.id,
        state: session.state,
        replyText: buildSlotPrompt({
          date: String(sessionMetadata.selectedDate ?? ''),
          options: slotOptions,
          page: slotPage,
          retryMessage: 'Elegí un horario válido para seguir.',
        }),
        metadata: { action: 'RETRY_SLOT' },
      });
    }

    const resolvedSlot = slotOptions.find((slot) => slot.id === selectedSlot.id) ?? null;
    if (!resolvedSlot) {
      return buildHandledResponse({
        sessionId: session.id,
        state: session.state,
        replyText: buildDatePrompt({
          occurredAt: input.occurredAt,
          options: buildDateOptions(input.occurredAt, 0),
          page: 0,
          retryMessage: 'Tuvimos que reiniciar la selección de horarios. Elegí la fecha de nuevo.',
        }),
        metadata: { action: 'RESET_SLOT_DATE' },
      });
    }

    const updatedSession = await updateSessionState(session.id, {
      state: WhatsAppBookingSessionState.ASKING_CONFIRMATION,
      selectedSlotStart: resolvedSlot.startsAt,
      selectedSlotEnd: resolvedSlot.endsAt,
      selectedProfessionalId: session.selectedAnyProfessional ? resolvedSlot.professionalId : session.selectedProfessionalId,
      lastInboundAt: input.occurredAt,
      metadataJson: mergeSessionMetadata(session, {
        slotSelectionStage: 'SELECTED_SLOT',
        selectedDate: String(sessionMetadata.selectedDate ?? ''),
        slotPage,
        slotOptions: null,
        selectedSlotLabel: resolvedSlot.label,
          confirmationStage: sessionMetadata.existingBookingActionMode === 'CHANGE'
            ? 'ASKING_CONFIRMATION'
            : hasUsableCustomerName(session.customerName)
              ? 'ASKING_NAME_CONFIRMATION'
              : 'ASKING_NAME',
      }),
    });

    const confirmationPrompt = sessionMetadata.existingBookingActionMode === 'CHANGE'
      ? buildExistingBookingChangeConfirmationPrompt({
        booking: buildExistingBookingSummaryFromMetadata(sessionMetadata) ?? {
          id: 'existing-booking',
          sourceId: 'existing-booking',
          type: 'PUBLIC_BOOKING_REQUEST',
          status: 'PENDING',
          requestId: typeof sessionMetadata.existingBookingRequestId === 'string' ? sessionMetadata.existingBookingRequestId : null,
          turnoId: typeof sessionMetadata.existingBookingTurnoId === 'string' ? sessionMetadata.existingBookingTurnoId : null,
          startsAt: new Date(String(sessionMetadata.existingBookingStartsAt ?? resolvedSlot.startsAt.toISOString())),
          endsAt: new Date(String(sessionMetadata.existingBookingEndsAt ?? resolvedSlot.endsAt.toISOString())),
          branchName: String(sessionMetadata.existingBookingBranchName ?? ''),
          serviceName: String(sessionMetadata.existingBookingServiceName ?? ''),
          professionalName: String(sessionMetadata.existingBookingProfessionalName ?? ''),
          customerName: typeof sessionMetadata.existingBookingCustomerName === 'string' ? sessionMetadata.existingBookingCustomerName : null,
          managementUrl: typeof sessionMetadata.existingBookingPortalUrl === 'string' ? sessionMetadata.existingBookingPortalUrl : null,
          managementRequestId: typeof sessionMetadata.existingBookingRequestId === 'string' ? sessionMetadata.existingBookingRequestId : null,
          subjectLabel: String(sessionMetadata.existingBookingSubjectLabel ?? 'Veo que ya tenés una reserva próxima:'),
        },
        context: bookingFlowContext,
        session: updatedSession,
      })
      : hasUsableCustomerName(updatedSession.customerName)
        ? buildCustomerNameConfirmationPrompt(updatedSession.customerName ?? '')
        : buildCustomerNamePrompt();

    return buildHandledResponse({
      sessionId: updatedSession.id,
      state: updatedSession.state,
      replyText: confirmationPrompt,
      metadata: {
        action: 'ASK_CONFIRMATION',
        selectedSlotStart: resolvedSlot.startsAt.toISOString(),
        selectedSlotEnd: resolvedSlot.endsAt.toISOString(),
        selectedProfessionalId: updatedSession.selectedProfessionalId,
      },
    });
  }

  if (session.state === WhatsAppBookingSessionState.CANCELLED) {
    return buildHandledResponse({ sessionId: session.id, state: session.state, replyText: null });
  }

  const shouldShowMenu = !existingSession || command === 'MENU' || command === 'NONE';

  if (!shouldShowMenu) {
    return buildHandledResponse({ sessionId: session.id, state: session.state, replyText: null });
  }

  const startedSession = await updateSessionState(session.id, {
    state: WhatsAppBookingSessionState.STARTED,
    selectedSucursalId: null,
    selectedServiceId: null,
    selectedProfessionalId: null,
    selectedAnyProfessional: false,
    selectedSlotStart: null,
    selectedSlotEnd: null,
    createdPublicBookingRequestId: null,
    metadataJson: mergeSessionMetadata(session, {
      slotSelectionStage: null,
      selectedDate: null,
      dateSelectionPage: 0,
      dateOptions: null,
      slotPage: 0,
      slotOptions: null,
      selectedSlotLabel: null,
      confirmationStage: null,
    }),
  });

  return buildHandledResponse({
    sessionId: startedSession.id,
    state: startedSession.state,
    replyText: buildInitialMenu(menuContext),
    metadata: {
      action: 'SHOW_MENU',
      source: startedSession.source,
      sourceCode: startedSession.sourceCode,
    },
  });
}