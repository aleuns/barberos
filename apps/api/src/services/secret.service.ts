import crypto from 'node:crypto';
import { Prisma } from '@prisma/client';
import { prisma } from '../lib/prisma';
import { env } from '../lib/env';

const DEFAULT_ALGORITHM = 'aes-256-gcm';

type SecretEnvironment = 'sandbox' | 'production' | 'global' | string;

function requireMasterKey() {
  if (!env.SYSTEM_SECRET_ENCRYPTION_KEY) {
    throw new Error('SYSTEM_SECRET_ENCRYPTION_KEY no está configurada.');
  }

  return crypto.createHash('sha256').update(env.SYSTEM_SECRET_ENCRYPTION_KEY, 'utf8').digest();
}

function encryptSecretValue(value: string) {
  const key = requireMasterKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv(DEFAULT_ALGORITHM, key, iv);
  const encrypted = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();

  return {
    encryptedValue: encrypted.toString('base64'),
    iv: iv.toString('base64'),
    authTag: authTag.toString('base64'),
    algorithm: DEFAULT_ALGORITHM,
  };
}

function decryptSecretValue(input: { encryptedValue: string; iv: string; authTag: string; algorithm: string }) {
  const key = requireMasterKey();
  const decipher = crypto.createDecipheriv(input.algorithm, key, Buffer.from(input.iv, 'base64')) as crypto.DecipherGCM;
  decipher.setAuthTag(Buffer.from(input.authTag, 'base64'));
  const decrypted = Buffer.concat([
    decipher.update(Buffer.from(input.encryptedValue, 'base64')),
    decipher.final(),
  ]);

  return decrypted.toString('utf8');
}

function maskSecretValue(value?: string | null) {
  if (!value) {
    return null;
  }

  if (value.length <= 8) {
    return `${value.slice(0, 2)}***${value.slice(-1)}`;
  }

  return `${value.slice(0, 4)}***${value.slice(-4)}`;
}

function lastFour(value?: string | null) {
  if (!value) {
    return null;
  }

  return value.slice(-4);
}

async function auditSecretChange(input: {
  actorUserId?: string | null;
  action: 'SYSTEM_SECRET_SET' | 'SYSTEM_SECRET_ROTATED' | 'SYSTEM_SECRET_DELETED';
  key: string;
  category: string;
  environment: string;
  lastFour?: string | null;
}) {
  await prisma.technicalAuditLog.create({
    data: {
      actorUserId: input.actorUserId ?? null,
      action: input.action,
      entityType: 'SystemSecret',
      entityId: `${input.key}:${input.environment}`,
      metadataJson: {
        key: input.key,
        category: input.category,
        environment: input.environment,
        lastFour: input.lastFour ?? null,
      },
    },
  });
}

export const secretService = {
  async setSecret(input: {
    key: string;
    value: string;
    category: string;
    environment: SecretEnvironment;
    updatedByUserId?: string | null;
    metadataJson?: Record<string, unknown> | null;
  }) {
    const encrypted = encryptSecretValue(input.value);
    const record = await prisma.systemSecret.upsert({
      where: {
        key_environment: {
          key: input.key,
          environment: input.environment,
        },
      },
      update: {
        encryptedValue: encrypted.encryptedValue,
        iv: encrypted.iv,
        authTag: encrypted.authTag,
        algorithm: encrypted.algorithm,
        category: input.category,
        lastFour: lastFour(input.value),
        metadataJson: input.metadataJson === undefined ? undefined : input.metadataJson as Prisma.InputJsonValue,
        updatedByUserId: input.updatedByUserId ?? null,
      },
      create: {
        key: input.key,
        encryptedValue: encrypted.encryptedValue,
        iv: encrypted.iv,
        authTag: encrypted.authTag,
        algorithm: encrypted.algorithm,
        category: input.category,
        environment: input.environment,
        lastFour: lastFour(input.value),
        metadataJson: input.metadataJson === undefined ? undefined : input.metadataJson as Prisma.InputJsonValue,
        updatedByUserId: input.updatedByUserId ?? null,
      },
    });

    await auditSecretChange({
      actorUserId: input.updatedByUserId ?? null,
      action: 'SYSTEM_SECRET_SET',
      key: input.key,
      category: input.category,
      environment: input.environment,
      lastFour: record.lastFour,
    });

    return record;
  },

  async getSecret(key: string, environment: SecretEnvironment) {
    const secret = await prisma.systemSecret.findUnique({
      where: {
        key_environment: {
          key,
          environment,
        },
      },
    });

    if (!secret) {
      return null;
    }

    return decryptSecretValue(secret);
  },

  async getMaskedSecret(key: string, environment: SecretEnvironment) {
    const secret = await prisma.systemSecret.findUnique({
      where: {
        key_environment: {
          key,
          environment,
        },
      },
      select: {
        id: true,
        key: true,
        environment: true,
        category: true,
        lastFour: true,
        createdAt: true,
        updatedAt: true,
      },
    });

    if (!secret) {
      return null;
    }

    return {
      ...secret,
      maskedValue: maskSecretValue(secret.lastFour ? `****${secret.lastFour}` : null),
    };
  },

  async rotateSecret(input: {
    key: string;
    value: string;
    category: string;
    environment: SecretEnvironment;
    updatedByUserId?: string | null;
    metadataJson?: Record<string, unknown> | null;
  }) {
    const record = await this.setSecret(input);
    await auditSecretChange({
      actorUserId: input.updatedByUserId ?? null,
      action: 'SYSTEM_SECRET_ROTATED',
      key: input.key,
      category: input.category,
      environment: input.environment,
      lastFour: record.lastFour,
    });
    return record;
  },

  async deleteSecret(key: string, environment: SecretEnvironment, updatedByUserId?: string | null) {
    const existing = await prisma.systemSecret.findUnique({
      where: {
        key_environment: {
          key,
          environment,
        },
      },
    });

    if (!existing) {
      return null;
    }

    await prisma.systemSecret.delete({
      where: {
        key_environment: {
          key,
          environment,
        },
      },
    });

    await auditSecretChange({
      actorUserId: updatedByUserId ?? null,
      action: 'SYSTEM_SECRET_DELETED',
      key,
      category: existing.category,
      environment,
      lastFour: existing.lastFour,
    });

    return true;
  },

  maskSecretValue,
};

export type SecretService = typeof secretService;