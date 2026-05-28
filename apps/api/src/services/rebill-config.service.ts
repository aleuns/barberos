import { env } from '../lib/env';
import { secretService } from './secret.service';
import { systemSettingsService } from './system-settings.service';

export type RebillConfigSource = 'database' | 'environment_fallback' | 'missing';
export type RebillWarningCode = 'ENVIRONMENT_FALLBACK' | 'DATABASE_INVALID';
export type RebillErrorCode = 'MISSING_CONFIGURATION' | 'DATABASE_INVALID' | 'ENV_IMPORT_BLOCKED' | 'ENV_IMPORT_INVALID' | 'MISSING_ENCRYPTION_KEY';

type RebillEnvironment = 'sandbox' | 'production';

type RebillSnapshot = {
  enabled: boolean;
  environment: RebillEnvironment;
  apiBaseUrl: string | null;
  checkoutBaseUrl: string | null;
  secretKey: string | null;
  publicKey: string | null;
  webhookSecret: string | null;
  webhookUrl: string | null;
  allowPlanSync: boolean;
  lastError: string | null;
  hasAnyValue: boolean;
  masked: {
    secretKey: string | null;
    publicKey: string | null;
    webhookSecret: string | null;
  };
};

type ResolvedRebillConfig = {
  source: RebillConfigSource;
  operational: boolean;
  enabled: boolean;
  environment: RebillEnvironment;
  apiBaseUrl: string | null;
  checkoutBaseUrl: string | null;
  secretKey: string | null;
  publicKey: string | null;
  webhookSecret: string | null;
  webhookUrl: string | null;
  allowPlanSync: boolean;
  lastError: string | null;
  databaseConfigured: boolean;
  environmentFallbackAvailable: boolean;
  warningCode: RebillWarningCode | null;
  warningMessage: string | null;
  warningHint: string | null;
  errorCode: RebillErrorCode | null;
  errorMessage: string | null;
  masked: RebillSnapshot['masked'];
  sources: Record<string, RebillConfigSource>;
};

const ENV_FALLBACK_WARNING = 'Rebill está operando con variables de entorno. Se recomienda importarlas a la configuración segura cifrada en DB.';
const ENV_FALLBACK_TOOLTIP = 'Mientras no exista configuración cifrada en DB, Rebill toma sus credenciales desde variables de entorno. Importarlas desde este panel centraliza la operación y evita cambios manuales en el servidor.';
const MISSING_CONFIGURATION_ERROR = 'Rebill no está configurado. Cargá las credenciales y URLs desde este panel o definí variables de entorno válidas para importarlas.';
const DATABASE_INVALID_ERROR = 'Rebill tiene una configuración activa en DB pero está incompleta o contiene placeholders. Corregila antes de usar el gateway.';

const secretKeys = {
  secretKey: 'rebill.secret_key',
  publicKey: 'rebill.public_key',
  webhookSecret: 'rebill.webhook_secret',
} as const;

const settingKeys = {
  enabled: 'rebill.enabled',
  env: 'rebill.env',
  apiBaseUrl: 'rebill.api_base_url',
  checkoutBaseUrl: 'rebill.checkout_base_url',
  webhookUrl: 'rebill.webhook_url',
  allowPlanSync: 'rebill.allow_plan_sync',
  lastError: 'rebill.last_error',
} as const;

function normalizeUrlValue(value?: string | null) {
  const normalized = value?.trim();
  return normalized ? normalized.replace(/\/+$/, '') : null;
}

function isValidRebillApiBaseUrl(value?: string | null) {
  if (!value) {
    return false;
  }

  try {
    const parsed = new URL(value);
    return parsed.protocol === 'https:' && parsed.hostname !== 'pay.rebill.com';
  } catch {
    return false;
  }
}

function isValidRebillCheckoutBaseUrl(value?: string | null) {
  if (!value) {
    return false;
  }

  try {
    const parsed = new URL(value);
    return parsed.protocol === 'https:' && parsed.hostname === 'pay.rebill.com' && parsed.pathname.length > 1;
  } catch {
    return false;
  }
}

function normalizeEnvironment(value?: string | null): RebillEnvironment {
  return value === 'production' ? 'production' : 'sandbox';
}

function normalizeOptionalValue(value?: string | null) {
  const normalized = value?.trim();
  return normalized ? normalized : null;
}

