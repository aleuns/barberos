import assert from 'node:assert/strict';
import test from 'node:test';
import { buildBackupFileName, getBackupHealthSummary, getBackupScheduleSummary, planBackupRetention } from './backups';

test('buildBackupFileName genera el formato esperado', () => {
  const fileName = buildBackupFileName(new Date(2026, 4, 19, 3, 4, 5));
  assert.equal(fileName, 'backup-20260519-030405.sql.gz');
});

test('planBackupRetention conserva siempre los ultimos BACKUP_MIN_KEEP', () => {
  const files = [
    { fullPath: '/safe/backups/backup-20260519-030000.sql.gz', createdAt: new Date('2026-05-19T03:00:00.000Z') },
    { fullPath: '/safe/backups/backup-20260518-030000.sql.gz', createdAt: new Date('2026-05-18T03:00:00.000Z') },
    { fullPath: '/safe/backups/backup-20260510-030000.sql.gz', createdAt: new Date('2026-05-10T03:00:00.000Z') },
    { fullPath: '/safe/backups/backup-20260501-030000.sql.gz', createdAt: new Date('2026-05-01T03:00:00.000Z') },
  ];

  const removable = planBackupRetention({
    backupDir: '/safe/backups',
    retentionDays: 7,
    minKeep: 3,
    now: new Date('2026-05-19T12:00:00.000Z'),
    files,
  });

  assert.deepEqual(removable, ['/safe/backups/backup-20260501-030000.sql.gz']);
});

test('planBackupRetention falla si BACKUP_DIR es invalido', () => {
  assert.throws(() => planBackupRetention({
    backupDir: '/',
    retentionDays: 14,
    minKeep: 3,
    files: [],
  }));
});

test('getBackupScheduleSummary calcula nextExpectedRunAt para hoy si la hora todavía no pasó', () => {
  const schedule = getBackupScheduleSummary(new Date('2026-05-19T03:30:00.000Z'));
  assert.equal(schedule.displayTime, '03:00');
  assert.equal(Boolean(schedule.nextExpectedRunAt), true);
  assert.equal(Boolean(schedule.lastExpectedRunAt), true);
});

test('getBackupHealthSummary devuelve RED para carpeta inexistente', () => {
  const health = getBackupHealthSummary({
    collection: {
      backupDir: '/missing/backups',
      exists: false,
      accessible: false,
      status: 'warning',
      warnings: ['La carpeta de backups configurada no existe o no es accesible para la API.'],
      itemCount: 0,
      totalSizeBytes: 0,
      latestBackupAt: null,
      latestSuccessfulBackupAt: null,
      backupAgeHours: null,
      latestStatus: null,
      items: [],
    },
    schedule: getBackupScheduleSummary(new Date('2026-05-19T12:00:00.000Z')),
    now: new Date('2026-05-19T12:00:00.000Z'),
    retentionDays: 14,
    minKeep: 3,
    restoreTestWarningDays: 30,
  });

  assert.equal(health.status, 'RED');
});

test('getBackupHealthSummary devuelve YELLOW para carpeta vacía', () => {
  const health = getBackupHealthSummary({
    collection: {
      backupDir: '/safe/backups',
      exists: true,
      accessible: true,
      status: 'warning',
      warnings: ['Todavía no se encontraron backups en la carpeta configurada.'],
      itemCount: 0,
      totalSizeBytes: 0,
      latestBackupAt: null,
      latestSuccessfulBackupAt: null,
      backupAgeHours: null,
      latestStatus: null,
      items: [],
    },
    schedule: getBackupScheduleSummary(new Date('2026-05-19T12:00:00.000Z')),
    now: new Date('2026-05-19T12:00:00.000Z'),
    retentionDays: 14,
    minKeep: 3,
    restoreTestWarningDays: 30,
  });

  assert.equal(health.status, 'YELLOW');
});

