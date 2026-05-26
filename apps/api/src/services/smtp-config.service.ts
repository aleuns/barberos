import nodemailer from 'nodemailer';
import { env } from '../lib/env';
import { prisma } from '../lib/prisma';
import { secretService } from './secret.service';
import { systemSettingsService } from './system-settings.service';

export type SmtpConfigSource = 'database' | 'environment_fallback' | 'missing';
export type SmtpWarningCode = 'ENVIRONMENT_FALLBACK' | 'DATABASE_INVALID';
export type SmtpErrorCode = 'MISSING_CONFIGURATION' | 'DATABASE_INVALID' | 'ENV_IMPORT_BLOCKED' | 'ENV_IMPORT_INVALID' | 'MISSING_ENCRYPTION_KEY';

type SmtpSnapshot = {
  host: string | null;
  port: number | null;
  secure: boolean | null;
  user: string | null;
  pass: string | null;
  from: string | null;
  replyTo: string | null;
  lastError: string | null;
  hasAnyValue: boolean;
  masked: {
    user: string | null;
    pass: string | null;
  };
};

type ResolvedSmtpConfig = {
  source: SmtpConfigSource;
  operational: boolean;
  host: string | null;
  port: number | null;
  secure: boolean | null;
  user: string | null;
  pass: string | null;
  from: string | null;
  replyTo: string | null;
  lastError: string | null;
  databaseConfigured: boolean;
  environmentFallbackAvailable: boolean;
  warningCode: SmtpWarningCode | null;
  warningMessage: string | null;
  errorCode: SmtpErrorCode | null;
  errorMessage: string | null;
  masked: SmtpSnapshot['masked'];
  sources: Record<string, SmtpConfigSource>;
};

const ENV_FALLBACK_WARNING = 'SMTP está operando con variables de entorno. Se recomienda importarlas a la configuración segura cifrada en DB.';
const ENV_FALLBACK_TOOLTIP = 'El envío de emails está tomando la configuración desde variables de entorno porque todavía no hay una configuración SMTP activa cifrada en DB.';
const MISSING_CONFIGURATION_ERROR = 'SMTP no está configurado. Cargá una configuración válida desde Superadmin o definí variables SMTP_* válidas para importarlas.';
const DATABASE_INVALID_ERROR = 'SMTP tiene una configuración activa en DB pero está incompleta o es inválida. Corregila antes de habilitar 2FA por email.';

const secretKeys = {
  user: 'smtp.user',
  pass: 'smtp.pass',
} as const;

const settingKeys = {
  host: 'smtp.host',
  port: 'smtp.port',
  secure: 'smtp.secure',
  from: 'smtp.from',
  replyTo: 'smtp.reply_to',
  lastError: 'smtp.last_error',
} as const;

function normalizeOptionalValue(value?: string | null) {
  const normalized = value?.trim();
  return normalized ? normalized : null;
}

