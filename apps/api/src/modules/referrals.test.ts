import assert from 'node:assert/strict';
import test from 'node:test';
import { buildServer } from '../server';
import { prisma } from '../lib/prisma';
import { ensureReferralCodeForAccount } from '../services/referral.service';

function authHeader(app: Awaited<ReturnType<typeof buildServer>>, input: { id: string; email: string; platformRole?: 'USER' | 'SUPERADMIN' }) {
  const token = app.jwt.sign({
    sub: input.id,
    email: input.email,
    platformRole: input.platformRole,
  });

  return { authorization: `Bearer ${token}` };
}

async function createReferrerFixture() {
  const suffix = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const user = await prisma.usuario.create({
    data: {
      nombre: 'Owner',
      apellido: 'Referrer',
      email: `referrer-${suffix}@example.com`,
      passwordHash: 'secret',
    },
  });

  const account = await prisma.cuenta.create({
    data: {
      ownerId: user.id,
      plan: 'PROFESSIONAL',
      businessName: `Barberia Referrer ${suffix}`,
      slug: `barberia-referrer-${suffix}`,
      countryCode: 'AR',
      branding: {
        create: {
          businessName: `Barberia Referrer ${suffix}`,
        },
      },
    },
  });

  const code = await ensureReferralCodeForAccount(account.id);

  return {
    userId: user.id,
    accountId: account.id,
    referrerId: code.referrerId,
    referralCodeId: code.id,
    code: code.code,
  };
}

async function createAdminMemberFixture(accountId: string) {
  const suffix = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const admin = await prisma.usuario.create({
    data: {
      nombre: 'Admin',
      apellido: 'Miembro',
      email: `admin-member-${suffix}@example.com`,
      passwordHash: 'secret',
    },
  });

  const barberia = await prisma.barberia.create({
    data: {
      cuentaId: accountId,
      nombre: `Barberia Admin ${suffix}`,
      pais: 'Argentina',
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
      usuarioId: admin.id,
      barberiaId: barberia.id,
      rol: 'ADMIN',
    },
  });

  return {
    userId: admin.id,
    email: admin.email,
    barberiaId: barberia.id,
  };
}