test('getBackupHealthSummary devuelve GREEN para backup reciente', () => {
  const health = getBackupHealthSummary({
    collection: {
      backupDir: '/safe/backups',
      exists: true,
      accessible: true,
      status: 'ok',
      warnings: [],
      itemCount: 1,
      totalSizeBytes: 128,
      latestBackupAt: new Date('2026-05-19T08:00:00.000Z'),
      latestSuccessfulBackupAt: new Date('2026-05-19T08:00:00.000Z'),
      backupAgeHours: 5,
      latestStatus: 'success',
      items: [
        {
          id: 'b1',
          fileName: 'backup-20260519-030000.sql.gz',
          createdAt: new Date('2026-05-19T08:00:00.000Z'),
          sizeBytes: 128,
          destination: '/safe/backups/backup-20260519-030000.sql.gz',
          status: 'success',
          restoreTestedAt: new Date('2026-05-18T10:00:00.000Z'),
          errorMessage: null,
          checksum: 'sha256',
          metadataJson: null,
          source: 'filesystem',
        },
      ],
    },
    schedule: getBackupScheduleSummary(new Date('2026-05-19T12:00:00.000Z')),
    now: new Date('2026-05-19T12:00:00.000Z'),
    retentionDays: 14,
    minKeep: 3,
    restoreTestWarningDays: 30,
  });

  assert.equal(health.status, 'GREEN');
});

test('getBackupHealthSummary devuelve YELLOW para backup de 35 horas', () => {
  const health = getBackupHealthSummary({
    collection: {
      backupDir: '/safe/backups',
      exists: true,
      accessible: true,
      status: 'warning',
      warnings: [],
      itemCount: 1,
      totalSizeBytes: 128,
      latestBackupAt: new Date('2026-05-18T01:00:00.000Z'),
      latestSuccessfulBackupAt: new Date('2026-05-18T01:00:00.000Z'),
      backupAgeHours: 35,
      latestStatus: 'success',
      items: [
        {
          id: 'b1',
          fileName: 'backup-20260518-030000.sql.gz',
          createdAt: new Date('2026-05-18T01:00:00.000Z'),
          sizeBytes: 128,
          destination: '/safe/backups/backup-20260518-030000.sql.gz',
          status: 'success',
          restoreTestedAt: new Date('2026-05-18T10:00:00.000Z'),
          errorMessage: null,
          checksum: 'sha256',
          metadataJson: null,
          source: 'filesystem',
        },
      ],
    },
    schedule: getBackupScheduleSummary(new Date('2026-05-19T12:00:00.000Z')),
    now: new Date('2026-05-19T12:00:00.000Z'),
    retentionDays: 14,
    minKeep: 3,
    restoreTestWarningDays: 30,
  });

  assert.equal(health.status, 'YELLOW');
});

test('getBackupHealthSummary devuelve RED para backup de 60 horas', () => {
  const health = getBackupHealthSummary({
    collection: {
      backupDir: '/safe/backups',
      exists: true,
      accessible: true,
      status: 'critical',
      warnings: [],
      itemCount: 1,
      totalSizeBytes: 128,
      latestBackupAt: new Date('2026-05-17T00:00:00.000Z'),
      latestSuccessfulBackupAt: new Date('2026-05-17T00:00:00.000Z'),
      backupAgeHours: 60,
      latestStatus: 'success',
      items: [
        {
          id: 'b1',
          fileName: 'backup-20260517-030000.sql.gz',
          createdAt: new Date('2026-05-17T00:00:00.000Z'),
          sizeBytes: 128,
          destination: '/safe/backups/backup-20260517-030000.sql.gz',
          status: 'success',
          restoreTestedAt: new Date('2026-05-10T10:00:00.000Z'),
          errorMessage: null,
          checksum: 'sha256',
          metadataJson: null,
          source: 'filesystem',
        },
      ],
    },
    schedule: getBackupScheduleSummary(new Date('2026-05-19T12:00:00.000Z')),
    now: new Date('2026-05-19T12:00:00.000Z'),
    retentionDays: 14,
    minKeep: 3,
    restoreTestWarningDays: 30,
  });

  assert.equal(health.status, 'RED');
});