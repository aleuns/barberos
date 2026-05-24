import crypto from 'node:crypto';
import { env } from './env';

type TrustedDeviceInput = {
  deviceLabel?: string | null;
  userAgent?: string | null;
  ip?: string | null;
};

const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const TOTP_STEP_SECONDS = 30;
const TOTP_DIGITS = 6;
const RECOVERY_CODE_COUNT = 8;
const TRUSTED_DEVICE_TTL_DAYS = 30;
const EMAIL_OTP_TTL_MINUTES = 10;
const LOGIN_CHALLENGE_TTL_MINUTES = 10;
const TOTP_SETUP_TTL_MINUTES = 10;

function getEncryptionKey() {
  if (!env.SYSTEM_SECRET_ENCRYPTION_KEY) {
    throw new Error('Configurá SYSTEM_SECRET_ENCRYPTION_KEY para habilitar 2FA con app Authenticator.');
  }

  return crypto.createHash('sha256').update(env.SYSTEM_SECRET_ENCRYPTION_KEY).digest();
}

export function encryptText(value: string) {
  const key = getEncryptionKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();

  return [iv.toString('base64url'), authTag.toString('base64url'), encrypted.toString('base64url')].join('.');
}

export function decryptText(value: string) {
  const [ivBase64, authTagBase64, encryptedBase64] = value.split('.');
  if (!ivBase64 || !authTagBase64 || !encryptedBase64) {
    throw new Error('El secreto 2FA almacenado no tiene un formato válido.');
  }

  const key = getEncryptionKey();
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(ivBase64, 'base64url'));
  decipher.setAuthTag(Buffer.from(authTagBase64, 'base64url'));
  const decrypted = Buffer.concat([
    decipher.update(Buffer.from(encryptedBase64, 'base64url')),
    decipher.final(),
  ]);

  return decrypted.toString('utf8');
}

function encodeBase32(buffer: Buffer) {
  let bits = 0;
  let value = 0;
  let output = '';

  for (const byte of buffer) {
    value = (value << 8) | byte;
    bits += 8;

    while (bits >= 5) {
      output += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }

  if (bits > 0) {
    output += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  }

  return output;
}

function decodeBase32(input: string) {
  const normalized = input.toUpperCase().replace(/=+$/g, '').replace(/[^A-Z2-7]/g, '');
  let bits = 0;
  let value = 0;
  const output: number[] = [];

  for (const char of normalized) {
    const index = BASE32_ALPHABET.indexOf(char);
    if (index === -1) {
      continue;
    }

    value = (value << 5) | index;
    bits += 5;

    if (bits >= 8) {
      output.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }

  return Buffer.from(output);
}

export function generateTotpSecret() {
  return encodeBase32(crypto.randomBytes(20));
}

function hotp(secret: string, counter: number) {
  const key = decodeBase32(secret);
  const buffer = Buffer.alloc(8);
  buffer.writeUInt32BE(Math.floor(counter / 0x100000000), 0);
  buffer.writeUInt32BE(counter % 0x100000000, 4);
  const digest = crypto.createHmac('sha1', key).update(buffer).digest();
  const offset = digest[digest.length - 1] & 0x0f;
  const binary = ((digest[offset] & 0x7f) << 24)
    | ((digest[offset + 1] & 0xff) << 16)
    | ((digest[offset + 2] & 0xff) << 8)
    | (digest[offset + 3] & 0xff);

  return String(binary % (10 ** TOTP_DIGITS)).padStart(TOTP_DIGITS, '0');
}

export function generateTotpCode(secret: string, now = Date.now()) {
  const counter = Math.floor(now / 1000 / TOTP_STEP_SECONDS);
  return hotp(secret, counter);
}

export function verifyTotpCode(secret: string, code: string, now = Date.now(), window = 1) {
  const sanitizedCode = code.replace(/\s+/g, '');
  const counter = Math.floor(now / 1000 / TOTP_STEP_SECONDS);

  for (let offset = -window; offset <= window; offset += 1) {
    if (hotp(secret, counter + offset) === sanitizedCode) {
      return true;
    }
  }

  return false;
}

export function buildOtpAuthUri(input: { secret: string; email: string; issuer?: string }) {
  const issuer = input.issuer?.trim() || 'Barberos';
  const label = `${issuer}:${input.email}`;
  const params = new URLSearchParams({
    secret: input.secret,
    issuer,
    algorithm: 'SHA1',
    digits: String(TOTP_DIGITS),
    period: String(TOTP_STEP_SECONDS),
  });

  return `otpauth://totp/${encodeURIComponent(label)}?${params.toString()}`;
}

function sanitizeRecoveryCode(code: string) {
  return code.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
}

function hashToken(value: string) {
  return crypto.createHash('sha256').update(value).digest('hex');
}

function buildRecoveryCode() {
  const raw = crypto.randomBytes(6).toString('base64url').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 10);
  return `${raw.slice(0, 5)}-${raw.slice(5, 10)}`;
}

export function generateRecoveryCodes() {
  const codes = Array.from({ length: RECOVERY_CODE_COUNT }, () => buildRecoveryCode());
  return {
    codes,
    hashes: codes.map((item) => hashToken(sanitizeRecoveryCode(item))),
  };
}

export function consumeRecoveryCode(input: { hashes: string[]; code: string }) {
  const sanitized = sanitizeRecoveryCode(input.code);
  const hash = hashToken(sanitized);
  const index = input.hashes.findIndex((item) => item === hash);

  if (index === -1) {
    return { ok: false, remainingHashes: input.hashes };
  }

  return {
    ok: true,
    remainingHashes: input.hashes.filter((_, currentIndex) => currentIndex !== index),
  };
}

export function generateEmailOtpCode() {
  return String(crypto.randomInt(0, 1000000)).padStart(6, '0');
}

export function hashOpaqueToken(value: string) {
  return hashToken(value);
}

export function generateTrustedDeviceToken() {
  return crypto.randomBytes(32).toString('base64url');
}

export function buildTrustedDeviceRecord(input: TrustedDeviceInput = {}) {
  const token = generateTrustedDeviceToken();
  const tokenHash = hashOpaqueToken(token);
  const expiresAt = new Date(Date.now() + TRUSTED_DEVICE_TTL_DAYS * 24 * 60 * 60 * 1000);

  return {
    rawToken: token,
    tokenHash,
    expiresAt,
    deviceLabel: input.deviceLabel?.trim() || null,
    userAgent: input.userAgent?.trim() || null,
    ip: input.ip?.trim() || null,
  };
}

export function resolveLoginChallengeExpiry() {
  return new Date(Date.now() + LOGIN_CHALLENGE_TTL_MINUTES * 60 * 1000);
}

export function resolveTotpSetupExpiry() {
  return new Date(Date.now() + TOTP_SETUP_TTL_MINUTES * 60 * 1000);
}

export function resolveEmailOtpExpiry() {
  return new Date(Date.now() + EMAIL_OTP_TTL_MINUTES * 60 * 1000);
}

export function maskEmail(value: string) {
  const [localPart, domain] = value.split('@');
  if (!localPart || !domain) {
    return value;
  }

  const visiblePrefix = localPart.slice(0, 2);
  const hidden = Math.max(localPart.length - visiblePrefix.length, 1);
  return `${visiblePrefix}${'*'.repeat(hidden)}@${domain}`;
}
