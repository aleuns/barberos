import assert from 'node:assert/strict';
import test from 'node:test';
import { applyTestEnvOverrides } from '../scripts/test-env';

applyTestEnvOverrides();

process.env.SYSTEM_SECRET_ENCRYPTION_KEY = 'test-system-secret-encryption-key-123456';
process.env.MERCADOPAGO_ENV = 'sandbox';
process.env.MERCADOPAGO_ACCESS_TOKEN = 'TEST-APP_USR-dbfirst-token-123456789';
process.env.MERCADOPAGO_PUBLIC_KEY = 'TEST-public-key-123456789';
process.env.MERCADOPAGO_SELLER_USER_ID = '1234567890';
process.env.MERCADOPAGO_BACK_URL = 'https://api.barberos.fashion/api/payments/mercado-pago/return';
process.env.MERCADOPAGO_SUCCESS_URL = 'https://app.barberos.fashion/payment/success';
process.env.MERCADOPAGO_FAILURE_URL = 'https://app.barberos.fashion/payment/failure';
process.env.MERCADOPAGO_PENDING_URL = 'https://app.barberos.fashion/payment/pending';
process.env.MERCADOPAGO_NOTIFICATION_URL = 'https://api.barberos.fashion/api/payments/mercado-pago/webhook';
process.env.MERCADOPAGO_ENABLED_COUNTRIES = 'AR,UY,CL';

let service: typeof import('./mercadopago-config.service');
let prisma: typeof import('../lib/prisma').prisma;

const secretKeys = [
  'mercadopago.access_token',
  'mercadopago.public_key',
  'mercadopago.client_secret',
  'mercadopago.webhook_secret',
] as const;

const settingKeys = [
  'mercadopago.env',
  'mercadopago.seller_user_id',
  'mercadopago.back_url',
  'mercadopago.notification_url',
  'mercadopago.success_url',
  'mercadopago.failure_url',
  'mercadopago.pending_url',
  'mercadopago.enabled_countries',
  'mercadopago.last_error',
] as const;

async function cleanupMercadoPagoConfig() {
  await prisma.systemSecret.deleteMany({ where: { key: { in: [...secretKeys] } } });
  await prisma.systemSetting.deleteMany({ where: { key: { in: [...settingKeys] } } });
  await prisma.technicalAuditLog.deleteMany({
    where: {
      OR: [
        { entityType: 'SystemSecret' },
        { entityType: 'SystemSetting' },
        { entityType: 'MercadoPagoConfig' },
      ],
    },
  });
}

function makeSnapshot(overrides: Partial<Parameters<typeof service.resolveMercadoPagoConfigFromSnapshots>[0]['database']>) {
  return {
    environment: 'sandbox',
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
    enabledCountries: ['AR'],
    lastError: null,
    hasAnyValue: false,
    masked: {
      accessToken: null,
      publicKey: null,
      clientSecret: null,
      webhookSecret: null,
      sellerUserId: null,
    },
    ...overrides,
  };
}

test.beforeEach(async () => {
  if (!service || !prisma) {
    service = await import('./mercadopago-config.service');
    ({ prisma } = await import('../lib/prisma'));
  }

  await cleanupMercadoPagoConfig();
});

test.after(async () => {
  await cleanupMercadoPagoConfig();
  await prisma.$disconnect();
});

test('uses database when DB config exists even if env fallback is complete', () => {
  const resolved = service.resolveMercadoPagoConfigFromSnapshots({
    database: makeSnapshot({
      hasAnyValue: true,
      accessToken: 'db-token',
      publicKey: 'db-public',
      sellerUserId: 'db-seller',
      backUrl: 'https://db.example/return',
      successUrl: 'https://db.example/success',
      failureUrl: 'https://db.example/failure',
      pendingUrl: 'https://db.example/pending',
      masked: { accessToken: 'db-t***oken', publicKey: 'db-p***blic', clientSecret: null, webhookSecret: null, sellerUserId: 'db***er' },
    }),
    environment: makeSnapshot({
      hasAnyValue: true,
      accessToken: 'env-token',
      publicKey: 'env-public',
      sellerUserId: 'env-seller',
      backUrl: 'https://env.example/return',
      successUrl: 'https://env.example/success',
      failureUrl: 'https://env.example/failure',
      pendingUrl: 'https://env.example/pending',
    }),
    strictCredentialValidation: false,
  });

  assert.equal(resolved.source, 'database');
  assert.equal(resolved.operational, true);
  assert.equal(resolved.accessToken, 'db-token');
  assert.equal(resolved.warningMessage, null);
});

