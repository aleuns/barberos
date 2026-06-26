import crypto from 'node:crypto';
import { WhatsAppChannelStatus } from '@prisma/client';
import { prisma } from '../lib/prisma';
import { resolveCommunicationProvider } from './communication-providers.service';
import { secretService } from './secret.service';
import {
  buildWhatsAppChannelSecretEnvironment,
  getTenantAccountWhatsAppChannel,
  toMaskedWhatsAppChannel,
  upsertAccountWhatsAppChannel,
  disconnectAccountWhatsAppChannel,
  updateAccountWhatsAppChannelLastError,
} from './whatsapp-channel.service';
import { whatsappSecretKeys } from './whatsapp-config.service';

const CALLBACK_PATH = '/api/me/communications/whatsapp/embedded-signup/callback';
const STATUS_PATH = '/api/me/communications/whatsapp/channel';
const DISCONNECT_PATH = '/api/me/communications/whatsapp/channel/disconnect';
const TEST_SEND_PATH = '/api/me/communications/whatsapp/test';
const DEFAULT_TEST_MESSAGE = 'Mensaje de prueba de BarberOS.Fashion enviado desde el WhatsApp conectado de tu salón.';

type EmbeddedSignupPermissionState = 'GRANTED' | 'DENIED' | 'UNKNOWN';
type EmbeddedSignupBillingState = 'ACTIVE' | 'MISSING' | 'UNKNOWN';
type EmbeddedSignupVerificationState = 'VERIFIED' | 'PENDING' | 'UNKNOWN';
type EmbeddedSignupErrorCode = 'PERMISSION_DENIED' | 'BILLING_REQUIRED' | 'VERIFICATION_PENDING' | 'DISCONNECTED' | 'UNKNOWN';

export type EmbeddedSignupExchangeResult = {
  accessToken: string | null;
  wabaId: string | null;
  phoneNumberId: string | null;
  displayPhoneNumber: string | null;
  verifiedName: string | null;
  permissionState: EmbeddedSignupPermissionState;
  billingState: EmbeddedSignupBillingState;
  verificationState: EmbeddedSignupVerificationState;
  webhookSubscribed: boolean | null;
  errorCode: EmbeddedSignupErrorCode | null;
  errorMessage: string | null;
  metadataJson: Record<string, unknown> | null;
};

export type EmbeddedSignupAdapter = {
  exchangeCodeAndLoadAssets(input: {
    code: string;
    redirectUri?: string | null;
  }): Promise<EmbeddedSignupExchangeResult>;
};

function normalizeOptionalString(value: unknown) {
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}

function toRecord(value: unknown) {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : null;
}

function readConfiguredUrl(name: string) {
  const value = process.env[name]?.trim();
  return value ? value : null;
}

async function parseJsonResponse(response: Response) {
  const rawBody = await response.text();

  if (!rawBody) {
    return null;
  }

  try {
    return JSON.parse(rawBody) as Record<string, unknown>;
  } catch {
    return { rawBody };
  }
}

async function callConfiguredJsonEndpoint(url: string, body: Record<string, unknown>) {
  const response = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  });

  const parsed = await parseJsonResponse(response);
  if (!response.ok) {
    const message = normalizeOptionalString(parsed?.errorMessage)
      ?? normalizeOptionalString(parsed?.message)
      ?? `HTTP ${response.status}`;
    const error = new Error(message);
    error.name = normalizeOptionalString(parsed?.errorCode) ?? 'WHATSAPP_EMBEDDED_SIGNUP_HTTP_ERROR';
    throw error;
  }

  return parsed ?? {};
}