function normalizeOptionalNumber(value?: number | string | null) {
  if (value === null || value === undefined || value === '') {
    return null;
  }

  const parsed = typeof value === 'number' ? value : Number.parseInt(String(value), 10);
  return Number.isFinite(parsed) ? parsed : null;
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

function buildSourceMap(source: SmtpConfigSource) {
  return {
    host: source,
    port: source,
    secure: source,
    user: source,
    pass: source,
    from: source,
    replyTo: source,
    lastError: source,
  };
}

function validateSnapshot(snapshot: SmtpSnapshot) {
  const missingFields = ['host', 'port', 'secure', 'from']
    .filter((key) => {
      if (key === 'port') {
        return snapshot.port === null;
      }

      if (key === 'secure') {
        return snapshot.secure === null;
      }

      return !snapshot[key as keyof Pick<SmtpSnapshot, 'host' | 'from'>];
    });

  const authIncomplete = Boolean(snapshot.user) !== Boolean(snapshot.pass);
  const invalidPort = snapshot.port !== null && (snapshot.port <= 0 || snapshot.port > 65535);
  const invalidFrom = snapshot.from !== null && !snapshot.from.includes('@');

  return {
    operational: missingFields.length === 0 && !authIncomplete && !invalidPort && !invalidFrom,
    missingFields,
    authIncomplete,
    invalidPort,
    invalidFrom,
  };
}

function buildEnvironmentSnapshot(): SmtpSnapshot {
  return {
    host: normalizeOptionalValue(env.SMTP_HOST),
    port: normalizeOptionalNumber(env.SMTP_PORT),
    secure: env.SMTP_HOST ? env.SMTP_SECURE : null,
    user: normalizeOptionalValue(env.SMTP_USER),
    pass: normalizeOptionalValue(env.SMTP_PASS),
    from: normalizeOptionalValue(env.SMTP_FROM),
    replyTo: normalizeOptionalValue(env.SMTP_REPLY_TO),
    lastError: null,
    hasAnyValue: [env.SMTP_HOST, env.SMTP_PORT, env.SMTP_USER, env.SMTP_PASS, env.SMTP_FROM, env.SMTP_REPLY_TO].some((value) => value !== undefined && value !== null && String(value).trim() !== ''),
    masked: {
      user: secretService.maskSecretValue(env.SMTP_USER ?? null),
      pass: secretService.maskSecretValue(env.SMTP_PASS ?? null),
    },
  };
}

async function buildDatabaseSnapshot(): Promise<SmtpSnapshot> {
  const [host, port, secure, from, replyTo, lastError, user, pass, userMasked, passMasked] = await Promise.all([
    systemSettingsService.getSetting(settingKeys.host, 'global'),
    systemSettingsService.getSetting(settingKeys.port, 'global'),
    systemSettingsService.getSetting(settingKeys.secure, 'global'),
    systemSettingsService.getSetting(settingKeys.from, 'global'),
    systemSettingsService.getSetting(settingKeys.replyTo, 'global'),
    systemSettingsService.getSetting(settingKeys.lastError, 'global'),
    secretService.getSecret(secretKeys.user, 'global').catch(() => null),
    secretService.getSecret(secretKeys.pass, 'global').catch(() => null),
    secretService.getMaskedSecret(secretKeys.user, 'global'),
    secretService.getMaskedSecret(secretKeys.pass, 'global'),
  ]);

  return {
    host: normalizeOptionalValue(host?.value ?? null),
    port: normalizeOptionalNumber(port?.value ?? null),
    secure: parseOptionalBoolean(secure?.value ?? null),
    user: normalizeOptionalValue(user),
    pass: normalizeOptionalValue(pass),
    from: normalizeOptionalValue(from?.value ?? null),
    replyTo: normalizeOptionalValue(replyTo?.value ?? null),
    lastError: normalizeOptionalValue(lastError?.value ?? null),
    hasAnyValue: [host?.value, port?.value, secure?.value, from?.value, replyTo?.value, lastError?.value, user, pass].some((value) => Boolean(normalizeOptionalValue(value == null ? null : String(value)))),
    masked: {
      user: userMasked?.maskedValue ?? null,
      pass: passMasked?.maskedValue ?? null,
    },
  };
}

export function validateSmtpImportCandidate(candidate: SmtpSnapshot, options: { hasEncryptionKey: boolean }) {
  const validation = validateSnapshot(candidate);

  if (!options.hasEncryptionKey) {
    return {
      ok: false as const,
      errorCode: 'MISSING_ENCRYPTION_KEY' as const,
      errorMessage: 'SYSTEM_SECRET_ENCRYPTION_KEY no está configurada. No se puede importar SMTP a DB cifrada.',
      candidate,
    };
  }

  if (!candidate.hasAnyValue || !validation.operational) {
    return {
      ok: false as const,
      errorCode: 'ENV_IMPORT_INVALID' as const,
      errorMessage: 'Las variables SMTP_* del entorno están incompletas o contienen valores inválidos. No se importaron a DB.',
      candidate,
      validation,
    };
  }

  return {
    ok: true as const,
    candidate,
  };
}

export function resolveSmtpConfigFromSnapshots(input: { database: SmtpSnapshot; environment: SmtpSnapshot }): ResolvedSmtpConfig {
  const databaseValidation = validateSnapshot(input.database);
  const environmentValidation = validateSnapshot(input.environment);

  if (input.database.hasAnyValue) {
    return {
      source: 'database',
      operational: databaseValidation.operational,
      host: input.database.host,
      port: input.database.port,
      secure: input.database.secure,
      user: input.database.user,
      pass: input.database.pass,
      from: input.database.from,
      replyTo: input.database.replyTo,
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
      host: input.environment.host,
      port: input.environment.port,
      secure: input.environment.secure,
      user: input.environment.user,
      pass: input.environment.pass,
      from: input.environment.from,
      replyTo: input.environment.replyTo,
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
    host: null,
    port: null,
    secure: null,
    user: null,
    pass: null,
    from: null,
    replyTo: null,
    lastError: input.database.lastError,
    databaseConfigured: false,
    environmentFallbackAvailable: false,
    warningCode: null,
    warningMessage: null,
    errorCode: 'MISSING_CONFIGURATION',
    errorMessage: MISSING_CONFIGURATION_ERROR,
    masked: {
      user: null,
      pass: null,
    },
    sources: buildSourceMap('missing'),
  };
}

export async function resolveSmtpRuntimeConfig() {
  const [database, environment] = await Promise.all([
    buildDatabaseSnapshot(),
    Promise.resolve(buildEnvironmentSnapshot()),
  ]);

  return resolveSmtpConfigFromSnapshots({ database, environment });
}

export async function getMaskedSmtpRuntimeConfig() {
  const config = await resolveSmtpRuntimeConfig();

  return {
    source: config.source,
    sourceLabel: config.source === 'database' ? 'DB_ENCRYPTED' : config.source === 'environment_fallback' ? 'ENVIRONMENT_FALLBACK' : 'MISSING',
    operational: config.operational,
    host: config.host,
    port: config.port,
    secure: config.secure,
    from: config.from,
    replyTo: config.replyTo,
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
      user: { maskedValue: config.masked.user, lastFour: config.user?.slice(-4) ?? null },
      pass: { maskedValue: config.masked.pass, lastFour: config.pass?.slice(-4) ?? null },
    },
  };
}

export function validateSmtpEnvImportCandidate() {
  return validateSmtpImportCandidate(buildEnvironmentSnapshot(), {
    hasEncryptionKey: Boolean(env.SYSTEM_SECRET_ENCRYPTION_KEY),
  });
}

export async function importSmtpConfigFromEnv(input?: { replaceExisting?: boolean; updatedByUserId?: string | null }) {
  const validation = validateSmtpEnvImportCandidate();
  if (!validation.ok) {
    const error = new Error(validation.errorMessage);
    error.name = validation.errorCode;
    throw error;
  }

  const current = await resolveSmtpRuntimeConfig();
  if (current.databaseConfigured && !input?.replaceExisting) {
    const error = new Error('Ya existe una configuración SMTP activa en DB. Confirmá el reemplazo explícito para sobrescribirla con valores desde .env.');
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
    [settingKeys.host, candidate.host],
    [settingKeys.port, candidate.port === null ? null : String(candidate.port)],
    [settingKeys.secure, candidate.secure === null ? null : String(candidate.secure)],
    [settingKeys.from, candidate.from],
    [settingKeys.replyTo, candidate.replyTo],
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
    [secretKeys.user, candidate.user],
    [secretKeys.pass, candidate.pass],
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
      action: input?.replaceExisting ? 'SMTP_ENV_IMPORTED_WITH_REPLACE' : 'SMTP_ENV_IMPORTED',
      entityType: 'SmtpConfig',
      entityId: 'global',
      metadataJson: { source: '.env' },
    },
  });

  return getMaskedSmtpRuntimeConfig();
}

