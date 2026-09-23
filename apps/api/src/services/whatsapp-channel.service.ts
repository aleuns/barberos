import { Prisma, WhatsAppChannelOwnerType, WhatsAppChannelStatus, WhatsAppChannelUseCase } from '@prisma/client';
import { prisma } from '../lib/prisma';
import { env } from '../lib/env';
import { getPublicApiUrl } from '../lib/public-urls';
import { secretService } from './secret.service';
import { resolveWhatsAppRuntimeConfig, whatsappSecretKeys } from './whatsapp-config.service';

export const PLATFORM_WHATSAPP_CHANNEL_SECRET_ENVIRONMENT = 'whatsapp-channel:platform';
export const DEFAULT_PLATFORM_WHATSAPP_DISPLAY_PHONE_NUMBER = '+54 9 291 4444509';

export function buildWhatsAppChannelSecretEnvironment(channelId: string) {
  return `whatsapp-channel:${channelId}`;
}

export type ResolvedWhatsAppChannel = {
  id: string | null;
  source: 'database' | 'legacy_runtime';
  ownerType: WhatsAppChannelOwnerType;
  useCase: WhatsAppChannelUseCase;
  provider: string;
  status: WhatsAppChannelStatus;
  accountId: string | null;
  barberiaId: string | null;
  wabaId: string | null;
  phoneNumberId: string | null;
  displayPhoneNumber: string | null;
  verifiedName: string | null;
  connectedAt: Date | null;
  disconnectedAt: Date | null;
  webhookSubscribedAt: Date | null;
  lastError: string | null;
  wahaSessionId: string | null;
  wahaInstanceId: string | null;
  wahaSessionState: string | null;
  metadataJson: unknown;
  operational: boolean;
  secretEnvironment: string | null;
};

export type ResolvedOutgoingWhatsAppRuntime = {
  channel: ResolvedWhatsAppChannel;
  source: 'channel_secret' | 'legacy_runtime';
  provider: string;
  phoneNumberId: string;
  accessToken: string;
};

export type ResolvedOutgoingWahaRuntime = {
  channel: ResolvedWhatsAppChannel;
  provider: 'WAHA';
  sessionId: string;
  instanceId: string | null;
  apiUrl: string;
  apiKey: string | null;
};

export type MaskedWhatsAppChannel = {
  id: string | null;
  source: 'database' | 'legacy_runtime';
  ownerType: WhatsAppChannelOwnerType;
  useCase: WhatsAppChannelUseCase;
  provider: string;
  status: WhatsAppChannelStatus;
  accountId: string | null;
  barberiaId: string | null;
  wabaIdMasked: string | null;
  phoneNumberIdMasked: string | null;
  displayPhoneNumber: string | null;
  verifiedName: string | null;
  connectedAt: string | null;
  disconnectedAt: string | null;
  webhookSubscribedAt: string | null;
  lastError: string | null;
  metadataJson: unknown;
  operational: boolean;
  secretEnvironment: string | null;
  hasStoredAccessToken: boolean;
  usesLegacyFallback: boolean;
};

export type WhatsAppChannelDiagnostic = {
  channel: MaskedWhatsAppChannel;
  diagnostic: {
    source: 'database' | 'legacy_runtime';
    ownerType: WhatsAppChannelOwnerType;
    useCase: WhatsAppChannelUseCase;
    operational: boolean;
    status: WhatsAppChannelStatus;
    hasPhoneNumberId: boolean;
    hasWabaId: boolean;
    hasDisplayPhoneNumber: boolean;
    hasStoredAccessToken: boolean;
    usesLegacyFallback: boolean;
    legacyConfigOperational: boolean;
    legacyConfigEnabled: boolean;
    webhookConfigured: boolean;
    warningCode: string | null;
    warningMessage: string | null;
  };
};

export type PlatformDiagnosticMode = 'PERSISTED_PLATFORM' | 'LEGACY_GLOBAL';
export type PlatformChecklistStatus = 'OK' | 'MISSING' | 'PENDING' | 'ERROR' | 'UNKNOWN';

export type PlatformOperationalDiagnostic = {
  mode: PlatformDiagnosticMode;
  hasPersistedPlatformChannel: boolean;
  channel: MaskedWhatsAppChannel;
  ownerType: WhatsAppChannelOwnerType;
  useCase: WhatsAppChannelUseCase;
  status: WhatsAppChannelStatus;
  displayPhoneNumber: string | null;
  provider: string;
  phoneNumberIdMasked: string | null;
  wabaIdMasked: string | null;
  accessTokenConfigured: boolean;
  appSecretConfigured: boolean;
  verifyTokenConfigured: boolean;
  expectedWebhookUrl: string;
  configuredWebhookUrl: string | null;
  lastInbound: {
    id: string;
    eventType: string;
    processingStatus: string;
    receivedAt: string;
    occurredAt: string | null;
    externalContactIdMasked: string | null;
  } | null;
  lastOutbound: {
    id: string;
    createdAt: string;
    externalMessageIdMasked: string | null;
    externalStatus: string | null;
    threadId: string;
  } | null;
  lastError: {
    source: 'channel' | 'webhook_event' | 'audit_log';
    message: string;
    at: string | null;
  } | null;
};

export type PlatformCloudApiChecklist = {
  mode: PlatformDiagnosticMode;
  expectedWebhookUrl: string;
  channel: {
    ownerType: WhatsAppChannelOwnerType;
    useCase: WhatsAppChannelUseCase;
    status: WhatsAppChannelStatus;
    displayPhoneNumber: string | null;
    phoneNumberIdMasked: string | null;
    wabaIdMasked: string | null;
    accountId: string | null;
    barberiaId: string | null;
  };
  items: Array<{
    key: string;
    label: string;
    status: PlatformChecklistStatus;
    detail: string;
  }>;
};

function buildOperationalError(message: string, name: string) {
  const error = new Error(message);
  error.name = name;
  return error;
}

function maskIdentifier(value: string | null) {
  return secretService.maskSecretValue(value);
}

function toIsoString(value: Date | null) {
  return value?.toISOString() ?? null;
}

function buildPlatformMode(channel: ResolvedWhatsAppChannel): PlatformDiagnosticMode {
  return channel.source === 'database' ? 'PERSISTED_PLATFORM' : 'LEGACY_GLOBAL';
}

function getExpectedPlatformWebhookUrl() {
  return `${getPublicApiUrl()}/api/communications/whatsapp/webhook`;
}

function buildLegacyThreadWhere(): Prisma.ConversationThreadWhereInput {
  return {
    whatsappChannelId: null,
    channel: 'WHATSAPP',
    provider: 'META_CLOUD',
    externalContactKey: {
      startsWith: 'whatsapp:META_CLOUD:legacy:',
    },
  };
}

