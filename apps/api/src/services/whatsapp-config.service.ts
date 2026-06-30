import crypto from 'node:crypto';
import { env } from '../lib/env';
import { buildWhatsAppGraphApiUrl } from '../lib/whatsapp-graph-api';
import { normalizePhone } from '../lib/phone';
import { prisma } from '../lib/prisma';
import { secretService } from './secret.service';
import { systemSettingsService } from './system-settings.service';

export type WhatsAppConfigSource = 'database' | 'environment_fallback' | 'missing';
export type WhatsAppWarningCode = 'ENVIRONMENT_FALLBACK' | 'DATABASE_INVALID';
export type WhatsAppErrorCode = 'MISSING_CONFIGURATION' | 'DATABASE_INVALID' | 'ENV_IMPORT_BLOCKED' | 'ENV_IMPORT_INVALID' | 'MISSING_ENCRYPTION_KEY';
export type ProfessionalInvitationDefaultChannelMode = 'EMAIL' | 'WHATSAPP' | 'EMAIL_WHATSAPP';

type WhatsAppSnapshot = {
  provider: string | null;
  enabled: boolean | null;
  professionalInvitationsWhatsAppEnabled: boolean | null;
  professionalInvitationsEmailEnabled: boolean | null;
  professionalInvitationsDefaultChannelMode: ProfessionalInvitationDefaultChannelMode | null;
  phoneNumberId: string | null;
  businessAccountId: string | null;
  accessToken: string | null;
  verifyToken: string | null;
  appSecret: string | null;
  webhookUrl: string | null;
  lastError: string | null;
  hasAnyValue: boolean;
  masked: {
    accessToken: string | null;
    verifyToken: string | null;
    appSecret: string | null;
  };
};

type ResolvedWhatsAppConfig = {
  source: WhatsAppConfigSource;
  operational: boolean;
  provider: string | null;
  enabled: boolean;
  capabilities: {
    professionalInvitations: {
      whatsappEnabled: boolean;
      emailEnabled: boolean;
      defaultChannelMode: ProfessionalInvitationDefaultChannelMode;
    };
  };
  phoneNumberId: string | null;
  businessAccountId: string | null;
  accessToken: string | null;
  verifyToken: string | null;
  appSecret: string | null;
  webhookUrl: string | null;
  lastError: string | null;
  databaseConfigured: boolean;
  environmentFallbackAvailable: boolean;
  warningCode: WhatsAppWarningCode | null;
  warningMessage: string | null;
  errorCode: WhatsAppErrorCode | null;
  errorMessage: string | null;
  masked: WhatsAppSnapshot['masked'];
  sources: Record<string, WhatsAppConfigSource>;
};

type SafeWhatsAppRuntimeDiagnostics = {
  configSource: 'DB' | 'ENV' | 'MISSING';
  appSecret: 'set' | 'missing';
  verifyToken: 'set' | 'missing';
  webhookUrl: string | null;
};

const ENV_FALLBACK_WARNING = 'WhatsApp está operando con variables de entorno. Se recomienda importarlas a la configuración segura cifrada en DB.';
const ENV_FALLBACK_TOOLTIP = 'La configuración activa de WhatsApp proviene del entorno porque todavía no existe una versión segura persistida en DB.';
const MISSING_CONFIGURATION_ERROR = 'WhatsApp Cloud API no está configurado. Cargá los datos desde Superadmin o importalos desde .env.';
const DATABASE_INVALID_ERROR = 'La configuración de WhatsApp en DB está incompleta o contiene valores inválidos.';

const secretKeys = {
  accessToken: 'whatsapp.access_token',
  verifyToken: 'whatsapp.verify_token',
  appSecret: 'whatsapp.app_secret',
} as const;

const settingKeys = {
  provider: 'whatsapp.provider',
  enabled: 'whatsapp.enabled',
  professionalInvitationsWhatsAppEnabled: 'whatsapp.capabilities.professional_invitations.whatsapp_enabled',
  professionalInvitationsEmailEnabled: 'whatsapp.capabilities.professional_invitations.email_enabled',
  professionalInvitationsDefaultChannelMode: 'whatsapp.capabilities.professional_invitations.default_channel_mode',
  phoneNumberId: 'whatsapp.phone_number_id',
  businessAccountId: 'whatsapp.business_account_id',
  webhookUrl: 'whatsapp.webhook_url',
  lastError: 'whatsapp.last_error',
} as const;

