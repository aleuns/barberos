import { statfs } from 'node:fs/promises';
import path from 'node:path';
import { FastifyInstance } from 'fastify';
import { accountPlanSchema, accountPlanToPaidPlanId } from '@barberos/shared';
import { AlertSeverity, BackupRunStatus, Prisma, SystemAlertStatus, SystemStatus } from '@prisma/client';
import { z } from 'zod';
import { buildSystemBackupSummary, type BackupTrafficLight } from '../lib/backups';
import { env, envDiagnostics } from '../lib/env';
import { createMercadoPagoRecurringSubscription, summarizeMercadoPagoPreapproval, summarizeMercadoPagoUser } from '../lib/payments';
import { prisma } from '../lib/prisma';
import { findUserForAuth, serializeSession } from './auth';
import { requireAuth } from '../middlewares/auth';
import { requireSuperadmin } from '../middlewares/platform';
import { containsMercadoPagoPlaceholderValue, getMaskedMercadoPagoRuntimeConfig, importMercadoPagoConfigFromEnv, mercadoPagoSecretKeys, mercadoPagoSettingKeys, resolveMercadoPagoRuntimeConfig, storeMercadoPagoLastError, validateMercadoPagoConnection } from '../services/mercadopago-config.service';
import { importPlanPricesFromEnv, listPlanCatalog, recordSubscriptionEvent, resolvePlanCommercialSnapshot } from '../services/plan-catalog.service';
import { secretService } from '../services/secret.service';
import { getMaskedSmtpRuntimeConfig, importSmtpConfigFromEnv, smtpSecretKeys, smtpSettingKeys, storeSmtpLastError, testSmtpDelivery } from '../services/smtp-config.service';
import { systemSettingsService } from '../services/system-settings.service';
import { getSystemVersionSnapshot } from '../services/system-version.service';

const updatePlanCatalogSchema = z.object({
  name: z.string().trim().min(2).optional(),
  description: z.string().trim().max(1000).nullable().optional(),
  active: z.boolean().optional(),
  publiclyAvailable: z.boolean().optional(),
  sortOrder: z.number().int().optional(),
  maxBranches: z.number().int().nullable().optional(),
  maxBarbers: z.number().int().nullable().optional(),
  maxUsers: z.number().int().nullable().optional(),
  amount: z.number().int().nonnegative().optional(),
  monthlyAmount: z.number().int().nonnegative().optional(),
  annualAmount: z.number().int().nonnegative().optional(),
  currency: z.string().trim().min(3).max(3).optional(),
  featuresJson: z.unknown().optional(),
});

const importPlanEnvSchema = z.object({
  replaceExisting: z.boolean().default(false),
});

const restoreAccountSchema = z.object({
  targetPlan: accountPlanSchema.optional(),
  restoreSubscription: z.boolean().default(false),
});

const updateMercadoPagoConfigSchema = z.object({
  environment: z.enum(['sandbox', 'production']).optional(),
  sellerUserId: z.string().trim().min(1).nullable().optional(),
  backUrl: z.string().trim().url().nullable().optional(),
  notificationUrl: z.string().trim().url().nullable().optional(),
  successUrl: z.string().trim().url().nullable().optional(),
  failureUrl: z.string().trim().url().nullable().optional(),
  pendingUrl: z.string().trim().url().nullable().optional(),
  enabledCountries: z.array(z.string().trim().min(2)).optional(),
  accessToken: z.string().trim().min(1).nullable().optional(),
  publicKey: z.string().trim().min(1).nullable().optional(),
  clientSecret: z.string().trim().min(1).nullable().optional(),
  webhookSecret: z.string().trim().min(1).nullable().optional(),
});

const systemMercadoPagoTestSubscriptionSchema = z.object({
  payerEmail: z.string().trim().email(),
  plan: accountPlanSchema,
  businessName: z.string().trim().min(2).max(120),
  countryCode: z.string().trim().min(2).max(2).default('AR'),
});

const importMercadoPagoEnvSchema = z.object({
  replaceExisting: z.boolean().default(false),
});

const updateSmtpConfigSchema = z.object({
  host: z.string().trim().min(1).nullable().optional(),
  port: z.coerce.number().int().positive().max(65535).nullable().optional(),
  secure: z.boolean().nullable().optional(),
  from: z.string().trim().min(3).nullable().optional(),
  replyTo: z.string().trim().email().nullable().optional(),
  user: z.string().trim().min(1).nullable().optional(),
  pass: z.string().trim().min(1).nullable().optional(),
});

const importSmtpEnvSchema = z.object({
  replaceExisting: z.boolean().default(false),
});

const smtpTestSendSchema = z.object({
  to: z.string().trim().email(),
});

type HealthStatus = 'ok' | 'warning' | 'critical';

function startOfToday() {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), now.getDate());
}

function startOfLast24Hours() {
  const now = new Date();
  return new Date(now.getTime() - 24 * 60 * 60 * 1000);
}

function mapSystemStatus(status: SystemStatus | null | undefined) {
  switch (status) {
    case 'CRITICAL':
      return 'critical';
    case 'WARNING':
      return 'warning';
    case 'OK':
    default:
      return 'ok';
  }
}

function mapAlertSeverity(severity: AlertSeverity) {
  switch (severity) {
    case 'CRITICAL':
      return 'critical';
    case 'HIGH':
      return 'high';
    case 'MEDIUM':
      return 'medium';
    case 'LOW':
    default:
      return 'low';
  }
}