function buildEmptyLegacyPlatformChannel(config: Awaited<ReturnType<typeof resolveWhatsAppRuntimeConfig>>): ResolvedWhatsAppChannel {
  return {
    id: null,
    source: 'legacy_runtime',
    ownerType: 'PLATFORM',
    useCase: 'PLATFORM_COMMERCIAL',
    provider: config.provider ?? 'META_CLOUD',
    status: 'NO_CONECTADO',
    accountId: null,
    barberiaId: null,
    wabaId: config.businessAccountId ?? null,
    phoneNumberId: config.phoneNumberId ?? null,
    displayPhoneNumber: DEFAULT_PLATFORM_WHATSAPP_DISPLAY_PHONE_NUMBER,
    verifiedName: null,
    connectedAt: null,
    disconnectedAt: null,
    webhookSubscribedAt: null,
    lastError: config.lastError,
    wahaSessionId: null,
    wahaInstanceId: null,
    wahaSessionState: null,
    metadataJson: {
      legacySource: config.source,
      warningCode: config.warningCode,
      warningMessage: config.warningMessage,
      placeholder: true,
    },
    operational: false,
    secretEnvironment: PLATFORM_WHATSAPP_CHANNEL_SECRET_ENVIRONMENT,
  };
}

function buildPlatformThreadWhere(channel: ResolvedWhatsAppChannel): Prisma.ConversationThreadWhereInput {
  if (channel.id) {
    return {
      whatsappChannelId: channel.id,
    };
  }

  return buildLegacyThreadWhere();
}

async function getLatestPlatformInbound(channel: ResolvedWhatsAppChannel) {
  const event = await prisma.communicationWebhookEvent.findFirst({
    where: {
      channel: 'WHATSAPP',
      provider: 'META_CLOUD',
      ...(channel.id
        ? {
            OR: [
              { whatsappChannelId: channel.id },
              ...(channel.phoneNumberId ? [{ phoneNumberId: channel.phoneNumberId }] : []),
            ],
          }
        : (channel.phoneNumberId ? { phoneNumberId: channel.phoneNumberId } : {})),
      eventType: {
        startsWith: 'MESSAGE',
      },
    },
    orderBy: { receivedAt: 'desc' },
    select: {
      id: true,
      eventType: true,
      processingStatus: true,
      receivedAt: true,
      occurredAt: true,
      externalContactId: true,
      errorMessage: true,
    },
  });

  if (!event) {
    return null;
  }

  return {
    id: event.id,
    eventType: event.eventType,
    processingStatus: event.processingStatus,
    receivedAt: event.receivedAt.toISOString(),
    occurredAt: toIsoString(event.occurredAt),
    externalContactIdMasked: maskIdentifier(event.externalContactId),
    errorMessage: event.errorMessage,
  };
}

async function getLatestPlatformOutbound(channel: ResolvedWhatsAppChannel) {
  const message = await prisma.conversationMessage.findFirst({
    where: {
      channel: 'WHATSAPP',
      provider: 'META_CLOUD',
      direction: 'OUTBOUND',
      thread: buildPlatformThreadWhere(channel),
    },
    orderBy: { createdAt: 'desc' },
    select: {
      id: true,
      threadId: true,
      externalMessageId: true,
      externalStatus: true,
      createdAt: true,
    },
  });

  if (!message) {
    return null;
  }

  return {
    id: message.id,
    threadId: message.threadId,
    createdAt: message.createdAt.toISOString(),
    externalMessageIdMasked: maskIdentifier(message.externalMessageId),
    externalStatus: message.externalStatus,
  };
}

async function getLatestPlatformKnownError(channel: ResolvedWhatsAppChannel) {
  if (channel.lastError) {
    return {
      source: 'channel' as const,
      message: channel.lastError,
      at: toIsoString(channel.disconnectedAt ?? channel.connectedAt),
    };
  }

  const latestWebhookError = await prisma.communicationWebhookEvent.findFirst({
    where: {
      channel: 'WHATSAPP',
      provider: 'META_CLOUD',
      errorMessage: {
        not: null,
      },
      ...(channel.id
        ? {
            OR: [
              { whatsappChannelId: channel.id },
              ...(channel.phoneNumberId ? [{ phoneNumberId: channel.phoneNumberId }] : []),
            ],
          }
        : (channel.phoneNumberId ? { phoneNumberId: channel.phoneNumberId } : {})),
    },
    orderBy: { receivedAt: 'desc' },
    select: {
      errorMessage: true,
      receivedAt: true,
    },
  });

  if (latestWebhookError?.errorMessage) {
    return {
      source: 'webhook_event' as const,
      message: latestWebhookError.errorMessage,
      at: latestWebhookError.receivedAt.toISOString(),
    };
  }

  const audit = await prisma.technicalAuditLog.findFirst({
    where: {
      action: {
        in: ['WHATSAPP_WEBHOOK_REJECTED', 'CONVERSATION_OUTBOUND_FAILED'],
      },
    },
    orderBy: { createdAt: 'desc' },
    select: {
      action: true,
      createdAt: true,
      metadataJson: true,
    },
  });

  if (!audit) {
    return null;
  }

  const metadata = audit.metadataJson && typeof audit.metadataJson === 'object'
    ? audit.metadataJson as Record<string, unknown>
    : null;
  const message = typeof metadata?.message === 'string'
    ? metadata.message
    : typeof metadata?.reason === 'string'
      ? metadata.reason
      : audit.action;

  return {
    source: 'audit_log' as const,
    message,
    at: audit.createdAt.toISOString(),
  };
}

async function getPlatformReadinessContext() {
  const config = await resolveWhatsAppRuntimeConfig();
  const channel = await getPlatformWhatsAppChannel() ?? buildEmptyLegacyPlatformChannel(config);
  const masked = await toMaskedWhatsAppChannel(channel);
  const mode = buildPlatformMode(channel);
  const hasPersistedPlatformChannel = mode === 'PERSISTED_PLATFORM';
  const accessTokenConfigured = masked.hasStoredAccessToken || Boolean(config.accessToken);
  const appSecretConfigured = Boolean(config.appSecret);
  const verifyTokenConfigured = Boolean(config.verifyToken);
  const expectedWebhookUrl = getExpectedPlatformWebhookUrl();
  const configuredWebhookUrl = config.webhookUrl;

  return {
    channel,
    masked,
    config,
    mode,
    hasPersistedPlatformChannel,
    accessTokenConfigured,
    appSecretConfigured,
    verifyTokenConfigured,
    expectedWebhookUrl,
    configuredWebhookUrl,
  };
}