function normalizeOptionalValue(value?: string | null) {
  const normalized = value?.trim();
  return normalized ? normalized : null;
}

function parseOptionalBoolean(value?: string | boolean | null) {
  if (value === null || value === undefined || value === '') {
    return null;
  }

  if (typeof value === 'boolean') {
    return value;
  }

  return value === 'true';
}

function parseDefaultChannelMode(value?: string | null): ProfessionalInvitationDefaultChannelMode | null {
  if (!value) {
    return null;
  }

  if (value === 'EMAIL' || value === 'WHATSAPP' || value === 'EMAIL_WHATSAPP') {
    return value;
  }

  return null;
}

function buildSourceMap(source: WhatsAppConfigSource) {
  return {
    provider: source,
    enabled: source,
    professionalInvitationsWhatsAppEnabled: source,
    professionalInvitationsEmailEnabled: source,
    professionalInvitationsDefaultChannelMode: source,
    phoneNumberId: source,
    businessAccountId: source,
    accessToken: source,
    verifyToken: source,
    appSecret: source,
    webhookUrl: source,
    lastError: source,
  };
}

function toSafeConfigSource(source: WhatsAppConfigSource): SafeWhatsAppRuntimeDiagnostics['configSource'] {
  if (source === 'database') {
    return 'DB';
  }

  if (source === 'environment_fallback') {
    return 'ENV';
  }

  return 'MISSING';
}

function buildSafeRuntimeDiagnostics(config: Pick<ResolvedWhatsAppConfig, 'source' | 'appSecret' | 'verifyToken' | 'webhookUrl'>): SafeWhatsAppRuntimeDiagnostics {
  return {
    configSource: toSafeConfigSource(config.source),
    appSecret: config.appSecret ? 'set' : 'missing',
    verifyToken: config.verifyToken ? 'set' : 'missing',
    webhookUrl: config.webhookUrl,
  };
}

function validateSnapshot(snapshot: WhatsAppSnapshot) {
  const missingFields = [
    ['provider', snapshot.provider],
    ['enabled', snapshot.enabled],
    ['phoneNumberId', snapshot.phoneNumberId],
    ['businessAccountId', snapshot.businessAccountId],
    ['accessToken', snapshot.accessToken],
    ['verifyToken', snapshot.verifyToken],
    ['appSecret', snapshot.appSecret],
    ['webhookUrl', snapshot.webhookUrl],
  ].flatMap(([key, value]) => (value === null || value === '' ? [key] : []));

  const invalidProvider = snapshot.provider !== null && snapshot.provider !== 'META_CLOUD';
  const invalidWebhookUrl = snapshot.webhookUrl !== null && !/^https:\/\//.test(snapshot.webhookUrl);

  return {
    operational: missingFields.length === 0 && !invalidProvider && !invalidWebhookUrl,
    missingFields,
    invalidProvider,
    invalidWebhookUrl,
  };
}

function buildEnvironmentSnapshot(): WhatsAppSnapshot {
  return {
    provider: normalizeOptionalValue(env.WHATSAPP_PROVIDER),
    enabled: typeof env.WHATSAPP_ENABLED === 'boolean' ? env.WHATSAPP_ENABLED : null,
    professionalInvitationsWhatsAppEnabled: true,
    professionalInvitationsEmailEnabled: true,
    professionalInvitationsDefaultChannelMode: 'EMAIL_WHATSAPP',
    phoneNumberId: normalizeOptionalValue(env.WHATSAPP_PHONE_NUMBER_ID),
    businessAccountId: normalizeOptionalValue(env.WHATSAPP_BUSINESS_ACCOUNT_ID),
    accessToken: normalizeOptionalValue(env.WHATSAPP_ACCESS_TOKEN),
    verifyToken: normalizeOptionalValue(env.WHATSAPP_VERIFY_TOKEN),
    appSecret: normalizeOptionalValue(env.WHATSAPP_APP_SECRET),
    webhookUrl: normalizeOptionalValue(env.WHATSAPP_WEBHOOK_URL),
    lastError: null,
    hasAnyValue: [
      env.WHATSAPP_PROVIDER,
      env.WHATSAPP_PHONE_NUMBER_ID,
      env.WHATSAPP_BUSINESS_ACCOUNT_ID,
      env.WHATSAPP_ACCESS_TOKEN,
      env.WHATSAPP_VERIFY_TOKEN,
      env.WHATSAPP_APP_SECRET,
      env.WHATSAPP_WEBHOOK_URL,
    ].some((value) => typeof value === 'string' && value.trim() !== ''),
    masked: {
      accessToken: secretService.maskSecretValue(env.WHATSAPP_ACCESS_TOKEN ?? null),
      verifyToken: secretService.maskSecretValue(env.WHATSAPP_VERIFY_TOKEN ?? null),
      appSecret: secretService.maskSecretValue(env.WHATSAPP_APP_SECRET ?? null),
    },
  };
}