function mapExchangeResult(input: { tokenPayload: Record<string, unknown>; assetPayload: Record<string, unknown> }): EmbeddedSignupExchangeResult {
  return {
    accessToken: normalizeOptionalString(input.tokenPayload.accessToken),
    wabaId: normalizeOptionalString(input.assetPayload.wabaId),
    phoneNumberId: normalizeOptionalString(input.assetPayload.phoneNumberId),
    displayPhoneNumber: normalizeOptionalString(input.assetPayload.displayPhoneNumber),
    verifiedName: normalizeOptionalString(input.assetPayload.verifiedName),
    permissionState: input.assetPayload.permissionState === 'GRANTED'
      ? 'GRANTED'
      : input.assetPayload.permissionState === 'DENIED'
        ? 'DENIED'
        : 'UNKNOWN',
    billingState: input.assetPayload.billingState === 'ACTIVE'
      ? 'ACTIVE'
      : input.assetPayload.billingState === 'MISSING'
        ? 'MISSING'
        : 'UNKNOWN',
    verificationState: input.assetPayload.verificationState === 'VERIFIED'
      ? 'VERIFIED'
      : input.assetPayload.verificationState === 'PENDING'
        ? 'PENDING'
        : 'UNKNOWN',
    webhookSubscribed: typeof input.assetPayload.webhookSubscribed === 'boolean' ? input.assetPayload.webhookSubscribed : null,
    errorCode: input.assetPayload.errorCode === 'PERMISSION_DENIED'
      || input.assetPayload.errorCode === 'BILLING_REQUIRED'
      || input.assetPayload.errorCode === 'VERIFICATION_PENDING'
      || input.assetPayload.errorCode === 'DISCONNECTED'
      ? input.assetPayload.errorCode
      : (normalizeOptionalString(input.assetPayload.errorCode) ? 'UNKNOWN' : null),
    errorMessage: normalizeOptionalString(input.assetPayload.errorMessage),
    metadataJson: toRecord(input.assetPayload.metadataJson),
  };
}

const defaultEmbeddedSignupAdapter: EmbeddedSignupAdapter = {
  async exchangeCodeAndLoadAssets(input) {
    const tokenExchangeUrl = readConfiguredUrl('WHATSAPP_EMBEDDED_SIGNUP_TOKEN_EXCHANGE_URL');
    const assetInspectUrl = readConfiguredUrl('WHATSAPP_EMBEDDED_SIGNUP_ASSETS_URL');

    if (!tokenExchangeUrl || !assetInspectUrl) {
      const error = new Error('El intercambio Embedded Signup no está configurado en este entorno.');
      error.name = 'WHATSAPP_EMBEDDED_SIGNUP_UNAVAILABLE';
      throw error;
    }

    const tokenPayload = await callConfiguredJsonEndpoint(tokenExchangeUrl, {
      provider: 'META_CLOUD',
      flow: 'WHATSAPP_EMBEDDED_SIGNUP',
      code: input.code,
      redirectUri: input.redirectUri ?? null,
    });

    const accessToken = normalizeOptionalString(tokenPayload.accessToken);
    if (!accessToken) {
      const error = new Error('El intercambio Embedded Signup no devolvió access token.');
      error.name = 'WHATSAPP_EMBEDDED_SIGNUP_INVALID_TOKEN_RESPONSE';
      throw error;
    }

    const assetPayload = await callConfiguredJsonEndpoint(assetInspectUrl, {
      provider: 'META_CLOUD',
      flow: 'WHATSAPP_EMBEDDED_SIGNUP',
      accessToken,
    });

    return mapExchangeResult({ tokenPayload, assetPayload });
  },
};

let embeddedSignupAdapter: EmbeddedSignupAdapter = defaultEmbeddedSignupAdapter;

export function setWhatsAppEmbeddedSignupAdapterForTests(adapter: EmbeddedSignupAdapter | null) {
  embeddedSignupAdapter = adapter ?? defaultEmbeddedSignupAdapter;
}

function deriveChannelStatus(result: EmbeddedSignupExchangeResult): WhatsAppChannelStatus {
  if (result.errorCode === 'PERMISSION_DENIED' || result.permissionState === 'DENIED') {
    return 'ERROR_PERMISOS';
  }

  if (result.errorCode === 'BILLING_REQUIRED' || result.billingState === 'MISSING') {
    return 'FALTA_METODO_PAGO';
  }

  if (result.errorCode === 'VERIFICATION_PENDING' || result.verificationState === 'PENDING') {
    return 'PENDIENTE_VERIFICACION';
  }

  if (result.errorCode === 'DISCONNECTED') {
    return 'DESCONECTADO';
  }

  if (result.phoneNumberId && result.accessToken) {
    return 'CONECTADO';
  }

  if (result.wabaId || result.phoneNumberId) {
    return 'CONECTANDO';
  }

  return 'NO_CONECTADO';
}

function buildEmbeddedSignupMetadata(result: EmbeddedSignupExchangeResult) {
  return {
    source: 'embedded_signup',
    permissionState: result.permissionState,
    billingState: result.billingState,
    verificationState: result.verificationState,
    webhookSubscribed: result.webhookSubscribed,
    metadata: result.metadataJson,
  };
}