function serializeDatabaseChannel(record: {
  id: string;
  ownerType: WhatsAppChannelOwnerType;
  useCase: WhatsAppChannelUseCase;
  provider: string;
  status: WhatsAppChannelStatus;
  accountId: string | null;
  barberiaId: string | null;
  wabaId: string | null;
  phoneNumberId: string | null;
  displayPhoneNumber: string | null;
  verifiedName: string | null;
  connectedAt: Date | null;
  disconnectedAt: Date | null;
  webhookSubscribedAt: Date | null;
  lastError: string | null;
  wahaSessionId: string | null;
  wahaInstanceId: string | null;
  wahaSessionState: string | null;
  metadataJson: unknown;
}): ResolvedWhatsAppChannel {
  return {
    id: record.id,
    source: 'database',
    ownerType: record.ownerType,
    useCase: record.useCase,
    provider: record.provider,
    status: record.status,
    accountId: record.accountId,
    barberiaId: record.barberiaId,
    wabaId: record.wabaId,
    phoneNumberId: record.phoneNumberId,
    displayPhoneNumber: record.displayPhoneNumber,
    verifiedName: record.verifiedName,
    connectedAt: record.connectedAt,
    disconnectedAt: record.disconnectedAt,
    webhookSubscribedAt: record.webhookSubscribedAt,
    lastError: record.lastError,
    wahaSessionId: record.wahaSessionId,
    wahaInstanceId: record.wahaInstanceId,
    wahaSessionState: record.wahaSessionState,
    metadataJson: record.metadataJson,
    operational: record.status === 'CONECTADO' && Boolean(record.phoneNumberId),
    secretEnvironment: buildWhatsAppChannelSecretEnvironment(record.id),
  };
}

async function buildLegacyPlatformChannel(): Promise<ResolvedWhatsAppChannel | null> {
  const config = await resolveWhatsAppRuntimeConfig();

  if (config.source === 'missing' && !config.phoneNumberId && !config.businessAccountId) {
    return null;
  }

  return {
    id: null,
    source: 'legacy_runtime',
    ownerType: 'PLATFORM',
    useCase: 'PLATFORM_COMMERCIAL',
    provider: config.provider ?? 'META_CLOUD',
    status: config.operational ? 'CONECTADO' : 'NO_CONECTADO',
    accountId: null,
    barberiaId: null,
    wabaId: config.businessAccountId,
    phoneNumberId: config.phoneNumberId,
    displayPhoneNumber: DEFAULT_PLATFORM_WHATSAPP_DISPLAY_PHONE_NUMBER,
    verifiedName: null,
    connectedAt: null,
    disconnectedAt: null,
    webhookSubscribedAt: null,
    lastError: config.lastError,
    wahaSessionId: null,
    wahaInstanceId: null,
    wahaSessionState: null,
    metadataJson: {
      legacySource: config.source,
      warningCode: config.warningCode,
      warningMessage: config.warningMessage,
    },
    operational: config.operational && config.enabled,
    secretEnvironment: PLATFORM_WHATSAPP_CHANNEL_SECRET_ENVIRONMENT,
  };
}

async function hasStoredAccessTokenForChannel(channel: ResolvedWhatsAppChannel) {
  if (channel.source === 'legacy_runtime' || !channel.id) {
    return Boolean((await resolveWhatsAppRuntimeConfig()).accessToken);
  }

  const maskedSecret = await secretService.getMaskedSecret(whatsappSecretKeys.accessToken, buildWhatsAppChannelSecretEnvironment(channel.id));
  return Boolean(maskedSecret);
}

export async function toMaskedWhatsAppChannel(channel: ResolvedWhatsAppChannel): Promise<MaskedWhatsAppChannel> {
  const hasStoredAccessToken = await hasStoredAccessTokenForChannel(channel);

  return {
    id: channel.id,
    source: channel.source,
    ownerType: channel.ownerType,
    useCase: channel.useCase,
    provider: channel.provider,
    status: channel.status,
    accountId: channel.accountId,
    barberiaId: channel.barberiaId,
    wabaIdMasked: maskIdentifier(channel.wabaId),
    phoneNumberIdMasked: maskIdentifier(channel.phoneNumberId),
    displayPhoneNumber: channel.displayPhoneNumber,
    verifiedName: channel.verifiedName,
    connectedAt: toIsoString(channel.connectedAt),
    disconnectedAt: toIsoString(channel.disconnectedAt),
    webhookSubscribedAt: toIsoString(channel.webhookSubscribedAt),
    lastError: channel.lastError,
    metadataJson: channel.metadataJson,
    operational: channel.operational,
    secretEnvironment: channel.secretEnvironment,
    hasStoredAccessToken,
    usesLegacyFallback: channel.source === 'legacy_runtime',
  };
}

export async function listSystemWhatsAppChannels() {
  const records = await prisma.whatsAppChannel.findMany({
    orderBy: [
      { ownerType: 'asc' },
      { createdAt: 'asc' },
    ],
  });

  const serialized = records.map(serializeDatabaseChannel);
  const masked = await Promise.all(serialized.map((channel) => toMaskedWhatsAppChannel(channel)));

  const hasPlatformRecord = serialized.some((channel) => channel.ownerType === 'PLATFORM' && channel.useCase === 'PLATFORM_COMMERCIAL');
  if (!hasPlatformRecord) {
    const legacyPlatform = await buildLegacyPlatformChannel();
    if (legacyPlatform) {
      masked.unshift(await toMaskedWhatsAppChannel(legacyPlatform));
    }
  }

  return masked;
}

export async function getSystemWhatsAppChannelDetail(channelId: string) {
  const normalizedId = channelId.trim();
  if (normalizedId === 'platform') {
    const channel = await getPlatformWhatsAppChannel();
    return channel ? toMaskedWhatsAppChannel(channel) : null;
  }

  const channel = await getWhatsAppChannelById(normalizedId);
  return channel ? toMaskedWhatsAppChannel(channel) : null;
}

