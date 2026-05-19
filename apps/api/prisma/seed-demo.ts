import process from 'node:process';
import { PrismaClient } from '@prisma/client';
import {
  assertDemoSeedAllowed,
  assertStrongSeedPassword,
  describeSeedMode,
  parseBooleanEnv,
  resolveDemoPassword,
  resolveSeedEnvironment,
} from '../src/lib/seed-policy';
import { createScenarioBatchFixtures, createSeedBatch, loadSeedEnv, recordSeedAudit } from './seed-support';

const prisma = new PrismaClient();

async function main() {
  loadSeedEnv();

  const environment = resolveSeedEnvironment();
  const allowStaging = parseBooleanEnv(process.env.ALLOW_STAGING_DEMO_SEED);
  const allowProduction = parseBooleanEnv(process.env.ALLOW_PRODUCTION_DEMO_SEED);
  const backupConfirmed = parseBooleanEnv(process.env.BACKUP_CONFIRMED);
  const productionDemoPassword = process.env.DEMO_PASSWORD?.trim() || '';
  const password = resolveDemoPassword();

  assertDemoSeedAllowed(environment, {
    allowStaging,
    allowProduction,
    backupConfirmed,
    demoPasswordDefined: Boolean(productionDemoPassword),
  });

  if (!password) {
    throw new Error("DEMO_PASSWORD es obligatoria para seed:demo. Definila en tu .env real o ejecuta: DEMO_PASSWORD='DemoSegura123!Aa' npm run seed:demo -w @barberia/api");
  }

  assertStrongSeedPassword(password, 'La contraseña demo');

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
    console.error(error instanceof Error ? error.message : 'No pudimos generar los datos demo.');
    process.exitCode = 1;
    try {
      await recordSeedAudit(prisma, 'SEED_DEMO_ABORTED', {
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