async function buildDatabaseSnapshot(): Promise<WhatsAppSnapshot> {
  const [provider, enabled, professionalInvitationsWhatsAppEnabled, professionalInvitationsEmailEnabled, professionalInvitationsDefaultChannelMode, phoneNumberId, businessAccountId, webhookUrl, lastError, accessToken, verifyToken, appSecret, accessTokenMasked, verifyTokenMasked, appSecretMasked] = await Promise.all([
    systemSettingsService.getSetting(settingKeys.provider, 'global'),
    systemSettingsService.getSetting(settingKeys.enabled, 'global'),
    systemSettingsService.getSetting(settingKeys.professionalInvitationsWhatsAppEnabled, 'global'),
    systemSettingsService.getSetting(settingKeys.professionalInvitationsEmailEnabled, 'global'),
    systemSettingsService.getSetting(settingKeys.professionalInvitationsDefaultChannelMode, 'global'),
    systemSettingsService.getSetting(settingKeys.phoneNumberId, 'global'),
    systemSettingsService.getSetting(settingKeys.businessAccountId, 'global'),
    systemSettingsService.getSetting(settingKeys.webhookUrl, 'global'),
    systemSettingsService.getSetting(settingKeys.lastError, 'global'),
    secretService.getSecret(secretKeys.accessToken, 'global').catch(() => null),
    secretService.getSecret(secretKeys.verifyToken, 'global').catch(() => null),
    secretService.getSecret(secretKeys.appSecret, 'global').catch(() => null),
    secretService.getMaskedSecret(secretKeys.accessToken, 'global'),
    secretService.getMaskedSecret(secretKeys.verifyToken, 'global'),
    secretService.getMaskedSecret(secretKeys.appSecret, 'global'),
  ]);

  return {
    provider: normalizeOptionalValue(provider?.value ?? null),
    enabled: parseOptionalBoolean(enabled?.value ?? null),
    professionalInvitationsWhatsAppEnabled: parseOptionalBoolean(professionalInvitationsWhatsAppEnabled?.value ?? null) ?? true,
    professionalInvitationsEmailEnabled: parseOptionalBoolean(professionalInvitationsEmailEnabled?.value ?? null) ?? true,
    professionalInvitationsDefaultChannelMode: parseDefaultChannelMode(professionalInvitationsDefaultChannelMode?.value ?? null) ?? 'EMAIL_WHATSAPP',
    phoneNumberId: normalizeOptionalValue(phoneNumberId?.value ?? null),
    businessAccountId: normalizeOptionalValue(businessAccountId?.value ?? null),
    accessToken: normalizeOptionalValue(accessToken),
    verifyToken: normalizeOptionalValue(verifyToken),
    appSecret: normalizeOptionalValue(appSecret),
    webhookUrl: normalizeOptionalValue(webhookUrl?.value ?? null),
    lastError: normalizeOptionalValue(lastError?.value ?? null),
    hasAnyValue: [provider?.value, enabled?.value, professionalInvitationsWhatsAppEnabled?.value, professionalInvitationsEmailEnabled?.value, professionalInvitationsDefaultChannelMode?.value, phoneNumberId?.value, businessAccountId?.value, webhookUrl?.value, accessToken, verifyToken, appSecret].some((value) => Boolean(normalizeOptionalValue(value == null ? null : String(value)))),
    masked: {
      accessToken: accessTokenMasked?.maskedValue ?? null,
      verifyToken: verifyTokenMasked?.maskedValue ?? null,
      appSecret: appSecretMasked?.maskedValue ?? null,
    },
  };
}

