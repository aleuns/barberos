import assert from 'node:assert/strict';
import test from 'node:test';
import { Prisma } from '@prisma/client';
import { listPlanCatalog, resolvePlanCommercialSnapshot } from './plan-catalog.service';

function missingPlanCatalogTableError() {
  return new Prisma.PrismaClientKnownRequestError(
    'The table `public.PlanCatalog` does not exist in the current database.',
    {
      code: 'P2021',
      clientVersion: 'test',
      meta: { modelName: 'PlanCatalog', table: 'public.PlanCatalog' },
    },
  );
}

test('listPlanCatalog falls back to env/default definitions when plan catalog tables are unavailable', async () => {
  const db = {
    planCatalog: {
      upsert: async () => {
        throw missingPlanCatalogTableError();
      },
      findMany: async () => {
        throw missingPlanCatalogTableError();
      },
      findUnique: async () => {
        throw missingPlanCatalogTableError();
      },
    },
    planPrice: {
      findFirst: async () => null,
      create: async () => null,
    },
  } as never;

  const plans = await listPlanCatalog(db, { activeOnly: true, publiclyAvailableOnly: true });

  assert.equal(plans.length, 3);
  assert.deepEqual(plans.map((plan) => plan.code), ['INITIAL', 'PROFESSIONAL', 'MULTI_BRANCH']);
  assert.ok(plans.every((plan) => typeof plan.amount === 'number'));
});

test('resolvePlanCommercialSnapshot falls back cleanly when plan catalog tables are unavailable', async () => {
  const db = {
    planCatalog: {
      upsert: async () => {
        throw missingPlanCatalogTableError();
      },
      findMany: async () => {
        throw missingPlanCatalogTableError();
      },
      findUnique: async () => {
        throw missingPlanCatalogTableError();
      },
    },
    planPrice: {
      findFirst: async () => null,
      create: async () => null,
    },
  } as never;

  const snapshot = await resolvePlanCommercialSnapshot(db, 'PROFESSIONAL');

  assert.equal(snapshot.code, 'PROFESSIONAL');
  assert.equal(snapshot.name, 'Profesional');
  assert.equal(snapshot.planId, null);
  assert.ok(snapshot.amount >= 0);
});