test('uses environment fallback when DB is absent and env is complete', () => {
  const resolved = service.resolveMercadoPagoConfigFromSnapshots({
    database: makeSnapshot({ hasAnyValue: false }),
    environment: makeSnapshot({
      hasAnyValue: true,
      accessToken: 'env-token',
      publicKey: 'env-public',
      sellerUserId: 'env-seller',
      backUrl: 'https://env.example/return',
      successUrl: 'https://env.example/success',
      failureUrl: 'https://env.example/failure',
      pendingUrl: 'https://env.example/pending',
      masked: { accessToken: 'env-***oken', publicKey: 'env-***blic', clientSecret: null, webhookSecret: null, sellerUserId: 'en***er' },
    }),
    strictCredentialValidation: false,
  });

  assert.equal(resolved.source, 'environment_fallback');
  assert.equal(resolved.operational, true);
  assert.equal(resolved.warningCode, 'ENVIRONMENT_FALLBACK');
  assert.match(resolved.warningMessage ?? '', /variables de entorno/i);
});

test('does not silently fall back to env when DB config exists but is invalid', () => {
  const resolved = service.resolveMercadoPagoConfigFromSnapshots({
    database: makeSnapshot({
      hasAnyValue: true,
      accessToken: 'db-token',
      publicKey: null,
      sellerUserId: 'db-seller',
      backUrl: 'https://db.example/return',
      successUrl: 'https://db.example/success',
      failureUrl: 'https://db.example/failure',
      pendingUrl: 'https://db.example/pending',
    }),
    environment: makeSnapshot({
      hasAnyValue: true,
      accessToken: 'env-token',
      publicKey: 'env-public',
      sellerUserId: 'env-seller',
      backUrl: 'https://env.example/return',
      successUrl: 'https://env.example/success',
      failureUrl: 'https://env.example/failure',
      pendingUrl: 'https://env.example/pending',
    }),
    strictCredentialValidation: true,
  });

  assert.equal(resolved.source, 'database');
  assert.equal(resolved.operational, false);
  assert.equal(resolved.errorCode, 'DATABASE_INVALID');
  assert.equal(resolved.accessToken, 'db-token');
});

test('does not import placeholders and fails without master key', () => {
  const placeholderCandidate = makeSnapshot({
    hasAnyValue: true,
    accessToken: 'TEST-TU_ACCESS_TOKEN_COMPLETO',
    publicKey: 'TEST-TU_PUBLIC_KEY_COMPLETA',
    sellerUserId: 'TU_USER_ID_VENDEDOR_TEST',
    backUrl: 'https://api.barberos.fashion/api/payments/mercado-pago/return',
    successUrl: 'https://app.barberos.fashion/payment/success',
    failureUrl: 'https://app.barberos.fashion/payment/failure',
    pendingUrl: 'https://app.barberos.fashion/payment/pending',
  });

  const placeholderValidation = service.validateMercadoPagoImportCandidate(placeholderCandidate, { hasEncryptionKey: true });
  assert.equal(placeholderValidation.ok, false);
  assert.equal(placeholderValidation.errorCode, 'ENV_IMPORT_INVALID');

  const missingKeyValidation = service.validateMercadoPagoImportCandidate(makeSnapshot({
    hasAnyValue: true,
    accessToken: 'TEST-valid-token-123',
    publicKey: 'TEST-valid-public-123',
    sellerUserId: '123456',
    backUrl: 'https://api.barberos.fashion/api/payments/mercado-pago/return',
    successUrl: 'https://app.barberos.fashion/payment/success',
    failureUrl: 'https://app.barberos.fashion/payment/failure',
    pendingUrl: 'https://app.barberos.fashion/payment/pending',
  }), { hasEncryptionKey: false });
  assert.equal(missingKeyValidation.ok, false);
  assert.equal(missingKeyValidation.errorCode, 'MISSING_ENCRYPTION_KEY');
});

test('import from env creates encrypted DB config and blocks overwrite without replace', async () => {
  const imported = await service.importMercadoPagoConfigFromEnv();

  assert.equal(imported.source, 'database');
  assert.equal(imported.operational, true);
  assert.notEqual(imported.secrets.accessToken.maskedValue, process.env.MERCADOPAGO_ACCESS_TOKEN);
  assert.equal(imported.warningMessage, null);

  const secretRecord = await prisma.systemSecret.findUnique({
    where: {
      key_environment: {
        key: 'mercadopago.access_token',
        environment: 'sandbox',
      },
    },
  });
  assert.ok(secretRecord);
  assert.notEqual(secretRecord?.encryptedValue, process.env.MERCADOPAGO_ACCESS_TOKEN);

  await assert.rejects(
    () => service.importMercadoPagoConfigFromEnv(),
    /configuración activa en DB/i,
  );
});

test('masked runtime config exposes fallback warning without leaking full token', async () => {
  const config = await service.getMaskedMercadoPagoRuntimeConfig();

  assert.equal(config.source, 'environment_fallback');
  assert.equal(config.operational, true);
  assert.match(config.warningMessage ?? '', /variables de entorno/i);
  assert.notEqual(config.secrets.accessToken.maskedValue, process.env.MERCADOPAGO_ACCESS_TOKEN);
});