function resolveConfigFromSnapshots(input: { database: WhatsAppSnapshot; environment: WhatsAppSnapshot }): ResolvedWhatsAppConfig {
  const databaseValidation = validateSnapshot(input.database);
  const environmentValidation = validateSnapshot(input.environment);

  if (input.database.hasAnyValue) {
    return {
      source: 'database',
      operational: databaseValidation.operational,
      provider: input.database.provider,
      enabled: input.database.enabled ?? false,
      capabilities: {
        professionalInvitations: {
          whatsappEnabled: input.database.professionalInvitationsWhatsAppEnabled ?? true,
          emailEnabled: input.database.professionalInvitationsEmailEnabled ?? true,
          defaultChannelMode: input.database.professionalInvitationsDefaultChannelMode ?? 'EMAIL_WHATSAPP',
        },
      },
      phoneNumberId: input.database.phoneNumberId,
      businessAccountId: input.database.businessAccountId,
      accessToken: input.database.accessToken,
      verifyToken: input.database.verifyToken,
      appSecret: input.database.appSecret,
      webhookUrl: input.database.webhookUrl,
      lastError: input.database.lastError,
      databaseConfigured: true,
      environmentFallbackAvailable: environmentValidation.operational,
      warningCode: databaseValidation.operational ? null : 'DATABASE_INVALID',
      warningMessage: databaseValidation.operational ? null : DATABASE_INVALID_ERROR,
      errorCode: databaseValidation.operational ? null : 'DATABASE_INVALID',
      errorMessage: databaseValidation.operational ? null : DATABASE_INVALID_ERROR,
      masked: input.database.masked,
      sources: buildSourceMap('database'),
    };
  }

  if (environmentValidation.operational) {
    return {
      source: 'environment_fallback',
      operational: true,
      provider: input.environment.provider,
      enabled: input.environment.enabled ?? false,
      capabilities: {
        professionalInvitations: {
          whatsappEnabled: input.environment.professionalInvitationsWhatsAppEnabled ?? true,
          emailEnabled: input.environment.professionalInvitationsEmailEnabled ?? true,
          defaultChannelMode: input.environment.professionalInvitationsDefaultChannelMode ?? 'EMAIL_WHATSAPP',
        },
      },
      phoneNumberId: input.environment.phoneNumberId,
      businessAccountId: input.environment.businessAccountId,
      accessToken: input.environment.accessToken,
      verifyToken: input.environment.verifyToken,
      appSecret: input.environment.appSecret,
      webhookUrl: input.environment.webhookUrl,
      lastError: input.environment.lastError,
      databaseConfigured: false,
      environmentFallbackAvailable: true,
      warningCode: 'ENVIRONMENT_FALLBACK',
      warningMessage: ENV_FALLBACK_WARNING,
      errorCode: null,
      errorMessage: null,
      masked: input.environment.masked,
      sources: buildSourceMap('environment_fallback'),
    };
  }

  return {
    source: 'missing',
    operational: false,
    provider: null,
    enabled: false,
    capabilities: {
      professionalInvitations: {
        whatsappEnabled: true,
        emailEnabled: true,
          defaultChannelMode: 'EMAIL_WHATSAPP',
      },
    },
    phoneNumberId: null,
    businessAccountId: null,
    accessToken: null,
    verifyToken: null,
    appSecret: null,
    webhookUrl: null,
    lastError: input.database.lastError,
    databaseConfigured: false,
    environmentFallbackAvailable: false,
    warningCode: null,
    warningMessage: null,
    errorCode: 'MISSING_CONFIGURATION',
    errorMessage: MISSING_CONFIGURATION_ERROR,
    masked: {
      accessToken: null,
      verifyToken: null,
      appSecret: null,
    },
    sources: buildSourceMap('missing'),
  };
}

export async function resolveWhatsAppRuntimeConfig() {
  const [database, environment] = await Promise.all([
    buildDatabaseSnapshot(),
    Promise.resolve(buildEnvironmentSnapshot()),
  ]);

  return resolveConfigFromSnapshots({ database, environment });
}

