import { constants as fsConstants } from 'node:fs';
import { access, readdir, stat } from 'node:fs/promises';
import path from 'node:path';
import { BackupRunStatus } from '@prisma/client';
import { env } from './env';

export type BackupHealthStatus = 'ok' | 'warning' | 'critical';
export type BackupItemStatus = 'success' | 'failed' | 'running';
export type BackupTrafficLight = 'GREEN' | 'YELLOW' | 'RED' | 'UNKNOWN';
export type BackupRestoreStatus = 'OK' | 'WARNING' | 'UNKNOWN';
export type BackupRetentionStatus = 'OK' | 'WARNING' | 'UNKNOWN';
export type CronInstallCheck = 'verified' | 'not_verified' | 'not_supported';

export type BackupRunLike = {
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
};

export type BackupFilesystemEntry = {
  fileName: string;
  fullPath: string;
  createdAt: Date;
  sizeBytes: number;
};

export type BackupListItem = {
  id: string | null;
  fileName: string | null;
  createdAt: Date;
  sizeBytes: number | null;
  destination: string | null;
  status: BackupItemStatus;
  restoreTestedAt: Date | null;
  errorMessage: string | null;
  checksum: string | null;
  metadataJson: unknown;
  source: 'filesystem' | 'db';
};

export type BackupCollection = {
  backupDir: string;
  exists: boolean;
  accessible: boolean;
  status: BackupHealthStatus;
  warnings: string[];
  itemCount: number;
  totalSizeBytes: number;
  latestBackupAt: Date | null;
  latestSuccessfulBackupAt: Date | null;
  backupAgeHours: number | null;
  latestStatus: BackupItemStatus | null;
  items: BackupListItem[];
};

export type BackupScheduleSummary = {
  enabled: boolean;
  cronExpression: string | null;
  displayTime: string | null;
  timezone: string | null;
  expectedIntervalHours: number;
  warningAfterHours: number;
  errorAfterHours: number;
  nextExpectedRunAt: string | null;
  lastExpectedRunAt: string | null;
  cronInstalled: boolean | null;
  cronInstallCheck: CronInstallCheck;
};

export type BackupHealthSummary = {
  status: BackupTrafficLight;
  label: string;
  message: string;
  lastSuccessfulBackupAt: string | null;
  hoursSinceLastSuccess: number | null;
  lastBackupStatus: 'SUCCESS' | 'FAILED' | 'UNKNOWN' | null;
  latestBackupFilename: string | null;
  latestBackupSizeBytes: number | null;
  restoreStatus: BackupRestoreStatus;
  lastRestoreTestedAt: string | null;
  daysSinceLastRestoreTest: number | null;
  retentionStatus: BackupRetentionStatus;
  retentionDays: number | null;
  minKeep: number | null;
  warnings: string[];
  errors: string[];
};

export type SystemBackupSummary = {
  schedule: BackupScheduleSummary;
  health: BackupHealthSummary;
  backupDirConfigured: boolean;
  backupDirExists: boolean;
  backupDirAccessible: boolean;
  backupDir: string;
  lastSuccessfulBackupAt: string | null;
  totalBackups: number;
  totalSizeBytes: number;
  retentionDays: number | null;
  minKeep: number | null;
  restoreTestedAt: string | null;
  items: Array<{
    id: string | null;
    fileName: string | null;
    createdAt: string;
    sizeBytes: number | null;
    destination: string | null;
    status: BackupItemStatus;
    restoreTestedAt: string | null;
    errorMessage: string | null;
    checksum: string | null;
    metadataJson: unknown;
    source: 'filesystem' | 'db';
  }>;
  warnings: string[];
};

const BACKUP_FILE_NAME_RE = /^backup-(\d{8})-(\d{6})\.sql\.gz$/;
const MISSING_DIR_MESSAGE = 'La carpeta de backups configurada no existe o no es accesible para la API.';
const EMPTY_DIR_MESSAGE = 'Todavía no se encontraron backups en la carpeta configurada.';

function pad(value: number) {
  return String(value).padStart(2, '0');
}

function sortByCreatedAtDesc<T extends { createdAt: Date; fileName?: string | null }>(items: T[]) {
  return [...items].sort((left, right) => {
    const timeDelta = right.createdAt.getTime() - left.createdAt.getTime();
    if (timeDelta !== 0) {
      return timeDelta;
    }

    return (right.fileName ?? '').localeCompare(left.fileName ?? '');
  });
}

