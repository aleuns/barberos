import { Prisma } from '@prisma/client';
import { DEFAULT_BILLING_COUNTRY } from '@barberos/shared';
import { env } from '../lib/env';
import { prisma } from '../lib/prisma';
import { secretService } from './secret.service';
import { systemSettingsService } from './system-settings.service';

export type MercadoPagoConfigSource = 'database' | 'environment_fallback' | 'missing';
export type MercadoPagoWarningCode = 'ENVIRONMENT_FALLBACK' | 'DATABASE_INVALID';
export type MercadoPagoErrorCode = 'MISSING_CONFIGURATION' | 'DATABASE_INVALID' | 'ENV_IMPORT_BLOCKED' | 'ENV_IMPORT_INVALID' | 'MISSING_ENCRYPTION_KEY';

export type MercadoPagoConfigRecordRef = {
  id: string;
  key: string;
  environment: string;
  category: string | null;
  createdAt: string;
  updatedAt: string;
  metadataJson?: unknown;
};

export type MercadoPagoSecretRecordRef = MercadoPagoConfigRecordRef & {
  lastFour: string | null;
  maskedValue: string | null;
};

type MercadoPagoSnapshot = {
  environment: string;
  accessToken: string | null;
  publicKey: string | null;
  clientSecret: string | null;
  webhookSecret: string | null;
  sellerUserId: string | null;
  backUrl: string | null;
  notificationUrl: string | null;
  successUrl: string | null;
  failureUrl: string | null;
  pendingUrl: string | null;
  enabledCountries: string[];
  lastError: string | null;
  hasAnyValue: boolean;
  masked: {
    accessToken: string | null;
    publicKey: string | null;
    clientSecret: string | null;
    webhookSecret: string | null;
    sellerUserId: string | null;
  };
  recordRefs?: {
    settings: {
      sellerUserId: MercadoPagoConfigRecordRef | null;
      backUrl: MercadoPagoConfigRecordRef | null;
      notificationUrl: MercadoPagoConfigRecordRef | null;
      successUrl: MercadoPagoConfigRecordRef | null;
      failureUrl: MercadoPagoConfigRecordRef | null;
      pendingUrl: MercadoPagoConfigRecordRef | null;
      enabledCountries: MercadoPagoConfigRecordRef | null;
      lastError: MercadoPagoConfigRecordRef | null;
    };
    secrets: {
      accessToken: MercadoPagoSecretRecordRef | null;
      publicKey: MercadoPagoSecretRecordRef | null;
      clientSecret: MercadoPagoSecretRecordRef | null;
      webhookSecret: MercadoPagoSecretRecordRef | null;
    };
  };
};

type ResolvedMercadoPagoConfig = {
  source: MercadoPagoConfigSource;
  operational: boolean;
  environment: string;
  strictCredentialValidation: boolean;
  accessToken: string | null;
  publicKey: string | null;
  clientSecret: string | null;
  webhookSecret: string | null;
  sellerUserId: string | null;
  backUrl: string | null;
  notificationUrl: string | null;
  successUrl: string | null;
  failureUrl: string | null;
  pendingUrl: string | null;
  enabledCountries: string[];
  lastError: string | null;
  databaseConfigured: boolean;
  environmentFallbackAvailable: boolean;
  warningCode: MercadoPagoWarningCode | null;
  warningMessage: string | null;
  errorCode: MercadoPagoErrorCode | null;
  errorMessage: string | null;
  masked: MercadoPagoSnapshot['masked'];
  sources: Record<string, MercadoPagoConfigSource>;
};

const ENV_FALLBACK_WARNING = 'Mercado Pago está operando con credenciales desde variables de entorno. Se recomienda importarlas a la configuración segura cifrada en DB.';
const ENV_FALLBACK_TOOLTIP = 'El sistema está operando con credenciales definidas en variables de entorno porque todavía no hay una configuración activa cifrada en DB. Esto permite continuidad operativa, pero se recomienda importar o cargar las credenciales desde este panel para centralizar la administración, validar la cuenta vendedora y evitar cambios manuales en el servidor.';
const MISSING_CONFIGURATION_ERROR = 'Mercado Pago no está configurado. Cargá credenciales desde el panel superadmin o definí variables de entorno válidas para importarlas.';
const DATABASE_INVALID_ERROR = 'Mercado Pago tiene una configuración activa en DB pero está incompleta o contiene valores inválidos. Corregila desde este panel antes de volver a operar.';