export async function getMaskedWhatsAppRuntimeConfig() {
  const config = await resolveWhatsAppRuntimeConfig();

  return {
    source: config.source,
    sourceLabel: config.source === 'database' ? 'DB_ENCRYPTED' : config.source === 'environment_fallback' ? 'ENVIRONMENT_FALLBACK' : 'MISSING',
    operational: config.operational,
    provider: config.provider,
    enabled: config.enabled,
    capabilities: config.capabilities,
    phoneNumberId: config.phoneNumberId,
    businessAccountId: config.businessAccountId,
    webhookUrl: config.webhookUrl,
    lastError: config.lastError,
    databaseConfigured: config.databaseConfigured,
    environmentFallbackAvailable: config.environmentFallbackAvailable,
    warningCode: config.warningCode,
    warningMessage: config.warningMessage,
    warningHint: config.source === 'environment_fallback' ? ENV_FALLBACK_TOOLTIP : null,
    errorCode: config.errorCode,
    errorMessage: config.errorMessage,
    diagnostics: buildSafeRuntimeDiagnostics(config),
    sources: config.sources,
    secrets: {
      accessToken: { maskedValue: config.masked.accessToken, lastFour: config.accessToken?.slice(-4) ?? null },
      verifyToken: { maskedValue: config.masked.verifyToken, lastFour: config.verifyToken?.slice(-4) ?? null },
      appSecret: { maskedValue: config.masked.appSecret, lastFour: config.appSecret?.slice(-4) ?? null },
    },
  };
}

export function validateWhatsAppEnvImportCandidate() {
  const candidate = buildEnvironmentSnapshot();
  const validation = validateSnapshot(candidate);

  if (!env.SYSTEM_SECRET_ENCRYPTION_KEY) {
    return {
      ok: false as const,
      errorCode: 'MISSING_ENCRYPTION_KEY' as const,
      errorMessage: 'SYSTEM_SECRET_ENCRYPTION_KEY no está configurada. No se puede importar WhatsApp a DB cifrada.',
      candidate,
    };
  }

  if (!candidate.hasAnyValue || !validation.operational) {
    return {
      ok: false as const,
      errorCode: 'ENV_IMPORT_INVALID' as const,
      errorMessage: 'Las variables WHATSAPP_* del entorno están incompletas o contienen valores inválidos.',
      candidate,
    };
  }

  return { ok: true as const, candidate };
}

export async function importWhatsAppConfigFromEnv(input?: { replaceExisting?: boolean; updatedByUserId?: string | null }) {
  const validation = validateWhatsAppEnvImportCandidate();
  if (!validation.ok) {
    const error = new Error(validation.errorMessage);
    error.name = validation.errorCode;
    throw error;
  }

  const current = await resolveWhatsAppRuntimeConfig();
  if (current.databaseConfigured && !input?.replaceExisting) {
    const error = new Error('Ya existe una configuración WhatsApp activa en DB. Confirmá el reemplazo explícito para sobrescribirla con valores desde .env.');
    error.name = 'ENV_IMPORT_BLOCKED';
    throw error;
  }

  const actorUserId = input?.updatedByUserId ?? null;
  if (input?.replaceExisting) {
    await Promise.all([
      ...Object.values(secretKeys).map((key) => secretService.deleteSecret(key, 'global', actorUserId)),
      ...Object.values(settingKeys)
        .filter((key) => key !== settingKeys.lastError)
        .map((key) => systemSettingsService.deleteSetting(key, 'global', actorUserId)),
    ]);
  }

  const candidate = validation.candidate;
  const settingValues = [
    [settingKeys.provider, candidate.provider],
    [settingKeys.enabled, candidate.enabled === null ? null : String(candidate.enabled)],
    [settingKeys.professionalInvitationsWhatsAppEnabled, String(candidate.professionalInvitationsWhatsAppEnabled ?? true)],
    [settingKeys.professionalInvitationsEmailEnabled, String(candidate.professionalInvitationsEmailEnabled ?? true)],
    [settingKeys.professionalInvitationsDefaultChannelMode, candidate.professionalInvitationsDefaultChannelMode ?? 'EMAIL_WHATSAPP'],
    [settingKeys.phoneNumberId, candidate.phoneNumberId],
    [settingKeys.businessAccountId, candidate.businessAccountId],
    [settingKeys.webhookUrl, candidate.webhookUrl],
  ] as const;

  for (const [key, value] of settingValues) {
    if (value === null) {
      continue;
    }

    await systemSettingsService.setSetting({
      key,
      value,
      category: 'communications',
      environment: 'global',
      updatedByUserId: actorUserId,
      metadataJson: { importedFrom: '.env' },
    });
  }

  const secretValues = [
    [secretKeys.accessToken, candidate.accessToken],
    [secretKeys.verifyToken, candidate.verifyToken],
    [secretKeys.appSecret, candidate.appSecret],
  ] as const;

  for (const [key, value] of secretValues) {
    if (!value) {
      continue;
    }

    await secretService.setSecret({
      key,
      value,
      category: 'communications',
      environment: 'global',
      updatedByUserId: actorUserId,
      metadataJson: { importedFrom: '.env' },
    });
  }

  await prisma.technicalAuditLog.create({
    data: {
      actorUserId,
      action: input?.replaceExisting ? 'WHATSAPP_ENV_IMPORTED_WITH_REPLACE' : 'WHATSAPP_ENV_IMPORTED',
      entityType: 'WhatsAppConfig',
      entityId: 'global',
      metadataJson: { source: '.env' },
    },
  });

  return getMaskedWhatsAppRuntimeConfig();
}

