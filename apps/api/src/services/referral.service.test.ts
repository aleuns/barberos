import assert from 'node:assert/strict';
import test from 'node:test';
import { AccountPlan } from '@prisma/client';
import { prisma } from '../lib/prisma';
import {
  awardReferralPointsIfEligible,
  createReferralForNewAccount,
  ensureReferralCodeForAccount,
  getReferralPointsForPlan,
  validateReferralCode,
} from './referral.service';

async function createAccount(label: string, plan: AccountPlan = 'INITIAL') {
  const suffix = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const user = await prisma.usuario.create({
    data: {
      nombre: 'Test',
      apellido: label,
      email: `${label.toLowerCase()}-${suffix}@example.com`,
      passwordHash: 'secret',
    },
  });

  const account = await prisma.cuenta.create({
    data: {
      ownerId: user.id,
      plan,
      businessName: `Barberia ${label} ${suffix}`,
      slug: `${label.toLowerCase()}-${suffix}`,
      countryCode: 'AR',
      branding: {
        create: {
          businessName: `Barberia ${label}`,
        },
      },
    },
  });

  return { userId: user.id, accountId: account.id };
}

async function cleanupAccounts(...items: Array<{ userId: string; accountId: string } | null | undefined>) {
  const validItems = items.filter(Boolean) as Array<{ userId: string; accountId: string }>;
  const accountIds = validItems.map((item) => item.accountId);
  const userIds = validItems.map((item) => item.userId);

  if (accountIds.length > 0) {
    await prisma.referralPointLedger.deleteMany({ where: { accountId: { in: accountIds } } });
    await prisma.referral.deleteMany({ where: { OR: [{ referrerAccountId: { in: accountIds } }, { referredAccountId: { in: accountIds } }] } });
    await prisma.referralCode.deleteMany({ where: { accountId: { in: accountIds } } });
    await prisma.accountBranding.deleteMany({ where: { accountId: { in: accountIds } } });
    await prisma.accountSubscription.deleteMany({ where: { accountId: { in: accountIds } } });
    await prisma.cuenta.deleteMany({ where: { id: { in: accountIds } } });
  }

  if (userIds.length > 0) {
    await prisma.usuario.deleteMany({ where: { id: { in: userIds } } });
  }
}

test('getReferralPointsForPlan devuelve 1, 2 y 3 según el plan', () => {
  assert.equal(getReferralPointsForPlan('INITIAL'), 1);
  assert.equal(getReferralPointsForPlan('PROFESSIONAL'), 2);
  assert.equal(getReferralPointsForPlan('MULTI_BRANCH'), 3);
});

test('validateReferralCode valida códigos existentes y activos', async () => {
  const referrer = await createAccount('Validate');

  try {
    const code = await ensureReferralCodeForAccount(referrer.accountId);
    const valid = await validateReferralCode(code.code.toLowerCase());
    const invalid = await validateReferralCode('NOPE000');

    assert.equal(valid.valid, true);
    assert.equal(valid.item?.accountId, referrer.accountId);
    assert.equal(invalid.valid, false);
    assert.match(invalid.message ?? '', /No encontramos ese código de referido/i);
  } finally {
    await cleanupAccounts(referrer);
  }
});

test('createReferralForNewAccount crea la relación pendiente para una cuenta nueva', async () => {
  const referrer = await createAccount('Referrer');
  const referred = await createAccount('Referred', 'PROFESSIONAL');

  try {
    const code = await ensureReferralCodeForAccount(referrer.accountId);
    const referral = await createReferralForNewAccount(referred.accountId, code.code);

    assert.equal(referral?.referrerAccountId, referrer.accountId);
    assert.equal(referral?.referredAccountId, referred.accountId);
    assert.equal(referral?.status, 'PENDING');
    assert.equal(referral?.initialPlan, 'PROFESSIONAL');
  } finally {
    await cleanupAccounts(referrer, referred);
  }
});

for (const scenario of [
  { plan: 'INITIAL' as const, expectedPoints: 1 },
  { plan: 'PROFESSIONAL' as const, expectedPoints: 2 },
  { plan: 'MULTI_BRANCH' as const, expectedPoints: 3 },
]) {
  test(`awardReferralPointsIfEligible acredita ${scenario.expectedPoints} punto(s) a ambos lados para ${scenario.plan}`, async () => {
    const referrer = await createAccount(`Award-${scenario.plan}-Referrer`);
    const referred = await createAccount(`Award-${scenario.plan}-Referred`, scenario.plan);

    try {
      const code = await ensureReferralCodeForAccount(referrer.accountId);
      await createReferralForNewAccount(referred.accountId, code.code);

      const result = await awardReferralPointsIfEligible(referred.accountId, scenario.plan);
      const referral = await prisma.referral.findUniqueOrThrow({ where: { referredAccountId: referred.accountId } });
      const ledger = await prisma.referralPointLedger.findMany({ where: { referralId: referral.id }, orderBy: { createdAt: 'asc' } });

      assert.equal(result.applied, true);
      assert.equal(referral.status, 'POINTS_AWARDED');
      assert.equal(referral.referrerAwardedPoints, scenario.expectedPoints);
      assert.equal(referral.referredAwardedPoints, scenario.expectedPoints);
      assert.equal(ledger.length, 2);
      assert.deepEqual(ledger.map((item) => item.type).sort(), ['REFERRED_WELCOME_REWARD', 'REFERRER_REWARD']);
      assert.deepEqual(ledger.map((item) => item.points), [scenario.expectedPoints, scenario.expectedPoints]);
    } finally {
      await cleanupAccounts(referrer, referred);
    }
  });
}

test('awardReferralPointsIfEligible es idempotente y no duplica movimientos', async () => {
  const referrer = await createAccount('Idempotent-Referrer');
  const referred = await createAccount('Idempotent-Referred', 'PROFESSIONAL');

  try {
    const code = await ensureReferralCodeForAccount(referrer.accountId);
    await createReferralForNewAccount(referred.accountId, code.code);

    const first = await awardReferralPointsIfEligible(referred.accountId, 'PROFESSIONAL');
    const second = await awardReferralPointsIfEligible(referred.accountId, 'PROFESSIONAL');
    const referral = await prisma.referral.findUniqueOrThrow({ where: { referredAccountId: referred.accountId } });
    const ledger = await prisma.referralPointLedger.findMany({ where: { referralId: referral.id } });

    assert.equal(first.applied, true);
    assert.equal(second.applied, false);
    assert.equal(ledger.length, 2);
    assert.equal(referral.referrerAwardedPoints, 2);
    assert.equal(referral.referredAwardedPoints, 2);
  } finally {
    await cleanupAccounts(referrer, referred);
  }
});

test('awardReferralPointsIfEligible no aplica nada cuando la cuenta no tiene referido', async () => {
  const account = await createAccount('NoReferral');

  try {
    const result = await awardReferralPointsIfEligible(account.accountId, 'INITIAL');
    assert.equal(result.applied, false);
    assert.equal(result.points, 0);
  } finally {
    await cleanupAccounts(account);
  }
});