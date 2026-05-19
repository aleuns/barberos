import assert from 'node:assert/strict';
import test from 'node:test';
import {
  assertDemoSeedAllowed,
  assertDevSeedAllowed,
  assertStrongSuperadminPassword,
  assertSuperadminSeedAllowed,
  resolveSeedEnvironment,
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

test('assertSuperadminSeedAllowed blocks production without explicit flags', () => {
  assert.throws(() => assertSuperadminSeedAllowed('production', { allowProduction: false, backupConfirmed: true }));
  assert.throws(() => assertSuperadminSeedAllowed('production', { allowProduction: true, backupConfirmed: false }));
  assert.doesNotThrow(() => assertSuperadminSeedAllowed('production', { allowProduction: true, backupConfirmed: true }));
});

test('assertDemoSeedAllowed enforces staging and production flags', () => {
  assert.throws(() => assertDemoSeedAllowed('staging', {
    allowStaging: false,
    allowProduction: false,
    backupConfirmed: false,
    acknowledgedRisk: false,
  }));
  assert.doesNotThrow(() => assertDemoSeedAllowed('staging', {
    allowStaging: true,
    allowProduction: false,
    backupConfirmed: false,
    acknowledgedRisk: false,
  }));
  assert.throws(() => assertDemoSeedAllowed('production', {
    allowStaging: true,
    allowProduction: true,
    backupConfirmed: false,
    acknowledgedRisk: true,
  }));
  assert.doesNotThrow(() => assertDemoSeedAllowed('production', {
    allowStaging: true,
    allowProduction: true,
    backupConfirmed: true,
    acknowledgedRisk: true,
  }));
});

test('assertDevSeedAllowed blocks non development environments', () => {
  assert.throws(() => assertDevSeedAllowed('production'));
  assert.throws(() => assertDevSeedAllowed('staging'));
  assert.doesNotThrow(() => assertDevSeedAllowed('development'));
});

test('splitDisplayName generates sensible nombre y apellido', () => {
  assert.deepEqual(splitDisplayName('Administrador Sistema'), { nombre: 'Administrador', apellido: 'Sistema' });
  assert.deepEqual(splitDisplayName('Admin'), { nombre: 'Admin', apellido: 'Sistema' });
});