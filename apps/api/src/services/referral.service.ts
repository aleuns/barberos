import { AccountPlan, Prisma, ReferralPointLedgerType, ReferralStatus } from '@prisma/client';
import { buildReferralInvitationPath, normalizeReferralCode } from '@barberos/shared';
import { prisma } from '../lib/prisma';

type DbClient = Prisma.TransactionClient | typeof prisma;

type AdminReferralQuery = {
  referrer?: string;
  referred?: string;
  code?: string;
  plan?: AccountPlan;
  status?: ReferralStatus;
  fromDate?: string;
  toDate?: string;
  minPoints?: number;
  onlyPending?: boolean;
  onlyAwarded?: boolean;
  page?: number;
  pageSize?: number;
};

type AdminLedgerQuery = {
  page?: number;
  pageSize?: number;
  type?: ReferralPointLedgerType;
  accountId?: string;
  code?: string;
};

const INVALID_REFERRAL_CODE_MESSAGE = 'No encontramos ese código de referido. Revisalo o continuá sin código.';

const referralPointsByPlan: Record<AccountPlan, number> = {
  INITIAL: 1,
  PROFESSIONAL: 2,
  MULTI_BRANCH: 3,
};

const referralStorageModels = ['ReferralCode', 'Referral', 'ReferralPointLedger'] as const;

function isUniqueConstraintError(error: unknown) {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002';
}

export function isReferralStorageUnavailable(error: unknown) {
  return error instanceof Prisma.PrismaClientKnownRequestError
    && ['P2021', 'P2022'].includes(error.code)
    && typeof error.meta?.modelName === 'string'
    && referralStorageModels.includes(error.meta.modelName as (typeof referralStorageModels)[number]);
}

function buildReferralCodeBase(input: { businessName?: string | null; slug?: string | null; accountId: string }) {
  const candidates = [
    normalizeReferralCode(input.businessName ?? ''),
    normalizeReferralCode(input.slug ?? ''),
    normalizeReferralCode(input.accountId.slice(-8)),
  ].filter((value) => value.length > 0);

  const primary = candidates[0] ?? 'BARBER';
  return primary.slice(0, 10) || 'BARBER';
}

function formatReferralLedgerDescription(type: ReferralPointLedgerType, businessName: string | null, points: number) {
  if (type === 'REFERRER_REWARD') {
    return `Referido activado: ${businessName ?? 'cuenta invitada'} (${points} punto${points === 1 ? '' : 's'}).`;
  }

  return `Puntos de bienvenida por activar la cuenta con referido (${points} punto${points === 1 ? '' : 's'}).`;
}

function normalizePagination(page?: number, pageSize?: number, defaults?: { page: number; pageSize: number; maxPageSize: number }) {
  const safePage = page && page > 0 ? Math.floor(page) : (defaults?.page ?? 1);
  const requestedPageSize = pageSize && pageSize > 0 ? Math.floor(pageSize) : (defaults?.pageSize ?? 20);
  const safePageSize = Math.min(requestedPageSize, defaults?.maxPageSize ?? 100);

  return {
    page: safePage,
    pageSize: safePageSize,
    skip: (safePage - 1) * safePageSize,
  };
}

function parseDateBoundary(value?: string, mode: 'start' | 'end' = 'start') {
  if (!value) {
    return null;
  }

  const candidate = new Date(mode === 'start' ? `${value}T00:00:00.000Z` : `${value}T23:59:59.999Z`);
  return Number.isNaN(candidate.getTime()) ? null : candidate;
}