const secretKeys = {
  accessToken: 'mercadopago.access_token',
  publicKey: 'mercadopago.public_key',
  clientSecret: 'mercadopago.client_secret',
  webhookSecret: 'mercadopago.webhook_secret',
} as const;

const settingKeys = {
  env: 'mercadopago.env',
  sellerUserId: 'mercadopago.seller_user_id',
  backUrl: 'mercadopago.back_url',
  notificationUrl: 'mercadopago.notification_url',
  successUrl: 'mercadopago.success_url',
  failureUrl: 'mercadopago.failure_url',
  pendingUrl: 'mercadopago.pending_url',
  enabledCountries: 'mercadopago.enabled_countries',
  lastError: 'mercadopago.last_error',
} as const;

function toSettingRecordRef(record: {
  id: string;
  key: string;
  environment: string;
  category: string | null;
  createdAt: Date;
  updatedAt: Date;
  metadataJson: Prisma.JsonValue | null;
} | null): MercadoPagoConfigRecordRef | null {
  if (!record) {
    return null;
  }

  return {
    id: record.id,
    key: record.key,
    environment: record.environment,
    category: record.category,
    createdAt: record.createdAt.toISOString(),
    updatedAt: record.updatedAt.toISOString(),
    metadataJson: record.metadataJson,
  };
}

function toSecretRecordRef(record: {
  id: string;
  key: string;
  environment: string;
  category: string | null;
  lastFour: string | null;
  createdAt: Date;
  updatedAt: Date;
  maskedValue: string | null;
} | null): MercadoPagoSecretRecordRef | null {
  if (!record) {
    return null;
  }

  return {
    id: record.id,
    key: record.key,
    environment: record.environment,
    category: record.category,
    createdAt: record.createdAt.toISOString(),
    updatedAt: record.updatedAt.toISOString(),
    lastFour: record.lastFour,
    maskedValue: record.maskedValue,
  };
}

function parseMercadoPagoApiError(raw: string) {
  try {
    return JSON.parse(raw) as {
      message?: string;
      error?: string;
      cause?: Array<{ code?: string; description?: string }>;
    };
  } catch {
    return null;
  }
}

function humanizeMercadoPagoApiError(raw: string) {
  const parsed = parseMercadoPagoApiError(raw);
  const details = [parsed?.message, parsed?.error, ...(parsed?.cause ?? []).flatMap((item) => [item.code, item.description])]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();

  if (details.includes('unauthorized') || details.includes('invalid access token') || details.includes('invalid_token')) {
    return 'Mercado Pago rechazó la credencial configurada en el backend.';
  }

  if (details.includes('same') && details.includes('user')) {
    return 'Mercado Pago rechazó el intento porque la cuenta compradora y la cuenta vendedora coinciden.';
  }

  return 'Mercado Pago no pudo validar las credenciales configuradas.';
}

function maskVisibleValue(value?: string | null) {
  return secretService.maskSecretValue(value ?? null);
}

function maskSellerUserId(value?: string | null) {
  if (!value) {
    return null;
  }

  if (value.length <= 4) {
    return `${value.slice(0, 1)}***`;
  }

  return `${value.slice(0, 2)}***${value.slice(-2)}`;
}

function splitCountries(value?: string | null) {
  if (!value) {
    return [DEFAULT_BILLING_COUNTRY];
  }

  const countries = value.split(',').map((item) => item.trim().toUpperCase()).filter(Boolean);
  return countries.length > 0 ? countries : [DEFAULT_BILLING_COUNTRY];
}

function normalizeOptionalValue(value?: string | null) {
  const normalized = value?.trim();
  return normalized ? normalized : null;
}

function isPlaceholderToken(value: string) {
  const normalized = value.trim().toLowerCase();

  return [
    'change-me',
    'placeholder',
    'tu_',
    'example.com',
    'your_',
    'your-',
    '<',
    'completo',
    'completa',
    'vendedor_test',
  ].some((token) => normalized.includes(token));
}

function isPlaceholderForKey(key: string, value?: string | null) {
  if (!value) {
    return false;
  }

  const normalized = value.trim();
  if (!normalized) {
    return false;
  }

  if (key === 'notificationUrl' || key === 'backUrl' || key === 'successUrl' || key === 'failureUrl' || key === 'pendingUrl') {
    return normalized.includes('example.com') || normalized.includes('tu-api-publica');
  }

  return isPlaceholderToken(normalized);
}

