import process from 'node:process';
import { PrismaClient } from '@prisma/client';
import {
  assertDemoSeedAllowed,
  describeSeedMode,
  parseBooleanEnv,
  resolveSeedEnvironment,
} from '../src/lib/seed-policy';
import { cleanupSeedBatches, createScenarioBatchFixtures, createSeedBatch, loadSeedEnv, recordSeedAudit } from './seed-support';

const prisma = new PrismaClient();

async function main() {
  loadSeedEnv();

  const environment = resolveSeedEnvironment();
  const allowStaging = parseBooleanEnv(process.env.ALLOW_STAGING_DEMO_SEED);
  const allowProduction = parseBooleanEnv(process.env.ALLOW_PRODUCTION_DEMO_SEED);
  const backupConfirmed = parseBooleanEnv(process.env.BACKUP_CONFIRMED);
  const acknowledgedRisk = parseBooleanEnv(process.env.I_UNDERSTAND_THIS_CAN_CREATE_DEMO_DATA);

  assertDemoSeedAllowed(environment, { allowStaging, allowProduction, backupConfirmed, acknowledgedRisk });

  if (environment !== 'production') {
    await cleanupSeedBatches(prisma, 'DEMO', environment);
  } else {
    const existingProductionBatches = await prisma.seedBatch.count({ where: { origin: 'DEMO', environment } });
    if (existingProductionBatches > 0) {
      throw new Error('Abortado: ya existe un batch demo registrado en producción y seed:demo no elimina datos en ese entorno.');
    }
  }

  await recordSeedAudit(prisma, 'SEED_DEMO_STARTED', {
    environment,
    script: 'seed:demo',
    timestamp: new Date().toISOString(),
  });

  const batch = await createSeedBatch(prisma, {
    name: `demo-${environment}-${Date.now()}`,
    origin: 'DEMO',
    environment,
    createdBy: 'seed:demo',
    metadataJson: { script: 'seed:demo' },
  });

  const password = process.env.DEMO_SEED_PASSWORD?.trim() || 'SeedBarber2026!';
  const created = await createScenarioBatchFixtures(prisma, { batchId: batch.id, password });

  await recordSeedAudit(prisma, 'SEED_DEMO_COMPLETED', {
    environment,
    script: 'seed:demo',
    batchId: batch.id,
    createdScenarios: created.length,
    timestamp: new Date().toISOString(),
  });

  console.log(`✅ Seed demo completado (${describeSeedMode(environment)})`);
  console.log(`Batch ID: ${batch.id}`);
  console.log(`Escenarios creados: ${created.length}`);
  console.log(`Password común demo: ${password}`);
  console.table(created);
}

void main()
  .catch(async (error) => {
    console.error(error instanceof Error ? error.message : 'No pudimos generar los datos demo.');
    process.exitCode = 1;
    try {
      await recordSeedAudit(prisma, 'SEED_DEMO_ABORTED_PRODUCTION', {
        script: 'seed:demo',
        error: error instanceof Error ? error.message : 'unknown-error',
        timestamp: new Date().toISOString(),
      });
    } catch {
      // ignore audit failure on abort
    }
  })
  .finally(async () => {
    await prisma.$disconnect();
  });