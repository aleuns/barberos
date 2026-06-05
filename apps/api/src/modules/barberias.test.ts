import assert from 'node:assert/strict';
import test from 'node:test';
import bcrypt from 'bcryptjs';
import { buildServer } from '../server';
import { prisma } from '../lib/prisma';

type Fixture = {
  accountId: string;
  barberiaId: string;
  ownerId: string;
  ownerEmail: string;
};

async function createFixture(): Promise<Fixture> {
  const suffix = `barberias-entitlements-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const passwordHash = await bcrypt.hash('secret123', 10);

  const owner = await prisma.usuario.create({
    data: {
      nombre: 'Owner',
      apellido: suffix,
      email: `owner-${suffix}@example.com`,
      passwordHash,
    },
  });

  const account = await prisma.cuenta.create({
    data: {
      ownerId: owner.id,
      plan: 'PROFESSIONAL',
      businessName: `Cuenta ${suffix}`,
      countryCode: 'AR',
      slug: `cuenta-${suffix}`,
      subscription: {
        create: {
          plan: 'PROFESSIONAL',
          countryCode: 'AR',
          status: 'ACTIVE',
          provider: 'MANUAL',
          externalReference: `subscription-${suffix}`,
        },
      },
    },
  });

  const barberia = await prisma.barberia.create({
    data: {
      cuentaId: account.id,
      nombre: `Barberia ${suffix}`,
      pais: 'Argentina',
      ciudad: 'Buenos Aires',
      activa: true,
      sucursales: {
        create: {
          nombre: 'Sucursal Principal',
          activa: true,
        },
      },
    },
  });

  await prisma.usuarioBarberia.create({
    data: {
      usuarioId: owner.id,
      barberiaId: barberia.id,
      rol: 'OWNER',
    },
  });

  return {
    accountId: account.id,
    barberiaId: barberia.id,
    ownerId: owner.id,
    ownerEmail: owner.email,
  };
}

async function cleanupFixture(fixture: Fixture) {
  await prisma.accountAccessOverlay.deleteMany({ where: { accountId: fixture.accountId } });
  await prisma.benefitAssignment.deleteMany({ where: { accountId: fixture.accountId } });
  await prisma.benefitTemplate.deleteMany({ where: { createdByUserId: fixture.ownerId } });
  await prisma.usuarioBarberia.deleteMany({ where: { barberiaId: fixture.barberiaId } });
  await prisma.barberia.deleteMany({ where: { id: fixture.barberiaId } });
  await prisma.accountSubscription.deleteMany({ where: { accountId: fixture.accountId } });
  await prisma.cuenta.deleteMany({ where: { id: fixture.accountId } });
  await prisma.usuario.deleteMany({ where: { id: fixture.ownerId } });
}

function authHeader(app: Awaited<ReturnType<typeof buildServer>>, fixture: Fixture) {
  const token = app.jwt.sign({
    sub: fixture.ownerId,
    email: fixture.ownerEmail,
    barberiaId: fixture.barberiaId,
  });

  return { authorization: `Bearer ${token}` };
}

async function setInitialTrialPlan(accountId: string) {
  await prisma.cuenta.update({
    where: { id: accountId },
    data: { plan: 'INITIAL' },
  });

  await prisma.accountSubscription.updateMany({
    where: { accountId },
    data: {
      plan: 'INITIAL',
      status: 'TRIAL',
    },
  });
}

async function grantMultiOverlay(input: { accountId: string; actorUserId: string; permanent?: boolean; endsAt?: Date | null }) {
  const template = await prisma.benefitTemplate.create({
    data: {
      code: `BRANCH_MULTI_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      name: 'Overlay Multi Branch',
      accessStatus: 'ACTIVE',
      effectivePlan: 'MULTI_BRANCH',
      allowsPermanent: true,
      createdByUserId: input.actorUserId,
      updatedByUserId: input.actorUserId,
    },
  });

  return prisma.benefitAssignment.create({
    data: {
      templateId: template.id,
      accountId: input.accountId,
      grantedByUserId: input.actorUserId,
      permanent: input.permanent ?? false,
      endsAt: input.endsAt ?? null,
      accessOverlay: {
        create: {
          accountId: input.accountId,
          displayName: 'Overlay Multi Branch',
          reasonCode: template.code,
          accessStatus: 'ACTIVE',
          effectivePlan: 'MULTI_BRANCH',
          permanent: input.permanent ?? false,
          endsAt: input.endsAt ?? null,
        },
      },
    },
    include: {
      accessOverlay: true,
    },
  });
}

