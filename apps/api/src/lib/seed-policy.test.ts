import assert from 'node:assert/strict';
import test from 'node:test';
import {
  assertDemoSeedAllowed,
  assertDevSeedAllowed,
  assertStrongSeedPassword,
  assertStrongSuperadminPassword,
  assertSuperadminSeedAllowed,
  resolveDemoPassword,
  resolveSeedEnvironment,
  resolveSuperadminEmail,
  resolveSuperadminPassword,
  splitDisplayName,
  validateSuperadminPassword,
} from './seed-policy';

test('resolveSeedEnvironment maps app envs safely', () => {
  assert.equal(resolveSeedEnvironment({ APP_ENV: 'production' }), 'production');
  assert.equal(resolveSeedEnvironment({ APP_ENV: 'staging' }), 'staging');
  assert.equal(resolveSeedEnvironment({ NODE_ENV: 'development' }), 'development');
});

test('validateSuperadminPassword rejects weak passwords', () => {
  assert.equal(validateSuperadminPassword('weakpass').ok, false);
  assert.equal(validateSuperadminPassword('StrongPassword12!').ok, true);
});

test('assertStrongSuperadminPassword throws for weak passwords', () => {
  assert.throws(() => assertStrongSuperadminPassword('1234'));
  assert.doesNotThrow(() => assertStrongSuperadminPassword('Segura1234!Aa'));
});

test('assertStrongSeedPassword can be reused for demo credentials', () => {
  assert.throws(() => assertStrongSeedPassword('demo1234', 'La contraseña demo'));
  assert.doesNotThrow(() => assertStrongSeedPassword('DemoSegura123!Aa', 'La contraseña demo'));
});

test('assertSuperadminSeedAllowed blocks production without explicit flags', () => {
  assert.throws(() => assertSuperadminSeedAllowed('production', { allowProduction: false }));
  assert.doesNotThrow(() => assertSuperadminSeedAllowed('production', { allowProduction: true }));
});

test('assertDemoSeedAllowed enforces staging and production flags', () => {
  assert.throws(() => assertDemoSeedAllowed('staging', {
    allowStaging: false,
    allowProduction: false,
    backupConfirmed: false,
    demoPasswordDefined: false,
  }));
  assert.doesNotThrow(() => assertDemoSeedAllowed('staging', {
    allowStaging: true,
    allowProduction: false,
    backupConfirmed: false,
    demoPasswordDefined: false,
  }));
  assert.throws(() => assertDemoSeedAllowed('production', {
    allowStaging: true,
    allowProduction: true,
    backupConfirmed: false,
    demoPasswordDefined: true,
  }));
  assert.throws(() => assertDemoSeedAllowed('production', {
    allowStaging: true,
    allowProduction: true,
    backupConfirmed: true,
    demoPasswordDefined: false,
  }));
  assert.doesNotThrow(() => assertDemoSeedAllowed('production', {
    allowStaging: true,
    allowProduction: true,
    backupConfirmed: true,
    demoPasswordDefined: true,
  }));
});

test('assertDevSeedAllowed blocks non development environments', () => {
  assert.throws(() => assertDevSeedAllowed('production'));
  assert.doesNotThrow(() => assertDevSeedAllowed('staging'));
  assert.doesNotThrow(() => assertDevSeedAllowed('development'));
});

test('resolve credential env aliases prioritizes ADMIN_* and explicit demo vars', () => {
  assert.equal(resolveSuperadminEmail({ SUPERADMIN_EMAIL: 'legacy@example.com', ADMIN_EMAIL: 'primary@example.com' }), 'primary@example.com');
  assert.equal(resolveSuperadminPassword({ SUPERADMIN_PASSWORD: 'legacy', ADMIN_PASSWORD: 'primary' }), 'primary');
  assert.equal(resolveDemoPassword({ DEMO_SEED_PASSWORD: 'legacy-demo', DEMO_PASSWORD: 'primary-demo' }), 'primary-demo');
});

test('splitDisplayName generates sensible nombre y apellido', () => {
  assert.deepEqual(splitDisplayName('Administrador Sistema'), { nombre: 'Administrador', apellido: 'Sistema' });
  assert.deepEqual(splitDisplayName('Admin'), { nombre: 'Admin', apellido: 'Sistema' });
});