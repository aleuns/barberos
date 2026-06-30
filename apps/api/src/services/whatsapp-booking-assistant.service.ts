import { Prisma, WhatsAppBookingSessionSource, WhatsAppBookingSessionState } from '@prisma/client';
import { DEFAULT_BUSINESS_TIME_ZONE, getLocalDateString } from '@barberos/shared';
import { prisma } from '../lib/prisma';
import { createWhatsAppAssistantHandoffNotifications } from './notifications';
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

const SESSION_EXPIRY_MINUTES = 24 * 60;
const sourceCodePattern = /\b(?:origen|source|c[oó]digo\s+de\s+origen)[:\s-]*(LANDING_WHATSAPP|CTWA_AD|ORGANIC_WHATSAPP)\b/i;

type AssistantCommand = 'BOOK' | 'MENU' | 'HANDOFF' | 'CANCEL' | 'NONE';

type AssistantFlowContext = {
  businessName: string;
  landing: LoadedPublicLanding;
};

type AssistantOption = {
  id: string;
  label: string;
  aliases?: string[];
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

  if (['1', 'reservar', 'reserva', 'turno', 'turnos', 'sacar turno', 'agendar'].some((token) => normalized === token || normalized.includes(token))) {
    return 'BOOK';
  }

  if (['2', 'ayuda', 'menu', 'inicio'].some((token) => normalized === token || normalized.includes(token))) {
    return 'MENU';
  }

  return 'NONE';
}

function buildInitialMenu(businessName: string) {
  return [
    `Hola, soy el asistente de turnos de ${businessName}.`,
    '',
    'Elegí una opción:',
    '1. Reservar turno',
    '2. Ver o gestionar mi turno',
    '3. Hablar con una persona',
    '',
    'También podés escribir: reservar, turno, humano, ayuda o cancelar.',
  ].join('\n');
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

function buildDatePrompt(occurredAt: Date, retryMessage?: string) {
  const today = getLocalDateString(occurredAt, DEFAULT_BUSINESS_TIME_ZONE);
  const lines = [
    '¿Para qué fecha querés buscar horarios?',
    '',
    'Podés escribir hoy, mañana o una fecha como YYYY-MM-DD o DD/MM.',
    `Ejemplos: ${formatDatePromptExamples(today)}.`,
  ];

  if (retryMessage) {
    lines.push('', retryMessage);
  }

  return lines.join('\n');
}

function buildSlotOptions(slots: Array<{ horaInicio: string; horaFin: string; professionalId: string; professionalName: string; status: 'AVAILABLE' | 'UNAVAILABLE' }>, date: string) {
  return slots
    .filter((slot) => slot.status === 'AVAILABLE')
    .slice(0, 8)
    .map((slot) => ({
      id: `${date}T${slot.horaInicio}`,
      label: `${slot.horaInicio} con ${slot.professionalName}`,
      startsAt: new Date(`${date}T${slot.horaInicio}:00.000Z`),
      endsAt: new Date(`${date}T${slot.horaFin}:00.000Z`),
      professionalId: slot.professionalId,
      professionalName: slot.professionalName,
    })) satisfies AssistantSlotOption[];
}

function buildSlotPrompt(date: string, options: AssistantSlotOption[], retryMessage?: string) {
  const lines = [`Estos son los próximos horarios para ${formatDateLabel(date)}:`, ''];

  for (const [index, option] of options.entries()) {
    lines.push(`${index + 1}. ${option.label}`);
  }

  if (retryMessage) {
    lines.push('', retryMessage);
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
  const lines = ['Antes de generar la solicitud necesito tu nombre y apellido.'];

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
}) {
  return `Listo. Tu solicitud quedó registrada para ${formatDateLabel(params.selectedDate)} a las ${params.timeLabel}. Ya avisamos al salón y te van a responder por este WhatsApp.`;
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
          replyText: buildSlotPrompt(selectedDate, slotOptions, params.sameDateRetryMessage),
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
      slotOptions: null,
      selectedSlotLabel: null,
      confirmationStage: null,
    }),
  });

  return buildHandledResponse({
    sessionId: updatedSession.id,
    state: updatedSession.state,
    replyText: buildDatePrompt(params.occurredAt, params.unavailableDateRetryMessage ?? 'Elegí otra fecha para seguir.'),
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
}) {
  if (!params.session.selectedSucursalId || !params.session.selectedServiceId || !params.session.selectedSlotStart || !params.session.customerName) {
    throw new Error('La sesión no tiene suficientes datos para generar la solicitud.');
  }

  const result = await createPublicBookingRequest({
    landing: params.context.landing,
    sucursalId: params.session.selectedSucursalId,
    serviceId: params.session.selectedServiceId,
    barberId: params.session.selectedAnyProfessional ? null : params.session.selectedProfessionalId,
    requestedStartsAt: params.session.selectedSlotStart,
    customerName: normalizeCustomerName(params.session.customerName),
    customerPhone: normalizeRequestPhone(params.session.customerPhone),
    customerEmail: null,
    message: 'Solicitud generada desde el asistente de reservas por WhatsApp ACCOUNT.',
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

  return {
    businessName: landingConfig.title?.trim()
      || landingConfig.barberia.cuenta?.businessName?.trim()
      || landingConfig.barberia.nombre,
    landing,
  } satisfies AssistantFlowContext;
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
  return prisma.whatsAppBookingSession.update({ where: { id: sessionId }, data });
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
        slotOptions: null,
        selectedSlotLabel: null,
        confirmationStage: null,
      }),
    });

    return buildHandledResponse({
      sessionId: session.id,
      state: session.state,
      replyText: prompt.replyText,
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
      slotOptions: null,
      selectedSlotLabel: null,
      confirmationStage: null,
    }),
  });

  return buildHandledResponse({
    sessionId: session.id,
    state: session.state,
    replyText: prompt.replyText,
    metadata: { action: 'ASK_SERVICE', selectedSucursalId: initialBranch.id },
  });
}

