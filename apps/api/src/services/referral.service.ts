import {
  AccountSubscriptionStatus,
  AccountPlan,
  BenefitCodeScope,
  BenefitCodeStatus,
  Prisma,
  ReferralPointLedgerType,
  ReferralPromotionType,
  ReferralReferrerType,
  ReferralReferrerStatus,
  ReferralRewardLedgerStatus,
  ReferralRewardPolicyStatus,
  ReferralRewardTriggerEvent,
  ReferralRewardType,
  ReferralStatus,
} from '@prisma/client';
import { DEFAULT_REFERRAL_FREE_DAYS, buildReferralInvitationPath, normalizeReferralCode } from '@barberos/shared';
import { prisma } from '../lib/prisma';
import { sendMail } from '../lib/mail';
import { maskEmail } from '../lib/two-factor';
import { emitReferralAccountConvertedNotification } from './notifications';
import { getEffectiveBenefitCodeStatus, isBenefitCodeApplicableNow } from './benefit-codes.service';

type DbClient = Prisma.TransactionClient | typeof prisma;

type AdminReferralQuery = {
  referrer?: string;
  referrerId?: string;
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
  referrerId?: string;
  code?: string;
};

const INVALID_REFERRAL_CODE_MESSAGE = 'No encontramos ese código de referido. Revisalo o continuá sin código.';
const DUPLICATE_REFERRAL_CODE_MESSAGE = 'Ese código de referido ya está en uso. Probá con otro distinto.';

const referralPointsByPlan: Record<AccountPlan, number> = {
  INITIAL: 1,
  PROFESSIONAL: 2,
  MULTI_BRANCH: 3,
};

function maskPhone(value?: string | null) {
  const normalized = value?.replace(/\D+/g, '') ?? '';
  if (!normalized) {
    return null;
  }

  if (normalized.length <= 4) {
    return `***${normalized.slice(-2)}`;
  }

  return `${normalized.slice(0, 3)}***${normalized.slice(-2)}`;
}

function formatAccountPlanName(plan: AccountPlan | null | undefined, fallback?: string | null) {
  if (fallback?.trim()) {
    return fallback.trim();
  }

  switch (plan) {
    case 'INITIAL':
      return 'Plan Inicial';
    case 'MULTI_BRANCH':
      return 'Plan Multi Branch';
    case 'PROFESSIONAL':
    default:
      return 'Plan Professional';
  }
}

function formatBillingCycle(input: { recurringInterval?: number | null; recurringIntervalUnit?: string | null; provider?: string | null }) {
  if (input.recurringInterval && input.recurringIntervalUnit) {
    return `${input.recurringInterval}_${String(input.recurringIntervalUnit).toLowerCase()}`;
  }

  return input.provider === 'MANUAL' ? 'manual' : 'monthly';
}

function formatPersonName(input: { nombre?: string | null; apellido?: string | null }) {
  return [input.nombre, input.apellido].filter((item) => typeof item === 'string' && item.trim().length > 0).join(' ').trim();
}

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

function resolvePublicReferralOrigin() {
  const configuredOrigin = process.env.PUBLIC_MARKETING_ORIGIN?.trim().replace(/\/+$/, '');
  if (configuredOrigin) {
    return configuredOrigin;
  }

  return process.env.NODE_ENV === 'test' ? 'http://localhost:5175' : 'https://barberos.fashion';
}

function buildPublicReferralPath(referralCode?: string | null) {
  const normalizedCode = normalizeReferralCode(referralCode ?? '');
  return normalizedCode ? `/r/${normalizedCode}` : '/';
}

function buildPublicReferralWidgetPath(referralCode?: string | null) {
  const normalizedCode = normalizeReferralCode(referralCode ?? '');
  return normalizedCode ? `/widgets/referral?code=${encodeURIComponent(normalizedCode)}` : '/widgets/referral';
}

function buildReferralPublicAssets(referralCode?: string | null) {
  const normalizedCode = normalizeReferralCode(referralCode ?? '');
  const origin = resolvePublicReferralOrigin();
  const publicPath = buildPublicReferralPath(normalizedCode);
  const widgetPath = buildPublicReferralWidgetPath(normalizedCode);

  return {
    publicPath,
    publicLink: `${origin}${publicPath}`,
    widgetPath,
    widgetLink: `${origin}${widgetPath}`,
    qrSvgUrl: normalizedCode ? `${origin}/api/referrals/codes/${encodeURIComponent(normalizedCode)}/qr.svg` : null,
    qrPngUrl: normalizedCode ? `${origin}/api/referrals/codes/${encodeURIComponent(normalizedCode)}/qr.png` : null,
    widgetSnippet: normalizedCode
      ? `<iframe\n  src="${origin}/widgets/referral?code=${normalizedCode}"\n  width="100%"\n  height="220"\n  style="border:0;border-radius:12px"\n  loading="lazy"></iframe>`
      : '',
  };
}

function resolveReferrerDisplayName(input: {
  displayName?: string | null;
  publicName?: string | null;
  accountBusinessName?: string | null;
}) {
  return input.displayName?.trim()
    || input.publicName?.trim()
    || input.accountBusinessName?.trim()
    || 'Referente';
}

function resolveReferrerPublicName(input: {
  publicName?: string | null;
  displayName?: string | null;
  accountBusinessName?: string | null;
}) {
  return input.publicName?.trim()
    || input.displayName?.trim()
    || input.accountBusinessName?.trim()
    || 'Barberos.Fashion';
}

