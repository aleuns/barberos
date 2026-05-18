import { statfs } from 'node:fs/promises';
import path from 'node:path';
import { FastifyInstance } from 'fastify';
import { AlertSeverity, BackupRunStatus, SystemAlertStatus, SystemStatus } from '@prisma/client';
import { prisma } from '../lib/prisma';
import { requireAuth } from '../middlewares/auth';
import { requireSuperadmin } from '../middlewares/platform';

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
  const latestBackup = await prisma.backupRun.findFirst({
    orderBy: { startedAt: 'desc' },
  });

  if (!latestBackup) {
    return {
      status: 'critical' as const,
      lastBackupAt: null,
      backupAgeHours: null,
      lastStatus: null,
      latestBackup: null,
    };
  }

  const referenceDate = latestBackup.finishedAt ?? latestBackup.startedAt;
  const backupAgeHours = Math.round(((Date.now() - referenceDate.getTime()) / (1000 * 60 * 60)) * 10) / 10;
  const lastStatus = mapBackupStatus(latestBackup.status);
  const status: HealthStatus = latestBackup.status === 'FAILED'
    ? 'critical'
    : backupAgeHours > 30
      ? 'warning'
      : 'ok';

  return {
    status,
    lastBackupAt: referenceDate.toISOString(),
    backupAgeHours,
    lastStatus,
    latestBackup,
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
        status: backups.status,
        lastBackupAt: backups.lastBackupAt,
        backupAgeHours: backups.backupAgeHours,
        lastStatus: backups.lastStatus,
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
      status: backups.status,
      lastBackupAt: backups.lastBackupAt,
      backupAgeHours: backups.backupAgeHours,
      lastStatus: backups.lastStatus,
      latestBackup: backups.latestBackup ? serializeBackupRun(backups.latestBackup) : null,
    };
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
}