import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import bcrypt from 'bcryptjs';
import { buildServer } from '../server';
import { buildBackupFileName } from '../lib/backups';
import { env } from '../lib/env';
import { prisma } from '../lib/prisma';

type Fixture = {
  superadminId: string;
  superadminEmail: string;
  ownerId: string;
  ownerEmail: string;
  barberiaId: string;
  accountId: string;
};

async function createFixture() {
  const suffix = `system-backups-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const passwordHash = await bcrypt.hash('Segura1234!Aa', 10);

  const [superadmin, owner] = await Promise.all([
    prisma.usuario.create({
      data: {
        nombre: 'Administrador',
        apellido: 'Sistema',
        email: `superadmin-${suffix}@example.com`,
        passwordHash,
        platformRole: 'SUPERADMIN',
      },
    }),
    prisma.usuario.create({
      data: {
        nombre: 'Owner',
        apellido: suffix,
        email: `owner-${suffix}@example.com`,
        passwordHash,
      },
    }),
  ]);

  const account = await prisma.cuenta.create({
    data: {
      ownerId: owner.id,
      plan: 'PROFESSIONAL',
      businessName: `Cuenta ${suffix}`,
      phone: '5491111111111',
      countryCode: 'AR',
      slug: `cuenta-${suffix}`,
      subscription: {
        create: {
          plan: 'PROFESSIONAL',
          countryCode: 'AR',
          status: 'ACTIVE',
          provider: 'MANUAL',
          externalReference: `ext-${suffix}`,
        },
      },
    },
  });

  const barberia = await prisma.barberia.create({
    data: {
      cuentaId: account.id,
      nombre: `Barberia ${suffix}`,
      pais: 'Argentina',
    },
  });

  await prisma.usuarioBarberia.create({
    data: {
      usuarioId: owner.id,
      barberiaId: barberia.id,
      rol: 'OWNER',
    },
  });

  return {
    superadminId: superadmin.id,
    superadminEmail: superadmin.email,
    ownerId: owner.id,
    ownerEmail: owner.email,
    barberiaId: barberia.id,
    accountId: account.id,
  } satisfies Fixture;
}

async function cleanupFixture(fixture: Fixture) {
  await prisma.technicalAuditLog.deleteMany({ where: { actorUserId: fixture.superadminId, action: { in: ['BACKUP_STATUS_VIEWED', 'BACKUP_HEALTH_RED_DETECTED', 'BACKUP_DIR_INACCESSIBLE', 'BACKUP_STALE_DETECTED'] } } });
  await prisma.backupRun.deleteMany({ where: { destination: { contains: 'backup-202605' } } });
  await prisma.usuarioBarberia.deleteMany({ where: { barberiaId: fixture.barberiaId } });
  await prisma.barberia.delete({ where: { id: fixture.barberiaId } });
  await prisma.accountSubscription.deleteMany({ where: { accountId: fixture.accountId } });
  await prisma.cuenta.delete({ where: { id: fixture.accountId } });
  await prisma.usuario.deleteMany({ where: { id: { in: [fixture.superadminId, fixture.ownerId] } } });
}

function authHeader(app: Awaited<ReturnType<typeof buildServer>>, input: { id: string; email: string; barberiaId?: string; platformRole?: 'USER' | 'SUPERADMIN' }) {
  const token = app.jwt.sign({
    sub: input.id,
    email: input.email,
    barberiaId: input.barberiaId,
    platformRole: input.platformRole,
  });

  return { authorization: `Bearer ${token}` };
}

test('GET /api/system/backups devuelve warning si la carpeta no existe', async () => {
  const app = await buildServer();
  const fixture = await createFixture();
  const previousBackupDir = env.BACKUP_DIR;

  env.BACKUP_DIR = path.join(os.tmpdir(), `missing-backups-${Date.now()}`);

  try {
    const response = await app.inject({
      method: 'GET',
      url: '/api/system/backups',
      headers: authHeader(app, { id: fixture.superadminId, email: fixture.superadminEmail, platformRole: 'SUPERADMIN' }),
    });

    assert.equal(response.statusCode, 200);
    const body = response.json();
    assert.equal(body.health.status, 'RED');
    assert.equal(body.health.errors[0], 'La carpeta de backups configurada no existe o no es accesible para la API.');
    assert.equal(typeof body.schedule.nextExpectedRunAt, 'string');
  } finally {
    env.BACKUP_DIR = previousBackupDir;
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('GET /api/system/backups lista backups .sql.gz ordenados desc', async () => {
  const app = await buildServer();
  const fixture = await createFixture();
  const previousBackupDir = env.BACKUP_DIR;
  const tempDir = await mkdtemp(path.join(os.tmpdir(), 'barber-manager-backups-'));
  const now = new Date();
  const latestCreatedAt = new Date(now.getTime() - (10 * 60 * 1000));
  const olderCreatedAt = new Date(now.getTime() - (26 * 60 * 60 * 1000));
  const latestFileName = buildBackupFileName(latestCreatedAt);
  const olderFileName = buildBackupFileName(olderCreatedAt);
  const latestFile = path.join(tempDir, latestFileName);
  const olderFile = path.join(tempDir, olderFileName);

  env.BACKUP_DIR = tempDir;

  try {
    await writeFile(olderFile, 'older backup data');
    await writeFile(latestFile, 'latest backup data');

    const backupRun = await prisma.backupRun.create({
      data: {
        status: 'SUCCESS',
        startedAt: new Date(latestCreatedAt.getTime() - (5 * 60 * 1000)),
        finishedAt: latestCreatedAt,
        destination: latestFile,
        sizeBytes: BigInt(17),
        checksum: 'sha256-test',
        restoreTestedAt: new Date(now.getTime() - (2 * 60 * 60 * 1000)),
      },
    });

    const response = await app.inject({
      method: 'GET',
      url: '/api/system/backups',
      headers: authHeader(app, { id: fixture.superadminId, email: fixture.superadminEmail, platformRole: 'SUPERADMIN' }),
    });

    assert.equal(response.statusCode, 200);
    const body = response.json();
    assert.equal(body.totalBackups, 2);
    assert.equal(body.items[0].fileName, latestFileName);
    assert.equal(body.items[1].fileName, olderFileName);
    assert.equal(body.items[0].id, backupRun.id);
    assert.equal(body.items[0].restoreTestedAt, new Date(now.getTime() - (2 * 60 * 60 * 1000)).toISOString());
    assert.equal(body.health.status, 'GREEN');
    assert.equal(typeof body.schedule.nextExpectedRunAt, 'string');
    assert.equal(body.retentionDays, 14);
    assert.equal(body.minKeep, 3);
  } finally {
    env.BACKUP_DIR = previousBackupDir;
    await rm(tempDir, { recursive: true, force: true });
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('GET /api/system/backups requiere SUPERADMIN', async () => {
  const app = await buildServer();
  const fixture = await createFixture();

  try {
    const response = await app.inject({
      method: 'GET',
      url: '/api/system/backups',
      headers: authHeader(app, {
        id: fixture.ownerId,
        email: fixture.ownerEmail,
        barberiaId: fixture.barberiaId,
        platformRole: 'USER',
      }),
    });

    assert.equal(response.statusCode, 403);
  } finally {
    await cleanupFixture(fixture);
    await app.close();
  }
});