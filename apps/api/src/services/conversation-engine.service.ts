import crypto from 'node:crypto';
import { CommunicationWebhookProcessingStatus, ConversationDirection, ConversationMessageKind, ConversationModeType, ConversationParticipantKind, ConversationResolutionStatus, Prisma } from '@prisma/client';
import { normalizePhone } from '../lib/phone';
import { prisma } from '../lib/prisma';
import { resolveCommunicationProvider, type ConversationActorKind, type ConversationChannel, type ConversationProvider, type ConversationSendTextInput } from './communication-providers.service';
import { handleIncomingDevOpsWhatsAppCommand } from './devops.service';
import { handleInstitutionalWhatsAppBotInbound } from './institutional-whatsapp-bot.service';
import { systemSettingsService } from './system-settings.service';
import { handleAccountWhatsAppBookingAssistantInbound, returnAccountWhatsAppBookingSessionToBot } from './whatsapp-booking-assistant.service';
import { enqueueWahaOutboundMessage, isAutomatedConversationMessage, lockConversationAutomation, lockWahaDestination, reconcileWahaOutboundEvent } from './waha-outbound-delivery.service';
import { applyWebhookDomainTransition, claimAndProcessWebhookEvent, type WebhookLease } from './communication-webhook-recovery.service';
import { getWhatsAppChannelById, resolveIncomingWhatsAppChannelByPhoneNumberId, resolveIncomingWhatsAppChannelByWahaSessionId, resolveOutgoingWahaRuntimeByChannelId, resolveOutgoingWhatsAppRuntimeByChannelId, updateWhatsAppChannelSessionState, WAHA_SESSION_STATES, type ResolvedWhatsAppChannel } from './whatsapp-channel.service';

type IncomingWhatsAppEvent = {
  kind: 'message' | 'status' | 'account_update' | 'raw';
  eventType: string;
  externalId: string | null;
  phoneNumberId: string | null;
  whatsappContactId: string | null;
  waId: string | null;
  phoneNumber: string | null;
  displayName: string | null;
  text: string | null;
  status: string | null;
  occurredAt: Date | null;
  actorKind: ConversationActorKind;
  rawPayload?: Prisma.InputJsonValue | null;
};

type IncomingWahaEvent = {
  kind: 'message' | 'status';
  eventType: string;
  externalId: string | null;
  whatsappContactId: string | null;
  phoneNumber: string | null;
  text: string | null;
  status: string | null;
  occurredAt: Date | null;
  actorKind: ConversationActorKind;
  rawPayload?: Prisma.InputJsonValue | null;
};

type WhatsAppChangeEnvelope = {
  field?: unknown;
  value?: {
    contacts?: Array<{
      wa_id?: unknown;
      profile?: { name?: unknown };
    }>;
    messages?: Array<{
      id?: unknown;
      from?: unknown;
      timestamp?: unknown;
      text?: { body?: unknown };
    }>;
    metadata?: {
      phone_number_id?: unknown;
    };
    statuses?: Array<{
      id?: unknown;
      recipient_id?: unknown;
      status?: unknown;
      timestamp?: unknown;
    }>;
  };
};

type ResolutionCandidate = {
  actorKind: ConversationActorKind;
  resolutionSource: string;
  participantUserId: string | null;
  clienteId: string | null;
  barberoId: string | null;
  cuentaId: string | null;
  barberiaId: string | null;
  sucursalId: string | null;
};

type ResolvedConversationContext = {
  whatsappChannelId: string | null;
  existingExternalContactKey?: string | null;
  externalContactKey: string;
  externalContactId: string | null;
  displayName: string | null;
  participantPhone: string | null;
  participantNormalizedPhone: string | null;
  actorKind: ConversationActorKind;
  resolutionStatus: 'RESOLVED' | 'AMBIGUOUS' | 'UNRESOLVED';
  resolutionSource: string;
  participantUserId: string | null;
  clienteId: string | null;
  barberoId: string | null;
  cuentaId: string | null;
  barberiaId: string | null;
  sucursalId: string | null;
};

type ConversationThreadSerialized = {
  id: string;
  channel: string;
  provider: string;
  whatsappChannelId: string | null;
  mode: string;
  externalContactKey: string;
  externalContactId: string | null;
  displayName: string | null;
  participantPhone: string | null;
  participantNormalizedPhone: string | null;
  participantKind: string;
  resolutionStatus: string;
  resolutionSource: string | null;
  participantUserId: string | null;
  clienteId: string | null;
  barberoId: string | null;
  cuentaId: string | null;
  barberiaId: string | null;
  sucursalId: string | null;
  assignedToUserId: string | null;
  handoffReason: string | null;
  botPausedAt: Date | null;
  humanTakenAt: Date | null;
  resolvedAt: Date | null;
  lastInboundAt: Date | null;
  lastOutboundAt: Date | null;
  lastMessageAt: Date | null;
  metadataJson: Prisma.JsonValue | null;
  createdAt: Date;
  updatedAt: Date;
  messageCount: number | null;
  appointmentSummary: {
    turnoId: string;
    appointmentStatus: string;
    startsAt: Date;
    serviceName: string;
    professionalName: string | null;
    branchName: string | null;
    customerName: string | null;
    customerPhone: string | null;
  } | null;
  lastMessage: {
    id: string;
    direction: string;
    kind: string;
    textBody: string | null;
    externalStatus: string | null;
    createdAt: Date;
  } | null;
};

function normalizeNullableString(value: unknown) {
  return typeof value === 'string' && value.trim().length > 0 ? value.trim() : null;
}

function normalizeAssistantAuditText(value: string | null | undefined) {
  return (value ?? '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .slice(0, 280) || null;
}

function mapAssistantAction(value: unknown) {
  switch (value) {
    case 'ASK_BRANCH':
      return 'ask_branch';
    case 'RETRY_BRANCH':
      return 'repeat_branch_prompt';
    case 'ASK_SERVICE':
      return 'ask_service';
    case 'SHOW_MENU':
      return 'start';
    case 'BOOKING_ALREADY_CREATED':
    case 'REQUEST_ALREADY_CREATED':
      return 'ignored';
    default:
      return typeof value === 'string' ? value.toLowerCase() : 'ignored';
  }
}

function extractGraphErrorCode(message: string | null) {
  if (!message) {
    return null;
  }

  const match = message.match(/\b(\d{3,})\b/);
  return match?.[1] ?? null;
}

function toRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : null;
}

function extractConversationThreadMetadata(value: Prisma.JsonValue | null | undefined) {
  const record = toRecord(value);

  return {
    assistantName: typeof record?.assistantName === 'string' ? record.assistantName : null,
    lastIntent: typeof record?.lastIntent === 'string' ? record.lastIntent : null,
    publicTurnoId: typeof record?.publicTurnoId === 'string' ? record.publicTurnoId : null,
  };
}

function buildWebhookFingerprint(rawBody: string) {
  return crypto.createHash('sha256').update(rawBody).digest('hex');
}

function buildExternalContactKey(input: {
  channel: ConversationChannel;
  provider: ConversationProvider;
  whatsappChannelId?: string | null;
  phoneNumberId?: string | null;
  externalContactId: string | null;
  normalizedPhone: string | null;
}) {
  const contact = input.externalContactId ?? input.normalizedPhone ?? 'unknown';

  if (input.channel === 'WHATSAPP') {
    if (input.whatsappChannelId) {
      return `whatsapp:${input.provider}:channel:${input.whatsappChannelId}:contact:${contact}`;
    }

    if (input.phoneNumberId) {
      return `whatsapp:${input.provider}:phone:${input.phoneNumberId}:contact:${contact}`;
    }

    return `whatsapp:${input.provider}:legacy:contact:${contact}`;
  }

  return `${input.channel}:${input.provider}:${contact}`;
}

function toParticipantKind(value: ConversationActorKind) {
  switch (value) {
    case 'CLIENTE':
      return ConversationParticipantKind.CLIENTE;
    case 'PROFESIONAL':
      return ConversationParticipantKind.PROFESIONAL;
    case 'OWNER':
      return ConversationParticipantKind.OWNER;
    case 'ADMINISTRATOR':
      return ConversationParticipantKind.ADMINISTRATOR;
    case 'DEVOPS':
      return ConversationParticipantKind.DEVOPS;
    default:
      return ConversationParticipantKind.UNKNOWN;
  }
}

function dedupeCandidates(candidates: ResolutionCandidate[]) {
  const seen = new Set<string>();
  return candidates.filter((candidate) => {
    const key = [candidate.actorKind, candidate.participantUserId, candidate.clienteId, candidate.barberoId, candidate.cuentaId, candidate.barberiaId, candidate.sucursalId].join('|');
    if (seen.has(key)) {
      return false;
    }
    seen.add(key);
    return true;
  });
}

function inferActorKindFromWhatsAppEvent(event: { phoneNumber: string | null }) {
  return event.phoneNumber ? 'CLIENTE' as const : 'UNKNOWN' as const;
}

function deriveWhatsAppPhoneNumber(value: string | null | undefined) {
  const raw = normalizeNullableString(value);
  if (!raw || /[a-z]/i.test(raw)) {
    return null;
  }

  return normalizePhone(raw);
}

function parseWhatsAppTimestamp(value: unknown) {
  const normalized = normalizeNullableString(value);
  if (!normalized) {
    return null;
  }

  const seconds = Number(normalized);
  if (!Number.isFinite(seconds)) {
    return null;
  }

  const parsed = new Date(seconds * 1000);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function buildIncomingWhatsAppEventType(input: { kind: 'message' | 'status'; status: string | null }) {
  if (input.kind === 'message') {
    return 'MESSAGE_TEXT';
  }

  return `STATUS_${(input.status ?? 'UNKNOWN').toUpperCase()}`;
}

function buildAccountUpdateEventType(rawEvent: string | null) {
  return rawEvent ? `ACCOUNT_UPDATE_${rawEvent.toUpperCase()}` : 'ACCOUNT_UPDATE';
}

function buildIncomingWhatsAppEventDedupeKey(event: IncomingWhatsAppEvent, namespace?: string) {
  const prefix = namespace ? `whatsapp:${namespace}:` : 'whatsapp:';

  if (event.kind === 'message') {
    return `${prefix}message:${event.externalId ?? event.whatsappContactId ?? event.phoneNumber ?? event.waId ?? 'unknown'}:${event.occurredAt?.toISOString() ?? 'no-ts'}`;
  }

  if (event.kind === 'account_update') {
    return `${prefix}account_update:${event.externalId ?? event.phoneNumberId ?? 'unknown'}:${event.status ?? 'unknown'}:${event.occurredAt?.toISOString() ?? 'no-ts'}`;
  }

  return `${prefix}status:${event.externalId ?? event.whatsappContactId ?? event.phoneNumber ?? event.waId ?? 'unknown'}:${event.status ?? 'unknown'}:${event.occurredAt?.toISOString() ?? 'no-ts'}`;
}

function buildIncomingWhatsAppEventPayload(event: IncomingWhatsAppEvent) {
  return {
    kind: event.kind,
    eventType: event.eventType,
    phoneNumberId: event.phoneNumberId,
    whatsappContactId: event.whatsappContactId,
    waId: event.waId,
    phoneNumber: event.phoneNumber,
    displayName: event.displayName,
    text: event.text,
    status: event.status,
    occurredAt: event.occurredAt?.toISOString() ?? null,
    rawPayload: event.rawPayload ?? null,
  } satisfies Prisma.InputJsonValue;
}

function normalizeIncomingWhatsAppChanges(payload: unknown) {
  if (!payload || typeof payload !== 'object') {
    return [] as WhatsAppChangeEnvelope[];
  }

  const root = payload as {
    entry?: Array<{
      changes?: WhatsAppChangeEnvelope[];
    }>;
    field?: unknown;
    value?: WhatsAppChangeEnvelope['value'];
  };

  const entries = Array.isArray(root.entry) ? root.entry : [];
  const fullChanges = entries.flatMap((entry) => Array.isArray(entry.changes) ? entry.changes : []);
  if (fullChanges.length > 0) {
    return fullChanges;
  }

  if (typeof root.field === 'string' && root.field.trim().length > 0 && root.value && typeof root.value === 'object') {
    return [{
      field: root.field,
      value: root.value,
    }];
  }

  return [] as WhatsAppChangeEnvelope[];
}

function buildRawWebhookPayloadSummary(payload: unknown) {
  if (!payload || typeof payload !== 'object') {
    return {
      object: null,
      field: null,
      entryCount: 0,
      changeCount: 0,
      messagesCount: 0,
      statusesCount: 0,
    } satisfies Prisma.InputJsonValue;
  }

  const root = payload as {
    object?: unknown;
    field?: unknown;
    entry?: Array<{
      changes?: unknown[];
    }>;
  };
  const normalizedChanges = normalizeIncomingWhatsAppChanges(payload);
  const messagesCount = normalizedChanges.reduce((total, change) => total + (Array.isArray(change.value?.messages) ? change.value.messages.length : 0), 0);
  const statusesCount = normalizedChanges.reduce((total, change) => total + (Array.isArray(change.value?.statuses) ? change.value.statuses.length : 0), 0);

  return {
    object: typeof root.object === 'string' ? root.object : null,
    field: typeof root.field === 'string' ? root.field : null,
    entryCount: Array.isArray(root.entry) ? root.entry.length : 0,
    changeCount: normalizedChanges.length,
    messagesCount,
    statusesCount,
  } satisfies Prisma.InputJsonValue;
}

async function recordRawWhatsAppWebhookEvent(input: {
  payload: unknown;
  rawBodyFingerprint: string;
  provider?: ConversationProvider;
}) {
  const dedupeKey = `whatsapp:raw:${input.rawBodyFingerprint}`;

  try {
    const created = await prisma.communicationWebhookEvent.create({
      data: {
        channel: 'WHATSAPP',
        provider: input.provider ?? 'META_CLOUD',
        eventType: 'RAW_WEBHOOK',
        providerEventId: null,
        phoneNumberId: null,
        externalContactId: null,
        occurredAt: null,
        payloadJson: buildRawWebhookPayloadSummary(input.payload),
        processingStatus: CommunicationWebhookProcessingStatus.PROCESSED,
        dedupeKey,
        rawBodyFingerprint: input.rawBodyFingerprint,
        processedAt: new Date(),
      },
    });

    return {
      duplicate: false,
      recordId: created.id,
    };
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      return {
        duplicate: true,
        recordId: null,
      };
    }

    throw error;
  }
}

export async function recordIncomingWhatsAppWebhookEvent(input: {
  event: IncomingWhatsAppEvent;
  whatsappChannelId: string | null;
  rawBodyFingerprint: string;
  provider?: ConversationProvider;
  wahaSessionId?: string | null;
  wahaEventName?: string | null;
}) {
  const namespace = `${input.provider ?? 'META_CLOUD'}:${input.wahaSessionId ?? input.event.phoneNumberId ?? input.whatsappChannelId ?? 'unresolved'}`;
  const dedupeKey = buildIncomingWhatsAppEventDedupeKey(input.event, namespace);
  const legacy = await prisma.communicationWebhookEvent.findFirst({ where: {
    dedupeKey: buildIncomingWhatsAppEventDedupeKey(input.event, input.wahaSessionId ?? undefined),
    provider: input.provider ?? 'META_CLOUD', whatsappChannelId: input.whatsappChannelId,
  }, select: { id: true } });
  if (legacy) return { dedupeKey, duplicate: true, recordId: legacy.id };

  try {
    const created = await prisma.communicationWebhookEvent.create({
      data: {
        channel: 'WHATSAPP',
        provider: input.provider ?? 'META_CLOUD',
        eventType: input.event.eventType,
        providerEventId: input.event.externalId,
        whatsappChannelId: input.whatsappChannelId,
        phoneNumberId: input.event.phoneNumberId,
        externalContactId: input.event.phoneNumber ?? input.event.waId,
        occurredAt: input.event.occurredAt,
        payloadJson: { ...buildIncomingWhatsAppEventPayload(input.event), wahaSessionId: input.wahaSessionId ?? null, wahaEventName: input.wahaEventName ?? null } as Prisma.InputJsonValue,
        processingStatus: CommunicationWebhookProcessingStatus.RECEIVED,
        dedupeKey,
        rawBodyFingerprint: input.rawBodyFingerprint,
      },
    });

    return {
      dedupeKey,
      duplicate: false,
      recordId: created.id,
    };
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      const existing = await prisma.communicationWebhookEvent.findUnique({ where: { dedupeKey }, select: { id: true } });
      return { dedupeKey, duplicate: true, recordId: existing?.id ?? null };
    }

    throw error;
  }
}