export async function handleAccountWhatsAppBookingAssistantInbound(input: HandleAccountWhatsAppBookingAssistantInput) {
  const flowContext = await loadAssistantFlowContext(input.barberiaId);
  if (!flowContext) {
    return { handled: false as const };
  }

  const text = normalizeText(input.text);
  const source = resolveSessionSource(text, null);
  const whatsappIdentityType = resolveWhatsAppIdentityType({
    whatsappContactId: input.whatsappContactId,
    phoneNumber: input.phoneNumber,
  });

  const existingSession = await prisma.whatsAppBookingSession.findUnique({ where: { threadId: input.threadId } });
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

  const session = await prisma.whatsAppBookingSession.upsert({
    where: { threadId: input.threadId },
    create: {
      threadId: input.threadId,
      accountId: input.accountId,
      barberiaId: input.barberiaId,
      whatsappChannelId: input.whatsappChannelId,
      customerWaId: input.whatsappContactId ?? input.waId,
      customerPhone: input.phoneNumber,
      customerName: input.displayName,
      source: source.source,
      sourceCode: source.sourceCode,
      state: WhatsAppBookingSessionState.STARTED,
      selectedSucursalId: null,
      selectedServiceId: null,
      selectedProfessionalId: null,
      selectedAnyProfessional: false,
      lastInboundMessageId: input.inboundMessageId,
      lastInboundAt: input.occurredAt,
      expiresAt: addMinutes(input.occurredAt, SESSION_EXPIRY_MINUTES),
      metadataJson: inboundMetadata,
    },
    update: {
      customerWaId: input.whatsappContactId ?? input.waId,
      customerPhone: input.phoneNumber,
      customerName: input.displayName,
      source: existingSession?.source && existingSession.source !== WhatsAppBookingSessionSource.UNKNOWN ? existingSession.source : source.source,
      sourceCode: existingSession?.sourceCode ?? source.sourceCode,
      lastInboundMessageId: input.inboundMessageId,
      lastInboundAt: input.occurredAt,
      expiresAt: addMinutes(input.occurredAt, SESSION_EXPIRY_MINUTES),
      metadataJson: inboundMetadata,
    },
  });

  if (session.state === WhatsAppBookingSessionState.HANDED_TO_HUMAN) {
    return buildHandledResponse({ sessionId: session.id, state: session.state, replyText: null });
  }

  const command = resolveCommand(text);

  if (session.state === WhatsAppBookingSessionState.BOOKING_CREATED && command !== 'BOOK' && command !== 'MENU') {
    const sessionMetadata = getSessionMetadataRecord(session.metadataJson);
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
    const handedSession = await updateSessionState(session.id, {
      state: WhatsAppBookingSessionState.HANDED_TO_HUMAN,
      handedToHumanAt: input.occurredAt,
      lastInboundAt: input.occurredAt,
    });

    await createWhatsAppAssistantHandoffNotifications(prisma, {
      barberiaId: input.barberiaId,
      cuentaId: input.accountId,
      sessionId: session.id,
      customerName: input.displayName,
      customerPhone: input.phoneNumber,
      messagePreview: text,
      occurredAt: input.occurredAt,
    });

    return buildHandledResponse({
      sessionId: handedSession.id,
      state: handedSession.state,
      replyText: 'Te derivamos con una persona del salón. Desde ahora dejamos de automatizar esta conversación en este chat.',
      metadata: { action: 'HANDOFF' },
    });
  }

  if (session.state === WhatsAppBookingSessionState.ASKING_CONFIRMATION) {
    const sessionMetadata = getSessionMetadataRecord(session.metadataJson);
    const confirmationStage = typeof sessionMetadata.confirmationStage === 'string'
      ? sessionMetadata.confirmationStage
      : hasUsableCustomerName(session.customerName)
        ? 'ASKING_CONFIRMATION'
        : 'ASKING_NAME';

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
          context: flowContext,
          session: updatedSession,
        }),
        metadata: { action: 'ASK_CONFIRMATION' },
      });
    }

    const confirmationIntent = resolveConfirmationIntent(text);
    if (confirmationIntent === 'CHANGE') {
      return resetToSlotSelection({
        session,
        context: flowContext,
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
          context: flowContext,
          session,
          retryMessage: 'No entendí tu respuesta. Elegí una de las opciones: 1 confirmar, 2 cambiar, 3 cancelar.',
        }),
        metadata: { action: 'RETRY_CONFIRMATION' },
      });
    }

    if (!session.selectedSucursalId || !session.selectedServiceId || !session.selectedSlotStart || !session.customerName) {
      return startBookingFlow({ sessionId: session.id, occurredAt: input.occurredAt, context: flowContext });
    }

    try {
      const selectedDate = String(sessionMetadata.selectedDate ?? '');
      const timeLabel = buildTimeLabelFromSlot(session) ?? 'el horario elegido';
      const autoConfirmEnabled = shouldAutoConfirmAssistantBooking(flowContext);
      const normalizedCustomerPhone = normalizeRequestPhone(session.customerPhone);

      if (autoConfirmEnabled && session.selectedProfessionalId) {
        const eligibility = await evaluateAssistantAutoConfirmEligibility({
          landing: flowContext.landing,
          sucursalId: session.selectedSucursalId,
          serviceId: session.selectedServiceId,
          barberId: session.selectedProfessionalId,
          requestedStartsAt: session.selectedSlotStart,
          customerPhone: normalizedCustomerPhone,
        });

        if (eligibility.kind === 'ASK_RESLOT') {
          const resetResponse = await resetToSlotSelection({
            session,
            context: flowContext,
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
            context: flowContext,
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

            return buildHandledResponse({
              sessionId: updatedSession.id,
              state: updatedSession.state,
              replyText: buildBookingCreatedReply({
                context: flowContext,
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
              context: flowContext,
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

          return buildHandledResponse({
            sessionId: fallbackSession.id,
            state: fallbackSession.state,
            replyText: buildRequestCreatedReply({ selectedDate, timeLabel }),
            metadata: {
              action: 'REQUEST_CREATED',
              publicBookingRequestId: createdRequest.request.id,
            },
          });
        }
      }

      const result = await createPendingRequestFromAssistantSession({
        context: flowContext,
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

      return buildHandledResponse({
        sessionId: updatedSession.id,
        state: updatedSession.state,
        replyText: buildRequestCreatedReply({ selectedDate, timeLabel }),
        metadata: {
          action: 'REQUEST_CREATED',
          publicBookingRequestId: result.request.id,
        },
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'No pudimos generar la solicitud.';
      if (message === 'El horario solicitado ya no está disponible.') {
        const resetResponse = await resetToSlotSelection({
          session,
          context: flowContext,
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
    const prompt = buildBranchPrompt(flowContext, 'Elegí una opción válida de sucursal para seguir.');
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

    const servicePrompt = buildServicePrompt(flowContext, selectedBranch.id);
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
    const selectedBranchId = session.selectedSucursalId ?? resolveBranchRequirement(flowContext.landing, null)?.id ?? null;
    if (!selectedBranchId) {
      return startBookingFlow({ sessionId: session.id, occurredAt: input.occurredAt, context: flowContext });
    }

    const prompt = buildServicePrompt(flowContext, selectedBranchId, 'Elegí un servicio válido para seguir.');
    const selectedService = resolveOptionSelection(text, prompt.options);
    if (!selectedService) {
      return buildHandledResponse({
        sessionId: session.id,
        state: session.state,
        replyText: prompt.replyText,
        metadata: { action: 'RETRY_SERVICE' },
      });
    }

    const professionalPrompt = buildProfessionalPrompt(flowContext, selectedBranchId, selectedService.id);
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
      return startBookingFlow({ sessionId: session.id, occurredAt: input.occurredAt, context: flowContext });
    }

    const prompt = buildProfessionalPrompt(flowContext, selectedBranchId, selectedServiceId, 'Elegí un profesional válido para seguir.');
    const selectedProfessional = resolveOptionSelection(text, prompt.options);
    if (!selectedProfessional) {
      return buildHandledResponse({
        sessionId: session.id,
        state: session.state,
        replyText: prompt.replyText,
        metadata: { action: 'RETRY_PROFESSIONAL' },
      });
    }

    const branch = resolveBranchRequirement(flowContext.landing, selectedBranchId);
    if (!branch) {
      return startBookingFlow({ sessionId: session.id, occurredAt: input.occurredAt, context: flowContext });
    }

    const service = resolveServicesForLanding(flowContext.landing, branch).find((item) => item.serviceId === selectedServiceId && item.isPublicBookable);
    if (!service) {
      const servicePrompt = buildServicePrompt(flowContext, selectedBranchId, 'Ese servicio ya no está disponible. Elegí otro servicio.');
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
      }),
    });
    const professionalLabel = selectedProfessional.id === 'ANY' ? 'cualquier profesional disponible' : selectedProfessional.label;

    return buildHandledResponse({
      sessionId: updatedSession.id,
      state: updatedSession.state,
      replyText: [
        `Perfecto. Elegiste ${service.name} con ${professionalLabel} en ${branch.nombre}.`,
        '',
        buildDatePrompt(input.occurredAt),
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
      const selectedDate = parseDateSelection(text, input.occurredAt);
      if (!selectedDate || !isValidDateOnly(selectedDate) || isPastDateSelection(selectedDate, input.occurredAt)) {
        return buildHandledResponse({
          sessionId: session.id,
          state: session.state,
          replyText: buildDatePrompt(input.occurredAt, 'Escribí una fecha válida de hoy en adelante para seguir.'),
          metadata: { action: 'RETRY_SLOT_DATE' },
        });
      }

      let availability;
      try {
        availability = await buildAvailabilityForSession({
          context: flowContext,
          session,
          date: selectedDate,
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
            buildDatePrompt(input.occurredAt, 'Probá con otra fecha.'),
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
        replyText: buildSlotPrompt(selectedDate, slotOptions),
        metadata: { action: 'ASK_SLOT', selectedDate },
      });
    }

    const rawSlotOptions = Array.isArray(sessionMetadata.slotOptions)
      ? sessionMetadata.slotOptions as Array<Record<string, unknown>>
      : [];
    const slotOptions: AssistantSlotOption[] = rawSlotOptions
      .map((slot) => {
        if (
          typeof slot.id !== 'string'
          || typeof slot.label !== 'string'
          || typeof slot.startsAt !== 'string'
          || typeof slot.endsAt !== 'string'
          || typeof slot.professionalId !== 'string'
          || typeof slot.professionalName !== 'string'
        ) {
          return null;
        }

        return {
          id: slot.id,
          label: slot.label,
          startsAt: new Date(slot.startsAt),
          endsAt: new Date(slot.endsAt),
          professionalId: slot.professionalId,
          professionalName: slot.professionalName,
        } satisfies AssistantSlotOption;
      })
      .filter((slot): slot is AssistantSlotOption => Boolean(slot));

    const selectedSlot = resolveOptionSelection(text, slotOptions.map((slot) => ({ id: slot.id, label: slot.label })));
    if (!selectedSlot) {
      return buildHandledResponse({
        sessionId: session.id,
        state: session.state,
        replyText: buildSlotPrompt(String(sessionMetadata.selectedDate ?? ''), slotOptions, 'Elegí un horario válido para seguir.'),
        metadata: { action: 'RETRY_SLOT' },
      });
    }

    const resolvedSlot = slotOptions.find((slot) => slot.id === selectedSlot.id) ?? null;
    if (!resolvedSlot) {
      return buildHandledResponse({
        sessionId: session.id,
        state: session.state,
        replyText: buildDatePrompt(input.occurredAt, 'Tuvimos que reiniciar la selección de horarios. Elegí la fecha de nuevo.'),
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
        slotOptions: null,
        selectedSlotLabel: resolvedSlot.label,
        confirmationStage: hasUsableCustomerName(session.customerName) ? 'ASKING_CONFIRMATION' : 'ASKING_NAME',
      }),
    });

    const confirmationPrompt = hasUsableCustomerName(updatedSession.customerName)
      ? buildConfirmationPrompt({
        context: flowContext,
        session: updatedSession,
      })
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

  if (command === 'BOOK') {
    return startBookingFlow({ sessionId: session.id, occurredAt: input.occurredAt, context: flowContext });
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
      slotOptions: null,
      selectedSlotLabel: null,
      confirmationStage: null,
    }),
  });

  return buildHandledResponse({
    sessionId: startedSession.id,
    state: startedSession.state,
    replyText: buildInitialMenu(flowContext.businessName),
    metadata: {
      action: 'SHOW_MENU',
      source: startedSession.source,
      sourceCode: startedSession.sourceCode,
    },
  });
}