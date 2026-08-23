import { z } from 'zod';
import dotenv from 'dotenv';
import path from 'node:path';
import { createHash } from 'node:crypto';

const trackedSecretKeys = ['JWT_SECRET', 'SYSTEM_SECRET_ENCRYPTION_KEY'] as const;

type TrackedSecretKey = (typeof trackedSecretKeys)[number];

type RuntimeSecretSource = {
  type: 'process' | 'env_file' | 'missing';
  label: string;
  fingerprint: string | null;
};

function parseWebOrigins(value?: string) {
  if (!value) {
    return [];
  }

  return value
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);
}

const cwd = process.cwd();
const requestedAppEnv = process.env.APP_ENV?.trim() || process.env.NODE_ENV?.trim() || '';
const envSuffix = requestedAppEnv && requestedAppEnv !== 'development' ? `.${requestedAppEnv}` : '';

const specificEnvCandidates = envSuffix
  ? [
  path.resolve(cwd, `.env${envSuffix}.local`),
  path.resolve(cwd, `apps/api/.env${envSuffix}.local`),
  path.resolve(cwd, `../../.env${envSuffix}.local`),
  path.resolve(__dirname, `../../.env${envSuffix}.local`),
  path.resolve(__dirname, `../../../../.env${envSuffix}.local`),
      path.resolve(cwd, `.env${envSuffix}`),
      path.resolve(cwd, `apps/api/.env${envSuffix}`),
      path.resolve(cwd, `../../.env${envSuffix}`),
      path.resolve(__dirname, `../../.env${envSuffix}`),
      path.resolve(__dirname, `../../../../.env${envSuffix}`),
    ]
  : [];

const defaultEnvCandidates = [
  path.resolve(cwd, '.env.local'),
  path.resolve(cwd, 'apps/api/.env.local'),
  path.resolve(cwd, '../../.env.local'),
  path.resolve(__dirname, '../../.env.local'),
  path.resolve(__dirname, '../../../../.env.local'),
  path.resolve(cwd, '.env'),
  path.resolve(cwd, 'apps/api/.env'),
  path.resolve(cwd, '../../.env'),
  path.resolve(__dirname, '../../.env'),
  path.resolve(__dirname, '../../../../.env'),
];

const envCandidates = [...specificEnvCandidates, ...defaultEnvCandidates];

const loadedEnvFiles: string[] = [];
const trackedSecretSources: Record<TrackedSecretKey, RuntimeSecretSource> = {
  JWT_SECRET: { type: 'missing', label: 'No configurado', fingerprint: null },
  SYSTEM_SECRET_ENCRYPTION_KEY: { type: 'missing', label: 'No configurado', fingerprint: null },
};

function secretFingerprint(value: string) {
  return createHash('sha256').update(value).digest('hex').slice(0, 8).toUpperCase();
}

function formatEnvPathLabel(envPath: string) {
  const relativeToCwd = path.relative(cwd, envPath);
  return relativeToCwd && !relativeToCwd.startsWith('..') ? relativeToCwd : envPath;
}

for (const key of trackedSecretKeys) {
  const currentValue = process.env[key];
  if (typeof currentValue === 'string' && currentValue.trim().length > 0) {
    trackedSecretSources[key] = {
      type: 'process',
      label: 'Entorno del proceso',
      fingerprint: secretFingerprint(currentValue),
    };
  }
}

for (const envPath of envCandidates) {
  const result = dotenv.config({ path: envPath, override: false });
  if (result.error || !result.parsed) {
    continue;
  }

  loadedEnvFiles.push(formatEnvPathLabel(envPath));

  for (const key of trackedSecretKeys) {
    if (trackedSecretSources[key].type !== 'missing') {
      continue;
    }

    const fileValue = result.parsed[key];
    const runtimeValue = process.env[key];
    if (typeof fileValue === 'string' && fileValue.trim().length > 0 && runtimeValue === fileValue) {
      trackedSecretSources[key] = {
        type: 'env_file',
        label: formatEnvPathLabel(envPath),
        fingerprint: secretFingerprint(fileValue),
      };
    }
  }
}