function buildAdminReferralWhere(filters: AdminReferralQuery): Prisma.ReferralWhereInput {
  const and: Prisma.ReferralWhereInput[] = [];

  if (filters.referrer) {
    and.push({
      referrerAccount: {
        businessName: {
          contains: filters.referrer,
          mode: 'insensitive',
        },
      },
    });
  }

  if (filters.referred) {
    and.push({
      referredAccount: {
        businessName: {
          contains: filters.referred,
          mode: 'insensitive',
        },
      },
    });
  }

  if (filters.code) {
    and.push({
      referralCode: {
        code: {
          contains: filters.code,
          mode: 'insensitive',
        },
      },
    });
  }

  if (filters.plan) {
    and.push({
      OR: [
        { awardedPlan: filters.plan },
        { AND: [{ awardedPlan: null }, { initialPlan: filters.plan }] },
      ],
    });
  }

  if (filters.status) {
    and.push({ status: filters.status });
  }

  if (filters.onlyPending) {
    and.push({ status: ReferralStatus.PENDING });
  }

  if (filters.onlyAwarded) {
    and.push({ status: ReferralStatus.POINTS_AWARDED });
  }

  const fromDate = parseDateBoundary(filters.fromDate, 'start');
  if (fromDate) {
    and.push({ registeredAt: { gte: fromDate } });
  }

  const toDate = parseDateBoundary(filters.toDate, 'end');
  if (toDate) {
    and.push({ registeredAt: { lte: toDate } });
  }

  if (typeof filters.minPoints === 'number' && Number.isFinite(filters.minPoints) && filters.minPoints > 0) {
    and.push({
      OR: [
        { referrerAwardedPoints: { gte: filters.minPoints } },
        { referredAwardedPoints: { gte: filters.minPoints } },
      ],
    });
  }

  return and.length > 0 ? { AND: and } : {};
}

function buildAdminLedgerWhere(filters: AdminLedgerQuery): Prisma.ReferralPointLedgerWhereInput {
  const and: Prisma.ReferralPointLedgerWhereInput[] = [];

  if (filters.type) {
    and.push({ type: filters.type });
  }

  if (filters.accountId) {
    and.push({ accountId: filters.accountId });
  }

  if (filters.code) {
    and.push({
      referral: {
        referralCode: {
          code: {
            contains: filters.code,
            mode: 'insensitive',
          },
        },
      },
    });
  }

  return and.length > 0 ? { AND: and } : {};
}

export function getReferralPointsForPlan(plan: AccountPlan) {
  return referralPointsByPlan[plan];
}

export async function validateReferralCode(code: string, db: DbClient = prisma) {
  const normalizedCode = normalizeReferralCode(code);

  if (normalizedCode.length < 4) {
    return {
      valid: false,
      code: normalizedCode,
      message: INVALID_REFERRAL_CODE_MESSAGE,
      item: null,
    } as const;
  }

  const item = await db.referralCode.findUnique({
    where: { code: normalizedCode },
    select: {
      id: true,
      code: true,
      active: true,
      accountId: true,
      account: {
        select: {
          businessName: true,
        },
      },
    },
  });

  if (!item || !item.active) {
    return {
      valid: false,
      code: normalizedCode,
      message: INVALID_REFERRAL_CODE_MESSAGE,
      item: null,
    } as const;
  }

  return {
    valid: true,
    code: normalizedCode,
    message: null,
    item: {
      id: item.id,
      code: item.code,
      accountId: item.accountId,
      businessName: item.account.businessName,
    },
  } as const;
}

export async function ensureReferralCodeForAccount(accountId: string, db: DbClient = prisma) {
  const existing = await db.referralCode.findUnique({
    where: { accountId },
    select: {
      id: true,
      accountId: true,
      code: true,
      active: true,
      createdAt: true,
    },
  });

  if (existing) {
    return existing;
  }

  const account = await db.cuenta.findUniqueOrThrow({
    where: { id: accountId },
    select: {
      id: true,
      businessName: true,
      slug: true,
    },
  });

  const baseCode = buildReferralCodeBase({
    businessName: account.businessName,
    slug: account.slug,
    accountId: account.id,
  });

  for (let attempt = 0; attempt < 8; attempt += 1) {
    const suffix = attempt === 0 ? '' : `${Math.floor(Math.random() * 900 + 100)}`;
    const code = `${baseCode}${suffix}`.slice(0, 12);

    try {
      return await db.referralCode.create({
        data: {
          accountId: account.id,
          code,
          active: true,
        },
        select: {
          id: true,
          accountId: true,
          code: true,
          active: true,
          createdAt: true,
        },
      });
    } catch (error) {
      if (!isUniqueConstraintError(error)) {
        throw error;
      }
    }
  }

  return await db.referralCode.create({
    data: {
      accountId: account.id,
      code: normalizeReferralCode(account.id).slice(0, 12),
      active: true,
    },
    select: {
      id: true,
      accountId: true,
      code: true,
      active: true,
      createdAt: true,
    },
  });
}