export async function getSystemWhatsAppChannelDiagnostic(channelId: string): Promise<WhatsAppChannelDiagnostic | null> {
  const normalizedId = channelId.trim();
  const channel = normalizedId === 'platform'
    ? await getPlatformWhatsAppChannel()
    : await getWhatsAppChannelById(normalizedId);

  if (!channel) {
    return null;
  }

  const masked = await toMaskedWhatsAppChannel(channel);
  const legacyConfig = await resolveWhatsAppRuntimeConfig();

  return {
    channel: masked,
    diagnostic: {
      source: channel.source,
      ownerType: channel.ownerType,
      useCase: channel.useCase,
      operational: channel.operational,
      status: channel.status,
      hasPhoneNumberId: Boolean(channel.phoneNumberId),
      hasWabaId: Boolean(channel.wabaId),
      hasDisplayPhoneNumber: Boolean(channel.displayPhoneNumber),
      hasStoredAccessToken: masked.hasStoredAccessToken,
      usesLegacyFallback: masked.usesLegacyFallback,
      legacyConfigOperational: legacyConfig.operational,
      legacyConfigEnabled: legacyConfig.enabled,
      webhookConfigured: Boolean(legacyConfig.webhookUrl),
      warningCode: legacyConfig.warningCode,
      warningMessage: legacyConfig.warningMessage,
    },
  };
}

export async function getPlatformWhatsAppOperationalDiagnostic(): Promise<PlatformOperationalDiagnostic | null> {
  const context = await getPlatformReadinessContext();
  if (!context) {
    return null;
  }

  const [lastInbound, lastOutbound, lastError] = await Promise.all([
    getLatestPlatformInbound(context.channel),
    getLatestPlatformOutbound(context.channel),
    getLatestPlatformKnownError(context.channel),
  ]);

  return {
    mode: context.mode,
    hasPersistedPlatformChannel: context.hasPersistedPlatformChannel,
    channel: context.masked,
    ownerType: context.channel.ownerType,
    useCase: context.channel.useCase,
    status: context.channel.status,
    displayPhoneNumber: context.channel.displayPhoneNumber,
    provider: context.channel.provider,
    phoneNumberIdMasked: context.masked.phoneNumberIdMasked,
    wabaIdMasked: context.masked.wabaIdMasked,
    accessTokenConfigured: context.accessTokenConfigured,
    appSecretConfigured: context.appSecretConfigured,
    verifyTokenConfigured: context.verifyTokenConfigured,
    expectedWebhookUrl: context.expectedWebhookUrl,
    configuredWebhookUrl: context.configuredWebhookUrl,
    lastInbound,
    lastOutbound,
    lastError,
  };
}

function buildChecklistItem(key: string, label: string, status: PlatformChecklistStatus, detail: string) {
  return { key, label, status, detail };
}

export async function getPlatformWhatsAppCloudApiChecklist(): Promise<PlatformCloudApiChecklist | null> {
  const context = await getPlatformReadinessContext();
  if (!context) {
    return null;
  }

  const [lastInbound, lastOutbound] = await Promise.all([
    getLatestPlatformInbound(context.channel),
    getLatestPlatformOutbound(context.channel),
  ]);

  const latestVerifiedGet = await prisma.technicalAuditLog.findFirst({
    where: {
      action: 'WHATSAPP_WEBHOOK_VERIFIED',
    },
    orderBy: { createdAt: 'desc' },
    select: { createdAt: true },
  });

  const latestReceivedPost = await prisma.technicalAuditLog.findFirst({
    where: {
      action: 'WHATSAPP_WEBHOOK_RECEIVED',
    },
    orderBy: { createdAt: 'desc' },
    select: { createdAt: true, metadataJson: true },
  });

  const latestRejectedPost = await prisma.technicalAuditLog.findFirst({
    where: {
      action: 'WHATSAPP_WEBHOOK_REJECTED',
    },
    orderBy: { createdAt: 'desc' },
    select: { createdAt: true },
  });

  const receivedMetadata = latestReceivedPost?.metadataJson && typeof latestReceivedPost.metadataJson === 'object'
    ? latestReceivedPost.metadataJson as Record<string, unknown>
    : null;
  const signatureValidated = receivedMetadata?.signatureValidated === true;

  const items = [
    buildChecklistItem('persisted_platform_channel', 'Canal PLATFORM persistido', context.hasPersistedPlatformChannel ? 'OK' : 'PENDING', context.hasPersistedPlatformChannel ? 'Existe un WhatsAppChannel PLATFORM persistido.' : 'Se está usando el fallback legacy global.'),
    buildChecklistItem('waba_id', 'WABA ID', context.channel.wabaId ? 'OK' : 'MISSING', context.channel.wabaId ? 'Hay WABA ID configurado para el canal institucional.' : 'Falta WABA ID para el canal institucional.'),
    buildChecklistItem('phone_number_id', 'Phone number ID', context.channel.phoneNumberId ? 'OK' : 'MISSING', context.channel.phoneNumberId ? 'Hay phone_number_id configurado.' : 'Falta phone_number_id para Cloud API.'),
    buildChecklistItem('registered_phone_number', 'Numero registrado para Cloud API', context.channel.displayPhoneNumber ? 'OK' : 'UNKNOWN', context.channel.displayPhoneNumber ? `Numero institucional visible: ${context.channel.displayPhoneNumber}.` : 'No hay displayPhoneNumber visible para confirmar el numero operativo.'),
    buildChecklistItem('access_token', 'Access token configurado', context.accessTokenConfigured ? 'OK' : 'MISSING', context.accessTokenConfigured ? 'Existe access token configurado en storage seguro o fallback legacy.' : 'Falta access token configurado.'),
    buildChecklistItem('app_secret', 'App Secret configurado', context.appSecretConfigured ? 'OK' : 'MISSING', context.appSecretConfigured ? 'Existe app secret configurado.' : 'Falta app secret para validar firma HMAC.'),
    buildChecklistItem('verify_token', 'Verify Token configurado', context.verifyTokenConfigured ? 'OK' : 'MISSING', context.verifyTokenConfigured ? 'Existe verify token configurado.' : 'Falta verify token para handshake GET del webhook.'),
    buildChecklistItem('webhook_callback_url', 'Webhook callback URL configurada', context.configuredWebhookUrl === context.expectedWebhookUrl ? 'OK' : (context.configuredWebhookUrl ? 'ERROR' : 'MISSING'), context.configuredWebhookUrl === context.expectedWebhookUrl ? `Webhook URL coincide con ${context.expectedWebhookUrl}.` : (context.configuredWebhookUrl ? `La URL configurada no coincide con la esperada ${context.expectedWebhookUrl}.` : `Falta configurar la URL esperada ${context.expectedWebhookUrl}.`)),
    buildChecklistItem('webhook_get_verified', 'Webhook GET verificado', latestVerifiedGet ? 'OK' : 'PENDING', latestVerifiedGet ? `Ultima verificacion GET en ${latestVerifiedGet.createdAt.toISOString()}.` : 'Todavia no hay evidencia de handshake GET verificado.'),
    buildChecklistItem('webhook_post_received', 'Webhook POST recibido', latestReceivedPost ? 'OK' : 'PENDING', latestReceivedPost ? `Ultimo POST recibido en ${latestReceivedPost.createdAt.toISOString()}.` : 'Todavia no hay POST recibido del webhook.'),
    buildChecklistItem('hmac_signature_validated', 'Firma HMAC validada', signatureValidated ? 'OK' : (latestRejectedPost ? 'ERROR' : 'PENDING'), signatureValidated ? 'Se registro al menos un webhook con firma validada.' : (latestRejectedPost ? `Existe un webhook rechazado por firma invalida; ultimo rechazo en ${latestRejectedPost.createdAt.toISOString()}.` : 'Todavia no hay evidencia persistida de validacion HMAC exitosa.')),
    buildChecklistItem('messages_field_subscription', 'Suscripcion al campo messages', lastInbound ? 'OK' : 'UNKNOWN', lastInbound ? 'Hay mensajes inbound persistidos para el webhook institucional.' : 'No hay evidencia suficiente para confirmar la suscripcion efectiva al campo messages.'),
    buildChecklistItem('inbound_persisted', 'Mensajes inbound persistidos', lastInbound ? 'OK' : 'PENDING', lastInbound ? `Ultimo inbound persistido en ${lastInbound.receivedAt}.` : 'Todavia no hay inbound persistido para el canal institucional.'),
    buildChecklistItem('outbound_allowlist_tested', 'Outbound probado con allowlist', lastOutbound ? 'OK' : 'PENDING', lastOutbound ? `Ultimo outbound registrado en ${lastOutbound.createdAt}.` : 'Todavia no hay outbound de prueba registrado para el canal institucional.'),
    buildChecklistItem('platform_not_tenant_owned', 'Canal PLATFORM sin tenant', !context.channel.accountId && !context.channel.barberiaId ? 'OK' : 'ERROR', !context.channel.accountId && !context.channel.barberiaId ? 'El canal institucional no pertenece a ninguna cuenta ni barberia.' : 'El canal institucional quedo asociado a una cuenta o barberia, lo cual no es valido.'),
  ];

  return {
    mode: context.mode,
    expectedWebhookUrl: context.expectedWebhookUrl,
    channel: {
      ownerType: context.channel.ownerType,
      useCase: context.channel.useCase,
      status: context.channel.status,
      displayPhoneNumber: context.channel.displayPhoneNumber,
      phoneNumberIdMasked: context.masked.phoneNumberIdMasked,
      wabaIdMasked: context.masked.wabaIdMasked,
      accountId: context.channel.accountId,
      barberiaId: context.channel.barberiaId,
    },
    items,
  };
}