export function containsMercadoPagoPlaceholderValue(key: string, value?: string | null) {
  return isPlaceholderForKey(key, value);
}

function requiredConfigFields(snapshot: Pick<MercadoPagoSnapshot, 'accessToken' | 'publicKey' | 'sellerUserId' | 'backUrl' | 'successUrl' | 'failureUrl' | 'pendingUrl'>) {
  return {
    accessToken: snapshot.accessToken,
    publicKey: snapshot.publicKey,
    sellerUserId: snapshot.sellerUserId,
    backUrl: snapshot.backUrl,
    successUrl: snapshot.successUrl,
    failureUrl: snapshot.failureUrl,
    pendingUrl: snapshot.pendingUrl,
  };
}

function validateSnapshot(snapshot: MercadoPagoSnapshot) {
  const required = requiredConfigFields(snapshot);
  const missingFields = Object.entries(required)
    .filter(([, value]) => !normalizeOptionalValue(value))
    .map(([key]) => key);
  const placeholderFields = Object.entries({
    ...required,
    notificationUrl: snapshot.notificationUrl,
    clientSecret: snapshot.clientSecret,
    webhookSecret: snapshot.webhookSecret,
  })
    .filter(([key, value]) => isPlaceholderForKey(key, value))
    .map(([key]) => key);

  return {
    operational: missingFields.length === 0 && placeholderFields.length === 0,
    missingFields,
    placeholderFields,
  };
}

export function validateMercadoPagoImportCandidate(candidate: MercadoPagoSnapshot, options: { hasEncryptionKey: boolean }) {
  const validation = validateSnapshot(candidate);

  if (!options.hasEncryptionKey) {
    return {
      ok: false as const,
      errorCode: 'MISSING_ENCRYPTION_KEY' as const,
      errorMessage: 'SYSTEM_SECRET_ENCRYPTION_KEY no está configurada. No se puede importar a DB cifrada.',
      candidate,
    };
  }

  if (!candidate.hasAnyValue || !validation.operational) {
    return {
      ok: false as const,
      errorCode: 'ENV_IMPORT_INVALID' as const,
      errorMessage: 'Las variables MERCADOPAGO_* del entorno están incompletas o contienen placeholders. No se importaron a DB.',
      candidate,
      missingFields: validation.missingFields,
      placeholderFields: validation.placeholderFields,
    };
  }

  return {
    ok: true as const,
    candidate,
  };
}

function buildSourceMap(source: MercadoPagoConfigSource) {
  return {
    environment: source,
    accessToken: source,
    publicKey: source,
    clientSecret: source,
    webhookSecret: source,
    sellerUserId: source,
    backUrl: source,
    notificationUrl: source,
    successUrl: source,
    failureUrl: source,
    pendingUrl: source,
    enabledCountries: source,
    lastError: source,
  };
}