function toBackupItemStatus(status: BackupRunStatus): BackupItemStatus {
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

function statusLabel(status: BackupTrafficLight) {
  switch (status) {
    case 'GREEN':
      return 'Verde';
    case 'YELLOW':
      return 'Amarillo';
    case 'RED':
      return 'Rojo';
    default:
      return 'Desconocido';
  }
}

function parseScheduleTime(value: string | null | undefined) {
  if (!value) {
    return null;
  }

  const match = /^(\d{2}):(\d{2})$/.exec(value.trim());
  if (!match) {
    return null;
  }

  const hour = Number(match[1]);
  const minute = Number(match[2]);
  if (hour > 23 || minute > 59) {
    return null;
  }

  return { hour, minute };
}

function isValidTimezone(timezone: string | null | undefined) {
  if (!timezone) {
    return false;
  }

  try {
    new Intl.DateTimeFormat('en-US', { timeZone: timezone }).format(new Date());
    return true;
  } catch {
    return false;
  }
}

function zonedParts(date: Date, timezone: string) {
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone: timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });

  const parts = formatter.formatToParts(date);
  const get = (type: Intl.DateTimeFormatPartTypes) => Number(parts.find((part) => part.type === type)?.value ?? '0');

  return {
    year: get('year'),
    month: get('month'),
    day: get('day'),
    hour: get('hour'),
    minute: get('minute'),
    second: get('second'),
  };
}

function zonedLocalToUtc(input: { year: number; month: number; day: number; hour: number; minute: number; second?: number }, timezone: string) {
  let candidate = new Date(Date.UTC(input.year, input.month - 1, input.day, input.hour, input.minute, input.second ?? 0, 0));

  for (let index = 0; index < 3; index += 1) {
    const actual = zonedParts(candidate, timezone);
    const desiredMs = Date.UTC(input.year, input.month - 1, input.day, input.hour, input.minute, input.second ?? 0, 0);
    const actualMs = Date.UTC(actual.year, actual.month - 1, actual.day, actual.hour, actual.minute, actual.second, 0);
    const deltaMs = desiredMs - actualMs;

    if (deltaMs === 0) {
      return candidate;
    }

    candidate = new Date(candidate.getTime() + deltaMs);
  }

  return candidate;
}

function hoursBetween(later: Date, earlier: Date) {
  return Math.round(((later.getTime() - earlier.getTime()) / (1000 * 60 * 60)) * 10) / 10;
}

function daysBetween(later: Date, earlier: Date) {
  return Math.round(((later.getTime() - earlier.getTime()) / (1000 * 60 * 60 * 24)) * 10) / 10;
}

export function buildBackupFileName(date = new Date()) {
  return `backup-${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}-${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}.sql.gz`;
}

export function parseBackupTimestamp(fileName: string) {
  const match = BACKUP_FILE_NAME_RE.exec(fileName);
  if (!match) {
    return null;
  }

  const [, yyyymmdd, hhmmss] = match;
  return new Date(
    Number(yyyymmdd.slice(0, 4)),
    Number(yyyymmdd.slice(4, 6)) - 1,
    Number(yyyymmdd.slice(6, 8)),
    Number(hhmmss.slice(0, 2)),
    Number(hhmmss.slice(2, 4)),
    Number(hhmmss.slice(4, 6)),
  );
}

export function isSafeBackupDirectory(directory: string | null | undefined) {
  if (!directory || !directory.trim()) {
    return false;
  }

  const resolved = path.resolve(directory);
  return path.isAbsolute(resolved) && resolved !== path.parse(resolved).root;
}

export function planBackupRetention(
  input: { backupDir: string; retentionDays: number; minKeep: number; now?: Date; files: Array<{ fullPath: string; createdAt: Date }> },
) {
  if (!isSafeBackupDirectory(input.backupDir)) {
    throw new Error('BACKUP_DIR inválido para aplicar retención segura.');
  }

  const safeMinKeep = Math.max(1, input.minKeep);
  const cutoff = (input.now ?? new Date()).getTime() - (Math.max(1, input.retentionDays) * 24 * 60 * 60 * 1000);
  const sortedFiles = sortByCreatedAtDesc(input.files.map((file) => ({ ...file, fileName: path.basename(file.fullPath) })));

  return sortedFiles
    .map((file, index) => ({ ...file, index }))
    .filter((file) => file.index >= safeMinKeep && file.createdAt.getTime() < cutoff)
    .map((file) => file.fullPath);
}