export async function importPlatformWhatsAppChannelFromLegacyConfig(input: { requestedByUserId: string }) {
  const config = await resolveWhatsAppRuntimeConfig();

  if (!config.provider || !config.phoneNumberId) {
    throw buildOperationalError('La configuración legacy de WhatsApp no tiene datos suficientes para registrar el canal institucional.', 'WHATSAPP_PLATFORM_IMPORT_INVALID');
  }

  const existing = await prisma.whatsAppChannel.findFirst({
    where: {
      ownerType: 'PLATFORM',
      useCase: 'PLATFORM_COMMERCIAL',
    },
    orderBy: { createdAt: 'asc' },
  });

  const status: WhatsAppChannelStatus = config.operational ? 'CONECTADO' : 'NO_CONECTADO';
  const displayPhoneNumber = DEFAULT_PLATFORM_WHATSAPP_DISPLAY_PHONE_NUMBER;
  const baseMetadata = {
    importedFrom: 'legacy_runtime',
    legacySource: config.source,
    warningCode: config.warningCode,
    warningMessage: config.warningMessage,
  };

  const persisted = existing
    ? await prisma.whatsAppChannel.update({
        where: { id: existing.id },
        data: {
          ownerType: 'PLATFORM',
          useCase: 'PLATFORM_COMMERCIAL',
          provider: config.provider,
          status,
          accountId: null,
          barberiaId: null,
          wabaId: config.businessAccountId,
          phoneNumberId: config.phoneNumberId,
          displayPhoneNumber,
          verifiedName: existing.verifiedName,
          connectedAt: status === 'CONECTADO' ? (existing.connectedAt ?? new Date()) : null,
          disconnectedAt: status === 'CONECTADO' ? null : existing.disconnectedAt,
          lastError: config.lastError,
          metadataJson: baseMetadata,
        },
      })
    : await prisma.whatsAppChannel.create({
        data: {
          ownerType: 'PLATFORM',
          useCase: 'PLATFORM_COMMERCIAL',
          provider: config.provider,
          status,
          accountId: null,
          barberiaId: null,
          wabaId: config.businessAccountId,
          phoneNumberId: config.phoneNumberId,
          displayPhoneNumber,
          connectedAt: status === 'CONECTADO' ? new Date() : null,
          lastError: config.lastError,
          metadataJson: baseMetadata,
        },
      });

  await prisma.technicalAuditLog.create({
    data: {
      actorUserId: input.requestedByUserId,
      action: existing ? 'WHATSAPP_PLATFORM_CHANNEL_UPDATED' : 'WHATSAPP_PLATFORM_CHANNEL_IMPORTED',
      entityType: 'WhatsAppChannel',
      entityId: persisted.id,
      metadataJson: {
        ownerType: persisted.ownerType,
        useCase: persisted.useCase,
        source: config.source,
        status: persisted.status,
      },
    },
  });

  return toMaskedWhatsAppChannel(serializeDatabaseChannel(persisted));
}

export async function getPlatformWhatsAppChannel() {
  const record = await prisma.whatsAppChannel.findFirst({
    where: {
      ownerType: 'PLATFORM',
      useCase: 'PLATFORM_COMMERCIAL',
    },
    orderBy: { createdAt: 'asc' },
  });

  if (record) {
    return serializeDatabaseChannel(record);
  }

  return buildLegacyPlatformChannel();
}

export async function getWhatsAppChannelById(channelId: string) {
  const record = await prisma.whatsAppChannel.findUnique({
    where: { id: channelId },
  });

  return record ? serializeDatabaseChannel(record) : null;
}

export async function resolveIncomingWhatsAppChannelByPhoneNumberId(phoneNumberId?: string | null) {
  const normalized = phoneNumberId?.trim();

  if (!normalized) {
    return null;
  }

  const record = await prisma.whatsAppChannel.findUnique({
    where: { phoneNumberId: normalized },
  });

  if (record) {
    return serializeDatabaseChannel(record);
  }

  const platformChannel = await buildLegacyPlatformChannel();
  if (platformChannel?.phoneNumberId === normalized) {
    return platformChannel;
  }

  return null;
}