export function resolveMercadoPagoConfigFromSnapshots(input: {
  database: MercadoPagoSnapshot;
  environment: MercadoPagoSnapshot;
  strictCredentialValidation: boolean;
}): ResolvedMercadoPagoConfig {
  const databaseValidation = validateSnapshot(input.database);
  const environmentValidation = validateSnapshot(input.environment);

  if (input.database.hasAnyValue) {
    return {
      source: 'database',
      operational: databaseValidation.operational,
      environment: input.database.environment,
      strictCredentialValidation: input.strictCredentialValidation,
      accessToken: input.database.accessToken,
      publicKey: input.database.publicKey,
      clientSecret: input.database.clientSecret,
      webhookSecret: input.database.webhookSecret,
      sellerUserId: input.database.sellerUserId,
      backUrl: input.database.backUrl,
      notificationUrl: input.database.notificationUrl,
      successUrl: input.database.successUrl,
      failureUrl: input.database.failureUrl,
      pendingUrl: input.database.pendingUrl,
      enabledCountries: input.database.enabledCountries,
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
      environment: input.environment.environment,
      strictCredentialValidation: input.strictCredentialValidation,
      accessToken: input.environment.accessToken,
      publicKey: input.environment.publicKey,
      clientSecret: input.environment.clientSecret,
      webhookSecret: input.environment.webhookSecret,
      sellerUserId: input.environment.sellerUserId,
      backUrl: input.environment.backUrl,
      notificationUrl: input.environment.notificationUrl,
      successUrl: input.environment.successUrl,
      failureUrl: input.environment.failureUrl,
      pendingUrl: input.environment.pendingUrl,
      enabledCountries: input.environment.enabledCountries,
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
    environment: input.environment.environment,
    strictCredentialValidation: input.strictCredentialValidation,
    accessToken: null,
    publicKey: null,
    clientSecret: null,
    webhookSecret: null,
    sellerUserId: null,
    backUrl: null,
    notificationUrl: null,
    successUrl: null,
    failureUrl: null,
    pendingUrl: null,
    enabledCountries: input.environment.enabledCountries,
    lastError: input.environment.lastError,
    databaseConfigured: false,
    environmentFallbackAvailable: false,
    warningCode: null,
    warningMessage: null,
    errorCode: 'MISSING_CONFIGURATION',
    errorMessage: MISSING_CONFIGURATION_ERROR,
    masked: {
      accessToken: null,
      publicKey: null,
      clientSecret: null,
      webhookSecret: null,
      sellerUserId: null,
    },
    sources: buildSourceMap('missing'),
  };
}

function buildEnvironmentSnapshot(): MercadoPagoSnapshot {
  return {
    environment: env.MERCADOPAGO_ENV,
    accessToken: normalizeOptionalValue(env.MERCADOPAGO_ACCESS_TOKEN),
    publicKey: normalizeOptionalValue(env.MERCADOPAGO_PUBLIC_KEY),
    clientSecret: normalizeOptionalValue(env.MERCADOPAGO_CLIENT_SECRET),
    webhookSecret: normalizeOptionalValue(env.MERCADOPAGO_WEBHOOK_SECRET),
    sellerUserId: normalizeOptionalValue(env.MERCADOPAGO_SELLER_USER_ID),
    backUrl: normalizeOptionalValue(env.MERCADOPAGO_BACK_URL),
    notificationUrl: normalizeOptionalValue(env.MERCADOPAGO_NOTIFICATION_URL),
    successUrl: normalizeOptionalValue(env.MERCADOPAGO_SUCCESS_URL),
    failureUrl: normalizeOptionalValue(env.MERCADOPAGO_FAILURE_URL),
    pendingUrl: normalizeOptionalValue(env.MERCADOPAGO_PENDING_URL),
    enabledCountries: splitCountries(env.MERCADOPAGO_ENABLED_COUNTRIES ?? null),
    lastError: null,
    hasAnyValue: [
      env.MERCADOPAGO_ACCESS_TOKEN,
      env.MERCADOPAGO_PUBLIC_KEY,
      env.MERCADOPAGO_SELLER_USER_ID,
      env.MERCADOPAGO_BACK_URL,
      env.MERCADOPAGO_SUCCESS_URL,
      env.MERCADOPAGO_FAILURE_URL,
      env.MERCADOPAGO_PENDING_URL,
    ].some(Boolean),
    masked: {
      accessToken: maskVisibleValue(env.MERCADOPAGO_ACCESS_TOKEN),
      publicKey: maskVisibleValue(env.MERCADOPAGO_PUBLIC_KEY),
      clientSecret: maskVisibleValue(env.MERCADOPAGO_CLIENT_SECRET),
      webhookSecret: maskVisibleValue(env.MERCADOPAGO_WEBHOOK_SECRET),
      sellerUserId: maskSellerUserId(env.MERCADOPAGO_SELLER_USER_ID),
    },
    recordRefs: {
      settings: {
        sellerUserId: null,
        backUrl: null,
        notificationUrl: null,
        successUrl: null,
        failureUrl: null,
        pendingUrl: null,
        enabledCountries: null,
        lastError: null,
      },
      secrets: {
        accessToken: null,
        publicKey: null,
        clientSecret: null,
        webhookSecret: null,
      },
    },
  };
}

async function buildDatabaseSnapshot(environment: string): Promise<MercadoPagoSnapshot> {
  const [
    sellerUserId,
    backUrl,
    notificationUrl,
    successUrl,
    failureUrl,
    pendingUrl,
    enabledCountries,
    lastError,
    accessToken,
    publicKey,
    clientSecret,
    webhookSecret,
    accessTokenMasked,
    publicKeyMasked,
    clientSecretMasked,
    webhookSecretMasked,
  ] = await Promise.all([
    systemSettingsService.getSetting(settingKeys.sellerUserId, environment),
    systemSettingsService.getSetting(settingKeys.backUrl, environment),
    systemSettingsService.getSetting(settingKeys.notificationUrl, environment),
    systemSettingsService.getSetting(settingKeys.successUrl, environment),
    systemSettingsService.getSetting(settingKeys.failureUrl, environment),
    systemSettingsService.getSetting(settingKeys.pendingUrl, environment),
    systemSettingsService.getSetting(settingKeys.enabledCountries, environment),
    systemSettingsService.getSetting(settingKeys.lastError, environment),
    secretService.getSecret(secretKeys.accessToken, environment).catch(() => null),
    secretService.getSecret(secretKeys.publicKey, environment).catch(() => null),
    secretService.getSecret(secretKeys.clientSecret, environment).catch(() => null),
    secretService.getSecret(secretKeys.webhookSecret, environment).catch(() => null),
    secretService.getMaskedSecret(secretKeys.accessToken, environment),
    secretService.getMaskedSecret(secretKeys.publicKey, environment),
    secretService.getMaskedSecret(secretKeys.clientSecret, environment),
    secretService.getMaskedSecret(secretKeys.webhookSecret, environment),
  ]);

  const hasAnyValue = [
    sellerUserId?.value,
    backUrl?.value,
    notificationUrl?.value,
    successUrl?.value,
    failureUrl?.value,
    pendingUrl?.value,
    enabledCountries?.value,
    accessToken,
    publicKey,
    clientSecret,
    webhookSecret,
  ].some((value) => Boolean(normalizeOptionalValue(value)));

  return {
    environment,
    accessToken: normalizeOptionalValue(accessToken),
    publicKey: normalizeOptionalValue(publicKey),
    clientSecret: normalizeOptionalValue(clientSecret),
    webhookSecret: normalizeOptionalValue(webhookSecret),
    sellerUserId: normalizeOptionalValue(sellerUserId?.value ?? null),
    backUrl: normalizeOptionalValue(backUrl?.value ?? null),
    notificationUrl: normalizeOptionalValue(notificationUrl?.value ?? null),
    successUrl: normalizeOptionalValue(successUrl?.value ?? null),
    failureUrl: normalizeOptionalValue(failureUrl?.value ?? null),
    pendingUrl: normalizeOptionalValue(pendingUrl?.value ?? null),
    enabledCountries: splitCountries(enabledCountries?.value ?? null),
    lastError: normalizeOptionalValue(lastError?.value ?? null),
    hasAnyValue,
    masked: {
      accessToken: accessTokenMasked?.maskedValue ?? null,
      publicKey: publicKeyMasked?.maskedValue ?? null,
      clientSecret: clientSecretMasked?.maskedValue ?? null,
      webhookSecret: webhookSecretMasked?.maskedValue ?? null,
      sellerUserId: maskSellerUserId(sellerUserId?.value ?? null),
    },
    recordRefs: {
      settings: {
        sellerUserId: toSettingRecordRef(sellerUserId),
        backUrl: toSettingRecordRef(backUrl),
        notificationUrl: toSettingRecordRef(notificationUrl),
        successUrl: toSettingRecordRef(successUrl),
        failureUrl: toSettingRecordRef(failureUrl),
        pendingUrl: toSettingRecordRef(pendingUrl),
        enabledCountries: toSettingRecordRef(enabledCountries),
        lastError: toSettingRecordRef(lastError),
      },
      secrets: {
        accessToken: toSecretRecordRef(accessTokenMasked),
        publicKey: toSecretRecordRef(publicKeyMasked),
        clientSecret: toSecretRecordRef(clientSecretMasked),
        webhookSecret: toSecretRecordRef(webhookSecretMasked),
      },
    },
  };
}

async function getDatabaseEnvironment() {
  const record = await systemSettingsService.getSetting(settingKeys.env, 'global');
  return record?.value ?? env.MERCADOPAGO_ENV;
}

export async function resolveMercadoPagoRuntimeConfig() {
  const environment = await getDatabaseEnvironment();
  const [databaseSnapshot, environmentSnapshot] = await Promise.all([
    buildDatabaseSnapshot(environment),
    Promise.resolve(buildEnvironmentSnapshot()),
  ]);

  return resolveMercadoPagoConfigFromSnapshots({
    database: databaseSnapshot,
    environment: environmentSnapshot,
    strictCredentialValidation: env.MP_STRICT_CREDENTIAL_VALIDATION,
  });
}

export async function getMaskedMercadoPagoRuntimeConfig() {
  const config = await resolveMercadoPagoRuntimeConfig();

  return {
    source: config.source,
    operational: config.operational,
    environment: config.environment,
    strictCredentialValidation: config.strictCredentialValidation,
    sellerUserId: config.sellerUserId,
    sellerUserIdMasked: config.masked.sellerUserId,
    backUrl: config.backUrl,
    notificationUrl: config.notificationUrl,
    successUrl: config.successUrl,
    failureUrl: config.failureUrl,
    pendingUrl: config.pendingUrl,
    enabledCountries: config.enabledCountries,
    lastError: config.lastError,
    databaseConfigured: config.databaseConfigured,
    environmentFallbackAvailable: config.environmentFallbackAvailable,
    warningCode: config.warningCode,
    warningMessage: config.warningMessage,
    warningHint: config.source === 'environment_fallback' ? ENV_FALLBACK_TOOLTIP : null,
    errorCode: config.errorCode,
    errorMessage: config.errorMessage,
    sources: config.sources,
    secrets: {
      accessToken: { maskedValue: config.masked.accessToken, lastFour: config.accessToken?.slice(-4) ?? null },
      publicKey: { maskedValue: config.masked.publicKey, lastFour: config.publicKey?.slice(-4) ?? null },
      clientSecret: { maskedValue: config.masked.clientSecret, lastFour: config.clientSecret?.slice(-4) ?? null },
      webhookSecret: { maskedValue: config.masked.webhookSecret, lastFour: config.webhookSecret?.slice(-4) ?? null },
    },
  };
}

export async function getMercadoPagoRuntimeConfigDiagnostics() {
  const environment = await getDatabaseEnvironment();
  const [databaseSnapshot, environmentSnapshot] = await Promise.all([
    buildDatabaseSnapshot(environment),
    Promise.resolve(buildEnvironmentSnapshot()),
  ]);
  const resolved = resolveMercadoPagoConfigFromSnapshots({
    database: databaseSnapshot,
    environment: environmentSnapshot,
    strictCredentialValidation: env.MP_STRICT_CREDENTIAL_VALIDATION,
  });

  return {
    effectiveSource: resolved.source,
    effectiveEnvironment: resolved.environment,
    strictCredentialValidation: resolved.strictCredentialValidation,
    databaseConfigured: resolved.databaseConfigured,
    environmentFallbackAvailable: resolved.environmentFallbackAvailable,
    warningCode: resolved.warningCode,
    warningMessage: resolved.warningMessage,
    errorCode: resolved.errorCode,
    errorMessage: resolved.errorMessage,
    sources: resolved.sources,
    databaseEnvironment: environment,
    selectedRecords: resolved.source === 'database'
      ? (databaseSnapshot.recordRefs ?? null)
      : (environmentSnapshot.recordRefs ?? null),
    availableDatabaseRecords: databaseSnapshot.recordRefs ?? null,
  };
}

export function validateMercadoPagoEnvImportCandidate() {
  const environmentSnapshot = buildEnvironmentSnapshot();
  return validateMercadoPagoImportCandidate(environmentSnapshot, {
    hasEncryptionKey: Boolean(env.SYSTEM_SECRET_ENCRYPTION_KEY),
  });
}

export async function importMercadoPagoConfigFromEnv(input?: { replaceExisting?: boolean; updatedByUserId?: string | null }) {
  const validation = validateMercadoPagoEnvImportCandidate();
  if (!validation.ok) {
    const error = new Error(validation.errorMessage);
    error.name = validation.errorCode;
    throw error;
  }

  const current = await resolveMercadoPagoRuntimeConfig();
  if (current.databaseConfigured && !input?.replaceExisting) {
    const error = new Error('Ya existe una configuración activa en DB. Confirmá el reemplazo explícitamente para sobrescribirla con valores desde .env.');
    error.name = 'ENV_IMPORT_BLOCKED';
    throw error;
  }

  const candidate = validation.candidate;
  const actorUserId = input?.updatedByUserId ?? null;

  if (input?.replaceExisting) {
    await Promise.all([
      ...Object.values(secretKeys).map((key) => secretService.deleteSecret(key, candidate.environment, actorUserId)),
      ...Object.values(settingKeys)
        .filter((key) => key !== settingKeys.env && key !== settingKeys.lastError)
        .map((key) => systemSettingsService.deleteSetting(key, candidate.environment, actorUserId)),
    ]);
  }

  await systemSettingsService.setSetting({
    key: settingKeys.env,
    value: candidate.environment,
    category: 'payments',
    environment: 'global',
    updatedByUserId: actorUserId,
  });

  const settingValues = [
    [settingKeys.sellerUserId, candidate.sellerUserId],
    [settingKeys.backUrl, candidate.backUrl],
    [settingKeys.notificationUrl, candidate.notificationUrl],
    [settingKeys.successUrl, candidate.successUrl],
    [settingKeys.failureUrl, candidate.failureUrl],
    [settingKeys.pendingUrl, candidate.pendingUrl],
    [settingKeys.enabledCountries, candidate.enabledCountries.join(',')],
  ] as const;

  for (const [key, value] of settingValues) {
    if (!value) {
      continue;
    }

    await systemSettingsService.setSetting({
      key,
      value,
      category: 'payments',
      environment: candidate.environment,
      updatedByUserId: actorUserId,
      metadataJson: { importedFrom: '.env' },
    });
  }

  const secretValues = [
    [secretKeys.accessToken, candidate.accessToken],
    [secretKeys.publicKey, candidate.publicKey],
    [secretKeys.clientSecret, candidate.clientSecret],
    [secretKeys.webhookSecret, candidate.webhookSecret],
  ] as const;

  for (const [key, value] of secretValues) {
    if (!value) {
      continue;
    }

    await secretService.setSecret({
      key,
      value,
      category: 'payments',
      environment: candidate.environment,
      updatedByUserId: actorUserId,
      metadataJson: { importedFrom: '.env' },
    });
  }

  await prisma.technicalAuditLog.create({
    data: {
      actorUserId: actorUserId ?? null,
      action: input?.replaceExisting ? 'MERCADOPAGO_ENV_IMPORTED_WITH_REPLACE' : 'MERCADOPAGO_ENV_IMPORTED',
      entityType: 'MercadoPagoConfig',
      entityId: candidate.environment,
      metadataJson: {
        source: '.env',
        environment: candidate.environment,
      },
    },
  });

  return getMaskedMercadoPagoRuntimeConfig();
}

export async function validateMercadoPagoConnection(input?: { accessToken?: string | null; sellerUserId?: string | null }) {
  const runtimeConfig = await resolveMercadoPagoRuntimeConfig();
  const accessToken = input?.accessToken ?? runtimeConfig.accessToken;
  const sellerUserId = input?.sellerUserId ?? runtimeConfig.sellerUserId;

  if (!accessToken) {
    throw new Error(runtimeConfig.errorMessage ?? 'No hay access token configurado para Mercado Pago.');
  }

  const response = await fetch('https://api.mercadopago.com/users/me', {
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
  });

  if (!response.ok) {
    const raw = await response.text();
    throw new Error(humanizeMercadoPagoApiError(raw));
  }

  const user = await response.json() as { id: string | number; nickname?: string | null; email?: string | null; country_id?: string | null; site_id?: string | null };
  const matchesConfiguredSeller = sellerUserId ? String(user.id) === String(sellerUserId) : null;

  if (sellerUserId && matchesConfiguredSeller === false) {
    throw new Error('El access token de Mercado Pago no pertenece al vendedor configurado.');
  }

  return {
    user,
    matchesConfiguredSeller,
    source: runtimeConfig.source,
    warningMessage: runtimeConfig.warningMessage,
  };
}

export async function storeMercadoPagoLastError(message: string, updatedByUserId?: string | null, environment?: string | null) {
  const runtimeConfig = await resolveMercadoPagoRuntimeConfig();
  await systemSettingsService.setSetting({
    key: settingKeys.lastError,
    value: message,
    category: 'payments',
    environment: environment ?? runtimeConfig.environment,
    updatedByUserId,
  });
}

export { ENV_FALLBACK_WARNING, ENV_FALLBACK_TOOLTIP, secretKeys as mercadoPagoSecretKeys, settingKeys as mercadoPagoSettingKeys };