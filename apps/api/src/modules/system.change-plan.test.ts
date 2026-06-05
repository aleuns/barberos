import assert from 'node:assert/strict';
import test from 'node:test';
import bcrypt from 'bcryptjs';
import { buildServer } from '../server';
import { prisma } from '../lib/prisma';

type Fixture = {
  superadminId: string;
  superadminEmail: string;
  ownerId: string;
  ownerEmail: string;
  accountId: string;
  subscriptionId: string;
  providerReferenceId: string;
  benefitTemplateId: string;
  benefitAssignmentId: string;
  overlayId: string;
};

async function createFixture(): Promise<Fixture> {
  const suffix = `system-change-plan-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const passwordHash = await bcrypt.hash('Segura1234!Aa', 10);
  const providerReferenceId = `manual-ref-${suffix}`;

  const [superadmin, owner] = await Promise.all([
    prisma.usuario.create({
      data: {
        nombre: 'Super',
        apellido: 'Admin',
        email: `superadmin-${suffix}@example.com`,
        passwordHash,
        platformRole: 'SUPERADMIN',
        twoFactorEnabled: true,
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
      plan: 'INITIAL',
      businessName: `Cuenta ${suffix}`,
      countryCode: 'AR',
      slug: `cuenta-${suffix}`,
      subscription: {
        create: {
          plan: 'INITIAL',
          countryCode: 'AR',
          status: 'TRIAL',
          provider: 'MANUAL',
          providerReferenceId,
          externalReference: `ext-${suffix}`,
          recurringAmount: 0,
          recurringCurrency: 'ARS',
          recurringInterval: 1,
          recurringIntervalUnit: 'months',
        },
      },
    },
    include: {
      subscription: true,
    },
  });

  const template = await prisma.benefitTemplate.create({
    data: {
      code: `MULTI_OVERLAY_${Date.now()}`,
      name: 'Overlay Multi',
      accessStatus: 'ACTIVE',
      effectivePlan: 'MULTI_BRANCH',
      allowsPermanent: true,
      createdByUserId: superadmin.id,
      updatedByUserId: superadmin.id,
    },
  });

  const assignment = await prisma.benefitAssignment.create({
    data: {
      templateId: template.id,
      accountId: account.id,
      grantedByUserId: superadmin.id,
      permanent: true,
      accessOverlay: {
        create: {
          accountId: account.id,
          displayName: 'Overlay Multi',
          reasonCode: template.code,
          accessStatus: 'ACTIVE',
          effectivePlan: 'MULTI_BRANCH',
          permanent: true,
        },
      },
    },
    include: {
      accessOverlay: true,
    },
  });

  return {
    superadminId: superadmin.id,
    superadminEmail: superadmin.email,
    ownerId: owner.id,
    ownerEmail: owner.email,
    accountId: account.id,
    subscriptionId: account.subscription!.id,
    providerReferenceId,
    benefitTemplateId: template.id,
    benefitAssignmentId: assignment.id,
    overlayId: assignment.accessOverlay!.id,
  };
}

async function cleanupFixture(fixture: Fixture) {
  await prisma.technicalAuditLog.deleteMany({
    where: {
      OR: [
        { actorUserId: fixture.superadminId },
        { entityId: fixture.accountId },
      ],
    },
  });
  await prisma.subscriptionEvent.deleteMany({ where: { accountId: fixture.accountId } });
  await prisma.accountSubscriptionChange.deleteMany({ where: { accountId: fixture.accountId } });
  await prisma.accountAccessOverlay.deleteMany({ where: { accountId: fixture.accountId } });
  await prisma.benefitAssignment.deleteMany({ where: { accountId: fixture.accountId } });
  await prisma.benefitTemplate.deleteMany({ where: { id: fixture.benefitTemplateId } });
  await prisma.accountSubscription.deleteMany({ where: { accountId: fixture.accountId } });
  await prisma.cuenta.deleteMany({ where: { id: fixture.accountId } });
  await prisma.usuario.deleteMany({ where: { id: { in: [fixture.superadminId, fixture.ownerId] } } });
}

function authHeader(app: Awaited<ReturnType<typeof buildServer>>, input: { id: string; email: string; platformRole?: 'USER' | 'SUPERADMIN' }) {
  const token = app.jwt.sign({
    sub: input.id,
    email: input.email,
    platformRole: input.platformRole ?? 'USER',
  });

  return { authorization: `Bearer ${token}` };
}

test.after(async () => {
  await prisma.$disconnect();
});

test('SUPERADMIN puede cambiar plan real de Trial/Initial a Professional y registra cambio, evento y auditoría sin tocar providerReferenceId ni overlay', async () => {
  const app = await buildServer();
  const fixture = await createFixture();

  try {
    const response = await app.inject({
      method: 'POST',
      url: `/api/system/accounts/${fixture.accountId}/change-plan`,
      headers: authHeader(app, {
        id: fixture.superadminId,
        email: fixture.superadminEmail,
        platformRole: 'SUPERADMIN',
      }),
      payload: {
        targetPlan: 'PROFESSIONAL',
        mode: 'CHANGE_NOW',
        reason: 'Corrección manual de plan real',
        revokeActiveOverlay: false,
      },
    });

    assert.equal(response.statusCode, 200);
    const body = response.json() as { realPlan: string; effectivePlan: string };
    assert.equal(body.realPlan, 'PROFESSIONAL');
    assert.equal(body.effectivePlan, 'MULTI_BRANCH');

    const account = await prisma.cuenta.findUniqueOrThrow({ where: { id: fixture.accountId } });
    const subscription = await prisma.accountSubscription.findUniqueOrThrow({ where: { accountId: fixture.accountId } });
    const change = await prisma.accountSubscriptionChange.findFirstOrThrow({
      where: { accountId: fixture.accountId },
      orderBy: { createdAt: 'desc' },
    });
    const event = await prisma.subscriptionEvent.findFirstOrThrow({
      where: { accountId: fixture.accountId },
      orderBy: { createdAt: 'desc' },
    });
    const audit = await prisma.technicalAuditLog.findFirstOrThrow({
      where: { entityId: fixture.accountId, action: 'SYSTEM_ACCOUNT_REAL_PLAN_CHANGED' },
      orderBy: { createdAt: 'desc' },
    });
    const overlay = await prisma.accountAccessOverlay.findUniqueOrThrow({ where: { id: fixture.overlayId } });

    assert.equal(account.plan, 'PROFESSIONAL');
    assert.equal(subscription.plan, 'PROFESSIONAL');
    assert.equal(subscription.providerReferenceId, fixture.providerReferenceId);
    assert.equal(change.toPlan, 'PROFESSIONAL');
    assert.equal(change.type, 'UPGRADE');
    assert.equal(event.toPlanCode, 'PROFESSIONAL');
    assert.equal(event.eventType, 'PLAN_UPGRADED');
    assert.equal(overlay.status, 'ACTIVE');

    const auditMetadata = audit.metadataJson as Record<string, unknown>;
    assert.equal(auditMetadata.nextPlan, 'PROFESSIONAL');
    assert.equal(auditMetadata.revokeActiveOverlayRequested, false);
  } finally {
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('SUPERADMIN puede cambiar plan real a Multi usando alias MULTI y sólo revoca overlay con flag explícito', async () => {
  const app = await buildServer();
  const fixture = await createFixture();

  try {
    const response = await app.inject({
      method: 'POST',
      url: `/api/system/accounts/${fixture.accountId}/change-plan`,
      headers: authHeader(app, {
        id: fixture.superadminId,
        email: fixture.superadminEmail,
        platformRole: 'SUPERADMIN',
      }),
      payload: {
        targetPlan: 'MULTI',
        mode: 'CHANGE_NOW',
        reason: 'Escalado a multi sucursal',
        revokeActiveOverlay: true,
      },
    });

    assert.equal(response.statusCode, 200);
    const body = response.json() as { realPlan: string; revokedBenefitAssignmentId: string | null };
    assert.equal(body.realPlan, 'MULTI_BRANCH');
    assert.equal(body.revokedBenefitAssignmentId, fixture.benefitAssignmentId);

    const subscription = await prisma.accountSubscription.findUniqueOrThrow({ where: { accountId: fixture.accountId } });
    const assignment = await prisma.benefitAssignment.findUniqueOrThrow({ where: { id: fixture.benefitAssignmentId } });
    const overlay = await prisma.accountAccessOverlay.findUniqueOrThrow({ where: { id: fixture.overlayId } });

    assert.equal(subscription.plan, 'MULTI_BRANCH');
    assert.equal(subscription.providerReferenceId, fixture.providerReferenceId);
    assert.equal(assignment.status, 'REVOKED');
    assert.equal(overlay.status, 'REVOKED');
  } finally {
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('no-superadmin no puede llamar el endpoint de cambio de plan real', async () => {
  const app = await buildServer();
  const fixture = await createFixture();

  try {
    const response = await app.inject({
      method: 'POST',
      url: `/api/system/accounts/${fixture.accountId}/change-plan`,
      headers: authHeader(app, {
        id: fixture.ownerId,
        email: fixture.ownerEmail,
      }),
      payload: {
        targetPlan: 'PROFESSIONAL',
        mode: 'CHANGE_NOW',
        reason: 'No debería pasar',
        revokeActiveOverlay: false,
      },
    });

    assert.equal(response.statusCode, 403);
  } finally {
    await cleanupFixture(fixture);
    await app.close();
  }
});