export async function createReferralForNewAccount(referredAccountId: string, referralCode: string, db: DbClient = prisma) {
  const validation = await validateReferralCode(referralCode, db);

  if (!validation.valid || !validation.item) {
    throw new Error(INVALID_REFERRAL_CODE_MESSAGE);
  }

  if (validation.item.accountId === referredAccountId) {
    throw new Error('No podés usar tu propio código de referido.');
  }

  const existing = await db.referral.findUnique({
    where: { referredAccountId },
    select: {
      id: true,
      referralCodeId: true,
      referrerAccountId: true,
      referredAccountId: true,
      status: true,
      initialPlan: true,
      registeredAt: true,
    },
  });

  if (existing) {
    if (existing.referralCodeId === validation.item.id) {
      return existing;
    }

    throw new Error('Esta cuenta ya tiene un referido asociado.');
  }

  const account = await db.cuenta.findUniqueOrThrow({
    where: { id: referredAccountId },
    select: {
      id: true,
      plan: true,
    },
  });

  return db.referral.create({
    data: {
      referralCodeId: validation.item.id,
      referrerAccountId: validation.item.accountId,
      referredAccountId: account.id,
      initialPlan: account.plan,
      status: ReferralStatus.PENDING,
    },
    select: {
      id: true,
      referralCodeId: true,
      referrerAccountId: true,
      referredAccountId: true,
      status: true,
      initialPlan: true,
      registeredAt: true,
    },
  });
}

export async function getAdminReferralAccounts(filters: AdminReferralQuery = {}, db: DbClient = prisma) {
  const referralWhere = buildAdminReferralWhere(filters);
  const accountWhere: Prisma.ReferralCodeWhereInput = {
    ...(filters.referrer
      ? {
          account: {
            businessName: {
              contains: filters.referrer,
              mode: 'insensitive',
            },
          },
        }
      : {}),
    ...(filters.code
      ? {
          code: {
            contains: filters.code,
            mode: 'insensitive',
          },
        }
      : {}),
    ...(Object.keys(referralWhere).length > 0
      ? {
          referrals: {
            some: referralWhere,
          },
        }
      : {}),
  };

  const { page, pageSize, skip } = normalizePagination(filters.page, filters.pageSize, { page: 1, pageSize: 10, maxPageSize: 50 });

  const [total, accounts] = await Promise.all([
    db.referralCode.count({ where: accountWhere }),
    db.referralCode.findMany({
      where: accountWhere,
      skip,
      take: pageSize,
      orderBy: [{ createdAt: 'asc' }],
      select: {
        id: true,
        code: true,
        active: true,
        createdAt: true,
        account: {
          select: {
            id: true,
            businessName: true,
            plan: true,
          },
        },
        referrals: {
          where: referralWhere,
          orderBy: [{ registeredAt: 'desc' }],
          select: {
            id: true,
            status: true,
            initialPlan: true,
            awardedPlan: true,
            referrerAwardedPoints: true,
            referredAwardedPoints: true,
            registeredAt: true,
            activatedAt: true,
            referrerPointsAwardedAt: true,
            referredPointsAwardedAt: true,
            referredAccount: {
              select: {
                id: true,
                businessName: true,
                plan: true,
              },
            },
          },
        },
      },
    }),
  ]);

  const items = accounts.map((item) => {
    const totalReferrals = item.referrals.length;
    const activeReferrals = item.referrals.filter((referral) => referral.status === ReferralStatus.ACTIVE || referral.status === ReferralStatus.POINTS_AWARDED).length;
    const totalPoints = item.referrals.reduce((sum, referral) => sum + referral.referrerAwardedPoints, 0);
    const lastReferral = item.referrals[0] ?? null;

    return {
      referrerAccountId: item.account.id,
      referrerBusinessName: item.account.businessName,
      referrerPlan: item.account.plan,
      code: item.code,
      active: item.active,
      totalReferrals,
      activeReferrals,
      totalPoints,
      lastReferralAt: lastReferral?.registeredAt ?? null,
      status: item.active ? 'ACTIVE' : 'INACTIVE',
      referrals: item.referrals.map((referral) => ({
        id: referral.id,
        status: referral.status,
        initialPlan: referral.initialPlan,
        awardedPlan: referral.awardedPlan,
        referrerAwardedPoints: referral.referrerAwardedPoints,
        referredAwardedPoints: referral.referredAwardedPoints,
        registeredAt: referral.registeredAt,
        activatedAt: referral.activatedAt,
        referrerPointsAwardedAt: referral.referrerPointsAwardedAt,
        referredPointsAwardedAt: referral.referredPointsAwardedAt,
        referredAccountId: referral.referredAccount.id,
        referredBusinessName: referral.referredAccount.businessName,
        referredPlan: referral.referredAccount.plan,
      })),
    };
  });

  return {
    items,
    pagination: {
      page,
      pageSize,
      total,
      totalPages: total === 0 ? 1 : Math.ceil(total / pageSize),
    },
  };
}

