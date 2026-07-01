import crypto from 'node:crypto';
import { Prisma, WhatsAppChannelStatus } from '@prisma/client';
import { env } from '../lib/env';
import { prisma } from '../lib/prisma';
import { buildWhatsAppGraphApiUrl, resolveWhatsAppGraphApiVersion } from '../lib/whatsapp-graph-api';
import { resolveCommunicationProvider } from './communication-providers.service';
import { secretService } from './secret.service';
import {
  buildWhatsAppChannelSecretEnvironment,
  getActiveTenantAccountWhatsAppChannel,
  getLatestTenantAccountWhatsAppChannel,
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
const OWNER_WHATSAPP_SETTINGS_PATH = '/app/configuracion/whatsapp';
const DEFAULT_TEST_MESSAGE = 'Mensaje de prueba de BarberOS.Fashion enviado desde el WhatsApp conectado de tu salón.';

type EmbeddedSignupPermissionState = 'GRANTED' | 'DENIED' | 'UNKNOWN';
type EmbeddedSignupBillingState = 'ACTIVE' | 'MISSING' | 'UNKNOWN';
type EmbeddedSignupVerificationState = 'VERIFIED' | 'PENDING' | 'UNKNOWN';
type EmbeddedSignupErrorCode = 'PERMISSION_DENIED' | 'BILLING_REQUIRED' | 'VERIFICATION_PENDING' | 'DISCONNECTED' | 'UNKNOWN';

type EmbeddedSignupPhoneRecord = {
  id?: string | null;
  display_phone_number?: string | null;
  verified_name?: string | null;
  quality_rating?: string | null;
  name_status?: string | null;
  code_verification_status?: string | null;
};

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
  tokenType?: string | null;
  expiresIn?: number | null;
  graphPhoneNumbers?: EmbeddedSignupPhoneRecord[];
  debugTokenWabaId?: string | null;
  sessionInfoEcho?: {
    wabaId?: string | null;
    phoneNumberId?: string | null;
    businessId?: string | null;
  } | null;
  fallbackAttempted?: {
    source: string;
    reason: string;
    selectedPhoneNumberId?: string | null;
  } | null;
};

export type OwnerWhatsAppFrontendAuditInput = {
  action: 'OWNER_WHATSAPP_FB_SDK_READY' | 'OWNER_WHATSAPP_EMBEDDED_SIGNUP_RESULT';
  metadata: Record<string, unknown>;
};

export type EmbeddedSignupAdapter = {
  exchangeCodeAndLoadAssets(input: {
    code: string;
    redirectUri?: string | null;
    sessionInfo?: {
      wabaId?: string | null;
      phoneNumberId?: string | null;
      businessId?: string | null;
    } | null;
  }): Promise<EmbeddedSignupExchangeResult>;
};

function normalizeOptionalString(value: unknown) {
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}

function normalizeOptionalNumber(value: unknown) {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function toRecord(value: unknown) {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : null;
}

function maskPhoneDisplayNumber(value: string | null | undefined) {
  const normalized = normalizeOptionalString(value);
  if (!normalized) {
    return null;
  }

  const digitsOnly = normalized.replace(/\D+/g, '');
  if (digitsOnly.length <= 4) {
    return secretService.maskSecretValue(normalized);
  }

  return `${normalized.slice(0, Math.min(4, normalized.length))}***${digitsOnly.slice(-4)}`;
}

function sanitizeAuditMetadata(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map((item) => sanitizeAuditMetadata(item));
  }

  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value as Record<string, unknown>).map(([key, candidate]) => [key, sanitizeAuditMetadata(candidate)]));
  }

  if (typeof value === 'string') {
    return value.length > 4000 ? `${value.slice(0, 4000)}…` : value;
  }

  return value;
}

function sanitizeErrorMessage(message: string | null | undefined) {
  const normalized = normalizeOptionalString(message);
  if (!normalized) {
    return null;
  }

  return normalized
    .replace(/Bearer\s+[A-Za-z0-9._-]+/giu, 'Bearer [redacted]')
    .replace(/access[_-]?token[=: ]+[A-Za-z0-9._-]+/giu, 'access_token=[redacted]')
    .replace(/client[_-]?secret[=: ]+[A-Za-z0-9._-]+/giu, 'client_secret=[redacted]');
}

async function writeOwnerWhatsAppAuditEvent(input: {
  actorUserId?: string | null;
  action: OwnerWhatsAppAuditAction;
  entityId?: string | null;
  metadata: Record<string, unknown>;
}) {
  await prisma.technicalAuditLog.create({
    data: {
      actorUserId: input.actorUserId ?? null,
      action: input.action,
      entityType: 'WhatsAppChannel',
      entityId: input.entityId ?? null,
      metadataJson: sanitizeAuditMetadata(input.metadata) as Prisma.InputJsonValue,
    },
  });
}