export async function resolveIncomingWhatsAppChannelByWahaSessionId(sessionId?: string | null): Promise<ResolvedWhatsAppChannel> {
  const normalized = sessionId?.trim();

  if (!normalized) {
    throw buildOperationalError('No se recibió un wahaSessionId para resolver el canal WhatsApp WAHA.', 'WHATSAPP_CHANNEL_NOT_FOUND');
  }

  const matches = await prisma.whatsAppChannel.findMany({
    where: { wahaSessionId: normalized }, take: 2,
  });
  if (matches.length > 1) throw buildOperationalError('La sesión WAHA coincide con varios canales.', 'WHATSAPP_CHANNEL_AMBIGUOUS');
  const record = matches[0];

  if (!record) {
    throw buildOperationalError('No existe un canal WhatsApp con ese wahaSessionId.', 'WHATSAPP_CHANNEL_NOT_FOUND');
  }

  if (record.provider !== 'WAHA') {
    throw buildOperationalError('El canal WhatsApp encontrado para ese wahaSessionId no es del provider WAHA.', 'WHATSAPP_CHANNEL_WRONG_PROVIDER');
  }

  if (!env.WAHA_API_URL) {
    throw buildOperationalError('Falta WAHA_API_URL en el entorno para procesar mensajes entrantes de WAHA.', 'WAHA_MISSING_CONFIGURATION');
  }

  return serializeDatabaseChannel(record);
}

export async function listAccountWhatsAppChannels(accountId: string) {
  const records = await prisma.whatsAppChannel.findMany({
    where: { accountId },
    orderBy: [{ createdAt: 'asc' }],
  });

  return records.map(serializeDatabaseChannel);
}

export async function listBarberiaWhatsAppChannels(barberiaId: string) {
  const records = await prisma.whatsAppChannel.findMany({
    where: { barberiaId },
    orderBy: [{ createdAt: 'asc' }],
  });

  return records.map(serializeDatabaseChannel);
}

export async function getActiveTenantAccountWhatsAppChannel(input: { accountId: string; barberiaId: string }) {
  const activeRecord = await prisma.whatsAppChannel.findFirst({
    where: {
      ownerType: 'ACCOUNT',
      useCase: 'TENANT_BOOKING',
      accountId: input.accountId,
      barberiaId: input.barberiaId,
      status: 'CONECTADO',
    },
    orderBy: [{ connectedAt: 'desc' }, { createdAt: 'desc' }],
  });

  if (activeRecord) {
    return serializeDatabaseChannel(activeRecord);
  }

  return null;
}

export async function getTenantAccountWhatsAppChannel(input: { accountId: string; barberiaId: string }) {
  const activeChannel = await getActiveTenantAccountWhatsAppChannel(input);

  if (activeChannel) {
    return activeChannel;
  }

  const fallbackRecord = await prisma.whatsAppChannel.findFirst({
    where: {
      ownerType: 'ACCOUNT',
      useCase: 'TENANT_BOOKING',
      accountId: input.accountId,
      barberiaId: input.barberiaId,
    },
    orderBy: [{ updatedAt: 'desc' }, { createdAt: 'desc' }],
  });

  return fallbackRecord ? serializeDatabaseChannel(fallbackRecord) : null;
}

export async function getLatestTenantAccountWhatsAppChannel(input: { accountId: string; barberiaId: string }) {
  const record = await prisma.whatsAppChannel.findFirst({
    where: {
      ownerType: 'ACCOUNT',
      useCase: 'TENANT_BOOKING',
      accountId: input.accountId,
      barberiaId: input.barberiaId,
    },
    orderBy: [{ updatedAt: 'desc' }, { createdAt: 'desc' }],
  });

  return record ? serializeDatabaseChannel(record) : null;
}