export async function getAdminReferralAudit(filters: AdminReferralQuery = {}, db: DbClient = prisma) {
  const where = buildAdminReferralWhere(filters);
  const { page, pageSize, skip } = normalizePagination(filters.page, filters.pageSize, { page: 1, pageSize: 20, maxPageSize: 100 });

  const [total, items] = await Promise.all([
    db.referral.count({ where }),
    db.referral.findMany({
      where,
      skip,
      take: pageSize,
      orderBy: [{ registeredAt: 'desc' }],
      select: {
        id: true,
        status: true,
        initialPlan: true,
        awardedPlan: true,
        referrerAwardedPoints: true,
        referredAwardedPoints: true,
        registeredAt: true,
        activatedAt: true,
        referrerPointsAwardedAt: true,
        referredPointsAwardedAt: true,
        referralCode: {
          select: {
            code: true,
          },
        },
        referrerAccount: {
          select: {
            id: true,
            businessName: true,
            plan: true,
          },
        },
        referredAccount: {
          select: {
            id: true,
            businessName: true,
            plan: true,
          },
        },
      },
    }),
  ]);

  return {
    items: items.map((item) => ({
      id: item.id,
      status: item.status,
      initialPlan: item.initialPlan,
      awardedPlan: item.awardedPlan,
      referrerAwardedPoints: item.referrerAwardedPoints,
      referredAwardedPoints: item.referredAwardedPoints,
      registeredAt: item.registeredAt,
      activatedAt: item.activatedAt,
      referrerPointsAwardedAt: item.referrerPointsAwardedAt,
      referredPointsAwardedAt: item.referredPointsAwardedAt,
      code: item.referralCode.code,
      referrerAccountId: item.referrerAccount.id,
      referrerBusinessName: item.referrerAccount.businessName,
      referrerPlan: item.referrerAccount.plan,
      referredAccountId: item.referredAccount.id,
      referredBusinessName: item.referredAccount.businessName,
      referredPlan: item.referredAccount.plan,
    })),
    pagination: {
      page,
      pageSize,
      total,
      totalPages: total === 0 ? 1 : Math.ceil(total / pageSize),
    },
  };
}
export async function getAdminReferralLedger(filters: AdminLedgerQuery = {}, db: DbClient = prisma) {
  const where = buildAdminLedgerWhere(filters);
  const { page, pageSize, skip } = normalizePagination(filters.page, filters.pageSize, { page: 1, pageSize: 50, maxPageSize: 100 });

  const [total, items] = await Promise.all([
    db.referralPointLedger.count({ where }),
    db.referralPointLedger.findMany({
      where,
      skip,
      take: pageSize,
      orderBy: [{ createdAt: 'desc' }],
      select: {
        id: true,
        type: true,
        points: true,
        description: true,
        createdAt: true,
        account: {
          select: {
            id: true,
            businessName: true,
            plan: true,
          },
        },
        referral: {
          select: {
            id: true,
            status: true,
            referralCode: {
              select: {
                code: true,
              },
            },
            referrerAccount: {
              select: {
                businessName: true,
              },
            },
            referredAccount: {
              select: {
                businessName: true,
              },
            },
          },
        },
      },
    }),
  ]);

  return {
    items: items.map((item) => ({
      id: item.id,
      type: item.type,
      points: item.points,
      description: item.description,
      createdAt: item.createdAt,
      account: item.account,
      referral: item.referral
        ? {
            id: item.referral.id,
            status: item.referral.status,
            code: item.referral.referralCode.code,
            referrerBusinessName: item.referral.referrerAccount.businessName,
            referredBusinessName: item.referral.referredAccount.businessName,
          }
        : null,
    })),
    pagination: {
      page,
      pageSize,
      total,
      totalPages: total === 0 ? 1 : Math.ceil(total / pageSize),
    },
  };
}

