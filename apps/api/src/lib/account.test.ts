import assert from 'node:assert/strict';
import test from 'node:test';
import { prisma } from './prisma';
import { resolveAccountAddonEntitlements, resolveAccountPlanLimit } from './account';

async function createAccount(label: string) {
  const suffix = `${label}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const user = await prisma.usuario.create({
    data: {
      nombre: 'Owner',
      apellido: label,
      email: `${suffix}@example.com`,
      passwordHash: 'secret',
    },
  });

  const account = await prisma.cuenta.create({
    data: {
      ownerId: user.id,
      plan: 'INITIAL',
      businessName: `Cuenta ${suffix}`,
      slug: suffix,
      countryCode: 'AR',
      branding: { create: { businessName: `Cuenta ${suffix}` } },
    },
  });

  return { userId: user.id, accountId: account.id };
}

async function cleanupAccount(input: { userId: string; accountId: string } | null | undefined) {
  if (!input) {
    return;
  }

  await prisma.accountAddonSubscription.deleteMany({ where: { accountId: input.accountId } });
  await prisma.accountBranding.deleteMany({ where: { accountId: input.accountId } });
  await prisma.accountSubscription.deleteMany({ where: { accountId: input.accountId } });
  await prisma.cuenta.deleteMany({ where: { id: input.accountId } });
  await prisma.usuario.deleteMany({ where: { id: input.userId } });
}

test('resolveAccountPlanLimit suma add-ons activos de barberos y sucursales', async () => {
  const account = await createAccount('Addon');

  try {
    await prisma.accountAddonSubscription.createMany({
      data: [
        {
          accountId: account.accountId,
          code: 'EXTRA_BARBERS',
          quantity: 2,
          status: 'ACTIVE',
        },
        {
          accountId: account.accountId,
          code: 'EXTRA_BRANCHES',
          quantity: 1,
          status: 'ACTIVE',
        },
      ],
    });

    const barbersLimit = await resolveAccountPlanLimit('INITIAL', 'barbers', account.accountId);
    const branchesLimit = await resolveAccountPlanLimit('INITIAL', 'branches', account.accountId);
    const entitlements = await resolveAccountAddonEntitlements(account.accountId);

    assert.equal(barbersLimit, 4);
    assert.equal(branchesLimit, 2);
    assert.equal(entitlements.barbers, 2);
    assert.equal(entitlements.branches, 1);
  } finally {
    await cleanupAccount(account);
  }
});