function extractIncomingWhatsAppEvents(payload: unknown) {
  const changes = normalizeIncomingWhatsAppChanges(payload);
  const events: IncomingWhatsAppEvent[] = [];

  for (const change of changes) {
    const field = normalizeNullableString(change.field);
    const waId = normalizeNullableString(change.value?.contacts?.[0]?.wa_id);
    const displayName = normalizeNullableString(change.value?.contacts?.[0]?.profile?.name);
    const phoneNumberId = normalizeNullableString(change.value?.metadata?.phone_number_id);
    const messages = Array.isArray(change.value?.messages) ? change.value.messages : [];
    const statuses = Array.isArray(change.value?.statuses) ? change.value.statuses : [];

    if (field === 'account_update') {
      const payloadRecord = toRecord(change.value);
      const rawEvent = normalizeNullableString(payloadRecord?.event)
        ?? normalizeNullableString(payloadRecord?.update_event)
        ?? normalizeNullableString(payloadRecord?.event_type);
      events.push({
        kind: 'account_update',
        eventType: buildAccountUpdateEventType(rawEvent),
        externalId: normalizeNullableString(payloadRecord?.event_id)
          ?? normalizeNullableString(payloadRecord?.session_id)
          ?? normalizeNullableString(payloadRecord?.business_id)
          ?? normalizeNullableString(payloadRecord?.waba_id),
        phoneNumberId: phoneNumberId ?? normalizeNullableString(payloadRecord?.phone_number_id),
        whatsappContactId: null,
        waId: null,
        phoneNumber: null,
        displayName,
        text: null,
        status: rawEvent,
        occurredAt: parseWhatsAppTimestamp(payloadRecord?.timestamp)
          ?? parseWhatsAppTimestamp(payloadRecord?.event_time),
        actorKind: 'OWNER',
        rawPayload: change.value as Prisma.InputJsonValue,
      });
      continue;
    }

    for (const message of messages) {
      const whatsappContactId = waId ?? normalizeNullableString(message.from);
      const phoneNumber = deriveWhatsAppPhoneNumber(whatsappContactId);
      events.push({
        kind: 'message',
        eventType: 'MESSAGE_TEXT',
        externalId: normalizeNullableString(message.id),
        phoneNumberId,
        whatsappContactId,
        waId,
        phoneNumber,
        displayName,
        text: normalizeNullableString(message.text?.body),
        status: null,
        occurredAt: parseWhatsAppTimestamp(message.timestamp),
        actorKind: whatsappContactId ? 'CLIENTE' : inferActorKindFromWhatsAppEvent({ phoneNumber }),
      });
    }

    for (const status of statuses) {
      const whatsappContactId = waId ?? normalizeNullableString(status.recipient_id);
      const phoneNumber = deriveWhatsAppPhoneNumber(whatsappContactId);
      const normalizedStatus = normalizeNullableString(status.status);
      events.push({
        kind: 'status',
        eventType: buildIncomingWhatsAppEventType({ kind: 'status', status: normalizedStatus }),
        externalId: normalizeNullableString(status.id),
        phoneNumberId,
        whatsappContactId,
        waId,
        phoneNumber,
        displayName,
        text: null,
        status: normalizedStatus,
        occurredAt: parseWhatsAppTimestamp(status.timestamp),
        actorKind: whatsappContactId ? 'CLIENTE' : inferActorKindFromWhatsAppEvent({ phoneNumber }),
      });
    }
  }

  return events;
}

// WAHA incoming events are flat: `{ event, session, payload }` (not Meta's
// `entry[].changes[]`). Text lives in `payload.body`, sender in `payload.from`
// (`<digits>@c.us`), id in `payload.id`, unix timestamp in `payload.timestamp`.
function deriveWahaPhoneNumber(value: string | null | undefined) {
  const raw = normalizeNullableString(value);
  if (!raw) {
    return null;
  }

  const withoutSuffix = raw.includes('@') ? (raw.split('@')[0] ?? raw) : raw;
  return deriveWhatsAppPhoneNumber(withoutSuffix);
}

function parseWahaTimestamp(value: unknown) {
  if (typeof value === 'number' && Number.isFinite(value)) {
    const parsed = new Date(value * 1000);
    return Number.isNaN(parsed.getTime()) ? null : parsed;
  }

  return parseWhatsAppTimestamp(value);
}

function buildWahaStatusEventType(event: string | null) {
  return event ? `WAHA_${event.toUpperCase()}` : 'WAHA_STATUS';
}

export function extractIncomingWahaEvents(payload: unknown): IncomingWahaEvent[] {
  if (!payload || typeof payload !== 'object') {
    return [] as IncomingWahaEvent[];
  }

  const root = payload as {
    event?: unknown;
    session?: unknown;
    payload?: unknown;
  };
  const event = normalizeNullableString(root.event);
  const eventPayload = toRecord(root.payload) ?? {};

  if (event === 'message' || event === 'message.any') {
    if (eventPayload.fromMe === true) {
      return [{ kind: 'status', eventType: 'WAHA_MESSAGE_ANY', externalId: normalizeNullableString(eventPayload.id), whatsappContactId: normalizeNullableString(eventPayload.to) ?? normalizeNullableString(eventPayload.from), phoneNumber: deriveWahaPhoneNumber(normalizeNullableString(eventPayload.to) ?? normalizeNullableString(eventPayload.from)), text: normalizeNullableString(eventPayload.body), status: 'OUTBOUND', occurredAt: parseWahaTimestamp(eventPayload.timestamp), actorKind: 'UNKNOWN', rawPayload: eventPayload as Prisma.InputJsonValue }];
    }

    const body = normalizeNullableString(eventPayload.body);
    if (!body) {
      return [] as IncomingWahaEvent[];
    }

    const whatsappContactId = normalizeNullableString(eventPayload.from);
    return [{
      kind: 'message',
      eventType: 'MESSAGE_TEXT',
      externalId: normalizeNullableString(eventPayload.id),
      whatsappContactId,
      phoneNumber: deriveWahaPhoneNumber(whatsappContactId),
      text: body,
      status: null,
      occurredAt: parseWahaTimestamp(eventPayload.timestamp),
      actorKind: 'CLIENTE',
      rawPayload: eventPayload as Prisma.InputJsonValue,
    }];
  }

  if (event) {
    return [{
      kind: 'status',
      eventType: event === 'message.ack' ? 'WAHA_MESSAGE_ACK' : buildWahaStatusEventType(event),
      externalId: normalizeNullableString(eventPayload.id),
      whatsappContactId: normalizeNullableString(eventPayload.to) ?? normalizeNullableString(eventPayload.from),
      phoneNumber: deriveWahaPhoneNumber(normalizeNullableString(eventPayload.to) ?? normalizeNullableString(eventPayload.from)),
      text: normalizeNullableString(eventPayload.body),
      status: (typeof eventPayload.ack === 'number' ? String(eventPayload.ack) : normalizeNullableString(eventPayload.ack))
        ?? normalizeNullableString(eventPayload.state)
        ?? normalizeNullableString(eventPayload.status)
        ?? event,
      occurredAt: parseWahaTimestamp(eventPayload.timestamp),
      actorKind: 'UNKNOWN',
      rawPayload: eventPayload as Prisma.InputJsonValue,
    }];
  }

  return [] as IncomingWahaEvent[];
}

function toPersistableIncomingWahaEvent(event: IncomingWahaEvent): IncomingWhatsAppEvent {
  return {
    kind: event.kind,
    eventType: event.eventType,
    externalId: event.externalId,
    phoneNumberId: null,
    whatsappContactId: event.whatsappContactId,
    waId: null,
    phoneNumber: event.phoneNumber,
    displayName: null,
    text: event.text,
    status: event.status,
    occurredAt: event.occurredAt,
    actorKind: event.actorKind,
    rawPayload: event.rawPayload ?? null,
  };
}

function serializeConversationMessage(message: {
  id: string;
  threadId: string;
  channel: string;
  provider: string;
  direction: string;
  kind: string;
  externalMessageId: string | null;
  textBody: string | null;
  externalStatus: string | null;
  payloadJson: Prisma.JsonValue | null;
  actorKind: string;
  participantUserId: string | null;
  clienteId: string | null;
  barberoId: string | null;
  cuentaId: string | null;
  barberiaId: string | null;
  sucursalId: string | null;
  createdAt: Date;
  deliveries?: Array<{
    id: string;
    provider: string;
    recipient: string;
    status: string;
    attemptCount: number;
    lastError: string | null;
    sentAt: Date | null;
    transportStartedAt: Date | null;
    createdAt: Date;
    updatedAt: Date;
  }>;
}) {
  return {
    id: message.id,
    threadId: message.threadId,
    channel: message.channel,
    provider: message.provider,
    direction: message.direction,
    kind: message.kind,
    externalMessageId: message.externalMessageId,
    textBody: message.textBody,
    externalStatus: message.externalStatus,
    payloadJson: message.payloadJson,
    actorKind: message.actorKind,
    participantUserId: message.participantUserId,
    clienteId: message.clienteId,
    barberoId: message.barberoId,
    cuentaId: message.cuentaId,
    barberiaId: message.barberiaId,
    sucursalId: message.sucursalId,
    createdAt: message.createdAt,
    deliveries: message.deliveries?.map((delivery) => ({
      id: delivery.id,
      provider: delivery.provider,
      // The Inbox only needs enough context to distinguish the destination;
      // it never receives provider credentials, webhook material or full IDs.
      recipientMasked: delivery.recipient.length <= 4 ? '••••' : `••••${delivery.recipient.slice(-4)}`,
      status: delivery.status,
      attemptCount: delivery.attemptCount,
      lastError: delivery.lastError,
      sentAt: delivery.sentAt,
      transportStartedAt: delivery.transportStartedAt,
      createdAt: delivery.createdAt,
      updatedAt: delivery.updatedAt,
    })) ?? [],
  };
}

function serializeConversationThread(thread: {
  id: string;
  channel: string;
  provider: string;
  whatsappChannelId: string | null;
  mode: string;
  externalContactKey: string;
  externalContactId: string | null;
  displayName: string | null;
  participantPhone: string | null;
  participantNormalizedPhone: string | null;
  participantKind: string;
  resolutionStatus: string;
  resolutionSource: string | null;
  participantUserId: string | null;
  clienteId: string | null;
  barberoId: string | null;
  cuentaId: string | null;
  barberiaId: string | null;
  sucursalId: string | null;
  assignedToUserId: string | null;
  handoffReason: string | null;
  botPausedAt: Date | null;
  humanTakenAt: Date | null;
  resolvedAt: Date | null;
  lastInboundAt: Date | null;
  lastOutboundAt: Date | null;
  lastMessageAt: Date | null;
  metadataJson: Prisma.JsonValue | null;
  createdAt: Date;
  updatedAt: Date;
  messages?: Array<{
    id: string;
    direction: string;
    kind: string;
    textBody: string | null;
    externalStatus: string | null;
    createdAt: Date;
  }>;
  _count?: {
    messages: number;
  };
}, appointmentSummary?: ConversationThreadSerialized['appointmentSummary']): ConversationThreadSerialized {
  const lastMessage = thread.messages?.[0] ?? null;

  return {
    id: thread.id,
    channel: thread.channel,
    provider: thread.provider,
    whatsappChannelId: thread.whatsappChannelId,
    mode: thread.mode,
    externalContactKey: thread.externalContactKey,
    externalContactId: thread.externalContactId,
    displayName: thread.displayName,
    participantPhone: thread.participantPhone,
    participantNormalizedPhone: thread.participantNormalizedPhone,
    participantKind: thread.participantKind,
    resolutionStatus: thread.resolutionStatus,
    resolutionSource: thread.resolutionSource,
    participantUserId: thread.participantUserId,
    clienteId: thread.clienteId,
    barberoId: thread.barberoId,
    cuentaId: thread.cuentaId,
    barberiaId: thread.barberiaId,
    sucursalId: thread.sucursalId,
    assignedToUserId: thread.assignedToUserId,
    handoffReason: thread.handoffReason,
    botPausedAt: thread.botPausedAt,
    humanTakenAt: thread.humanTakenAt,
    resolvedAt: thread.resolvedAt,
    lastInboundAt: thread.lastInboundAt,
    lastOutboundAt: thread.lastOutboundAt,
    lastMessageAt: thread.lastMessageAt,
    metadataJson: thread.metadataJson,
    createdAt: thread.createdAt,
    updatedAt: thread.updatedAt,
    messageCount: thread._count?.messages ?? null,
    appointmentSummary: appointmentSummary ?? null,
    lastMessage: lastMessage
      ? {
          id: lastMessage.id,
          direction: lastMessage.direction,
          kind: lastMessage.kind,
          textBody: lastMessage.textBody,
          externalStatus: lastMessage.externalStatus,
          createdAt: lastMessage.createdAt,
        }
      : null,
  };
}

function shouldHideExpiredBotOnlyLandingAssistantThread(thread: {
  channel: string;
  mode: string;
  metadataJson: Prisma.JsonValue | null;
  messages?: Array<{ actorKind?: string | null }>;
}) {
  if (thread.channel !== 'LANDING_ASSISTANT') {
    return false;
  }

  if (thread.mode === ConversationModeType.HANDOFF_REQUESTED || thread.mode === ConversationModeType.HUMAN_ACTIVE) {
    return false;
  }

  const metadata = thread.metadataJson && typeof thread.metadataJson === 'object' && !Array.isArray(thread.metadataJson)
    ? thread.metadataJson as Record<string, unknown>
    : null;
  const session = metadata?.session && typeof metadata.session === 'object' && !Array.isArray(metadata.session)
    ? metadata.session as Record<string, unknown>
    : null;
  const hasAssociatedOperation = typeof metadata?.publicTurnoId === 'string';

  if (session?.status !== 'EXPIRED' || session?.closeReason !== 'INACTIVITY' || hasAssociatedOperation) {
    return false;
  }

  return !(thread.messages ?? []).some((message) => message.actorKind === ConversationParticipantKind.OWNER);
}

async function resolveExistingThreadContext(externalContactKey: string) {
  const thread = await prisma.conversationThread.findUnique({
    where: { externalContactKey },
  });

  if (!thread) {
    return null;
  }

  return {
    externalContactKey: thread.externalContactKey,
    whatsappChannelId: thread.whatsappChannelId,
    externalContactId: thread.externalContactId,
    displayName: thread.displayName,
    participantPhone: thread.participantPhone,
    participantNormalizedPhone: thread.participantNormalizedPhone,
    actorKind: thread.participantKind as ConversationActorKind,
    resolutionStatus: thread.resolutionStatus,
    resolutionSource: thread.resolutionSource ?? 'THREAD_REUSE',
    participantUserId: thread.participantUserId,
    clienteId: thread.clienteId,
    barberoId: thread.barberoId,
    cuentaId: thread.cuentaId,
    barberiaId: thread.barberiaId,
    sucursalId: thread.sucursalId,
  } satisfies ResolvedConversationContext;
}