function escapeHtml(value: string) {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function buildReferralShareText(input: { publicName: string; code: string; benefitSummary: string; publicLink: string }) {
  return [
    `${input.publicName} te invita a probar Barberos.Fashion.`,
    `Código: ${input.code}`,
    input.benefitSummary,
    `Link: ${input.publicLink}`,
  ].join('\n');
}

function serializeReferralDefaultBenefitCode(code: {
  id: string;
  code: string;
  scope: BenefitCodeScope;
  status: BenefitCodeStatus;
  maxUses: number | null;
  usedCount: number;
  startsAt: Date | null;
  expiresAt: Date | null;
  reason: string | null;
  createdAt: Date;
  updatedAt: Date;
  template: {
    id: string;
    code: string;
    name: string;
    description: string | null;
    active: boolean;
    accessStatus: AccountSubscriptionStatus;
    effectivePlan: AccountPlan | null;
    defaultDurationDays: number | null;
  };
}, now = new Date()) {
  const remainingUses = code.maxUses === null ? null : Math.max(code.maxUses - code.usedCount, 0);

  return {
    id: code.id,
    code: code.code,
    scope: code.scope,
    status: getEffectiveBenefitCodeStatus({
      status: code.status,
      startsAt: code.startsAt,
      expiresAt: code.expiresAt,
    }, now),
    storedStatus: code.status,
    maxUses: code.maxUses,
    usedCount: code.usedCount,
    remainingUses,
    startsAt: code.startsAt?.toISOString() ?? null,
    expiresAt: code.expiresAt?.toISOString() ?? null,
    reason: code.reason,
    isApplicableNow: code.template.active
      && isBenefitCodeApplicableNow({
        status: code.status,
        startsAt: code.startsAt,
        expiresAt: code.expiresAt,
      }, now)
      && (remainingUses === null || remainingUses > 0),
    template: {
      id: code.template.id,
      code: code.template.code,
      name: code.template.name,
      description: code.template.description,
      active: code.template.active,
      accessStatus: code.template.accessStatus,
      effectivePlan: code.template.effectivePlan,
      defaultDurationDays: code.template.defaultDurationDays,
    },
    createdAt: code.createdAt.toISOString(),
    updatedAt: code.updatedAt.toISOString(),
  };
}

function serializeAssignedBenefitCode(code: {
  id: string;
  code: string;
  scope: BenefitCodeScope;
  status: BenefitCodeStatus;
  maxUses: number | null;
  usedCount: number;
  startsAt: Date | null;
  expiresAt: Date | null;
  reason: string | null;
  createdAt: Date;
  updatedAt: Date;
  template: {
    id: string;
    code: string;
    name: string;
    description: string | null;
    accessStatus: AccountSubscriptionStatus;
    effectivePlan: AccountPlan | null;
    defaultDurationDays: number | null;
  };
}, now = new Date()) {
  const remainingUses = code.maxUses === null ? null : Math.max(code.maxUses - code.usedCount, 0);

  return {
    id: code.id,
    code: code.code,
    scope: code.scope,
    status: getEffectiveBenefitCodeStatus({
      status: code.status,
      startsAt: code.startsAt,
      expiresAt: code.expiresAt,
    }, now),
    storedStatus: code.status,
    maxUses: code.maxUses,
    usedCount: code.usedCount,
    remainingUses,
    startsAt: code.startsAt?.toISOString() ?? null,
    expiresAt: code.expiresAt?.toISOString() ?? null,
    reason: code.reason,
    isApplicableNow: isBenefitCodeApplicableNow({
      status: code.status,
      startsAt: code.startsAt,
      expiresAt: code.expiresAt,
    }, now),
    template: {
      id: code.template.id,
      code: code.template.code,
      name: code.template.name,
      description: code.template.description,
      accessStatus: code.template.accessStatus,
      effectivePlan: code.template.effectivePlan,
      defaultDurationDays: code.template.defaultDurationDays,
    },
    createdAt: code.createdAt.toISOString(),
    updatedAt: code.updatedAt.toISOString(),
  };
}

function normalizeReferralFreeDays(value?: number | null) {
  if (!Number.isFinite(value) || !value || value <= 0) {
    return DEFAULT_REFERRAL_FREE_DAYS;
  }

  return Math.floor(value);
}

type SerializedReferralDefaultBenefitCode = ReturnType<typeof serializeReferralDefaultBenefitCode>;

function hasUsableReferralDefaultBenefitCode(defaultBenefitCode?: SerializedReferralDefaultBenefitCode | null) {
  return Boolean(defaultBenefitCode?.isApplicableNow && (defaultBenefitCode.remainingUses === null || defaultBenefitCode.remainingUses > 0));
}

function buildReferralBenefitSummary(input: {
  freeDays: number;
  defaultBenefitCode?: SerializedReferralDefaultBenefitCode | null;
}) {
  if (hasUsableReferralDefaultBenefitCode(input.defaultBenefitCode)) {
    const durationLabel = input.defaultBenefitCode?.template.defaultDurationDays
      ? ` por ${input.defaultBenefitCode.template.defaultDurationDays} días`
      : '';

    return `Beneficio para invitados: ${input.defaultBenefitCode?.template.name ?? input.defaultBenefitCode?.code ?? 'beneficio comercial'}${durationLabel}.`;
  }

  return `Beneficio para invitados: ${input.freeDays} días gratis.`;
}

export function buildReferralValidationMessage(input: {
  freeDays: number;
  defaultBenefitCode?: SerializedReferralDefaultBenefitCode | null;
}) {
  if (hasUsableReferralDefaultBenefitCode(input.defaultBenefitCode)) {
    return `Codigo valido. Este referido aplica ${buildReferralBenefitSummary(input).replace(/^Beneficio para invitados: /, '').replace(/\.$/, '')}.`;
  }

  return `Codigo valido. Este referido otorga ${input.freeDays} dias gratis. Siempre se aplica el mayor beneficio entre el trial base y el codigo.`;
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

function buildReferralCodeBaseFromLabel(input: { label?: string | null; accountId?: string | null; fallbackId?: string | null }) {
  const candidates = [
    normalizeReferralCode(input.label ?? ''),
    normalizeReferralCode(input.accountId ?? ''),
    normalizeReferralCode(input.fallbackId ?? ''),
  ].filter((value) => value.length > 0);

  return (candidates[0] ?? 'BARBER').slice(0, 10) || 'BARBER';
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

async function ensureReferralReferrerForAccount(accountId: string, db: DbClient = prisma) {
  const existing = await db.referralReferrer.findUnique({
    where: { accountId },
    select: {
      id: true,
      type: true,
      status: true,
      accountId: true,
      displayName: true,
      publicName: true,
      email: true,
      phone: true,
      notes: true,
      createdAt: true,
      updatedAt: true,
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
      phone: true,
      owner: {
        select: {
          email: true,
        },
      },
    },
  });

  return db.referralReferrer.create({
    data: {
      type: 'ACCOUNT',
      accountId: account.id,
      displayName: account.businessName,
      publicName: account.businessName,
      email: account.owner.email,
      phone: account.phone,
      status: 'ACTIVE',
    },
    select: {
      id: true,
      type: true,
      status: true,
      accountId: true,
      displayName: true,
      publicName: true,
      email: true,
      phone: true,
      notes: true,
      createdAt: true,
      updatedAt: true,
    },
  });
}

async function createReferralCodeForReferrer(input: {
  referrerId: string;
  freeDays?: number | null;
  suggestedCode?: string | null;
  strictSuggestedCode?: boolean;
}, db: DbClient = prisma) {
  const referrer = await db.referralReferrer.findUniqueOrThrow({
    where: { id: input.referrerId },
    select: {
      id: true,
      type: true,
      accountId: true,
      displayName: true,
      publicName: true,
      account: {
        select: {
          slug: true,
          businessName: true,
        },
      },
    },
  });

  const createCode = async (code: string) => db.referralCode.create({
    data: {
      referrerId: referrer.id,
      accountId: referrer.accountId,
      code,
      active: true,
      referrerType: referrer.type,
      promotionType: 'FREE_DAYS',
      freeDays: normalizeReferralFreeDays(input.freeDays),
    },
    select: {
      id: true,
      referrerId: true,
      accountId: true,
      code: true,
      active: true,
      referrerType: true,
      promotionType: true,
      freeDays: true,
      createdAt: true,
    },
  });

  const normalizedSuggestedCode = normalizeReferralCode(input.suggestedCode ?? '');
  if (normalizedSuggestedCode) {
    try {
      return await createCode(normalizedSuggestedCode.slice(0, 12));
    } catch (error) {
      if (!isUniqueConstraintError(error) || !input.strictSuggestedCode) {
        throw error;
      }

      const duplicateError = new Error(DUPLICATE_REFERRAL_CODE_MESSAGE);
      duplicateError.name = 'DUPLICATE_REFERRAL_CODE';
      throw duplicateError;
    }
  }

  const baseCode = referrer.account
    ? buildReferralCodeBase({
        businessName: referrer.account.businessName,
        slug: referrer.account.slug,
        accountId: referrer.accountId ?? referrer.id,
      })
    : buildReferralCodeBaseFromLabel({
        label: referrer.publicName ?? referrer.displayName,
        fallbackId: referrer.id,
      });

  for (let attempt = 0; attempt < 8; attempt += 1) {
    const suffix = attempt === 0 ? '' : `${Math.floor(Math.random() * 900 + 100)}`;
    const code = `${baseCode}${suffix}`.slice(0, 12);

    try {
      return await createCode(code);
    } catch (error) {
      if (!isUniqueConstraintError(error)) {
        throw error;
      }
    }
  }

  return createCode(normalizeReferralCode(referrer.id).slice(0, 12));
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
      referrer: {
        OR: [
          {
            displayName: {
              contains: filters.referrer,
              mode: 'insensitive',
            },
          },
          {
            publicName: {
              contains: filters.referrer,
              mode: 'insensitive',
            },
          },
          {
            email: {
              contains: filters.referrer,
              mode: 'insensitive',
            },
          },
          {
            account: {
              businessName: {
                contains: filters.referrer,
                mode: 'insensitive',
              },
            },
          },
        ],
      },
    });
  }

  if (filters.referrerId) {
    and.push({
      referrerId: filters.referrerId,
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

  if (filters.referrerId) {
    and.push({ referrerId: filters.referrerId });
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
      referrerId: true,
      promotionType: true,
      freeDays: true,
      defaultBenefitCode: {
        select: {
          id: true,
          code: true,
          scope: true,
          status: true,
          maxUses: true,
          usedCount: true,
          startsAt: true,
          expiresAt: true,
          reason: true,
          createdAt: true,
          updatedAt: true,
          template: {
            select: {
              id: true,
              code: true,
              name: true,
              description: true,
              active: true,
              accessStatus: true,
              effectivePlan: true,
              defaultDurationDays: true,
            },
          },
        },
      },
      accountId: true,
      referrerType: true,
      referrer: {
        select: {
          id: true,
          type: true,
          status: true,
          accountId: true,
          displayName: true,
          publicName: true,
          email: true,
          phone: true,
          account: {
            select: {
              businessName: true,
            },
          },
        },
      },
    },
  });

  if (!item || !item.active || item.referrer.status !== 'ACTIVE') {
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
      referrerId: item.referrerId,
      accountId: item.referrer.accountId,
      referrerType: item.referrer.type,
      businessName: item.referrer.account?.businessName ?? item.referrer.displayName,
      displayName: resolveReferrerDisplayName({
        displayName: item.referrer.displayName,
        publicName: item.referrer.publicName,
        accountBusinessName: item.referrer.account?.businessName,
      }),
      publicName: resolveReferrerPublicName({
        publicName: item.referrer.publicName,
        displayName: item.referrer.displayName,
        accountBusinessName: item.referrer.account?.businessName,
      }),
      promotionType: item.promotionType,
      freeDays: normalizeReferralFreeDays(item.freeDays),
      defaultBenefitCode: item.defaultBenefitCode ? serializeReferralDefaultBenefitCode(item.defaultBenefitCode) : null,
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
  const referrer = await ensureReferralReferrerForAccount(accountId, db);
  const existing = await db.referralCode.findFirst({
    where: {
      referrerId: referrer.id,
      active: true,
    },
    orderBy: [{ createdAt: 'asc' }],
    select: {
      id: true,
      referrerId: true,
      accountId: true,
      code: true,
      active: true,
      referrerType: true,
      promotionType: true,
      freeDays: true,
      createdAt: true,
    },
  });

  if (existing) {
    return existing;
  }

  return createReferralCodeForReferrer({ referrerId: referrer.id }, db);
}

export async function createReferralForNewAccount(referredAccountId: string, referralCode: string, db: DbClient = prisma) {
  const validation = await validateReferralCode(referralCode, db);

  if (!validation.valid || !validation.item) {
    throw new Error(INVALID_REFERRAL_CODE_MESSAGE);
  }

  if (validation.item.accountId && validation.item.accountId === referredAccountId) {
    throw new Error('No podés usar tu propio código de referido.');
  }

  const existing = await db.referral.findUnique({
    where: { referredAccountId },
    select: {
      id: true,
      referralCodeId: true,
      referrerId: true,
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
      referrerId: validation.item.referrerId,
      referrerAccountId: validation.item.accountId ?? null,
      referredAccountId: account.id,
      initialPlan: account.plan,
      status: ReferralStatus.PENDING,
    },
    select: {
      id: true,
      referralCodeId: true,
      referrerId: true,
      referrerAccountId: true,
      referredAccountId: true,
      status: true,
      initialPlan: true,
      registeredAt: true,
    },
  });
}

export async function getAdminReferralAccounts(filters: AdminReferralQuery = {}, db: DbClient = prisma) {
  const referralWhere = buildAdminReferralWhere({
    ...filters,
    referrer: undefined,
    referrerId: undefined,
    code: undefined,
  });
  const where: Prisma.ReferralReferrerWhereInput = {
    ...(filters.referrer
      ? {
          OR: [
            { displayName: { contains: filters.referrer, mode: 'insensitive' } },
            { publicName: { contains: filters.referrer, mode: 'insensitive' } },
            { email: { contains: filters.referrer, mode: 'insensitive' } },
            { account: { businessName: { contains: filters.referrer, mode: 'insensitive' } } },
          ],
        }
      : {}),
    ...(filters.referrerId ? { id: filters.referrerId } : {}),
    ...(filters.code
      ? {
          codes: {
            some: {
              code: {
                contains: filters.code,
                mode: 'insensitive',
              },
            },
          },
        }
      : {}),
    ...(Object.keys(referralWhere).length > 0 ? { referrals: { some: referralWhere } } : {}),
  };

  const { page, pageSize, skip } = normalizePagination(filters.page, filters.pageSize, { page: 1, pageSize: 10, maxPageSize: 50 });

  const [total, referrers] = await Promise.all([
    db.referralReferrer.count({ where }),
    db.referralReferrer.findMany({
      where,
      skip,
      take: pageSize,
      orderBy: [{ createdAt: 'asc' }],
      select: {
        id: true,
        type: true,
        status: true,
        displayName: true,
        publicName: true,
        email: true,
        phone: true,
        notes: true,
        createdAt: true,
        updatedAt: true,
        account: {
          select: {
            id: true,
            businessName: true,
            plan: true,
          },
        },
        codes: {
          orderBy: [{ active: 'desc' }, { createdAt: 'desc' }],
          select: {
            id: true,
            code: true,
            active: true,
            promotionType: true,
            freeDays: true,
            defaultBenefitCodeId: true,
            defaultBenefitCode: {
              select: {
                id: true,
                code: true,
                scope: true,
                status: true,
                maxUses: true,
                usedCount: true,
                startsAt: true,
                expiresAt: true,
                reason: true,
                createdAt: true,
                updatedAt: true,
                template: {
                  select: {
                    id: true,
                    code: true,
                    name: true,
                    description: true,
                    active: true,
                    accessStatus: true,
                    effectivePlan: true,
                    defaultDurationDays: true,
                  },
                },
              },
            },
            createdAt: true,
          },
        },
        assignedBenefitCodes: {
          orderBy: [{ createdAt: 'desc' }],
          select: {
            id: true,
            code: true,
            scope: true,
            status: true,
            maxUses: true,
            usedCount: true,
            startsAt: true,
            expiresAt: true,
            reason: true,
            createdAt: true,
            updatedAt: true,
            template: {
              select: {
                id: true,
                code: true,
                name: true,
                description: true,
                active: true,
                accessStatus: true,
                effectivePlan: true,
                defaultDurationDays: true,
              },
            },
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
        rewardLedger: {
          where: {
            type: {
              in: ['REFERRER_REWARD', 'ADJUSTMENT', 'REDEEMED', 'REVERSED'],
            },
          },
          select: {
            points: true,
            status: true,
            event: true,
          },
        },
      },
    }),
  ]);

  const items = referrers.map((item) => {
    const primaryCode = item.codes.find((entry) => entry.active) ?? item.codes[0] ?? null;
    const defaultBenefitCode = primaryCode?.defaultBenefitCode ? serializeReferralDefaultBenefitCode(primaryCode.defaultBenefitCode) : null;
    const totalReferrals = item.referrals.length;
    const activeReferrals = item.referrals.filter((referral) => referral.status === ReferralStatus.ACTIVE || referral.status === ReferralStatus.POINTS_AWARDED).length;
    const lastReferral = item.referrals[0] ?? null;
    const rewardSummary = summarizeRewardLedgerEntries(item.rewardLedger);
    const paidConversions = item.rewardLedger.filter((entry) => entry.event === 'FIRST_PAYMENT_APPROVED' || entry.event === 'SECOND_PAYMENT_APPROVED').length;
    const publicAssets = buildReferralPublicAssets(primaryCode?.code ?? null);
    const displayName = resolveReferrerDisplayName({
      displayName: item.displayName,
      publicName: item.publicName,
      accountBusinessName: item.account?.businessName,
    });
    const publicName = resolveReferrerPublicName({
      publicName: item.publicName,
      displayName: item.displayName,
      accountBusinessName: item.account?.businessName,
    });

    return {
      referrerId: item.id,
      referrerAccountId: item.account?.id ?? null,
      referrerBusinessName: displayName,
      referrerDisplayName: displayName,
      referrerPublicName: publicName,
      referrerPlan: item.account?.plan ?? null,
      email: item.email,
      phone: item.phone,
      notes: item.notes,
      code: primaryCode?.code ?? null,
      codeId: primaryCode?.id ?? null,
      active: item.status === 'ACTIVE' && Boolean(primaryCode?.active),
      referrerType: item.type,
      promotionType: primaryCode?.promotionType ?? 'FREE_DAYS',
      freeDays: normalizeReferralFreeDays(primaryCode?.freeDays),
      defaultBenefitCodeId: primaryCode?.defaultBenefitCodeId ?? null,
      defaultBenefitCode,
      codeCreatedAt: primaryCode?.createdAt ?? item.createdAt,
      totalReferrals,
      activeReferrals,
      totalPoints: rewardSummary.total,
      lastReferralAt: lastReferral?.registeredAt ?? null,
      status: item.status,
      publicLink: publicAssets.publicLink,
      publicPath: publicAssets.publicPath,
      widgetLink: publicAssets.widgetLink,
      widgetSnippet: publicAssets.widgetSnippet,
      qrSvgUrl: publicAssets.qrSvgUrl,
      qrPngUrl: publicAssets.qrPngUrl,
      assignedBenefitCodes: item.assignedBenefitCodes.map((entry) => ({
        ...serializeAssignedBenefitCode(entry),
        isDefault: entry.id === primaryCode?.defaultBenefitCodeId,
      })),
      assignedBenefitCodesCount: item.assignedBenefitCodes.length,
      shareText: primaryCode
        ? buildReferralShareText({
            publicName,
            code: primaryCode.code,
            benefitSummary: buildReferralBenefitSummary({
              freeDays: normalizeReferralFreeDays(primaryCode.freeDays),
              defaultBenefitCode,
            }),
            publicLink: publicAssets.publicLink,
          })
        : '',
      referrals: item.referrals.map((referral) => ({
        id: referral.id,
        status: referral.status,
        initialPlan: referral.initialPlan,
        awardedPlan: referral.awardedPlan,
        code: primaryCode?.code ?? '',
        promotionType: primaryCode?.promotionType ?? 'FREE_DAYS',
        freeDays: normalizeReferralFreeDays(primaryCode?.freeDays),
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
      rewardPointsAccumulated: rewardSummary.total,
      rewardPointsPending: rewardSummary.pending,
      rewardPointsSettled: rewardSummary.settled,
      paidConversions,
      estimatedRewardPoints: rewardSummary.pending,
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
            referrerType: true,
            promotionType: true,
            freeDays: true,
          },
        },
        referrer: {
          select: {
            id: true,
            displayName: true,
            publicName: true,
            email: true,
            account: {
              select: {
                id: true,
                businessName: true,
                plan: true,
              },
            },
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
      referrerId: item.referrer.id,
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
      referrerAccountId: item.referrerAccount?.id ?? item.referrer.account?.id ?? null,
      referrerBusinessName: resolveReferrerDisplayName({
        displayName: item.referrer.displayName,
        publicName: item.referrer.publicName,
        accountBusinessName: item.referrer.account?.businessName ?? item.referrerAccount?.businessName,
      }),
      referrerPlan: item.referrerAccount?.plan ?? item.referrer.account?.plan ?? null,
      referrerEmail: item.referrer.email,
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
        referrer: {
          select: {
            id: true,
            type: true,
            displayName: true,
            publicName: true,
            email: true,
            account: {
              select: {
                id: true,
                businessName: true,
                plan: true,
              },
            },
          },
        },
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
            referrer: {
              select: {
                displayName: true,
                publicName: true,
                account: {
                  select: {
                    businessName: true,
                  },
                },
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
      referrer: item.referrer
        ? {
            id: item.referrer.id,
            type: item.referrer.type,
            displayName: resolveReferrerDisplayName({
              displayName: item.referrer.displayName,
              publicName: item.referrer.publicName,
              accountBusinessName: item.referrer.account?.businessName,
            }),
            email: item.referrer.email,
            accountId: item.referrer.account?.id ?? null,
            accountPlan: item.referrer.account?.plan ?? null,
          }
        : null,
      account: item.account,
      referral: item.referral
        ? {
            id: item.referral.id,
            status: item.referral.status,
            code: item.referral.referralCode.code,
            referrerBusinessName: resolveReferrerDisplayName({
              displayName: item.referral.referrer.displayName,
              publicName: item.referral.referrer.publicName,
              accountBusinessName: item.referral.referrer.account?.businessName ?? item.referral.referrerAccount?.businessName,
            }),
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
      referrerId: true,
      status: true,
      referrerAccountId: true,
      referredAccountId: true,
      activatedAt: true,
      referrerAwardedPoints: true,
      referrerPointsAwardedAt: true,
      referrer: {
        select: {
          id: true,
          status: true,
          type: true,
          displayName: true,
          publicName: true,
        },
      },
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
          id: true,
          businessName: true,
          plan: true,
          countryCode: true,
          phone: true,
          owner: {
            select: {
              nombre: true,
              apellido: true,
              email: true,
            },
          },
          subscription: {
            select: {
              status: true,
              provider: true,
              recurringInterval: true,
              recurringIntervalUnit: true,
              recurringCurrency: true,
              planCatalog: {
                select: {
                  name: true,
                },
              },
            },
          },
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

  if (referral.referrer.status !== 'ACTIVE') {
    return {
      referralId: referral.id,
      applied: false,
      points: 0,
      status: referral.status,
      blockedReason: 'REFERRER_INACTIVE',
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
      accountId: referral.referrerAccountId ?? null,
      referrerId: referral.referrerId,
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

  if (input.triggerEvent === 'FIRST_PAYMENT_APPROVED') {
    await emitReferralAccountConvertedNotification(tx, {
      referralId: referral.id,
      referralCode: referral.referralCode.code,
      referrerId: referral.referrer.id,
      referrerName: referral.referrer.publicName ?? referral.referrer.displayName ?? referral.referredAccount.businessName,
      referrerType: referral.referrer.type,
      referredAccountId: referral.referredAccount.id,
      referredAccountName: referral.referredAccount.businessName,
      referredOwnerName: formatPersonName(referral.referredAccount.owner),
      referredOwnerEmailMasked: maskEmail(referral.referredAccount.owner.email),
      referredOwnerPhoneMasked: maskPhone(referral.referredAccount.phone),
      plan: referral.referredAccount.plan,
      planName: formatAccountPlanName(referral.referredAccount.plan, referral.referredAccount.subscription?.planCatalog?.name),
      billingCycle: formatBillingCycle({
        recurringInterval: referral.referredAccount.subscription?.recurringInterval,
        recurringIntervalUnit: referral.referredAccount.subscription?.recurringIntervalUnit,
        provider: referral.referredAccount.subscription?.provider,
      }),
      countryCode: referral.referredAccount.countryCode,
      currency: referral.referredAccount.subscription?.recurringCurrency ?? null,
      subscriptionStatus: referral.referredAccount.subscription?.status ?? null,
      provider: referral.referredAccount.subscription?.provider ?? null,
      rewardEvent: input.triggerEvent,
      awardedPoints: policy.points,
      convertedAt: now.toISOString(),
    });
  }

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
  input: {
    note?: string;
    method?: string | null;
    equivalentAmount?: number | null;
    performedByUserId?: string | null;
  },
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
        settlementMethod: input.method ?? null,
        settlementEquivalentAmount: typeof input.equivalentAmount === 'number' && Number.isFinite(input.equivalentAmount)
          ? input.equivalentAmount
          : null,
        settledByUserId: input.performedByUserId ?? null,
      },
    },
  });
}

export async function createReferralRewardAdjustment(
  input: {
    referrerId?: string | null;
    accountId?: string | null;
    referralId?: string | null;
    points: number;
    reason: string;
    note?: string;
    performedByUserId?: string | null;
  },
  db: DbClient = prisma,
) {
  const referrer = input.referrerId
    ? await db.referralReferrer.findUniqueOrThrow({
        where: { id: input.referrerId },
        select: { id: true, accountId: true },
      })
    : input.accountId
      ? await db.referralReferrer.findUniqueOrThrow({
          where: { accountId: input.accountId },
          select: { id: true, accountId: true },
        })
      : null;

  if (!referrer) {
    throw new Error('Hace falta indicar un referente para registrar el ajuste manual.');
  }

  const referralId = typeof input.referralId === 'string' && input.referralId.trim() ? input.referralId.trim() : null;

  return db.referralPointLedger.create({
    data: {
      accountId: referrer.accountId ?? null,
      referrerId: referrer.id,
      referrerAccountId: referrer.accountId ?? null,
      referralId,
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
  const referrer = await ensureReferralReferrerForAccount(accountId, db);
  const code = await ensureReferralCodeForAccount(accountId, db);

  const [counts, rewardLedger, receivedReferral, assignedBenefitCodes] = await Promise.all([
    db.referral.groupBy({
      by: ['status'],
      where: { referrerId: referrer.id },
      _count: { _all: true },
    }),
    db.referralPointLedger.findMany({
      where: {
        referrerId: referrer.id,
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
            referrer: {
              select: {
                displayName: true,
                publicName: true,
                account: {
                  select: {
                    businessName: true,
                  },
                },
              },
            },
          },
        },
      },
    }),
    db.benefitCode.findMany({
      where: { assignedReferrerId: referrer.id },
      orderBy: [{ createdAt: 'desc' }],
      select: {
        id: true,
        code: true,
        scope: true,
        status: true,
        maxUses: true,
        usedCount: true,
        startsAt: true,
        expiresAt: true,
        reason: true,
        createdAt: true,
        updatedAt: true,
        template: {
          select: {
            id: true,
            code: true,
            name: true,
            description: true,
            accessStatus: true,
            effectivePlan: true,
            defaultDurationDays: true,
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
          referrerBusinessName: resolveReferrerDisplayName({
            displayName: receivedReferral.referralCode.referrer.displayName,
            publicName: receivedReferral.referralCode.referrer.publicName,
            accountBusinessName: receivedReferral.referralCode.referrer.account?.businessName,
          }),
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
    assignedBenefitCodes: assignedBenefitCodes.map((entry) => serializeAssignedBenefitCode(entry)),
  };
}

export async function getMyReferralBenefitCodes(accountId: string, db: DbClient = prisma) {
  const referrer = await ensureReferralReferrerForAccount(accountId, db);
  const ownReferralCode = await ensureReferralCodeForAccount(accountId, db);
  const items = await db.benefitCode.findMany({
    where: { assignedReferrerId: referrer.id },
    orderBy: [{ createdAt: 'desc' }],
    select: {
      id: true,
      code: true,
      scope: true,
      status: true,
      maxUses: true,
      usedCount: true,
      startsAt: true,
      expiresAt: true,
      reason: true,
      createdAt: true,
      updatedAt: true,
      template: {
        select: {
          id: true,
          code: true,
          name: true,
          description: true,
          accessStatus: true,
          effectivePlan: true,
          defaultDurationDays: true,
        },
      },
    },
  });

  return {
    referralCode: ownReferralCode.code,
    items: items.map((entry) => serializeAssignedBenefitCode(entry)),
  };
}

export async function getMyReferrals(accountId: string, db: DbClient = prisma) {
  const referrer = await ensureReferralReferrerForAccount(accountId, db);
  await ensureReferralCodeForAccount(accountId, db);

  const items = await db.referral.findMany({
    where: { referrerId: referrer.id },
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
    db.referralReferrer.count(),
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
    totalReferrers,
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

export async function getReferralPublicPayload(code: string, db: DbClient = prisma) {
  const validation = await validateReferralCode(code, db);

  if (!validation.valid || !validation.item) {
    throw new Error(INVALID_REFERRAL_CODE_MESSAGE);
  }

  const publicAssets = buildReferralPublicAssets(validation.item.code);
  const publicName = validation.item.publicName;

  return {
    valid: true,
    code: validation.item.code,
    referrerType: validation.item.referrerType,
    publicName,
    promotionType: validation.item.promotionType,
    freeDays: validation.item.freeDays,
    benefitSource: hasUsableReferralDefaultBenefitCode(validation.item.defaultBenefitCode) ? 'DEFAULT_BENEFIT_CODE' : 'FREE_DAYS',
    defaultBenefitCode: validation.item.defaultBenefitCode,
    publicLink: publicAssets.publicLink,
    publicPath: publicAssets.publicPath,
    widgetLink: publicAssets.widgetLink,
    widgetPath: publicAssets.widgetPath,
    qrSvgUrl: publicAssets.qrSvgUrl,
    qrPngUrl: publicAssets.qrPngUrl,
    widgetSnippet: publicAssets.widgetSnippet,
    shareText: buildReferralShareText({
      publicName,
      code: validation.item.code,
      benefitSummary: buildReferralBenefitSummary({
        freeDays: validation.item.freeDays,
        defaultBenefitCode: validation.item.defaultBenefitCode,
      }),
      publicLink: publicAssets.publicLink,
    }),
    ctaLabel: 'Ver planes',
  };
}

export async function createReferralReferrer(input: {
  type: ReferralReferrerType;
  accountId?: string | null;
  displayName: string;
  publicName?: string | null;
  email?: string | null;
  phone?: string | null;
  notes?: string | null;
  freeDays?: number | null;
  suggestedCode?: string | null;
  status?: ReferralReferrerStatus;
  performedByUserId?: string | null;
  ip?: string | null;
  userAgent?: string | null;
}, db: DbClient = prisma) {
  const type = input.type;
  const accountId = input.accountId?.trim() || null;

  if (type === 'ACCOUNT' && !accountId) {
    throw new Error('Los referentes de tipo ACCOUNT requieren una cuenta asociada.');
  }

  if (type !== 'ACCOUNT' && accountId) {
    throw new Error('Los referentes externos no deben vincular una cuenta cliente.');
  }

  const run = async (tx: DbClient) => {
    let referrerId: string;

    if (type === 'ACCOUNT' && accountId) {
      const existing = await ensureReferralReferrerForAccount(accountId, tx);
      const updated = await tx.referralReferrer.update({
        where: { id: existing.id },
        data: {
          type,
          displayName: input.displayName.trim(),
          publicName: input.publicName?.trim() || input.displayName.trim(),
          email: input.email?.trim() || undefined,
          phone: input.phone?.trim() || undefined,
          notes: input.notes?.trim() || undefined,
          status: input.status ?? 'ACTIVE',
        },
        select: { id: true },
      });
      referrerId = updated.id;
    } else {
      const created = await tx.referralReferrer.create({
        data: {
          type,
          accountId: null,
          displayName: input.displayName.trim(),
          publicName: input.publicName?.trim() || input.displayName.trim(),
          email: input.email?.trim() || null,
          phone: input.phone?.trim() || null,
          notes: input.notes?.trim() || null,
          status: input.status ?? 'ACTIVE',
        },
        select: { id: true },
      });
      referrerId = created.id;
    }

    const code = await createReferralCodeForReferrer({
      referrerId,
      freeDays: input.freeDays,
      suggestedCode: input.suggestedCode,
      strictSuggestedCode: Boolean(input.suggestedCode),
    }, tx);

    await tx.technicalAuditLog.create({
      data: {
        actorUserId: input.performedByUserId ?? null,
        action: 'REFERRAL_REFERRER_CREATED',
        entityType: 'ReferralReferrer',
        entityId: referrerId,
        ip: input.ip ?? null,
        userAgent: input.userAgent ?? null,
        metadataJson: {
          type,
          code: code.code,
          freeDays: normalizeReferralFreeDays(code.freeDays),
        },
      },
    });

    const result = await getAdminReferralAccounts({ referrerId, page: 1, pageSize: 1 }, tx);
    return result.items[0];
  };

  if ('$transaction' in db) {
    return db.$transaction((tx) => run(tx), {
      isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
    });
  }

  return run(db);
}

export async function updateReferralReferrerStatus(referrerId: string, input: {
  status: ReferralReferrerStatus;
  performedByUserId?: string | null;
  ip?: string | null;
  userAgent?: string | null;
}, db: DbClient = prisma) {
  const run = async (tx: DbClient) => {
    const updated = await tx.referralReferrer.update({
      where: { id: referrerId },
      data: {
        status: input.status,
      },
      select: { id: true },
    });

    if (input.status === 'ARCHIVED') {
      await tx.referralCode.updateMany({
        where: { referrerId },
        data: { active: false },
      });
    }

    await tx.technicalAuditLog.create({
      data: {
        actorUserId: input.performedByUserId ?? null,
        action: 'REFERRAL_REFERRER_STATUS_UPDATED',
        entityType: 'ReferralReferrer',
        entityId: updated.id,
        ip: input.ip ?? null,
        userAgent: input.userAgent ?? null,
        metadataJson: { status: input.status },
      },
    });

    const result = await getAdminReferralAccounts({ referrerId, page: 1, pageSize: 1 }, tx);
    return result.items[0];
  };

  if ('$transaction' in db) {
    return db.$transaction((tx) => run(tx), {
      isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
    });
  }

  return run(db);
}

export async function renewReferralReferrerCode(referrerId: string, input: {
  suggestedCode?: string | null;
  performedByUserId?: string | null;
  ip?: string | null;
  userAgent?: string | null;
}, db: DbClient = prisma) {
  const run = async (tx: DbClient) => {
    const existingPrimary = await tx.referralCode.findFirst({
      where: { referrerId, active: true },
      orderBy: [{ createdAt: 'desc' }],
      select: { id: true, freeDays: true, code: true, defaultBenefitCodeId: true },
    });

    await tx.referralCode.updateMany({
      where: { referrerId, active: true },
      data: { active: false },
    });

    const code = await createReferralCodeForReferrer({
      referrerId,
      freeDays: existingPrimary?.freeDays ?? DEFAULT_REFERRAL_FREE_DAYS,
      suggestedCode: input.suggestedCode,
      strictSuggestedCode: Boolean(input.suggestedCode),
    }, tx);

    if (existingPrimary?.defaultBenefitCodeId) {
      await tx.referralCode.update({
        where: { id: code.id },
        data: {
          defaultBenefitCodeId: existingPrimary.defaultBenefitCodeId,
        },
      });
    }

    await tx.technicalAuditLog.create({
      data: {
        actorUserId: input.performedByUserId ?? null,
        action: 'REFERRAL_CODE_RENEWED',
        entityType: 'ReferralReferrer',
        entityId: referrerId,
        ip: input.ip ?? null,
        userAgent: input.userAgent ?? null,
        metadataJson: {
          previousCode: existingPrimary?.code ?? null,
          newCode: code.code,
        },
      },
    });

    const result = await getAdminReferralAccounts({ referrerId, page: 1, pageSize: 1 }, tx);
    return result.items[0];
  };

  if ('$transaction' in db) {
    return db.$transaction((tx) => run(tx), {
      isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
    });
  }

  return run(db);
}

export async function setReferralReferrerDefaultBenefitCode(referrerId: string, input: {
  benefitCodeId: string;
  performedByUserId?: string | null;
  ip?: string | null;
  userAgent?: string | null;
}, db: DbClient = prisma) {
  const run = async (tx: DbClient) => {
    const [referrer, primaryCode, benefitCode, beforeAssignmentCount, beforeOverlayCount] = await Promise.all([
      tx.referralReferrer.findUnique({
        where: { id: referrerId },
        select: { id: true },
      }),
      tx.referralCode.findFirst({
        where: { referrerId, active: true },
        orderBy: [{ createdAt: 'desc' }],
        select: { id: true, code: true, defaultBenefitCodeId: true },
      }),
      tx.benefitCode.findUnique({
        where: { id: input.benefitCodeId },
        select: {
          id: true,
          code: true,
          assignedReferrerId: true,
          status: true,
          maxUses: true,
          usedCount: true,
          startsAt: true,
          expiresAt: true,
          template: {
            select: {
              active: true,
            },
          },
        },
      }),
      tx.benefitAssignment.count({ where: { benefitCodeId: input.benefitCodeId } }),
      tx.accountAccessOverlay.count({ where: { benefitAssignment: { is: { benefitCodeId: input.benefitCodeId } } } }),
    ]);

    if (!referrer) {
      throw new Error('No encontramos el referente indicado.');
    }

    if (!primaryCode) {
      throw new Error('No encontramos un código de invitación activo para este referente.');
    }

    if (!benefitCode) {
      throw new Error('No encontramos el BenefitCode indicado.');
    }

    if (benefitCode.assignedReferrerId !== referrerId) {
      throw new Error('Ese BenefitCode no está asignado a este referente.');
    }

    const effectiveStatus = getEffectiveBenefitCodeStatus({
      status: benefitCode.status,
      startsAt: benefitCode.startsAt,
      expiresAt: benefitCode.expiresAt,
    });

    if (!benefitCode.template.active || effectiveStatus === 'INACTIVE' || effectiveStatus === 'REVOKED' || effectiveStatus === 'EXPIRED') {
      throw new Error('Ese BenefitCode no está disponible para configurar como beneficio por defecto.');
    }

    await tx.referralCode.update({
      where: { id: primaryCode.id },
      data: {
        defaultBenefitCodeId: benefitCode.id,
      },
    });

    const [afterAssignmentCount, afterOverlayCount] = await Promise.all([
      tx.benefitAssignment.count({ where: { benefitCodeId: input.benefitCodeId } }),
      tx.accountAccessOverlay.count({ where: { benefitAssignment: { is: { benefitCodeId: input.benefitCodeId } } } }),
    ]);

    await tx.technicalAuditLog.create({
      data: {
        actorUserId: input.performedByUserId ?? null,
        action: 'REFERRAL_DEFAULT_BENEFIT_CODE_SET',
        entityType: 'ReferralReferrer',
        entityId: referrerId,
        ip: input.ip ?? null,
        userAgent: input.userAgent ?? null,
        metadataJson: {
          referralCodeId: primaryCode.id,
          referralCode: primaryCode.code,
          defaultBenefitCodeId: benefitCode.id,
          defaultBenefitCode: benefitCode.code,
          beforeAssignmentCount,
          afterAssignmentCount,
          beforeOverlayCount,
          afterOverlayCount,
        },
      },
    });

    const result = await getAdminReferralAccounts({ referrerId, page: 1, pageSize: 1 }, tx);
    return result.items[0];
  };

  if ('$transaction' in db) {
    return db.$transaction((tx) => run(tx), {
      isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
    });
  }

  return run(db);
}

export async function clearReferralReferrerDefaultBenefitCode(referrerId: string, input: {
  performedByUserId?: string | null;
  ip?: string | null;
  userAgent?: string | null;
}, db: DbClient = prisma) {
  const run = async (tx: DbClient) => {
    const primaryCode = await tx.referralCode.findFirst({
      where: { referrerId, active: true },
      orderBy: [{ createdAt: 'desc' }],
      select: {
        id: true,
        code: true,
        defaultBenefitCodeId: true,
        defaultBenefitCode: {
          select: {
            code: true,
          },
        },
      },
    });

    if (!primaryCode) {
      throw new Error('No encontramos un código de invitación activo para este referente.');
    }

    await tx.referralCode.update({
      where: { id: primaryCode.id },
      data: {
        defaultBenefitCodeId: null,
      },
    });

    await tx.technicalAuditLog.create({
      data: {
        actorUserId: input.performedByUserId ?? null,
        action: 'REFERRAL_DEFAULT_BENEFIT_CODE_CLEARED',
        entityType: 'ReferralReferrer',
        entityId: referrerId,
        ip: input.ip ?? null,
        userAgent: input.userAgent ?? null,
        metadataJson: {
          referralCodeId: primaryCode.id,
          referralCode: primaryCode.code,
          previousDefaultBenefitCodeId: primaryCode.defaultBenefitCodeId,
          previousDefaultBenefitCode: primaryCode.defaultBenefitCode?.code ?? null,
        },
      },
    });

    const result = await getAdminReferralAccounts({ referrerId, page: 1, pageSize: 1 }, tx);
    return result.items[0];
  };

  if ('$transaction' in db) {
    return db.$transaction((tx) => run(tx), {
      isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
    });
  }

  return run(db);
}

export async function sendReferralKit(input: {
  referrerId: string;
  performedByUserId?: string | null;
  ip?: string | null;
  userAgent?: string | null;
}, db: DbClient = prisma) {
  const result = await getAdminReferralAccounts({ referrerId: input.referrerId, page: 1, pageSize: 1 }, db);
  const referrer = result.items[0];

  if (!referrer) {
    throw new Error('No encontramos ese referente.');
  }

  if (!referrer.email) {
    throw new Error('El referente no tiene email cargado para enviar el kit comercial.');
  }

  if (!referrer.code) {
    throw new Error('El referente no tiene un código activo para enviar el kit comercial.');
  }

  const subject = 'Tu código de referido para Barberos.Fashion';
  const text = [
    `Hola ${referrer.referrerDisplayName},`,
    '',
    'Ya está listo tu kit comercial de referidos para Barberos.Fashion.',
    `Código: ${referrer.code}`,
    `Link: ${referrer.publicLink}`,
    `Beneficio para invitados: ${referrer.freeDays} días gratis`,
    '',
    'Texto sugerido para compartir:',
    referrer.shareText,
    '',
    'Widget / iframe:',
    referrer.widgetSnippet,
    '',
    `QR SVG: ${referrer.qrSvgUrl ?? ''}`,
    `QR PNG: ${referrer.qrPngUrl ?? ''}`,
  ].join('\n');

  const html = `
    <div style="font-family:Segoe UI,Arial,sans-serif;max-width:720px;margin:0 auto;padding:24px;background:#0f172a;color:#e2e8f0;border-radius:20px;">
      <p style="margin:0 0 16px;font-size:14px;letter-spacing:0.16em;text-transform:uppercase;color:#f59e0b;">Barberos.Fashion</p>
      <h1 style="margin:0 0 12px;font-size:28px;line-height:1.1;">Tu código de referido ya está listo</h1>
      <p style="margin:0 0 20px;color:#cbd5e1;">Hola ${escapeHtml(referrer.referrerDisplayName)}. Ya podés compartir tu código y tu link comercial.</p>
      <div style="padding:20px;border-radius:18px;background:#111827;border:1px solid rgba(245,158,11,0.28);margin-bottom:20px;">
        <p style="margin:0 0 8px;font-size:12px;text-transform:uppercase;color:#94a3b8;">Código</p>
        <p style="margin:0 0 16px;font-size:28px;font-weight:700;letter-spacing:0.08em;">${escapeHtml(referrer.code)}</p>
        <p style="margin:0 0 8px;font-size:12px;text-transform:uppercase;color:#94a3b8;">Beneficio para invitados</p>
        <p style="margin:0;font-size:18px;font-weight:600;">${referrer.freeDays} días gratis</p>
      </div>
      <p style="margin:0 0 8px;"><strong>Link:</strong> <a href="${escapeHtml(referrer.publicLink)}" style="color:#fbbf24;">${escapeHtml(referrer.publicLink)}</a></p>
      <p style="margin:0 0 8px;"><strong>QR SVG:</strong> <a href="${escapeHtml(referrer.qrSvgUrl ?? '')}" style="color:#fbbf24;">Descargar QR SVG</a></p>
      <p style="margin:0 0 20px;"><strong>QR PNG:</strong> <a href="${escapeHtml(referrer.qrPngUrl ?? '')}" style="color:#fbbf24;">Descargar QR PNG</a></p>
      <div style="padding:16px;border-radius:16px;background:#1e293b;margin-bottom:20px;">
        <p style="margin:0 0 8px;font-weight:600;">Texto sugerido para compartir</p>
        <pre style="margin:0;white-space:pre-wrap;font-family:inherit;color:#e2e8f0;">${escapeHtml(referrer.shareText)}</pre>
      </div>
      <div style="padding:16px;border-radius:16px;background:#1e293b;">
        <p style="margin:0 0 8px;font-weight:600;">Snippet widget / iframe</p>
        <pre style="margin:0;white-space:pre-wrap;font-family:Consolas,monospace;color:#e2e8f0;">${escapeHtml(referrer.widgetSnippet)}</pre>
      </div>
    </div>
  `;

  await sendMail({
    to: referrer.email,
    subject,
    text,
    html,
  });

  await db.technicalAuditLog.create({
    data: {
      actorUserId: input.performedByUserId ?? null,
      action: 'REFERRAL_KIT_SENT',
      entityType: 'ReferralReferrer',
      entityId: input.referrerId,
      ip: input.ip ?? null,
      userAgent: input.userAgent ?? null,
      metadataJson: {
        code: referrer.code,
        email: referrer.email,
      },
    },
  });

  return {
    ok: true,
    referrerId: input.referrerId,
    email: referrer.email,
    code: referrer.code,
    publicLink: referrer.publicLink,
  };
}

export { INVALID_REFERRAL_CODE_MESSAGE };