async function loadBackupFilesystemEntries(backupDir: string) {
  if (!isSafeBackupDirectory(backupDir)) {
    return {
      exists: false,
      accessible: false,
      warnings: [MISSING_DIR_MESSAGE],
      items: [] as BackupFilesystemEntry[],
    };
  }

  try {
    await access(backupDir, fsConstants.R_OK | fsConstants.X_OK);
  } catch {
    return {
      exists: false,
      accessible: false,
      warnings: [MISSING_DIR_MESSAGE],
      items: [] as BackupFilesystemEntry[],
    };
  }

  const dirEntries = await readdir(backupDir, { withFileTypes: true });
  const files = await Promise.all(
    dirEntries
      .filter((entry) => entry.isFile() && BACKUP_FILE_NAME_RE.test(entry.name))
      .map(async (entry) => {
        const fullPath = path.join(backupDir, entry.name);
        const stats = await stat(fullPath);
        return {
          fileName: entry.name,
          fullPath,
          createdAt: parseBackupTimestamp(entry.name) ?? stats.mtime,
          sizeBytes: stats.size,
        } satisfies BackupFilesystemEntry;
      }),
  );

  return {
    exists: true,
    accessible: true,
    warnings: files.length === 0 ? [EMPTY_DIR_MESSAGE] : [],
    items: sortByCreatedAtDesc(files),
  };
}

function mergeBackupItems(files: BackupFilesystemEntry[], runs: BackupRunLike[]) {
  const exactMatch = new Map<string, BackupRunLike>();
  const baseNameMatches = new Map<string, BackupRunLike[]>();
  const matchedRunIds = new Set<string>();

  for (const run of runs) {
    if (!run.destination) {
      continue;
    }

    const resolvedDestination = path.resolve(run.destination);
    if (!exactMatch.has(resolvedDestination)) {
      exactMatch.set(resolvedDestination, run);
    }

    const baseName = path.basename(run.destination);
    baseNameMatches.set(baseName, [...(baseNameMatches.get(baseName) ?? []), run]);
  }

  const fileItems = files.map<BackupListItem>((file) => {
    const resolvedPath = path.resolve(file.fullPath);
    let run = exactMatch.get(resolvedPath) ?? null;

    if (!run) {
      const byBaseName = baseNameMatches.get(file.fileName) ?? [];
      run = byBaseName.find((candidate) => !matchedRunIds.has(candidate.id)) ?? null;
    }

    if (run) {
      matchedRunIds.add(run.id);
    }

    return {
      id: run?.id ?? null,
      fileName: file.fileName,
      createdAt: file.createdAt,
      sizeBytes: file.sizeBytes,
      destination: file.fullPath,
      status: run ? toBackupItemStatus(run.status) : 'success',
      restoreTestedAt: run?.restoreTestedAt ?? null,
      errorMessage: run?.errorMessage ?? null,
      checksum: run?.checksum ?? null,
      metadataJson: run?.metadataJson ?? null,
      source: 'filesystem',
    };
  });

  const databaseOnlyItems = runs
    .filter((run) => !matchedRunIds.has(run.id))
    .map<BackupListItem>((run) => ({
      id: run.id,
      fileName: run.destination ? path.basename(run.destination) : null,
      createdAt: run.finishedAt ?? run.startedAt,
      sizeBytes: run.sizeBytes ? Number(run.sizeBytes) : null,
      destination: run.destination,
      status: toBackupItemStatus(run.status),
      restoreTestedAt: run.restoreTestedAt,
      errorMessage: run.errorMessage,
      checksum: run.checksum,
      metadataJson: run.metadataJson ?? null,
      source: 'db',
    }));

  return sortByCreatedAtDesc([...fileItems, ...databaseOnlyItems]);
}