function mapAlertStatus(status: SystemAlertStatus) {
  return status === 'ACTIVE' ? 'active' : 'resolved';
}

function mapBackupStatus(status: BackupRunStatus) {
  switch (status) {
    case 'FAILED':
      return 'failed';
    case 'RUNNING':
      return 'running';
    case 'SUCCESS':
    default:
      return 'success';
  }
}

function highestStatus(statuses: HealthStatus[]) {
  if (statuses.includes('critical')) {
    return 'critical';
  }

  if (statuses.includes('warning')) {
    return 'warning';
  }

  return 'ok';
}

function mapTrafficLightToHealthStatus(status: BackupTrafficLight): HealthStatus {
  switch (status) {
    case 'GREEN':
      return 'ok';
    case 'YELLOW':
      return 'warning';
    case 'RED':
      return 'critical';
    case 'UNKNOWN':
    default:
      return 'warning';
  }
}

async function checkDatabaseHealth() {
  const startedAt = Date.now();
  try {
    await prisma.$queryRaw`SELECT 1`;
    const latencyMs = Date.now() - startedAt;
    return {
      status: latencyMs > 1000 ? 'warning' as const : 'ok' as const,
      latencyMs,
      checkedAt: new Date().toISOString(),
    };
  } catch {
    return {
      status: 'critical' as const,
      latencyMs: null,
      checkedAt: new Date().toISOString(),
    };
  }
}

async function checkDiskHealth() {
  try {
    const fsStats = await statfs(path.resolve(process.cwd()));
    const totalBlocks = Number(fsStats.blocks ?? 0);
    const freeBlocks = Number(fsStats.bavail ?? 0);
    const usedBlocks = totalBlocks - freeBlocks;
    const usagePercent = totalBlocks > 0 ? Math.round((usedBlocks / totalBlocks) * 100) : 0;

    return {
      status: usagePercent >= 95 ? 'critical' as const : usagePercent >= 85 ? 'warning' as const : 'ok' as const,
      usagePercent,
    };
  } catch {
    return {
      status: 'warning' as const,
      usagePercent: null,
    };
  }
}

async function getLatestBackup() {
  const runs = await prisma.backupRun.findMany({
    orderBy: { startedAt: 'desc' },
    take: 200,
  });

  const summary = await buildSystemBackupSummary(runs);

  return {
    status: mapTrafficLightToHealthStatus(summary.health.status),
    summary,
  };
}

async function createAuditEntryIfNeeded(input: {
  actorUserId: string;
  action: string;
  entityType: string;
  entityId?: string | null;
  ip?: string | null;
  userAgent?: string | null;
  metadataJson?: unknown;
  dedupeMinutes?: number;
}) {
  const recentSince = new Date(Date.now() - (input.dedupeMinutes ?? 60) * 60 * 1000);
  const recent = await prisma.technicalAuditLog.findFirst({
    where: {
      actorUserId: input.actorUserId,
      action: input.action,
      createdAt: { gte: recentSince },
    },
    select: { id: true },
  });

  if (recent) {
    return;
  }

  await prisma.technicalAuditLog.create({
    data: {
      actorUserId: input.actorUserId,
      action: input.action,
      entityType: input.entityType,
      entityId: input.entityId ?? null,
      ip: input.ip ?? null,
      userAgent: input.userAgent ?? null,
      metadataJson: input.metadataJson === undefined ? undefined : (input.metadataJson ?? Prisma.JsonNull),
    },
  });
}

function extractRequestMetadata(request: FastifyInstance extends never ? never : any) {
  return {
    ip: request.ip ?? null,
    userAgent: typeof request.headers['user-agent'] === 'string' ? request.headers['user-agent'] : null,
  };
}

async function getPaymentsHealth() {
  const lastWebhook = await prisma.technicalAuditLog.findFirst({
    where: {
      action: 'PAYMENTS_WEBHOOK_RECEIVED',
    },
    orderBy: { createdAt: 'desc' },
  });

  const failedPayments = await prisma.accountSubscription.count({
    where: {
      status: {
        in: ['PAYMENT_FAILED', 'PAST_DUE', 'PENDING_PAYMENT'],
      },
    },
  });

  return {
    status: failedPayments > 0 ? 'warning' as const : 'ok' as const,
    lastWebhookAt: lastWebhook?.createdAt.toISOString() ?? null,
  };
}

async function getMetricsSummary() {
  const today = startOfToday();
  const last24Hours = startOfLast24Hours();

  const [activeAccounts, activeUsers, appointmentsToday, salesToday, pendingPayments, errorsLast24Hours] = await Promise.all([
    prisma.cuenta.count({ where: { isActive: true } }),
    prisma.usuario.count({ where: { activo: true } }),
    prisma.turno.count({ where: { fecha: { gte: today } } }),
    prisma.venta.count({ where: { fecha: { gte: today } } }),
    prisma.accountSubscription.count({ where: { status: { in: ['PENDING_PAYMENT', 'PAYMENT_FAILED', 'PAST_DUE'] } } }),
    prisma.technicalAuditLog.count({
      where: {
        createdAt: { gte: last24Hours },
        OR: [
          { action: { startsWith: 'ERROR_' } },
          { action: { startsWith: 'PAYMENTS_' } },
        ],
      },
    }),
  ]);

  return {
    activeAccounts,
    activeUsers,
    appointmentsToday,
    salesToday,
    pendingPayments,
    errorsLast24Hours,
  };
}