function buildFallbackBlockedError(message: string, name = 'WHATSAPP_ACCOUNT_CONNECT_FALLBACK_BLOCKED') {
  const error = new Error(message);
  error.name = name;
  return error;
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

type EmbeddedSignupPublicConfig = {
  appId: string | null;
  configId: string | null;
  graphApiVersion: string;
  redirectUri: string;
};

type EmbeddedSignupRuntimeConfig = {
  appId: string;
  configId: string;
  graphApiVersion: string;
  appSecret: string;
};

type MetaGraphError = {
  status: number;
  code: string | number | null;
  message: string;
  details: string | null;
};

type MetaGraphRequestOptions = {
  method?: 'GET' | 'POST';
  accessToken?: string | null;
  body?: Record<string, unknown> | null;
  searchParams?: Record<string, string | null | undefined>;
};

type DebugTokenPayload = {
  app_id?: string | null;
  type?: string | null;
  application?: string | null;
  data_access_expires_at?: number | null;
  expires_at?: number | null;
  is_valid?: boolean;
  scopes?: string[];
  granular_scopes?: Array<{
    scope?: string;
    target_ids?: string[];
  }>;
  user_id?: string | null;
};

type OwnerWhatsAppAuditAction =
  | 'OWNER_WHATSAPP_CONNECT_CLICKED'
  | 'OWNER_WHATSAPP_EMBEDDED_SIGNUP_START'
  | 'OWNER_WHATSAPP_CONNECT_CALLBACK_RECEIVED'
  | 'OWNER_WHATSAPP_CODE_EXCHANGE_RESULT'
  | 'OWNER_WHATSAPP_GRAPH_PHONE_NUMBERS_FETCHED'
  | 'OWNER_WHATSAPP_CHANNEL_SAVED'
  | 'OWNER_WHATSAPP_CONNECT_FALLBACK_BLOCKED'
  | 'OWNER_WHATSAPP_FB_SDK_READY'
  | 'OWNER_WHATSAPP_EMBEDDED_SIGNUP_RESULT';

type OwnerWhatsAppCodeExchangeResult = {
  accessToken: string;
  tokenType: string | null;
  expiresIn: number | null;
};

function resolveEmbeddedSignupPublicConfig(): EmbeddedSignupPublicConfig {
  const appId = normalizeOptionalString(env.WHATSAPP_EMBEDDED_SIGNUP_APP_ID);
  const configId = normalizeOptionalString(env.WHATSAPP_EMBEDDED_SIGNUP_CONFIG_ID);
  const graphApiVersion = normalizeOptionalString(resolveWhatsAppGraphApiVersion()) ?? 'v25.0';
  const redirectUri = new URL(OWNER_WHATSAPP_SETTINGS_PATH, `${env.WEB_ORIGIN}/`).toString();

  return {
    appId,
    configId,
    graphApiVersion,
    redirectUri,
  };
}

function resolveEmbeddedSignupRuntimeConfig(): EmbeddedSignupRuntimeConfig {
  const publicConfig = resolveEmbeddedSignupPublicConfig();
  const appId = publicConfig.appId;
  const configId = publicConfig.configId;
  const appSecret = normalizeOptionalString(env.WHATSAPP_EMBEDDED_SIGNUP_APP_SECRET)
    ?? normalizeOptionalString(env.WHATSAPP_APP_SECRET);

  if (!appId || !configId || !appSecret) {
    const error = new Error('La configuración privada de Meta para Embedded Signup no está completa en este entorno.');
    error.name = 'WHATSAPP_EMBEDDED_SIGNUP_UNAVAILABLE';
    throw error;
  }

  return {
    appId,
    configId,
    graphApiVersion: publicConfig.graphApiVersion,
    appSecret,
  };
}

function buildEmbeddedSignupGraphUrl(graphApiVersion: string, path: string, searchParams?: Record<string, string | null | undefined>) {
  const url = new URL(buildWhatsAppGraphApiUrl(path, graphApiVersion));
  Object.entries(searchParams ?? {}).forEach(([key, value]) => {
    if (value) {
      url.searchParams.set(key, value);
    }
  });
  return url;
}

function normalizeMetaErrorMessage(message: string) {
  const normalized = message.toLowerCase();
  if (normalized.includes('permission')) {
    return {
      errorCode: 'PERMISSION_DENIED' as const,
      permissionState: 'DENIED' as const,
      billingState: 'UNKNOWN' as const,
      verificationState: 'UNKNOWN' as const,
    };
  }

  if (normalized.includes('billing') || normalized.includes('payment') || normalized.includes('credit line')) {
    return {
      errorCode: 'BILLING_REQUIRED' as const,
      permissionState: 'UNKNOWN' as const,
      billingState: 'MISSING' as const,
      verificationState: 'UNKNOWN' as const,
    };
  }

  if (normalized.includes('verification') || normalized.includes('verified name') || normalized.includes('display name')) {
    return {
      errorCode: 'VERIFICATION_PENDING' as const,
      permissionState: 'UNKNOWN' as const,
      billingState: 'UNKNOWN' as const,
      verificationState: 'PENDING' as const,
    };
  }

  if (normalized.includes('disconnect') || normalized.includes('deauthorize') || normalized.includes('revoked')) {
    return {
      errorCode: 'DISCONNECTED' as const,
      permissionState: 'UNKNOWN' as const,
      billingState: 'UNKNOWN' as const,
      verificationState: 'UNKNOWN' as const,
    };
  }

  return {
    errorCode: 'UNKNOWN' as const,
    permissionState: 'UNKNOWN' as const,
    billingState: 'UNKNOWN' as const,
    verificationState: 'UNKNOWN' as const,
  };
}

async function parseMetaGraphError(response: Response): Promise<MetaGraphError> {
  const rawBody = await response.text();

  try {
    const parsed = JSON.parse(rawBody) as {
      error?: {
        message?: string;
        code?: string | number;
        error_data?: {
          details?: string;
        };
      };
    };

    return {
      status: response.status,
      code: parsed.error?.code ?? null,
      message: normalizeOptionalString(parsed.error?.message) ?? rawBody ?? response.statusText ?? `HTTP ${response.status}`,
      details: normalizeOptionalString(parsed.error?.error_data?.details),
    };
  } catch {
    return {
      status: response.status,
      code: null,
      message: rawBody || response.statusText || `HTTP ${response.status}`,
      details: null,
    };
  }
}

function buildGraphRequestError(error: MetaGraphError, defaultName = 'WHATSAPP_EMBEDDED_SIGNUP_GRAPH_ERROR') {
  const detailLine = error.details && error.details !== error.message ? ` ${error.details}` : '';
  const wrapped = new Error(`Meta Graph API devolvió ${error.status}. ${error.message}${detailLine}`.trim());
  wrapped.name = defaultName;
  return wrapped;
}

async function callMetaGraph<T>(input: {
  graphApiVersion: string;
  path: string;
  options?: MetaGraphRequestOptions;
}) {
  const url = buildEmbeddedSignupGraphUrl(input.graphApiVersion, input.path, input.options?.searchParams);
  const response = await fetch(url, {
    method: input.options?.method ?? 'GET',
    headers: {
      ...(input.options?.accessToken ? { Authorization: `Bearer ${input.options.accessToken}` } : {}),
      ...(input.options?.body ? { 'Content-Type': 'application/json' } : {}),
    },
    ...(input.options?.body ? { body: JSON.stringify(input.options.body) } : {}),
  });

  if (!response.ok) {
    throw buildGraphRequestError(await parseMetaGraphError(response));
  }

  return await response.json() as T;
}

function derivePermissionState(debugToken: DebugTokenPayload | null): EmbeddedSignupPermissionState {
  if (!debugToken?.is_valid) {
    return 'DENIED';
  }

  const scopes = new Set((debugToken.scopes ?? []).filter((scope): scope is string => typeof scope === 'string'));
  return scopes.has('whatsapp_business_management') && scopes.has('whatsapp_business_messaging')
    ? 'GRANTED'
    : 'DENIED';
}

function deriveWabaIdFromDebugToken(debugToken: DebugTokenPayload | null) {
  const granularScopes = Array.isArray(debugToken?.granular_scopes) ? debugToken.granular_scopes : [];
  for (const scope of granularScopes) {
    const targetId = Array.isArray(scope.target_ids) ? scope.target_ids.find((value) => typeof value === 'string' && value.trim().length > 0) : null;
    if ((scope.scope === 'whatsapp_business_management' || scope.scope === 'whatsapp_business_messaging') && targetId) {
      return targetId;
    }
  }

  return null;
}

function deriveVerificationState(phoneRecord: { code_verification_status?: string | null; name_status?: string | null } | null | undefined): EmbeddedSignupVerificationState {
  const codeVerificationStatus = normalizeOptionalString(phoneRecord?.code_verification_status)?.toUpperCase();
  const nameStatus = normalizeOptionalString(phoneRecord?.name_status)?.toUpperCase();

  if (codeVerificationStatus === 'VERIFIED' || nameStatus === 'APPROVED') {
    return 'VERIFIED';
  }

  if (codeVerificationStatus || nameStatus) {
    return 'PENDING';
  }

  return 'UNKNOWN';
}

async function inspectWebhookSubscription(input: { graphApiVersion: string; accessToken: string; wabaId: string; appId: string }) {
  try {
    const response = await callMetaGraph<{ data?: Array<{ id?: string | null }> }>({
      graphApiVersion: input.graphApiVersion,
      path: `${encodeURIComponent(input.wabaId)}/subscribed_apps`,
      options: {
        accessToken: input.accessToken,
      },
    });

    if (!Array.isArray(response.data)) {
      return null;
    }

    return response.data.some((record) => normalizeOptionalString(record.id) === input.appId);
  } catch {
    return null;
  }
}

async function exchangeEmbeddedSignupCode(input: { code: string; redirectUri?: string | null; config: EmbeddedSignupRuntimeConfig }) {
  const redirectUri = normalizeOptionalString(input.redirectUri);

  console.info('[owner-whatsapp-embedded-signup] exchange code request', {
    graphApiVersion: input.config.graphApiVersion,
    sendsRedirectUri: Boolean(redirectUri),
    redirectUri,
  });

  let response: { access_token?: string | null; token_type?: string | null; expires_in?: number | null };
  try {
    response = await callMetaGraph<{ access_token?: string | null; token_type?: string | null; expires_in?: number | null }>({
      graphApiVersion: input.config.graphApiVersion,
      path: 'oauth/access_token',
      options: {
        searchParams: {
          client_id: input.config.appId,
          client_secret: input.config.appSecret,
          code: input.code,
          redirect_uri: redirectUri,
        },
      },
    });
  } catch (error) {
    console.info('[owner-whatsapp-embedded-signup] exchange code failed', {
      graphApiVersion: input.config.graphApiVersion,
      sendsRedirectUri: Boolean(redirectUri),
      redirectUri,
      errorName: error instanceof Error ? error.name : 'UNKNOWN_ERROR',
      errorMessage: error instanceof Error ? error.message : 'Unknown error',
    });
    throw error;
  }

  const accessToken = normalizeOptionalString(response.access_token);
  if (!accessToken) {
    const error = new Error('Meta no devolvió access token para Embedded Signup.');
    error.name = 'WHATSAPP_EMBEDDED_SIGNUP_INVALID_TOKEN_RESPONSE';
    throw error;
  }

  return {
    accessToken,
    tokenType: normalizeOptionalString(response.token_type),
    expiresIn: normalizeOptionalNumber(response.expires_in),
  } satisfies OwnerWhatsAppCodeExchangeResult;
}

export async function exchangeEmbeddedSignupCodeForTests(input: {
  code: string;
  redirectUri?: string | null;
  config: {
    appId: string;
    configId: string;
    graphApiVersion: string;
    appSecret: string;
  };
}) {
  return exchangeEmbeddedSignupCode(input);
}

const defaultEmbeddedSignupAdapter: EmbeddedSignupAdapter = {
  async exchangeCodeAndLoadAssets(input) {
    const config = resolveEmbeddedSignupRuntimeConfig();
    const codeExchange = await exchangeEmbeddedSignupCode({
      code: input.code,
      redirectUri: input.redirectUri ?? null,
      config,
    });
    const accessToken = codeExchange.accessToken;

    let debugToken: DebugTokenPayload | null = null;
    try {
      const debugResponse = await callMetaGraph<{ data?: DebugTokenPayload }>({
        graphApiVersion: config.graphApiVersion,
        path: 'debug_token',
        options: {
          searchParams: {
            input_token: accessToken,
            access_token: `${config.appId}|${config.appSecret}`,
          },
        },
      });
      debugToken = debugResponse.data ?? null;
    } catch {
      debugToken = null;
    }

    const permissionState = derivePermissionState(debugToken);
    const hintedWabaId = normalizeOptionalString(input.sessionInfo?.wabaId);
    const hintedPhoneNumberId = normalizeOptionalString(input.sessionInfo?.phoneNumberId);
    const debugTokenWabaId = deriveWabaIdFromDebugToken(debugToken);
    const wabaId = hintedWabaId ?? debugTokenWabaId;

    let wabaRecord: { id?: string | null; name?: string | null; currency?: string | null; timezone_id?: string | null } | null = null;
    let phoneRecords: EmbeddedSignupPhoneRecord[] = [];
    let webhookSubscribed: boolean | null = null;
    let billingState: EmbeddedSignupBillingState = 'UNKNOWN';
    let verificationState: EmbeddedSignupVerificationState = 'UNKNOWN';
    let errorCode: EmbeddedSignupErrorCode | null = permissionState === 'DENIED' ? 'PERMISSION_DENIED' : null;
    let errorMessage: string | null = permissionState === 'DENIED'
      ? 'Meta no otorgó los permisos requeridos para operar el WhatsApp del salón.'
      : null;
    let fallbackAttempted: EmbeddedSignupExchangeResult['fallbackAttempted'] = null;

    if (wabaId) {
      try {
        wabaRecord = await callMetaGraph<{ id?: string | null; name?: string | null; currency?: string | null; timezone_id?: string | null }>({
          graphApiVersion: config.graphApiVersion,
          path: encodeURIComponent(wabaId),
          options: {
            accessToken,
            searchParams: {
              fields: 'id,name,currency,timezone_id',
            },
          },
        });

        const phoneResponse = await callMetaGraph<{ data?: EmbeddedSignupPhoneRecord[] }>({
          graphApiVersion: config.graphApiVersion,
          path: `${encodeURIComponent(wabaId)}/phone_numbers`,
          options: {
            accessToken,
            searchParams: {
              fields: 'id,display_phone_number,verified_name,quality_rating,name_status,code_verification_status',
            },
          },
        });

        phoneRecords = Array.isArray(phoneResponse.data) ? phoneResponse.data : [];
        webhookSubscribed = await inspectWebhookSubscription({
          graphApiVersion: config.graphApiVersion,
          accessToken,
          wabaId,
          appId: config.appId,
        });
        billingState = 'ACTIVE';
      } catch (graphError) {
        const message = graphError instanceof Error ? graphError.message : 'No pudimos inspeccionar los activos de WhatsApp en Meta.';
        const inference = normalizeMetaErrorMessage(message);
        errorCode = inference.errorCode;
        errorMessage = message;
        billingState = inference.billingState;
        verificationState = inference.verificationState;
      }
    } else if (!errorMessage) {
      errorMessage = 'Meta no devolvió una cuenta de WhatsApp verificable para completar la conexión del salón.';
    }

    const selectedPhone = hintedPhoneNumberId
      ? phoneRecords.find((record) => normalizeOptionalString(record.id) === hintedPhoneNumberId) ?? null
      : null;

    if (!hintedWabaId && debugTokenWabaId) {
      fallbackAttempted = {
        source: 'debug_token_waba',
        reason: 'missing_waba_id_from_embedded_signup',
      };
    } else if (!hintedPhoneNumberId && phoneRecords.length > 0) {
      fallbackAttempted = {
        source: 'graph_first_phone_number',
        reason: 'missing_phone_number_id_from_embedded_signup',
        selectedPhoneNumberId: normalizeOptionalString(phoneRecords[0]?.id),
      };
    } else if (hintedPhoneNumberId && !selectedPhone && phoneRecords.length > 0) {
      fallbackAttempted = {
        source: 'graph_first_phone_number',
        reason: 'embedded_signup_phone_number_id_not_found_in_graph_response',
        selectedPhoneNumberId: normalizeOptionalString(phoneRecords[0]?.id),
      };
    }

    if (selectedPhone) {
      verificationState = deriveVerificationState(selectedPhone);
      if (verificationState === 'PENDING' && !errorCode) {
        errorCode = 'VERIFICATION_PENDING';
      }
    }

    return {
      accessToken,
      wabaId: wabaRecord?.id ?? wabaId ?? null,
      phoneNumberId: normalizeOptionalString(selectedPhone?.id) ?? hintedPhoneNumberId,
      displayPhoneNumber: normalizeOptionalString(selectedPhone?.display_phone_number),
      verifiedName: normalizeOptionalString(selectedPhone?.verified_name),
      permissionState,
      billingState,
      verificationState,
      webhookSubscribed,
      errorCode,
      errorMessage,
      tokenType: codeExchange.tokenType,
      expiresIn: codeExchange.expiresIn,
      graphPhoneNumbers: phoneRecords,
      debugTokenWabaId,
      sessionInfoEcho: {
        wabaId: hintedWabaId,
        phoneNumberId: hintedPhoneNumberId,
        businessId: normalizeOptionalString(input.sessionInfo?.businessId),
      },
      fallbackAttempted,
      metadataJson: {
        graphApiVersion: config.graphApiVersion,
        debugToken: debugToken ? {
          appId: debugToken.app_id ?? null,
          application: debugToken.application ?? null,
          isValid: debugToken.is_valid ?? null,
          scopes: Array.isArray(debugToken.scopes) ? debugToken.scopes : [],
          granularScopes: Array.isArray(debugToken.granular_scopes) ? debugToken.granular_scopes : [],
          userId: debugToken.user_id ?? null,
        } : null,
        sessionInfo: {
          wabaId: hintedWabaId,
          phoneNumberId: hintedPhoneNumberId,
          businessId: normalizeOptionalString(input.sessionInfo?.businessId),
        },
        waba: wabaRecord ? {
          id: normalizeOptionalString(wabaRecord.id),
          name: normalizeOptionalString(wabaRecord.name),
          currency: normalizeOptionalString(wabaRecord.currency),
          timezoneId: normalizeOptionalString(wabaRecord.timezone_id),
        } : null,
        phoneSelection: selectedPhone ? {
          id: normalizeOptionalString(selectedPhone.id),
          displayPhoneNumber: normalizeOptionalString(selectedPhone.display_phone_number),
          verifiedName: normalizeOptionalString(selectedPhone.verified_name),
          qualityRating: normalizeOptionalString(selectedPhone.quality_rating),
          nameStatus: normalizeOptionalString(selectedPhone.name_status),
          codeVerificationStatus: normalizeOptionalString(selectedPhone.code_verification_status),
        } : null,
        fallbackAttempted,
        webhookSubscribed,
      },
    };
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
    tokenType: result.tokenType ?? null,
    expiresIn: result.expiresIn ?? null,
    sessionInfo: result.sessionInfoEcho ?? null,
    fallbackAttempted: result.fallbackAttempted ?? null,
    metadata: result.metadataJson,
  };
}

export async function recordOwnerWhatsAppFrontendAudit(input: {
  accountId: string;
  barberiaId: string;
  requestedByUserId: string;
  action: OwnerWhatsAppFrontendAuditInput['action'];
  metadata: Record<string, unknown>;
}) {
  await writeOwnerWhatsAppAuditEvent({
    actorUserId: input.requestedByUserId,
    action: input.action,
    entityId: `${input.accountId}:${input.barberiaId}`,
    metadata: {
      accountId: input.accountId,
      barberiaId: input.barberiaId,
      ...input.metadata,
    },
  });
}

export async function startOwnerWhatsAppEmbeddedSignup(input: {
  accountId: string;
  barberiaId: string;
  requestedByUserId: string;
  activeSucursalId?: string | null;
}) {
  const config = resolveEmbeddedSignupPublicConfig();
  const state = crypto.randomUUID();
  const currentActiveChannel = await getActiveTenantAccountWhatsAppChannel({
    accountId: input.accountId,
    barberiaId: input.barberiaId,
  });

  await writeOwnerWhatsAppAuditEvent({
    actorUserId: input.requestedByUserId,
    action: 'OWNER_WHATSAPP_CONNECT_CLICKED',
    entityId: `${input.accountId}:${input.barberiaId}`,
    metadata: {
      accountId: input.accountId,
      barberiaId: input.barberiaId,
      activeSucursalId: input.activeSucursalId ?? null,
      currentActiveChannelId: currentActiveChannel?.id ?? null,
      currentActiveChannelStatus: currentActiveChannel?.status ?? null,
      embeddedSignupConfigId: config.configId,
      facebookAppId: config.appId,
      sdkVersion: config.graphApiVersion,
      redirectUri: config.redirectUri,
    },
  });

  await writeOwnerWhatsAppAuditEvent({
    actorUserId: input.requestedByUserId,
    action: 'OWNER_WHATSAPP_EMBEDDED_SIGNUP_START',
    entityId: `${input.accountId}:${input.barberiaId}`,
    metadata: {
      configId: config.configId,
      expectedOwnerType: 'ACCOUNT',
      expectedBarberiaId: input.barberiaId,
      feature: 'TENANT_BOOKING',
    },
  });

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

  console.info('[owner-whatsapp-embedded-signup] start config', {
    accountId: input.accountId,
    barberiaId: input.barberiaId,
    graphApiVersion: config.graphApiVersion,
    redirectUri: config.redirectUri,
    hasAppId: Boolean(config.appId),
    hasConfigId: Boolean(config.configId),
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
    graphApiVersion: config.graphApiVersion,
    redirectUri: config.redirectUri,
    clientConfig: {
      appId: config.appId,
      configId: config.configId,
    },
  };
}

export async function completeOwnerWhatsAppEmbeddedSignup(input: {
  accountId: string;
  barberiaId: string;
  requestedByUserId: string;
  code: string;
  redirectUri?: string | null;
  sessionInfo?: {
    wabaId?: string | null;
    phoneNumberId?: string | null;
    businessId?: string | null;
  } | null;
}) {
  console.info('[owner-whatsapp-embedded-signup] callback payload', {
    accountId: input.accountId,
    barberiaId: input.barberiaId,
    redirectUri: normalizeOptionalString(input.redirectUri),
    hasSessionInfo: Boolean(input.sessionInfo),
    sessionInfoKeys: input.sessionInfo ? Object.keys(input.sessionInfo).filter((key) => input.sessionInfo?.[key as keyof NonNullable<typeof input.sessionInfo>] != null) : [],
  });

  await writeOwnerWhatsAppAuditEvent({
    actorUserId: input.requestedByUserId,
    action: 'OWNER_WHATSAPP_CONNECT_CALLBACK_RECEIVED',
    entityId: `${input.accountId}:${input.barberiaId}`,
    metadata: {
      accountId: input.accountId,
      barberiaId: input.barberiaId,
      returnedWabaId: normalizeOptionalString(input.sessionInfo?.wabaId),
      returnedPhoneNumberId: normalizeOptionalString(input.sessionInfo?.phoneNumberId),
      codePresent: Boolean(normalizeOptionalString(input.code)),
      redirectUriUsed: normalizeOptionalString(input.redirectUri),
    },
  });

  const previousChannel = await getActiveTenantAccountWhatsAppChannel({
    accountId: input.accountId,
    barberiaId: input.barberiaId,
  }) ?? await getLatestTenantAccountWhatsAppChannel({
    accountId: input.accountId,
    barberiaId: input.barberiaId,
  });

  const result = await embeddedSignupAdapter.exchangeCodeAndLoadAssets({
    code: input.code,
    redirectUri: input.redirectUri ?? null,
    sessionInfo: input.sessionInfo ?? null,
  });

  await writeOwnerWhatsAppAuditEvent({
    actorUserId: input.requestedByUserId,
    action: 'OWNER_WHATSAPP_CODE_EXCHANGE_RESULT',
    entityId: `${input.accountId}:${input.barberiaId}`,
    metadata: {
      success: Boolean(result.accessToken),
      tokenLastFour: result.accessToken ? result.accessToken.slice(-4) : null,
      tokenType: result.tokenType ?? null,
      expiresIn: result.expiresIn ?? null,
      errorCode: result.errorCode ?? null,
      errorMessageSanitized: sanitizeErrorMessage(result.errorMessage),
    },
  });

  await writeOwnerWhatsAppAuditEvent({
    actorUserId: input.requestedByUserId,
    action: 'OWNER_WHATSAPP_GRAPH_PHONE_NUMBERS_FETCHED',
    entityId: `${input.accountId}:${input.barberiaId}`,
    metadata: {
      wabaId: result.wabaId ?? normalizeOptionalString(input.sessionInfo?.wabaId),
      phoneNumbersCount: result.graphPhoneNumbers?.length ?? 0,
      phoneNumberIds: (result.graphPhoneNumbers ?? []).map((record) => normalizeOptionalString(record.id)).filter((value): value is string => Boolean(value)),
      displayPhoneNumbersMasked: (result.graphPhoneNumbers ?? []).map((record) => maskPhoneDisplayNumber(record.display_phone_number)),
      selectedPhoneNumberId: result.phoneNumberId ?? null,
    },
  });

  const envPhoneNumberId = normalizeOptionalString(env.WHATSAPP_PHONE_NUMBER_ID);
  const envBusinessAccountId = normalizeOptionalString(env.WHATSAPP_BUSINESS_ACCOUNT_ID);

  const recordFallbackBlocked = async (reason: string, attemptedFallbackSource: string) => {
    await writeOwnerWhatsAppAuditEvent({
      actorUserId: input.requestedByUserId,
      action: 'OWNER_WHATSAPP_CONNECT_FALLBACK_BLOCKED',
      entityId: `${input.accountId}:${input.barberiaId}`,
      metadata: {
        reason,
        attemptedFallbackSource,
        envPhoneNumberIdMasked: secretService.maskSecretValue(envPhoneNumberId),
        envBusinessAccountIdMasked: secretService.maskSecretValue(envBusinessAccountId),
        lastChannelId: previousChannel?.id ?? null,
        lastChannelStatus: previousChannel?.status ?? null,
        result: 'blocked',
      },
    });
  };

  if (!normalizeOptionalString(input.sessionInfo?.wabaId)) {
    await recordFallbackBlocked(
      'Meta no devolvió una WABA real desde Embedded Signup.',
      result.debugTokenWabaId ? 'debug_token_waba' : 'missing_embedded_signup_waba',
    );
    throw buildFallbackBlockedError('Conexión bloqueada: el flujo no devolvió una WABA real desde Meta y BarberOS no puede usar un número test o institucional como reemplazo.', 'WHATSAPP_ACCOUNT_CONNECT_MISSING_WABA_ID');
  }

  if ((result.graphPhoneNumbers?.length ?? 0) === 0 && normalizeOptionalString(input.sessionInfo?.wabaId)) {
    throw buildFallbackBlockedError('Meta devolvió una cuenta de WhatsApp, pero no devolvió números disponibles para conectar.', 'WHATSAPP_ACCOUNT_CONNECT_NO_PHONE_NUMBERS');
  }

  if (!normalizeOptionalString(input.sessionInfo?.phoneNumberId)) {
    await recordFallbackBlocked(
      'Meta no devolvió un Phone Number ID real desde Embedded Signup.',
      result.fallbackAttempted?.source ?? 'missing_embedded_signup_phone_number_id',
    );
    throw buildFallbackBlockedError('No se pudo conectar WhatsApp porque Meta no devolvió un Phone Number ID. Volvé a intentar el flujo de conexión.', 'WHATSAPP_ACCOUNT_CONNECT_MISSING_PHONE_NUMBER_ID');
  }

  if (result.fallbackAttempted || !result.phoneNumberId) {
    await recordFallbackBlocked(
      'El flujo requeriría usar un número test, institucional o inferido fuera del resultado de Meta.',
      result.fallbackAttempted?.source ?? 'graph_first_phone_number',
    );
    throw buildFallbackBlockedError('Conexión bloqueada: el flujo no devolvió un número real desde Meta y BarberOS no puede usar un número test o institucional como reemplazo.');
  }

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

  const maskedChannel = await toMaskedWhatsAppChannel(channel);

  await writeOwnerWhatsAppAuditEvent({
    actorUserId: input.requestedByUserId,
    action: 'OWNER_WHATSAPP_CHANNEL_SAVED',
    entityId: channel.id,
    metadata: {
      channelId: channel.id,
      ownerType: channel.ownerType,
      accountId: channel.accountId,
      barberiaId: channel.barberiaId,
      businessAccountId: channel.wabaId,
      phoneNumberId: channel.phoneNumberId,
      displayPhoneNumber: channel.displayPhoneNumber,
      verifiedName: channel.verifiedName,
      status: channel.status,
      hasChannelSecret: maskedChannel.hasStoredAccessToken,
      previousChannelId: previousChannel?.id ?? null,
      previousChannelStatus: previousChannel?.status ?? null,
    },
  });

  return {
    channel: maskedChannel,
  };
}

export async function getOwnerWhatsAppChannelStatus(input: {
  accountId: string;
  barberiaId: string;
}) {
  const activeChannel = await getActiveTenantAccountWhatsAppChannel(input);
  const latestChannel = await getLatestTenantAccountWhatsAppChannel(input);
  const currentChannel = activeChannel ?? (latestChannel && latestChannel.status !== 'DESCONECTADO'
    ? latestChannel
    : null);
  const latestDisconnectedChannel = latestChannel && latestChannel.status === 'DESCONECTADO'
    ? latestChannel
    : null;
  const primaryChannel = currentChannel ?? latestDisconnectedChannel ?? latestChannel ?? null;
  const secretEnvironment = primaryChannel?.id
    ? buildWhatsAppChannelSecretEnvironment(primaryChannel.id)
    : null;
  const maskedSecret = secretEnvironment
    ? await secretService.getMaskedSecret(whatsappSecretKeys.accessToken, secretEnvironment).catch(() => null)
    : null;

  return {
    provider: 'META_CLOUD' as const,
    ownerType: 'ACCOUNT' as const,
    useCase: 'TENANT_BOOKING' as const,
    channel: currentChannel ? await toMaskedWhatsAppChannel(currentChannel) : null,
    activeChannelFound: Boolean(activeChannel),
    activeChannel: activeChannel ? await toMaskedWhatsAppChannel(activeChannel) : null,
    latestDisconnectedChannel: latestDisconnectedChannel ? await toMaskedWhatsAppChannel(latestDisconnectedChannel) : null,
    diagnostic: {
      activeChannelFound: Boolean(activeChannel),
      activeChannelId: activeChannel?.id ?? null,
      ownerType: primaryChannel?.ownerType ?? 'ACCOUNT',
      accountId: input.accountId,
      barberiaId: input.barberiaId,
      phoneNumberId: primaryChannel?.phoneNumberId ?? null,
      businessAccountId: primaryChannel?.wabaId ?? null,
      displayPhoneNumber: primaryChannel?.displayPhoneNumber ?? null,
      verifiedName: primaryChannel?.verifiedName ?? null,
      status: currentChannel?.status ?? 'NO_CONECTADO',
      hasChannelSecret: Boolean(maskedSecret),
      channelSecretLastFour: maskedSecret?.lastFour ?? null,
      webhookSubscriptionStatus: currentChannel?.webhookSubscribedAt ? 'SUBSCRIBED' : 'NOT_SUBSCRIBED',
      lastError: primaryChannel?.lastError ?? null,
      disconnectedAt: latestDisconnectedChannel?.disconnectedAt ?? null,
      replacedByChannelId: (() => {
        const metadata = latestDisconnectedChannel?.metadataJson;
        if (!metadata || typeof metadata !== 'object' || Array.isArray(metadata)) {
          return null;
        }

        const replacement = (metadata as Record<string, unknown>).replacement;
        if (!replacement || typeof replacement !== 'object' || Array.isArray(replacement)) {
          return null;
        }

        return typeof (replacement as Record<string, unknown>).replacedByChannelId === 'string'
          ? (replacement as Record<string, unknown>).replacedByChannelId as string
          : null;
      })(),
    },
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