export async function storeSmtpLastError(message: string, updatedByUserId?: string | null) {
  await systemSettingsService.setSetting({
    key: settingKeys.lastError,
    value: message,
    category: 'communications',
    environment: 'global',
    updatedByUserId,
  });
}

export async function getSmtpOperationalStatus() {
  const config = await resolveSmtpRuntimeConfig();
  return {
    available: config.operational,
    source: config.source,
    errorMessage: config.errorMessage,
    warningMessage: config.warningMessage,
  };
}

function createTransport(config: ResolvedSmtpConfig) {
  if (!config.operational || !config.host || config.port === null || config.secure === null) {
    return null;
  }

  if (env.APP_ENV === 'test' || process.env.NODE_ENV === 'test') {
    return nodemailer.createTransport({ jsonTransport: true });
  }

  return nodemailer.createTransport({
    host: config.host,
    port: config.port,
    secure: config.secure,
    auth: config.user && config.pass ? { user: config.user, pass: config.pass } : undefined,
  });
}

export async function sendSmtpMail(input: {
  to: string;
  subject: string;
  text: string;
  html?: string;
  from?: string;
  replyTo?: string;
}) {
  const config = await resolveSmtpRuntimeConfig();
  if (!config.operational || (!config.from && !input.from)) {
    const error = new Error(config.errorMessage ?? 'SMTP no está configurado.');
    error.name = config.errorCode ?? 'MISSING_CONFIGURATION';
    throw error;
  }

  const transporter = createTransport(config);
  if (!transporter) {
    const error = new Error(config.errorMessage ?? 'SMTP no está configurado.');
    error.name = config.errorCode ?? 'MISSING_CONFIGURATION';
    throw error;
  }

  return transporter.sendMail({
    from: input.from ?? config.from ?? undefined,
    replyTo: input.replyTo ?? config.replyTo ?? undefined,
    to: input.to,
    subject: input.subject,
    text: input.text,
    html: input.html,
  });
}

export async function testSmtpDelivery(input: { to: string }) {
  const result = await sendSmtpMail({
    to: input.to,
    subject: 'Prueba SMTP desde Superadmin',
    text: 'Este es un email de prueba enviado desde la configuración segura del sistema.',
    html: '<p>Este es un email de prueba enviado desde la configuración segura del sistema.</p>',
  });

  return {
    acceptedCount: result.accepted.length,
    rejectedCount: result.rejected.length,
    pendingCount: Array.isArray(result.pending) ? result.pending.length : 0,
    messageId: result.messageId ?? null,
  };
}

export { ENV_FALLBACK_TOOLTIP as SMTP_ENV_FALLBACK_TOOLTIP, ENV_FALLBACK_WARNING as SMTP_ENV_FALLBACK_WARNING, secretKeys as smtpSecretKeys, settingKeys as smtpSettingKeys };