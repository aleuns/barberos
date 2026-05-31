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
    const created = createResponse.json() as { id: string; code: string; allowsPermanent: boolean; defaultDurationDays: number | null };
    assert.equal(created.code, 'OVERLAY_CORTESIA');
    assert.equal(created.allowsPermanent, true);
    assert.equal(created.defaultDurationDays, 14);

    const listResponse = await app.inject({
      method: 'GET',
      url: '/api/system/benefits/templates',
      headers: authHeader(app, { id: fixture.superadminId, email: fixture.superadminEmail, platformRole: 'SUPERADMIN' }),
    });

    assert.equal(listResponse.statusCode, 200);
    const body = listResponse.json() as { items: Array<{ id: string }> };
    assert.ok(body.items.some((item) => item.id === created.id));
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
        note: 'Cortesía por soporte',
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
