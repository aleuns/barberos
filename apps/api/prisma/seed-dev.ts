import process from 'node:process';
import { PrismaClient } from '@prisma/client';
import { assertDevSeedAllowed, assertStrongSeedPassword, describeSeedMode, resolveDevPassword, resolveSeedEnvironment } from '../src/lib/seed-policy';
import { createScenarioBatchFixtures, createSeedBatch, loadSeedEnv, recordSeedAudit } from './seed-support';

const prisma = new PrismaClient();

async function main() {
  loadSeedEnv();

  const environment = resolveSeedEnvironment();
  assertDevSeedAllowed(environment);
  const password = resolveDevPassword();

  if (!password) {
    throw new Error('DEV_PASSWORD o DEMO_PASSWORD es obligatoria para seed:dev.');
  }

  assertStrongSeedPassword(password, 'La contraseña de seed:dev');

  await recordSeedAudit(prisma, 'SEED_DEV_STARTED', {
    environment,
    script: 'seed:dev',
    timestamp: new Date().toISOString(),
  });

  const batch = await createSeedBatch(prisma, {
    name: `dev-${Date.now()}`,
    origin: 'DEV',
    environment,
    createdBy: 'seed:dev',
    metadataJson: { script: 'seed:dev' },
  });

  const created = await createScenarioBatchFixtures(prisma, { batchId: batch.id, password });

  await recordSeedAudit(prisma, 'SEED_DEV_COMPLETED', {
    environment,
    script: 'seed:dev',
    batchId: batch.id,
    createdScenarios: created.length,
    timestamp: new Date().toISOString(),
  });

  console.log(`✅ Seed dev completado (${describeSeedMode(environment)})`);
  console.log(`Batch ID: ${batch.id}`);
  console.log(`Escenarios sincronizados: ${created.length}`);
  console.table(created.map((scenario) => ({
    slug: scenario.slug,
    plan: scenario.plan,
    subscriptionStatus: scenario.subscriptionStatus,
    expectedAccess: scenario.expectedAccess,
    branches: scenario.branches,
  })));
}

void main()
  .catch(async (error) => {
    console.error(error instanceof Error ? error.message : 'No pudimos generar los datos dev.');
    process.exitCode = 1;
    try {
      await recordSeedAudit(prisma, 'SEED_DEV_ABORTED', {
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