export async function collectBackupsFromFilesystem(runs: BackupRunLike[], backupDir = env.BACKUP_DIR): Promise<BackupCollection> {
  const directory = await loadBackupFilesystemEntries(backupDir);
  const sortedRuns = sortByCreatedAtDesc(runs.map((run) => ({
    ...run,
    createdAt: run.finishedAt ?? run.startedAt,
    fileName: run.destination ? path.basename(run.destination) : null,
  })));
  const items = mergeBackupItems(directory.items, sortedRuns);
  const filesystemItems = items.filter((item) => item.source === 'filesystem');
  const latestSuccessfulItem = filesystemItems.find((item) => item.status === 'success') ?? null;
  const latestItem = items[0] ?? null;
  const backupAgeHours = latestSuccessfulItem ? hoursBetween(new Date(), latestSuccessfulItem.createdAt) : null;

  const warnings = [...directory.warnings];
  if (latestSuccessfulItem && backupAgeHours !== null && backupAgeHours > env.BACKUP_ERROR_AFTER_HOURS) {
    warnings.push('No hay un backup exitoso reciente en la carpeta configurada.');
  }

  const status: BackupHealthStatus = !directory.exists || !directory.accessible || filesystemItems.length === 0
    ? 'warning'
    : latestSuccessfulItem && backupAgeHours !== null && backupAgeHours > env.BACKUP_ERROR_AFTER_HOURS
      ? 'critical'
      : latestSuccessfulItem && backupAgeHours !== null && backupAgeHours > env.BACKUP_WARNING_AFTER_HOURS
        ? 'warning'
        : latestItem?.status === 'failed'
          ? 'warning'
          : 'ok';

  return {
    backupDir,
    exists: directory.exists,
    accessible: directory.accessible,
    status,
    warnings,
    itemCount: filesystemItems.length,
    totalSizeBytes: filesystemItems.reduce((total, item) => total + (item.sizeBytes ?? 0), 0),
    latestBackupAt: latestItem?.createdAt ?? null,
    latestSuccessfulBackupAt: latestSuccessfulItem?.createdAt ?? null,
    backupAgeHours,
    latestStatus: latestItem?.status ?? null,
    items,
  };
}

export function getBackupScheduleSummary(now = new Date()): BackupScheduleSummary {
  const enabled = env.BACKUP_SCHEDULE_ENABLED;
  const cronExpression = env.BACKUP_SCHEDULE_CRON ?? null;
  const displayTime = env.BACKUP_SCHEDULE_TIME ?? null;
  const timezone = env.BACKUP_SCHEDULE_TIMEZONE ?? null;
  const parsedTime = parseScheduleTime(displayTime);
  const timezoneValid = isValidTimezone(timezone);

  let nextExpectedRunAt: string | null = null;
  let lastExpectedRunAt: string | null = null;

  if (enabled && parsedTime && timezone && timezoneValid) {
    const currentZoned = zonedParts(now, timezone);
    const todayRun = zonedLocalToUtc({
      year: currentZoned.year,
      month: currentZoned.month,
      day: currentZoned.day,
      hour: parsedTime.hour,
      minute: parsedTime.minute,
      second: 0,
    }, timezone);

    if (now.getTime() >= todayRun.getTime()) {
      lastExpectedRunAt = todayRun.toISOString();
      const tomorrowReference = new Date(Date.UTC(currentZoned.year, currentZoned.month - 1, currentZoned.day + 1, 12, 0, 0));
      const tomorrowZoned = zonedParts(tomorrowReference, timezone);
      nextExpectedRunAt = zonedLocalToUtc({
        year: tomorrowZoned.year,
        month: tomorrowZoned.month,
        day: tomorrowZoned.day,
        hour: parsedTime.hour,
        minute: parsedTime.minute,
        second: 0,
      }, timezone).toISOString();
    } else {
      nextExpectedRunAt = todayRun.toISOString();
      const yesterdayReference = new Date(Date.UTC(currentZoned.year, currentZoned.month - 1, currentZoned.day - 1, 12, 0, 0));
      const yesterdayZoned = zonedParts(yesterdayReference, timezone);
      lastExpectedRunAt = zonedLocalToUtc({
        year: yesterdayZoned.year,
        month: yesterdayZoned.month,
        day: yesterdayZoned.day,
        hour: parsedTime.hour,
        minute: parsedTime.minute,
        second: 0,
      }, timezone).toISOString();
    }
  }

  return {
    enabled,
    cronExpression,
    displayTime,
    timezone,
    expectedIntervalHours: env.BACKUP_EXPECTED_INTERVAL_HOURS,
    warningAfterHours: env.BACKUP_WARNING_AFTER_HOURS,
    errorAfterHours: env.BACKUP_ERROR_AFTER_HOURS,
    nextExpectedRunAt,
    lastExpectedRunAt,
    cronInstalled: env.BACKUP_CRON_INSTALLED,
    cronInstallCheck: env.BACKUP_CRON_INSTALLED === null ? 'not_verified' : 'verified',
  };
}