function serializeAlert(alert: {
  id: string;
  severity: AlertSeverity;
  component: string;
  title: string;
  message: string;
  status: SystemAlertStatus;
  createdAt: Date;
  resolvedAt: Date | null;
  metadataJson: unknown;
}) {
  return {
    id: alert.id,
    severity: mapAlertSeverity(alert.severity),
    component: alert.component,
    title: alert.title,
    message: alert.message,
    status: mapAlertStatus(alert.status),
    createdAt: alert.createdAt.toISOString(),
    resolvedAt: alert.resolvedAt?.toISOString() ?? null,
    metadataJson: alert.metadataJson ?? null,
  };
}

function serializeBackupRun(backup: {
  id: string;
  status: BackupRunStatus;
  startedAt: Date;
  finishedAt: Date | null;
  sizeBytes: bigint | null;
  destination: string | null;
  errorMessage: string | null;
  checksum: string | null;
  restoreTestedAt: Date | null;
  metadataJson: unknown;
}) {
  return {
    id: backup.id,
    status: mapBackupStatus(backup.status),
    startedAt: backup.startedAt.toISOString(),
    finishedAt: backup.finishedAt?.toISOString() ?? null,
    sizeBytes: backup.sizeBytes ? Number(backup.sizeBytes) : null,
    destination: backup.destination,
    errorMessage: backup.errorMessage,
    checksum: backup.checksum,
    restoreTestedAt: backup.restoreTestedAt?.toISOString() ?? null,
    metadataJson: backup.metadataJson ?? null,
  };
}

function serializeAuditLog(entry: {
  id: string;
  actorUserId: string | null;
  action: string;
  entityType: string;
  entityId: string | null;
  ip: string | null;
  userAgent: string | null;
  createdAt: Date;
  metadataJson: unknown;
}) {
  return {
    id: entry.id,
    actorUserId: entry.actorUserId,
    action: entry.action,
    entityType: entry.entityType,
    entityId: entry.entityId,
    ip: entry.ip,
    userAgent: entry.userAgent,
    createdAt: entry.createdAt.toISOString(),
    metadataJson: entry.metadataJson ?? null,
  };
}

function validateMercadoPagoManualInput(input: {
  sellerUserId?: string | null;
  backUrl?: string | null;
  notificationUrl?: string | null;
  successUrl?: string | null;
  failureUrl?: string | null;
  pendingUrl?: string | null;
  accessToken?: string | null;
  publicKey?: string | null;
  clientSecret?: string | null;
  webhookSecret?: string | null;
}) {
  const placeholderFields = Object.entries(input)
    .filter(([key, value]) => containsMercadoPagoPlaceholderValue(key, value))
    .map(([key]) => key);

  return {
    ok: placeholderFields.length === 0,
    placeholderFields,
  };
}

