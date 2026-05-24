import assert from 'node:assert/strict';
import test from 'node:test';
import { applyTestEnvOverrides } from '../scripts/test-env';

applyTestEnvOverrides();

process.env.SYSTEM_SECRET_ENCRYPTION_KEY = 'test-system-secret-encryption-key-123456';
process.env.SMTP_HOST = 'smtp.env.example';
process.env.SMTP_PORT = '587';
process.env.SMTP_SECURE = 'false';
process.env.SMTP_USER = 'smtp-user@example.com';
process.env.SMTP_PASS = 'smtp-pass-123456';
process.env.SMTP_FROM = 'Barberos <no-reply@example.com>';
process.env.SMTP_REPLY_TO = 'reply@example.com';

let service: typeof import('./smtp-config.service');
let prisma: typeof import('../lib/prisma').prisma;

const secretKeys = ['smtp.user', 'smtp.pass'] as const;
const settingKeys = ['smtp.host', 'smtp.port', 'smtp.secure', 'smtp.from', 'smtp.reply_to', 'smtp.last_error'] as const;

async function cleanupSmtpConfig() {
  await prisma.systemSecret.deleteMany({ where: { key: { in: [...secretKeys] } } });
  await prisma.systemSetting.deleteMany({ where: { key: { in: [...settingKeys] } } });
  await prisma.technicalAuditLog.deleteMany({
    where: {
      OR: [
        { entityType: 'SystemSecret' },
        { entityType: 'SystemSetting' },
        { entityType: 'SmtpConfig' },
      ],
    },
  });
}

function makeSnapshot(overrides: Partial<Parameters<typeof service.resolveSmtpConfigFromSnapshots>[0]['database']>) {
  return {
    host: null,
    port: null,
    secure: null,
    user: null,
    pass: null,
    from: null,
    replyTo: null,
    lastError: null,
    hasAnyValue: false,
    masked: {
      user: null,
      pass: null,
    },
    ...overrides,
  };
}

test.beforeEach(async () => {
  if (!service || !prisma) {
    service = await import('./smtp-config.service');
    ({ prisma } = await import('../lib/prisma'));
  }

  await cleanupSmtpConfig();
});

test.after(async () => {
  await cleanupSmtpConfig();
  await prisma.$disconnect();
});

test('uses environment fallback when DB is absent and env is complete', () => {
  const resolved = service.resolveSmtpConfigFromSnapshots({
    database: makeSnapshot({ hasAnyValue: false }),
    environment: makeSnapshot({
      hasAnyValue: true,
      host: 'smtp.env.example',
      port: 587,
      secure: false,
      user: 'smtp-user@example.com',
      pass: 'smtp-pass-123456',
      from: 'Barberos <no-reply@example.com>',
      replyTo: 'reply@example.com',
      masked: {
        user: 'smtp***.com',
        pass: 'smtp***3456',
      },
    }),
  });

  assert.equal(resolved.source, 'environment_fallback');
  assert.equal(resolved.operational, true);
  assert.equal(resolved.warningCode, 'ENVIRONMENT_FALLBACK');
});

test('does not silently fall back to env when DB config exists but is invalid', () => {
  const resolved = service.resolveSmtpConfigFromSnapshots({
    database: makeSnapshot({
      hasAnyValue: true,
      host: 'smtp.db.example',
      port: 587,
      secure: false,
      user: 'smtp-user@example.com',
      pass: null,
      from: 'Barberos <no-reply@example.com>',
    }),
    environment: makeSnapshot({
      hasAnyValue: true,
      host: 'smtp.env.example',
      port: 587,
      secure: false,
      user: 'smtp-user@example.com',
      pass: 'smtp-pass-123456',
      from: 'Barberos <no-reply@example.com>',
    }),
  });

  assert.equal(resolved.source, 'database');
  assert.equal(resolved.operational, false);
  assert.equal(resolved.errorCode, 'DATABASE_INVALID');
});

test('import from env creates encrypted DB config and blocks overwrite without replace', async () => {
  const imported = await service.importSmtpConfigFromEnv();

  assert.equal(imported.source, 'database');
  assert.equal(imported.operational, true);
  assert.notEqual(imported.secrets.pass.maskedValue, process.env.SMTP_PASS);

  const secretRecord = await prisma.systemSecret.findUnique({
    where: {
      key_environment: {
        key: 'smtp.pass',
        environment: 'global',
      },
    },
  });
  assert.ok(secretRecord);
  assert.notEqual(secretRecord?.encryptedValue, process.env.SMTP_PASS);

  await assert.rejects(
    () => service.importSmtpConfigFromEnv(),
    /configuración SMTP activa en DB/i,
  );
});