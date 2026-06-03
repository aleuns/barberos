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
};

async function createFixture(): Promise<Fixture> {
  const suffix = `system-benefits-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const passwordHash = await bcrypt.hash('Segura1234!Aa', 10);

  const [superadmin, owner] = await Promise.all([
    prisma.usuario.create({
      data: {
        nombre: 'Super',
        apellido: 'Admin',
        email: `superadmin-${suffix}@example.com`,
        passwordHash,
        platformRole: 'SUPERADMIN',
        twoFactorEnabled: true,
        twoFactorMethod: 'TOTP',
        twoFactorEnabledAt: new Date(),
      },
    }),
    prisma.usuario.create({
      data: {
        nombre: 'Owner',
        apellido: 'Cuenta',
        email: `owner-${suffix}@example.com`,
        passwordHash,
      },
    }),
  ]);

  const account = await prisma.cuenta.create({
    data: {
      ownerId: owner.id,
      plan: 'PROFESSIONAL',
      businessName: `Cuenta beneficio ${suffix}`,
      countryCode: 'AR',
      slug: `cuenta-beneficio-${suffix}`,
      subscription: {
        create: {
          plan: 'PROFESSIONAL',
          countryCode: 'AR',
          status: 'PENDING_PAYMENT',
          provider: 'MERCADO_PAGO',
          externalReference: `benefit-${suffix}`,
        },
      },
    },
  });

  return {
    superadminId: superadmin.id,
    superadminEmail: superadmin.email,
    ownerId: owner.id,
    ownerEmail: owner.email,
    accountId: account.id,
  };
}

async function cleanupFixture(fixture: Fixture) {
  await prisma.technicalAuditLog.deleteMany({
    where: {
      OR: [
        { actorUserId: fixture.superadminId },
        { entityId: { in: [fixture.accountId, fixture.superadminId, fixture.ownerId] } },
      ],
    },
  });
  await prisma.benefitTemplate.deleteMany({ where: { createdByUserId: fixture.superadminId } });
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

test('SUPERADMIN crea y lista benefit templates', async () => {
  const app = await buildServer();
  const fixture = await createFixture();

  try {
    const createResponse = await app.inject({
      method: 'POST',
      url: '/api/system/benefits/templates',
      headers: authHeader(app, { id: fixture.superadminId, email: fixture.superadminEmail, platformRole: 'SUPERADMIN' }),
      payload: {
        code: 'overlay cortesia',
        name: 'Overlay cortesía',
        description: 'Habilita acceso por intervención comercial.',
        accessStatus: 'ACTIVE',
        effectivePlan: 'PROFESSIONAL',
        allowsPermanent: true,
        defaultDurationDays: 14,
      },
    });

    assert.equal(createResponse.statusCode, 201);
    const created = createResponse.json() as { id: string; code: string; allowsPermanent: boolean; defaultDurationDays: number | null; activeCodesCount: number; appliedAssignmentsCount: number };
    assert.equal(created.code, 'OVERLAY_CORTESIA');
    assert.equal(created.allowsPermanent, true);
    assert.equal(created.defaultDurationDays, 14);
    assert.equal(created.activeCodesCount, 0);
    assert.equal(created.appliedAssignmentsCount, 0);

    const listResponse = await app.inject({
      method: 'GET',
      url: '/api/system/benefits/templates',
      headers: authHeader(app, { id: fixture.superadminId, email: fixture.superadminEmail, platformRole: 'SUPERADMIN' }),
    });

    assert.equal(listResponse.statusCode, 200);
    const body = listResponse.json() as { items: Array<{ id: string; defaultDurationDays: number | null; activeCodesCount: number; appliedAssignmentsCount: number }> };
    const listed = body.items.find((item) => item.id === created.id);
    assert.ok(listed);
    assert.equal(listed?.defaultDurationDays, 14);
    assert.equal(listed?.activeCodesCount, 0);
    assert.equal(listed?.appliedAssignmentsCount, 0);
  } finally {
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('SUPERADMIN asigna overlay temporal y lo lista como activo', async () => {
  const app = await buildServer();
  const fixture = await createFixture();

  try {
    const template = await prisma.benefitTemplate.create({
      data: {
        code: `TEMP_${Date.now()}`,
        name: 'Acceso temporal',
        accessStatus: 'ACTIVE',
        defaultDurationDays: 7,
        createdByUserId: fixture.superadminId,
        updatedByUserId: fixture.superadminId,
      },
    });

    const assignResponse = await app.inject({
      method: 'POST',
      url: '/api/system/benefits/assignments',
      headers: authHeader(app, { id: fixture.superadminId, email: fixture.superadminEmail, platformRole: 'SUPERADMIN' }),
      payload: {
        templateId: template.id,
        accountId: fixture.accountId,
        reason: 'Cortesía por soporte',
      },
    });

    assert.equal(assignResponse.statusCode, 201);
    const assignment = assignResponse.json() as {
      id: string;
      status: string;
      permanent: boolean;
      account: { id: string };
      accessOverlay: { status: string; reasonCode: string } | null;
    };
    assert.equal(assignment.status, 'ACTIVE');
    assert.equal(assignment.permanent, false);
    assert.equal(assignment.account.id, fixture.accountId);
    assert.equal(assignment.accessOverlay?.status, 'ACTIVE');
    assert.equal(assignment.accessOverlay?.reasonCode, template.code);

    const listResponse = await app.inject({
      method: 'GET',
      url: `/api/system/benefits/assignments?accountId=${fixture.accountId}`,
      headers: authHeader(app, { id: fixture.superadminId, email: fixture.superadminEmail, platformRole: 'SUPERADMIN' }),
    });

    assert.equal(listResponse.statusCode, 200);
    const body = listResponse.json() as { items: Array<{ id: string; status: string }>; summary: { active: number } };
    assert.ok(body.items.some((item) => item.id === assignment.id && item.status === 'ACTIVE'));
    assert.equal(body.summary.active, 1);
  } finally {
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('SUPERADMIN asigna beneficio permanente sólo si el template lo permite', async () => {
  const app = await buildServer();
  const fixture = await createFixture();

  try {
    const blockedTemplate = await prisma.benefitTemplate.create({
      data: {
        code: `BLOCK_${Date.now()}`,
        name: 'Sin permanencia',
        accessStatus: 'ACTIVE',
        allowsPermanent: false,
        createdByUserId: fixture.superadminId,
        updatedByUserId: fixture.superadminId,
      },
    });

    const blockedResponse = await app.inject({
      method: 'POST',
      url: '/api/system/benefits/assignments',
      headers: authHeader(app, { id: fixture.superadminId, email: fixture.superadminEmail, platformRole: 'SUPERADMIN' }),
      payload: {
        templateId: blockedTemplate.id,
        accountId: fixture.accountId,
        reason: 'Acuerdo comercial bloqueado',
        permanent: true,
      },
    });

    assert.equal(blockedResponse.statusCode, 409);

    const allowedTemplate = await prisma.benefitTemplate.create({
      data: {
        code: `PERM_${Date.now()}`,
        name: 'Permanente',
        accessStatus: 'ACTIVE',
        allowsPermanent: true,
        createdByUserId: fixture.superadminId,
        updatedByUserId: fixture.superadminId,
      },
    });

    const allowedResponse = await app.inject({
      method: 'POST',
      url: '/api/system/benefits/assignments',
      headers: authHeader(app, { id: fixture.superadminId, email: fixture.superadminEmail, platformRole: 'SUPERADMIN' }),
      payload: {
        templateId: allowedTemplate.id,
        accountId: fixture.accountId,
        reason: 'Acuerdo comercial permanente',
        permanent: true,
      },
    });

    assert.equal(allowedResponse.statusCode, 201);
    const body = allowedResponse.json() as { permanent: boolean; endsAt: string | null; accessOverlay: { permanent: boolean } | null };
    assert.equal(body.permanent, true);
    assert.equal(body.endsAt, null);
    assert.equal(body.accessOverlay?.permanent, true);
  } finally {
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('SUPERADMIN no permite dos overlays activos aplicables para la misma cuenta', async () => {
  const app = await buildServer();
  const fixture = await createFixture();

  try {
    const template = await prisma.benefitTemplate.create({
      data: {
        code: `CONFLICT_${Date.now()}`,
        name: 'Conflicto activo',
        accessStatus: 'ACTIVE',
        defaultDurationDays: 15,
        createdByUserId: fixture.superadminId,
        updatedByUserId: fixture.superadminId,
      },
    });

    const firstResponse = await app.inject({
      method: 'POST',
      url: '/api/system/benefits/assignments',
      headers: authHeader(app, { id: fixture.superadminId, email: fixture.superadminEmail, platformRole: 'SUPERADMIN' }),
      payload: {
        templateId: template.id,
        accountId: fixture.accountId,
        reason: 'Overlay vigente inicial',
      },
    });

    assert.equal(firstResponse.statusCode, 201);

    const secondResponse = await app.inject({
      method: 'POST',
      url: '/api/system/benefits/assignments',
      headers: authHeader(app, { id: fixture.superadminId, email: fixture.superadminEmail, platformRole: 'SUPERADMIN' }),
      payload: {
        templateId: template.id,
        accountId: fixture.accountId,
        reason: 'Segundo overlay solapado',
      },
    });

    assert.equal(secondResponse.statusCode, 409);
  } finally {
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('SUPERADMIN permite histórico revocado o vencido sin tocar AccountSubscription', async () => {
  const app = await buildServer();
  const fixture = await createFixture();

  try {
    const subscriptionBefore = await prisma.accountSubscription.findUniqueOrThrow({
      where: { accountId: fixture.accountId },
      select: {
        id: true,
        status: true,
        providerReferenceId: true,
        updatedAt: true,
      },
    });

    const template = await prisma.benefitTemplate.create({
      data: {
        code: `HISTORY_${Date.now()}`,
        name: 'Histórico permitido',
        accessStatus: 'ACTIVE',
        defaultDurationDays: 7,
        createdByUserId: fixture.superadminId,
        updatedByUserId: fixture.superadminId,
      },
    });

    await prisma.benefitAssignment.create({
      data: {
        templateId: template.id,
        accountId: fixture.accountId,
        note: 'Histórico vencido',
        grantedByUserId: fixture.superadminId,
        startsAt: new Date(Date.now() - 10 * 24 * 60 * 60 * 1000),
        endsAt: new Date(Date.now() - 5 * 24 * 60 * 60 * 1000),
        accessOverlay: {
          create: {
            accountId: fixture.accountId,
            displayName: template.name,
            reasonCode: template.code,
            accessStatus: 'ACTIVE',
            startsAt: new Date(Date.now() - 10 * 24 * 60 * 60 * 1000),
            endsAt: new Date(Date.now() - 5 * 24 * 60 * 60 * 1000),
          },
        },
      },
    });

    await prisma.benefitAssignment.create({
      data: {
        templateId: template.id,
        accountId: fixture.accountId,
        note: 'Histórico revocado',
        grantedByUserId: fixture.superadminId,
        startsAt: new Date(Date.now() - 4 * 24 * 60 * 60 * 1000),
        endsAt: new Date(Date.now() + 4 * 24 * 60 * 60 * 1000),
        status: 'REVOKED',
        revokedAt: new Date(Date.now() - 3 * 24 * 60 * 60 * 1000),
        revokedByUserId: fixture.superadminId,
        revokeReason: 'Revocado antes de nuevo acuerdo',
        accessOverlay: {
          create: {
            accountId: fixture.accountId,
            displayName: template.name,
            reasonCode: template.code,
            accessStatus: 'ACTIVE',
            status: 'REVOKED',
            startsAt: new Date(Date.now() - 4 * 24 * 60 * 60 * 1000),
            endsAt: new Date(Date.now() + 4 * 24 * 60 * 60 * 1000),
            revokedAt: new Date(Date.now() - 3 * 24 * 60 * 60 * 1000),
          },
        },
      },
    });

    const assignResponse = await app.inject({
      method: 'POST',
      url: '/api/system/benefits/assignments',
      headers: authHeader(app, { id: fixture.superadminId, email: fixture.superadminEmail, platformRole: 'SUPERADMIN' }),
      payload: {
        templateId: template.id,
        accountId: fixture.accountId,
        reason: 'Nuevo acuerdo comercial vigente',
      },
    });

    assert.equal(assignResponse.statusCode, 201);

    const subscriptionAfter = await prisma.accountSubscription.findUniqueOrThrow({
      where: { accountId: fixture.accountId },
      select: {
        id: true,
        status: true,
        providerReferenceId: true,
      },
    });

    assert.equal(subscriptionAfter.id, subscriptionBefore.id);
    assert.equal(subscriptionAfter.status, subscriptionBefore.status);
    assert.equal(subscriptionAfter.providerReferenceId, subscriptionBefore.providerReferenceId);
  } finally {
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('SUPERADMIN consulta detalle seguro de cuenta con acceso efectivo e historial de beneficios', async () => {
  const app = await buildServer();
  const fixture = await createFixture();

  try {
    const template = await prisma.benefitTemplate.create({
      data: {
        code: `DETAIL_${Date.now()}`,
        name: 'Detalle cuenta',
        accessStatus: 'ACTIVE',
        effectivePlan: 'MULTI_BRANCH',
        defaultDurationDays: 10,
        createdByUserId: fixture.superadminId,
        updatedByUserId: fixture.superadminId,
      },
    });

    await app.inject({
      method: 'POST',
      url: '/api/system/benefits/assignments',
      headers: authHeader(app, { id: fixture.superadminId, email: fixture.superadminEmail, platformRole: 'SUPERADMIN' }),
      payload: {
        templateId: template.id,
        accountId: fixture.accountId,
        reason: 'Cortesía para detalle',
      },
    });

    const response = await app.inject({
      method: 'GET',
      url: `/api/system/accounts/${fixture.accountId}`,
      headers: authHeader(app, { id: fixture.superadminId, email: fixture.superadminEmail, platformRole: 'SUPERADMIN' }),
    });

    assert.equal(response.statusCode, 200);
    const body = response.json() as {
      id: string;
      realPlan: string;
      effectivePlan: string;
      subscription: { status: string } | null;
      effectiveAccess: {
        canAccessDashboard: boolean;
        status: string;
        reason: string;
        accessOverlay?: {
          effectivePlan: string | null;
          permanent: boolean;
        };
      };
      activeBenefitAssignment: { id: string; reason: string | null; accessOverlay: { permanent: boolean } | null } | null;
      benefitHistory: Array<{ template: { code: string }; account: { id: string } }>;
    };

    assert.equal(body.id, fixture.accountId);
    assert.equal(body.realPlan, 'PROFESSIONAL');
    assert.equal(body.effectivePlan, 'MULTI_BRANCH');
    assert.equal(body.subscription?.status, 'PENDING_PAYMENT');
    assert.equal(body.effectiveAccess.canAccessDashboard, true);
    assert.equal(body.effectiveAccess.reason, 'ACCESS_OVERLAY');
    assert.equal(body.effectiveAccess.accessOverlay?.effectivePlan, 'MULTI_BRANCH');
    assert.equal(body.activeBenefitAssignment?.reason, 'Cortesía para detalle');
    assert.equal(body.activeBenefitAssignment?.accessOverlay?.permanent, false);
    assert.ok(body.benefitHistory.some((assignment) => assignment.account.id === fixture.accountId && assignment.template.code === template.code));

    const auditEntry = await prisma.technicalAuditLog.findFirst({
      where: {
        actorUserId: fixture.superadminId,
        action: 'SYSTEM_ACCOUNT_DETAIL_VIEWED',
        entityId: fixture.accountId,
      },
    });
    assert.ok(auditEntry);
  } finally {
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('SUPERADMIN revoca una asignación activa', async () => {
  const app = await buildServer();
  const fixture = await createFixture();

  try {
    const template = await prisma.benefitTemplate.create({
      data: {
        code: `REVOKE_${Date.now()}`,
        name: 'Revocable',
        accessStatus: 'ACTIVE',
        defaultDurationDays: 10,
        createdByUserId: fixture.superadminId,
        updatedByUserId: fixture.superadminId,
      },
    });

    const assignment = await prisma.benefitAssignment.create({
      data: {
        templateId: template.id,
        accountId: fixture.accountId,
        grantedByUserId: fixture.superadminId,
        startsAt: new Date(Date.now() - 60 * 1000),
        endsAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
        accessOverlay: {
          create: {
            accountId: fixture.accountId,
            displayName: template.name,
            reasonCode: template.code,
            accessStatus: 'ACTIVE',
            startsAt: new Date(Date.now() - 60 * 1000),
            endsAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
          },
        },
      },
    });

    const revokeResponse = await app.inject({
      method: 'POST',
      url: `/api/system/benefits/assignments/${assignment.id}/revoke`,
      headers: authHeader(app, { id: fixture.superadminId, email: fixture.superadminEmail, platformRole: 'SUPERADMIN' }),
      payload: {
        reason: 'Finalizó la cortesía',
      },
    });

    assert.equal(revokeResponse.statusCode, 200);
    const body = revokeResponse.json() as { status: string; revokeReason: string | null; accessOverlay: { status: string } | null };
    assert.equal(body.status, 'REVOKED');
    assert.equal(body.revokeReason, 'Finalizó la cortesía');
    assert.equal(body.accessOverlay?.status, 'REVOKED');
  } finally {
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('SUPERADMIN crea, actualiza y lista benefit codes', async () => {
  const app = await buildServer();
  const fixture = await createFixture();

  try {
    const template = await prisma.benefitTemplate.create({
      data: {
        code: `CODE_${Date.now()}`,
        name: 'Codigo campaña',
        accessStatus: 'ACTIVE',
        defaultDurationDays: 30,
        createdByUserId: fixture.superadminId,
        updatedByUserId: fixture.superadminId,
      },
    });

    const createResponse = await app.inject({
      method: 'POST',
      url: '/api/system/benefits/codes',
      headers: authHeader(app, { id: fixture.superadminId, email: fixture.superadminEmail, platformRole: 'SUPERADMIN' }),
      payload: {
        code: 'expo2026',
        benefitTemplateId: template.id,
        scope: 'CAMPAIGN',
        maxUses: 30,
        reason: 'Campaña Expo 2026',
      },
    });

    assert.equal(createResponse.statusCode, 201);
    const created = createResponse.json() as {
      id: string;
      code: string;
      status: string;
      usedCount: number;
      maxUses: number | null;
      template: { id: string; code: string };
    };
    assert.equal(created.code, 'EXPO2026');
    assert.equal(created.status, 'ACTIVE');
    assert.equal(created.usedCount, 0);
    assert.equal(created.maxUses, 30);
    assert.equal(created.template.id, template.id);

    const updateResponse = await app.inject({
      method: 'PATCH',
      url: `/api/system/benefits/codes/${created.id}`,
      headers: authHeader(app, { id: fixture.superadminId, email: fixture.superadminEmail, platformRole: 'SUPERADMIN' }),
      payload: {
        code: 'expo2026_plus',
        maxUses: 40,
        reason: 'Campaña Expo 2026 actualizada',
      },
    });

    assert.equal(updateResponse.statusCode, 200);
    const updated = updateResponse.json() as { code: string; maxUses: number | null; reason: string | null };
    assert.equal(updated.code, 'EXPO2026_PLUS');
    assert.equal(updated.maxUses, 40);
    assert.equal(updated.reason, 'Campaña Expo 2026 actualizada');

    const detailResponse = await app.inject({
      method: 'GET',
      url: `/api/system/benefits/codes/${created.id}`,
      headers: authHeader(app, { id: fixture.superadminId, email: fixture.superadminEmail, platformRole: 'SUPERADMIN' }),
    });

    assert.equal(detailResponse.statusCode, 200);
    const detail = detailResponse.json() as { code: string; usedCount: number; maxUses: number | null; template: { id: string } };
    assert.equal(detail.code, 'EXPO2026_PLUS');
    assert.equal(detail.usedCount, 0);
    assert.equal(detail.maxUses, 40);
    assert.equal(detail.template.id, template.id);

    const listResponse = await app.inject({
      method: 'GET',
      url: '/api/system/benefits/codes',
      headers: authHeader(app, { id: fixture.superadminId, email: fixture.superadminEmail, platformRole: 'SUPERADMIN' }),
    });

    assert.equal(listResponse.statusCode, 200);
    const listBody = listResponse.json() as { items: Array<{ id: string; code: string; usedCount: number; maxUses: number | null; template: { id: string } }> };
    assert.ok(listBody.items.some((item) => item.id === created.id && item.code === 'EXPO2026_PLUS' && item.usedCount === 0 && item.maxUses === 40 && item.template.id === template.id));
  } finally {
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('BenefitCode valida formato, duplicados y template inexistente', async () => {
  const app = await buildServer();
  const fixture = await createFixture();

  try {
    const template = await prisma.benefitTemplate.create({
      data: {
        code: `VALID_${Date.now()}`,
        name: 'Validaciones code',
        accessStatus: 'ACTIVE',
        defaultDurationDays: 15,
        createdByUserId: fixture.superadminId,
        updatedByUserId: fixture.superadminId,
      },
    });

    const invalidResponse = await app.inject({
      method: 'POST',
      url: '/api/system/benefits/codes',
      headers: authHeader(app, { id: fixture.superadminId, email: fixture.superadminEmail, platformRole: 'SUPERADMIN' }),
      payload: {
        code: 'ab',
        benefitTemplateId: template.id,
      },
    });
    assert.equal(invalidResponse.statusCode, 400);

    const missingTemplateResponse = await app.inject({
      method: 'POST',
      url: '/api/system/benefits/codes',
      headers: authHeader(app, { id: fixture.superadminId, email: fixture.superadminEmail, platformRole: 'SUPERADMIN' }),
      payload: {
        code: 'BIENVENIDA',
        benefitTemplateId: 'missing-template',
      },
    });
    assert.equal(missingTemplateResponse.statusCode, 404);

    const firstResponse = await app.inject({
      method: 'POST',
      url: '/api/system/benefits/codes',
      headers: authHeader(app, { id: fixture.superadminId, email: fixture.superadminEmail, platformRole: 'SUPERADMIN' }),
      payload: {
        code: 'BIENVENIDA',
        benefitTemplateId: template.id,
      },
    });
    assert.equal(firstResponse.statusCode, 201);

    const duplicateResponse = await app.inject({
      method: 'POST',
      url: '/api/system/benefits/codes',
      headers: authHeader(app, { id: fixture.superadminId, email: fixture.superadminEmail, platformRole: 'SUPERADMIN' }),
      payload: {
        code: 'bienvenida',
        benefitTemplateId: template.id,
      },
    });
    assert.equal(duplicateResponse.statusCode, 409);
  } finally {
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('BenefitCode rechaza aplicación por template inactivo, estado, fechas y usos agotados', async () => {
  const app = await buildServer();
  const fixture = await createFixture();

  try {
    const inactiveTemplate = await prisma.benefitTemplate.create({
      data: {
        code: `TPL_OFF_${Date.now()}`,
        name: 'Template inactivo',
        active: false,
        accessStatus: 'ACTIVE',
        defaultDurationDays: 7,
        createdByUserId: fixture.superadminId,
        updatedByUserId: fixture.superadminId,
      },
    });
    const activeTemplate = await prisma.benefitTemplate.create({
      data: {
        code: `TPL_ON_${Date.now()}`,
        name: 'Template activo',
        accessStatus: 'ACTIVE',
        defaultDurationDays: 7,
        createdByUserId: fixture.superadminId,
        updatedByUserId: fixture.superadminId,
      },
    });

    const [inactiveTemplateCode, inactiveCode, expiredCode, futureCode, exhaustedCode] = await Promise.all([
      prisma.benefitCode.create({
        data: {
          code: `TPLINACTIVE_${Date.now()}`,
          benefitTemplateId: inactiveTemplate.id,
          createdByUserId: fixture.superadminId,
        },
      }),
      prisma.benefitCode.create({
        data: {
          code: `INACTIVE_${Date.now()}`,
          benefitTemplateId: activeTemplate.id,
          status: 'INACTIVE',
          createdByUserId: fixture.superadminId,
        },
      }),
      prisma.benefitCode.create({
        data: {
          code: `EXPIRED_${Date.now()}`,
          benefitTemplateId: activeTemplate.id,
          expiresAt: new Date(Date.now() - 24 * 60 * 60 * 1000),
          createdByUserId: fixture.superadminId,
        },
      }),
      prisma.benefitCode.create({
        data: {
          code: `FUTURE_${Date.now()}`,
          benefitTemplateId: activeTemplate.id,
          startsAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
          createdByUserId: fixture.superadminId,
        },
      }),
      prisma.benefitCode.create({
        data: {
          code: `AGOTADO_${Date.now()}`,
          benefitTemplateId: activeTemplate.id,
          maxUses: 1,
          usedCount: 1,
          createdByUserId: fixture.superadminId,
        },
      }),
    ]);

    for (const codeId of [inactiveTemplateCode.id, inactiveCode.id, expiredCode.id, futureCode.id, exhaustedCode.id]) {
      const response = await app.inject({
        method: 'POST',
        url: `/api/system/benefits/codes/${codeId}/apply`,
        headers: authHeader(app, { id: fixture.superadminId, email: fixture.superadminEmail, platformRole: 'SUPERADMIN' }),
        payload: {
          accountId: fixture.accountId,
          reason: 'Validación operativa de código',
        },
      });

      assert.equal(response.statusCode, 409);
    }
  } finally {
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('SUPERADMIN aplica BenefitCode, crea assignment y overlay, incrementa usos y no toca la suscripción real', async () => {
  const app = await buildServer();
  const fixture = await createFixture();

  try {
    const template = await prisma.benefitTemplate.create({
      data: {
        code: `CAMPAIGN_${Date.now()}`,
        name: 'Campaña 30 días',
        accessStatus: 'ACTIVE',
        effectivePlan: 'MULTI_BRANCH',
        defaultDurationDays: 30,
        createdByUserId: fixture.superadminId,
        updatedByUserId: fixture.superadminId,
      },
    });
    const code = await prisma.benefitCode.create({
      data: {
        code: `PRO30_${Date.now()}`,
        benefitTemplateId: template.id,
        maxUses: 5,
        createdByUserId: fixture.superadminId,
        reason: 'Campaña Pro 30',
      },
    });

    const subscriptionBefore = await prisma.accountSubscription.findUniqueOrThrow({
      where: { accountId: fixture.accountId },
      select: {
        id: true,
        status: true,
        providerReferenceId: true,
      },
    });

    const applyResponse = await app.inject({
      method: 'POST',
      url: '/api/system/benefits/codes/apply',
      headers: authHeader(app, { id: fixture.superadminId, email: fixture.superadminEmail, platformRole: 'SUPERADMIN' }),
      payload: {
        code: code.code.toLowerCase(),
        accountId: fixture.accountId,
        reason: 'Aplicación manual por campaña Expo 2026',
      },
    });

    assert.equal(applyResponse.statusCode, 201);
    const applied = applyResponse.json() as {
      id: string;
      benefitCode: { id: string; code: string } | null;
      accessOverlay: { status: string; reasonCode: string } | null;
    };
    assert.equal(applied.benefitCode?.id, code.id);
    assert.equal(applied.benefitCode?.code, code.code);
    assert.equal(applied.accessOverlay?.status, 'ACTIVE');
    assert.equal(applied.accessOverlay?.reasonCode, code.code);

    const storedAssignment = await prisma.benefitAssignment.findUniqueOrThrow({
      where: { id: applied.id },
      select: {
        benefitCodeId: true,
        accessOverlay: {
          select: {
            id: true,
            reasonCode: true,
          },
        },
      },
    });
    assert.equal(storedAssignment.benefitCodeId, code.id);
    assert.equal(storedAssignment.accessOverlay?.reasonCode, code.code);

    const codeAfter = await prisma.benefitCode.findUniqueOrThrow({
      where: { id: code.id },
      select: { usedCount: true },
    });
    assert.equal(codeAfter.usedCount, 1);

    const subscriptionAfter = await prisma.accountSubscription.findUniqueOrThrow({
      where: { accountId: fixture.accountId },
      select: {
        id: true,
        status: true,
        providerReferenceId: true,
      },
    });
    assert.deepEqual(subscriptionAfter, subscriptionBefore);

    const detailResponse = await app.inject({
      method: 'GET',
      url: `/api/system/accounts/${fixture.accountId}`,
      headers: authHeader(app, { id: fixture.superadminId, email: fixture.superadminEmail, platformRole: 'SUPERADMIN' }),
    });

    assert.equal(detailResponse.statusCode, 200);
    const detail = detailResponse.json() as {
      effectiveAccess: { reason: string; accessOverlay?: { effectivePlan: string | null } };
      activeBenefitAssignment: { benefitCode?: { code: string } | null } | null;
      benefitHistory: Array<{ benefitCode?: { code: string } | null }>;
    };
    assert.equal(detail.effectiveAccess.reason, 'ACCESS_OVERLAY');
    assert.equal(detail.effectiveAccess.accessOverlay?.effectivePlan, 'MULTI_BRANCH');
    assert.equal(detail.activeBenefitAssignment?.benefitCode?.code, code.code);
    assert.ok(detail.benefitHistory.some((item) => item.benefitCode?.code === code.code));

    const auditEntry = await prisma.technicalAuditLog.findFirst({
      where: {
        actorUserId: fixture.superadminId,
        action: 'BENEFIT_CODE_APPLIED',
        entityId: code.id,
      },
    });
    assert.ok(auditEntry);
  } finally {
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('BenefitCode no incrementa usos si falla y no permite duplicar la misma cuenta', async () => {
  const app = await buildServer();
  const fixture = await createFixture();

  try {
    const template = await prisma.benefitTemplate.create({
      data: {
        code: `DUP_${Date.now()}`,
        name: 'Duplicado controlado',
        accessStatus: 'ACTIVE',
        defaultDurationDays: 10,
        createdByUserId: fixture.superadminId,
        updatedByUserId: fixture.superadminId,
      },
    });
    const code = await prisma.benefitCode.create({
      data: {
        code: `BIENVENIDA_${Date.now()}`,
        benefitTemplateId: template.id,
        maxUses: 2,
        createdByUserId: fixture.superadminId,
      },
    });

    const failedResponse = await app.inject({
      method: 'POST',
      url: `/api/system/benefits/codes/${code.id}/apply`,
      headers: authHeader(app, { id: fixture.superadminId, email: fixture.superadminEmail, platformRole: 'SUPERADMIN' }),
      payload: {
        accountId: 'missing-account',
        reason: 'Intento fallido',
      },
    });
    assert.equal(failedResponse.statusCode, 404);

    let codeAfter = await prisma.benefitCode.findUniqueOrThrow({ where: { id: code.id }, select: { usedCount: true } });
    assert.equal(codeAfter.usedCount, 0);

    const firstApply = await app.inject({
      method: 'POST',
      url: `/api/system/benefits/codes/${code.id}/apply`,
      headers: authHeader(app, { id: fixture.superadminId, email: fixture.superadminEmail, platformRole: 'SUPERADMIN' }),
      payload: {
        accountId: fixture.accountId,
        reason: 'Primera aplicación',
      },
    });
    assert.equal(firstApply.statusCode, 201);

    const secondApply = await app.inject({
      method: 'POST',
      url: `/api/system/benefits/codes/${code.id}/apply`,
      headers: authHeader(app, { id: fixture.superadminId, email: fixture.superadminEmail, platformRole: 'SUPERADMIN' }),
      payload: {
        accountId: fixture.accountId,
        reason: 'Segunda aplicación duplicada',
      },
    });
    assert.equal(secondApply.statusCode, 409);

    codeAfter = await prisma.benefitCode.findUniqueOrThrow({ where: { id: code.id }, select: { usedCount: true } });
    assert.equal(codeAfter.usedCount, 1);
  } finally {
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('Desactivar BenefitCode evita nuevas aplicaciones y usuario no superadmin no puede crearlo', async () => {
  const app = await buildServer();
  const fixture = await createFixture();

  try {
    const template = await prisma.benefitTemplate.create({
      data: {
        code: `STATUS_${Date.now()}`,
        name: 'Estado código',
        accessStatus: 'ACTIVE',
        defaultDurationDays: 12,
        createdByUserId: fixture.superadminId,
        updatedByUserId: fixture.superadminId,
      },
    });

    const forbiddenCreate = await app.inject({
      method: 'POST',
      url: '/api/system/benefits/codes',
      headers: authHeader(app, { id: fixture.ownerId, email: fixture.ownerEmail }),
      payload: {
        code: 'NOPE2026',
        benefitTemplateId: template.id,
      },
    });
    assert.equal(forbiddenCreate.statusCode, 403);

    const code = await prisma.benefitCode.create({
      data: {
        code: `OFF_${Date.now()}`,
        benefitTemplateId: template.id,
        createdByUserId: fixture.superadminId,
      },
    });

    const statusResponse = await app.inject({
      method: 'PATCH',
      url: `/api/system/benefits/codes/${code.id}/status`,
      headers: authHeader(app, { id: fixture.superadminId, email: fixture.superadminEmail, platformRole: 'SUPERADMIN' }),
      payload: {
        status: 'INACTIVE',
      },
    });
    assert.equal(statusResponse.statusCode, 200);

    const applyResponse = await app.inject({
      method: 'POST',
      url: `/api/system/benefits/codes/${code.id}/apply`,
      headers: authHeader(app, { id: fixture.superadminId, email: fixture.superadminEmail, platformRole: 'SUPERADMIN' }),
      payload: {
        accountId: fixture.accountId,
        reason: 'No debería aplicar',
      },
    });
    assert.equal(applyResponse.statusCode, 409);
  } finally {
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('revocar requiere reason y asignar requiere reason', async () => {
  const app = await buildServer();
  const fixture = await createFixture();

  try {
    const template = await prisma.benefitTemplate.create({
      data: {
        code: `REASON_${Date.now()}`,
        name: 'Motivo obligatorio',
        accessStatus: 'ACTIVE',
        defaultDurationDays: 5,
        createdByUserId: fixture.superadminId,
        updatedByUserId: fixture.superadminId,
      },
    });

    const missingAssignReason = await app.inject({
      method: 'POST',
      url: '/api/system/benefits/assignments',
      headers: authHeader(app, { id: fixture.superadminId, email: fixture.superadminEmail, platformRole: 'SUPERADMIN' }),
      payload: {
        templateId: template.id,
        accountId: fixture.accountId,
      },
    });

    assert.equal(missingAssignReason.statusCode, 422);

    const assignment = await prisma.benefitAssignment.create({
      data: {
        templateId: template.id,
        accountId: fixture.accountId,
        note: 'Asignado para probar revocación',
        grantedByUserId: fixture.superadminId,
        startsAt: new Date(Date.now() - 60 * 1000),
        endsAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
        accessOverlay: {
          create: {
            accountId: fixture.accountId,
            displayName: template.name,
            reasonCode: template.code,
            accessStatus: 'ACTIVE',
            startsAt: new Date(Date.now() - 60 * 1000),
            endsAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
          },
        },
      },
    });

    const missingRevokeReason = await app.inject({
      method: 'POST',
      url: `/api/system/benefits/assignments/${assignment.id}/revoke`,
      headers: authHeader(app, { id: fixture.superadminId, email: fixture.superadminEmail, platformRole: 'SUPERADMIN' }),
      payload: {},
    });

    assert.equal(missingRevokeReason.statusCode, 422);
  } finally {
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('usuario no superadmin no puede administrar beneficios globales', async () => {
  const app = await buildServer();
  const fixture = await createFixture();

  try {
    const response = await app.inject({
      method: 'GET',
      url: '/api/system/benefits/templates',
      headers: authHeader(app, { id: fixture.ownerId, email: fixture.ownerEmail, platformRole: 'USER' }),
    });

    assert.equal(response.statusCode, 403);
  } finally {
    await cleanupFixture(fixture);
    await app.close();
  }
});