export async function upsertAccountWhatsAppChannel(input: {
  accountId: string;
  barberiaId: string;
  requestedByUserId: string;
  provider: string;
  wabaId: string | null;
  phoneNumberId: string | null;
  displayPhoneNumber: string | null;
  verifiedName: string | null;
  status: WhatsAppChannelStatus;
  connectedAt?: Date | null;
  webhookSubscribedAt?: Date | null;
  lastError?: string | null;
  accessToken?: string | null;
  metadataJson?: Record<string, unknown> | null;
}) {
  if (!input.accountId || !input.barberiaId) {
    throw buildOperationalError('El canal ACCOUNT requiere cuenta y barbería asociadas.', 'WHATSAPP_ACCOUNT_CHANNEL_TENANT_REQUIRED');
  }

  const tenantRecords = await prisma.whatsAppChannel.findMany({
    where: {
      ownerType: 'ACCOUNT',
      useCase: 'TENANT_BOOKING',
      accountId: input.accountId,
      barberiaId: input.barberiaId,
    },
    orderBy: [{ updatedAt: 'desc' }, { createdAt: 'desc' }],
  });

  const conflictingByPhone = input.phoneNumberId
    ? await prisma.whatsAppChannel.findUnique({
        where: { phoneNumberId: input.phoneNumberId },
      })
    : null;

  if (conflictingByPhone && (conflictingByPhone.accountId !== input.accountId || conflictingByPhone.barberiaId !== input.barberiaId)) {
    throw buildOperationalError('Ese canal WhatsApp ya está asociado a otro tenant.', 'WHATSAPP_ACCOUNT_CHANNEL_TENANT_CONFLICT');
  }

  const existing = tenantRecords.find((record) => {
    if (input.phoneNumberId) {
      return record.phoneNumberId === input.phoneNumberId;
    }

    if (input.wabaId) {
      return record.wabaId === input.wabaId;
    }

    return false;
  }) ?? (conflictingByPhone && conflictingByPhone.accountId === input.accountId && conflictingByPhone.barberiaId === input.barberiaId
    ? conflictingByPhone
    : null);

  const now = new Date();
  const persisted = existing
    ? await prisma.whatsAppChannel.update({
        where: { id: existing.id },
        data: {
          ownerType: 'ACCOUNT',
          useCase: 'TENANT_BOOKING',
          provider: input.provider,
          status: input.status,
          accountId: input.accountId,
          barberiaId: input.barberiaId,
          wabaId: input.wabaId,
          phoneNumberId: input.phoneNumberId,
          displayPhoneNumber: input.displayPhoneNumber,
          verifiedName: input.verifiedName,
          connectedAt: input.status === 'CONECTADO' ? (existing.connectedAt ?? input.connectedAt ?? now) : existing.connectedAt,
          disconnectedAt: input.status === 'DESCONECTADO' ? now : null,
          webhookSubscribedAt: input.webhookSubscribedAt ?? existing.webhookSubscribedAt,
          lastError: input.lastError ?? null,
          metadataJson: input.metadataJson
            ? input.metadataJson as Prisma.InputJsonValue
            : existing.metadataJson === null
              ? Prisma.JsonNull
              : existing.metadataJson,
        },
      })
    : await prisma.whatsAppChannel.create({
        data: {
          ownerType: 'ACCOUNT',
          useCase: 'TENANT_BOOKING',
          provider: input.provider,
          status: input.status,
          accountId: input.accountId,
          barberiaId: input.barberiaId,
          wabaId: input.wabaId,
          phoneNumberId: input.phoneNumberId,
          displayPhoneNumber: input.displayPhoneNumber,
          verifiedName: input.verifiedName,
          connectedAt: input.status === 'CONECTADO' ? (input.connectedAt ?? now) : null,
          webhookSubscribedAt: input.webhookSubscribedAt ?? null,
          lastError: input.lastError ?? null,
          metadataJson: input.metadataJson
            ? input.metadataJson as Prisma.InputJsonValue
            : Prisma.JsonNull,
        },
      });

  const replacedRecords = tenantRecords.filter((record) => record.id !== persisted.id);
  for (const record of replacedRecords) {
    const previousMetadata = record.metadataJson && typeof record.metadataJson === 'object' && !Array.isArray(record.metadataJson)
      ? record.metadataJson as Record<string, unknown>
      : {};

    await prisma.whatsAppChannel.update({
      where: { id: record.id },
      data: {
        status: 'DESCONECTADO',
        disconnectedAt: record.disconnectedAt ?? now,
        lastError: record.lastError ?? 'Reemplazado por un nuevo canal del salón.',
        metadataJson: {
          ...previousMetadata,
          replacement: {
            replacedByChannelId: persisted.id,
            replacedAt: now.toISOString(),
            reason: 'owner_channel_replaced',
          },
        },
      },
    });
  }

  if (input.accessToken && persisted.id) {
    await secretService.setSecret({
      key: whatsappSecretKeys.accessToken,
      value: input.accessToken,
      category: 'communications',
      environment: buildWhatsAppChannelSecretEnvironment(persisted.id),
      updatedByUserId: input.requestedByUserId,
      metadataJson: {
        ownerType: 'ACCOUNT',
        useCase: 'TENANT_BOOKING',
      },
    });
  }

  await prisma.technicalAuditLog.create({
    data: {
      actorUserId: input.requestedByUserId,
      action: existing ? 'WHATSAPP_ACCOUNT_CHANNEL_UPDATED' : 'WHATSAPP_ACCOUNT_CHANNEL_CREATED',
      entityType: 'WhatsAppChannel',
      entityId: persisted.id,
      metadataJson: {
        ownerType: persisted.ownerType,
        useCase: persisted.useCase,
        accountId: persisted.accountId,
        barberiaId: persisted.barberiaId,
        status: persisted.status,
      },
    },
  });

  return serializeDatabaseChannel(persisted);
}

export async function disconnectAccountWhatsAppChannel(input: {
  accountId: string;
  barberiaId: string;
  requestedByUserId: string;
  reason?: string | null;
}) {
  const active = await getActiveTenantAccountWhatsAppChannel({
    accountId: input.accountId,
    barberiaId: input.barberiaId,
  });
  const latest = await getLatestTenantAccountWhatsAppChannel({
    accountId: input.accountId,
    barberiaId: input.barberiaId,
  });
  const existingId = active?.id ?? latest?.id ?? null;

  if (!existingId) {
    return null;
  }

  const existing = await prisma.whatsAppChannel.findUnique({
    where: { id: existingId },
  });

  if (!existing) {
    return null;
  }

  await secretService.deleteSecret(
    whatsappSecretKeys.accessToken,
    buildWhatsAppChannelSecretEnvironment(existing.id),
    input.requestedByUserId,
  );

  const persisted = await prisma.whatsAppChannel.update({
    where: { id: existing.id },
    data: {
      status: 'DESCONECTADO',
      disconnectedAt: new Date(),
      lastError: input.reason?.trim() || 'Canal desconectado por el owner.',
      metadataJson: {
        source: 'owner_disconnect',
      },
    },
  });

  await prisma.technicalAuditLog.create({
    data: {
      actorUserId: input.requestedByUserId,
      action: 'WHATSAPP_ACCOUNT_CHANNEL_DISCONNECTED',
      entityType: 'WhatsAppChannel',
      entityId: persisted.id,
      metadataJson: {
        accountId: persisted.accountId,
        barberiaId: persisted.barberiaId,
        status: persisted.status,
        reason: input.reason ?? null,
      },
    },
  });

  return serializeDatabaseChannel(persisted);
}

export async function updateAccountWhatsAppChannelLastError(input: {
  channelId: string;
  lastError: string | null;
}) {
  const updated = await prisma.whatsAppChannel.update({
    where: { id: input.channelId },
    data: {
      lastError: input.lastError,
    },
  });

  return serializeDatabaseChannel(updated);
}

export async function resolveOutgoingWhatsAppRuntimeByChannelId(channelId: string): Promise<ResolvedOutgoingWhatsAppRuntime> {
  const channel = await getWhatsAppChannelById(channelId);
  if (!channel) {
    throw buildOperationalError('El canal WhatsApp asociado al thread no existe.', 'WHATSAPP_CHANNEL_NOT_FOUND');
  }

  const channelSecretEnvironment = buildWhatsAppChannelSecretEnvironment(channel.id!);
  const channelAccessToken = await secretService.getSecret(whatsappSecretKeys.accessToken, channelSecretEnvironment).catch(() => null);
  const legacyConfig = await resolveWhatsAppRuntimeConfig();

  if (channel.ownerType === 'ACCOUNT') {
    if (channel.status !== 'CONECTADO') {
      throw buildOperationalError('El canal WhatsApp del salón no está activo para enviar mensajes.', 'WHATSAPP_CHANNEL_INACTIVE');
    }

    if (!channel.phoneNumberId) {
      throw buildOperationalError('El canal WhatsApp del salón no tiene configuración suficiente para enviar mensajes.', 'WHATSAPP_CHANNEL_MISSING_CONFIGURATION');
    }

    if (channelAccessToken) {
      return {
        channel,
        source: 'channel_secret',
        provider: channel.provider,
        phoneNumberId: channel.phoneNumberId,
        accessToken: channelAccessToken,
      };
    }

    if (legacyConfig.operational && legacyConfig.enabled && legacyConfig.accessToken) {
      return {
        channel,
        source: 'legacy_runtime',
        provider: legacyConfig.provider ?? channel.provider,
        phoneNumberId: channel.phoneNumberId,
        accessToken: legacyConfig.accessToken,
      };
    }

    throw buildOperationalError('El canal WhatsApp del salón no tiene credenciales suficientes para enviar mensajes.', 'WHATSAPP_CHANNEL_MISSING_CONFIGURATION');
  }

  if (channel.status === 'CONECTADO' && channel.phoneNumberId && channelAccessToken) {
    return {
      channel,
      source: 'channel_secret',
      provider: channel.provider,
      phoneNumberId: channel.phoneNumberId,
      accessToken: channelAccessToken,
    };
  }

  if (legacyConfig.operational && legacyConfig.enabled && legacyConfig.phoneNumberId && legacyConfig.accessToken) {
    return {
      channel,
      source: 'legacy_runtime',
      provider: legacyConfig.provider ?? channel.provider,
      phoneNumberId: legacyConfig.phoneNumberId,
      accessToken: legacyConfig.accessToken,
    };
  }

  throw buildOperationalError('El canal institucional no tiene configuración suficiente para enviar mensajes.', 'WHATSAPP_CHANNEL_MISSING_CONFIGURATION');
}