async function findResolutionCandidates(input: { rawPhone: string | null; normalizedPhone: string | null }) {
  const phoneCandidates = Array.from(new Set([input.rawPhone, input.normalizedPhone].filter((value): value is string => Boolean(value))));
  if (phoneCandidates.length === 0) {
    return [] as ResolutionCandidate[];
  }

  const [clientes, barberos, usuarios] = await Promise.all([
    prisma.cliente.findMany({
      where: {
        activo: true,
        OR: [
          ...(input.normalizedPhone ? [{ normalizedPhone: input.normalizedPhone }] : []),
          ...phoneCandidates.map((phone) => ({ telefono: phone })),
        ],
      },
      select: {
        id: true,
        cuentaId: true,
        barberiaId: true,
        sucursalId: true,
      },
      take: 5,
    }),
    prisma.barbero.findMany({
      where: {
        activo: true,
        OR: [
          ...phoneCandidates.map((phone) => ({ telefono: phone })),
          ...phoneCandidates.map((phone) => ({ usuario: { is: { phone } } })),
        ],
      },
      select: {
        id: true,
        usuarioId: true,
        cuentaId: true,
        barberiaId: true,
        sucursalId: true,
      },
      take: 5,
    }),
    prisma.usuario.findMany({
      where: {
        OR: phoneCandidates.map((phone) => ({ phone })),
      },
      select: {
        id: true,
        platformRole: true,
        ownedAccount: {
          select: {
            id: true,
            barberias: {
              select: { id: true },
              take: 2,
            },
          },
        },
        barberias: {
          where: { activo: true },
          select: {
            rol: true,
            barberiaId: true,
            barberia: {
              select: {
                cuentaId: true,
              },
            },
          },
          take: 3,
        },
      },
      take: 5,
    }),
  ]);

  const candidates: ResolutionCandidate[] = [];

  for (const cliente of clientes) {
    candidates.push({
      actorKind: 'CLIENTE',
      resolutionSource: 'CLIENTE_PHONE_MATCH',
      participantUserId: null,
      clienteId: cliente.id,
      barberoId: null,
      cuentaId: cliente.cuentaId,
      barberiaId: cliente.barberiaId,
      sucursalId: cliente.sucursalId,
    });
  }

  for (const barbero of barberos) {
    candidates.push({
      actorKind: 'PROFESIONAL',
      resolutionSource: 'BARBERO_PHONE_MATCH',
      participantUserId: barbero.usuarioId,
      clienteId: null,
      barberoId: barbero.id,
      cuentaId: barbero.cuentaId,
      barberiaId: barbero.barberiaId,
      sucursalId: barbero.sucursalId,
    });
  }

  for (const usuario of usuarios) {
    if (usuario.platformRole === 'SUPERADMIN') {
      candidates.push({
        actorKind: 'ADMINISTRATOR',
        resolutionSource: 'PLATFORM_ADMIN_PHONE_MATCH',
        participantUserId: usuario.id,
        clienteId: null,
        barberoId: null,
        cuentaId: null,
        barberiaId: null,
        sucursalId: null,
      });
    }

    if (usuario.ownedAccount) {
      candidates.push({
        actorKind: 'OWNER',
        resolutionSource: 'OWNER_PHONE_MATCH',
        participantUserId: usuario.id,
        clienteId: null,
        barberoId: null,
        cuentaId: usuario.ownedAccount.id,
        barberiaId: usuario.ownedAccount.barberias.length === 1 ? usuario.ownedAccount.barberias[0]?.id ?? null : null,
        sucursalId: null,
      });
    }

    if (usuario.barberias.length === 1) {
      const membership = usuario.barberias[0];
      candidates.push({
        actorKind: membership.rol === 'ADMIN' ? 'ADMINISTRATOR' : 'UNKNOWN',
        resolutionSource: 'USER_BARBERIA_PHONE_MATCH',
        participantUserId: usuario.id,
        clienteId: null,
        barberoId: null,
        cuentaId: membership.barberia.cuentaId,
        barberiaId: membership.barberiaId,
        sucursalId: null,
      });
    }
  }

  return dedupeCandidates(candidates);
}

async function resolveConversationContext(input: {
  channel: ConversationChannel;
  provider: ConversationProvider;
  whatsappChannelId?: string | null;
  phoneNumberId?: string | null;
  existingExternalContactKey?: string | null;
  externalContactId: string | null;
  phoneNumber: string | null;
  displayName: string | null;
  actorKindHint?: ConversationActorKind | null;
  participantUserId?: string | null;
  clienteId?: string | null;
  barberoId?: string | null;
  cuentaId?: string | null;
  barberiaId?: string | null;
  sucursalId?: string | null;
}) {
  const rawPhone = normalizeNullableString(input.phoneNumber);
  const normalizedPhone = deriveWhatsAppPhoneNumber(rawPhone);
  const externalContactId = normalizeNullableString(input.externalContactId) ?? normalizedPhone;
  const externalContactKey = normalizeNullableString(input.existingExternalContactKey) ?? buildExternalContactKey({
    channel: input.channel,
    provider: input.provider,
    whatsappChannelId: input.whatsappChannelId ?? null,
    phoneNumberId: input.phoneNumberId ?? null,
    externalContactId,
    normalizedPhone,
  });

  if (input.participantUserId || input.clienteId || input.barberoId || input.cuentaId || input.barberiaId || input.sucursalId) {
    return {
      whatsappChannelId: input.whatsappChannelId ?? null,
      externalContactKey,
      externalContactId,
      displayName: input.displayName,
      participantPhone: normalizedPhone ? rawPhone : null,
      participantNormalizedPhone: normalizedPhone,
      actorKind: input.actorKindHint ?? 'UNKNOWN',
      resolutionStatus: 'RESOLVED',
      resolutionSource: 'EXPLICIT_CONTEXT',
      participantUserId: input.participantUserId ?? null,
      clienteId: input.clienteId ?? null,
      barberoId: input.barberoId ?? null,
      cuentaId: input.cuentaId ?? null,
      barberiaId: input.barberiaId ?? null,
      sucursalId: input.sucursalId ?? null,
    } satisfies ResolvedConversationContext;
  }

  const existingThread = await resolveExistingThreadContext(externalContactKey);
  if (existingThread) {
    return {
      ...existingThread,
      displayName: input.displayName ?? existingThread.displayName,
      participantPhone: normalizedPhone ? (rawPhone ?? existingThread.participantPhone) : existingThread.participantPhone,
      participantNormalizedPhone: normalizedPhone ?? existingThread.participantNormalizedPhone,
      resolutionSource: 'THREAD_REUSE',
    } satisfies ResolvedConversationContext;
  }

  const candidates = await findResolutionCandidates({ rawPhone, normalizedPhone });
  if (candidates.length === 1) {
    const candidate = candidates[0];
    return {
      whatsappChannelId: input.whatsappChannelId ?? null,
      externalContactKey,
      externalContactId,
      displayName: input.displayName,
      participantPhone: normalizedPhone ? rawPhone : null,
      participantNormalizedPhone: normalizedPhone,
      actorKind: candidate.actorKind,
      resolutionStatus: 'RESOLVED',
      resolutionSource: candidate.resolutionSource,
      participantUserId: candidate.participantUserId,
      clienteId: candidate.clienteId,
      barberoId: candidate.barberoId,
      cuentaId: candidate.cuentaId,
      barberiaId: candidate.barberiaId,
      sucursalId: candidate.sucursalId,
    } satisfies ResolvedConversationContext;
  }

  if (candidates.length > 1) {
    return {
      whatsappChannelId: input.whatsappChannelId ?? null,
      externalContactKey,
      externalContactId,
      displayName: input.displayName,
      participantPhone: normalizedPhone ? rawPhone : null,
      participantNormalizedPhone: normalizedPhone,
      actorKind: input.actorKindHint ?? 'UNKNOWN',
      resolutionStatus: 'AMBIGUOUS',
      resolutionSource: 'MULTIPLE_PHONE_MATCHES',
      participantUserId: null,
      clienteId: null,
      barberoId: null,
      cuentaId: null,
      barberiaId: null,
      sucursalId: null,
    } satisfies ResolvedConversationContext;
  }

  return {
    whatsappChannelId: input.whatsappChannelId ?? null,
    externalContactKey,
    externalContactId,
    displayName: input.displayName,
    participantPhone: normalizedPhone ? rawPhone : null,
    participantNormalizedPhone: normalizedPhone,
    actorKind: input.actorKindHint ?? 'UNKNOWN',
    resolutionStatus: 'UNRESOLVED',
    resolutionSource: 'NO_PHONE_MATCH',
    participantUserId: null,
    clienteId: null,
    barberoId: null,
    cuentaId: null,
    barberiaId: null,
    sucursalId: null,
  } satisfies ResolvedConversationContext;
}

async function upsertConversationThread(input: ResolvedConversationContext & {
  channel: ConversationChannel;
  provider: ConversationProvider;
  direction: ConversationDirection;
  occurredAt: Date;
  transaction?: Prisma.TransactionClient;
}) {
  const db = input.transaction ?? prisma;
  return db.conversationThread.upsert({
    where: { externalContactKey: input.externalContactKey },
    update: {
      externalContactId: input.externalContactId,
      displayName: input.displayName,
      participantPhone: input.participantPhone,
      participantNormalizedPhone: input.participantNormalizedPhone,
      whatsappChannelId: input.whatsappChannelId,
      participantKind: toParticipantKind(input.actorKind),
      resolutionStatus: input.resolutionStatus,
      resolutionSource: input.resolutionSource,
      participantUserId: input.participantUserId,
      clienteId: input.clienteId,
      barberoId: input.barberoId,
      cuentaId: input.cuentaId,
      barberiaId: input.barberiaId,
      sucursalId: input.sucursalId,
      lastMessageAt: input.occurredAt,
      ...(input.direction === ConversationDirection.INBOUND ? { lastInboundAt: input.occurredAt } : {}),
      ...(input.direction === ConversationDirection.OUTBOUND ? { lastOutboundAt: input.occurredAt } : {}),
    },
    create: {
      channel: input.channel,
      provider: input.provider,
      whatsappChannelId: input.whatsappChannelId,
      externalContactKey: input.externalContactKey,
      externalContactId: input.externalContactId,
      displayName: input.displayName,
      participantPhone: input.participantPhone,
      participantNormalizedPhone: input.participantNormalizedPhone,
      participantKind: toParticipantKind(input.actorKind),
      resolutionStatus: input.resolutionStatus,
      resolutionSource: input.resolutionSource,
      participantUserId: input.participantUserId,
      clienteId: input.clienteId,
      barberoId: input.barberoId,
      cuentaId: input.cuentaId,
      barberiaId: input.barberiaId,
      sucursalId: input.sucursalId,
      lastMessageAt: input.occurredAt,
      lastInboundAt: input.direction === ConversationDirection.INBOUND ? input.occurredAt : null,
      lastOutboundAt: input.direction === ConversationDirection.OUTBOUND ? input.occurredAt : null,
    },
  });
}

async function resolveOutboundThread(threadId: string) {
  const thread = await prisma.conversationThread.findUnique({
    where: { id: threadId },
    select: {
      id: true,
      channel: true,
      provider: true,
      whatsappChannelId: true,
      mode: true,
      externalContactKey: true,
      externalContactId: true,
      displayName: true,
      participantPhone: true,
      participantNormalizedPhone: true,
      participantKind: true,
      participantUserId: true,
      clienteId: true,
      barberoId: true,
      cuentaId: true,
      barberiaId: true,
      sucursalId: true,
      assignedToUserId: true,
      handoffReason: true,
      botPausedAt: true,
      humanTakenAt: true,
      resolvedAt: true,
      metadataJson: true,
    },
  });

  if (!thread) {
    const error = new Error('No encontramos el thread solicitado para enviar el mensaje.');
    error.name = 'THREAD_NOT_FOUND';
    throw error;
  }

  return thread;
}

async function persistConversationMessage(input: {
  threadId: string;
  channel: ConversationChannel;
  provider: ConversationProvider;
  direction: ConversationDirection;
  kind: ConversationMessageKind;
  externalMessageId: string | null;
  textBody: string | null;
  externalStatus: string | null;
  payloadJson?: Prisma.InputJsonValue | null;
  actorKind: ConversationActorKind;
  participantUserId: string | null;
  clienteId: string | null;
  barberoId: string | null;
  cuentaId: string | null;
  barberiaId: string | null;
  sucursalId: string | null;
  transaction?: Prisma.TransactionClient;
}) {
  const db = input.transaction ?? prisma;
  const createData: Prisma.ConversationMessageUncheckedCreateInput = {
    threadId: input.threadId,
    channel: input.channel,
    provider: input.provider,
    direction: input.direction,
    kind: input.kind,
    externalMessageId: input.externalMessageId,
    textBody: input.textBody,
    externalStatus: input.externalStatus,
    payloadJson: input.payloadJson ?? undefined,
    actorKind: toParticipantKind(input.actorKind),
    participantUserId: input.participantUserId,
    clienteId: input.clienteId,
    barberoId: input.barberoId,
    cuentaId: input.cuentaId,
    barberiaId: input.barberiaId,
    sucursalId: input.sucursalId,
  };

  if (input.externalMessageId) {
    // Reuse historical inbound rows only inside their original thread. External IDs from
    // another connection/provider must never select or overwrite a different tenant's history.
    const legacy = input.direction === 'INBOUND' ? await db.conversationMessage.findFirst({
      where: { externalMessageId: input.externalMessageId, threadId: input.threadId, provider: input.provider, direction: input.direction },
    }) : null;
    if (legacy) return legacy;
    const externalMessageId = input.direction === 'INBOUND'
      ? `${input.provider}:${input.threadId}:${input.externalMessageId}` : input.externalMessageId;
    const message = await db.conversationMessage.upsert({
      where: { externalMessageId }, update: {}, create: { ...createData, externalMessageId },
    });
    if (message.threadId !== input.threadId || message.provider !== input.provider || message.direction !== input.direction) {
      throw new Error('CONVERSATION_EXTERNAL_MESSAGE_SCOPE_CONFLICT');
    }
    return message;
  }

  return db.conversationMessage.create({ data: createData });
}

function buildConversationThreadWhere(input: {
  search?: string | null;
  resolutionStatus?: 'RESOLVED' | 'AMBIGUOUS' | 'UNRESOLVED' | null;
  participantKind?: ConversationActorKind | null;
  channel?: ConversationChannel | null;
  onlyPending?: boolean;
  whatsappOwnerType?: 'PLATFORM' | 'ACCOUNT' | null;
  whatsappUseCase?: string | null;
  cuentaId?: string | null;
  barberiaId?: string | null;
  sucursalId?: string | null;
  threadId?: string | null;
  linkedSucursalId?: string | null;
}): Prisma.ConversationThreadWhereInput {
  const search = normalizeNullableString(input.search);
  const where: Prisma.ConversationThreadWhereInput = {};

  if (input.threadId) {
    where.id = input.threadId;
  }

  if (input.channel) {
    where.channel = input.channel;
  }

  if (input.whatsappOwnerType || input.whatsappUseCase) {
    where.whatsappChannel = {
      ...(input.whatsappOwnerType ? { ownerType: input.whatsappOwnerType } : {}),
      ...(input.whatsappUseCase ? { useCase: input.whatsappUseCase as never } : {}),
    };
  }

  if (input.cuentaId) {
    where.cuentaId = input.cuentaId;
  }

  if (input.barberiaId) {
    where.barberiaId = input.barberiaId;
  }

  if (input.sucursalId) {
    const branchClauses: Prisma.ConversationThreadWhereInput[] = [
      { sucursalId: input.sucursalId },
      { sucursalId: null },
    ];

    if (input.linkedSucursalId) {
      branchClauses.push({
        bookingSession: {
          is: {
            OR: [
              { selectedSucursalId: input.linkedSucursalId },
              {
                createdTurnoId: {
                  not: null,
                },
              },
            ],
          },
        },
      });
    }

    const existingAnd = Array.isArray(where.AND) ? where.AND : where.AND ? [where.AND] : [];
    where.AND = [
      ...existingAnd,
      {
        OR: branchClauses,
      },
    ];
  }

  if (input.participantKind) {
    where.participantKind = toParticipantKind(input.participantKind);
  }

  if (input.resolutionStatus) {
    where.resolutionStatus = input.resolutionStatus;
  } else if (input.onlyPending) {
    where.resolutionStatus = {
      in: [ConversationResolutionStatus.AMBIGUOUS, ConversationResolutionStatus.UNRESOLVED],
    };
  }

  if (search) {
    where.OR = [
      { displayName: { contains: search, mode: 'insensitive' } },
      { participantPhone: { contains: search, mode: 'insensitive' } },
      { participantNormalizedPhone: { contains: search, mode: 'insensitive' } },
      { externalContactId: { contains: search, mode: 'insensitive' } },
      { externalContactKey: { contains: search, mode: 'insensitive' } },
    ];
  }

  return where;
}