async function createBenefitCodeFixture(input?: { status?: 'ACTIVE' | 'INACTIVE' | 'EXPIRED' | 'REVOKED'; expiresAt?: Date | null; assignedReferrerId?: string | null; templateActive?: boolean }) {
  const suffix = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const creator = await prisma.usuario.create({
    data: {
      nombre: 'Benefit',
      apellido: 'Creator',
      email: `benefit-creator-${suffix}@example.com`,
      passwordHash: 'secret',
      platformRole: 'SUPERADMIN',
    },
  });

  const template = await prisma.benefitTemplate.create({
    data: {
      code: `BENEFIT-TPL-${suffix}`.toUpperCase(),
      name: `Promo comercial ${suffix}`,
      description: 'Beneficio comercial para referentes',
      kind: 'ACCESS_OVERLAY',
      accessStatus: 'ACTIVE',
      effectivePlan: 'PROFESSIONAL',
      allowsPermanent: false,
      defaultDurationDays: 45,
      active: input?.templateActive ?? true,
      createdByUserId: creator.id,
    },
  });

  const code = await prisma.benefitCode.create({
    data: {
      code: `REFBEN-${suffix}`.toUpperCase(),
      benefitTemplateId: template.id,
      scope: 'PARTNER',
      status: input?.status ?? 'ACTIVE',
      maxUses: 20,
      expiresAt: input?.expiresAt ?? null,
      assignedReferrerId: input?.assignedReferrerId ?? null,
      createdByUserId: creator.id,
      reason: 'Asignación comercial para referente',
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

async function cleanupAccountsByIds(accountIds: string[]) {
  if (accountIds.length === 0) {
    return;
  }

  const users = await prisma.cuenta.findMany({
    where: { id: { in: accountIds } },
    select: { ownerId: true },
  });

  await prisma.referralPointLedger.deleteMany({ where: { accountId: { in: accountIds } } });
  await prisma.referral.deleteMany({ where: { OR: [{ referrerAccountId: { in: accountIds } }, { referredAccountId: { in: accountIds } }] } });
  await prisma.referralCode.deleteMany({ where: { accountId: { in: accountIds } } });
  await prisma.referralReferrer.deleteMany({ where: { accountId: { in: accountIds } } });
  await prisma.accountBranding.deleteMany({ where: { accountId: { in: accountIds } } });
  await prisma.accountSubscription.deleteMany({ where: { accountId: { in: accountIds } } });
  await prisma.cuenta.deleteMany({ where: { id: { in: accountIds } } });
  await prisma.usuario.deleteMany({ where: { id: { in: users.map((item) => item.ownerId) } } });
}

async function cleanupReferrersByIds(referrerIds: string[]) {
  if (referrerIds.length === 0) {
    return;
  }

  await prisma.referralPointLedger.deleteMany({ where: { referrerId: { in: referrerIds } } });
  await prisma.referral.deleteMany({ where: { referrerId: { in: referrerIds } } });
  await prisma.referralCode.deleteMany({ where: { referrerId: { in: referrerIds } } });
  await prisma.referralReferrer.deleteMany({ where: { id: { in: referrerIds } } });
}

test('GET /api/admin/referrals/audit aplica filtros y paginación backend', async () => {
  const app = await buildServer();
  const superadmin = await prisma.usuario.create({
    data: {
      nombre: 'Super',
      apellido: 'Admin',
      email: `superadmin-referrals-${Date.now()}@example.com`,
      passwordHash: 'secret',
      platformRole: 'SUPERADMIN',
      twoFactorEnabled: true,
      twoFactorEnabledAt: new Date(),
    },
  });
  const referrer = await createReferrerFixture();
  const referredOneUser = await prisma.usuario.create({
    data: {
      nombre: 'Owner',
      apellido: 'Uno',
      email: `audit-ref-one-${Date.now()}@example.com`,
      passwordHash: 'secret',
    },
  });
  const referredTwoUser = await prisma.usuario.create({
    data: {
      nombre: 'Owner',
      apellido: 'Dos',
      email: `audit-ref-two-${Date.now()}@example.com`,
      passwordHash: 'secret',
    },
  });

  const referredOne = await prisma.cuenta.create({
    data: {
      ownerId: referredOneUser.id,
      plan: 'PROFESSIONAL',
      businessName: 'Audit Invitada Uno',
      slug: `audit-invitada-uno-${Date.now()}`,
      countryCode: 'AR',
      branding: { create: { businessName: 'Audit Invitada Uno' } },
    },
  });

  const referredTwo = await prisma.cuenta.create({
    data: {
      ownerId: referredTwoUser.id,
      plan: 'INITIAL',
      businessName: 'Audit Invitada Dos',
      slug: `audit-invitada-dos-${Date.now()}`,
      countryCode: 'AR',
      branding: { create: { businessName: 'Audit Invitada Dos' } },
    },
  });

  try {
    const code = await ensureReferralCodeForAccount(referrer.accountId);
    await prisma.referral.createMany({
      data: [
        {
          referralCodeId: code.id,
          referrerId: code.referrerId,
          referrerAccountId: referrer.accountId,
          referredAccountId: referredOne.id,
          status: 'POINTS_AWARDED',
          initialPlan: 'PROFESSIONAL',
          awardedPlan: 'PROFESSIONAL',
          referrerAwardedPoints: 2,
          referredAwardedPoints: 2,
          registeredAt: new Date('2026-05-10T10:00:00.000Z'),
          activatedAt: new Date('2026-05-10T12:00:00.000Z'),
          referrerPointsAwardedAt: new Date('2026-05-10T12:05:00.000Z'),
          referredPointsAwardedAt: new Date('2026-05-10T12:05:00.000Z'),
        },
        {
          referralCodeId: code.id,
          referrerId: code.referrerId,
          referrerAccountId: referrer.accountId,
          referredAccountId: referredTwo.id,
          status: 'PENDING',
          initialPlan: 'INITIAL',
          registeredAt: new Date('2026-05-12T10:00:00.000Z'),
        },
      ],
    });

    const response = await app.inject({
      method: 'GET',
      url: '/api/admin/referrals/audit?status=POINTS_AWARDED&plan=PROFESSIONAL&page=1&pageSize=1',
      headers: authHeader(app, {
        id: superadmin.id,
        email: superadmin.email,
        platformRole: 'SUPERADMIN',
      }),
    });

    assert.equal(response.statusCode, 200);
    const body = response.json() as { items: Array<{ referredBusinessName: string; status: string }>; pagination: { total: number; pageSize: number } };
    assert.equal(body.pagination.total, 1);
    assert.equal(body.pagination.pageSize, 1);
    assert.equal(body.items.length, 1);
    assert.equal(body.items[0]?.referredBusinessName, 'Audit Invitada Uno');
    assert.equal(body.items[0]?.status, 'POINTS_AWARDED');
  } finally {
    await cleanupAccountsByIds([referrer.accountId, referredOne.id, referredTwo.id]);
    await prisma.usuario.deleteMany({ where: { id: { in: [superadmin.id, referredOneUser.id, referredTwoUser.id] } } });
    await app.close();
  }
});

test('GET /api/referrals/codes/:code/validate informa si el código existe', async () => {
  const app = await buildServer();
  const fixture = await createReferrerFixture();

  try {
    const validResponse = await app.inject({
      method: 'GET',
      url: `/api/referrals/codes/${fixture.code}/validate`,
    });

    const invalidResponse = await app.inject({
      method: 'GET',
      url: '/api/referrals/codes/INEXISTENTE/validate',
    });

    assert.equal(validResponse.statusCode, 200);
    assert.equal(validResponse.json().valid, true);
    assert.equal(invalidResponse.statusCode, 200);
    assert.equal(invalidResponse.json().valid, false);
  } finally {
    await cleanupAccountsByIds([fixture.accountId]);
    await app.close();
  }
});

test('GET /api/referrals/codes/:code/public devuelve assets públicos del referido', async () => {
  const app = await buildServer();
  const fixture = await createReferrerFixture();

  try {
    const response = await app.inject({
      method: 'GET',
      url: `/api/referrals/codes/${fixture.code}/public`,
    });

    assert.equal(response.statusCode, 200);
    const body = response.json() as {
      valid: boolean;
      code: string;
      publicLink: string;
      widgetLink: string;
      qrSvgUrl: string | null;
      shareText: string;
      email?: unknown;
      notes?: unknown;
    };

    assert.equal(body.valid, true);
    assert.equal(body.code, fixture.code);
    assert.match(body.publicLink, new RegExp(`/r/${fixture.code}$`));
    assert.match(body.widgetLink, new RegExp(`/widgets/referral\\?code=${fixture.code}$`));
    assert.equal(typeof body.qrSvgUrl, 'string');
    assert.match(body.shareText, new RegExp(fixture.code));
    assert.equal('email' in body, false);
    assert.equal('notes' in body, false);
  } finally {
    await cleanupAccountsByIds([fixture.accountId]);
    await app.close();
  }
});

test('GET /api/referrals/codes/:code/validate y /public priorizan el BenefitCode por defecto cuando existe', async () => {
  const app = await buildServer();
  const fixture = await createReferrerFixture();
  const benefitFixture = await createBenefitCodeFixture();

  try {
    await prisma.referralCode.update({
      where: { id: fixture.referralCodeId },
      data: {
        freeDays: 75,
        defaultBenefitCodeId: benefitFixture.codeId,
      },
    });

    const validResponse = await app.inject({
      method: 'GET',
      url: `/api/referrals/codes/${fixture.code}/validate`,
    });
    const publicResponse = await app.inject({
      method: 'GET',
      url: `/api/referrals/codes/${fixture.code}/public`,
    });

    assert.equal(validResponse.statusCode, 200);
    assert.equal(validResponse.json().benefitSource, 'DEFAULT_BENEFIT_CODE');
    assert.equal(validResponse.json().defaultBenefitCode?.code, benefitFixture.code);
    assert.match(validResponse.json().message, /aplica/i);
    assert.doesNotMatch(validResponse.json().message, /75 dias gratis/i);

    assert.equal(publicResponse.statusCode, 200);
    assert.equal(publicResponse.json().benefitSource, 'DEFAULT_BENEFIT_CODE');
    assert.equal(publicResponse.json().defaultBenefitCode?.code, benefitFixture.code);
    assert.match(publicResponse.json().shareText, /Promo comercial/i);
  } finally {
    await cleanupBenefitCodeFixture(benefitFixture);
    await cleanupAccountsByIds([fixture.accountId]);
    await app.close();
  }
});

test('Superadmin asigna BenefitCode a un referente y el Owner sólo ve sus códigos comerciales asignados', async () => {
  const app = await buildServer();
  const superadmin = await prisma.usuario.create({
    data: {
      nombre: 'Super',
      apellido: 'Admin',
      email: `superadmin-ref-benefit-${Date.now()}@example.com`,
      passwordHash: 'secret',
      platformRole: 'SUPERADMIN',
      twoFactorEnabled: true,
      twoFactorEnabledAt: new Date(),
    },
  });
  const referrer = await createReferrerFixture();
  const otherReferrer = await createReferrerFixture();
  const benefitFixture = await createBenefitCodeFixture();

  try {
    const assignResponse = await app.inject({
      method: 'POST',
      url: `/api/admin/referrals/referrers/${referrer.referrerId}/benefit-codes`,
      headers: authHeader(app, {
        id: superadmin.id,
        email: superadmin.email,
        platformRole: 'SUPERADMIN',
      }),
      payload: {
        benefitCodeId: benefitFixture.codeId,
      },
    });

    assert.equal(assignResponse.statusCode, 200);

    const mySummaryResponse = await app.inject({
      method: 'GET',
      url: '/api/me/referrals/summary',
      headers: authHeader(app, {
        id: referrer.userId,
        email: `owner-${referrer.userId}@example.com`,
        platformRole: 'USER',
      }),
    });

    assert.equal(mySummaryResponse.statusCode, 200);
    const mySummary = mySummaryResponse.json() as {
      code: string;
      assignedBenefitCodes: Array<{ code: string; template: { name: string } }>;
    };
    assert.equal(mySummary.code, referrer.code);
    assert.equal(mySummary.assignedBenefitCodes.length, 1);
    assert.equal(mySummary.assignedBenefitCodes[0]?.code, benefitFixture.code);
    assert.match(mySummary.assignedBenefitCodes[0]?.template.name ?? '', /Promo comercial/i);

    const myBenefitCodesResponse = await app.inject({
      method: 'GET',
      url: '/api/me/referrals/benefit-codes',
      headers: authHeader(app, {
        id: referrer.userId,
        email: `owner-${referrer.userId}@example.com`,
        platformRole: 'USER',
      }),
    });

    assert.equal(myBenefitCodesResponse.statusCode, 200);
    const myBenefitCodesBody = myBenefitCodesResponse.json() as {
      referralCode: string;
      items: Array<{ code: string; usedCount: number; remainingUses: number | null }>;
    };
    assert.equal(myBenefitCodesBody.referralCode, referrer.code);
    assert.deepEqual(myBenefitCodesBody.items.map((item) => item.code), [benefitFixture.code]);
    assert.equal(myBenefitCodesBody.items[0]?.usedCount, 0);
    assert.equal(myBenefitCodesBody.items[0]?.remainingUses, 20);

    const otherBenefitCodesResponse = await app.inject({
      method: 'GET',
      url: '/api/me/referrals/benefit-codes',
      headers: authHeader(app, {
        id: otherReferrer.userId,
        email: `owner-${otherReferrer.userId}@example.com`,
        platformRole: 'USER',
      }),
    });

    assert.equal(otherBenefitCodesResponse.statusCode, 200);
    assert.equal(otherBenefitCodesResponse.json().items.length, 0);

    const adminAccountsResponse = await app.inject({
      method: 'GET',
      url: `/api/admin/referrals/accounts?referrerId=${referrer.referrerId}`,
      headers: authHeader(app, {
        id: superadmin.id,
        email: superadmin.email,
        platformRole: 'SUPERADMIN',
      }),
    });

    assert.equal(adminAccountsResponse.statusCode, 200);
    const adminAccountsBody = adminAccountsResponse.json() as {
      items: Array<{ assignedBenefitCodesCount: number; assignedBenefitCodes: Array<{ code: string }> }>;
    };
    assert.equal(adminAccountsBody.items[0]?.assignedBenefitCodesCount, 1);
    assert.equal(adminAccountsBody.items[0]?.assignedBenefitCodes[0]?.code, benefitFixture.code);
  } finally {
    await cleanupBenefitCodeFixture(benefitFixture);
    await cleanupAccountsByIds([referrer.accountId, otherReferrer.accountId]);
    await prisma.usuario.deleteMany({ where: { id: superadmin.id } });
    await app.close();
  }
});

test('ADMIN miembro de la cuenta no puede acceder a sus referidos ni a sus BenefitCodes de referido', async () => {
  const app = await buildServer();
  const referrer = await createReferrerFixture();
  const adminMember = await createAdminMemberFixture(referrer.accountId);

  try {
    const [summaryResponse, benefitCodesResponse] = await Promise.all([
      app.inject({
        method: 'GET',
        url: '/api/me/referrals/summary',
        headers: authHeader(app, {
          id: adminMember.userId,
          email: adminMember.email,
          platformRole: 'USER',
        }),
      }),
      app.inject({
        method: 'GET',
        url: '/api/me/referrals/benefit-codes',
        headers: authHeader(app, {
          id: adminMember.userId,
          email: adminMember.email,
          platformRole: 'USER',
        }),
      }),
    ]);

    assert.equal(summaryResponse.statusCode, 403);
    assert.equal(benefitCodesResponse.statusCode, 403);
  } finally {
    await prisma.usuarioBarberia.deleteMany({ where: { usuarioId: adminMember.userId } });
    await prisma.sucursal.deleteMany({ where: { barberiaId: adminMember.barberiaId } });
    await prisma.barberia.deleteMany({ where: { id: adminMember.barberiaId } });
    await prisma.usuario.deleteMany({ where: { id: adminMember.userId } });
    await cleanupAccountsByIds([referrer.accountId]);
    await app.close();
  }
});

test('Superadmin no puede asignar un BenefitCode ya asociado a otro referente', async () => {
  const app = await buildServer();
  const superadmin = await prisma.usuario.create({
    data: {
      nombre: 'Super',
      apellido: 'Admin',
      email: `superadmin-ref-benefit-conflict-${Date.now()}@example.com`,
      passwordHash: 'secret',
      platformRole: 'SUPERADMIN',
      twoFactorEnabled: true,
      twoFactorEnabledAt: new Date(),
    },
  });
  const referrer = await createReferrerFixture();
  const otherReferrer = await createReferrerFixture();
  const benefitFixture = await createBenefitCodeFixture();

  try {
    const firstAssign = await app.inject({
      method: 'POST',
      url: `/api/admin/referrals/referrers/${referrer.referrerId}/benefit-codes`,
      headers: authHeader(app, {
        id: superadmin.id,
        email: superadmin.email,
        platformRole: 'SUPERADMIN',
      }),
      payload: { benefitCodeId: benefitFixture.codeId },
    });
    assert.equal(firstAssign.statusCode, 200);

    const secondAssign = await app.inject({
      method: 'POST',
      url: `/api/admin/referrals/referrers/${otherReferrer.referrerId}/benefit-codes`,
      headers: authHeader(app, {
        id: superadmin.id,
        email: superadmin.email,
        platformRole: 'SUPERADMIN',
      }),
      payload: { benefitCodeId: benefitFixture.codeId },
    });

    assert.equal(secondAssign.statusCode, 409);
    assert.match(secondAssign.body, /otro referente/i);
  } finally {
    await cleanupBenefitCodeFixture(benefitFixture);
    await cleanupAccountsByIds([referrer.accountId, otherReferrer.accountId]);
    await prisma.usuario.deleteMany({ where: { id: superadmin.id } });
    await app.close();
  }
});

test('Superadmin setea y quita el BenefitCode por defecto del ReferralCode sin side effects operativos', async () => {
  const app = await buildServer();
  const superadmin = await prisma.usuario.create({
    data: {
      nombre: 'Super',
      apellido: 'Admin',
      email: `superadmin-ref-default-${Date.now()}@example.com`,
      passwordHash: 'secret',
      platformRole: 'SUPERADMIN',
      twoFactorEnabled: true,
      twoFactorEnabledAt: new Date(),
    },
  });
  const referrer = await createReferrerFixture();
  const benefitFixture = await createBenefitCodeFixture({ assignedReferrerId: referrer.referrerId });

  try {
    const beforeCode = await prisma.benefitCode.findUniqueOrThrow({
      where: { id: benefitFixture.codeId },
      select: { usedCount: true },
    });
    const beforeAssignments = await prisma.benefitAssignment.count({ where: { benefitCodeId: benefitFixture.codeId } });
    const beforeOverlays = await prisma.accountAccessOverlay.count({ where: { benefitAssignment: { is: { benefitCodeId: benefitFixture.codeId } } } });

    const setResponse = await app.inject({
      method: 'PATCH',
      url: `/api/system/referrals/referrers/${referrer.referrerId}/default-benefit-code`,
      headers: authHeader(app, {
        id: superadmin.id,
        email: superadmin.email,
        platformRole: 'SUPERADMIN',
      }),
      payload: {
        benefitCodeId: benefitFixture.codeId,
      },
    });

    assert.equal(setResponse.statusCode, 200);
    const setBody = setResponse.json() as {
      defaultBenefitCodeId: string | null;
      defaultBenefitCode: { code: string } | null;
      assignedBenefitCodes: Array<{ code: string; isDefault: boolean }>;
    };
    assert.equal(setBody.defaultBenefitCodeId, benefitFixture.codeId);
    assert.equal(setBody.defaultBenefitCode?.code, benefitFixture.code);
    assert.equal(setBody.assignedBenefitCodes.find((item) => item.code === benefitFixture.code)?.isDefault, true);

    const afterCode = await prisma.benefitCode.findUniqueOrThrow({
      where: { id: benefitFixture.codeId },
      select: { usedCount: true },
    });
    const afterAssignments = await prisma.benefitAssignment.count({ where: { benefitCodeId: benefitFixture.codeId } });
    const afterOverlays = await prisma.accountAccessOverlay.count({ where: { benefitAssignment: { is: { benefitCodeId: benefitFixture.codeId } } } });

    assert.equal(afterCode.usedCount, beforeCode.usedCount);
    assert.equal(afterAssignments, beforeAssignments);
    assert.equal(afterOverlays, beforeOverlays);

    const clearResponse = await app.inject({
      method: 'DELETE',
      url: `/api/system/referrals/referrers/${referrer.referrerId}/default-benefit-code`,
      headers: authHeader(app, {
        id: superadmin.id,
        email: superadmin.email,
        platformRole: 'SUPERADMIN',
      }),
    });

    assert.equal(clearResponse.statusCode, 200);
    assert.equal(clearResponse.json().defaultBenefitCodeId, null);
    assert.equal(clearResponse.json().defaultBenefitCode, null);
  } finally {
    await cleanupBenefitCodeFixture(benefitFixture);
    await cleanupAccountsByIds([referrer.accountId]);
    await prisma.usuario.deleteMany({ where: { id: superadmin.id } });
    await app.close();
  }
});

test('No Superadmin no puede setear BenefitCode por defecto', async () => {
  const app = await buildServer();
  const owner = await prisma.usuario.create({
    data: {
      nombre: 'Owner',
      apellido: 'NoSuper',
      email: `owner-default-benefit-${Date.now()}@example.com`,
      passwordHash: 'secret',
      platformRole: 'USER',
    },
  });
  const referrer = await createReferrerFixture();
  const benefitFixture = await createBenefitCodeFixture({ assignedReferrerId: referrer.referrerId });

  try {
    const response = await app.inject({
      method: 'PATCH',
      url: `/api/system/referrals/referrers/${referrer.referrerId}/default-benefit-code`,
      headers: authHeader(app, {
        id: owner.id,
        email: owner.email,
        platformRole: 'USER',
      }),
      payload: {
        benefitCodeId: benefitFixture.codeId,
      },
    });

    assert.equal(response.statusCode, 403);
  } finally {
    await cleanupBenefitCodeFixture(benefitFixture);
    await cleanupAccountsByIds([referrer.accountId]);
    await prisma.usuario.deleteMany({ where: { id: owner.id } });
    await app.close();
  }
});

test('No permite setear como default un BenefitCode de otro referente o no asignado', async () => {
  const app = await buildServer();
  const superadmin = await prisma.usuario.create({
    data: {
      nombre: 'Super',
      apellido: 'Admin',
      email: `superadmin-ref-default-conflicts-${Date.now()}@example.com`,
      passwordHash: 'secret',
      platformRole: 'SUPERADMIN',
      twoFactorEnabled: true,
      twoFactorEnabledAt: new Date(),
    },
  });
  const referrer = await createReferrerFixture();
  const otherReferrer = await createReferrerFixture();
  const foreignBenefitFixture = await createBenefitCodeFixture({ assignedReferrerId: otherReferrer.referrerId });
  const unassignedBenefitFixture = await createBenefitCodeFixture();

  try {
    const foreignResponse = await app.inject({
      method: 'PATCH',
      url: `/api/system/referrals/referrers/${referrer.referrerId}/default-benefit-code`,
      headers: authHeader(app, {
        id: superadmin.id,
        email: superadmin.email,
        platformRole: 'SUPERADMIN',
      }),
      payload: { benefitCodeId: foreignBenefitFixture.codeId },
    });
    const unassignedResponse = await app.inject({
      method: 'PATCH',
      url: `/api/system/referrals/referrers/${referrer.referrerId}/default-benefit-code`,
      headers: authHeader(app, {
        id: superadmin.id,
        email: superadmin.email,
        platformRole: 'SUPERADMIN',
      }),
      payload: { benefitCodeId: unassignedBenefitFixture.codeId },
    });

    assert.equal(foreignResponse.statusCode, 409);
    assert.match(foreignResponse.body, /no está asignado a este referente/i);
    assert.equal(unassignedResponse.statusCode, 409);
    assert.match(unassignedResponse.body, /no está asignado a este referente/i);
  } finally {
    await cleanupBenefitCodeFixture(foreignBenefitFixture);
    await cleanupBenefitCodeFixture(unassignedBenefitFixture);
    await cleanupAccountsByIds([referrer.accountId, otherReferrer.accountId]);
    await prisma.usuario.deleteMany({ where: { id: superadmin.id } });
    await app.close();
  }
});

test('No permite setear como default un BenefitCode inactivo o vencido', async () => {
  const app = await buildServer();
  const superadmin = await prisma.usuario.create({
    data: {
      nombre: 'Super',
      apellido: 'Admin',
      email: `superadmin-ref-default-status-${Date.now()}@example.com`,
      passwordHash: 'secret',
      platformRole: 'SUPERADMIN',
      twoFactorEnabled: true,
      twoFactorEnabledAt: new Date(),
    },
  });
  const referrer = await createReferrerFixture();
  const inactiveBenefitFixture = await createBenefitCodeFixture({ assignedReferrerId: referrer.referrerId, status: 'INACTIVE' });
  const expiredBenefitFixture = await createBenefitCodeFixture({ assignedReferrerId: referrer.referrerId, status: 'ACTIVE', expiresAt: new Date(Date.now() - 60_000) });

  try {
    const inactiveResponse = await app.inject({
      method: 'PATCH',
      url: `/api/system/referrals/referrers/${referrer.referrerId}/default-benefit-code`,
      headers: authHeader(app, {
        id: superadmin.id,
        email: superadmin.email,
        platformRole: 'SUPERADMIN',
      }),
      payload: { benefitCodeId: inactiveBenefitFixture.codeId },
    });
    const expiredResponse = await app.inject({
      method: 'PATCH',
      url: `/api/system/referrals/referrers/${referrer.referrerId}/default-benefit-code`,
      headers: authHeader(app, {
        id: superadmin.id,
        email: superadmin.email,
        platformRole: 'SUPERADMIN',
      }),
      payload: { benefitCodeId: expiredBenefitFixture.codeId },
    });

    assert.equal(inactiveResponse.statusCode, 409);
    assert.match(inactiveResponse.body, /no está disponible/i);
    assert.equal(expiredResponse.statusCode, 409);
    assert.match(expiredResponse.body, /no está disponible/i);
  } finally {
    await cleanupBenefitCodeFixture(inactiveBenefitFixture);
    await cleanupBenefitCodeFixture(expiredBenefitFixture);
    await cleanupAccountsByIds([referrer.accountId]);
    await prisma.usuario.deleteMany({ where: { id: superadmin.id } });
    await app.close();
  }
});

test('POST /api/admin/referrals/referrers rechaza a un Owner sin rol SUPERADMIN', async () => {
  const app = await buildServer();
  const owner = await prisma.usuario.create({
    data: {
      nombre: 'Owner',
      apellido: 'NoSuperadmin',
      email: `owner-ref-ext-${Date.now()}@example.com`,
      passwordHash: 'secret',
      platformRole: 'USER',
    },
  });

  try {
    const response = await app.inject({
      method: 'POST',
      url: '/api/admin/referrals/referrers',
      headers: authHeader(app, {
        id: owner.id,
        email: owner.email,
        platformRole: 'USER',
      }),
      payload: {
        type: 'EXTERNAL',
        displayName: 'Intento owner',
        email: 'owner-should-fail@example.com',
        freeDays: 60,
      },
    });

    assert.equal(response.statusCode, 403);
    assert.match(response.body, /superadmin/i);
  } finally {
    await prisma.usuario.deleteMany({ where: { id: owner.id } });
    await app.close();
  }
});

test('POST /api/admin/referrals/referrers crea un referente externo con código activo', async () => {
  const app = await buildServer();
  const superadmin = await prisma.usuario.create({
    data: {
      nombre: 'Super',
      apellido: 'Admin',
      email: `superadmin-ref-ext-${Date.now()}@example.com`,
      passwordHash: 'secret',
      platformRole: 'SUPERADMIN',
      twoFactorEnabled: true,
      twoFactorEnabledAt: new Date(),
    },
  });
  let referrerId: string | null = null;

  try {
    const response = await app.inject({
      method: 'POST',
      url: '/api/admin/referrals/referrers',
      headers: authHeader(app, {
        id: superadmin.id,
        email: superadmin.email,
        platformRole: 'SUPERADMIN',
      }),
      payload: {
        type: 'EXTERNAL',
        displayName: 'Embajador Zona Norte',
        publicName: 'Embajador Barber Manager',
        email: 'embajador@example.com',
        freeDays: 75,
        suggestedCode: 'ZONANORTE75',
      },
    });

    assert.equal(response.statusCode, 201);
    const body = response.json() as {
      referrerId: string;
      referrerType: string;
      code: string | null;
      freeDays: number;
      status: string;
      email: string | null;
    };

    referrerId = body.referrerId;
    assert.equal(body.referrerType, 'EXTERNAL');
    assert.equal(body.code, 'ZONANORTE75');
    assert.equal(body.freeDays, 75);
    assert.equal(body.status, 'ACTIVE');
    assert.equal(body.email, 'embajador@example.com');
  } finally {
    if (referrerId) {
      await cleanupReferrersByIds([referrerId]);
    }
    await prisma.usuario.deleteMany({ where: { id: superadmin.id } });
    await app.close();
  }
});

test('POST /api/auth/register funciona sin referralCode', async () => {
  const app = await buildServer();
  const email = `register-no-ref-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@example.com`;
  let createdAccountId: string | null = null;

  try {
    const response = await app.inject({
      method: 'POST',
      url: '/api/auth/register',
      payload: {
        nombre: 'Cuenta',
        apellido: 'Nueva',
        email,
        telefono: '29044843',
        businessName: 'Cuenta sin referido',
        countryCode: 'AR',
        plan: 'professional',
        password: 'secret123',
      },
    });

    assert.equal(response.statusCode, 201);
    createdAccountId = response.json().account?.id ?? null;

    const referral = createdAccountId
      ? await prisma.referral.findUnique({ where: { referredAccountId: createdAccountId } })
      : null;

    assert.equal(referral, null);
  } finally {
    if (createdAccountId) {
      await cleanupAccountsByIds([createdAccountId]);
    }
    await app.close();
  }
});

test('POST /api/auth/register crea Referral cuando llega un referralCode válido', async () => {
  const app = await buildServer();
  const fixture = await createReferrerFixture();
  const email = `register-with-ref-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@example.com`;
  let createdAccountId: string | null = null;

  try {
    const response = await app.inject({
      method: 'POST',
      url: '/api/auth/register',
      payload: {
        nombre: 'Cuenta',
        apellido: 'Invitada',
        email,
        telefono: '29044843',
        businessName: 'Cuenta invitada con referido',
        countryCode: 'AR',
        plan: 'professional',
        password: 'secret123',
        referralCode: fixture.code.toLowerCase(),
      },
    });

    assert.equal(response.statusCode, 201);
    createdAccountId = response.json().account?.id ?? null;

    const referral = createdAccountId
      ? await prisma.referral.findUnique({ where: { referredAccountId: createdAccountId } })
      : null;

    assert.equal(referral?.referrerAccountId, fixture.accountId);
    assert.equal(referral?.status, 'ACTIVE');
    assert.equal(referral?.referrerAwardedPoints, 10);
    assert.equal(referral?.referredAwardedPoints, 0);
  } finally {
    await cleanupAccountsByIds([fixture.accountId, ...(createdAccountId ? [createdAccountId] : [])]);
    await app.close();
  }
});

test('POST /api/auth/register rechaza referralCode inválido con mensaje humano', async () => {
  const app = await buildServer();

  try {
    const response = await app.inject({
      method: 'POST',
      url: '/api/auth/register',
      payload: {
        nombre: 'Cuenta',
        apellido: 'Inválida',
        email: `register-invalid-ref-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@example.com`,
        telefono: '29044843',
        businessName: 'Cuenta con código inválido',
        countryCode: 'AR',
        plan: 'professional',
        password: 'secret123',
        referralCode: 'CODIGOXYZ',
      },
    });

    assert.equal(response.statusCode, 400);
    assert.match(response.body, /No encontramos ese código de referido/i);
  } finally {
    await app.close();
  }
});