function normalizeBooleanString(value?: string | null, fallback = false) {
  if (value == null) {
    return fallback;
  }

  return value === 'true';
}

function parseJsonObjectSafe(raw: string) {
  if (!raw) {
    return {} as Record<string, unknown>;
  }

  try {
    const parsed = JSON.parse(raw) as unknown;
    return parsed && typeof parsed === 'object' ? parsed as Record<string, unknown> : {} as Record<string, unknown>;
  } catch {
    return {} as Record<string, unknown>;
  }
}

function isPlaceholderToken(value: string) {
  const normalized = value.trim().toLowerCase();

  return [
    'change-me',
    'placeholder',
    'example.com',
    'your_',
    'your-',
    'tu-',
    'tu_',
    '<',
  ].some((token) => normalized.includes(token));
}

function isPlaceholderForKey(key: string, value?: string | null) {
  if (!value) {
    return false;
  }

  if (key === 'webhookUrl') {
    return value.includes('example.com') || value.includes('tu-api-publica');
  }

  return isPlaceholderToken(value);
}

export function containsRebillPlaceholderValue(key: string, value?: string | null) {
  return isPlaceholderForKey(key, value);
}

function validateSnapshot(snapshot: RebillSnapshot) {
  const missingFields = snapshot.enabled
    ? [
        ['secretKey', snapshot.secretKey],
        ['publicKey', snapshot.publicKey],
        ['webhookUrl', snapshot.webhookUrl],
      ].filter(([, value]) => !normalizeOptionalValue(value)).map(([key]) => key)
    : [];

  const placeholderFields = [
    ['secretKey', snapshot.secretKey],
    ['publicKey', snapshot.publicKey],
    ['webhookSecret', snapshot.webhookSecret],
    ['webhookUrl', snapshot.webhookUrl],
  ] as const;

  const invalidPlaceholderFields = placeholderFields
    .filter(([key, value]) => isPlaceholderForKey(key, value))
    .map(([key]) => key);

  return {
    operational: snapshot.enabled && missingFields.length === 0 && invalidPlaceholderFields.length === 0,
    missingFields,
    placeholderFields: invalidPlaceholderFields,
  };
}

function buildSourceMap(source: RebillConfigSource) {
  return {
    enabled: source,
    environment: source,
    apiBaseUrl: source,
    checkoutBaseUrl: source,
    secretKey: source,
    publicKey: source,
    webhookSecret: source,
    webhookUrl: source,
    allowPlanSync: source,
    lastError: source,
  };
}

async function getDatabaseSnapshot(): Promise<RebillSnapshot> {
  const environment = normalizeEnvironment((await systemSettingsService.getSetting(settingKeys.env))?.value ?? env.REBILL_ENV);
  const [enabledSetting, apiBaseUrlSetting, checkoutBaseUrlSetting, webhookUrlSetting, allowPlanSyncSetting, lastErrorSetting, secretKey, publicKey, webhookSecret] = await Promise.all([
    systemSettingsService.getSetting(settingKeys.enabled),
    systemSettingsService.getSetting(settingKeys.apiBaseUrl, environment),
    systemSettingsService.getSetting(settingKeys.checkoutBaseUrl, environment),
    systemSettingsService.getSetting(settingKeys.webhookUrl, environment),
    systemSettingsService.getSetting(settingKeys.allowPlanSync),
    systemSettingsService.getSetting(settingKeys.lastError, environment),
    secretService.getSecret(secretKeys.secretKey, environment),
    secretService.getSecret(secretKeys.publicKey, environment),
    secretService.getSecret(secretKeys.webhookSecret, environment),
  ]);

  return {
    enabled: normalizeBooleanString(enabledSetting?.value, false),
    environment,
    apiBaseUrl: normalizeUrlValue(apiBaseUrlSetting?.value ?? env.REBILL_API_BASE_URL),
    checkoutBaseUrl: normalizeUrlValue(checkoutBaseUrlSetting?.value ?? env.REBILL_CHECKOUT_BASE_URL),
    secretKey: normalizeOptionalValue(secretKey),
    publicKey: normalizeOptionalValue(publicKey),
    webhookSecret: normalizeOptionalValue(webhookSecret),
    webhookUrl: normalizeOptionalValue(webhookUrlSetting?.value),
    allowPlanSync: normalizeBooleanString(allowPlanSyncSetting?.value, false),
    lastError: normalizeOptionalValue(lastErrorSetting?.value),
    hasAnyValue: Boolean(
      enabledSetting
      || apiBaseUrlSetting
      || checkoutBaseUrlSetting
      || webhookUrlSetting
      || allowPlanSyncSetting
      || lastErrorSetting
      || secretKey
      || publicKey
      || webhookSecret,
    ),
    masked: {
      secretKey: secretService.maskSecretValue(secretKey),
      publicKey: secretService.maskSecretValue(publicKey),
      webhookSecret: secretService.maskSecretValue(webhookSecret),
    },
  };
}