export async function storeWhatsAppLastError(message: string, updatedByUserId?: string | null) {
  await systemSettingsService.setSetting({
    key: settingKeys.lastError,
    value: message,
    category: 'communications',
    environment: 'global',
    updatedByUserId,
  });
}

export function resolveProfessionalInvitationDefaultChannels(mode: ProfessionalInvitationDefaultChannelMode) {
  switch (mode) {
    case 'EMAIL':
      return ['EMAIL'] as const;
    case 'WHATSAPP':
      return ['WHATSAPP'] as const;
    default:
      return ['EMAIL', 'WHATSAPP'] as const;
  }
}

function resolveOutboundRecipientAliases() {
  const raw = env.WHATSAPP_OUTBOUND_RECIPIENT_ALIASES?.trim();
  if (!raw) {
    return {} as Record<string, string>;
  }

  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return {} as Record<string, string>;
    }

    return Object.fromEntries(
      Object.entries(parsed)
        .flatMap(([source, target]) => {
          const normalizedSource = normalizePhone(source);
          const normalizedTarget = typeof target === 'string' ? normalizePhone(target) : null;
          return normalizedSource && normalizedTarget ? [[normalizedSource, normalizedTarget]] : [];
        }),
    );
  } catch {
    return {} as Record<string, string>;
  }
}

function resolveOutboundRecipient(to: string) {
  const normalized = normalizePhone(to);
  if (!normalized) {
    return to;
  }

  return resolveOutboundRecipientAliases()[normalized] ?? to;
}

async function parseMetaError(response: Response) {
  const rawBody = await response.text();
  const fallbackMessage = rawBody || response.statusText || 'Unknown Meta Cloud API error';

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
      message: parsed.error?.message ?? fallbackMessage,
      details: parsed.error?.error_data?.details ?? null,
    };
  } catch {
    return {
      status: response.status,
      code: null,
      message: fallbackMessage,
      details: null,
    };
  }
}

function formatMetaError(error: { status: number; code: string | number | null; message: string; details: string | null }) {
  const headline = error.code === null
    ? `WhatsApp Cloud API request failed with status ${error.status}`
    : `WhatsApp Cloud API request failed with status ${error.status} (code ${error.code})`;
  const detailLine = error.details && error.details !== error.message ? ` Details: ${error.details}` : '';
  return `${headline}: ${error.message}${detailLine}`;
}