export async function startOwnerWhatsAppEmbeddedSignup(input: {
  accountId: string;
  barberiaId: string;
  requestedByUserId: string;
}) {
  const state = crypto.randomUUID();

  await prisma.technicalAuditLog.create({
    data: {
      actorUserId: input.requestedByUserId,
      action: 'WHATSAPP_ACCOUNT_EMBEDDED_SIGNUP_PREPARED',
      entityType: 'WhatsAppChannel',
      entityId: `${input.accountId}:${input.barberiaId}`,
      metadataJson: {
        ownerType: 'ACCOUNT',
        useCase: 'TENANT_BOOKING',
        callbackPath: CALLBACK_PATH,
      },
    },
  });

  return {
    provider: 'META_CLOUD' as const,
    ownerType: 'ACCOUNT' as const,
    useCase: 'TENANT_BOOKING' as const,
    launchMode: 'EMBEDDED_SIGNUP' as const,
    state,
    callbackPath: CALLBACK_PATH,
    statusPath: STATUS_PATH,
    disconnectPath: DISCONNECT_PATH,
    testSendPath: TEST_SEND_PATH,
    clientConfig: {
      appId: normalizeOptionalString(process.env.WHATSAPP_EMBEDDED_SIGNUP_APP_ID),
      configId: normalizeOptionalString(process.env.WHATSAPP_EMBEDDED_SIGNUP_CONFIG_ID),
    },
  };
}

export async function completeOwnerWhatsAppEmbeddedSignup(input: {
  accountId: string;
  barberiaId: string;
  requestedByUserId: string;
  code: string;
  redirectUri?: string | null;
}) {
  const result = await embeddedSignupAdapter.exchangeCodeAndLoadAssets({
    code: input.code,
    redirectUri: input.redirectUri ?? null,
  });

  const status = deriveChannelStatus(result);
  const channel = await upsertAccountWhatsAppChannel({
    accountId: input.accountId,
    barberiaId: input.barberiaId,
    requestedByUserId: input.requestedByUserId,
    provider: 'META_CLOUD',
    wabaId: result.wabaId,
    phoneNumberId: result.phoneNumberId,
    displayPhoneNumber: result.displayPhoneNumber,
    verifiedName: result.verifiedName,
    status,
    connectedAt: status === 'CONECTADO' ? new Date() : null,
    webhookSubscribedAt: result.webhookSubscribed ? new Date() : null,
    lastError: result.errorMessage,
    accessToken: result.accessToken,
    metadataJson: buildEmbeddedSignupMetadata(result),
  });

  return {
    channel: await toMaskedWhatsAppChannel(channel),
  };
}

export async function getOwnerWhatsAppChannelStatus(input: {
  accountId: string;
  barberiaId: string;
}) {
  const channel = await getTenantAccountWhatsAppChannel(input);

  return {
    provider: 'META_CLOUD' as const,
    ownerType: 'ACCOUNT' as const,
    useCase: 'TENANT_BOOKING' as const,
    channel: channel ? await toMaskedWhatsAppChannel(channel) : null,
  };
}

export async function revokeOwnerWhatsAppChannel(input: {
  accountId: string;
  barberiaId: string;
  requestedByUserId: string;
  reason?: string | null;
}) {
  const channel = await disconnectAccountWhatsAppChannel({
    accountId: input.accountId,
    barberiaId: input.barberiaId,
    requestedByUserId: input.requestedByUserId,
    reason: input.reason ?? null,
  });

  return {
    channel: channel ? await toMaskedWhatsAppChannel(channel) : null,
  };
}

function buildOperationalError(message: string, name: string) {
  const error = new Error(message);
  error.name = name;
  return error;
}