export function getBackupHealthSummary(
  input: {
    collection: BackupCollection;
    schedule: BackupScheduleSummary;
    now?: Date;
    retentionDays?: number | null;
    minKeep?: number | null;
    restoreTestWarningDays?: number | null;
  },
): BackupHealthSummary {
  const now = input.now ?? new Date();
  const warnings = [...input.collection.warnings];
  const errors: string[] = [];
  const retentionDays = input.retentionDays ?? null;
  const minKeep = input.minKeep ?? null;
  const restoreTestWarningDays = input.restoreTestWarningDays ?? env.BACKUP_RESTORE_TEST_WARNING_DAYS;
  const latestItem = input.collection.items[0] ?? null;
  const latestSuccessfulItem = input.collection.items.find((item) => item.source === 'filesystem' && item.status === 'success') ?? null;
  const latestFailedItem = input.collection.items.find((item) => item.status === 'failed') ?? null;
  const lastRestoreTestedAt = input.collection.items
    .map((item) => item.restoreTestedAt)
    .filter((value): value is Date => value instanceof Date)
    .sort((left, right) => right.getTime() - left.getTime())[0] ?? null;

  const hoursSinceLastSuccess = latestSuccessfulItem ? hoursBetween(now, latestSuccessfulItem.createdAt) : null;
  const daysSinceLastRestoreTest = lastRestoreTestedAt ? daysBetween(now, lastRestoreTestedAt) : null;
  const hasBasicScheduleConfig = input.schedule.enabled
    && Boolean(input.schedule.displayTime)
    && Boolean(input.schedule.timezone)
    && input.schedule.expectedIntervalHours > 0
    && input.schedule.warningAfterHours > 0
    && input.schedule.errorAfterHours > 0;

  if (!input.collection.exists || !input.collection.accessible) {
    errors.push(MISSING_DIR_MESSAGE);
  }

  if (input.collection.exists && input.collection.accessible && input.collection.itemCount === 0) {
    warnings.push(EMPTY_DIR_MESSAGE);
  }

  if (latestItem?.sizeBytes === 0) {
    errors.push('El archivo de backup más reciente tiene tamaño cero.');
  }

  if (!latestSuccessfulItem && input.collection.itemCount > 0) {
    errors.push('Hay archivos o registros de backup, pero no existe ningún backup exitoso.');
  }

  if (latestFailedItem && (!latestSuccessfulItem || latestFailedItem.createdAt.getTime() > latestSuccessfulItem.createdAt.getTime())) {
    errors.push('La última ejecución registrada de backup falló y no hubo un éxito posterior.');
  }

  if (hoursSinceLastSuccess !== null && hoursSinceLastSuccess > input.schedule.errorAfterHours) {
    errors.push('No se encontró un backup exitoso dentro del límite crítico configurado.');
  } else if (hoursSinceLastSuccess !== null && hoursSinceLastSuccess > input.schedule.warningAfterHours) {
    warnings.push('No hay backup reciente dentro del margen esperado. Revisá la programación nocturna.');
  }

  if (hasBasicScheduleConfig && input.schedule.lastExpectedRunAt && latestSuccessfulItem) {
    const expectedLastRun = new Date(input.schedule.lastExpectedRunAt);
    if (latestSuccessfulItem.createdAt.getTime() < expectedLastRun.getTime() && now.getTime() - expectedLastRun.getTime() > 60 * 60 * 1000) {
      const message = 'La última ejecución esperada todavía no tiene un backup exitoso asociado.';

      if (hoursSinceLastSuccess !== null && hoursSinceLastSuccess > input.schedule.errorAfterHours) {
        errors.push(message);
      } else {
        warnings.push(message);
      }
    }
  }

  if (input.schedule.cronInstalled === false) {
    warnings.push('Cron marcado como no instalado.');
  } else if (input.schedule.cronInstallCheck !== 'verified') {
    warnings.push('Cron documentado, instalación no verificada automáticamente.');
  }

  if (!retentionDays || !minKeep) {
    warnings.push('La política de retención no está configurada completamente.');
  }

  let restoreStatus: BackupRestoreStatus = 'UNKNOWN';
  if (lastRestoreTestedAt) {
    restoreStatus = daysSinceLastRestoreTest !== null && daysSinceLastRestoreTest > restoreTestWarningDays ? 'WARNING' : 'OK';
  } else if (input.collection.itemCount > 0) {
    restoreStatus = 'WARNING';
    warnings.push('Todavía no hay un restore probado registrado.');
  }

  if (restoreStatus === 'WARNING' && lastRestoreTestedAt && daysSinceLastRestoreTest !== null && daysSinceLastRestoreTest > restoreTestWarningDays) {
    warnings.push('No hay un restore probado reciente dentro del margen configurado.');
  }

  const retentionStatus: BackupRetentionStatus = retentionDays && minKeep ? 'OK' : 'WARNING';

  let status: BackupTrafficLight = 'GREEN';
  if (errors.length > 0) {
    status = 'RED';
  } else if (!hasBasicScheduleConfig && input.collection.itemCount === 0) {
    status = 'UNKNOWN';
  } else if (warnings.length > 0) {
    status = 'YELLOW';
  }

  const message = status === 'GREEN'
    ? latestSuccessfulItem
      ? `Backups al día. Último backup exitoso ${latestSuccessfulItem.createdAt.toLocaleString('es-AR')}.`
      : 'Backups al día.'
    : status === 'YELLOW'
      ? warnings[0] ?? 'No hay backup reciente dentro del margen esperado. Revisá la programación nocturna.'
      : status === 'RED'
        ? errors[0] ?? 'No se encontró un backup exitoso dentro del límite crítico configurado.'
        : 'No hay información suficiente para evaluar la salud de backups.';

  return {
    status,
    label: statusLabel(status),
    message,
    lastSuccessfulBackupAt: latestSuccessfulItem?.createdAt.toISOString() ?? null,
    hoursSinceLastSuccess,
    lastBackupStatus: latestItem ? (latestItem.status === 'success' ? 'SUCCESS' : latestItem.status === 'failed' ? 'FAILED' : 'UNKNOWN') : null,
    latestBackupFilename: latestItem?.fileName ?? null,
    latestBackupSizeBytes: latestItem?.sizeBytes ?? null,
    restoreStatus,
    lastRestoreTestedAt: lastRestoreTestedAt?.toISOString() ?? null,
    daysSinceLastRestoreTest,
    retentionStatus: retentionStatus === 'OK' ? 'OK' : retentionDays === null && minKeep === null ? 'UNKNOWN' : 'WARNING',
    retentionDays,
    minKeep,
    warnings,
    errors,
  };
}

