import os from 'node:os';
import path from 'node:path';
import dotenv from 'dotenv';

function loadEnvCandidates() {
  const cwd = process.cwd();
  const candidates = [
    path.resolve(cwd, '.env.test'),
    path.resolve(cwd, 'apps/api/.env.test'),
    path.resolve(cwd, '../../.env.test'),
    path.resolve(__dirname, '../../.env.test'),
    path.resolve(cwd, '.env'),
    path.resolve(cwd, 'apps/api/.env'),
    path.resolve(cwd, '../../.env'),
    path.resolve(__dirname, '../../.env'),
  ];

  for (const envPath of candidates) {
    dotenv.config({ path: envPath, override: false });
  }
}

function isSafeLocalDatabaseUrl(value: string) {
  try {
    const parsed = new URL(value);
    return ['localhost', '127.0.0.1'].includes(parsed.hostname);
  } catch {
    return false;
  }
}

function deriveLocalTestDatabaseUrl(value: string) {
  const parsed = new URL(value);
  const databaseName = parsed.pathname.replace(/^\//, '');

  if (!databaseName) {
    throw new Error('No pudimos derivar una base de datos de test desde DATABASE_URL.');
  }

  parsed.pathname = `/${databaseName.endsWith('_test') ? databaseName : `${databaseName}_test`}`;
  return parsed.toString();
}

export function assertTestDatabaseUrl(value: string) {
  const parsed = new URL(value);
  const hostname = parsed.hostname;
  const databaseName = parsed.pathname.replace(/^\//, '');

  const hostSafe = ['localhost', '127.0.0.1'].includes(hostname);
  const nameTest = databaseName.endsWith('_test');

  if (!hostSafe || !nameTest) {
    throw new Error(
      `La base de tests debe ser local (localhost/127.0.0.1) y llamarse *_test para permitir operaciones destructivas. Recibida: host=${hostname}, db=${databaseName}. Configurá TEST_DATABASE_URL apuntando a una base de test descartable; nunca a dev ni a producción.`,
    );
  }
}

export function applyTestEnvOverrides() {
  loadEnvCandidates();

  const explicitTestDatabaseUrl = process.env.TEST_DATABASE_URL ?? process.env.DATABASE_URL_TEST;
  const fallbackDatabaseUrl = process.env.DATABASE_URL;
  const databaseUrl = explicitTestDatabaseUrl
    ?? (fallbackDatabaseUrl && isSafeLocalDatabaseUrl(fallbackDatabaseUrl) ? deriveLocalTestDatabaseUrl(fallbackDatabaseUrl) : fallbackDatabaseUrl);

  if (!databaseUrl) {
    throw new Error('No encontramos TEST_DATABASE_URL, DATABASE_URL_TEST ni DATABASE_URL para correr los tests de API.');
  }

  if (!explicitTestDatabaseUrl && !isSafeLocalDatabaseUrl(databaseUrl)) {
    throw new Error('DATABASE_URL solo puede usarse como fallback de tests si apunta a una base local segura. Configurá TEST_DATABASE_URL o DATABASE_URL_TEST.');
  }

  const testWebOrigin = process.env.TEST_WEB_ORIGIN ?? 'http://localhost:5174';
  const testBackupDir = process.env.TEST_BACKUP_DIR ?? path.join(os.tmpdir(), 'barberos-api-tests-backups');

  process.env.NODE_ENV = 'test';
  process.env.APP_ENV = process.env.APP_ENV ?? 'test';
  process.env.DATABASE_URL = databaseUrl;
  process.env.TEST_DATABASE_URL = databaseUrl;
  process.env.JWT_SECRET = process.env.JWT_SECRET ?? 'test-secret-123';
  process.env.WEB_ORIGIN = testWebOrigin;
  process.env.WEB_ORIGINS = [
    'http://localhost:5173',
    'http://127.0.0.1:5173',
    'http://localhost:5174',
    'http://127.0.0.1:5174',
  ].join(',');
  process.env.EMAIL_VERIFICATION_URL = `${testWebOrigin}/verify-email`;
  process.env.BACKUP_DIR = testBackupDir;
  process.env.BACKUP_CRON_ENABLED = 'true';
  process.env.BACKUP_CRON_INSTALLED = 'true';
  process.env.BACKUP_MANUAL_RUN_ENABLED = 'false';
  process.env.MERCADOPAGO_SUCCESS_URL = `${testWebOrigin}/payment/success`;
  process.env.MERCADOPAGO_PENDING_URL = `${testWebOrigin}/payment/pending`;
  process.env.MERCADOPAGO_FAILURE_URL = `${testWebOrigin}/payment/failure`;
  process.env.SMTP_HOST = process.env.SMTP_HOST ?? 'smtp.test.local';
  process.env.SMTP_PORT = process.env.SMTP_PORT ?? '587';
  process.env.SMTP_SECURE = process.env.SMTP_SECURE ?? 'false';
  process.env.SMTP_USER = process.env.SMTP_USER ?? 'tester@example.com';
  process.env.SMTP_PASS = process.env.SMTP_PASS ?? 'smtp-test-password';
  process.env.SMTP_FROM = process.env.SMTP_FROM ?? 'Barberos Test <no-reply@example.com>';
  process.env.SMTP_REPLY_TO = process.env.SMTP_REPLY_TO ?? 'support@example.com';

  return {
    databaseUrl,
    usedFallbackDatabaseUrl: !explicitTestDatabaseUrl,
    derivedDatabaseUrlFromLocal: !explicitTestDatabaseUrl && databaseUrl !== fallbackDatabaseUrl,
  };
}
