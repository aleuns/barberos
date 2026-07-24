import assert from 'node:assert/strict';
import test from 'node:test';
import { buildServer } from '../server';
import { prisma } from '../lib/prisma';
import { ensureReferralCodeForAccount } from '../services/referral.service';

async function createBenefitCodeFixture(input?: {
  maxUses?: number | null;
  usedCount?: number;
  code?: string;
  durationDays?: number | null;
  effectivePlan?: 'INITIAL' | 'PROFESSIONAL' | 'MULTI_BRANCH';
  scope?: 'SUPERADMIN' | 'CAMPAIGN' | 'PARTNER' | 'INTERNAL';
  templateName?: string;
  templateCode?: string;
}) {
  const suffix = `register-benefit-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const creator = await prisma.usuario.create({
    data: {
      nombre: 'Benefit',
      apellido: 'Creator',
      email: `${suffix}@example.com`,
      passwordHash: 'secret',
    },
  });

  const template = await prisma.benefitTemplate.create({
    data: {
      code: (input?.templateCode ?? `REGISTER_${suffix}`).toUpperCase().replace(/[^A-Z0-9_]/g, '_'),
      name: input?.templateName ?? 'Promo registro',
      description: 'Acceso promocional en registro público.',
      kind: 'ACCESS_OVERLAY',
      active: true,
      accessStatus: 'ACTIVE',
      effectivePlan: input?.effectivePlan ?? 'PROFESSIONAL',
      allowsPermanent: false,
      defaultDurationDays: input?.durationDays === undefined ? 21 : input.durationDays,
      createdByUserId: creator.id,
    },
  });

  const code = await prisma.benefitCode.create({
    data: {
      code: input?.code ?? `ALTA_${Math.random().toString(36).slice(2, 8)}`.toUpperCase(),
      scope: input?.scope ?? 'CAMPAIGN',
      status: 'ACTIVE',
      maxUses: input?.maxUses ?? 10,
      usedCount: input?.usedCount ?? 0,
      benefitTemplateId: template.id,
      createdByUserId: creator.id,
    },
  });

  return {
    creatorUserId: creator.id,
    templateId: template.id,
    codeId: code.id,
    code: code.code,
  };
}

async function cleanupBenefitCodeFixture(fixture: { creatorUserId: string; templateId: string; codeId: string }) {
  await prisma.accountAccessOverlay.deleteMany({ where: { benefitAssignment: { is: { benefitCodeId: fixture.codeId } } } });
  await prisma.benefitAssignment.deleteMany({ where: { benefitCodeId: fixture.codeId } });
  await prisma.benefitCode.deleteMany({ where: { id: fixture.codeId } });
  await prisma.benefitTemplate.deleteMany({ where: { id: fixture.templateId } });
  await prisma.usuario.deleteMany({ where: { id: fixture.creatorUserId } });
}

async function createExistingPendingAccount(email: string) {
  const user = await prisma.usuario.create({
    data: {
      nombre: 'Pending',
      apellido: 'Owner',
      email,
      passwordHash: 'secret',
    },
  });

  const account = await prisma.cuenta.create({
    data: {
      ownerId: user.id,
      plan: 'PROFESSIONAL',
      businessName: 'Cuenta pendiente',
      phone: '29044843',
      countryCode: 'AR',
      slug: `cuenta-pendiente-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      branding: {
        create: {
          businessName: 'Cuenta pendiente',
        },
      },
      subscription: {
        create: {
          plan: 'PROFESSIONAL',
          countryCode: 'AR',
          status: 'CANCELLED',
          provider: 'MERCADO_PAGO',
          externalReference: `ext-pending-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
          activatedAt: null,
        },
      },
    },
  });

  return { userId: user.id, accountId: account.id };
}

async function cleanupRegisterResult(ids: { userId?: string; accountId?: string } | null) {
  if (!ids) {
    return;
  }

  if (ids.accountId) {
    await prisma.marketingAttribution.deleteMany({ where: { accountId: ids.accountId } });
    await prisma.accountAccessOverlay.deleteMany({ where: { accountId: ids.accountId } });
    await prisma.benefitAssignment.deleteMany({ where: { accountId: ids.accountId } });
    await prisma.referralPointLedger.deleteMany({ where: { accountId: ids.accountId } });
    await prisma.referral.deleteMany({ where: { OR: [{ referrerAccountId: ids.accountId }, { referredAccountId: ids.accountId }] } });
    await prisma.referralCode.deleteMany({ where: { accountId: ids.accountId } });
    await prisma.accountSubscription.deleteMany({ where: { accountId: ids.accountId } });
    await prisma.accountBranding.deleteMany({ where: { accountId: ids.accountId } });
    await prisma.cuenta.deleteMany({ where: { id: ids.accountId } });
  }

  if (ids.userId) {
    await prisma.usuario.deleteMany({ where: { id: ids.userId } });
  }
}

async function createSpecialtyFixture(input?: {
  specialtyStatus?: 'ACTIVE' | 'INACTIVE';
  areaStatus?: 'ACTIVE' | 'INACTIVE';
}) {
  const suffix = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const area = await prisma.specialtyArea.create({
    data: {
      slug: `area-register-${suffix}`,
      name: `Área registro ${suffix}`,
      status: input?.areaStatus ?? 'ACTIVE',
    },
  });
  const specialty = await prisma.specialty.create({
    data: {
      areaId: area.id,
      slug: `specialty-register-${suffix}`,
      name: `Especialidad registro ${suffix}`,
      status: input?.specialtyStatus ?? 'ACTIVE',
    },
  });

  return { area, specialty };
}

async function cleanupSpecialtyFixture(fixture: Awaited<ReturnType<typeof createSpecialtyFixture>>) {
  await prisma.specialty.deleteMany({ where: { id: fixture.specialty.id } });
  await prisma.specialtyArea.deleteMany({ where: { id: fixture.area.id } });
}

async function createMarketingCampaignFixture(input: {
  code?: string;
  name?: string;
  utmSource?: string | null;
  utmMedium?: string | null;
  defaultBenefitCodeId?: string | null;
}) {
  return prisma.marketingCampaign.create({
    data: {
      code: input.code ?? `CAMPAIGN_${Math.random().toString(36).slice(2, 8)}`.toUpperCase(),
      name: input.name ?? 'Campaña test registro',
      status: 'ACTIVE',
      utmSource: input.utmSource ?? 'instagram',
      utmMedium: input.utmMedium ?? 'DM',
      defaultBenefitCodeId: input.defaultBenefitCodeId ?? null,
    },
  });
}

async function createMarketingProspectFixture(input: {
  campaignId?: string | null;
  fullName?: string;
  businessName?: string | null;
  convertedAt?: Date | null;
  convertedAccountId?: string | null;
  status?: 'NEW' | 'CONTACTED' | 'QUALIFIED' | 'CONVERTED' | 'DISCARDED';
}) {
  return prisma.marketingProspect.create({
    data: {
      fullName: input.fullName ?? 'Sofia Prospecto',
      businessName: input.businessName ?? 'Sofia Barber Studio',
      campaignId: input.campaignId ?? null,
      status: input.status ?? 'NEW',
      convertedAt: input.convertedAt ?? null,
      convertedAccountId: input.convertedAccountId ?? null,
      source: 'MANUAL',
    },
  });
}

async function cleanupMarketingFixtures(input: { campaignId?: string | null; prospectId?: string | null }) {
  if (input.prospectId) {
    await prisma.marketingProspect.deleteMany({ where: { id: input.prospectId } });
  }

  if (input.campaignId) {
    await prisma.marketingCampaign.deleteMany({ where: { id: input.campaignId } });
  }
}

for (const plan of ['multi_branch', 'multi_branch_monthly', 'multi_branch_annual'] as const) {
  test(`register accepts ${plan} for AR and creates pending payment`, async () => {
    const app = await buildServer();
    const email = `register-${plan}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@example.com`;
    let createdIds: { userId?: string; accountId?: string } | null = null;

    try {
      const response = await app.inject({
        method: 'POST',
        url: '/api/auth/register',
        payload: {
          nombre: 'Alejandro',
          apellido: 'Moreno',
          email,
          telefono: '29044843',
          businessName: `Cuenta ${plan}`,
          countryCode: 'AR',
          plan,
          password: 'secret123',
        },
      });

      assert.equal(response.statusCode, 201);
      const body = response.json();
      createdIds = { userId: body.user?.id, accountId: body.account?.id };

      assert.equal(body.account.plan, 'MULTI_BRANCH');
      assert.equal(body.account.countryCode, 'AR');
      assert.equal(body.account.subscription.status, 'PENDING_PAYMENT');
      assert.equal(body.account.subscription.provider, 'MERCADO_PAGO');
      assert.equal(body.accessDecision.canAccessDashboard, false);
      assert.equal(body.accessDecision.redirectTo, '/payment/pending');
    } finally {
      await cleanupRegisterResult(createdIds);
      await app.close();
    }
  });
}

test('register returns a controlled validation error when business name is missing', async () => {
  const app = await buildServer();

  try {
    const response = await app.inject({
      method: 'POST',
      url: '/api/auth/register',
      payload: {
        nombre: 'Alejandro',
        apellido: 'Moreno',
        email: `register-invalid-${Date.now()}@example.com`,
        telefono: '29044843',
        businessName: '',
        countryCode: 'argentina',
        plan: 'multi_branch',
        password: 'secret123',
      },
    });

    assert.equal(response.statusCode, 422);
    assert.match(response.body, /Falta completar el nombre comercial/);
  } finally {
    await app.close();
  }
});

test('register returns semantic error when email belongs to a pending payment account', async () => {
  const app = await buildServer();
  const email = `register-existing-pending-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@example.com`;
  const existingIds = await createExistingPendingAccount(email);

  try {
    const response = await app.inject({
      method: 'POST',
      url: '/api/auth/register',
      payload: {
        nombre: 'Alejandro',
        apellido: 'Moreno',
        email,
        telefono: '29044843',
        businessName: 'Cuenta Nueva',
        countryCode: 'AR',
        plan: 'multi_branch_monthly',
        password: 'secret123',
      },
    });

    assert.equal(response.statusCode, 409);
    const body = response.json();
    assert.equal(body.code, 'EXISTING_PENDING_PAYMENT_ACCOUNT');
    assert.equal(body.message, 'Ya tenés una cuenta creada con este email. Ingresá para continuar con el pago.');
    assert.equal(body.loginUrl, '/login');
    assert.equal(body.loginEmail, email);
  } finally {
    await cleanupRegisterResult(existingIds);
    await app.close();
  }
});

for (const countryCode of ['argentina', 'Argentina', 'ARGENTINA', 'AR'] as const) {
  test(`register normalizes ${countryCode} to AR for paid plans`, async () => {
    const app = await buildServer();
    const email = `register-country-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@example.com`;
    let createdIds: { userId?: string; accountId?: string } | null = null;

    try {
      const response = await app.inject({
        method: 'POST',
        url: '/api/auth/register',
        payload: {
          nombre: 'Alejandro',
          apellido: 'Moreno',
          email,
          telefono: '29044843',
          businessName: `Cuenta ${countryCode}`,
          countryCode,
          plan: 'multi_branch_monthly',
          password: 'secret123',
        },
      });

      assert.equal(response.statusCode, 201);
      const body = response.json();
      createdIds = { userId: body.user?.id, accountId: body.account?.id };

      assert.equal(body.account.countryCode, 'AR');
      assert.equal(body.account.subscription.countryCode, 'AR');
      assert.equal(body.account.subscription.status, 'PENDING_PAYMENT');
      assert.equal(body.account.subscription.provider, 'MERCADO_PAGO');
    } finally {
      await cleanupRegisterResult(createdIds);
      await app.close();
    }
  });
}

test('register creates a 60-day initial trial with dashboard access', async () => {
  const app = await buildServer();
  const email = `register-initial-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@example.com`;
  let createdIds: { userId?: string; accountId?: string } | null = null;

  try {
    const before = Date.now();
    const response = await app.inject({
      method: 'POST',
      url: '/api/auth/register',
      payload: {
        nombre: 'Alejandro',
        apellido: 'Moreno',
        email,
        telefono: '29044843',
        businessName: 'Cuenta Trial',
        countryCode: 'AR',
        plan: 'INITIAL',
        password: 'secret123',
      },
    });
    const after = Date.now();

    assert.equal(response.statusCode, 201);
    const body = response.json();
    createdIds = { userId: body.user?.id, accountId: body.account?.id };

    assert.equal(body.account.plan, 'INITIAL');
    assert.equal(body.account.subscription.status, 'TRIAL');
    assert.equal(body.account.subscription.provider, null);
    assert.equal(body.accessDecision.canAccessDashboard, true);
    assert.equal(body.accessDecision.redirectTo, '/app');

    const nextBillingAt = Date.parse(body.account.subscription.nextBillingAt);
    const expectedMin = before + (59 * 24 * 60 * 60 * 1000);
    const expectedMax = after + (61 * 24 * 60 * 60 * 1000);
    assert.equal(Number.isNaN(nextBillingAt), false);
    assert.ok(nextBillingAt >= expectedMin);
    assert.ok(nextBillingAt <= expectedMax);
  } finally {
    await cleanupRegisterResult(createdIds);
    await app.close();
  }
});

test('register uses the larger FREE_DAYS referral benefit over the base trial', async () => {
  const app = await buildServer();
  const suffix = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const referrerEmail = `referrer-${suffix}@example.com`;
  const registerEmail = `register-referral-${suffix}@example.com`;
  let referrerIds: { userId?: string; accountId?: string } | null = null;
  let createdIds: { userId?: string; accountId?: string } | null = null;

  try {
    const referrerUser = await prisma.usuario.create({
      data: {
        nombre: 'Referrer',
        apellido: 'Test',
        email: referrerEmail,
        passwordHash: 'secret',
      },
    });

    const referrerAccount = await prisma.cuenta.create({
      data: {
        ownerId: referrerUser.id,
        plan: 'PROFESSIONAL',
        businessName: `Referrer ${suffix}`,
        countryCode: 'AR',
        slug: `referrer-${suffix}`,
        branding: { create: { businessName: `Referrer ${suffix}` } },
      },
    });

    referrerIds = { userId: referrerUser.id, accountId: referrerAccount.id };
    const referralCode = await ensureReferralCodeForAccount(referrerAccount.id);
    await prisma.referralCode.update({
      where: { id: referralCode.id },
      data: { freeDays: 90 },
    });

    const before = Date.now();
    const response = await app.inject({
      method: 'POST',
      url: '/api/auth/register',
      payload: {
        nombre: 'Alejandro',
        apellido: 'Moreno',
        email: registerEmail,
        telefono: '29044843',
        businessName: 'Cuenta Trial Referido',
        countryCode: 'AR',
        plan: 'INITIAL',
        password: 'secret123',
        referralCode: referralCode.code,
      },
    });
    const after = Date.now();

    assert.equal(response.statusCode, 201);
    const body = response.json();
    createdIds = { userId: body.user?.id, accountId: body.account?.id };

    const nextBillingAt = Date.parse(body.account.subscription.nextBillingAt);
    const expectedMin = before + (89 * 24 * 60 * 60 * 1000);
    const expectedMax = after + (91 * 24 * 60 * 60 * 1000);
    const referral = await prisma.referral.findUniqueOrThrow({ where: { referredAccountId: body.account.id } });
    const referrerLedger = await prisma.referralPointLedger.findMany({
      where: {
        accountId: referrerAccount.id,
        referralId: referral.id,
      },
    });

    assert.ok(nextBillingAt >= expectedMin);
    assert.ok(nextBillingAt <= expectedMax);
    assert.equal(referral.status, 'ACTIVE');
    assert.equal(referral.referrerAwardedPoints, 10);
    assert.equal(referral.referredAwardedPoints, 0);
    assert.equal(referrerLedger.length, 1);
    assert.equal(referrerLedger[0].event, 'ACCOUNT_CREATED');
    assert.equal(referrerLedger[0].points, 10);
  } finally {
    await cleanupRegisterResult(createdIds);
    await cleanupRegisterResult(referrerIds);
    await app.close();
  }
});

test('register applies a valid benefit code without mutating the real subscription', async () => {
  const app = await buildServer();
  const benefitFixture = await createBenefitCodeFixture();
  const email = `register-benefit-ok-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@example.com`;
  let createdIds: { userId?: string; accountId?: string } | null = null;

  try {
    const response = await app.inject({
      method: 'POST',
      url: '/api/auth/register',
      payload: {
        nombre: 'Alejandro',
        apellido: 'Moreno',
        email,
        telefono: '29044843',
        businessName: 'Cuenta Promo Alta',
        countryCode: 'AR',
        plan: 'PROFESSIONAL',
        password: 'secret123',
        benefitCode: benefitFixture.code.toLowerCase(),
      },
    });

    assert.equal(response.statusCode, 201);
    const body = response.json() as {
      user?: { id: string };
      account?: { id: string; subscription: { status: string; provider: string | null } };
      accessDecision: { canAccessDashboard: boolean; redirectTo: string } | null;
      registerBenefitCode: { code: string; applied: boolean; message: string } | null;
    };
    createdIds = { userId: body.user?.id, accountId: body.account?.id };

    assert.equal(body.account?.subscription.status, 'PENDING_PAYMENT');
    assert.equal(body.account?.subscription.provider, 'MERCADO_PAGO');
    assert.equal(body.accessDecision?.canAccessDashboard, true);
    assert.equal(body.accessDecision?.redirectTo, '/app');
    assert.deepEqual(body.registerBenefitCode, {
      code: benefitFixture.code,
      applied: true,
      message: 'Tu beneficio fue aplicado correctamente.',
    });

    const assignment = await prisma.benefitAssignment.findFirstOrThrow({
      where: {
        accountId: body.account?.id,
        benefitCodeId: benefitFixture.codeId,
      },
      select: {
        id: true,
        benefitCodeId: true,
      },
    });
    assert.equal(assignment.benefitCodeId, benefitFixture.codeId);

    const codeAfter = await prisma.benefitCode.findUniqueOrThrow({
      where: { id: benefitFixture.codeId },
      select: { usedCount: true },
    });
    assert.equal(codeAfter.usedCount, 1);
  } finally {
    await cleanupRegisterResult(createdIds);
    await cleanupBenefitCodeFixture(benefitFixture);
    await app.close();
  }
});

test('register with PROFESSIONAL + LANDING30 grants 30-day Professional access without using the 60-day base trial', async () => {
  const app = await buildServer();
  const benefitFixture = await createBenefitCodeFixture({
    code: 'LANDING30',
    scope: 'SUPERADMIN',
    durationDays: 30,
    effectivePlan: 'PROFESSIONAL',
    templateName: 'Landing 30 días Free Pro',
    templateCode: 'LANDING_30',
  });
  const email = `register-landing30-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@example.com`;
  let createdIds: { userId?: string; accountId?: string } | null = null;

  try {
    const before = Date.now();
    const response = await app.inject({
      method: 'POST',
      url: '/api/auth/register',
      payload: {
        nombre: 'Alejandro',
        apellido: 'Moreno',
        email,
        telefono: '29044843',
        businessName: 'Cuenta Landing 30',
        countryCode: 'AR',
        plan: 'PROFESSIONAL',
        password: 'secret123',
        benefitCode: 'landing30',
      },
    });
    const after = Date.now();

    assert.equal(response.statusCode, 201);
    const body = response.json() as {
      user?: { id: string };
      account?: { id: string; plan: string; subscription: { status: string; provider: string | null; nextBillingAt: string | null } };
      accessDecision: { canAccessDashboard: boolean; redirectTo: string; reason: string; accessOverlay?: { effectivePlan: string | null } } | null;
      registerBenefitCode: { code: string; applied: boolean; message: string } | null;
    };
    createdIds = { userId: body.user?.id, accountId: body.account?.id };

    assert.equal(body.account?.plan, 'PROFESSIONAL');
    assert.equal(body.account?.subscription.status, 'PENDING_PAYMENT');
    assert.equal(body.accessDecision?.canAccessDashboard, true);
    assert.equal(body.accessDecision?.redirectTo, '/app');
    assert.equal(body.accessDecision?.reason, 'ACCESS_OVERLAY');
    assert.equal(body.accessDecision?.accessOverlay?.effectivePlan, 'PROFESSIONAL');
    assert.deepEqual(body.registerBenefitCode, {
      code: 'LANDING30',
      applied: true,
      message: 'Tu beneficio fue aplicado correctamente.',
    });
    const assignment = await prisma.benefitAssignment.findFirstOrThrow({
      where: {
        accountId: body.account?.id,
        benefitCodeId: benefitFixture.codeId,
      },
      include: {
        accessOverlay: true,
        template: true,
        benefitCode: true,
      },
    });
    const overlayEndsAt = assignment.accessOverlay?.endsAt?.getTime() ?? Number.NaN;
    const expectedOverlayMin = before + (29 * 24 * 60 * 60 * 1000);
    const expectedOverlayMax = after + (31 * 24 * 60 * 60 * 1000);

    assert.equal(assignment.template.code, 'LANDING_30');
    assert.equal(assignment.template.name, 'Landing 30 días Free Pro');
    assert.equal(assignment.template.defaultDurationDays, 30);
    assert.equal(assignment.template.effectivePlan, 'PROFESSIONAL');
    assert.equal(assignment.benefitCode?.code, 'LANDING30');
    assert.equal(assignment.benefitCode?.scope, 'SUPERADMIN');
    assert.equal(Number.isNaN(overlayEndsAt), false);
    assert.ok(overlayEndsAt >= expectedOverlayMin);
    assert.ok(overlayEndsAt <= expectedOverlayMax);
  } finally {
    await cleanupRegisterResult(createdIds);
    await cleanupBenefitCodeFixture(benefitFixture);
    await app.close();
  }
});

test('register does not hardcode LANDING30 for PROFESSIONAL when the DB template is missing default duration', async () => {
  const app = await buildServer();
  const benefitFixture = await createBenefitCodeFixture({
    code: 'LANDING30',
    scope: 'SUPERADMIN',
    durationDays: null,
    effectivePlan: 'PROFESSIONAL',
    templateName: 'Landing 30 días Free Pro',
    templateCode: 'LANDING_30',
  });
  const email = `register-landing30-no-duration-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@example.com`;
  let createdIds: { userId?: string; accountId?: string } | null = null;

  try {
    const response = await app.inject({
      method: 'POST',
      url: '/api/auth/register',
      payload: {
        nombre: 'Alejandro',
        apellido: 'Moreno',
        email,
        telefono: '29044843',
        businessName: 'Cuenta Landing 30 Sin Duración',
        countryCode: 'AR',
        plan: 'PROFESSIONAL',
        password: 'secret123',
        benefitCode: 'LANDING30',
      },
    });

    assert.equal(response.statusCode, 201);
    const body = response.json() as {
      user?: { id: string };
      account?: { id: string; plan: string; subscription: { status: string; nextBillingAt: string | null } };
      accessDecision: { canAccessDashboard: boolean; reason: string; accessOverlay?: { effectivePlan: string | null } } | null;
      registerBenefitCode: { code: string; applied: boolean; message: string } | null;
    };
    createdIds = { userId: body.user?.id, accountId: body.account?.id };

    assert.equal(body.account?.plan, 'PROFESSIONAL');
    assert.equal(body.account?.subscription.status, 'PENDING_PAYMENT');
    assert.equal(body.accessDecision?.canAccessDashboard, false);
    assert.equal(body.accessDecision?.reason, 'PAYMENT_REQUIRED');
    assert.equal(body.accessDecision?.accessOverlay, undefined);
    assert.deepEqual(body.registerBenefitCode, {
      code: 'LANDING30',
      applied: false,
      message: 'Registramos tu cuenta, pero el código promocional ya no estaba disponible.',
    });

    const assignments = await prisma.benefitAssignment.count({
      where: {
        accountId: body.account?.id,
        benefitCodeId: benefitFixture.codeId,
      },
    });
    const overlays = await prisma.accountAccessOverlay.count({
      where: {
        accountId: body.account?.id,
      },
    });

    assert.equal(assignments, 0);
    assert.equal(overlays, 0);
  } finally {
    await cleanupRegisterResult(createdIds);
    await cleanupBenefitCodeFixture(benefitFixture);
    await app.close();
  }
});

test('register links prospect to created account and persists attribution with normalized utm medium', async () => {
  const app = await buildServer();
  const benefitFixture = await createBenefitCodeFixture({
    code: 'LANDING30',
    scope: 'CAMPAIGN',
    durationDays: 30,
    effectivePlan: 'PROFESSIONAL',
  });
  const campaign = await createMarketingCampaignFixture({
    code: 'BAHIA2026',
    name: 'Bahia Lanzamiento 2026',
    utmSource: 'instagram',
    utmMedium: 'DM',
    defaultBenefitCodeId: benefitFixture.codeId,
  });
  const prospect = await createMarketingProspectFixture({ campaignId: campaign.id });
  const email = `register-marketing-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@example.com`;
  let createdIds: { userId?: string; accountId?: string } | null = null;

  try {
    const response = await app.inject({
      method: 'POST',
      url: '/api/auth/register',
      payload: {
        nombre: 'Alejandro',
        apellido: 'Moreno',
        email,
        telefono: '29044843',
        businessName: 'Cuenta Marketing Prospecto',
        countryCode: 'AR',
        plan: 'PROFESSIONAL',
        password: 'secret123',
        campaignCode: 'BAHIA2026',
        specialtySlug: 'depilacion-con-cera',
        prospectId: prospect.id,
        benefitCode: 'LANDING30',
        utmSource: 'instagram',
        utmMedium: 'DM',
        utmCampaign: 'BAHIA2026',
      },
    });

    assert.equal(response.statusCode, 201);
    const body = response.json() as {
      user?: { id: string };
      account?: { id: string };
    };
    createdIds = { userId: body.user?.id, accountId: body.account?.id };

    const attribution = await prisma.marketingAttribution.findUniqueOrThrow({
      where: { accountId: body.account!.id },
      select: {
        accountId: true,
        prospectId: true,
        campaignId: true,
        benefitCodeId: true,
        rawCampaignCode: true,
        rawBenefitCode: true,
        specialtySlug: true,
        utmSource: true,
        utmMedium: true,
        utmCampaign: true,
      },
    });

    assert.equal(attribution.accountId, body.account!.id);
    assert.equal(attribution.prospectId, prospect.id);
    assert.equal(attribution.campaignId, campaign.id);
    assert.equal(attribution.benefitCodeId, benefitFixture.codeId);
    assert.equal(attribution.rawCampaignCode, 'BAHIA2026');
    assert.equal(attribution.rawBenefitCode, 'LANDING30');
    assert.equal(attribution.specialtySlug, 'depilacion-con-cera');
    assert.equal(attribution.utmSource, 'instagram');
    assert.equal(attribution.utmMedium, 'dm');
    assert.equal(attribution.utmCampaign, 'BAHIA2026');

    const convertedProspect = await prisma.marketingProspect.findUniqueOrThrow({
      where: { id: prospect.id },
      select: {
        status: true,
        convertedAt: true,
        convertedAccountId: true,
      },
    });

    assert.equal(convertedProspect.status, 'CONVERTED');
    assert.equal(convertedProspect.convertedAccountId, body.account!.id);
    assert.ok(convertedProspect.convertedAt instanceof Date);
  } finally {
    await cleanupRegisterResult(createdIds);
    await cleanupMarketingFixtures({ prospectId: prospect.id, campaignId: campaign.id });
    await cleanupBenefitCodeFixture(benefitFixture);
    await app.close();
  }
});

test('register keeps succeeding when marketing prospect conversion update fails', async () => {
  const app = await buildServer();
  const benefitFixture = await createBenefitCodeFixture({
    code: 'LANDING30',
    scope: 'CAMPAIGN',
    durationDays: 30,
    effectivePlan: 'PROFESSIONAL',
  });
  const campaign = await createMarketingCampaignFixture({
    code: 'BAHIA2026',
    name: 'Bahia Lanzamiento 2026',
    utmSource: 'instagram',
    utmMedium: 'DM',
    defaultBenefitCodeId: benefitFixture.codeId,
  });
  const prospect = await createMarketingProspectFixture({ campaignId: campaign.id });
  const email = `register-marketing-nonblocking-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@example.com`;
  let createdIds: { userId?: string; accountId?: string } | null = null;
  const originalUpdate = prisma.marketingProspect.update.bind(prisma.marketingProspect);
  let shouldFailUpdate = true;
  prisma.marketingProspect.update = (async (...args: Parameters<typeof prisma.marketingProspect.update>) => {
    if (shouldFailUpdate) {
      shouldFailUpdate = false;
      throw new Error('forced marketing prospect update failure');
    }

    return originalUpdate(...args);
  }) as unknown as typeof prisma.marketingProspect.update;

  try {
    const response = await app.inject({
      method: 'POST',
      url: '/api/auth/register',
      payload: {
        nombre: 'Alejandro',
        apellido: 'Moreno',
        email,
        telefono: '29044843',
        businessName: 'Cuenta Marketing Non Blocking',
        countryCode: 'AR',
        plan: 'PROFESSIONAL',
        password: 'secret123',
        campaignCode: 'BAHIA2026',
        prospectId: prospect.id,
        benefitCode: 'LANDING30',
        utmSource: 'instagram',
        utmMedium: 'DM',
        utmCampaign: 'BAHIA2026',
      },
    });

    assert.equal(response.statusCode, 201);
    const body = response.json() as {
      user?: { id: string };
      account?: { id: string };
    };
    createdIds = { userId: body.user?.id, accountId: body.account?.id };

    const attribution = await prisma.marketingAttribution.findUnique({
      where: { accountId: body.account!.id },
      select: { accountId: true, prospectId: true, specialtySlug: true },
    });
    assert.equal(attribution?.accountId, body.account!.id);
    assert.equal(attribution?.prospectId, prospect.id);
    assert.equal(attribution?.specialtySlug, null);

    const untouchedProspect = await prisma.marketingProspect.findUniqueOrThrow({
      where: { id: prospect.id },
      select: { convertedAccountId: true },
    });
    assert.equal(untouchedProspect.convertedAccountId, null);
  } finally {
    prisma.marketingProspect.update = originalUpdate;
    await cleanupRegisterResult(createdIds);
    await cleanupMarketingFixtures({ prospectId: prospect.id, campaignId: campaign.id });
    await cleanupBenefitCodeFixture(benefitFixture);
    await app.close();
  }
});

test('register descarta specialty inválida sin romper el alta', async () => {
  const app = await buildServer();
  const benefitFixture = await createBenefitCodeFixture({
    code: 'LANDING30',
    scope: 'CAMPAIGN',
    durationDays: 30,
    effectivePlan: 'PROFESSIONAL',
  });
  const email = `register-invalid-specialty-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@example.com`;
  let createdIds: { userId?: string; accountId?: string } | null = null;

  try {
    const response = await app.inject({
      method: 'POST',
      url: '/api/auth/register',
      payload: {
        nombre: 'Alejandro',
        apellido: 'Moreno',
        email,
        telefono: '29044843',
        businessName: 'Cuenta Specialty Invalida',
        countryCode: 'AR',
        plan: 'PROFESSIONAL',
        password: 'secret123',
        benefitCode: 'LANDING30',
        specialtySlug: 'https://example.com/depilacion-cera',
      },
    });

    assert.equal(response.statusCode, 201);
    const body = response.json() as {
      user?: { id: string };
      account?: { id: string };
    };
    createdIds = { userId: body.user?.id, accountId: body.account?.id };

    const attribution = await prisma.marketingAttribution.findUnique({
      where: { accountId: body.account!.id },
      select: { rawBenefitCode: true, specialtySlug: true },
    });

    assert.equal(attribution?.rawBenefitCode, 'LANDING30');
    assert.equal(attribution?.specialtySlug, null);
  } finally {
    await cleanupRegisterResult(createdIds);
    await cleanupBenefitCodeFixture(benefitFixture);
    await app.close();
  }
});

test('register vincula una specialty activa y la devuelve en registro, login y /auth/me', async () => {
  const app = await buildServer();
  const fixture = await createSpecialtyFixture();
  const email = `register-active-specialty-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@example.com`;
  let createdIds: { userId?: string; accountId?: string } | null = null;

  try {
    const response = await app.inject({
      method: 'POST',
      url: '/api/auth/register',
      payload: {
        nombre: 'Alejandro',
        apellido: 'Moreno',
        email,
        telefono: '29044843',
        businessName: 'Cuenta Specialty Activa',
        countryCode: 'AR',
        plan: 'INITIAL',
        password: 'secret123',
        specialtySlug: fixture.specialty.slug,
        acquisitionSiteId: 'consulta',
      },
    });

    assert.equal(response.statusCode, 201);
    const body = response.json();
    createdIds = { userId: body.user?.id, accountId: body.account?.id };
    assert.equal(body.account.productProfile.specialty.id, fixture.specialty.id);
    assert.equal(body.account.productProfile.specialty.slug, fixture.specialty.slug);
    assert.equal(body.account.productProfile.specialty.area.id, fixture.area.id);
    assert.equal(body.account.productProfile.terminology.customer.plural, 'Clientes');
    assert.deepEqual(body.account.productProfile.navigation.quickActions, ['agenda', 'quick-sale']);

    const account = await prisma.cuenta.findUniqueOrThrow({
      where: { id: body.account.id },
      select: { primarySpecialtyId: true },
    });
    assert.equal(account.primarySpecialtyId, fixture.specialty.id);

    const attribution = await prisma.marketingAttribution.findUniqueOrThrow({
      where: { accountId: body.account.id },
      select: { specialtySlug: true, acquisitionSiteId: true },
    });
    assert.equal(attribution.specialtySlug, fixture.specialty.slug);
    assert.equal(attribution.acquisitionSiteId, 'consulta');

    const login = await app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: {
        email,
        password: 'secret123',
      },
    });
    assert.equal(login.statusCode, 200);
    const loginBody = login.json();
    assert.equal(loginBody.account.productProfile.specialty.id, fixture.specialty.id);
    assert.equal(loginBody.account.productProfile.terminology.appointment.plural, 'Turnos');

    const currentSession = await app.inject({
      method: 'GET',
      url: '/api/auth/me',
      headers: { authorization: `Bearer ${loginBody.token}` },
    });
    assert.equal(currentSession.statusCode, 200);
    assert.equal(currentSession.json().account.productProfile.specialty.id, fixture.specialty.id);
    assert.deepEqual(currentSession.json().account.productProfile.navigation.quickActions, ['agenda', 'quick-sale']);
  } finally {
    await cleanupRegisterResult(createdIds);
    await cleanupSpecialtyFixture(fixture);
    await app.close();
  }
});

test('register rechaza specialty desconocida y revierte usuario y cuenta', async () => {
  const app = await buildServer();
  const unknownSlug = `specialty-unknown-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const email = `register-unknown-specialty-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@example.com`;
  try {
    const response = await app.inject({
      method: 'POST',
      url: '/api/auth/register',
      payload: {
        nombre: 'Alejandro',
        apellido: 'Moreno',
        email,
        telefono: '29044843',
        businessName: 'Cuenta Specialty Desconocida',
        countryCode: 'AR',
        plan: 'INITIAL',
        password: 'secret123',
        specialtySlug: unknownSlug,
      },
    });

    assert.equal(response.statusCode, 422);
    const body = response.json();
    assert.equal(body.code, 'INVALID_SPECIALTY');
    assert.equal(await prisma.usuario.count({ where: { email } }), 0);
    assert.equal(await prisma.cuenta.count({ where: { owner: { email } } }), 0);
  } finally {
    await app.close();
  }
});

test('register rechaza specialty inactiva y revierte usuario y cuenta', async () => {
  const app = await buildServer();
  const fixture = await createSpecialtyFixture({ specialtyStatus: 'INACTIVE' });
  const email = `register-inactive-specialty-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@example.com`;
  try {
    const response = await app.inject({
      method: 'POST',
      url: '/api/auth/register',
      payload: {
        nombre: 'Alejandro',
        apellido: 'Moreno',
        email,
        telefono: '29044843',
        businessName: 'Cuenta Specialty Inactiva',
        countryCode: 'AR',
        plan: 'INITIAL',
        password: 'secret123',
        specialtySlug: fixture.specialty.slug,
      },
    });

    assert.equal(response.statusCode, 422);
    const body = response.json();
    assert.equal(body.code, 'INVALID_SPECIALTY');
    assert.equal(await prisma.usuario.count({ where: { email } }), 0);
    assert.equal(await prisma.cuenta.count({ where: { owner: { email } } }), 0);
  } finally {
    await cleanupSpecialtyFixture(fixture);
    await app.close();
  }
});

test('register rechaza specialty de un área inactiva y revierte usuario y cuenta', async () => {
  const app = await buildServer();
  const fixture = await createSpecialtyFixture({ areaStatus: 'INACTIVE' });
  const email = `register-inactive-area-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@example.com`;

  try {
    const response = await app.inject({
      method: 'POST',
      url: '/api/auth/register',
      payload: {
        nombre: 'Alejandro',
        apellido: 'Moreno',
        email,
        telefono: '29044843',
        businessName: 'Cuenta Area Inactiva',
        countryCode: 'AR',
        plan: 'INITIAL',
        password: 'secret123',
        specialtySlug: fixture.specialty.slug,
      },
    });

    assert.equal(response.statusCode, 422);
    assert.equal(response.json().code, 'INVALID_SPECIALTY');
    assert.equal(await prisma.usuario.count({ where: { email } }), 0);
    assert.equal(await prisma.cuenta.count({ where: { owner: { email } } }), 0);
  } finally {
    await cleanupSpecialtyFixture(fixture);
    await app.close();
  }
});

test('register general no adivina ni hereda specialty aunque exista catálogo activo', async () => {
  const app = await buildServer();
  const fixture = await createSpecialtyFixture();
  const email = `register-no-specialty-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@example.com`;
  let createdIds: { userId?: string; accountId?: string } | null = null;

  try {
    const response = await app.inject({
      method: 'POST',
      url: '/api/auth/register',
      payload: {
        nombre: 'Alejandro',
        apellido: 'Moreno',
        email,
        telefono: '29044843',
        businessName: 'Cuenta General',
        countryCode: 'AR',
        plan: 'INITIAL',
        password: 'secret123',
      },
    });

    assert.equal(response.statusCode, 201);
    const body = response.json();
    createdIds = { userId: body.user?.id, accountId: body.account?.id };
    assert.equal(body.account.productProfile.specialty, null);
    assert.equal(
      (await prisma.cuenta.findUniqueOrThrow({ where: { id: body.account.id }, select: { primarySpecialtyId: true } })).primarySpecialtyId,
      null,
    );
    assert.equal(await prisma.marketingAttribution.count({ where: { accountId: body.account.id } }), 0);
  } finally {
    await cleanupRegisterResult(createdIds);
    await cleanupSpecialtyFixture(fixture);
    await app.close();
  }
});

test('register uses the referral default BenefitCode before falling back to freeDays', async () => {
  const app = await buildServer();
  const benefitFixture = await createBenefitCodeFixture();
  const suffix = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const registerEmail = `register-referral-default-benefit-${suffix}@example.com`;
  let createdIds: { userId?: string; accountId?: string } | null = null;
  let referrerIds: { userId?: string; accountId?: string } | null = null;

  try {
    const referrerUser = await prisma.usuario.create({
      data: {
        nombre: 'Referrer',
        apellido: 'Benefit',
        email: `referrer-default-benefit-${suffix}@example.com`,
        passwordHash: 'secret',
      },
    });

    const referrerAccount = await prisma.cuenta.create({
      data: {
        ownerId: referrerUser.id,
        plan: 'PROFESSIONAL',
        businessName: `Referrer Benefit ${suffix}`,
        countryCode: 'AR',
        slug: `referrer-benefit-${suffix}`,
        branding: { create: { businessName: `Referrer Benefit ${suffix}` } },
      },
    });

    referrerIds = { userId: referrerUser.id, accountId: referrerAccount.id };
    const referralCode = await ensureReferralCodeForAccount(referrerAccount.id);
    await prisma.referralCode.update({
      where: { id: referralCode.id },
      data: {
        freeDays: 90,
        defaultBenefitCodeId: benefitFixture.codeId,
      },
    });

    const before = Date.now();
    const response = await app.inject({
      method: 'POST',
      url: '/api/auth/register',
      payload: {
        nombre: 'Alejandro',
        apellido: 'Moreno',
        email: registerEmail,
        telefono: '29044843',
        businessName: 'Cuenta Trial Referral Benefit',
        countryCode: 'AR',
        plan: 'INITIAL',
        password: 'secret123',
        referralCode: referralCode.code,
      },
    });
    const after = Date.now();

    assert.equal(response.statusCode, 201);
    const body = response.json() as {
      user?: { id: string };
      account?: { id: string; subscription: { nextBillingAt: string } };
      registerBenefitCode: { code: string; applied: boolean; message: string } | null;
    };
    createdIds = { userId: body.user?.id, accountId: body.account?.id };

    const nextBillingAt = Date.parse(body.account?.subscription.nextBillingAt ?? '');
    const expectedMin = before;
    const expectedMax = after + 5_000;
    const referral = await prisma.referral.findUniqueOrThrow({ where: { referredAccountId: body.account?.id } });
    const assignment = await prisma.benefitAssignment.findFirstOrThrow({
      where: {
        accountId: body.account?.id,
        benefitCodeId: benefitFixture.codeId,
      },
      select: {
        benefitCodeId: true,
      },
    });

    assert.ok(nextBillingAt >= expectedMin);
    assert.ok(nextBillingAt <= expectedMax);
    assert.equal(referral.status, 'ACTIVE');
    assert.equal(assignment.benefitCodeId, benefitFixture.codeId);
    assert.deepEqual(body.registerBenefitCode, {
      code: benefitFixture.code,
      applied: true,
      message: 'Tu beneficio fue aplicado correctamente.',
    });
  } finally {
    await cleanupRegisterResult(createdIds);
    await cleanupRegisterResult(referrerIds);
    await cleanupBenefitCodeFixture(benefitFixture);
    await app.close();
  }
});

test('register prioriza benefitCode explícito sobre el default del ReferralCode', async () => {
  const app = await buildServer();
  const defaultBenefitFixture = await createBenefitCodeFixture();
  const explicitBenefitFixture = await createBenefitCodeFixture();
  const suffix = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const registerEmail = `register-referral-explicit-benefit-${suffix}@example.com`;
  let createdIds: { userId?: string; accountId?: string } | null = null;
  let referrerIds: { userId?: string; accountId?: string } | null = null;

  try {
    const referrerUser = await prisma.usuario.create({
      data: {
        nombre: 'Referrer',
        apellido: 'Explicit',
        email: `referrer-explicit-${suffix}@example.com`,
        passwordHash: 'secret',
      },
    });

    const referrerAccount = await prisma.cuenta.create({
      data: {
        ownerId: referrerUser.id,
        plan: 'PROFESSIONAL',
        businessName: `Referrer Explicit ${suffix}`,
        countryCode: 'AR',
        slug: `referrer-explicit-${suffix}`,
        branding: { create: { businessName: `Referrer Explicit ${suffix}` } },
      },
    });

    referrerIds = { userId: referrerUser.id, accountId: referrerAccount.id };
    const referralCode = await ensureReferralCodeForAccount(referrerAccount.id);
    await prisma.referralCode.update({
      where: { id: referralCode.id },
      data: {
        freeDays: 90,
        defaultBenefitCodeId: defaultBenefitFixture.codeId,
      },
    });

    const before = Date.now();
    const response = await app.inject({
      method: 'POST',
      url: '/api/auth/register',
      payload: {
        nombre: 'Alejandro',
        apellido: 'Moreno',
        email: registerEmail,
        telefono: '29044843',
        businessName: 'Cuenta Trial Explicit Benefit',
        countryCode: 'AR',
        plan: 'INITIAL',
        password: 'secret123',
        referralCode: referralCode.code,
        benefitCode: explicitBenefitFixture.code,
      },
    });
    const after = Date.now();

    assert.equal(response.statusCode, 201);
    const body = response.json() as {
      user?: { id: string };
      account?: { id: string; subscription: { nextBillingAt: string } };
      registerBenefitCode: { code: string; applied: boolean; message: string } | null;
    };
    createdIds = { userId: body.user?.id, accountId: body.account?.id };

    const nextBillingAt = Date.parse(body.account?.subscription.nextBillingAt ?? '');
    const expectedMin = before;
    const expectedMax = after + 5_000;
    const explicitAssignment = await prisma.benefitAssignment.findFirst({
      where: {
        accountId: body.account?.id,
        benefitCodeId: explicitBenefitFixture.codeId,
      },
      select: { benefitCodeId: true },
    });
    const defaultAssignmentCount = await prisma.benefitAssignment.count({
      where: {
        accountId: body.account?.id,
        benefitCodeId: defaultBenefitFixture.codeId,
      },
    });

    assert.ok(nextBillingAt >= expectedMin);
    assert.ok(nextBillingAt <= expectedMax);
    assert.equal(explicitAssignment?.benefitCodeId, explicitBenefitFixture.codeId);
    assert.equal(defaultAssignmentCount, 0);
    assert.deepEqual(body.registerBenefitCode, {
      code: explicitBenefitFixture.code,
      applied: true,
      message: 'Tu beneficio fue aplicado correctamente.',
    });
  } finally {
    await cleanupRegisterResult(createdIds);
    await cleanupRegisterResult(referrerIds);
    await cleanupBenefitCodeFixture(defaultBenefitFixture);
    await cleanupBenefitCodeFixture(explicitBenefitFixture);
    await app.close();
  }
});

test('register succeeds with warning when benefit code is not available', async () => {
  const app = await buildServer();
  const benefitFixture = await createBenefitCodeFixture({ maxUses: 1, usedCount: 1 });
  const email = `register-benefit-warning-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@example.com`;
  let createdIds: { userId?: string; accountId?: string } | null = null;

  try {
    const response = await app.inject({
      method: 'POST',
      url: '/api/auth/register',
      payload: {
        nombre: 'Alejandro',
        apellido: 'Moreno',
        email,
        telefono: '29044843',
        businessName: 'Cuenta Promo Warning',
        countryCode: 'AR',
        plan: 'PROFESSIONAL',
        password: 'secret123',
        benefitCode: benefitFixture.code,
      },
    });

    assert.equal(response.statusCode, 201);
    const body = response.json() as {
      user?: { id: string };
      account?: { id: string; subscription: { status: string } };
      accessDecision: { canAccessDashboard: boolean; redirectTo: string } | null;
      registerBenefitCode: { code: string; applied: boolean; message: string } | null;
    };
    createdIds = { userId: body.user?.id, accountId: body.account?.id };

    assert.equal(body.account?.subscription.status, 'PENDING_PAYMENT');
    assert.equal(body.accessDecision?.canAccessDashboard, false);
    assert.equal(body.accessDecision?.redirectTo, '/payment/pending');
    assert.deepEqual(body.registerBenefitCode, {
      code: benefitFixture.code,
      applied: false,
      message: 'Registramos tu cuenta, pero el código promocional ya no estaba disponible.',
    });

    const assignments = await prisma.benefitAssignment.count({
      where: {
        accountId: body.account?.id,
        benefitCodeId: benefitFixture.codeId,
      },
    });
    assert.equal(assignments, 0);
  } finally {
    await cleanupRegisterResult(createdIds);
    await cleanupBenefitCodeFixture(benefitFixture);
    await app.close();
  }
});