export async function buildSystemBackupSummary(runs: BackupRunLike[], now = new Date()): Promise<SystemBackupSummary> {
  const collection = await collectBackupsFromFilesystem(runs, env.BACKUP_DIR);
  const schedule = getBackupScheduleSummary(now);
  const health = getBackupHealthSummary({
    collection,
    schedule,
    now,
    retentionDays: env.BACKUP_RETENTION_DAYS,
    minKeep: env.BACKUP_MIN_KEEP,
    restoreTestWarningDays: env.BACKUP_RESTORE_TEST_WARNING_DAYS,
  });

  return {
    schedule,
    health,
    backupDirConfigured: isSafeBackupDirectory(env.BACKUP_DIR),
    backupDirExists: collection.exists,
    backupDirAccessible: collection.accessible,
    backupDir: collection.backupDir,
    lastSuccessfulBackupAt: health.lastSuccessfulBackupAt,
    totalBackups: collection.itemCount,
    totalSizeBytes: collection.totalSizeBytes,
    retentionDays: env.BACKUP_RETENTION_DAYS ?? null,
    minKeep: env.BACKUP_MIN_KEEP ?? null,
    restoreTestedAt: health.lastRestoreTestedAt,
    items: collection.items.map((item) => ({
      id: item.id,
      fileName: item.fileName,
      createdAt: item.createdAt.toISOString(),
      sizeBytes: item.sizeBytes,
      destination: item.destination,
      status: item.status,
      restoreTestedAt: item.restoreTestedAt?.toISOString() ?? null,
      errorMessage: item.errorMessage,
      checksum: item.checksum,
      metadataJson: item.metadataJson ?? null,
      source: item.source,
    })),
    warnings: [...new Set([...collection.warnings, ...health.warnings])],
  };
}

export const backupMessages = {
  missingDirectory: MISSING_DIR_MESSAGE,
  emptyDirectory: EMPTY_DIR_MESSAGE,
};