export async function validateWhatsAppConnection() {
  const config = await resolveWhatsAppRuntimeConfig();
  if (!config.operational || !config.phoneNumberId || !config.accessToken) {
    const error = new Error(config.errorMessage ?? 'WhatsApp no está configurado.');
    error.name = config.errorCode ?? 'MISSING_CONFIGURATION';
    throw error;
  }

  const response = await fetch(buildWhatsAppGraphApiUrl(`${encodeURIComponent(config.phoneNumberId)}?fields=display_phone_number,verified_name,quality_rating,name_status,platform_type`), {
    headers: {
      Authorization: `Bearer ${config.accessToken}`,
    },
  });

  if (!response.ok) {
    const metaError = await parseMetaError(response);
    console.error('[whatsapp-config] Meta Cloud API error', {
      context: 'validateWhatsAppConnection',
      status: metaError.status,
      code: metaError.code,
      message: metaError.message,
      details: metaError.details,
    });
    throw new Error(formatMetaError(metaError));
  }

  const body = await response.json() as {
    display_phone_number?: string | null;
    verified_name?: string | null;
    quality_rating?: string | null;
    name_status?: string | null;
    platform_type?: string | null;
  };

  return {
    source: config.source,
    warningMessage: config.warningMessage,
    account: {
      displayPhoneNumber: body.display_phone_number ?? null,
      verifiedName: body.verified_name ?? null,
      qualityRating: body.quality_rating ?? null,
      nameStatus: body.name_status ?? null,
      platformType: body.platform_type ?? null,
    },
  };
}

export async function sendWhatsAppTestMessage(input: { to: string; message: string }) {
  const config = await resolveWhatsAppRuntimeConfig();
  if (!config.operational || !config.phoneNumberId || !config.accessToken) {
    const error = new Error(config.errorMessage ?? 'WhatsApp no está configurado.');
    error.name = config.errorCode ?? 'MISSING_CONFIGURATION';
    throw error;
  }

  if (!config.enabled) {
    const error = new Error('WhatsApp está configurado pero deshabilitado. No se envían mensajes reales mientras WHATSAPP_ENABLED=false.');
    error.name = 'WHATSAPP_DISABLED';
    throw error;
  }

  const outboundRecipient = resolveOutboundRecipient(input.to);

  const response = await fetch(buildWhatsAppGraphApiUrl(`${encodeURIComponent(config.phoneNumberId)}/messages`), {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${config.accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      messaging_product: 'whatsapp',
      recipient_type: 'individual',
      to: outboundRecipient,
      type: 'text',
      text: {
        preview_url: false,
        body: input.message,
      },
    }),
  });

  if (!response.ok) {
    const metaError = await parseMetaError(response);
    console.error('[whatsapp-config] Meta Cloud API error', {
      context: 'sendWhatsAppTestMessage',
      requestedRecipient: input.to,
      outboundRecipient,
      status: metaError.status,
      code: metaError.code,
      message: metaError.message,
      details: metaError.details,
    });
    throw new Error(formatMetaError(metaError));
  }

  const body = await response.json() as {
    messages?: Array<{ id?: string | null }>;
    contacts?: Array<{ wa_id?: string | null }>;
  };

  return {
    sent: true,
    enabled: config.enabled,
    provider: config.provider,
    messageId: body.messages?.[0]?.id ?? null,
    waId: body.contacts?.[0]?.wa_id ?? null,
  };
}

export async function getWhatsAppOperationalStatus() {
  const config = await resolveWhatsAppRuntimeConfig();
  return {
    available: config.operational,
    enabled: config.enabled,
    source: config.source,
    errorMessage: config.errorMessage,
    warningMessage: config.warningMessage,
  };
}

export function verifyWhatsAppWebhookSignature(input: { appSecret: string; rawBody: string; signatureHeader?: string | null }) {
  if (!input.signatureHeader) {
    return false;
  }

  const expected = `sha256=${crypto.createHmac('sha256', input.appSecret).update(input.rawBody).digest('hex')}`;
  const actual = input.signatureHeader.trim();
  const expectedBuffer = Buffer.from(expected);
  const actualBuffer = Buffer.from(actual);

  return expectedBuffer.length === actualBuffer.length && crypto.timingSafeEqual(expectedBuffer, actualBuffer);
}

export { ENV_FALLBACK_TOOLTIP as WHATSAPP_ENV_FALLBACK_TOOLTIP, ENV_FALLBACK_WARNING as WHATSAPP_ENV_FALLBACK_WARNING, secretKeys as whatsappSecretKeys, settingKeys as whatsappSettingKeys };