export async function listConversationThreads(input?: {
  search?: string | null;
  resolutionStatus?: 'RESOLVED' | 'AMBIGUOUS' | 'UNRESOLVED' | null;
  participantKind?: ConversationActorKind | null;
  channel?: ConversationChannel | null;
  onlyPending?: boolean;
  whatsappOwnerType?: 'PLATFORM' | 'ACCOUNT' | null;
  whatsappUseCase?: string | null;
  cuentaId?: string | null;
  barberiaId?: string | null;
  sucursalId?: string | null;
  threadId?: string | null;
  linkedSucursalId?: string | null;
  page?: number;
  pageSize?: number;
}) {
  const page = Math.max(input?.page ?? 1, 1);
  const pageSize = Math.min(Math.max(input?.pageSize ?? 20, 1), 100);
  const skip = (page - 1) * pageSize;
  const where = buildConversationThreadWhere({
    search: input?.search ?? null,
    resolutionStatus: input?.resolutionStatus ?? null,
    participantKind: input?.participantKind ?? null,
    channel: input?.channel ?? null,
    onlyPending: input?.onlyPending ?? false,
    whatsappOwnerType: input?.whatsappOwnerType ?? null,
    whatsappUseCase: input?.whatsappUseCase ?? null,
    cuentaId: input?.cuentaId ?? null,
    barberiaId: input?.barberiaId ?? null,
    sucursalId: input?.sucursalId ?? null,
    threadId: input?.threadId ?? null,
    linkedSucursalId: input?.linkedSucursalId ?? null,
  });

  const [total, items] = await prisma.$transaction([
    prisma.conversationThread.count({ where }),
    prisma.conversationThread.findMany({
      where,
      orderBy: [{ lastMessageAt: 'desc' }, { createdAt: 'desc' }],
      skip,
      take: pageSize,
      include: {
        bookingSession: {
          select: {
            createdTurnoId: true,
          },
        },
        messages: {
          orderBy: { createdAt: 'desc' },
          take: 1,
        },
        _count: {
          select: { messages: true },
        },
      },
    }),
  ]);

  const visibleItems = items.filter((item) => !shouldHideExpiredBotOnlyLandingAssistantThread(item));
  const threadIds = visibleItems.map((item) => item.id);
  const directTurnoIds = items
    .map((item) => item.bookingSession?.createdTurnoId ?? null)
    .filter((value): value is string => Boolean(value));
  const metadataTurnoIds = items
    .map((item) => extractConversationThreadMetadata(item.metadataJson).publicTurnoId)
    .filter((value): value is string => Boolean(value));

  const turnoRecords = threadIds.length === 0
    ? []
    : await prisma.turno.findMany({
        where: {
          barberiaId: input?.barberiaId ?? undefined,
          OR: [
            [...directTurnoIds, ...metadataTurnoIds].length > 0
              ? { id: { in: [...new Set([...directTurnoIds, ...metadataTurnoIds])] } }
              : undefined,
          ].filter(Boolean) as Prisma.TurnoWhereInput[],
        },
        select: {
          id: true,
          fecha: true,
          horaInicio: true,
          estado: true,
          servicio: {
            select: { nombre: true },
          },
          barbero: {
            select: {
              nombre: true,
              apellido: true,
            },
          },
          sucursal: {
            select: { nombre: true },
          },
          cliente: {
            select: {
              nombre: true,
              apellido: true,
              telefono: true,
            },
          },
        },
      });
  const turnoById = new Map(turnoRecords.map((record) => [record.id, record]));

  return {
    items: visibleItems.map((item) => {
      const metadata = extractConversationThreadMetadata(item.metadataJson);
      const turno = (item.bookingSession?.createdTurnoId
        ? turnoById.get(item.bookingSession.createdTurnoId)
        : null) ?? (metadata.publicTurnoId ? turnoById.get(metadata.publicTurnoId) : null) ?? null;

      const serialized = serializeConversationThread(item, turno
        ? {
            turnoId: turno.id,
            appointmentStatus: turno.estado,
            startsAt: new Date(`${turno.fecha.toISOString().slice(0, 10)}T${turno.horaInicio}:00.000Z`),
            serviceName: turno.servicio.nombre,
            professionalName: `${turno.barbero.nombre} ${turno.barbero.apellido}`.trim(),
            branchName: turno.sucursal.nombre,
            customerName: `${turno.cliente.nombre} ${turno.cliente.apellido}`.trim(),
            customerPhone: turno.cliente.telefono,
          }
        : null);

      const { metadataJson: _metadataJson, ...listItem } = serialized;
      return listItem;
    }),
    pagination: {
      page,
      pageSize,
      total,
      totalPages: total === 0 ? 0 : Math.ceil(total / pageSize),
    },
    filters: {
      search: normalizeNullableString(input?.search ?? null),
      resolutionStatus: input?.resolutionStatus ?? null,
      participantKind: input?.participantKind ?? null,
      channel: input?.channel ?? null,
      onlyPending: input?.onlyPending ?? false,
      whatsappOwnerType: input?.whatsappOwnerType ?? null,
      whatsappUseCase: input?.whatsappUseCase ?? null,
      cuentaId: input?.cuentaId ?? null,
      barberiaId: input?.barberiaId ?? null,
      sucursalId: input?.sucursalId ?? null,
      linkedSucursalId: input?.linkedSucursalId ?? null,
    },
  };
}

export async function getConversationThreadMessages(input: {
  threadId: string;
  cuentaId?: string | null;
  barberiaId?: string | null;
  sucursalId?: string | null;
  whatsappOwnerType?: 'PLATFORM' | 'ACCOUNT' | null;
  whatsappUseCase?: string | null;
  linkedSucursalId?: string | null;
  page?: number;
  pageSize?: number;
}) {
  const page = Math.max(input.page ?? 1, 1);
  const pageSize = Math.min(Math.max(input.pageSize ?? 50, 1), 200);
  const skip = (page - 1) * pageSize;

  const where = buildConversationThreadWhere({
    threadId: input.threadId,
    cuentaId: input.cuentaId ?? null,
    barberiaId: input.barberiaId ?? null,
    sucursalId: input.sucursalId ?? null,
    whatsappOwnerType: input.whatsappOwnerType ?? null,
    whatsappUseCase: input.whatsappUseCase ?? null,
    linkedSucursalId: input.linkedSucursalId ?? null,
  });

  const thread = await prisma.conversationThread.findFirst({
    where,
    include: {
      messages: {
        orderBy: { createdAt: 'desc' },
        take: 1,
      },
      _count: {
        select: { messages: true },
      },
    },
  });

  if (!thread) {
    const error = new Error('THREAD_NOT_FOUND');
    error.name = 'THREAD_NOT_FOUND';
    throw error;
  }

  const [total, items] = await prisma.$transaction([
    prisma.conversationMessage.count({ where: { threadId: input.threadId } }),
    prisma.conversationMessage.findMany({
      where: { threadId: input.threadId },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      skip,
      take: pageSize,
      include: {
        deliveries: {
          select: {
            id: true,
            provider: true,
            recipient: true,
            status: true,
            attemptCount: true,
            lastError: true,
            sentAt: true,
            transportStartedAt: true,
            createdAt: true,
            updatedAt: true,
          },
        },
      },
    }),
  ]);

  return {
    thread: serializeConversationThread(thread),
    items: items.map((item) => serializeConversationMessage(item)),
    pagination: {
      page,
      pageSize,
      total,
      totalPages: total === 0 ? 0 : Math.ceil(total / pageSize),
      order: 'desc' as const,
    },
  };
}

export async function getConversationThreadDetail(input: {
  threadId: string;
  cuentaId?: string | null;
  barberiaId?: string | null;
  sucursalId?: string | null;
  whatsappOwnerType?: 'PLATFORM' | 'ACCOUNT' | null;
  whatsappUseCase?: string | null;
  linkedSucursalId?: string | null;
}) {
  const where = buildConversationThreadWhere({
    threadId: input.threadId,
    cuentaId: input.cuentaId ?? null,
    barberiaId: input.barberiaId ?? null,
    sucursalId: input.sucursalId ?? null,
    whatsappOwnerType: input.whatsappOwnerType ?? null,
    whatsappUseCase: input.whatsappUseCase ?? null,
    linkedSucursalId: input.linkedSucursalId ?? null,
  });

  const thread = await prisma.conversationThread.findFirst({
    where,
    include: {
      messages: {
        orderBy: { createdAt: 'desc' },
        take: 1,
      },
      _count: {
        select: { messages: true },
      },
      whatsappChannel: {
        select: {
          id: true,
          ownerType: true,
          useCase: true,
          status: true,
          phoneNumberId: true,
          displayPhoneNumber: true,
          verifiedName: true,
        },
      },
      bookingSession: {
        select: {
          id: true,
          state: true,
          createdTurnoId: true,
          selectedSucursalId: true,
          customerName: true,
          customerPhone: true,
          handedToHumanAt: true,
          updatedAt: true,
        },
      },
    },
  });

  if (!thread) {
    const error = new Error('THREAD_NOT_FOUND');
    error.name = 'THREAD_NOT_FOUND';
    throw error;
  }

  const threadMetadata = extractConversationThreadMetadata(thread.metadataJson);
  const turnoId = thread.bookingSession?.createdTurnoId ?? threadMetadata.publicTurnoId ?? null;

  const [cliente, turno] = await Promise.all([
    thread.clienteId
      ? prisma.cliente.findFirst({
          where: {
            id: thread.clienteId,
            barberiaId: input.barberiaId ?? thread.barberiaId ?? undefined,
          },
          select: {
            id: true,
            nombre: true,
            apellido: true,
            telefono: true,
            email: true,
          },
        })
      : null,
    turnoId
      ? prisma.turno.findFirst({
          where: {
            id: turnoId,
            barberiaId: input.barberiaId ?? thread.barberiaId ?? undefined,
          },
          select: {
            id: true,
            fecha: true,
            horaInicio: true,
            horaFin: true,
            estado: true,
            estadoAtencion: true,
            estadoCobro: true,
            observaciones: true,
            servicio: {
              select: {
                id: true,
                nombre: true,
                duracionMinutos: true,
              },
            },
            barbero: {
              select: {
                id: true,
                nombre: true,
                apellido: true,
              },
            },
            sucursal: {
              select: {
                id: true,
                nombre: true,
              },
            },
          },
        })
      : null,
  ]);

  const effectiveTurno = turno;
  const effectiveSucursalId = thread.bookingSession?.selectedSucursalId
    ?? thread.sucursalId
    ?? effectiveTurno?.sucursal.id
    ?? null;

  const sucursal = effectiveSucursalId
    ? await prisma.sucursal.findFirst({
        where: {
          id: effectiveSucursalId,
          barberiaId: input.barberiaId ?? thread.barberiaId ?? undefined,
        },
        select: {
          id: true,
          nombre: true,
          telefono: true,
          direccion: true,
        },
      })
    : null;

  const serializedThread = serializeConversationThread(thread);
  const { metadataJson: _metadataJson, ...threadDto } = serializedThread;

  return {
    thread: threadDto,
    context: {
      assistant: thread.channel === 'LANDING_ASSISTANT'
        ? {
            assistantName: threadMetadata.assistantName,
            lastIntent: threadMetadata.lastIntent,
          }
        : null,
      channel: thread.whatsappChannel,
      bookingSession: thread.bookingSession,
      cliente,
      turno: effectiveTurno,
      sucursal,
    },
  };
}

export async function getConversationThreadResolutionCandidates(threadId: string) {
  const thread = await prisma.conversationThread.findUnique({
    where: { id: threadId },
    include: {
      messages: {
        orderBy: { createdAt: 'desc' },
        take: 1,
      },
      _count: {
        select: { messages: true },
      },
    },
  });

  if (!thread) {
    const error = new Error('THREAD_NOT_FOUND');
    error.name = 'THREAD_NOT_FOUND';
    throw error;
  }

  const candidates = await findResolutionCandidates({
    rawPhone: thread.participantPhone,
    normalizedPhone: thread.participantNormalizedPhone,
  });

  return {
    thread: serializeConversationThread(thread),
    candidates,
    candidateCount: candidates.length,
  };
}

export async function resolveConversationThreadManually(input: {
  threadId: string;
  actorKind?: ConversationActorKind | null;
  participantUserId?: string | null;
  clienteId?: string | null;
  barberoId?: string | null;
  cuentaId?: string | null;
  barberiaId?: string | null;
  sucursalId?: string | null;
  clear?: boolean;
  resolutionSource?: string | null;
  requestedByUserId?: string | null;
}) {
  const thread = await prisma.conversationThread.findUnique({
    where: { id: input.threadId },
    include: {
      messages: {
        orderBy: { createdAt: 'desc' },
        take: 1,
      },
      _count: {
        select: { messages: true },
      },
    },
  });

  if (!thread) {
    const error = new Error('THREAD_NOT_FOUND');
    error.name = 'THREAD_NOT_FOUND';
    throw error;
  }

  const cleared = input.clear === true;
  const actorKind = cleared ? 'UNKNOWN' : input.actorKind ?? (thread.participantKind as ConversationActorKind);
  const participantUserId = cleared ? null : input.participantUserId ?? null;
  const clienteId = cleared ? null : input.clienteId ?? null;
  const barberoId = cleared ? null : input.barberoId ?? null;
  const cuentaId = cleared ? null : input.cuentaId ?? null;
  const barberiaId = cleared ? null : input.barberiaId ?? null;
  const sucursalId = cleared ? null : input.sucursalId ?? null;
  const hasExplicitResolution = !cleared && Boolean(actorKind !== 'UNKNOWN' || participantUserId || clienteId || barberoId || cuentaId || barberiaId || sucursalId);
  const resolutionStatus = cleared ? ConversationResolutionStatus.UNRESOLVED : hasExplicitResolution ? ConversationResolutionStatus.RESOLVED : ConversationResolutionStatus.UNRESOLVED;
  const resolutionSource = normalizeNullableString(input.resolutionSource) ?? (cleared ? 'MANUAL_CLEAR' : 'MANUAL_ASSIGNMENT');
  const participantKind = toParticipantKind(actorKind);

  const [updatedThread] = await prisma.$transaction([
    prisma.conversationThread.update({
      where: { id: input.threadId },
      data: {
        participantKind,
        resolutionStatus,
        resolutionSource,
        participantUserId,
        clienteId,
        barberoId,
        cuentaId,
        barberiaId,
        sucursalId,
      },
      include: {
        messages: {
          orderBy: { createdAt: 'desc' },
          take: 1,
        },
        _count: {
          select: { messages: true },
        },
      },
    }),
    prisma.conversationMessage.updateMany({
      where: { threadId: input.threadId },
      data: {
        actorKind: participantKind,
        participantUserId,
        clienteId,
        barberoId,
        cuentaId,
        barberiaId,
        sucursalId,
      },
    }),
    prisma.technicalAuditLog.create({
      data: {
        actorUserId: input.requestedByUserId ?? null,
        action: cleared ? 'CONVERSATION_THREAD_RESOLUTION_CLEARED' : 'CONVERSATION_THREAD_RESOLVED_MANUALLY',
        entityType: 'ConversationThread',
        entityId: input.threadId,
        metadataJson: {
          actorKind,
          resolutionStatus,
          resolutionSource,
          participantUserId,
          clienteId,
          barberoId,
          cuentaId,
          barberiaId,
          sucursalId,
        } as Prisma.InputJsonValue,
      },
    }),
  ]);

  return {
    thread: serializeConversationThread(updatedThread),
    cleared,
  };
}