export async function sendOwnerWhatsAppTestMessage(input: {
  accountId: string;
  barberiaId: string;
  requestedByUserId: string;
  to: string;
  message?: string | null;
}) {
  const channel = await getTenantAccountWhatsAppChannel({
    accountId: input.accountId,
    barberiaId: input.barberiaId,
  });

  if (!channel) {
    throw buildOperationalError('No encontramos un canal WhatsApp ACCOUNT conectado para este salón.', 'WHATSAPP_ACCOUNT_CHANNEL_NOT_CONNECTED');
  }

  if (channel.ownerType !== 'ACCOUNT') {
    throw buildOperationalError('El canal resuelto no corresponde a un WhatsApp ACCOUNT del salón.', 'WHATSAPP_ACCOUNT_CHANNEL_NOT_CONNECTED');
  }

  if (channel.status !== 'CONECTADO') {
    throw buildOperationalError('El canal WhatsApp del salón no está activo para enviar mensajes de prueba.', 'WHATSAPP_ACCOUNT_CHANNEL_INACTIVE');
  }

  if (!channel.phoneNumberId) {
    throw buildOperationalError('El canal WhatsApp del salón no tiene phoneNumberId configurado.', 'WHATSAPP_ACCOUNT_CHANNEL_MISSING_PHONE_NUMBER_ID');
  }

  if (!channel.id) {
    throw buildOperationalError('El canal WhatsApp del salón no tiene identificador persistido.', 'WHATSAPP_ACCOUNT_CHANNEL_NOT_CONNECTED');
  }

  const accessToken = await secretService.getSecret(
    whatsappSecretKeys.accessToken,
    buildWhatsAppChannelSecretEnvironment(channel.id),
  ).catch(() => null);

  if (!accessToken) {
    throw buildOperationalError('El canal WhatsApp del salón no tiene credenciales activas para enviar mensajes.', 'WHATSAPP_ACCOUNT_CHANNEL_MISSING_CREDENTIALS');
  }

  const provider = resolveCommunicationProvider({
    channel: 'WHATSAPP',
    provider: 'META_CLOUD',
  });

  const text = normalizeOptionalString(input.message) ?? DEFAULT_TEST_MESSAGE;

  try {
    const result = await provider.sendTextMessage({
      channel: 'WHATSAPP',
      provider: 'META_CLOUD',
      to: input.to,
      text,
      actorKind: 'OWNER',
      requestedByUserId: input.requestedByUserId,
      cuentaId: input.accountId,
      barberiaId: input.barberiaId,
      recipientScope: 'CUSTOMER_FINAL',
      useCase: 'GENERAL',
      metadata: {
        source: 'owner_whatsapp_test_send',
        whatsappChannelId: channel.id,
        ownerType: channel.ownerType,
        useCase: channel.useCase,
      },
      whatsappRuntimeOverride: {
        phoneNumberId: channel.phoneNumberId,
        accessToken,
      },
    });

    const refreshedChannel = await updateAccountWhatsAppChannelLastError({
      channelId: channel.id,
      lastError: null,
    });

    await prisma.technicalAuditLog.create({
      data: {
        actorUserId: input.requestedByUserId,
        action: 'WHATSAPP_ACCOUNT_TEST_MESSAGE_SENT',
        entityType: 'WhatsAppChannel',
        entityId: channel.id,
        metadataJson: {
          accountId: input.accountId,
          barberiaId: input.barberiaId,
          provider: result.provider,
          accepted: result.accepted,
          providerMessageId: result.externalMessageId,
          externalRecipientId: result.externalRecipientId,
          usedPlatformFallback: false,
        },
      },
    });

    return {
      channel: await toMaskedWhatsAppChannel(refreshedChannel),
      result: {
        accepted: result.accepted,
        provider: result.provider,
        providerMessageId: result.externalMessageId,
        externalRecipientId: result.externalRecipientId,
        usedPlatformFallback: false,
      },
      defaults: {
        defaultMessageUsed: text === DEFAULT_TEST_MESSAGE,
        allowlistEnforced: false,
      },
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : 'No pudimos enviar el mensaje de prueba desde el canal del salón.';

    await updateAccountWhatsAppChannelLastError({
      channelId: channel.id,
      lastError: message,
    });

    await prisma.technicalAuditLog.create({
      data: {
        actorUserId: input.requestedByUserId,
        action: 'WHATSAPP_ACCOUNT_TEST_MESSAGE_FAILED',
        entityType: 'WhatsAppChannel',
        entityId: channel.id,
        metadataJson: {
          accountId: input.accountId,
          barberiaId: input.barberiaId,
          message,
          usedPlatformFallback: false,
        },
      },
    });

    const wrapped = buildOperationalError(message, 'WHATSAPP_ACCOUNT_TEST_SEND_FAILED');
    throw wrapped;
  }
}