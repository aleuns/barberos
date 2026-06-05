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
  const suffix = `landing-entitlements-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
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
      phone: '5491111111111',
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
  await prisma.landingConfig.deleteMany({ where: { barberiaId: fixture.barberiaId } });
  await prisma.barberiaSettings.deleteMany({ where: { barberiaId: fixture.barberiaId } });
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
      code: `LANDING_MULTI_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      name: 'Overlay Multi Landing',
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
          displayName: 'Overlay Multi Landing',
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

function publicBookingPayload() {
  return {
    publicBookingHoldMinutes: 15,
    publicBookingDefaultAppointmentStatus: 'PENDIENTE',
    publicBookingCreateDraftSale: true,
    publicBookingAllowChooseBranch: true,
    publicBookingAllowChooseBarber: true,
    publicBookingAllowAnyBarber: false,
    publicBookingBranchMode: 'CHOOSE_BRANCH',
    defaultSucursalId: null,
    publicBookingRequirePhone: true,
    publicBookingRequireEmail: false,
    publicBookingRequireTransactionalConsent: true,
    publicBookingAskMarketingConsent: false,
  };
}

test('cuenta Trial/Initial sin overlay no puede cargar landing-config y devuelve shape humano común', async () => {
  const app = await buildServer();
  const fixture = await createFixture();

  try {
    await setInitialTrialPlan(fixture.accountId);

    const response = await app.inject({
      method: 'GET',
      url: '/api/landing-config',
      headers: authHeader(app, fixture),
    });

    assert.equal(response.statusCode, 403);
    const body = response.json() as {
      code: string;
      message: string;
      feature: string;
      realPlan: string;
      effectivePlan: string;
      upgradeCta: { label: string; target: string };
    };

    assert.equal(body.code, 'PLAN_FEATURE_REQUIRED');
    assert.equal(body.feature, 'ACCOUNT_LANDING');
    assert.equal(body.realPlan, 'INITIAL');
    assert.equal(body.effectivePlan, 'INITIAL');
    assert.equal(body.message, 'Tu plan actual no incluye Landing pública. Mejorá tu plan para publicar tu sitio y recibir reservas online.');
    assert.equal(body.upgradeCta.label, 'Mejorar plan');
    assert.equal(body.upgradeCta.target, '/app/configuracion?tab=plan');
  } finally {
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('cuenta Trial/Initial con overlay Multi activo sí puede cargar landing-config sin tocar el plan real', async () => {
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
      method: 'GET',
      url: '/api/landing-config',
      headers: authHeader(app, fixture),
    });

    assert.equal(response.statusCode, 200);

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

test('overlay revocado vuelve a bloquear landing-config', async () => {
  const app = await buildServer();
  const fixture = await createFixture();

  try {
    const assignment = await grantMultiOverlay({
      accountId: fixture.accountId,
      actorUserId: fixture.ownerId,
      permanent: true,
    });
    await setInitialTrialPlan(fixture.accountId);

    await prisma.accountAccessOverlay.updateMany({
      where: { benefitAssignmentId: assignment.id },
      data: {
        status: 'REVOKED',
        revokedAt: new Date(),
      },
    });

    const response = await app.inject({
      method: 'GET',
      url: '/api/landing-config',
      headers: authHeader(app, fixture),
    });

    assert.equal(response.statusCode, 403);
    assert.equal(response.json().code, 'PLAN_FEATURE_REQUIRED');
  } finally {
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('overlay vencido vuelve a bloquear landing-config', async () => {
  const app = await buildServer();
  const fixture = await createFixture();

  try {
    await setInitialTrialPlan(fixture.accountId);
    await grantMultiOverlay({
      accountId: fixture.accountId,
      actorUserId: fixture.ownerId,
      permanent: false,
      endsAt: new Date(Date.now() - 60_000),
    });

    const response = await app.inject({
      method: 'GET',
      url: '/api/landing-config',
      headers: authHeader(app, fixture),
    });

    assert.equal(response.statusCode, 403);
    assert.equal(response.json().code, 'PLAN_FEATURE_REQUIRED');
  } finally {
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('cuenta con overlay Multi puede configurar reservas públicas si el plan efectivo las incluye', async () => {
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
      method: 'PUT',
      url: '/api/public-booking-settings',
      headers: {
        ...authHeader(app, fixture),
        'content-type': 'application/json',
      },
      payload: publicBookingPayload(),
    });

    assert.equal(response.statusCode, 200);
    assert.equal(response.json().publicBookingHoldMinutes, 15);
  } finally {
    await cleanupFixture(fixture);
    await app.close();
  }
});