function payload(name: string) {
  return {
    nombre: name,
    pais: 'Argentina',
    ciudad: 'Buenos Aires',
  };
}

test('cuenta INITIAL sin overlay bloquea crear otra barbería con shape común de límite', async () => {
  const app = await buildServer();
  const fixture = await createFixture();

  try {
    await setInitialTrialPlan(fixture.accountId);

    const response = await app.inject({
      method: 'POST',
      url: '/api/barberias',
      headers: authHeader(app, fixture),
      payload: payload('Segunda Barberia'),
    });

    assert.equal(response.statusCode, 403);
    const body = response.json() as {
      code: string;
      message: string;
      limitKey: string;
      currentUsage: number;
      limit: number;
      realPlan: string;
      effectivePlan: string;
    };

    assert.equal(body.code, 'PLAN_LIMIT_REACHED');
    assert.equal(body.limitKey, 'branches');
    assert.equal(body.currentUsage, 1);
    assert.equal(body.realPlan, 'INITIAL');
    assert.equal(body.effectivePlan, 'INITIAL');
    assert.equal(body.message, 'Llegaste al límite de sucursales de tu plan. Mejorá a Multi para operar varias sucursales.');
  } finally {
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('cuenta INITIAL con overlay MULTI activo puede crear otra barbería sin tocar el plan real', async () => {
  const app = await buildServer();
  const fixture = await createFixture();

  try {
    await setInitialTrialPlan(fixture.accountId);
    await grantMultiOverlay({
      accountId: fixture.accountId,
      actorUserId: fixture.ownerId,
      permanent: true,
    });

    const response = await app.inject({
      method: 'POST',
      url: '/api/barberias',
      headers: authHeader(app, fixture),
      payload: payload('Segunda Barberia'),
    });

    assert.equal(response.statusCode, 201);

    const account = await prisma.cuenta.findUniqueOrThrow({
      where: { id: fixture.accountId },
      select: {
        plan: true,
        subscription: { select: { plan: true } },
      },
    });

    assert.equal(account.plan, 'INITIAL');
    assert.equal(account.subscription?.plan, 'INITIAL');
  } finally {
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('overlay revocado o vencido vuelve a bloquear crear otra barbería', async () => {
  const app = await buildServer();
  const fixture = await createFixture();

  try {
    await setInitialTrialPlan(fixture.accountId);
    const assignment = await grantMultiOverlay({
      accountId: fixture.accountId,
      actorUserId: fixture.ownerId,
      permanent: true,
    });

    await prisma.accountAccessOverlay.updateMany({
      where: { benefitAssignmentId: assignment.id },
      data: {
        status: 'REVOKED',
        revokedAt: new Date(),
      },
    });

    const revokedResponse = await app.inject({
      method: 'POST',
      url: '/api/barberias',
      headers: authHeader(app, fixture),
      payload: payload('Tercera Barberia'),
    });

    assert.equal(revokedResponse.statusCode, 403);
    assert.equal(revokedResponse.json().code, 'PLAN_LIMIT_REACHED');

    await prisma.accountAccessOverlay.deleteMany({ where: { accountId: fixture.accountId } });
    await prisma.benefitAssignment.deleteMany({ where: { accountId: fixture.accountId } });
    await prisma.benefitTemplate.deleteMany({ where: { createdByUserId: fixture.ownerId } });

    await grantMultiOverlay({
      accountId: fixture.accountId,
      actorUserId: fixture.ownerId,
      permanent: false,
      endsAt: new Date(Date.now() - 60_000),
    });

    const expiredResponse = await app.inject({
      method: 'POST',
      url: '/api/barberias',
      headers: authHeader(app, fixture),
      payload: payload('Cuarta Barberia'),
    });

    assert.equal(expiredResponse.statusCode, 403);
    assert.equal(expiredResponse.json().code, 'PLAN_LIMIT_REACHED');
  } finally {
    await cleanupFixture(fixture);
    await app.close();
  }
});