async function awardReferralPointsInDb(referredAccountId: string, plan: AccountPlan, tx: DbClient) {
    const referral = await tx.referral.findUnique({
      where: { referredAccountId },
      select: {
        id: true,
        status: true,
        referrerAccountId: true,
        referredAccountId: true,
        activatedAt: true,
        referrerPointsAwardedAt: true,
        referredPointsAwardedAt: true,
        referredAccount: {
          select: {
            businessName: true,
          },
        },
      },
    });

    if (!referral || referral.status === ReferralStatus.CANCELLED || referral.status === ReferralStatus.REJECTED) {
      return {
        referralId: referral?.id ?? null,
        applied: false,
        referrerAwarded: false,
        referredAwarded: false,
        points: 0,
      };
    }

    const points = getReferralPointsForPlan(plan);
    const now = new Date();

    await tx.referral.updateMany({
      where: { id: referral.id, activatedAt: null },
      data: {
        activatedAt: now,
        awardedPlan: plan,
        status: ReferralStatus.ACTIVE,
      },
    });

    const referrerUpdate = await tx.referral.updateMany({
      where: { id: referral.id, referrerPointsAwardedAt: null },
      data: {
        activatedAt: referral.activatedAt ?? now,
        awardedPlan: plan,
        status: ReferralStatus.ACTIVE,
        referrerAwardedPoints: points,
        referrerPointsAwardedAt: now,
      },
    });

    if (referrerUpdate.count === 1) {
      await tx.referralPointLedger.create({
        data: {
          accountId: referral.referrerAccountId,
          referralId: referral.id,
          type: ReferralPointLedgerType.REFERRER_REWARD,
          points,
          description: formatReferralLedgerDescription(ReferralPointLedgerType.REFERRER_REWARD, referral.referredAccount.businessName, points),
        },
      });
    }

    const referredUpdate = await tx.referral.updateMany({
      where: { id: referral.id, referredPointsAwardedAt: null },
      data: {
        activatedAt: referral.activatedAt ?? now,
        awardedPlan: plan,
        status: ReferralStatus.ACTIVE,
        referredAwardedPoints: points,
        referredPointsAwardedAt: now,
      },
    });

    if (referredUpdate.count === 1) {
      await tx.referralPointLedger.create({
        data: {
          accountId: referral.referredAccountId,
          referralId: referral.id,
          type: ReferralPointLedgerType.REFERRED_WELCOME_REWARD,
          points,
          description: formatReferralLedgerDescription(ReferralPointLedgerType.REFERRED_WELCOME_REWARD, referral.referredAccount.businessName, points),
        },
      });
    }

    const updated = await tx.referral.findUniqueOrThrow({
      where: { id: referral.id },
      select: {
        id: true,
        referrerAwardedPoints: true,
        referredAwardedPoints: true,
        referrerPointsAwardedAt: true,
        referredPointsAwardedAt: true,
      },
    });

    const nextStatus = updated.referrerPointsAwardedAt && updated.referredPointsAwardedAt
      ? ReferralStatus.POINTS_AWARDED
      : ReferralStatus.ACTIVE;

    await tx.referral.update({
      where: { id: referral.id },
      data: {
        awardedPlan: plan,
        status: nextStatus,
      },
    });

    return {
      referralId: referral.id,
      applied: referrerUpdate.count === 1 || referredUpdate.count === 1,
      referrerAwarded: referrerUpdate.count === 1,
      referredAwarded: referredUpdate.count === 1,
      points,
      status: nextStatus,
    };
}

export async function awardReferralPointsIfEligible(referredAccountId: string, plan: AccountPlan, db: DbClient = prisma) {
  if ('$transaction' in db) {
    return db.$transaction((tx) => awardReferralPointsInDb(referredAccountId, plan, tx), {
      isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
    });
  }

  return awardReferralPointsInDb(referredAccountId, plan, db);
}