async function loadConversationThreadForMutation(input: {
  threadId: string;
  cuentaId: string | null;
  barberiaId: string;
}) {
  if (!input.cuentaId) {
    const error = new Error('THREAD_NOT_FOUND');
    error.name = 'THREAD_NOT_FOUND';
    throw error;
  }

  const thread = await prisma.conversationThread.findFirst({
    where: {
      id: input.threadId,
      cuentaId: input.cuentaId,
      barberiaId: input.barberiaId,
    },
    include: {
      whatsappChannel: {
        select: {
          ownerType: true,
          useCase: true,
        },
      },
      messages: {
        orderBy: { createdAt: 'desc' },
        take: 1,
      },
      _count: {
        select: { messages: true },
      },
    },
  });

  if (!thread) {
    const error = new Error('THREAD_NOT_FOUND');
    error.name = 'THREAD_NOT_FOUND';
    throw error;
  }

  return thread;
}

function isAccountBookingWhatsAppThread(thread: {
  channel: string;
  whatsappChannel: { ownerType: string; useCase: string } | null;
}) {
  return thread.channel === 'WHATSAPP'
    && thread.whatsappChannel?.ownerType === 'ACCOUNT'
    && thread.whatsappChannel.useCase === 'TENANT_BOOKING';
}

async function canSendAccountWhatsAppAssistantReply(threadId: string, transaction?: Prisma.TransactionClient) {
  const thread = await (transaction ?? prisma).conversationThread.findUnique({
    where: { id: threadId },
    select: { mode: true },
  });

  return thread?.mode === ConversationModeType.BOT_ACTIVE
    || thread?.mode === ConversationModeType.WAITING_USER;
}

async function activateHumanConversationThread(input: {
  thread: { id: string; mode: ConversationModeType; channel: string; cuentaId: string | null; barberiaId: string | null; sucursalId: string | null };
  requestedByUserId: string;
  includeLandingNotice: boolean;
  auditAction: string;
}) {
  const mutationTimestamp = new Date();
  return prisma.$transaction(async (tx) => {
    // All workers acquire this authority before the per-destination locks.
    await lockConversationAutomation(tx, input.thread.id);
    const candidates = await tx.conversationOutboundDelivery.findMany({ where: {
      provider: 'WAHA', status: { in: ['PENDING', 'FAILED', 'SENDING'] },
      conversationMessage: { threadId: input.thread.id },
    }, include: { conversationMessage: { select: { payloadJson: true } }, whatsappChannel: { select: { id: true } } } });
    const automated = candidates.filter((delivery) => delivery.whatsappChannelId && isAutomatedConversationMessage(delivery.conversationMessage));
    const destinations = [...new Map(automated.map((delivery) => [
      `${delivery.whatsappChannelId}:${delivery.recipient}`, { channelId: delivery.whatsappChannelId!, recipient: delivery.recipient },
    ])).values()].sort((left, right) => `${left.channelId}:${left.recipient}`.localeCompare(`${right.channelId}:${right.recipient}`));
    for (const destination of destinations) await lockWahaDestination(tx, destination.channelId, destination.recipient);

    const cancellableIds = automated.filter((delivery) => delivery.status !== 'SENDING' || !delivery.transportStartedAt).map((delivery) => delivery.id);
    const alreadyAuthorizedIds = automated.filter((delivery) => delivery.status === 'SENDING' && delivery.transportStartedAt).map((delivery) => delivery.id);
    const updatedThread = await tx.conversationThread.update({ where: { id: input.thread.id }, data: {
      mode: ConversationModeType.HUMAN_ACTIVE, assignedToUserId: input.requestedByUserId,
      humanTakenAt: mutationTimestamp, resolvedAt: null, lastMessageAt: mutationTimestamp,
    }, include: { messages: { orderBy: { createdAt: 'desc' }, take: 1 }, _count: { select: { messages: true } } } });
    if (cancellableIds.length) await tx.conversationOutboundDelivery.updateMany({ where: { id: { in: cancellableIds } }, data: {
      status: 'FAILED', nextAttemptAt: null, leaseOwner: null, leaseExpiresAt: null, lastError: 'AUTOMATION_CANCELLED_BY_HUMAN_TAKEOVER',
    } });
    if (input.includeLandingNotice && input.thread.channel === 'LANDING_ASSISTANT') await tx.conversationMessage.create({ data: {
      threadId: input.thread.id, channel: 'LANDING_ASSISTANT', provider: 'INTERNAL', direction: ConversationDirection.OUTBOUND, kind: ConversationMessageKind.TEXT,
      textBody: 'Ahora te responde el salón.', actorKind: ConversationParticipantKind.UNKNOWN,
      cuentaId: input.thread.cuentaId, barberiaId: input.thread.barberiaId, sucursalId: input.thread.sucursalId,
      payloadJson: { metadata: { senderType: 'SYSTEM', visualState: 'SUCCESS', quickActions: [] } } as Prisma.InputJsonValue,
    } });
    await tx.technicalAuditLog.create({ data: { actorUserId: input.requestedByUserId, action: input.auditAction, entityType: 'ConversationThread', entityId: input.thread.id, metadataJson: {
      previousMode: input.thread.mode, nextMode: ConversationModeType.HUMAN_ACTIVE,
      automatedDeliveriesCancelled: cancellableIds.length,
      automatedDeliveriesAlreadyAuthorized: alreadyAuthorizedIds.length,
      alreadyAuthorizedDeliveryIds: alreadyAuthorizedIds,
    } as Prisma.InputJsonValue } });
    return updatedThread;
  });
}

export async function takeConversationThread(input: {
  threadId: string;
  requestedByUserId: string;
  cuentaId: string | null;
  barberiaId: string;
}) {
  const thread = await loadConversationThreadForMutation(input);
  const updatedThread = await activateHumanConversationThread({ thread, requestedByUserId: input.requestedByUserId, includeLandingNotice: true, auditAction: 'CONVERSATION_THREAD_TAKEN' });
  return { thread: serializeConversationThread(updatedThread) };
}

export async function resolveConversationThread(input: {
  threadId: string;
  requestedByUserId: string;
  cuentaId: string | null;
  barberiaId: string;
}) {
  const thread = await loadConversationThreadForMutation(input);

  const [updatedThread] = await prisma.$transaction([
    prisma.conversationThread.update({
      where: { id: input.threadId },
      data: {
        mode: ConversationModeType.RESOLVED,
        resolvedAt: new Date(),
      },
      include: {
        messages: {
          orderBy: { createdAt: 'desc' },
          take: 1,
        },
        _count: {
          select: { messages: true },
        },
      },
    }),
    prisma.technicalAuditLog.create({
      data: {
        actorUserId: input.requestedByUserId,
        action: 'CONVERSATION_THREAD_RESOLVED',
        entityType: 'ConversationThread',
        entityId: input.threadId,
        metadataJson: {
          previousMode: thread.mode,
          nextMode: ConversationModeType.RESOLVED,
        } as Prisma.InputJsonValue,
      },
    }),
  ]);

  return {
    thread: serializeConversationThread(updatedThread),
  };
}

export async function returnConversationThreadToBot(input: {
  threadId: string;
  requestedByUserId: string;
  cuentaId: string | null;
  barberiaId: string;
}) {
  const thread = await loadConversationThreadForMutation(input);
  const nextMode = thread.channel === 'LANDING_ASSISTANT'
    ? ConversationModeType.BOT_ACTIVE
    : ConversationModeType.WAITING_USER;

  const [updatedThread] = await prisma.$transaction([
    prisma.conversationThread.update({
      where: { id: input.threadId },
      data: {
        mode: nextMode,
        assignedToUserId: null,
        handoffReason: null,
        botPausedAt: null,
        humanTakenAt: null,
        resolvedAt: null,
      },
      include: {
        messages: {
          orderBy: { createdAt: 'desc' },
          take: 1,
        },
        _count: {
          select: { messages: true },
        },
      },
    }),
    prisma.technicalAuditLog.create({
      data: {
        actorUserId: input.requestedByUserId,
        action: 'CONVERSATION_THREAD_RETURNED_TO_BOT',
        entityType: 'ConversationThread',
        entityId: input.threadId,
        metadataJson: {
          previousMode: thread.mode,
          nextMode,
        } as Prisma.InputJsonValue,
      },
    }),
  ]);

  if (isAccountBookingWhatsAppThread(thread)) {
    await returnAccountWhatsAppBookingSessionToBot({
      threadId: input.threadId,
      occurredAt: new Date(),
    });
  }

  return {
    thread: serializeConversationThread(updatedThread),
  };
}

