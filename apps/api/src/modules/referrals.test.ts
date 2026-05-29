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
    code: code.code,
  };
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