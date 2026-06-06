import assert from 'node:assert/strict';
import test from 'node:test';
import { Prisma } from '@prisma/client';
import { prisma } from './prisma';
import { resolveAccountAddonEntitlements, resolveAccountEntitlements, resolveAccountPlanLimit } from './account';
import { ensurePlanCatalogSeeded } from '../services/plan-catalog.service';
import { resolvePlanCommercialSnapshot } from '../services/plan-catalog.service';

async function createAccount(label: string) {
  await ensurePlanCatalogSeeded(prisma);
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

test('resolveAccountEntitlements aplica effectivePlan desde overlay activo y preserva realPlan', async () => {
  const account = await createAccount('OverlayMulti');

  try {
    await prisma.accountSubscription.create({
      data: {
        accountId: account.accountId,
        plan: 'INITIAL',
        countryCode: 'AR',
        status: 'TRIAL',
        provider: 'MANUAL',
        externalReference: `overlay-${account.accountId}`,
      },
    });

    const template = await prisma.benefitTemplate.create({
      data: {
        code: `OVERLAY_MULTI_${Date.now()}`,
        name: 'Overlay multi',
        accessStatus: 'ACTIVE',
        effectivePlan: 'MULTI_BRANCH',
        createdByUserId: account.userId,
        updatedByUserId: account.userId,
      },
    });

    const assignment = await prisma.benefitAssignment.create({
      data: {
        templateId: template.id,
        accountId: account.accountId,
        grantedByUserId: account.userId,
        permanent: true,
        accessOverlay: {
          create: {
            accountId: account.accountId,
            displayName: 'Overlay multi',
            reasonCode: template.code,
            accessStatus: 'ACTIVE',
            effectivePlan: 'MULTI_BRANCH',
            permanent: true,
          },
        },
      },
    });

    const entitlements = await resolveAccountEntitlements(account.accountId);
    const multiSnapshot = await resolvePlanCommercialSnapshot(prisma, 'MULTI_BRANCH');
    assert.ok(entitlements);
    assert.equal(entitlements?.realPlan, 'INITIAL');
    assert.equal(entitlements?.realSubscriptionStatus, 'TRIAL');
    assert.equal(entitlements?.effectivePlan, 'MULTI_BRANCH');
    assert.equal(entitlements?.accessReason, 'ACCESS_OVERLAY');
    assert.equal(entitlements?.limits.barbers, multiSnapshot.maxBarbers);
    assert.equal(entitlements?.limits.branches, multiSnapshot.maxBranches);
    assert.equal(entitlements?.features.includes('MULTI_BRANCH'), true);
    assert.equal(entitlements?.features.includes('ACCOUNT_LANDING'), true);
    assert.equal(entitlements?.features.includes('PUBLIC_BOOKING'), true);

    await prisma.accountAccessOverlay.updateMany({
      where: { benefitAssignmentId: assignment.id },
      data: { status: 'REVOKED', revokedAt: new Date() },
    });

    const revokedEntitlements = await resolveAccountEntitlements(account.accountId);
    assert.equal(revokedEntitlements?.effectivePlan, 'INITIAL');
    assert.equal(revokedEntitlements?.accessReason, 'SUBSCRIPTION_OK');
    assert.equal(revokedEntitlements?.limits.barbers, 2);
    assert.equal(revokedEntitlements?.features.includes('ACCOUNT_LANDING'), false);
    assert.equal(revokedEntitlements?.features.includes('PUBLIC_BOOKING'), false);
  } finally {
    await prisma.accountAccessOverlay.deleteMany({ where: { accountId: account.accountId } });
    await prisma.benefitAssignment.deleteMany({ where: { accountId: account.accountId } });
    await prisma.benefitTemplate.deleteMany({ where: { createdByUserId: account.userId } });
    await cleanupAccount(account);
  }
});

test('resolveAccountEntitlements ignora overlay vencido y no altera providerReferenceId de la suscripción real', async () => {
  const account = await createAccount('OverlayExpired');

  try {
    await prisma.accountSubscription.create({
      data: {
        accountId: account.accountId,
        plan: 'INITIAL',
        countryCode: 'AR',
        status: 'PENDING_PAYMENT',
        provider: 'MERCADO_PAGO',
        externalReference: `overlay-expired-${account.accountId}`,
        providerReferenceId: `preapproval-${account.accountId}`,
      },
    });

    const template = await prisma.benefitTemplate.create({
      data: {
        code: `OVERLAY_EXPIRED_${Date.now()}`,
        name: 'Overlay vencido',
        accessStatus: 'ACTIVE',
        effectivePlan: 'MULTI_BRANCH',
        createdByUserId: account.userId,
        updatedByUserId: account.userId,
      },
    });

    await prisma.benefitAssignment.create({
      data: {
        templateId: template.id,
        accountId: account.accountId,
        grantedByUserId: account.userId,
        startsAt: new Date(Date.now() - 2 * 24 * 60 * 60 * 1000),
        endsAt: new Date(Date.now() - 60_000),
        accessOverlay: {
          create: {
            accountId: account.accountId,
            displayName: 'Overlay vencido',
            reasonCode: template.code,
            accessStatus: 'ACTIVE',
            effectivePlan: 'MULTI_BRANCH',
            startsAt: new Date(Date.now() - 2 * 24 * 60 * 60 * 1000),
            endsAt: new Date(Date.now() - 60_000),
          },
        },
      },
    });

    const entitlements = await resolveAccountEntitlements(account.accountId);
    const subscription = await prisma.accountSubscription.findUniqueOrThrow({
      where: { accountId: account.accountId },
      select: { providerReferenceId: true },
    });

    assert.equal(entitlements?.effectivePlan, 'INITIAL');
    assert.equal(entitlements?.accessReason, 'PAYMENT_REQUIRED');
    assert.equal(entitlements?.features.includes('ACCOUNT_LANDING'), false);
    assert.equal(subscription.providerReferenceId, `preapproval-${account.accountId}`);
  } finally {
    await prisma.accountAccessOverlay.deleteMany({ where: { accountId: account.accountId } });
    await prisma.benefitAssignment.deleteMany({ where: { accountId: account.accountId } });
    await prisma.benefitTemplate.deleteMany({ where: { createdByUserId: account.userId } });
    await cleanupAccount(account);
  }
});

test('resolveAccountEntitlements cae al feature set actual cuando el PlanCatalog persistido usa features legacy', async () => {
  const account = await createAccount('OverlayLegacyCatalog');
  const originalPlanCatalog = await prisma.planCatalog.findUniqueOrThrow({
    where: { code: 'MULTI_BRANCH' },
    select: { featuresJson: true },
  });

  try {
    await prisma.accountSubscription.create({
      data: {
        accountId: account.accountId,
        plan: 'PROFESSIONAL',
        countryCode: 'AR',
        status: 'PENDING_PAYMENT',
        provider: 'MERCADO_PAGO',
        externalReference: `overlay-legacy-${account.accountId}`,
      },
    });

    await prisma.planCatalog.update({
      where: { code: 'MULTI_BRANCH' },
      data: {
        featuresJson: ['DASHBOARD', 'AGENDA', 'CLIENTES', 'VENTAS', 'COMPRAS', 'INVENTARIO', 'LANDING', 'PUBLIC_BOOKING', 'MULTI_BRANCH'],
      },
    });

    const template = await prisma.benefitTemplate.create({
      data: {
        code: `OVERLAY_LEGACY_${Date.now()}`,
        name: 'Overlay legacy catalog',
        accessStatus: 'ACTIVE',
        effectivePlan: 'MULTI_BRANCH',
        createdByUserId: account.userId,
        updatedByUserId: account.userId,
      },
    });

    await prisma.benefitAssignment.create({
      data: {
        templateId: template.id,
        accountId: account.accountId,
        grantedByUserId: account.userId,
        permanent: true,
        accessOverlay: {
          create: {
            accountId: account.accountId,
            displayName: 'Overlay legacy catalog',
            reasonCode: template.code,
            accessStatus: 'ACTIVE',
            effectivePlan: 'MULTI_BRANCH',
            permanent: true,
          },
        },
      },
    });

    const entitlements = await resolveAccountEntitlements(account.accountId);

    assert.equal(entitlements?.realPlan, 'INITIAL');
    assert.equal(entitlements?.effectivePlan, 'MULTI_BRANCH');
    assert.equal(entitlements?.accessReason, 'ACCESS_OVERLAY');
    assert.equal(entitlements?.features.includes('ACCOUNT_LANDING'), true);
    assert.equal(entitlements?.features.includes('PUBLIC_BOOKING'), true);
  } finally {
    await prisma.planCatalog.update({
      where: { code: 'MULTI_BRANCH' },
      data: { featuresJson: originalPlanCatalog.featuresJson as Prisma.InputJsonValue },
    });
    await prisma.accountAccessOverlay.deleteMany({ where: { accountId: account.accountId } });
    await prisma.benefitAssignment.deleteMany({ where: { accountId: account.accountId } });
    await prisma.benefitTemplate.deleteMany({ where: { createdByUserId: account.userId } });
    await cleanupAccount(account);
  }
});