function getEnvironmentSnapshot(): RebillSnapshot {
  const apiBaseUrl = normalizeUrlValue(env.REBILL_API_BASE_URL);
  const checkoutBaseUrl = normalizeUrlValue(env.REBILL_CHECKOUT_BASE_URL);
  const secretKey = normalizeOptionalValue(env.REBILL_SECRET_KEY);
  const publicKey = normalizeOptionalValue(env.REBILL_PUBLIC_KEY);
  const webhookSecret = normalizeOptionalValue(env.REBILL_WEBHOOK_SECRET);
  const webhookUrl = normalizeOptionalValue(env.REBILL_WEBHOOK_URL);

  return {
    enabled: env.REBILL_ENABLED,
    environment: normalizeEnvironment(env.REBILL_ENV),
    apiBaseUrl,
    checkoutBaseUrl,
    secretKey,
    publicKey,
    webhookSecret,
    webhookUrl,
    allowPlanSync: env.ALLOW_REBILL_PLAN_SYNC,
    lastError: null,
    hasAnyValue: Boolean(apiBaseUrl || checkoutBaseUrl || secretKey || publicKey || webhookSecret || webhookUrl || env.REBILL_ENABLED || env.ALLOW_REBILL_PLAN_SYNC),
    masked: {
      secretKey: secretService.maskSecretValue(secretKey),
      publicKey: secretService.maskSecretValue(publicKey),
      webhookSecret: secretService.maskSecretValue(webhookSecret),
    },
  };
}

function resolveFromSnapshots(input: { database: RebillSnapshot; environment: RebillSnapshot }): ResolvedRebillConfig {
  const databaseValidation = validateSnapshot(input.database);
  const environmentValidation = validateSnapshot(input.environment);

  if (input.database.hasAnyValue) {
    return {
      source: 'database',
      operational: databaseValidation.operational,
      enabled: input.database.enabled,
      environment: input.database.environment,
      apiBaseUrl: input.database.apiBaseUrl,
      checkoutBaseUrl: input.database.checkoutBaseUrl,
      secretKey: input.database.secretKey,
      publicKey: input.database.publicKey,
      webhookSecret: input.database.webhookSecret,
      webhookUrl: input.database.webhookUrl,
      allowPlanSync: input.database.allowPlanSync,
      lastError: input.database.lastError,
      databaseConfigured: true,
      environmentFallbackAvailable: environmentValidation.operational,
      warningCode: databaseValidation.operational ? null : 'DATABASE_INVALID',
      warningMessage: databaseValidation.operational ? null : DATABASE_INVALID_ERROR,
      warningHint: databaseValidation.operational ? null : 'Revisá secret key, public key, webhook secret y webhook URL para el entorno activo.',
      errorCode: databaseValidation.operational ? null : 'DATABASE_INVALID',
      errorMessage: databaseValidation.operational ? null : DATABASE_INVALID_ERROR,
      masked: input.database.masked,
      sources: buildSourceMap('database'),
    };
  }

  if (input.environment.hasAnyValue) {
    return {
      source: 'environment_fallback',
      operational: environmentValidation.operational,
      enabled: input.environment.enabled,
      environment: input.environment.environment,
      apiBaseUrl: input.environment.apiBaseUrl,
      checkoutBaseUrl: input.environment.checkoutBaseUrl,
      secretKey: input.environment.secretKey,
      publicKey: input.environment.publicKey,
      webhookSecret: input.environment.webhookSecret,
      webhookUrl: input.environment.webhookUrl,
      allowPlanSync: input.environment.allowPlanSync,
      lastError: input.environment.lastError,
      databaseConfigured: false,
      environmentFallbackAvailable: true,
      warningCode: 'ENVIRONMENT_FALLBACK',
      warningMessage: ENV_FALLBACK_WARNING,
      warningHint: ENV_FALLBACK_TOOLTIP,
      errorCode: environmentValidation.operational ? null : 'ENV_IMPORT_INVALID',
      errorMessage: environmentValidation.operational ? null : MISSING_CONFIGURATION_ERROR,
      masked: input.environment.masked,
      sources: buildSourceMap('environment_fallback'),
    };
  }

  return {
    source: 'missing',
    operational: false,
    enabled: false,
    environment: input.environment.environment,
    apiBaseUrl: normalizeUrlValue(env.REBILL_API_BASE_URL),
    checkoutBaseUrl: normalizeUrlValue(env.REBILL_CHECKOUT_BASE_URL),
    secretKey: null,
    publicKey: null,
    webhookSecret: null,
    webhookUrl: null,
    allowPlanSync: false,
    lastError: null,
    databaseConfigured: false,
    environmentFallbackAvailable: false,
    warningCode: null,
    warningMessage: null,
    warningHint: null,
    errorCode: 'MISSING_CONFIGURATION',
    errorMessage: MISSING_CONFIGURATION_ERROR,
    masked: {
      secretKey: null,
      publicKey: null,
      webhookSecret: null,
    },
    sources: buildSourceMap('missing'),
  };
}

