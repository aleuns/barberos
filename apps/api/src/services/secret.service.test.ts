import assert from 'node:assert/strict';
import test from 'node:test';
import { secretService } from './secret.service';

test('maskSecretValue never returns the full secret for long credentials', () => {
  const secret = 'APP_USR-1234567890abcdef';
  const masked = secretService.maskSecretValue(secret);

  assert.notEqual(masked, secret);
  assert.equal(masked, 'APP_***cdef');
});

test('maskSecretValue keeps null values hidden', () => {
  assert.equal(secretService.maskSecretValue(null), null);
});