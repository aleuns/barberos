import assert from 'node:assert/strict';
import test from 'node:test';
import { AccountPlan } from '@prisma/client';
import { prisma } from '../lib/prisma';
import {
  awardReferralPointsIfEligible,
  awardReferralRewardForEvent,
  createReferralForNewAccount,
  ensureReferralCodeForAccount,
  getReferralPointsForPlan,
  settleReferralRewardLedgerEntry,
  validateReferralCode,
} from './referral.service';
import { ensurePlanCatalogSeeded } from './plan-catalog.service';

async function createAccount(label: string, plan: AccountPlan = 'INITIAL') {
  const suffix = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  await ensurePlanCatalogSeeded(prisma);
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
    assert.equal(valid.item?.promotionType, 'FREE_DAYS');
    assert.equal(valid.item?.freeDays, 60);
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

test('awardReferralRewardForEvent acredita +10 al referente cuando se crea la cuenta', async () => {
  const referrer = await createAccount('AccountCreated-Referrer');
  const referred = await createAccount('AccountCreated-Referred', 'PROFESSIONAL');

  try {
    const code = await ensureReferralCodeForAccount(referrer.accountId);
    await createReferralForNewAccount(referred.accountId, code.code);

    const result = await awardReferralRewardForEvent(referred.accountId, 'ACCOUNT_CREATED', { plan: 'PROFESSIONAL' });
    const referral = await prisma.referral.findUniqueOrThrow({ where: { referredAccountId: referred.accountId } });
    const ledger = await prisma.referralPointLedger.findMany({ where: { referralId: referral.id }, orderBy: { createdAt: 'asc' } });

    assert.equal(result.applied, true);
    assert.equal(result.points, 10);
    assert.equal(referral.status, 'ACTIVE');
    assert.equal(referral.referrerAwardedPoints, 10);
    assert.equal(referral.referredAwardedPoints, 0);
    assert.equal(ledger.length, 1);
    assert.equal(ledger[0].type, 'REFERRER_REWARD');
    assert.equal(ledger[0].event, 'ACCOUNT_CREATED');
    assert.equal(ledger[0].status, 'CONFIRMED');
    assert.equal(ledger[0].points, 10);
  } finally {
    await cleanupAccounts(referrer, referred);
  }
});

test('awardReferralPointsIfEligible acredita +100 al referente en el primer pago aprobado y no duplica con webhooks repetidos', async () => {
  const referrer = await createAccount('Idempotent-Referrer');
  const referred = await createAccount('Idempotent-Referred', 'PROFESSIONAL');

  try {
    const code = await ensureReferralCodeForAccount(referrer.accountId);
    await createReferralForNewAccount(referred.accountId, code.code);
    await awardReferralRewardForEvent(referred.accountId, 'ACCOUNT_CREATED', { plan: 'PROFESSIONAL' });

    const first = await awardReferralPointsIfEligible(referred.accountId, 'PROFESSIONAL');
    const second = await awardReferralPointsIfEligible(referred.accountId, 'PROFESSIONAL');
    const referral = await prisma.referral.findUniqueOrThrow({ where: { referredAccountId: referred.accountId } });
    const ledger = await prisma.referralPointLedger.findMany({ where: { referralId: referral.id }, orderBy: { createdAt: 'asc' } });

    assert.equal(first.applied, true);
    assert.equal(second.applied, false);
    assert.equal(ledger.length, 2);
    assert.equal(referral.status, 'POINTS_AWARDED');
    assert.equal(referral.referrerAwardedPoints, 110);
    assert.equal(referral.referredAwardedPoints, 0);
    assert.deepEqual(ledger.map((item) => item.event), ['ACCOUNT_CREATED', 'FIRST_PAYMENT_APPROVED']);
    assert.deepEqual(ledger.map((item) => item.points), [10, 100]);
  } finally {
    await cleanupAccounts(referrer, referred);
  }
});

test('awardReferralRewardForEvent no suma puntos si el código fue pausado', async () => {
  const referrer = await createAccount('PausedCode-Referrer');
  const referred = await createAccount('PausedCode-Referred', 'PROFESSIONAL');

  try {
    const code = await ensureReferralCodeForAccount(referrer.accountId);
    await createReferralForNewAccount(referred.accountId, code.code);
    await prisma.referralCode.update({ where: { id: code.id }, data: { active: false } });

    const result = await awardReferralRewardForEvent(referred.accountId, 'ACCOUNT_CREATED', { plan: 'PROFESSIONAL' });
    const referral = await prisma.referral.findUniqueOrThrow({ where: { referredAccountId: referred.accountId } });
    const ledger = await prisma.referralPointLedger.findMany({ where: { referralId: referral.id } });

    assert.equal(result.applied, false);
    assert.equal(ledger.length, 0);
    assert.equal(referral.referrerAwardedPoints, 0);
  } finally {
    await cleanupAccounts(referrer, referred);
  }
});

test('settleReferralRewardLedgerEntry marca una recompensa del referente como liquidada manualmente', async () => {
  const referrer = await createAccount('Settled-Referrer');
  const referred = await createAccount('Settled-Referred', 'PROFESSIONAL');

  try {
    const code = await ensureReferralCodeForAccount(referrer.accountId);
    await createReferralForNewAccount(referred.accountId, code.code);
    await awardReferralRewardForEvent(referred.accountId, 'ACCOUNT_CREATED', { plan: 'PROFESSIONAL' });
    const ledger = await prisma.referralPointLedger.findFirstOrThrow({
      where: {
        accountId: referrer.accountId,
        type: 'REFERRER_REWARD',
        event: 'ACCOUNT_CREATED',
      },
    });

    const settled = await settleReferralRewardLedgerEntry(ledger.id, {
      note: 'Liquidado por Superadmin',
      performedByUserId: referrer.userId,
    });

    assert.equal(settled.status, 'SETTLED');
    assert.equal(settled.settledAt instanceof Date, true);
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