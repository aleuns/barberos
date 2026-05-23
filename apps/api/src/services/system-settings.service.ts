import { Prisma } from '@prisma/client';
import { prisma } from '../lib/prisma';

export const systemSettingsService = {
  async getSetting(key: string, environment?: string | null) {
    return prisma.systemSetting.findUnique({
      where: {
        key_environment: {
          key,
          environment: environment ?? 'global',
        },
      },
    });
  },

  async setSetting(input: {
    key: string;
    value: string;
    category?: string | null;
    environment?: string | null;
    updatedByUserId?: string | null;
    metadataJson?: Record<string, unknown> | null;
  }) {
    const record = await prisma.systemSetting.upsert({
      where: {
        key_environment: {
          key: input.key,
          environment: input.environment ?? 'global',
        },
      },
      update: {
        value: input.value,
        category: input.category ?? undefined,
        metadataJson: input.metadataJson === undefined ? undefined : input.metadataJson as Prisma.InputJsonValue,
        updatedByUserId: input.updatedByUserId ?? null,
      },
      create: {
        key: input.key,
        value: input.value,
        category: input.category ?? null,
        environment: input.environment ?? 'global',
        metadataJson: input.metadataJson === undefined ? undefined : input.metadataJson as Prisma.InputJsonValue,
        updatedByUserId: input.updatedByUserId ?? null,
      },
    });

    await prisma.technicalAuditLog.create({
      data: {
        actorUserId: input.updatedByUserId ?? null,
        action: 'SYSTEM_SETTING_UPDATED',
        entityType: 'SystemSetting',
        entityId: `${record.key}:${record.environment}`,
        metadataJson: {
          key: record.key,
          category: record.category,
          environment: record.environment,
        },
      },
    });

    return record;
  },

  async deleteSetting(key: string, environment?: string | null, updatedByUserId?: string | null) {
    const existing = await prisma.systemSetting.findUnique({
      where: {
        key_environment: {
          key,
          environment: environment ?? 'global',
        },
      },
    });

    if (!existing) {
      return null;
    }

    await prisma.systemSetting.delete({
      where: {
        key_environment: {
          key,
          environment: environment ?? 'global',
        },
      },
    });

    await prisma.technicalAuditLog.create({
      data: {
        actorUserId: updatedByUserId ?? null,
        action: 'SYSTEM_SETTING_DELETED',
        entityType: 'SystemSetting',
        entityId: `${existing.key}:${existing.environment}`,
        metadataJson: {
          key: existing.key,
          category: existing.category,
          environment: existing.environment,
        },
      },
    });

    return true;
  },
};

export type SystemSettingsService = typeof systemSettingsService;