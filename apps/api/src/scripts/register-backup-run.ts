import dotenv from 'dotenv';
import path from 'node:path';
import process from 'node:process';
import { BackupRunStatus, Prisma, PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

function loadEnv() {
  const cwd = process.cwd();
  const envCandidates = [
    path.resolve(cwd, '.env'),
    path.resolve(cwd, 'apps/api/.env'),
    path.resolve(cwd, '../../.env'),
    path.resolve(__dirname, '../../.env'),
    path.resolve(__dirname, '../../../../.env'),
  ];

  for (const envPath of envCandidates) {
    dotenv.config({ path: envPath, override: false });
  }
}

function parseArgs(argv: string[]) {
  const result: Record<string, string> = {};

  for (let index = 0; index < argv.length; index += 1) {
    const token = argv[index];
    if (!token.startsWith('--')) {
      continue;
    }

    result[token.slice(2)] = argv[index + 1] ?? '';
    index += 1;
  }

  return result;
}

async function ensureCronDocumentedIfNeeded(mode: string, metadataJson: Prisma.InputJsonValue) {
  if (mode !== 'cron') {
    return;
  }

  const existing = await prisma.technicalAuditLog.findFirst({
    where: { action: 'BACKUP_CRON_DOCUMENTED' },
    select: { id: true },
  });

  if (existing) {
    return;
  }

  await prisma.technicalAuditLog.create({
    data: {
      actorUserId: null,
      action: 'BACKUP_CRON_DOCUMENTED',
      entityType: 'BackupCron',
      metadataJson,
    },
  });
}

async function main() {
  loadEnv();

  const args = parseArgs(process.argv.slice(2));
  const rawStatus = (args.status ?? '').toUpperCase();
  const mode = args.mode === 'manual' ? 'manual' : 'cron';
  const startedAt = args['started-at'] ? new Date(args['started-at']) : new Date();
  const finishedAt = args['finished-at'] ? new Date(args['finished-at']) : new Date();
  const destination = args.destination || null;
  const sizeBytes = args['size-bytes'] ? BigInt(args['size-bytes']) : null;
  const checksum = args.checksum || null;
  const errorMessage = args['error-message'] || null;
  const retentionDeleted = Number(args['retention-deleted'] ?? '0');

  if (!['SUCCESS', 'FAILED'].includes(rawStatus)) {
    throw new Error('Uso: register-backup-run.ts --status SUCCESS|FAILED [--mode cron|manual]');
  }

  const status: BackupRunStatus = rawStatus === 'FAILED' ? 'FAILED' : 'SUCCESS';

  const created = await prisma.backupRun.create({
    data: {
      status,
      startedAt,
      finishedAt,
      destination,
      sizeBytes,
      checksum,
      errorMessage,
      metadataJson: {
        mode,
        recordedBy: 'backup-postgres.sh',
      },
    },
  });

  const commonMetadata: Prisma.InputJsonValue = {
    mode,
    backupRunId: created.id,
    destination,
    retentionDeleted,
  };

  await ensureCronDocumentedIfNeeded(mode, commonMetadata);

  if (mode === 'manual') {
    await prisma.technicalAuditLog.create({
      data: {
        actorUserId: null,
        action: status === 'SUCCESS' ? 'BACKUP_MANUAL_RUN_COMPLETED' : 'BACKUP_MANUAL_RUN_FAILED',
        entityType: 'BackupRun',
        entityId: created.id,
        metadataJson: commonMetadata,
      },
    });
  }

  if (retentionDeleted > 0) {
    await prisma.technicalAuditLog.create({
      data: {
        actorUserId: null,
        action: 'BACKUP_RETENTION_APPLIED',
        entityType: 'BackupDirectory',
        metadataJson: {
          ...commonMetadata,
          deletedCount: retentionDeleted,
        },
      },
    });
  }

  console.log(JSON.stringify({ ok: true, backupRunId: created.id }, null, 2));
}

void main()
  .catch((error) => {
    console.error(error instanceof Error ? error.message : 'No pudimos registrar el backup.');
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });