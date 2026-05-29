import {
  AccountPlan,
  Prisma,
  ReferralPointLedgerType,
  ReferralPromotionType,
  ReferralReferrerType,
  ReferralRewardLedgerStatus,
  ReferralRewardPolicyStatus,
  ReferralRewardTriggerEvent,
  ReferralRewardType,
  ReferralStatus,
} from '@prisma/client';
import { DEFAULT_REFERRAL_FREE_DAYS, buildReferralInvitationPath, normalizeReferralCode } from '@barberos/shared';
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

type ReferralRewardPolicySnapshot = {
  id: string;
  name: string;
  referrerType: ReferralReferrerType;
  triggerEvent: ReferralRewardTriggerEvent;
  rewardType: ReferralRewardType;
  points: number | null;
  creditAmount: number | null;
  currency: string | null;
  freeDays: number | null;
  addonCode: Prisma.JsonValue | null;
  requiresPaidConversion: boolean;
  status: ReferralRewardPolicyStatus;
};

const defaultReferralRewardPolicies: ReferralRewardPolicySnapshot[] = [
  {
    id: 'default-account-created-account',
    name: 'Cuenta creada con referido valido',
    referrerType: 'ACCOUNT',
    triggerEvent: 'ACCOUNT_CREATED',
    rewardType: 'POINTS',
    points: 10,
    creditAmount: null,
    currency: null,
    freeDays: null,
    addonCode: null,
    requiresPaidConversion: false,
    status: 'ACTIVE',
  },
  {
    id: 'default-first-payment-account',
    name: 'Primer pago aprobado de la cuenta referida',
    referrerType: 'ACCOUNT',
    triggerEvent: 'FIRST_PAYMENT_APPROVED',
    rewardType: 'POINTS',
    points: 100,
    creditAmount: null,
    currency: null,
    freeDays: null,
    addonCode: null,
    requiresPaidConversion: true,
    status: 'ACTIVE',
  },
  {
    id: 'default-second-payment-account',
    name: 'Segundo pago aprobado de la cuenta referida',
    referrerType: 'ACCOUNT',
    triggerEvent: 'SECOND_PAYMENT_APPROVED',
    rewardType: 'POINTS',
    points: 50,
    creditAmount: null,
    currency: null,
    freeDays: null,
    addonCode: null,
    requiresPaidConversion: true,
    status: 'PAUSED',
  },
];

const referralStorageModels = ['ReferralCode', 'Referral', 'ReferralPointLedger'] as const;

function normalizeReferralFreeDays(value?: number | null) {
  if (!Number.isFinite(value) || !value || value <= 0) {
    return DEFAULT_REFERRAL_FREE_DAYS;
  }

  return Math.floor(value);
}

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

function pluralizePoints(points: number) {
  return `${points} punto${points === 1 ? '' : 's'}`;
}

function formatReferralRewardReason(event: ReferralRewardTriggerEvent, businessName: string | null, points: number) {
  const targetName = businessName ?? 'cuenta invitada';

  switch (event) {
    case 'ACCOUNT_CREATED':
      return `Cuenta creada con referido valido: ${targetName} (${pluralizePoints(points)}).`;
    case 'FIRST_PAYMENT_APPROVED':
      return `Primer pago aprobado del referido: ${targetName} (${pluralizePoints(points)}).`;
    case 'SECOND_PAYMENT_APPROVED':
      return `Segundo pago aprobado del referido: ${targetName} (${pluralizePoints(points)}).`;
    case 'SUBSCRIPTION_ACTIVE_60_DAYS':
      return `Suscripcion activa durante 60 dias: ${targetName} (${pluralizePoints(points)}).`;
    default:
      return `Recompensa de referido: ${targetName} (${pluralizePoints(points)}).`;
  }
}

function asJsonObject(value: Prisma.JsonValue | null | undefined) {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Prisma.JsonObject : {};
}