export async function ingestWhatsAppWebhook(input: {
  rawBody: string;
  payload: unknown;
  ip?: string | null;
  userAgent?: string | null;
  signatureValidated: boolean;
}) {
  const fingerprint = buildWebhookFingerprint(input.rawBody);
  const dedupeKey = `communications.whatsapp.webhook.delivery.${fingerprint}`;
  const existing = await systemSettingsService.getSetting(dedupeKey, 'global');

  if (existing) {
    await prisma.technicalAuditLog.create({
      data: {
        actorUserId: null,
        action: 'CONVERSATION_ENGINE_WEBHOOK_DEDUPLICATED',
        entityType: 'ConversationWebhook',
        entityId: fingerprint,
        ip: input.ip ?? null,
        userAgent: input.userAgent ?? null,
        metadataJson: {
          channel: 'WHATSAPP',
          provider: 'META_CLOUD',
          dedupeKey,
        },
      },
    });

    return {
      accepted: true,
      deduplicated: true,
      fingerprint,
      eventCount: 0,
      messageCount: 0,
      statusCount: 0,
    };
  }

  const events = extractIncomingWhatsAppEvents(input.payload);
  const extractedMessageCount = events.filter((event) => event.kind === 'message').length;
  const extractedStatusCount = events.filter((event) => event.kind === 'status').length;
  const occurredAt = new Date();

  await systemSettingsService.setSetting({
    key: dedupeKey,
    value: occurredAt.toISOString(),
    category: 'communications',
    environment: 'global',
    metadataJson: {
      channel: 'WHATSAPP',
      provider: 'META_CLOUD',
      signatureValidated: input.signatureValidated,
      eventCount: events.length,
      messageCount: extractedMessageCount,
      statusCount: extractedStatusCount,
    },
  });

  let processedEventCount = 0;
  let processedMessageCount = 0;
  let processedStatusCount = 0;
  let duplicateEventCount = 0;

  if (events.length === 0) {
    const rawEvent = await recordRawWhatsAppWebhookEvent({
      payload: input.payload,
      rawBodyFingerprint: fingerprint,
    });

    await prisma.technicalAuditLog.create({
      data: {
        actorUserId: null,
        action: 'CONVERSATION_ENGINE_WEBHOOK_INGESTED',
        entityType: 'ConversationWebhook',
        entityId: fingerprint,
        ip: input.ip ?? null,
        userAgent: input.userAgent ?? null,
        metadataJson: {
          channel: 'WHATSAPP',
          provider: 'META_CLOUD',
          signatureValidated: input.signatureValidated,
          eventCount: rawEvent.duplicate ? 0 : 1,
          messageCount: 0,
          statusCount: 0,
          duplicateEventCount: rawEvent.duplicate ? 1 : 0,
          extractedEventCount: 0,
          rawEventRecorded: !rawEvent.duplicate,
        },
      },
    });

    return {
      accepted: true,
      deduplicated: rawEvent.duplicate,
      fingerprint,
      eventCount: rawEvent.duplicate ? 0 : 1,
      messageCount: 0,
      statusCount: 0,
    };
  }

  for (const event of events) {
    const resolvedWhatsAppChannel = await resolveIncomingWhatsAppChannelByPhoneNumberId(event.phoneNumberId);
    const webhookEvent = await recordIncomingWhatsAppWebhookEvent({
      event,
      whatsappChannelId: resolvedWhatsAppChannel?.id ?? null,
      rawBodyFingerprint: fingerprint,
    });

    if (webhookEvent.duplicate) {
      duplicateEventCount += 1;
      continue;
    }

    if (event.kind === 'status') {
      const previous = event.externalId && resolvedWhatsAppChannel
        ? await prisma.conversationMessage.findFirst({
          where: { externalMessageId: event.externalId, provider: 'META_CLOUD', direction: 'OUTBOUND', thread: { whatsappChannelId: resolvedWhatsAppChannel.id } },
          select: { id: true, externalStatus: true },
        }) : null;
      const statusRank: Record<string, number> = { sent: 1, delivered: 2, read: 3, failed: 4 };
      if (previous) {
        const previousRank = statusRank[(previous.externalStatus ?? '').toLowerCase()] ?? 0;
        const nextRank = statusRank[(event.status ?? '').toLowerCase()] ?? 0;
        if (nextRank >= previousRank) await prisma.conversationMessage.updateMany({ where: { id: previous.id, externalStatus: previous.externalStatus }, data: { externalStatus: event.status } });
      }
      if (webhookEvent.recordId) await prisma.communicationWebhookEvent.update({ where: { id: webhookEvent.recordId }, data: { processingStatus: CommunicationWebhookProcessingStatus.PROCESSED, processedAt: new Date() } });
      processedEventCount += 1; processedStatusCount += 1;
      continue;
    }

    if (event.kind === 'account_update') {
      processedEventCount += 1;

      if (webhookEvent.recordId) {
        await prisma.communicationWebhookEvent.update({
          where: { id: webhookEvent.recordId },
          data: {
            processingStatus: CommunicationWebhookProcessingStatus.PROCESSED,
            processedAt: new Date(),
          },
        });
      }

      await prisma.technicalAuditLog.create({
        data: {
          actorUserId: null,
          action: 'WHATSAPP_ACCOUNT_UPDATE_RECEIVED',
          entityType: 'WhatsAppWebhook',
          entityId: webhookEvent.recordId,
          metadataJson: {
            eventType: event.eventType,
            phoneNumberId: event.phoneNumberId,
            whatsappChannelId: resolvedWhatsAppChannel?.id ?? null,
            ownerType: resolvedWhatsAppChannel?.ownerType ?? null,
            status: event.status,
            rawPayload: event.rawPayload ?? null,
          },
        },
      });

      continue;
    }

    const context = await resolveConversationContext({
      channel: 'WHATSAPP',
      provider: 'META_CLOUD',
      whatsappChannelId: resolvedWhatsAppChannel?.id ?? null,
      phoneNumberId: event.phoneNumberId,
      externalContactId: event.whatsappContactId ?? event.waId,
      phoneNumber: event.phoneNumber,
      displayName: event.displayName,
      actorKindHint: event.actorKind,
      cuentaId: resolvedWhatsAppChannel?.ownerType === 'ACCOUNT' ? resolvedWhatsAppChannel.accountId : null,
      barberiaId: resolvedWhatsAppChannel?.ownerType === 'ACCOUNT' ? resolvedWhatsAppChannel.barberiaId : null,
    });

    const thread = await upsertConversationThread({
      ...context,
      channel: 'WHATSAPP',
      provider: 'META_CLOUD',
      direction: ConversationDirection.INBOUND,
      occurredAt,
    });

    const storedMessage = await persistConversationMessage({
      threadId: thread.id,
      channel: 'WHATSAPP',
      provider: 'META_CLOUD',
      direction: ConversationDirection.INBOUND,
      kind: event.kind === 'message' ? ConversationMessageKind.TEXT : ConversationMessageKind.STATUS,
      externalMessageId: event.externalId,
      textBody: event.text,
      externalStatus: event.status,
      payloadJson: {
        whatsappContactId: event.whatsappContactId,
        waId: event.waId,
        displayName: event.displayName,
        resolutionStatus: context.resolutionStatus,
        resolutionSource: context.resolutionSource,
      } as Prisma.InputJsonValue,
      actorKind: context.actorKind,
      participantUserId: context.participantUserId,
      clienteId: context.clienteId,
      barberoId: context.barberoId,
      cuentaId: context.cuentaId,
      barberiaId: context.barberiaId,
      sucursalId: context.sucursalId,
    });

    if (event.kind === 'message') {
      await handleIncomingDevOpsWhatsAppCommand({
        phoneNumber: event.phoneNumber ?? '',
        text: event.text ?? '',
        sourceThreadId: thread.id,
        sourceMessageId: storedMessage.id,
      });

      const isPlatformInstitutionalMessage = resolvedWhatsAppChannel?.ownerType === 'PLATFORM';

      if (!isPlatformInstitutionalMessage) {
        if (resolvedWhatsAppChannel?.ownerType === 'ACCOUNT' && resolvedWhatsAppChannel.id && resolvedWhatsAppChannel.accountId && resolvedWhatsAppChannel.barberiaId) {
          const assistantSessionBefore = await prisma.whatsAppBookingSession.findUnique({
            where: { threadId: thread.id },
            select: { id: true, state: true },
          });
          const assistantResult = await handleAccountWhatsAppBookingAssistantInbound({
            whatsappChannelId: resolvedWhatsAppChannel.id,
            accountId: resolvedWhatsAppChannel.accountId,
            barberiaId: resolvedWhatsAppChannel.barberiaId,
            threadId: thread.id,
            inboundMessageId: storedMessage.id,
            phoneNumber: event.phoneNumber,
            whatsappContactId: event.whatsappContactId,
            waId: event.waId,
            displayName: event.displayName,
            text: event.text,
            occurredAt: event.occurredAt ?? occurredAt,
          });

          if (assistantResult.handled) {
            const assistantMetadata = (assistantResult.metadata ?? {}) as Record<string, unknown>;
            let outboundAttempted = false;
            let outboundPersisted = false;
            let outboundProviderStatus: 'accepted' | 'failed' | 'not_attempted' = 'not_attempted';
            let graphErrorCode: string | null = null;
            let graphErrorMessageSanitized: string | null = null;
            let lastOutboundAtUpdated = false;

            await prisma.conversationMessage.update({
              where: { id: storedMessage.id },
              data: {
                payloadJson: {
                  whatsappContactId: event.whatsappContactId,
                  waId: event.waId,
                  displayName: event.displayName,
                  resolutionStatus: context.resolutionStatus,
                  resolutionSource: context.resolutionSource,
                  whatsAppBookingSessionId: assistantResult.sessionId ?? null,
                  assistantState: assistantResult.state ?? null,
                  assistantAction: typeof assistantMetadata.action === 'string' ? assistantMetadata.action : null,
                } as Prisma.InputJsonValue,
              },
            });

            // Re-read the operational authority immediately before sending. A
            // take/resolve can land after the inbound was persisted and while
            // the assistant was deriving its response.
            if (assistantResult.replyText
              && await canSendAccountWhatsAppAssistantReply(thread.id)
              && (thread.externalContactId ?? event.whatsappContactId ?? event.phoneNumber ?? event.waId)) {
              outboundAttempted = true;
              try {
                await sendConversationTextMessage({
                  channel: 'WHATSAPP',
                  provider: 'META_CLOUD',
                  threadId: thread.id,
                  to: thread.externalContactId ?? event.whatsappContactId ?? event.phoneNumber ?? event.waId!,
                  text: assistantResult.replyText,
                  actorKind: 'OWNER',
                  requiredOwnerType: 'ACCOUNT',
                  recipientScope: 'CUSTOMER_FINAL',
                  useCase: 'GENERAL',
                  metadata: {
                    source: 'whatsapp_booking_assistant',
                    ...assistantResult.metadata,
                  },
                });
                await prisma.whatsAppBookingSession.update({
                  where: { id: assistantResult.sessionId },
                  data: { lastOutboundAt: new Date() },
                });
                outboundPersisted = true;
                outboundProviderStatus = 'accepted';
                lastOutboundAtUpdated = true;
              } catch (error) {
                outboundProviderStatus = 'failed';
                graphErrorMessageSanitized = error instanceof Error ? error.message : 'Unknown error';
                graphErrorCode = extractGraphErrorCode(graphErrorMessageSanitized);
                await prisma.technicalAuditLog.create({
                  data: {
                    actorUserId: null,
                    action: 'WHATSAPP_BOOKING_ASSISTANT_REPLY_FAILED',
                    entityType: 'ConversationMessage',
                    entityId: storedMessage.id,
                    metadataJson: {
                      incomingPhoneNumberId: event.phoneNumberId,
                      messageKind: event.kind,
                      messageType: event.eventType,
                      messageTextNormalized: normalizeAssistantAuditText(event.text),
                      channelResolved: Boolean(resolvedWhatsAppChannel),
                      whatsappChannelId: resolvedWhatsAppChannel.id,
                      channelOwnerType: resolvedWhatsAppChannel.ownerType,
                      accountId: resolvedWhatsAppChannel.accountId,
                      barberiaId: resolvedWhatsAppChannel.barberiaId,
                      sessionId: assistantResult.sessionId ?? assistantSessionBefore?.id ?? null,
                      previousState: assistantSessionBefore?.state ?? null,
                      nextState: assistantResult.state ?? null,
                      branchOptionsCount: typeof assistantMetadata.branchOptionsCount === 'number' ? assistantMetadata.branchOptionsCount : null,
                      branchOptionsIds: Array.isArray(assistantMetadata.branchOptionsIds) ? assistantMetadata.branchOptionsIds : null,
                      assistantAction: mapAssistantAction(assistantMetadata.action),
                      ignoredReason: null,
                      outboundAttempted,
                      outboundPersisted,
                      outboundProviderStatus,
                      graphErrorCode,
                      graphErrorMessageSanitized,
                      lastOutboundAtUpdated,
                      threadId: thread.id,
                      message: graphErrorMessageSanitized,
                    },
                  },
                });
              }
            }

            await prisma.technicalAuditLog.create({
              data: {
                actorUserId: null,
                action: 'WHATSAPP_BOOKING_ASSISTANT_STEP',
                entityType: 'ConversationMessage',
                entityId: storedMessage.id,
                metadataJson: {
                  incomingPhoneNumberId: event.phoneNumberId,
                  messageKind: event.kind,
                  messageType: event.eventType,
                  messageTextNormalized: normalizeAssistantAuditText(event.text),
                  channelResolved: Boolean(resolvedWhatsAppChannel),
                  whatsappChannelId: resolvedWhatsAppChannel.id,
                  channelOwnerType: resolvedWhatsAppChannel.ownerType,
                  accountId: resolvedWhatsAppChannel.accountId,
                  barberiaId: resolvedWhatsAppChannel.barberiaId,
                  landingConfigFound: true,
                  bookingEnabled: true,
                  bookingMode: null,
                  bookingWhatsappDestination: 'ASSISTED',
                  whatsappAssistantEnabled: true,
                  sessionId: assistantResult.sessionId ?? assistantSessionBefore?.id ?? null,
                  previousState: assistantSessionBefore?.state ?? null,
                  nextState: assistantResult.state ?? null,
                  branchOptionsCount: typeof assistantMetadata.branchOptionsCount === 'number' ? assistantMetadata.branchOptionsCount : null,
                  branchOptionsIds: Array.isArray(assistantMetadata.branchOptionsIds) ? assistantMetadata.branchOptionsIds : null,
                  assistantAction: mapAssistantAction(assistantMetadata.action),
                  ignoredReason: assistantResult.replyText ? null : mapAssistantAction(assistantMetadata.action),
                  outboundAttempted,
                  outboundPersisted,
                  outboundProviderStatus,
                  graphErrorCode,
                  graphErrorMessageSanitized,
                  lastOutboundAtUpdated,
                } as Prisma.InputJsonValue,
              },
            });
          }
        }
      } else if (event.text) {
        const botResult = await handleInstitutionalWhatsAppBotInbound({
          threadId: thread.id,
          messageId: storedMessage.id,
          text: event.text,
          phoneNumber: event.phoneNumber,
          displayName: event.displayName,
        });

        if (botResult.handled && botResult.reply && (event.phoneNumber ?? event.waId)) {
          try {
            await sendConversationTextMessage({
              channel: 'WHATSAPP',
              provider: 'META_CLOUD',
              threadId: thread.id,
              to: event.phoneNumber ?? event.waId!,
              text: botResult.reply.text,
              actorKind: 'ADMINISTRATOR',
              requiredOwnerType: 'PLATFORM',
              recipientScope: 'SAAS_ACCOUNT',
              useCase: 'GENERAL',
              metadata: {
                source: 'institutional_whatsapp_bot',
                replyKind: botResult.reply.kind,
                ...botResult.reply.metadata,
              },
            });
          } catch (error) {
            await prisma.technicalAuditLog.create({
              data: {
                actorUserId: null,
                action: 'INSTITUTIONAL_WHATSAPP_BOT_FAILED',
                entityType: 'ConversationMessage',
                entityId: storedMessage.id,
                metadataJson: {
                  threadId: thread.id,
                  replyKind: botResult.reply.kind,
                  message: error instanceof Error ? error.message : 'Unknown error',
                },
              },
            });
          }
        }
      }
    }

    processedEventCount += 1;
    if (event.kind === 'message') {
      processedMessageCount += 1;
    } else {
      processedStatusCount += 1;
    }

    if (webhookEvent.recordId) {
      await prisma.communicationWebhookEvent.update({
        where: { id: webhookEvent.recordId },
        data: {
          processingStatus: CommunicationWebhookProcessingStatus.PROCESSED,
          processedAt: new Date(),
        },
      });
    }
  }

  await prisma.technicalAuditLog.create({
    data: {
      actorUserId: null,
      action: 'CONVERSATION_ENGINE_WEBHOOK_INGESTED',
      entityType: 'ConversationWebhook',
      entityId: fingerprint,
      ip: input.ip ?? null,
      userAgent: input.userAgent ?? null,
      metadataJson: {
        channel: 'WHATSAPP',
        provider: 'META_CLOUD',
        signatureValidated: input.signatureValidated,
        eventCount: processedEventCount,
        messageCount: processedMessageCount,
        statusCount: processedStatusCount,
        duplicateEventCount,
        extractedEventCount: events.length,
      },
    },
  });

  return {
    accepted: true,
    deduplicated: events.length > 0 ? processedEventCount === 0 : false,
    fingerprint,
    eventCount: processedEventCount,
    messageCount: processedMessageCount,
    statusCount: processedStatusCount,
  };
}


async function applyAccountWahaInboundTransition(input: {
  durableEventId: string;
  lease: WebhookLease;
  event: IncomingWahaEvent;
  sessionId: string | null;
  occurredAt: Date;
  resolvedChannel: ResolvedWhatsAppChannel & { id: string; ownerType: 'ACCOUNT'; accountId: string; barberiaId: string };
  ip?: string | null;
  userAgent?: string | null;
}) {
  return applyWebhookDomainTransition({
    ...input.lease,
    apply: async (tx) => {
      const context = await resolveConversationContext({
        channel: 'WHATSAPP', provider: 'WAHA', whatsappChannelId: input.resolvedChannel.id,
        externalContactId: input.event.whatsappContactId, phoneNumber: input.event.phoneNumber,
        displayName: null, actorKindHint: input.event.actorKind,
        cuentaId: input.resolvedChannel.accountId, barberiaId: input.resolvedChannel.barberiaId,
      });
      const thread = await upsertConversationThread({
        ...context, channel: 'WHATSAPP', provider: 'WAHA', direction: ConversationDirection.INBOUND,
        occurredAt: input.occurredAt, transaction: tx,
      });
      const storedMessage = await persistConversationMessage({
        threadId: thread.id, channel: 'WHATSAPP', provider: 'WAHA', direction: ConversationDirection.INBOUND,
        kind: ConversationMessageKind.TEXT,
        externalMessageId: input.event.externalId ? (input.sessionId ? `${input.sessionId}:${input.event.externalId}` : input.event.externalId) : `webhook:${input.durableEventId}`,
        textBody: input.event.text, externalStatus: null,
        payloadJson: {
          whatsappContactId: input.event.whatsappContactId, phoneNumber: input.event.phoneNumber,
          wahaSessionId: input.sessionId, resolutionStatus: context.resolutionStatus,
          resolutionSource: context.resolutionSource,
        } as Prisma.InputJsonValue,
        actorKind: context.actorKind, participantUserId: context.participantUserId,
        clienteId: context.clienteId, barberoId: context.barberoId, cuentaId: context.cuentaId,
        barberiaId: context.barberiaId, sucursalId: context.sucursalId, transaction: tx,
      });
      const assistantSessionBefore = await tx.whatsAppBookingSession.findUnique({
        where: { threadId: thread.id }, select: { id: true, state: true },
      });
      const assistantResult = await handleAccountWhatsAppBookingAssistantInbound({
        whatsappChannelId: input.resolvedChannel.id, accountId: input.resolvedChannel.accountId,
        barberiaId: input.resolvedChannel.barberiaId, threadId: thread.id,
        inboundMessageId: storedMessage.id, phoneNumber: input.event.phoneNumber,
        whatsappContactId: input.event.whatsappContactId, waId: null, displayName: null,
        text: input.event.text, occurredAt: input.event.occurredAt ?? input.occurredAt, transaction: tx,
      });
      const handledAssistantResult = assistantResult.handled ? assistantResult : null;
      const assistantMetadata = (handledAssistantResult?.metadata ?? {}) as Record<string, unknown>;
      await tx.conversationMessage.update({
        where: { id: storedMessage.id },
        data: { payloadJson: {
          whatsappContactId: input.event.whatsappContactId, phoneNumber: input.event.phoneNumber,
          wahaSessionId: input.sessionId, resolutionStatus: context.resolutionStatus,
          resolutionSource: context.resolutionSource, whatsAppBookingSessionId: handledAssistantResult?.sessionId ?? null,
          assistantState: handledAssistantResult?.state ?? null,
          assistantAction: typeof assistantMetadata.action === 'string' ? assistantMetadata.action : null,
        } as Prisma.InputJsonValue },
      });
      let delivery: Awaited<ReturnType<typeof enqueueWahaOutboundMessage>> | null = null;
      if (assistantResult.handled && assistantResult.replyText
        && await canSendAccountWhatsAppAssistantReply(thread.id, tx)
        && (thread.externalContactId ?? input.event.whatsappContactId ?? input.event.phoneNumber)) {
        delivery = await enqueueWahaOutboundMessage({
          thread, recipient: thread.externalContactId ?? input.event.whatsappContactId ?? input.event.phoneNumber!,
          text: assistantResult.replyText, actorKind: 'OWNER',
          metadata: { source: 'whatsapp_booking_assistant_waha', automation: 'BOT', ...assistantResult.metadata } as Prisma.InputJsonValue,
        }, tx);
        if (assistantResult.sessionId) {
          await tx.whatsAppBookingSession.update({ where: { id: assistantResult.sessionId }, data: { lastOutboundAt: new Date() } });
        }
      }
      if (assistantResult.handled) {
        await tx.technicalAuditLog.create({
          data: {
            actorUserId: null, action: 'WHATSAPP_BOOKING_ASSISTANT_STEP', entityType: 'ConversationMessage', entityId: storedMessage.id,
            metadataJson: {
              provider: 'WAHA', wahaSessionId: input.sessionId, incomingMessageId: input.event.externalId,
              channelResolved: true, whatsappChannelId: input.resolvedChannel.id, channelOwnerType: input.resolvedChannel.ownerType,
              accountId: input.resolvedChannel.accountId, barberiaId: input.resolvedChannel.barberiaId,
              landingConfigFound: true, bookingEnabled: true, whatsappAssistantEnabled: true,
              sessionId: assistantResult.sessionId ?? assistantSessionBefore?.id ?? null,
              previousState: assistantSessionBefore?.state ?? null, nextState: assistantResult.state ?? null,
              assistantAction: typeof assistantMetadata.action === 'string' ? assistantMetadata.action : null,
              ignoredReason: assistantResult.replyText ? null : (typeof assistantMetadata.action === 'string' ? assistantMetadata.action : null),
              outboundAttempted: Boolean(assistantResult.replyText), outboundPersisted: Boolean(delivery),
              outboundProviderStatus: delivery ? 'accepted' : 'not_attempted', threadId: thread.id,
            } as Prisma.InputJsonValue,
          },
        });
      }
      return {
        threadId: thread.id, inboundMessageId: storedMessage.id,
        outboundMessageId: delivery?.conversationMessageId ?? null, outboundDeliveryId: delivery?.id ?? null,
        resultJson: {
          handled: assistantResult.handled, sessionId: assistantResult.handled ? assistantResult.sessionId : null,
          state: assistantResult.handled ? assistantResult.state : null,
          action: typeof assistantMetadata.action === 'string' ? assistantMetadata.action : null,
          replyPersisted: Boolean(delivery),
        },
      };
    },
  });
}