export async function getMyReferralSummary(accountId: string, db: DbClient = prisma) {
  const code = await ensureReferralCodeForAccount(accountId, db);

  const [counts, points, receivedReferral] = await Promise.all([
    db.referral.groupBy({
      by: ['status'],
      where: { referrerAccountId: accountId },
      _count: { _all: true },
    }),
    db.referralPointLedger.aggregate({
      where: { accountId },
      _sum: { points: true },
    }),
    db.referral.findUnique({
      where: { referredAccountId: accountId },
      select: {
        id: true,
        status: true,
        referredAwardedPoints: true,
        referredPointsAwardedAt: true,
        awardedPlan: true,
        registeredAt: true,
        activatedAt: true,
        referralCode: {
          select: {
            code: true,
            account: {
              select: {
                businessName: true,
              },
            },
          },
        },
      },
    }),
  ]);

  const groupedCounts = counts.reduce<Record<string, number>>((accumulator, item) => {
    accumulator[item.status] = item._count._all;
    return accumulator;
  }, {});

  return {
    code: code.code,
    active: code.active,
    invitationPath: buildReferralInvitationPath(code.code),
    metrics: {
      totalRegistered: Object.values(groupedCounts).reduce((sum, current) => sum + current, 0),
      totalActive: (groupedCounts.ACTIVE ?? 0) + (groupedCounts.POINTS_AWARDED ?? 0),
      pendingActivation: groupedCounts.PENDING ?? 0,
      points: points._sum.points ?? 0,
    },
    receivedReferral: receivedReferral
      ? {
          referrerBusinessName: receivedReferral.referralCode.account.businessName,
          code: receivedReferral.referralCode.code,
          status: receivedReferral.status,
          awardedPlan: receivedReferral.awardedPlan,
          registeredAt: receivedReferral.registeredAt,
          activatedAt: receivedReferral.activatedAt,
          awardedPoints: receivedReferral.referredAwardedPoints,
          pointsAwardedAt: receivedReferral.referredPointsAwardedAt,
        }
      : null,
  };
}

export async function getMyReferrals(accountId: string, db: DbClient = prisma) {
  await ensureReferralCodeForAccount(accountId, db);

  const items = await db.referral.findMany({
    where: { referrerAccountId: accountId },
    orderBy: [{ registeredAt: 'desc' }],
    select: {
      id: true,
      status: true,
      initialPlan: true,
      awardedPlan: true,
      referrerAwardedPoints: true,
      referredAwardedPoints: true,
      registeredAt: true,
      activatedAt: true,
      referrerPointsAwardedAt: true,
      referredPointsAwardedAt: true,
      referredAccount: {
        select: {
          id: true,
          businessName: true,
          slug: true,
          createdAt: true,
        },
      },
    },
  });

  return items.map((item) => ({
    id: item.id,
    status: item.status,
    initialPlan: item.initialPlan,
    awardedPlan: item.awardedPlan,
    referrerAwardedPoints: item.referrerAwardedPoints,
    referredAwardedPoints: item.referredAwardedPoints,
    registeredAt: item.registeredAt,
    activatedAt: item.activatedAt,
    referrerPointsAwardedAt: item.referrerPointsAwardedAt,
    referredPointsAwardedAt: item.referredPointsAwardedAt,
    referredAccount: item.referredAccount,
  }));
}

export async function getAdminReferralSummary(db: DbClient = prisma) {
  const [totalReferrers, totalReferredAccounts, pendingReferrals, activeReferrals, awardedReferrals, referrerPoints, referredPoints] = await Promise.all([
    db.referral.groupBy({ by: ['referrerAccountId'] }),
    db.referral.count(),
    db.referral.count({ where: { status: ReferralStatus.PENDING } }),
    db.referral.count({ where: { status: ReferralStatus.ACTIVE } }),
    db.referral.count({ where: { status: ReferralStatus.POINTS_AWARDED } }),
    db.referralPointLedger.aggregate({
      where: { type: ReferralPointLedgerType.REFERRER_REWARD },
      _sum: { points: true },
    }),
    db.referralPointLedger.aggregate({
      where: { type: ReferralPointLedgerType.REFERRED_WELCOME_REWARD },
      _sum: { points: true },
    }),
  ]);

  const totalPointsToReferrers = referrerPoints._sum.points ?? 0;
  const totalPointsToReferred = referredPoints._sum.points ?? 0;

  return {
    totalReferrers: totalReferrers.length,
    totalReferredAccounts,
    pendingReferrals,
    activeReferrals,
    awardedReferrals,
    totalPointsToReferrers,
    totalPointsToReferred,
    totalPoints: totalPointsToReferrers + totalPointsToReferred,
  };
}

export { INVALID_REFERRAL_CODE_MESSAGE };