const normalizedProcessEnv = Object.fromEntries(
  Object.entries(process.env).map(([key, value]) => [
    key,
    typeof value === 'string' && value.trim() === '' ? undefined : value,
  ]),
);

const envSchema = z.object({
  DATABASE_URL: z.string().min(1),
  JWT_SECRET: z.string().min(8),
  PORT: z.coerce.number().default(4000),
  APP_ENV: z.string().optional(),
  APP_VERSION: z.string().optional(),
  GIT_SHA: z.string().optional(),
  BUILD_DATE: z.string().optional(),
  WEB_ORIGIN: z.string().url(),
  WEB_ORIGINS: z.string().optional(),
  API_PUBLIC_URL: z.string().url().optional(),
  PUBLIC_MARKETING_URL: z.string().url().optional(),
  SITEMAP_BASE_URL: z.string().url().optional(),
  LOCAL_DISABLE_SUPERADMIN_2FA_RESTRICTION: z.union([z.literal('true'), z.literal('false')]).optional(),
  BACKUP_DIR: z.string().optional(),
  BACKUP_SCHEDULE_ENABLED: z.union([z.literal('true'), z.literal('false')]).optional(),
  BACKUP_SCHEDULE_CRON: z.string().optional(),
  BACKUP_SCHEDULE_TIME: z.string().optional(),
  BACKUP_SCHEDULE_TIMEZONE: z.string().optional(),
  BACKUP_EXPECTED_INTERVAL_HOURS: z.coerce.number().int().positive().optional(),
  BACKUP_WARNING_AFTER_HOURS: z.coerce.number().int().positive().optional(),
  BACKUP_ERROR_AFTER_HOURS: z.coerce.number().int().positive().optional(),
  BACKUP_RESTORE_TEST_WARNING_DAYS: z.coerce.number().int().positive().optional(),
  BACKUP_RETENTION_DAYS: z.coerce.number().int().positive().optional(),
  BACKUP_MIN_KEEP: z.coerce.number().int().min(1).optional(),
  BACKUP_DATABASE_NAME: z.string().optional(),
  BACKUP_DATABASE_USER: z.string().optional(),
  BACKUP_MANUAL_RUN_ENABLED: z.union([z.literal('true'), z.literal('false')]).optional(),
  BACKUP_CRON_ENABLED: z.union([z.literal('true'), z.literal('false')]).optional(),
  BACKUP_CRON_INSTALLED: z.union([z.literal('true'), z.literal('false')]).optional(),
  BACKUP_DOCKER_COMPOSE_FILE: z.string().optional(),
  BACKUP_ENV_FILE: z.string().optional(),
  BACKUP_POSTGRES_SERVICE: z.string().optional(),
  SMTP_HOST: z.string().min(1).optional(),
  SMTP_PORT: z.coerce.number().optional(),
  SMTP_SECURE: z.union([z.literal('true'), z.literal('false')]).optional(),
  SMTP_USER: z.string().min(1).optional(),
  SMTP_PASS: z.string().min(1).optional(),
  SMTP_FROM: z.string().min(1).optional(),
  SMTP_REPLY_TO: z.string().min(1).optional(),
  WHATSAPP_PROVIDER: z.enum(['META_CLOUD']).optional(),
  WHATSAPP_ENABLED: z.union([z.literal('true'), z.literal('false')]).optional(),
  WHATSAPP_PHONE_NUMBER_ID: z.string().min(1).optional(),
  WHATSAPP_BUSINESS_ACCOUNT_ID: z.string().min(1).optional(),
  WHATSAPP_ACCESS_TOKEN: z.string().min(1).optional(),
  WHATSAPP_VERIFY_TOKEN: z.string().min(1).optional(),
  WHATSAPP_APP_SECRET: z.string().min(1).optional(),
  WHATSAPP_EMBEDDED_SIGNUP_APP_SECRET: z.string().min(1).optional(),
  WHATSAPP_EMBEDDED_SIGNUP_APP_ID: z.string().min(1).optional(),
  WHATSAPP_EMBEDDED_SIGNUP_CONFIG_ID: z.string().min(1).optional(),
  WHATSAPP_GRAPH_API_VERSION: z.string().min(1).optional(),
  WHATSAPP_WEBHOOK_URL: z.string().url().optional(),
  WHATSAPP_OUTBOUND_RECIPIENT_ALIASES: z.string().min(2).optional(),
  DEVOPS_WORKER_TOKENS: z.string().min(2).optional(),
  SYSTEM_SECRET_ENCRYPTION_KEY: z.string().min(16).optional(),
  EMAIL_VERIFICATION_URL: z.string().url().optional(),
  MARKETING_DISCOVERY_PROVIDER: z.enum(['MOCK', 'GOOGLE_PLACES']).optional(),
  GOOGLE_PLACES_API_KEY: z.string().min(1).optional(),
  GOOGLE_PLACES_BASE_URL: z.string().url().optional(),
  WAHA_API_URL: z.string().url().optional(),
  WAHA_API_KEY: z.string().min(1).optional(),
  PLAN_INITIAL_MONTHLY: z.string().optional(),
  PLAN_INITIAL_ANNUAL: z.string().optional(),
  PLAN_PROFESSIONAL_MONTHLY: z.string().optional(),
  PLAN_PROFESSIONAL_ANNUAL: z.string().optional(),
  PLAN_MULTI_BRANCH_MONTHLY: z.string().optional(),
  PLAN_MULTI_BRANCH_ANNUAL: z.string().optional(),
  REBILL_ENABLED: z.union([z.literal('true'), z.literal('false')]).optional(),
  REBILL_ENV: z.enum(['sandbox', 'production']).optional(),
  REBILL_API_BASE_URL: z.string().url().optional(),
  REBILL_CHECKOUT_BASE_URL: z.string().url().optional(),
  REBILL_SECRET_KEY: z.string().min(1).optional(),
  REBILL_PUBLIC_KEY: z.string().min(1).optional(),
  REBILL_WEBHOOK_SECRET: z.string().min(1).optional(),
  REBILL_WEBHOOK_URL: z.string().url().optional(),
  ALLOW_REBILL_PLAN_SYNC: z.union([z.literal('true'), z.literal('false')]).optional(),
  MERCADOPAGO_ENV: z.enum(['sandbox', 'production']).optional(),
  MERCADOPAGO_ACCESS_TOKEN: z.string().min(1).optional(),
  MERCADOPAGO_PUBLIC_KEY: z.string().min(1).optional(),
  MERCADOPAGO_CLIENT_SECRET: z.string().min(1).optional(),
  MERCADOPAGO_WEBHOOK_SECRET: z.string().min(1).optional(),
  MERCADOPAGO_SELLER_USER_ID: z.string().min(1).optional(),
  MERCADOPAGO_BACK_URL: z.string().optional(),
  MERCADOPAGO_ENABLED_COUNTRIES: z.string().optional(),
  MERCADOPAGO_SUCCESS_URL: z.string().url().optional(),
  MERCADOPAGO_PENDING_URL: z.string().url().optional(),
  MERCADOPAGO_FAILURE_URL: z.string().url().optional(),
  MERCADOPAGO_NOTIFICATION_URL: z.string().url().optional(),
  MERCADOPAGO_WEBHOOK_URL: z.string().url().optional(),
  MERCADOPAGO_PROFESSIONAL_PRICE: z.string().optional(),
  MERCADOPAGO_MULTI_BRANCH_PRICE: z.string().optional(),
  MERCADOPAGO_HIGH_RISK_RETRY_COOLDOWN_HOURS: z.coerce.number().int().positive().optional(),
  MERCADOPAGO_RECURRING_CREATE_PENDING_ENABLED: z.union([z.literal('true'), z.literal('false')]).optional(),
  MERCADO_PAGO_ACCESS_TOKEN: z.string().min(1).optional(),
  MP_STRICT_CREDENTIAL_VALIDATION: z.union([z.literal('true'), z.literal('false')]).optional(),
  MERCADO_PAGO_PROFESSIONAL_PRICE: z.string().optional(),
  MERCADO_PAGO_MULTI_BRANCH_PRICE: z.string().optional(),
});