async function resolveReferralRewardPolicy(
  triggerEvent: ReferralRewardTriggerEvent,
  referrerType: ReferralReferrerType,
  db: DbClient = prisma,
) {
  const fallback = defaultReferralRewardPolicies.find((item) => item.triggerEvent === triggerEvent && item.referrerType === referrerType) ?? null;

  if (!('referralRewardPolicy' in db)) {
    return fallback;
  }

  try {
    const policy = await db.referralRewardPolicy.findFirst({
      where: {
        triggerEvent,
        referrerType,
        status: 'ACTIVE',
      },
      orderBy: [{ updatedAt: 'desc' }],
    });

    return policy ?? fallback;
  } catch {
    return fallback;
  }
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

function summarizeRewardLedgerEntries(items: Array<{ points: number; status: ReferralRewardLedgerStatus }>) {
  return items.reduce((accumulator, item) => {
    accumulator.total += item.points;

    if (item.status === 'SETTLED') {
      accumulator.settled += item.points;
    } else if (item.status === 'PENDING') {
      accumulator.pending += item.points;
    } else if (item.status === 'CONFIRMED') {
      accumulator.pending += item.points;
      accumulator.confirmed += item.points;
    }

    return accumulator;
  }, {
    total: 0,
    pending: 0,
    confirmed: 0,
    settled: 0,
  });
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
      promotionType: true,
      freeDays: true,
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
      promotionType: item.promotionType,
      freeDays: normalizeReferralFreeDays(item.freeDays),
    },
  } as const;
}

export function resolveReferralTrialDays(validation: {
  valid: boolean;
  item?: { promotionType?: ReferralPromotionType | null; freeDays?: number | null } | null;
}) {
  if (!validation.valid || !validation.item || validation.item.promotionType !== 'FREE_DAYS') {
    return DEFAULT_REFERRAL_FREE_DAYS;
  }

  return normalizeReferralFreeDays(validation.item.freeDays);
}