export async function registerSystemRoutes(app: FastifyInstance) {
  const systemAccess = { preHandler: [requireAuth, requireSuperadmin] };

  app.get('/system/health', systemAccess, async () => {
    const [database, backups, payments, disk, activeAlerts] = await Promise.all([
      checkDatabaseHealth(),
      getLatestBackup(),
      getPaymentsHealth(),
      checkDiskHealth(),
      prisma.systemAlert.count({ where: { status: 'ACTIVE' } }),
    ]);

    const api = {
      status: 'ok' as const,
      checkedAt: new Date().toISOString(),
    };

    return {
      status: highestStatus([api.status, database.status, backups.status, payments.status, disk.status]),
      api,
      database,
      backups: {
        status: backups.summary.health.status,
        label: backups.summary.health.label,
        message: backups.summary.health.message,
        lastBackupAt: backups.summary.items[0]?.createdAt ?? null,
        lastSuccessfulBackupAt: backups.summary.health.lastSuccessfulBackupAt,
        backupAgeHours: backups.summary.health.hoursSinceLastSuccess,
        lastStatus: backups.summary.health.lastBackupStatus,
        backupCount: backups.summary.totalBackups,
        warningMessage: backups.summary.health.warnings[0] ?? null,
        nextExpectedRunAt: backups.summary.schedule.nextExpectedRunAt,
        cronInstalled: backups.summary.schedule.cronInstalled,
        retentionDays: backups.summary.retentionDays,
        minKeep: backups.summary.minKeep,
      },
      payments,
      disk,
      activeAlerts,
    };
  });

  app.get('/system/health/db', systemAccess, async () => {
    return checkDatabaseHealth();
  });

  app.get('/system/health/backups', systemAccess, async () => {
    const backups = await getLatestBackup();
    return {
      schedule: backups.summary.schedule,
      health: backups.summary.health,
      backupDir: backups.summary.backupDir,
      backupDirExists: backups.summary.backupDirExists,
      backupDirAccessible: backups.summary.backupDirAccessible,
      totalBackups: backups.summary.totalBackups,
      totalSizeBytes: backups.summary.totalSizeBytes,
      retentionDays: backups.summary.retentionDays,
      minKeep: backups.summary.minKeep,
      warnings: backups.summary.warnings,
      latestBackup: backups.summary.items[0] ?? null,
    };
  });

  app.get('/system/backups', systemAccess, async (request) => {
    const runs = await prisma.backupRun.findMany({
      orderBy: { startedAt: 'desc' },
      take: 200,
    });

    const summary = await buildSystemBackupSummary(runs);

    await createAuditEntryIfNeeded({
      actorUserId: request.authUser!.id,
      action: 'BACKUP_STATUS_VIEWED',
      entityType: 'BackupDirectory',
      ip: request.ip,
      userAgent: request.headers['user-agent'] ?? null,
      metadataJson: {
        totalBackups: summary.totalBackups,
        status: summary.health.status,
      },
      dedupeMinutes: 15,
    });

    if (summary.health.status === 'RED') {
      await createAuditEntryIfNeeded({
        actorUserId: request.authUser!.id,
        action: 'BACKUP_HEALTH_RED_DETECTED',
        entityType: 'BackupDirectory',
        ip: request.ip,
        userAgent: request.headers['user-agent'] ?? null,
        metadataJson: {
          errors: summary.health.errors,
        },
        dedupeMinutes: 360,
      });
    }

    if (!summary.backupDirExists || !summary.backupDirAccessible) {
      await createAuditEntryIfNeeded({
        actorUserId: request.authUser!.id,
        action: 'BACKUP_DIR_INACCESSIBLE',
        entityType: 'BackupDirectory',
        ip: request.ip,
        userAgent: request.headers['user-agent'] ?? null,
        metadataJson: {
          backupDir: summary.backupDir,
        },
        dedupeMinutes: 360,
      });
    }

    if (summary.health.hoursSinceLastSuccess !== null && summary.health.hoursSinceLastSuccess > summary.schedule.warningAfterHours) {
      await createAuditEntryIfNeeded({
        actorUserId: request.authUser!.id,
        action: 'BACKUP_STALE_DETECTED',
        entityType: 'BackupDirectory',
        ip: request.ip,
        userAgent: request.headers['user-agent'] ?? null,
        metadataJson: {
          hoursSinceLastSuccess: summary.health.hoursSinceLastSuccess,
          warningAfterHours: summary.schedule.warningAfterHours,
        },
        dedupeMinutes: 360,
      });
    }

    return summary;
  });

  app.get('/system/alerts', systemAccess, async (request) => {
    const query = request.query as {
      severity?: 'low' | 'medium' | 'high' | 'critical';
      component?: string;
      status?: 'active' | 'resolved';
    };

    const alerts = await prisma.systemAlert.findMany({
      where: {
        severity: query.severity ? query.severity.toUpperCase() as AlertSeverity : undefined,
        component: query.component ?? undefined,
        status: query.status ? query.status.toUpperCase() as SystemAlertStatus : undefined,
      },
      orderBy: [
        { createdAt: 'desc' },
      ],
    });

    return {
      items: alerts.map(serializeAlert),
    };
  });

  app.patch('/system/alerts/:id/resolve', systemAccess, async (request, reply) => {
    const params = request.params as { id?: string };

    if (!params.id) {
      return reply.badRequest('Falta el identificador de la alerta.');
    }

    const updated = await prisma.systemAlert.update({
      where: { id: params.id },
      data: {
        status: 'RESOLVED',
        resolvedAt: new Date(),
      },
    });

    await prisma.technicalAuditLog.create({
      data: {
        actorUserId: request.authUser!.id,
        action: 'SYSTEM_ALERT_RESOLVED',
        entityType: 'SystemAlert',
        entityId: updated.id,
        ip: request.ip,
        userAgent: request.headers['user-agent'] ?? null,
        metadataJson: { severity: updated.severity, component: updated.component },
      },
    });

    return {
      item: serializeAlert(updated),
    };
  });

  app.get('/system/backup-runs', systemAccess, async () => {
    const items = await prisma.backupRun.findMany({
      orderBy: { startedAt: 'desc' },
      take: 100,
    });

    return {
      items: items.map(serializeBackupRun),
    };
  });

  app.post('/system/backup-runs/:id/mark-restore-tested', systemAccess, async (request, reply) => {
    const params = request.params as { id?: string };

    if (!params.id) {
      return reply.badRequest('Falta el identificador del backup.');
    }

    const updated = await prisma.backupRun.update({
      where: { id: params.id },
      data: {
        restoreTestedAt: new Date(),
      },
    });

    await prisma.technicalAuditLog.create({
      data: {
        actorUserId: request.authUser!.id,
        action: 'BACKUP_RESTORE_MARKED_TESTED',
        entityType: 'BackupRun',
        entityId: updated.id,
        ip: request.ip,
        userAgent: request.headers['user-agent'] ?? null,
      },
    });

    return {
      item: serializeBackupRun(updated),
    };
  });

  app.get('/system/audit-log', systemAccess, async (request) => {
    const query = request.query as {
      action?: string;
      actorUserId?: string;
      entityType?: string;
      from?: string;
      to?: string;
    };

    const items = await prisma.technicalAuditLog.findMany({
      where: {
        action: query.action ?? undefined,
        actorUserId: query.actorUserId ?? undefined,
        entityType: query.entityType ?? undefined,
        createdAt: query.from || query.to
          ? {
              gte: query.from ? new Date(query.from) : undefined,
              lte: query.to ? new Date(query.to) : undefined,
            }
          : undefined,
      },
      orderBy: { createdAt: 'desc' },
      take: 200,
    });

    return {
      items: items.map(serializeAuditLog),
    };
  });

  app.get('/system/metrics-summary', systemAccess, async () => {
    return getMetricsSummary();
  });

  app.get('/system/version', systemAccess, async () => {
    return getSystemVersionSnapshot();
  });

  app.get('/system/runtime-secrets', systemAccess, async () => {
    return {
      jwtSecretConfigured: Boolean(env.JWT_SECRET),
      jwtSecretSource: envDiagnostics.secretSources.JWT_SECRET,
      systemSecretEncryptionKeyConfigured: Boolean(env.SYSTEM_SECRET_ENCRYPTION_KEY),
      systemSecretEncryptionKeySource: envDiagnostics.secretSources.SYSTEM_SECRET_ENCRYPTION_KEY,
      totpAvailable: Boolean(env.SYSTEM_SECRET_ENCRYPTION_KEY),
      loadedEnvFiles: envDiagnostics.loadedEnvFiles,
    };
  });

  app.get('/system/mercadopago', systemAccess, async () => {
    return getMaskedMercadoPagoRuntimeConfig();
  });

  app.get('/system/smtp', systemAccess, async () => {
    return getMaskedSmtpRuntimeConfig();
  });

  app.put('/system/mercadopago', systemAccess, async (request, reply) => {
    const input = updateMercadoPagoConfigSchema.parse(request.body ?? {});
    const actorUserId = request.authUser!.id;
    const runtimeConfig = await resolveMercadoPagoRuntimeConfig();
    const environment = input.environment ?? runtimeConfig.environment;

    const inputValidation = validateMercadoPagoManualInput({
      sellerUserId: input.sellerUserId,
      backUrl: input.backUrl,
      notificationUrl: input.notificationUrl,
      successUrl: input.successUrl,
      failureUrl: input.failureUrl,
      pendingUrl: input.pendingUrl,
      accessToken: input.accessToken,
      publicKey: input.publicKey,
      clientSecret: input.clientSecret,
      webhookSecret: input.webhookSecret,
    });
    if (!inputValidation.ok) {
      return reply.badRequest(`No se guardaron placeholders de Mercado Pago. Revisá: ${inputValidation.placeholderFields.join(', ')}.`);
    }

    const settingUpdates = [
      [mercadoPagoSettingKeys.env, input.environment, 'global'],
      [mercadoPagoSettingKeys.sellerUserId, input.sellerUserId, environment],
      [mercadoPagoSettingKeys.backUrl, input.backUrl, environment],
      [mercadoPagoSettingKeys.notificationUrl, input.notificationUrl, environment],
      [mercadoPagoSettingKeys.successUrl, input.successUrl, environment],
      [mercadoPagoSettingKeys.failureUrl, input.failureUrl, environment],
      [mercadoPagoSettingKeys.pendingUrl, input.pendingUrl, environment],
      [mercadoPagoSettingKeys.enabledCountries, input.enabledCountries ? input.enabledCountries.map((item) => item.toUpperCase()).join(',') : undefined, environment],
    ] as const;

    for (const [key, value, scopedEnvironment] of settingUpdates) {
      if (value === undefined) {
        continue;
      }

      if (value === null) {
        await systemSettingsService.deleteSetting(key, scopedEnvironment ?? 'global', actorUserId);
        continue;
      }

      await systemSettingsService.setSetting({
        key,
        value,
        category: 'payments',
        environment: scopedEnvironment ?? 'global',
        updatedByUserId: actorUserId,
      });
    }

    const secretUpdates = [
      [mercadoPagoSecretKeys.accessToken, input.accessToken],
      [mercadoPagoSecretKeys.publicKey, input.publicKey],
      [mercadoPagoSecretKeys.clientSecret, input.clientSecret],
      [mercadoPagoSecretKeys.webhookSecret, input.webhookSecret],
    ] as const;

    for (const [key, value] of secretUpdates) {
      if (value === undefined) {
        continue;
      }

      if (value === null) {
        await secretService.deleteSecret(key, environment, actorUserId);
        continue;
      }

      await secretService.setSecret({
        key,
        value,
        category: 'payments',
        environment,
        updatedByUserId: actorUserId,
      });
    }

    return getMaskedMercadoPagoRuntimeConfig();
  });

  app.post('/system/mercadopago/import-env', systemAccess, async (request, reply) => {
    const input = importMercadoPagoEnvSchema.parse(request.body ?? {});

    try {
      const config = await importMercadoPagoConfigFromEnv({
        replaceExisting: input.replaceExisting,
        updatedByUserId: request.authUser!.id,
      });

      return {
        ok: true,
        config,
      };
    } catch (error) {
      return reply.code(400).send({
        ok: false,
        message: error instanceof Error ? error.message : 'No pudimos importar la configuración desde .env.',
      });
    }
  });

  app.put('/system/smtp', systemAccess, async (request, reply) => {
    const input = updateSmtpConfigSchema.parse(request.body ?? {});
    const actorUserId = request.authUser!.id;

    const settingUpdates = [
      [smtpSettingKeys.host, input.host],
      [smtpSettingKeys.port, input.port === undefined ? undefined : input.port === null ? null : String(input.port)],
      [smtpSettingKeys.secure, input.secure === undefined ? undefined : input.secure === null ? null : String(input.secure)],
      [smtpSettingKeys.from, input.from],
      [smtpSettingKeys.replyTo, input.replyTo],
    ] as const;

    for (const [key, value] of settingUpdates) {
      if (value === undefined) {
        continue;
      }

      if (value === null) {
        await systemSettingsService.deleteSetting(key, 'global', actorUserId);
        continue;
      }

      await systemSettingsService.setSetting({
        key,
        value,
        category: 'communications',
        environment: 'global',
        updatedByUserId: actorUserId,
      });
    }

    const secretUpdates = [
      [smtpSecretKeys.user, input.user],
      [smtpSecretKeys.pass, input.pass],
    ] as const;

    for (const [key, value] of secretUpdates) {
      if (value === undefined) {
        continue;
      }

      if (value === null) {
        await secretService.deleteSecret(key, 'global', actorUserId);
        continue;
      }

      try {
        await secretService.setSecret({
          key,
          value,
          category: 'communications',
          environment: 'global',
          updatedByUserId: actorUserId,
        });
      } catch (error) {
        if (error instanceof Error && error.message.includes('SYSTEM_SECRET_ENCRYPTION_KEY')) {
          return reply.badRequest('SYSTEM_SECRET_ENCRYPTION_KEY no está configurada. No se pueden guardar secretos SMTP en DB.');
        }

        throw error;
      }
    }

    return getMaskedSmtpRuntimeConfig();
  });

  app.post('/system/smtp/import-env', systemAccess, async (request, reply) => {
    const input = importSmtpEnvSchema.parse(request.body ?? {});

    try {
      const config = await importSmtpConfigFromEnv({
        replaceExisting: input.replaceExisting,
        updatedByUserId: request.authUser!.id,
      });

      return {
        ok: true,
        config,
      };
    } catch (error) {
      return reply.code(400).send({
        ok: false,
        message: error instanceof Error ? error.message : 'No pudimos importar la configuración SMTP desde .env.',
      });
    }
  });

  app.post('/system/smtp/test-send', systemAccess, async (request, reply) => {
    const input = smtpTestSendSchema.parse(request.body ?? {});

    try {
      const result = await testSmtpDelivery({ to: input.to });
      return {
        ok: true,
        result,
      };
    } catch (error) {
      const message = error instanceof Error ? error.message : 'No pudimos enviar el email de prueba.';
      await storeSmtpLastError(message, request.authUser!.id);
      return reply.code(400).send({
        ok: false,
        message,
      });
    }
  });

  app.post('/system/mercadopago/test-connection', systemAccess, async (request, reply) => {
    try {
      const result = await validateMercadoPagoConnection();
      return {
        ok: true,
        source: result.source,
        warningMessage: result.warningMessage,
        tokenOwner: summarizeMercadoPagoUser(result.user),
        matchesConfiguredSeller: result.matchesConfiguredSeller,
      };
    } catch (error) {
      const message = error instanceof Error ? error.message : 'No pudimos validar la conexión con Mercado Pago.';
      await storeMercadoPagoLastError(message, request.authUser!.id);
      return reply.code(400).send({
        ok: false,
        message,
      });
    }
  });

  app.post('/system/mercadopago/test-subscription', systemAccess, async (request, reply) => {
    const input = systemMercadoPagoTestSubscriptionSchema.parse(request.body ?? {});
    const planId = accountPlanToPaidPlanId(input.plan);
    if (!planId) {
      return reply.badRequest('La prueba de suscripción solo está disponible para planes pagos.');
    }

    try {
      const preapproval = await createMercadoPagoRecurringSubscription({
        plan: input.plan,
        planId,
        billingCycle: 'monthly',
        countryCode: input.countryCode,
        account: {
          id: 'system_test',
          businessName: input.businessName,
          owner: {
            nombre: 'Superadmin',
            apellido: 'Test',
            email: input.payerEmail,
          },
        },
        subscription: {
          id: 'system_test_subscription',
          externalReference: `system_test_${Date.now()}`,
        },
      });

      if (!preapproval) {
        return reply.code(400).send({
          ok: false,
          message: 'Mercado Pago no está configurado para crear una suscripción de prueba.',
        });
      }

      return {
        ok: true,
        preapproval: summarizeMercadoPagoPreapproval(preapproval, preapproval.init_point ?? preapproval.sandbox_init_point ?? null),
      };
    } catch (error) {
      const message = error instanceof Error ? error.message : 'No pudimos crear la suscripción de prueba.';
      await storeMercadoPagoLastError(message, request.authUser!.id);
      return reply.code(400).send({
        ok: false,
        message,
      });
    }
  });

  app.get('/system/plans', systemAccess, async () => {
    const items = await listPlanCatalog(prisma, { activeOnly: false, includeHistory: true, historyLimit: 24 });
    return { items };
  });

  app.post('/system/plans/import-env', systemAccess, async (request, reply) => {
    const input = importPlanEnvSchema.parse(request.body ?? {});

    try {
      const items = await importPlanPricesFromEnv(prisma, {
        replaceExisting: input.replaceExisting,
        updatedByUserId: request.authUser!.id,
      });

      return {
        ok: true,
        items,
      };
    } catch (error) {
      return reply.code(400).send({
        ok: false,
        message: error instanceof Error ? error.message : 'No pudimos importar los precios de planes desde .env.',
      });
    }
  });

  app.put('/system/plans/:code', systemAccess, async (request, reply) => {
    const params = request.params as { code?: string };
    const parsedCode = accountPlanSchema.safeParse(params.code ?? '');
    if (!parsedCode.success) {
      return reply.badRequest('Código de plan inválido.');
    }

    const input = updatePlanCatalogSchema.parse(request.body);
    const plan = await prisma.planCatalog.findUnique({ where: { code: parsedCode.data }, include: { prices: { where: { validTo: null }, orderBy: [{ validFrom: 'desc' }, { createdAt: 'desc' }] } } });
    if (!plan) {
      return reply.notFound('No encontramos el plan solicitado.');
    }

    const nextCurrency = input.currency ?? plan.currency;
    const nextMonthlyAmount = input.monthlyAmount ?? input.amount;
    const nextAnnualAmount = input.annualAmount;

    await prisma.$transaction(async (tx) => {
      await tx.planCatalog.update({
        where: { id: plan.id },
        data: {
          name: input.name ?? undefined,
          description: input.description === undefined ? undefined : input.description,
          active: input.active ?? undefined,
          publiclyAvailable: input.publiclyAvailable ?? undefined,
          sortOrder: input.sortOrder ?? undefined,
          maxBranches: input.maxBranches === undefined ? undefined : input.maxBranches,
          maxBarbers: input.maxBarbers === undefined ? undefined : input.maxBarbers,
          maxUsers: input.maxUsers === undefined ? undefined : input.maxUsers,
          currency: nextCurrency,
          featuresJson: input.featuresJson === undefined ? undefined : (input.featuresJson as Prisma.InputJsonValue),
        },
      });

      const currentOpenMonthlyPrice = plan.prices.find((price) => price.billingCycle === 'MONTHLY') ?? null;
      const currentOpenAnnualPrice = plan.prices.find((price) => price.billingCycle === 'ANNUAL') ?? null;
      const priceUpdates = [
        ['MONTHLY', nextMonthlyAmount, currentOpenMonthlyPrice],
        ['ANNUAL', nextAnnualAmount, currentOpenAnnualPrice],
      ] as const;

      for (const [billingCycle, nextAmount, currentOpenPrice] of priceUpdates) {
        const priceChanged = nextAmount !== undefined && (currentOpenPrice?.amount !== nextAmount || currentOpenPrice?.currency !== nextCurrency);
        if (!priceChanged) {
          continue;
        }

        const now = new Date();
        if (currentOpenPrice) {
          await tx.planPrice.update({
            where: { id: currentOpenPrice.id },
            data: { validTo: now },
          });
        }

        await tx.planPrice.create({
          data: {
            planId: plan.id,
            billingCycle,
            amount: nextAmount!,
            currency: nextCurrency,
            validFrom: now,
            createdByUserId: request.authUser!.id,
          },
        });
      }
    });

    const items = await listPlanCatalog(prisma, { activeOnly: false, includeHistory: true, historyLimit: 24 });
    return { item: items.find((item) => item.code === parsedCode.data) ?? null };
  });

  app.get('/system/subscriptions', systemAccess, async () => {
    const accounts = await prisma.cuenta.findMany({
      include: {
        owner: {
          select: { id: true, nombre: true, apellido: true, email: true },
        },
        barberias: {
          where: { activa: true },
          orderBy: { createdAt: 'asc' },
          select: { id: true, nombre: true, activa: true },
        },
        planCatalog: {
          select: {
            maxBranches: true,
            maxBarbers: true,
            maxUsers: true,
          },
        },
        subscription: true,
        barberos: {
          where: {
            activo: true,
          },
          select: { id: true },
        },
      },
      orderBy: { createdAt: 'desc' },
      take: 200,
    });

    const userCountsByAccountId = new Map(
      await Promise.all(accounts.map(async (account) => {
        const memberships = await prisma.usuarioBarberia.findMany({
          where: {
            activo: true,
            barberia: {
              cuentaId: account.id,
            },
            usuario: {
              activo: true,
              platformRole: 'USER',
            },
          },
          distinct: ['usuarioId'],
          select: {
            usuarioId: true,
          },
        });

        return [account.id, memberships.length] as const;
      })),
    );

    return {
      items: accounts.map((account) => ({
        accountId: account.id,
        businessName: account.businessName,
        owner: account.owner,
        plan: account.plan,
        isActive: account.isActive,
        deletedAt: account.deletedAt,
        deletionRequestedAt: account.deletionRequestedAt,
        deletionReason: account.deletionReason,
        barberCount: account.barberos.length,
        activeBarberiaCount: account.barberias.length,
        userCount: userCountsByAccountId.get(account.id) ?? 0,
        maxBranches: account.planCatalog?.maxBranches ?? null,
        maxBarbers: account.planCatalog?.maxBarbers ?? null,
        maxUsers: account.planCatalog?.maxUsers ?? null,
        subscription: account.subscription
          ? {
              id: account.subscription.id,
              status: account.subscription.status,
              changeStatus: account.subscription.changeStatus,
              nextBillingAt: account.subscription.nextBillingAt,
              currentPeriodEnd: account.subscription.currentPeriodEnd,
              providerReferenceId: account.subscription.providerReferenceId,
              recurringAmount: account.subscription.recurringAmount,
              recurringCurrency: account.subscription.recurringCurrency,
              planPriceAtSubscription: account.subscription.planPriceAtSubscription,
              planCurrencyAtSubscription: account.subscription.planCurrencyAtSubscription,
            }
          : null,
      })),
    };
  });

  app.post('/system/accounts/:accountId/impersonation/start', systemAccess, async (request, reply) => {
    const params = request.params as { accountId?: string };
    const accountId = params.accountId?.trim();
    if (!accountId) {
      return reply.badRequest('Falta la cuenta a impersonar.');
    }

    const account = await prisma.cuenta.findUnique({
      where: { id: accountId },
      include: {
        owner: { select: { id: true } },
        barberias: {
          where: { activa: true },
          orderBy: { createdAt: 'asc' },
          select: { id: true, nombre: true, activa: true },
          take: 1,
        },
      },
    });

    if (!account?.owner) {
      return reply.notFound('No encontramos la cuenta solicitada para impersonar.');
    }

    const user = await findUserForAuth({ id: request.authUser!.id });
    if (!user) {
      return reply.notFound('No encontramos el usuario superadmin actual.');
    }

    const targetBarberiaId = account.barberias[0]?.id ?? null;
    const visibleBarberias = account.barberias.map((item) => ({
      id: item.id,
      nombre: item.nombre,
      activa: item.activa,
      rol: 'OWNER' as const,
    }));

    const impersonation = {
      active: true,
      targetAccountId: account.id,
      targetBarberiaId,
      targetOwnerUserId: account.owner.id,
      targetBusinessName: account.businessName,
      sourceBarberiaId: request.authUser?.barberiaId ?? null,
      sourceSucursalId: request.authUser?.sucursalId ?? null,
    };

    const session = await serializeSession(
      app,
      user,
      targetBarberiaId,
      null,
      visibleBarberias,
      { impersonation },
    );

    const meta = extractRequestMetadata(request);
    await prisma.technicalAuditLog.create({
      data: {
        actorUserId: request.authUser!.id,
        action: 'SUPERADMIN_IMPERSONATION_STARTED',
        entityType: 'Cuenta',
        entityId: account.id,
        ip: meta.ip,
        userAgent: meta.userAgent,
        metadataJson: {
          targetAccountId: account.id,
          targetBarberiaId,
          targetOwnerUserId: account.owner.id,
          sourceBarberiaId: request.authUser?.barberiaId ?? null,
          sourceSucursalId: request.authUser?.sucursalId ?? null,
        },
      },
    });

    return session;
  });

  app.post('/system/impersonation/stop', systemAccess, async (request, reply) => {
    const activeImpersonation = request.authUser?.impersonation;
    if (!activeImpersonation?.active) {
      return reply.badRequest('No hay una impersonación activa.');
    }

    const user = await findUserForAuth({ id: request.authUser!.id });
    if (!user) {
      return reply.notFound('No encontramos el usuario superadmin actual.');
    }

    const visibleBarberias = await prisma.barberia.findMany({
      where: { activa: true },
      orderBy: { createdAt: 'asc' },
      select: { id: true, nombre: true, activa: true },
    });

    const session = await serializeSession(
      app,
      user,
      activeImpersonation.sourceBarberiaId ?? null,
      activeImpersonation.sourceSucursalId ?? null,
      visibleBarberias.map((item) => ({ ...item, rol: 'ADMINISTRATOR' })),
      { impersonation: null },
    );

    const meta = extractRequestMetadata(request);
    await prisma.technicalAuditLog.create({
      data: {
        actorUserId: request.authUser!.id,
        action: 'SUPERADMIN_IMPERSONATION_ENDED',
        entityType: 'Cuenta',
        entityId: activeImpersonation.targetAccountId,
        ip: meta.ip,
        userAgent: meta.userAgent,
        metadataJson: {
          targetAccountId: activeImpersonation.targetAccountId,
          targetBarberiaId: activeImpersonation.targetBarberiaId,
          targetOwnerUserId: activeImpersonation.targetOwnerUserId,
          restoredBarberiaId: activeImpersonation.sourceBarberiaId ?? null,
          restoredSucursalId: activeImpersonation.sourceSucursalId ?? null,
        },
      },
    });

    return session;
  });

  app.post('/system/accounts/:accountId/restore', systemAccess, async (request, reply) => {
    const params = request.params as { accountId?: string };
    const accountId = params.accountId?.trim();
    if (!accountId) {
      return reply.badRequest('Falta la cuenta a restaurar.');
    }

    const input = restoreAccountSchema.parse(request.body ?? {});
    const account = await prisma.cuenta.findUnique({
      where: { id: accountId },
      include: { subscription: true },
    });

    if (!account) {
      return reply.notFound('No encontramos la cuenta a restaurar.');
    }

    const targetPlan = input.targetPlan ?? account.plan;

    const restored = await prisma.$transaction(async (tx) => {
      const updatedAccount = await tx.cuenta.update({
        where: { id: accountId },
        data: {
          isActive: true,
          plan: targetPlan,
          deletedAt: null,
          deletedBy: null,
          deletionReason: null,
          deletionRequestedAt: null,
          deletionSource: null,
          canBeRestored: true,
        },
      });

      if (account.subscription) {
        await tx.accountSubscription.update({
          where: { accountId },
          data: {
            plan: targetPlan,
            status: input.restoreSubscription ? 'TRIAL' : account.subscription.status,
            changeStatus: 'NONE',
            pendingPlan: null,
            changeEffectiveAt: null,
            cancelAtPeriodEnd: false,
            pausedAt: null,
            pauseRequestedAt: null,
            cancelledAt: input.restoreSubscription ? null : account.subscription.cancelledAt,
            lastProviderStatus: 'restored_by_superadmin',
          },
        });

        await recordSubscriptionEvent(tx, {
          accountId,
          subscriptionId: account.subscription.id,
          eventType: 'REACTIVATED_BY_SUPERADMIN',
          fromPlanCode: account.plan,
          toPlanCode: targetPlan,
          performedByUserId: request.authUser!.id,
          metadataJson: { restoreSubscription: input.restoreSubscription },
        });
      }

      return updatedAccount;
    });

    return {
      accountId: restored.id,
      plan: restored.plan,
      isActive: restored.isActive,
    };
  });
}