export async function processPersistedWahaWebhookEvent(input: {
  rawBody: string;
  reprocessEventId?: string | null;
  lease?: WebhookLease;
  payload: unknown;
  ip?: string | null;
  userAgent?: string | null;
}) {
  const fingerprint = buildWebhookFingerprint(input.rawBody);
  const dedupeKey = `communications.whatsapp.waha.webhook.delivery.${fingerprint}`;
  const existing = await systemSettingsService.getSetting(dedupeKey, 'global');

  if (existing && !input.reprocessEventId) {
    await prisma.technicalAuditLog.create({
      data: {
        actorUserId: null,
        action: 'CONVERSATION_ENGINE_WEBHOOK_DEDUPLICATED',
        entityType: 'ConversationWebhook',
        entityId: fingerprint,
        ip: input.ip ?? null,
        userAgent: input.userAgent ?? null,
        metadataJson: {
          channel: 'WHATSAPP',
          provider: 'WAHA',
          dedupeKey,
        },
      },
    });

    return {
      accepted: true,
      deduplicated: true,
      fingerprint,
      eventCount: 0,
      messageCount: 0,
      statusCount: 0,
    };
  }

  const rootPayload = toRecord(input.payload);
  const sessionId = normalizeNullableString(rootPayload?.session);
  const events = extractIncomingWahaEvents(input.payload);
  const extractedMessageCount = events.filter((event) => event.kind === 'message').length;
  const extractedStatusCount = events.filter((event) => event.kind === 'status').length;
  const occurredAt = new Date();

  if (!existing) await systemSettingsService.setSetting({
    key: dedupeKey,
    value: occurredAt.toISOString(),
    category: 'communications',
    environment: 'global',
    metadataJson: {
      channel: 'WHATSAPP',
      provider: 'WAHA',
      eventCount: events.length,
      messageCount: extractedMessageCount,
      statusCount: extractedStatusCount,
      wahaSessionId: sessionId,
    },
  });

  let processedEventCount = 0;
  let processedMessageCount = 0;
  let processedStatusCount = 0;
  let duplicateEventCount = 0;

  if (events.length === 0) {
    const rawEvent = await recordRawWhatsAppWebhookEvent({
      payload: input.payload,
      rawBodyFingerprint: fingerprint,
      provider: 'WAHA',
    });

    await prisma.technicalAuditLog.create({
      data: {
        actorUserId: null,
        action: 'CONVERSATION_ENGINE_WEBHOOK_INGESTED',
        entityType: 'ConversationWebhook',
        entityId: fingerprint,
        ip: input.ip ?? null,
        userAgent: input.userAgent ?? null,
        metadataJson: {
          channel: 'WHATSAPP',
          provider: 'WAHA',
          eventCount: rawEvent.duplicate ? 0 : 1,
          messageCount: 0,
          statusCount: 0,
          duplicateEventCount: rawEvent.duplicate ? 1 : 0,
          extractedEventCount: 0,
          rawEventRecorded: !rawEvent.duplicate,
          wahaSessionId: sessionId,
        },
      },
    });

    return {
      accepted: true,
      deduplicated: rawEvent.duplicate,
      fingerprint,
      eventCount: rawEvent.duplicate ? 0 : 1,
      messageCount: 0,
      statusCount: 0,
    };
  }

  for (const event of events) {
    const provider = 'WAHA' as const;

    let resolvedChannel: ResolvedWhatsAppChannel | null = null;
    try {
      resolvedChannel = await resolveIncomingWhatsAppChannelByWahaSessionId(sessionId);
    } catch (error) {
      if (event.kind === 'message') {
        throw error;
      }

      // Status/raw events are recorded without a thread; a missing channel
      // must not prevent persisting the event (session lifecycle is WAHA-004).
      resolvedChannel = null;
    }

    if (!input.reprocessEventId) throw new Error('WAHA_DURABLE_EVENT_REQUIRED');
    const durableEvent = await prisma.communicationWebhookEvent.findUniqueOrThrow({ where: { id: input.reprocessEventId } });
    if (durableEvent.whatsappChannelId && durableEvent.whatsappChannelId !== resolvedChannel?.id) throw new Error('WAHA_DURABLE_CHANNEL_MISMATCH');
    const webhookEvent = { duplicate: false, recordId: durableEvent.id };

    if (webhookEvent.duplicate && webhookEvent.recordId !== input.reprocessEventId) {
      duplicateEventCount += 1;
      continue;
    }

    if (event.eventType === 'WAHA_MESSAGE_ANY' || event.eventType === 'WAHA_MESSAGE_ACK') {
      await reconcileWahaOutboundEvent({ sessionId: sessionId ?? '', externalMessageId: event.externalId, recipient: event.whatsappContactId, text: event.text, occurredAt: event.occurredAt, ack: event.status, ackOnly: event.eventType === 'WAHA_MESSAGE_ACK' });
      if (webhookEvent.recordId && !input.reprocessEventId) await prisma.communicationWebhookEvent.update({ where: { id: webhookEvent.recordId }, data: { processingStatus: CommunicationWebhookProcessingStatus.PROCESSED, processedAt: new Date() } });
      processedEventCount += 1;
      continue;
    }

    if (event.kind === 'status') {
      processedEventCount += 1;
      processedStatusCount += 1;

      if (webhookEvent.recordId && !input.reprocessEventId) {
        await prisma.communicationWebhookEvent.update({
          where: { id: webhookEvent.recordId },
          data: {
            processingStatus: CommunicationWebhookProcessingStatus.PROCESSED,
            processedAt: new Date(),
          },
        });
      }

      // WAHA-004: consumir session.status para actualizar el estado del canal
      // sin crear threads. El evento raw ya quedó persistido arriba.
      if (resolvedChannel?.id && event.eventType.startsWith('WAHA_SESSION') && event.status && WAHA_SESSION_STATES.has(event.status)) {
        await updateWhatsAppChannelSessionState({
          channelId: resolvedChannel.id,
          wahaSessionState: event.status,
        });
      }

      continue;
    }

    // ACCOUNT inbound messages have one authoritative, fenced transition.
    // Do not let the legacy path write a thread/session first and then ask the
    // assistant: recovery would otherwise see a partially advanced session.
    if (
      event.kind === 'message'
      && resolvedChannel?.ownerType === 'ACCOUNT'
      && resolvedChannel.id
      && resolvedChannel.accountId
      && resolvedChannel.barberiaId
    ) {
      if (!input.lease) throw new Error('WAHA_WEBHOOK_LEASE_REQUIRED');
      await applyAccountWahaInboundTransition({
        durableEventId: durableEvent.id,
        lease: input.lease,
        event,
        sessionId,
        occurredAt,
        resolvedChannel: resolvedChannel as ResolvedWhatsAppChannel & {
          id: string; ownerType: 'ACCOUNT'; accountId: string; barberiaId: string;
        },
        ip: input.ip,
        userAgent: input.userAgent,
      });
      processedEventCount += 1;
      processedMessageCount += 1;
      continue;
    }

    const context = await resolveConversationContext({
      channel: 'WHATSAPP',
      provider,
      whatsappChannelId: resolvedChannel?.id ?? null,
      externalContactId: event.whatsappContactId,
      phoneNumber: event.phoneNumber,
      displayName: null,
      actorKindHint: event.actorKind,
      cuentaId: resolvedChannel?.ownerType === 'ACCOUNT' ? resolvedChannel.accountId : null,
      barberiaId: resolvedChannel?.ownerType === 'ACCOUNT' ? resolvedChannel.barberiaId : null,
    });

    const thread = await upsertConversationThread({
      ...context,
      channel: 'WHATSAPP',
      provider,
      direction: ConversationDirection.INBOUND,
      occurredAt,
    });

    const storedMessage = await persistConversationMessage({
      threadId: thread.id,
      channel: 'WHATSAPP',
      provider,
      direction: ConversationDirection.INBOUND,
      kind: ConversationMessageKind.TEXT,
      externalMessageId: event.externalId ? (sessionId ? `${sessionId}:${event.externalId}` : event.externalId) : `webhook:${durableEvent.id}`,
      textBody: event.text,
      externalStatus: null,
      payloadJson: {
        whatsappContactId: event.whatsappContactId,
        phoneNumber: event.phoneNumber,
        wahaSessionId: sessionId,
        resolutionStatus: context.resolutionStatus,
        resolutionSource: context.resolutionSource,
      } as Prisma.InputJsonValue,
      actorKind: context.actorKind,
      participantUserId: context.participantUserId,
      clienteId: context.clienteId,
      barberoId: context.barberoId,
      cuentaId: context.cuentaId,
      barberiaId: context.barberiaId,
      sucursalId: context.sucursalId,
    });

    if (event.kind === 'message') {
      await handleIncomingDevOpsWhatsAppCommand({
        phoneNumber: event.phoneNumber ?? '',
        text: event.text ?? '',
        sourceThreadId: thread.id,
        sourceMessageId: storedMessage.id,
      });

      const isPlatformInstitutionalMessage = resolvedChannel?.ownerType === 'PLATFORM';

      if (!isPlatformInstitutionalMessage) {
        if (resolvedChannel?.ownerType === 'ACCOUNT' && resolvedChannel.id && resolvedChannel.accountId && resolvedChannel.barberiaId) {
          const assistantSessionBefore = await prisma.whatsAppBookingSession.findUnique({
            where: { threadId: thread.id },
            select: { id: true, state: true },
          });
          const assistantResult = await handleAccountWhatsAppBookingAssistantInbound({
            whatsappChannelId: resolvedChannel.id,
            accountId: resolvedChannel.accountId,
            barberiaId: resolvedChannel.barberiaId,
            threadId: thread.id,
            inboundMessageId: storedMessage.id,
            phoneNumber: event.phoneNumber,
            whatsappContactId: event.whatsappContactId,
            waId: null,
            displayName: null,
            text: event.text,
            occurredAt: event.occurredAt ?? occurredAt,
          });

          if (assistantResult.handled) {
            const assistantMetadata = (assistantResult.metadata ?? {}) as Record<string, unknown>;
            let outboundAttempted = false;
            let outboundPersisted = false;
            let outboundProviderStatus: 'accepted' | 'failed' | 'not_attempted' = 'not_attempted';

            await prisma.conversationMessage.update({
              where: { id: storedMessage.id },
              data: {
                payloadJson: {
                  whatsappContactId: event.whatsappContactId,
                  phoneNumber: event.phoneNumber,
                  wahaSessionId: sessionId,
                  resolutionStatus: context.resolutionStatus,
                  resolutionSource: context.resolutionSource,
                  whatsAppBookingSessionId: assistantResult.sessionId ?? null,
                  assistantState: assistantResult.state ?? null,
                  assistantAction: typeof assistantMetadata.action === 'string' ? assistantMetadata.action : null,
                } as Prisma.InputJsonValue,
              },
            });

            // Keep the same handoff barrier for WAHA and Meta ACCOUNT.
            if (assistantResult.replyText
              && await canSendAccountWhatsAppAssistantReply(thread.id)
              && (thread.externalContactId ?? event.whatsappContactId ?? event.phoneNumber)) {
              outboundAttempted = true;
              try {
                await sendConversationTextMessage({
                  channel: 'WHATSAPP',
                  provider: 'WAHA',
                  threadId: thread.id,
                  to: thread.externalContactId ?? event.whatsappContactId ?? event.phoneNumber!,
                  text: assistantResult.replyText,
                  actorKind: 'OWNER',
                  requiredOwnerType: 'ACCOUNT',
                  recipientScope: 'CUSTOMER_FINAL',
                  useCase: 'GENERAL',
                  metadata: {
                    source: 'whatsapp_booking_assistant_waha',
                    automation: 'BOT',
                    ...assistantResult.metadata,
                  },
                });
                await prisma.whatsAppBookingSession.update({
                  where: { id: assistantResult.sessionId },
                  data: { lastOutboundAt: new Date() },
                });
                outboundPersisted = true;
                outboundProviderStatus = 'accepted';
              } catch (error) {
                outboundProviderStatus = 'failed';
                await prisma.technicalAuditLog.create({
                  data: {
                    actorUserId: null,
                    action: 'WHATSAPP_BOOKING_ASSISTANT_REPLY_FAILED',
                    entityType: 'ConversationMessage',
                    entityId: storedMessage.id,
                    metadataJson: {
                      provider: 'WAHA',
                      wahaSessionId: sessionId,
                      incomingMessageId: event.externalId,
                      channelResolved: Boolean(resolvedChannel),
                      whatsappChannelId: resolvedChannel.id,
                      channelOwnerType: resolvedChannel.ownerType,
                      accountId: resolvedChannel.accountId,
                      barberiaId: resolvedChannel.barberiaId,
                      sessionId: assistantResult.sessionId ?? assistantSessionBefore?.id ?? null,
                      previousState: assistantSessionBefore?.state ?? null,
                      nextState: assistantResult.state ?? null,
                      assistantAction: typeof assistantMetadata.action === 'string' ? assistantMetadata.action : null,
                      outboundAttempted,
                      outboundPersisted,
                      outboundProviderStatus,
                      threadId: thread.id,
                      message: error instanceof Error ? error.message : 'Unknown error',
                    } as Prisma.InputJsonValue,
                  },
                });
                throw error;
              }
            }

            await prisma.technicalAuditLog.create({
              data: {
                actorUserId: null,
                action: 'WHATSAPP_BOOKING_ASSISTANT_STEP',
                entityType: 'ConversationMessage',
                entityId: storedMessage.id,
                metadataJson: {
                  provider: 'WAHA',
                  wahaSessionId: sessionId,
                  incomingMessageId: event.externalId,
                  channelResolved: Boolean(resolvedChannel),
                  whatsappChannelId: resolvedChannel.id,
                  channelOwnerType: resolvedChannel.ownerType,
                  accountId: resolvedChannel.accountId,
                  barberiaId: resolvedChannel.barberiaId,
                  landingConfigFound: true,
                  bookingEnabled: true,
                  whatsappAssistantEnabled: true,
                  sessionId: assistantResult.sessionId ?? assistantSessionBefore?.id ?? null,
                  previousState: assistantSessionBefore?.state ?? null,
                  nextState: assistantResult.state ?? null,
                  assistantAction: typeof assistantMetadata.action === 'string' ? assistantMetadata.action : null,
                  ignoredReason: assistantResult.replyText ? null : (typeof assistantMetadata.action === 'string' ? assistantMetadata.action : null),
                  outboundAttempted,
                  outboundPersisted,
                  outboundProviderStatus,
                  threadId: thread.id,
                } as Prisma.InputJsonValue,
              },
            });
          }
        }
      }
    }

    processedEventCount += 1;
    if (event.kind === 'message') {
      processedMessageCount += 1;
    } else {
      processedStatusCount += 1;
    }

    if (webhookEvent.recordId && !input.reprocessEventId) {
      await prisma.communicationWebhookEvent.update({
        where: { id: webhookEvent.recordId },
        data: {
          processingStatus: CommunicationWebhookProcessingStatus.PROCESSED,
          processedAt: new Date(),
        },
      });
    }
  }

  await prisma.technicalAuditLog.create({
    data: {
      actorUserId: null,
      action: 'CONVERSATION_ENGINE_WEBHOOK_INGESTED',
      entityType: 'ConversationWebhook',
      entityId: fingerprint,
      ip: input.ip ?? null,
      userAgent: input.userAgent ?? null,
      metadataJson: {
        channel: 'WHATSAPP',
        provider: 'WAHA',
        eventCount: processedEventCount,
        messageCount: processedMessageCount,
        statusCount: processedStatusCount,
        duplicateEventCount,
        extractedEventCount: events.length,
        wahaSessionId: sessionId,
      },
    },
  });

  return {
    accepted: true,
    deduplicated: events.length > 0 ? processedEventCount === 0 : false,
    fingerprint,
    eventCount: processedEventCount,
    messageCount: processedMessageCount,
    statusCount: processedStatusCount,
  };
}