export async function ensureReferralCodeForAccount(accountId: string, db: DbClient = prisma) {
  const existing = await db.referralCode.findUnique({
    where: { accountId },
    select: {
      id: true,
      accountId: true,
      code: true,
      active: true,
      promotionType: true,
      freeDays: true,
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
          promotionType: 'FREE_DAYS',
          freeDays: DEFAULT_REFERRAL_FREE_DAYS,
        },
        select: {
          id: true,
          accountId: true,
          code: true,
          active: true,
          promotionType: true,
          freeDays: true,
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
      promotionType: 'FREE_DAYS',
      freeDays: DEFAULT_REFERRAL_FREE_DAYS,
    },
    select: {
      id: true,
      accountId: true,
      code: true,
      active: true,
      promotionType: true,
      freeDays: true,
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
        referrerType: true,
        promotionType: true,
        freeDays: true,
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
      referrerType: item.referrerType,
      promotionType: item.promotionType,
      freeDays: normalizeReferralFreeDays(item.freeDays),
      codeCreatedAt: item.createdAt,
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
        code: item.code,
        promotionType: item.promotionType,
        freeDays: normalizeReferralFreeDays(item.freeDays),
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

  const rewardSummaries = await db.referralPointLedger.findMany({
    where: {
      referrerAccountId: {
        in: items.map((item) => item.referrerAccountId),
      },
      type: ReferralPointLedgerType.REFERRER_REWARD,
    },
    select: {
      referrerAccountId: true,
      points: true,
      status: true,
      event: true,
    },
  });

  const rewardByReferrer = rewardSummaries.reduce<Record<string, ReturnType<typeof summarizeRewardLedgerEntries> & { paidConversions: number }>>((accumulator, item) => {
    const key = item.referrerAccountId ?? '';
    if (!key) {
      return accumulator;
    }

    const current = accumulator[key] ?? { total: 0, pending: 0, confirmed: 0, settled: 0, paidConversions: 0 };
    const next = summarizeRewardLedgerEntries([{ points: item.points, status: item.status }]);
    accumulator[key] = {
      total: current.total + next.total,
      pending: current.pending + next.pending,
      confirmed: current.confirmed + next.confirmed,
      settled: current.settled + next.settled,
      paidConversions: current.paidConversions + (item.event === 'FIRST_PAYMENT_APPROVED' || item.event === 'SECOND_PAYMENT_APPROVED' ? 1 : 0),
    };
    return accumulator;
  }, {});

  return {
    items: items.map((item) => {
      const reward = rewardByReferrer[item.referrerAccountId] ?? { total: 0, pending: 0, confirmed: 0, settled: 0, paidConversions: 0 };
      return {
        ...item,
        rewardPointsAccumulated: reward.total,
        rewardPointsPending: reward.pending,
        rewardPointsSettled: reward.settled,
        paidConversions: reward.paidConversions,
        estimatedRewardPoints: reward.pending,
      };
    }),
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
            referrerType: true,
            promotionType: true,
            freeDays: true,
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
      referrerType: item.referralCode.referrerType,
      promotionType: item.referralCode.promotionType,
      freeDays: normalizeReferralFreeDays(item.referralCode.freeDays),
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
        event: true,
        points: true,
        description: true,
        reason: true,
        status: true,
        metadataJson: true,
        confirmedAt: true,
        settledAt: true,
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
      event: item.event,
      points: item.points,
      description: item.description,
      reason: item.reason,
      status: item.status,
      metadata: item.metadataJson,
      confirmedAt: item.confirmedAt,
      settledAt: item.settledAt,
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

async function awardReferralRewardInDb(
  referredAccountId: string,
  input: {
    triggerEvent: ReferralRewardTriggerEvent;
    plan?: AccountPlan;
  },
  tx: DbClient,
) {
  const referral = await tx.referral.findUnique({
    where: { referredAccountId },
    select: {
      id: true,
      status: true,
      referrerAccountId: true,
      referredAccountId: true,
      activatedAt: true,
      referrerAwardedPoints: true,
      referrerPointsAwardedAt: true,
      referralCode: {
        select: {
          id: true,
          code: true,
          active: true,
          referrerType: true,
        },
      },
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
      points: 0,
      status: referral?.status ?? null,
    };
  }

  if (!referral.referralCode.active) {
    return {
      referralId: referral.id,
      applied: false,
      points: 0,
      status: referral.status,
      blockedReason: 'REFERRAL_CODE_INACTIVE',
    };
  }

  const policy = await resolveReferralRewardPolicy(input.triggerEvent, referral.referralCode.referrerType, tx);
  if (!policy || policy.status !== 'ACTIVE' || policy.rewardType !== 'POINTS' || !policy.points || policy.points <= 0) {
    return {
      referralId: referral.id,
      applied: false,
      points: 0,
      status: referral.status,
      blockedReason: 'NO_ACTIVE_POINTS_POLICY',
    };
  }

  const existingReward = await tx.referralPointLedger.findFirst({
    where: {
      referralId: referral.id,
      type: ReferralPointLedgerType.REFERRER_REWARD,
      event: input.triggerEvent,
      status: {
        not: 'CANCELLED',
      },
    },
    select: { id: true },
  });

  if (existingReward) {
    return {
      referralId: referral.id,
      applied: false,
      points: policy.points,
      status: referral.status,
      blockedReason: 'ALREADY_REWARDED',
    };
  }

  const now = new Date();
  const ledgerStatus: ReferralRewardLedgerStatus = policy.requiresPaidConversion && input.triggerEvent === 'ACCOUNT_CREATED'
    ? 'PENDING'
    : 'CONFIRMED';

  await tx.referralPointLedger.create({
    data: {
      accountId: referral.referrerAccountId,
      referrerAccountId: referral.referrerAccountId,
      referralId: referral.id,
      type: ReferralPointLedgerType.REFERRER_REWARD,
      event: input.triggerEvent,
      points: policy.points,
      description: formatReferralRewardReason(input.triggerEvent, referral.referredAccount.businessName, policy.points),
      reason: formatReferralRewardReason(input.triggerEvent, referral.referredAccount.businessName, policy.points),
      status: ledgerStatus,
      metadataJson: {
        rewardPolicyId: policy.id,
        rewardPolicyName: policy.name,
        rewardType: policy.rewardType,
        guestBenefitType: 'FREE_DAYS',
        guestBenefitAppliedSeparately: true,
        referralCode: referral.referralCode.code,
      },
      confirmedAt: ledgerStatus === 'CONFIRMED' ? now : null,
    },
  });

  const nextStatus = input.triggerEvent === 'ACCOUNT_CREATED' ? ReferralStatus.ACTIVE : ReferralStatus.POINTS_AWARDED;
  await tx.referral.update({
    where: { id: referral.id },
    data: {
      awardedPlan: input.plan,
      activatedAt: input.triggerEvent === 'ACCOUNT_CREATED' ? referral.activatedAt : (referral.activatedAt ?? now),
      status: nextStatus,
      referrerAwardedPoints: referral.referrerAwardedPoints + policy.points,
      referrerPointsAwardedAt: now,
    },
  });

  return {
    referralId: referral.id,
    applied: true,
    points: policy.points,
    status: nextStatus,
  };
}

export async function awardReferralRewardForEvent(
  referredAccountId: string,
  triggerEvent: ReferralRewardTriggerEvent,
  options?: { plan?: AccountPlan },
  db: DbClient = prisma,
) {
  if ('$transaction' in db) {
    return db.$transaction((tx) => awardReferralRewardInDb(referredAccountId, { triggerEvent, plan: options?.plan }, tx), {
      isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
    });
  }

  return awardReferralRewardInDb(referredAccountId, { triggerEvent, plan: options?.plan }, db);
}

export async function awardReferralPointsIfEligible(referredAccountId: string, plan: AccountPlan, db: DbClient = prisma) {
  return awardReferralRewardForEvent(referredAccountId, 'FIRST_PAYMENT_APPROVED', { plan }, db);
}

export async function listReferralRewardPolicies(db: DbClient = prisma) {
  if (!('referralRewardPolicy' in db)) {
    return defaultReferralRewardPolicies;
  }

  try {
    const items = await db.referralRewardPolicy.findMany({
      orderBy: [{ referrerType: 'asc' }, { triggerEvent: 'asc' }, { createdAt: 'asc' }],
    });
    return items.length > 0 ? items : defaultReferralRewardPolicies;
  } catch {
    return defaultReferralRewardPolicies;
  }
}

export async function settleReferralRewardLedgerEntry(
  ledgerId: string,
  input: { note?: string; performedByUserId?: string | null },
  db: DbClient = prisma,
) {
  const ledger = await db.referralPointLedger.findUniqueOrThrow({
    where: { id: ledgerId },
    select: {
      id: true,
      status: true,
      metadataJson: true,
      type: true,
    },
  });

  if (ledger.type !== 'REFERRER_REWARD' && ledger.type !== 'ADJUSTMENT') {
    throw new Error('Solo se pueden liquidar recompensas o ajustes del referente.');
  }

  if (ledger.status === 'CANCELLED') {
    throw new Error('No se puede liquidar un movimiento cancelado.');
  }

  if (ledger.status === 'SETTLED') {
    return db.referralPointLedger.findUniqueOrThrow({ where: { id: ledgerId } });
  }

  const metadata = asJsonObject(ledger.metadataJson);
  return db.referralPointLedger.update({
    where: { id: ledgerId },
    data: {
      status: 'SETTLED',
      settledAt: new Date(),
      metadataJson: {
        ...metadata,
        settlementNote: input.note ?? null,
        settledByUserId: input.performedByUserId ?? null,
      },
    },
  });
}

export async function createReferralRewardAdjustment(
  input: {
    accountId: string;
    referralId?: string | null;
    points: number;
    reason: string;
    note?: string;
    performedByUserId?: string | null;
  },
  db: DbClient = prisma,
) {
  const account = await db.cuenta.findUniqueOrThrow({
    where: { id: input.accountId },
    select: { id: true },
  });

  return db.referralPointLedger.create({
    data: {
      accountId: account.id,
      referrerAccountId: account.id,
      referralId: input.referralId ?? null,
      type: 'ADJUSTMENT',
      points: input.points,
      description: input.reason,
      reason: input.reason,
      status: 'CONFIRMED',
      confirmedAt: new Date(),
      metadataJson: {
        note: input.note ?? null,
        performedByUserId: input.performedByUserId ?? null,
      },
    },
  });
}

export async function getMyReferralSummary(accountId: string, db: DbClient = prisma) {
  const code = await ensureReferralCodeForAccount(accountId, db);

  const [counts, rewardLedger, receivedReferral] = await Promise.all([
    db.referral.groupBy({
      by: ['status'],
      where: { referrerAccountId: accountId },
      _count: { _all: true },
    }),
    db.referralPointLedger.findMany({
      where: {
        accountId,
        type: {
          in: ['REFERRER_REWARD', 'ADJUSTMENT', 'REDEEMED', 'REVERSED'],
        },
      },
      select: {
        points: true,
        status: true,
      },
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
            promotionType: true,
            freeDays: true,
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
  const rewardPoints = summarizeRewardLedgerEntries(rewardLedger);

  return {
    code: code.code,
    active: code.active,
    promotionType: code.promotionType,
    freeDays: normalizeReferralFreeDays(code.freeDays),
    createdAt: code.createdAt,
    invitationPath: buildReferralInvitationPath(code.code),
    metrics: {
      totalRegistered: Object.values(groupedCounts).reduce((sum, current) => sum + current, 0),
      totalActive: (groupedCounts.ACTIVE ?? 0) + (groupedCounts.POINTS_AWARDED ?? 0),
      pendingActivation: groupedCounts.PENDING ?? 0,
      points: rewardPoints.total,
      rewardPointsAccumulated: rewardPoints.total,
      rewardPointsPending: rewardPoints.pending,
      rewardPointsSettled: rewardPoints.settled,
    },
    receivedReferral: receivedReferral
      ? {
          referrerBusinessName: receivedReferral.referralCode.account.businessName,
          code: receivedReferral.referralCode.code,
          promotionType: receivedReferral.referralCode.promotionType,
          freeDays: normalizeReferralFreeDays(receivedReferral.referralCode.freeDays),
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
      referralCode: {
        select: {
          code: true,
          promotionType: true,
          freeDays: true,
          active: true,
          createdAt: true,
        },
      },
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
    code: item.referralCode.code,
    promotionType: item.referralCode.promotionType,
    freeDays: normalizeReferralFreeDays(item.referralCode.freeDays),
    codeActive: item.referralCode.active,
    codeCreatedAt: item.referralCode.createdAt,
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
  const [codes, totalReferrers, totalReferredAccounts, pendingReferrals, activeReferrals, awardedReferrals, rewardLedger] = await Promise.all([
    db.referralCode.findMany({
      select: {
        active: true,
        freeDays: true,
      },
    }),
    db.referral.groupBy({ by: ['referrerAccountId'] }),
    db.referral.count(),
    db.referral.count({ where: { status: ReferralStatus.PENDING } }),
    db.referral.count({ where: { status: ReferralStatus.ACTIVE } }),
    db.referral.count({ where: { status: ReferralStatus.POINTS_AWARDED } }),
    db.referralPointLedger.findMany({
      where: { type: ReferralPointLedgerType.REFERRER_REWARD },
      select: {
        points: true,
        status: true,
        event: true,
      },
    }),
  ]);

  const rewardPoints = summarizeRewardLedgerEntries(rewardLedger);
  const activeCodes = codes.filter((item) => item.active).length;
  const maxFreeDays = codes.reduce((max, item) => Math.max(max, normalizeReferralFreeDays(item.freeDays)), DEFAULT_REFERRAL_FREE_DAYS);
  const paidConversions = rewardLedger.filter((item) => item.event === 'FIRST_PAYMENT_APPROVED' || item.event === 'SECOND_PAYMENT_APPROVED').length;

  return {
    totalReferrers: totalReferrers.length,
    totalReferredAccounts,
    pendingReferrals,
    activeReferrals,
    awardedReferrals,
    activeCodes,
    maxFreeDays,
    paidConversions,
    totalPointsToReferrers: rewardPoints.total,
    totalPointsToReferred: 0,
    totalPoints: rewardPoints.total,
    pendingRewardPoints: rewardPoints.pending,
    settledRewardPoints: rewardPoints.settled,
  };
}

export { INVALID_REFERRAL_CODE_MESSAGE };