export async function resolveRebillRuntimeConfig() {
  return resolveFromSnapshots({
    database: await getDatabaseSnapshot(),
    environment: getEnvironmentSnapshot(),
  });
}

export async function getMaskedRebillRuntimeConfig() {
  const config = await resolveRebillRuntimeConfig();

  return {
    source: config.source,
    operational: config.operational,
    enabled: config.enabled,
    environment: config.environment,
    apiBaseUrl: config.apiBaseUrl,
    checkoutBaseUrl: config.checkoutBaseUrl,
    webhookUrl: config.webhookUrl,
    allowPlanSync: config.allowPlanSync,
    lastError: config.lastError,
    databaseConfigured: config.databaseConfigured,
    environmentFallbackAvailable: config.environmentFallbackAvailable,
    warningCode: config.warningCode,
    warningMessage: config.warningMessage,
    warningHint: config.warningHint,
    errorCode: config.errorCode,
    errorMessage: config.errorMessage,
    sources: config.sources,
    secrets: {
      secretKey: { maskedValue: config.masked.secretKey, lastFour: config.secretKey?.slice(-4) ?? null },
      publicKey: { maskedValue: config.masked.publicKey, lastFour: config.publicKey?.slice(-4) ?? null },
      webhookSecret: { maskedValue: config.masked.webhookSecret, lastFour: config.webhookSecret?.slice(-4) ?? null },
    },
  };
}