type WahaWebhookAcceptance = {
  accepted: true;
  deduplicated: boolean;
  fingerprint: string;
  eventCount: number;
  messageCount: number;
  statusCount: number;
};

/**
 * Stores each WAHA event before it can reach the conversation domain.  The
 * event row, rather than the HTTP request, is the recovery source of truth.
 */
async function persistWahaWebhookEvents(input: {
  rawBody: string;
  payload: unknown;
  ip?: string | null;
  userAgent?: string | null;
}): Promise<{ acceptance: WahaWebhookAcceptance; eventIds: string[] }> {
  const fingerprint = buildWebhookFingerprint(input.rawBody);
  const rootPayload = toRecord(input.payload);
  const sessionId = normalizeNullableString(rootPayload?.session);
  const events = extractIncomingWahaEvents(input.payload);
  const eventIds: string[] = [];
  let duplicates = 0;

  if (events.length === 0) {
    // Preserve the legacy raw audit record. There is no domain effect to
    // recover when WAHA sends a payload without an extractable event.
    const rawEvent = await recordRawWhatsAppWebhookEvent({ payload: input.payload, rawBodyFingerprint: fingerprint, provider: 'WAHA' });
    return { acceptance: { accepted: true, deduplicated: rawEvent.duplicate, fingerprint, eventCount: rawEvent.duplicate ? 0 : 1, messageCount: 0, statusCount: 0 }, eventIds };
  }

  for (const event of events) {
    let resolvedChannel: ResolvedWhatsAppChannel | null = null;
    try {
      resolvedChannel = await resolveIncomingWhatsAppChannelByWahaSessionId(sessionId);
    } catch {
      // Keep the payload durable even if its session cannot currently be
      // resolved. The processor will retry/fail from this durable event.
      resolvedChannel = null;
    }
    const recorded = await recordIncomingWhatsAppWebhookEvent({
      event: toPersistableIncomingWahaEvent(event),
      whatsappChannelId: resolvedChannel?.id ?? null,
      rawBodyFingerprint: fingerprint,
      provider: 'WAHA',
      wahaSessionId: sessionId,
      wahaEventName: normalizeNullableString(rootPayload?.event),
    });
    if (recorded.recordId) eventIds.push(recorded.recordId);
    if (recorded.duplicate) duplicates += 1;
  }

  await prisma.technicalAuditLog.create({
    data: {
      actorUserId: null, action: 'CONVERSATION_ENGINE_WEBHOOK_ACCEPTED', entityType: 'ConversationWebhook', entityId: fingerprint,
      ip: input.ip ?? null, userAgent: input.userAgent ?? null,
      metadataJson: { channel: 'WHATSAPP', provider: 'WAHA', wahaSessionId: sessionId, eventCount: events.length, duplicateEventCount: duplicates },
    },
  });
  return {
    acceptance: {
      accepted: true, deduplicated: duplicates === events.length, fingerprint,
      eventCount: events.length - duplicates,
      messageCount: events.filter((event) => event.kind === 'message').length,
      statusCount: events.filter((event) => event.kind === 'status').length,
    },
    eventIds,
  };
}

/**
 * HTTP entrypoint: authentication happens in the route, then this function
 * durably accepts events and delegates every domain effect to the same CAS
 * primitive used by scheduler recovery.
 */
export async function ingestWahaWebhook(input: {
  rawBody: string;
  payload: unknown;
  ip?: string | null;
  userAgent?: string | null;
}): Promise<WahaWebhookAcceptance> {
  const persisted = await persistWahaWebhookEvents(input);
  const workerPrefix = `waha-http-${crypto.randomUUID()}`;
  // A post-persistence processing failure is intentionally accepted here:
  // claimAndProcess marks it FAILED and the scheduler owns retry.
  await Promise.allSettled(persisted.eventIds.map((eventId) => claimAndProcessWebhookEvent(
    eventId,
    `${workerPrefix}:${eventId}`,
    async (event, lease) => {
      const payload = event.payloadJson as Record<string, unknown> | null;
      const raw = payload?.rawPayload;
      const session = typeof payload?.wahaSessionId === 'string' ? payload.wahaSessionId : null;
      if (!raw || !session) throw new Error('El evento WAHA no contiene un payload recuperable.');
      await processPersistedWahaWebhookEvent({
        rawBody: event.rawBodyFingerprint ?? '',
        payload: { event: typeof payload?.wahaEventName === 'string' ? payload.wahaEventName : (event.eventType === 'MESSAGE_TEXT' ? 'message' : 'status'), session, payload: raw },
        reprocessEventId: event.id,
        lease,
        ip: input.ip,
        userAgent: input.userAgent,
      });
    },
  )));
  return persisted.acceptance;
}

export async function sendConversationTextMessage(input: ConversationSendTextInput) {
  const existingThread = input.threadId ? await resolveOutboundThread(input.threadId) : null;

  // Inbox replies claim human attention before resolving transport or calling a
  // provider, so a concurrent customer inbound observes the pause instead of
  // racing a bot reply against the staff message.
  if (existingThread && input.requestedByUserId) {
    await activateHumanConversationThread({
      thread: existingThread,
      requestedByUserId: input.requestedByUserId,
      includeLandingNotice: false,
      auditAction: 'CONVERSATION_THREAD_HUMAN_REPLY_AUTHORIZED',
    });
  }

  let provider = resolveCommunicationProvider({
    channel: input.channel,
    provider: input.provider ?? null,
  });
  let providerInput: ConversationSendTextInput = input;
  let resolvedChannelOwnerType: 'PLATFORM' | 'ACCOUNT' | null = null;
  let resolvedWhatsAppRuntimeSource: 'channel_secret' | 'legacy_runtime' | null = null;

  if (input.channel === 'WHATSAPP') {
    const selectedChannelId = existingThread?.whatsappChannelId ?? null;

    if (selectedChannelId) {
      const channel = await getWhatsAppChannelById(selectedChannelId);

      if (!channel) {
        const error = new Error('El canal WhatsApp asociado al thread no existe.');
        error.name = 'WHATSAPP_CHANNEL_NOT_FOUND';
        throw error;
      }

      if (channel.provider === 'WAHA') {
        const runtime = await resolveOutgoingWahaRuntimeByChannelId(selectedChannelId);
        resolvedChannelOwnerType = runtime.channel.ownerType;

        if (input.requiredOwnerType && runtime.channel.ownerType !== input.requiredOwnerType) {
          const error = new Error(input.requiredOwnerType === 'ACCOUNT'
            ? 'La comunicación requiere un canal ACCOUNT y el thread está asociado al canal institucional.'
            : 'La comunicación requiere un canal PLATFORM y el thread no está asociado a ese tipo de canal.');
          error.name = 'WHATSAPP_CHANNEL_OWNER_TYPE_MISMATCH';
          throw error;
        }

        provider = resolveCommunicationProvider({
          channel: input.channel,
          provider: 'WAHA',
        });
        resolvedWhatsAppRuntimeSource = null;
        providerInput = {
          ...input,
          provider: 'WAHA',
          wahaRuntimeOverride: {
            sessionId: runtime.sessionId,
            instanceId: runtime.instanceId,
            apiUrl: runtime.apiUrl,
            apiKey: runtime.apiKey,
          },
        };
      } else {
        const runtime = await resolveOutgoingWhatsAppRuntimeByChannelId(selectedChannelId);
        resolvedChannelOwnerType = runtime.channel.ownerType;

        if (input.requiredOwnerType && runtime.channel.ownerType !== input.requiredOwnerType) {
          const error = new Error(input.requiredOwnerType === 'ACCOUNT'
            ? 'La comunicación requiere un canal ACCOUNT y el thread está asociado al canal institucional.'
            : 'La comunicación requiere un canal PLATFORM y el thread no está asociado a ese tipo de canal.');
          error.name = 'WHATSAPP_CHANNEL_OWNER_TYPE_MISMATCH';
          throw error;
        }

        provider = resolveCommunicationProvider({
          channel: input.channel,
          provider: runtime.provider as ConversationProvider,
        });
        resolvedWhatsAppRuntimeSource = runtime.source;
        providerInput = {
          ...input,
          provider: runtime.provider as ConversationProvider,
          whatsappRuntimeOverride: {
            phoneNumberId: runtime.phoneNumberId,
            accessToken: runtime.accessToken,
          },
        };
      }
    } else if (input.requiredOwnerType === 'ACCOUNT') {
      const error = new Error('La comunicación requiere un canal ACCOUNT y el thread no tiene un canal WhatsApp asociado.');
      error.name = 'WHATSAPP_ACCOUNT_CHANNEL_REQUIRED';
      throw error;
    }
  }

  if (provider.provider === 'WAHA' && existingThread?.whatsappChannelId) {
    const delivery = await prisma.$transaction((tx) => enqueueWahaOutboundMessage({
      thread: existingThread, text: input.text, recipient: input.to, actorKind: input.actorKind,
      participantUserId: input.participantUserId, clienteId: input.clienteId, barberoId: input.barberoId,
      metadata: input.metadata as Prisma.InputJsonValue | undefined,
    }, tx));
    // Durable acceptance completes the inbound. The delivery scheduler alone owns transport/retry.
    return { channel: 'WHATSAPP' as const, provider: 'WAHA' as const, accepted: true,
      externalMessageId: null, externalRecipientId: delivery.recipient };
  }

  try {
    const result = await provider.sendTextMessage(providerInput);
    const occurredAt = new Date();
    const context = await resolveConversationContext({
      channel: input.channel,
      provider: result.provider,
      whatsappChannelId: existingThread?.whatsappChannelId ?? null,
      existingExternalContactKey: existingThread?.externalContactKey ?? null,
      externalContactId: result.externalRecipientId ?? input.to,
      phoneNumber: deriveWhatsAppPhoneNumber(input.to),
      displayName: existingThread?.displayName ?? null,
      actorKindHint: input.actorKind ?? (existingThread?.participantKind as ConversationActorKind | null) ?? null,
      participantUserId: input.participantUserId ?? existingThread?.participantUserId ?? null,
      clienteId: input.clienteId ?? existingThread?.clienteId ?? null,
      barberoId: input.barberoId ?? existingThread?.barberoId ?? null,
      cuentaId: input.cuentaId ?? existingThread?.cuentaId ?? null,
      barberiaId: input.barberiaId ?? existingThread?.barberiaId ?? null,
      sucursalId: input.sucursalId ?? existingThread?.sucursalId ?? null,
    });
    const messageActorKind = input.actorKind ?? context.actorKind;

    const thread = await upsertConversationThread({
      ...context,
      channel: input.channel,
      provider: result.provider,
      direction: ConversationDirection.OUTBOUND,
      occurredAt,
    });

    await persistConversationMessage({
      threadId: thread.id,
      channel: input.channel,
      provider: result.provider,
      direction: ConversationDirection.OUTBOUND,
      kind: ConversationMessageKind.TEXT,
      externalMessageId: result.externalMessageId,
      textBody: input.text,
      externalStatus: null,
      payloadJson: {
        metadata: input.metadata ?? null,
      } as Prisma.InputJsonValue,
      actorKind: messageActorKind,
      participantUserId: context.participantUserId,
      clienteId: context.clienteId,
      barberoId: context.barberoId,
      cuentaId: context.cuentaId,
      barberiaId: context.barberiaId,
      sucursalId: context.sucursalId,
    });

    if (input.requestedByUserId) {
      await prisma.conversationThread.update({
        where: { id: thread.id },
        data: {
          mode: ConversationModeType.HUMAN_ACTIVE,
          assignedToUserId: input.requestedByUserId,
          humanTakenAt: new Date(),
          resolvedAt: null,
        },
      });
    }

    await prisma.technicalAuditLog.create({
      data: {
        actorUserId: input.requestedByUserId ?? null,
        action: 'CONVERSATION_OUTBOUND_SENT',
        entityType: 'ConversationMessage',
        entityId: result.externalMessageId ?? `outbound:${Date.now()}`,
        metadataJson: {
          channel: result.channel,
          provider: result.provider,
          accepted: result.accepted,
          externalRecipientId: result.externalRecipientId,
          whatsappChannelId: context.whatsappChannelId,
          resolvedChannelOwnerType,
          resolvedWhatsAppRuntimeSource,
          actorKind: context.actorKind,
          threadId: thread.id,
          metadata: input.metadata ?? null,
        } as Prisma.InputJsonValue,
      },
    });

    return result;
  } catch (error) {
    await prisma.technicalAuditLog.create({
      data: {
        actorUserId: input.requestedByUserId ?? null,
        action: 'CONVERSATION_OUTBOUND_FAILED',
        entityType: 'ConversationMessage',
        entityId: `failed:${Date.now()}`,
        metadataJson: {
          channel: input.channel,
          provider: input.provider ?? 'META_CLOUD',
          threadId: input.threadId ?? null,
          requiredOwnerType: input.requiredOwnerType ?? null,
          recipientScope: input.recipientScope ?? null,
          useCase: input.useCase ?? null,
          actorKind: input.actorKind ?? 'UNKNOWN',
          message: error instanceof Error ? error.message : 'Unknown error',
          metadata: input.metadata ?? null,
        } as Prisma.InputJsonValue,
      },
    });

    throw error;
  }
}

export function getConversationEngineStatus() {
  return {
    version: 'phase-2-persisted-foundation',
    supportedChannels: ['WHATSAPP'] as ConversationChannel[],
    supportedProviders: ['META_CLOUD', 'WAHA'] as ConversationProvider[],
    supportedActorKinds: ['CLIENTE', 'PROFESIONAL', 'OWNER', 'ADMINISTRATOR', 'DEVOPS', 'UNKNOWN'] as ConversationActorKind[],
    routingMode: 'provider-abstracted',
    persistenceMode: 'conversation_threads_and_messages',
    resolutionMode: 'thread_reuse_then_phone_match',
    managementCapabilities: ['THREAD_LIST', 'MESSAGE_LIST', 'RESOLUTION_CANDIDATES', 'MANUAL_RESOLUTION'],
  };
}