export const WAHA_SESSION_STATES = new Set([
  'WORKING',
  'STARTING',
  'SCAN_QR_CODE',
  'STOPPED',
  'FAILED',
  'DEPRECATED',
  'TIMEOUT',
  'DISCONNECTED',
  'CONNECTING',
]);

export async function updateWhatsAppChannelSessionState(input: {
  channelId: string;
  wahaSessionState: string;
  wahaInstanceId?: string | null;
}) {
  const existing = await prisma.whatsAppChannel.findUnique({
    where: { id: input.channelId },
  });

  if (!existing) {
    throw buildOperationalError('No encontramos el canal WhatsApp para actualizar su sesión WAHA.', 'WHATSAPP_CHANNEL_NOT_FOUND');
  }

  const state = input.wahaSessionState;
  const data: Prisma.WhatsAppChannelUpdateInput = {
    wahaSessionState: state,
  };

  if (state === 'WORKING') {
    data.status = 'CONECTADO';
    data.connectedAt = existing.connectedAt ?? new Date();
    data.disconnectedAt = null;
  } else if (state === 'STOPPED' || state === 'FAILED') {
    data.status = 'DESCONECTADO';
    data.disconnectedAt = new Date();
  }

  if (input.wahaInstanceId != null) {
    data.wahaInstanceId = input.wahaInstanceId;
  }

  const updated = await prisma.whatsAppChannel.update({
    where: { id: existing.id },
    data,
  });

  return serializeDatabaseChannel(updated);
}

export async function resolveOutgoingWahaRuntimeByChannelId(channelId: string): Promise<ResolvedOutgoingWahaRuntime> {
  const channel = await getWhatsAppChannelById(channelId);
  if (!channel) {
    throw buildOperationalError('El canal WhatsApp asociado al thread no existe.', 'WHATSAPP_CHANNEL_NOT_FOUND');
  }

  if (channel.status !== 'CONECTADO') {
    throw buildOperationalError('El canal WhatsApp WAHA no está activo para enviar mensajes.', 'WHATSAPP_CHANNEL_INACTIVE');
  }

  if (!channel.wahaSessionId) {
    throw buildOperationalError('El canal WhatsApp WAHA no tiene sesión configurada.', 'WAHA_MISSING_CONFIGURATION');
  }

  if (!env.WAHA_API_URL) {
    throw buildOperationalError('Falta WAHA_API_URL en el entorno para enviar mensajes por WAHA.', 'WAHA_MISSING_CONFIGURATION');
  }

  return {
    channel,
    provider: 'WAHA',
    sessionId: channel.wahaSessionId,
    instanceId: channel.wahaInstanceId ?? null,
    apiUrl: env.WAHA_API_URL,
    apiKey: env.WAHA_API_KEY ?? null,
  };
}

export type CreateWahaChannelInput = {
  wahaSessionId: string;
  ownerType?: WhatsAppChannelOwnerType;
  useCase?: WhatsAppChannelUseCase;
  accountId?: string | null;
  barberiaId?: string | null;
  displayPhoneNumber?: string | null;
  requestedByUserId: string;
};

export async function createWahaChannel(input: CreateWahaChannelInput): Promise<MaskedWhatsAppChannel> {
  const wahaSessionId = input.wahaSessionId.trim();
  if (!wahaSessionId) {
    throw buildOperationalError('El wahaSessionId es obligatorio para registrar un canal WAHA.', 'WAHA_CHANNEL_SESSION_ID_REQUIRED');
  }

  const existing = await prisma.whatsAppChannel.findFirst({
    where: { wahaSessionId },
  });

  if (existing) {
    throw buildOperationalError('Ya existe un canal WhatsApp con ese wahaSessionId.', 'WAHA_CHANNEL_DUPLICATE_SESSION_ID');
  }

  const ownerType = input.ownerType ?? 'ACCOUNT';
  const useCase = input.useCase ?? (ownerType === 'PLATFORM' ? 'PLATFORM_COMMERCIAL' : 'TENANT_BOOKING');

  const persisted = await prisma.whatsAppChannel.create({
    data: {
      ownerType,
      useCase,
      provider: 'WAHA',
      status: 'NO_CONECTADO',
      accountId: input.accountId?.trim() || null,
      barberiaId: input.barberiaId?.trim() || null,
      wabaId: null,
      phoneNumberId: null,
      displayPhoneNumber: input.displayPhoneNumber?.trim() || null,
      verifiedName: null,
      connectedAt: null,
      disconnectedAt: null,
      webhookSubscribedAt: null,
      lastError: null,
      wahaSessionId,
      wahaInstanceId: null,
      wahaSessionState: null,
      metadataJson: {
        source: 'waha_pilot_registration',
      },
    },
  });

  await prisma.technicalAuditLog.create({
    data: {
      actorUserId: input.requestedByUserId,
      action: 'WAHA_CHANNEL_CREATED',
      entityType: 'WhatsAppChannel',
      entityId: persisted.id,
      metadataJson: {
        provider: 'WAHA',
        ownerType: persisted.ownerType,
        useCase: persisted.useCase,
        accountId: persisted.accountId,
        barberiaId: persisted.barberiaId,
        status: persisted.status,
        wahaSessionId,
      },
    },
  });

  return toMaskedWhatsAppChannel(serializeDatabaseChannel(persisted));
}
