import process from 'node:process';
import { PrismaClient } from '@prisma/client';
import { assertDevSeedAllowed, describeSeedMode, resolveSeedEnvironment } from '../src/lib/seed-policy';
import { cleanupSeedBatches, createScenarioBatchFixtures, createSeedBatch, loadSeedEnv, recordSeedAudit } from './seed-support';

const prisma = new PrismaClient();

async function main() {
  loadSeedEnv();

  const environment = resolveSeedEnvironment();
  assertDevSeedAllowed(environment);

  await recordSeedAudit(prisma, 'SEED_DEV_STARTED', {
    environment,
    script: 'seed:dev',
    timestamp: new Date().toISOString(),
  });

  const removedBatches = await cleanupSeedBatches(prisma, 'DEV', environment);
  const batch = await createSeedBatch(prisma, {
    name: `dev-${Date.now()}`,
    origin: 'DEV',
    environment,
    createdBy: 'seed:dev',
    metadataJson: { script: 'seed:dev', removedBatches },
  });

  const password = process.env.DEV_SEED_PASSWORD?.trim() || 'SeedBarber2026!';
  const created = await createScenarioBatchFixtures(prisma, { batchId: batch.id, password });

  await recordSeedAudit(prisma, 'SEED_DEV_COMPLETED', {
    environment,
    script: 'seed:dev',
    batchId: batch.id,
    removedBatches,
    createdScenarios: created.length,
    timestamp: new Date().toISOString(),
  });

  console.log(`✅ Seed dev completado (${describeSeedMode(environment)})`);
  console.log(`Batch ID: ${batch.id}`);
  console.log(`Batches previos removidos: ${removedBatches}`);
  console.log(`Escenarios creados: ${created.length}`);
  console.log(`Password común dev: ${password}`);
  console.table(created);
}

void main()
  .catch(async (error) => {
    console.error(error instanceof Error ? error.message : 'No pudimos generar los datos dev.');
    process.exitCode = 1;
    try {
      await recordSeedAudit(prisma, 'SEED_DEV_ABORTED_PRODUCTION', {
        script: 'seed:dev',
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