export async function importRebillConfigFromEnv(input?: { replaceExisting?: boolean; updatedByUserId?: string | null }) {
  if (!env.SYSTEM_SECRET_ENCRYPTION_KEY) {
    throw new Error('SYSTEM_SECRET_ENCRYPTION_KEY no está configurada. No se puede importar Rebill a DB cifrada.');
  }

  const current = await getDatabaseSnapshot();
  if (current.hasAnyValue && !input?.replaceExisting) {
    throw new Error('Ya existe una configuración persistida de Rebill en DB. Usá replaceExisting para reemplazarla.');
  }

  const candidate = getEnvironmentSnapshot();
  const validation = validateSnapshot(candidate);
  if (!candidate.hasAnyValue || validation.placeholderFields.length > 0 || (candidate.enabled && validation.missingFields.length > 0)) {
    throw new Error('Las variables REBILL_* del entorno están incompletas o contienen placeholders. No se importaron a DB.');
  }

  await systemSettingsService.setSetting({
    key: settingKeys.enabled,
    value: candidate.enabled ? 'true' : 'false',
    category: 'payments.rebill',
    updatedByUserId: input?.updatedByUserId ?? null,
  });
  await systemSettingsService.setSetting({
    key: settingKeys.env,
    value: candidate.environment,
    category: 'payments.rebill',
    updatedByUserId: input?.updatedByUserId ?? null,
  });
  await systemSettingsService.setSetting({
    key: settingKeys.apiBaseUrl,
    value: candidate.apiBaseUrl ?? env.REBILL_API_BASE_URL,
    category: 'payments.rebill',
    environment: candidate.environment,
    updatedByUserId: input?.updatedByUserId ?? null,
  });
  if (candidate.checkoutBaseUrl) {
    await systemSettingsService.setSetting({
      key: settingKeys.checkoutBaseUrl,
      value: candidate.checkoutBaseUrl,
      category: 'payments.rebill',
      environment: candidate.environment,
      updatedByUserId: input?.updatedByUserId ?? null,
    });
  }
  await systemSettingsService.setSetting({
    key: settingKeys.webhookUrl,
    value: candidate.webhookUrl ?? '',
    category: 'payments.rebill',
    environment: candidate.environment,
    updatedByUserId: input?.updatedByUserId ?? null,
  });
  await systemSettingsService.setSetting({
    key: settingKeys.allowPlanSync,
    value: candidate.allowPlanSync ? 'true' : 'false',
    category: 'payments.rebill',
    updatedByUserId: input?.updatedByUserId ?? null,
  });

  if (candidate.secretKey) {
    await secretService.setSecret({
      key: secretKeys.secretKey,
      value: candidate.secretKey,
      category: 'payments.rebill',
      environment: candidate.environment,
      updatedByUserId: input?.updatedByUserId ?? null,
    });
  }

  if (candidate.publicKey) {
    await secretService.setSecret({
      key: secretKeys.publicKey,
      value: candidate.publicKey,
      category: 'payments.rebill',
      environment: candidate.environment,
      updatedByUserId: input?.updatedByUserId ?? null,
    });
  }

  if (candidate.webhookSecret) {
    await secretService.setSecret({
      key: secretKeys.webhookSecret,
      value: candidate.webhookSecret,
      category: 'payments.rebill',
      environment: candidate.environment,
      updatedByUserId: input?.updatedByUserId ?? null,
    });
  }

  return getMaskedRebillRuntimeConfig();
}

export async function validateRebillConnection(input?: { secretKey?: string | null }) {
  const config = await resolveRebillRuntimeConfig();
  if (!config.enabled) {
    throw new Error('Rebill está deshabilitado. Activá REBILL_ENABLED antes de validar la conexión.');
  }

  const secretKey = normalizeOptionalValue(input?.secretKey) ?? config.secretKey;
  if (!secretKey) {
    throw new Error('Falta REBILL_SECRET_KEY para validar la conexión.');
  }

  if (!isValidRebillApiBaseUrl(config.apiBaseUrl)) {
    throw new Error('REBILL_API_BASE_URL no es válido para llamadas backend.');
  }

  const response = await fetch(`${config.apiBaseUrl}/organizations/me`, {
    method: 'GET',
    headers: {
      'x-api-key': secretKey,
      Accept: 'application/json',
    },
  });

  const raw = await response.text();
  const payload = parseJsonObjectSafe(raw);
  if (!response.ok) {
    const message = typeof payload.message === 'string'
      ? payload.message
      : raw.trim()
        ? `Rebill respondió ${response.status} con un cuerpo no JSON.`
        : `Rebill respondió ${response.status}.`;
    throw new Error(message);
  }

  return {
    ok: true as const,
    source: config.source,
    organization: {
      id: typeof payload.id === 'string' ? payload.id : null,
      name: typeof payload.name === 'string' ? payload.name : null,
      alias: typeof payload.alias === 'string' ? payload.alias : null,
      status: typeof payload.status === 'string' ? payload.status : null,
      environment: typeof payload.environment === 'string' ? payload.environment : null,
    },
  };
}

export async function storeRebillLastError(message: string, updatedByUserId?: string | null, environment?: string | null) {
  const resolvedEnvironment = normalizeEnvironment(environment ?? (await resolveRebillRuntimeConfig()).environment);
  await systemSettingsService.setSetting({
    key: settingKeys.lastError,
    value: message,
    category: 'payments.rebill',
    environment: resolvedEnvironment,
    updatedByUserId: updatedByUserId ?? null,
  });
}

export { ENV_FALLBACK_WARNING as REBILL_ENV_FALLBACK_WARNING, ENV_FALLBACK_TOOLTIP as REBILL_ENV_FALLBACK_TOOLTIP, isValidRebillApiBaseUrl, isValidRebillCheckoutBaseUrl, secretKeys as rebillSecretKeys, settingKeys as rebillSettingKeys };