const parsedEnv = envSchema.parse(normalizedProcessEnv);

const webOrigins = parsedEnv.WEB_ORIGINS
  ? z.array(z.string().url()).parse(parseWebOrigins(parsedEnv.WEB_ORIGINS))
  : [parsedEnv.WEB_ORIGIN];

export const env = {
  ...parsedEnv,
  APP_ENV: parsedEnv.APP_ENV ?? 'development',
  APP_VERSION: parsedEnv.APP_VERSION,
  GIT_SHA: parsedEnv.GIT_SHA,
  BUILD_DATE: parsedEnv.BUILD_DATE,
  LOCAL_DISABLE_SUPERADMIN_2FA_RESTRICTION: parsedEnv.LOCAL_DISABLE_SUPERADMIN_2FA_RESTRICTION === 'true' && (parsedEnv.APP_ENV ?? 'development') === 'development',
  SYSTEM_SECRET_ENCRYPTION_KEY: parsedEnv.SYSTEM_SECRET_ENCRYPTION_KEY,
  REBILL_ENABLED: parsedEnv.REBILL_ENABLED === 'true',
  REBILL_ENV: parsedEnv.REBILL_ENV ?? 'sandbox',
  REBILL_API_BASE_URL: parsedEnv.REBILL_API_BASE_URL ?? 'https://api.rebill.com/v3',
  REBILL_CHECKOUT_BASE_URL: parsedEnv.REBILL_CHECKOUT_BASE_URL,
  REBILL_SECRET_KEY: parsedEnv.REBILL_SECRET_KEY,
  REBILL_PUBLIC_KEY: parsedEnv.REBILL_PUBLIC_KEY,
  REBILL_WEBHOOK_SECRET: parsedEnv.REBILL_WEBHOOK_SECRET,
  REBILL_WEBHOOK_URL: parsedEnv.REBILL_WEBHOOK_URL ?? (parsedEnv.API_PUBLIC_URL ? `${parsedEnv.API_PUBLIC_URL}/api/payments/rebill/webhook` : undefined),
  ALLOW_REBILL_PLAN_SYNC: parsedEnv.ALLOW_REBILL_PLAN_SYNC === 'true',
  MERCADOPAGO_ENV: parsedEnv.MERCADOPAGO_ENV ?? 'sandbox',
  MERCADOPAGO_ACCESS_TOKEN: parsedEnv.MERCADOPAGO_ACCESS_TOKEN ?? parsedEnv.MERCADO_PAGO_ACCESS_TOKEN,
  MERCADOPAGO_PUBLIC_KEY: parsedEnv.MERCADOPAGO_PUBLIC_KEY,
  MERCADOPAGO_CLIENT_SECRET: parsedEnv.MERCADOPAGO_CLIENT_SECRET,
  MERCADOPAGO_WEBHOOK_SECRET: parsedEnv.MERCADOPAGO_WEBHOOK_SECRET,
  MERCADOPAGO_BACK_URL: parsedEnv.MERCADOPAGO_BACK_URL,
  MERCADOPAGO_ENABLED_COUNTRIES: parsedEnv.MERCADOPAGO_ENABLED_COUNTRIES,
  MERCADOPAGO_SUCCESS_URL: parsedEnv.MERCADOPAGO_SUCCESS_URL ?? `${parsedEnv.WEB_ORIGIN}/payment/success`,
  MERCADOPAGO_PENDING_URL: parsedEnv.MERCADOPAGO_PENDING_URL ?? `${parsedEnv.WEB_ORIGIN}/payment/pending`,
  MERCADOPAGO_FAILURE_URL: parsedEnv.MERCADOPAGO_FAILURE_URL ?? `${parsedEnv.WEB_ORIGIN}/payment/failure`,
  MERCADOPAGO_NOTIFICATION_URL: parsedEnv.MERCADOPAGO_NOTIFICATION_URL ?? parsedEnv.MERCADOPAGO_WEBHOOK_URL ?? (parsedEnv.API_PUBLIC_URL ? `${parsedEnv.API_PUBLIC_URL}/api/payments/mercado-pago/webhook` : undefined),
  MERCADOPAGO_WEBHOOK_URL: parsedEnv.MERCADOPAGO_NOTIFICATION_URL ?? parsedEnv.MERCADOPAGO_WEBHOOK_URL ?? (parsedEnv.API_PUBLIC_URL ? `${parsedEnv.API_PUBLIC_URL}/api/payments/mercado-pago/webhook` : undefined),
  MERCADOPAGO_PROFESSIONAL_PRICE: parsedEnv.MERCADOPAGO_PROFESSIONAL_PRICE ?? parsedEnv.MERCADO_PAGO_PROFESSIONAL_PRICE ?? parsedEnv.PLAN_PROFESSIONAL_MONTHLY,
  MERCADOPAGO_MULTI_BRANCH_PRICE: parsedEnv.MERCADOPAGO_MULTI_BRANCH_PRICE ?? parsedEnv.MERCADO_PAGO_MULTI_BRANCH_PRICE ?? parsedEnv.PLAN_MULTI_BRANCH_MONTHLY,
  MERCADOPAGO_HIGH_RISK_RETRY_COOLDOWN_HOURS: parsedEnv.MERCADOPAGO_HIGH_RISK_RETRY_COOLDOWN_HOURS ?? 24,
  MERCADOPAGO_RECURRING_CREATE_PENDING_ENABLED: parsedEnv.MERCADOPAGO_RECURRING_CREATE_PENDING_ENABLED === 'true',
  MP_STRICT_CREDENTIAL_VALIDATION: parsedEnv.MP_STRICT_CREDENTIAL_VALIDATION === 'true',
  WEB_ORIGINS_LIST: webOrigins,
  PUBLIC_MARKETING_URL: parsedEnv.PUBLIC_MARKETING_URL,
  SITEMAP_BASE_URL: parsedEnv.SITEMAP_BASE_URL,
  BACKUP_DIR: parsedEnv.BACKUP_DIR ?? '/home/ubuntu/backups/barber-manager',
  BACKUP_SCHEDULE_ENABLED: parsedEnv.BACKUP_SCHEDULE_ENABLED !== 'false',
  BACKUP_SCHEDULE_CRON: parsedEnv.BACKUP_SCHEDULE_CRON ?? '0 3 * * *',
  BACKUP_SCHEDULE_TIME: parsedEnv.BACKUP_SCHEDULE_TIME ?? '03:00',
  BACKUP_SCHEDULE_TIMEZONE: parsedEnv.BACKUP_SCHEDULE_TIMEZONE ?? 'America/Argentina/Buenos_Aires',
  BACKUP_EXPECTED_INTERVAL_HOURS: parsedEnv.BACKUP_EXPECTED_INTERVAL_HOURS ?? 24,
  BACKUP_WARNING_AFTER_HOURS: parsedEnv.BACKUP_WARNING_AFTER_HOURS ?? 30,
  BACKUP_ERROR_AFTER_HOURS: parsedEnv.BACKUP_ERROR_AFTER_HOURS ?? 48,
  BACKUP_RESTORE_TEST_WARNING_DAYS: parsedEnv.BACKUP_RESTORE_TEST_WARNING_DAYS ?? 30,
  BACKUP_RETENTION_DAYS: parsedEnv.BACKUP_RETENTION_DAYS ?? 14,
  BACKUP_MIN_KEEP: parsedEnv.BACKUP_MIN_KEEP ?? 3,
  BACKUP_DATABASE_NAME: parsedEnv.BACKUP_DATABASE_NAME ?? 'barberia_manager',
  BACKUP_DATABASE_USER: parsedEnv.BACKUP_DATABASE_USER ?? 'barberia',
  BACKUP_MANUAL_RUN_ENABLED: parsedEnv.BACKUP_MANUAL_RUN_ENABLED === 'true',
  BACKUP_CRON_ENABLED: parsedEnv.BACKUP_CRON_ENABLED !== 'false',
  BACKUP_CRON_INSTALLED: parsedEnv.BACKUP_CRON_INSTALLED === undefined ? null : parsedEnv.BACKUP_CRON_INSTALLED === 'true',
  BACKUP_DOCKER_COMPOSE_FILE: parsedEnv.BACKUP_DOCKER_COMPOSE_FILE ?? '/home/ubuntu/barber-manager/docker-compose.prod.yml',
  BACKUP_ENV_FILE: parsedEnv.BACKUP_ENV_FILE ?? '/home/ubuntu/barber-manager/.env.production',
  BACKUP_POSTGRES_SERVICE: parsedEnv.BACKUP_POSTGRES_SERVICE ?? 'postgres',
  SMTP_PORT: parsedEnv.SMTP_PORT ?? 587,
  SMTP_SECURE: parsedEnv.SMTP_SECURE === 'true',
  SMTP_REPLY_TO: parsedEnv.SMTP_REPLY_TO,
  WHATSAPP_PROVIDER: parsedEnv.WHATSAPP_PROVIDER ?? 'META_CLOUD',
  WHATSAPP_ENABLED: parsedEnv.WHATSAPP_ENABLED === 'true',
  WHATSAPP_PHONE_NUMBER_ID: parsedEnv.WHATSAPP_PHONE_NUMBER_ID,
  WHATSAPP_BUSINESS_ACCOUNT_ID: parsedEnv.WHATSAPP_BUSINESS_ACCOUNT_ID,
  WHATSAPP_ACCESS_TOKEN: parsedEnv.WHATSAPP_ACCESS_TOKEN,
  WHATSAPP_VERIFY_TOKEN: parsedEnv.WHATSAPP_VERIFY_TOKEN,
  WHATSAPP_APP_SECRET: parsedEnv.WHATSAPP_APP_SECRET,
  WHATSAPP_EMBEDDED_SIGNUP_APP_SECRET: parsedEnv.WHATSAPP_EMBEDDED_SIGNUP_APP_SECRET,
  WHATSAPP_EMBEDDED_SIGNUP_APP_ID: parsedEnv.WHATSAPP_EMBEDDED_SIGNUP_APP_ID,
  WHATSAPP_EMBEDDED_SIGNUP_CONFIG_ID: parsedEnv.WHATSAPP_EMBEDDED_SIGNUP_CONFIG_ID,
  WHATSAPP_GRAPH_API_VERSION: parsedEnv.WHATSAPP_GRAPH_API_VERSION ?? 'v25.0',
  WHATSAPP_WEBHOOK_URL: parsedEnv.WHATSAPP_WEBHOOK_URL ?? (parsedEnv.API_PUBLIC_URL ? `${parsedEnv.API_PUBLIC_URL}/api/communications/whatsapp/webhook` : undefined),
  WHATSAPP_OUTBOUND_RECIPIENT_ALIASES: parsedEnv.WHATSAPP_OUTBOUND_RECIPIENT_ALIASES,
  DEVOPS_WORKER_TOKENS: parsedEnv.DEVOPS_WORKER_TOKENS,
  EMAIL_VERIFICATION_URL: parsedEnv.EMAIL_VERIFICATION_URL ?? `${parsedEnv.WEB_ORIGIN}/verify-email`,
  MARKETING_DISCOVERY_PROVIDER: parsedEnv.MARKETING_DISCOVERY_PROVIDER ?? 'MOCK',
  GOOGLE_PLACES_API_KEY: parsedEnv.GOOGLE_PLACES_API_KEY,
  GOOGLE_PLACES_BASE_URL: parsedEnv.GOOGLE_PLACES_BASE_URL ?? 'https://places.googleapis.com/v1',
  WAHA_API_URL: parsedEnv.WAHA_API_URL,
  WAHA_API_KEY: parsedEnv.WAHA_API_KEY,
};

export const envDiagnostics = {
  loadedEnvFiles,
  secretSources: trackedSecretSources,
};
