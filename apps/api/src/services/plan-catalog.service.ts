import { DEFAULT_BILLING_CURRENCY, INITIAL_TRIAL_DAYS, readPlanPriceCatalogFromEnv, type AccountPlan, type PaymentProvider, type PlanPriceBillingCycle } from '@barberos/shared';
import { Prisma, type PrismaClient } from '@prisma/client';
import { env } from '../lib/env';
import { prisma } from '../lib/prisma';

type DbClient = Prisma.TransactionClient | PrismaClient;

type SubscriptionEventType =
  | 'PLAN_CREATED'
  | 'PAYMENT_PENDING'
  | 'PAYMENT_APPROVED'
  | 'PAYMENT_FAILED'
  | 'PLAN_UPGRADED'
  | 'PLAN_DOWNGRADED_SCHEDULED'
  | 'PLAN_DOWNGRADED_APPLIED'
  | 'PLAN_PAUSED'
  | 'PLAN_REACTIVATED'
  | 'CANCELLATION_REQUESTED'
  | 'CANCELLATION_APPLIED'
  | 'ACCOUNT_SOFT_DELETED'
  | 'ACCOUNT_RESTORED'
  | 'REACTIVATED_BY_SUPERADMIN';

let planCatalogStorageWarningLogged = false;

const planPriceCycles = ['monthly', 'annual'] as const satisfies readonly PlanPriceBillingCycle[];

const prismaBillingCycleMap = {
  monthly: 'MONTHLY',
  annual: 'ANNUAL',
} as const;

type PersistedPlanPrice = {
  id: string;
  billingCycle: 'MONTHLY' | 'ANNUAL';
  amount: number;
  currency: string;
  validFrom: Date;
  validTo: Date | null;
  createdAt: Date;
  createdByUserId: string | null;
};

type PlanPriceView = {
  id: string | null;
  billingCycle: PlanPriceBillingCycle;
  amount: number;
  currency: string;
  validFrom: Date;
  validTo: Date | null;
  createdAt: Date;
  createdByUserId: string | null;
  source: 'database' | 'fallback';
};

const defaultPlanCatalog: Record<AccountPlan, {
  name: string;
  description: string;
  currency: string;
  publiclyAvailable: boolean;
  sortOrder: number;
  maxBranches: number | null;
  maxBarbers: number | null;
  maxUsers: number | null;
  featuresJson: Prisma.InputJsonValue;
}> = {
  INITIAL: {
    name: `Trial ${INITIAL_TRIAL_DAYS} dias`,
    description: 'Acceso inicial sin cargo con operación base y hasta 2 barberos.',
    currency: DEFAULT_BILLING_CURRENCY,
    publiclyAvailable: true,
    sortOrder: 10,
    maxBranches: 1,
    maxBarbers: 2,
    maxUsers: null,
    featuresJson: ['ADVANCED_INVENTORY', 'PURCHASING', 'CUSTOM_BRANDING', 'PROFESSIONAL_SERVICE_ASSIGNMENT'],
  },
  PROFESSIONAL: {
    name: 'Profesional',
    description: 'Plan operativo principal para una barberia con modulos comerciales.',
    currency: DEFAULT_BILLING_CURRENCY,
    publiclyAvailable: true,
    sortOrder: 20,
    maxBranches: 1,
    maxBarbers: 5,
    maxUsers: null,
    featuresJson: ['ADVANCED_INVENTORY', 'PURCHASING', 'CUSTOM_BRANDING', 'PROFESSIONAL_SERVICE_ASSIGNMENT'],
  },
  MULTI_BRANCH: {
    name: 'Multi Sucursal',
    description: 'Plan para cuentas con multiples sucursales y operacion ampliada.',
    currency: DEFAULT_BILLING_CURRENCY,
    publiclyAvailable: true,
    sortOrder: 30,
    maxBranches: null,
    maxBarbers: null,
    maxUsers: null,
    featuresJson: ['ADVANCED_INVENTORY', 'PURCHASING', 'CUSTOM_BRANDING', 'PUBLIC_BOOKING', 'MULTI_BRANCH', 'ACCOUNT_LANDING', 'PROFESSIONAL_SERVICE_ASSIGNMENT', 'MULTI_BRANCH_LANDING'],
  },
};

function getFallbackPlanPriceCatalog() {
  return readPlanPriceCatalogFromEnv({
    PLAN_INITIAL_MONTHLY: env.PLAN_INITIAL_MONTHLY,
    PLAN_INITIAL_ANNUAL: env.PLAN_INITIAL_ANNUAL,
    PLAN_PROFESSIONAL_MONTHLY: env.PLAN_PROFESSIONAL_MONTHLY,
    PLAN_PROFESSIONAL_ANNUAL: env.PLAN_PROFESSIONAL_ANNUAL,
    PLAN_MULTI_BRANCH_MONTHLY: env.PLAN_MULTI_BRANCH_MONTHLY,
    PLAN_MULTI_BRANCH_ANNUAL: env.PLAN_MULTI_BRANCH_ANNUAL,
  });
}

function isPlanCatalogStorageUnavailable(error: unknown) {
  return error instanceof Prisma.PrismaClientKnownRequestError
    && ['P2021', 'P2022'].includes(error.code)
    && typeof error.meta?.modelName === 'string'
    && ['PlanCatalog', 'PlanPrice'].includes(error.meta.modelName);
}

function logPlanCatalogStorageWarning() {
  if (planCatalogStorageWarningLogged) {
    return;
  }

  planCatalogStorageWarningLogged = true;
  console.warn('[plan-catalog] Persisted plan catalog is unavailable. Falling back to env/default definitions until the database schema is updated.');
}

function toPrismaBillingCycle(cycle: PlanPriceBillingCycle) {
  return prismaBillingCycleMap[cycle];
}

function fromPrismaBillingCycle(cycle: PersistedPlanPrice['billingCycle']): PlanPriceBillingCycle {
  return cycle === 'ANNUAL' ? 'annual' : 'monthly';
}

function buildFallbackPriceView(
  code: AccountPlan,
  billingCycle: PlanPriceBillingCycle,
  at: Date,
  fallbackCatalog = getFallbackPlanPriceCatalog(),
): PlanPriceView {
  return {
    id: null,
    billingCycle,
    amount: fallbackCatalog[code][billingCycle],
    currency: defaultPlanCatalog[code].currency,
    validFrom: at,
    validTo: null,
    createdAt: at,
    createdByUserId: null,
    source: 'fallback',
  };
}

function selectCurrentPrices(
  code: AccountPlan,
  prices: PersistedPlanPrice[],
  at: Date,
  fallbackCatalog = getFallbackPlanPriceCatalog(),
) {
  return Object.fromEntries(
    planPriceCycles.map((billingCycle) => {
      const match = prices.find((price) => fromPrismaBillingCycle(price.billingCycle) === billingCycle)
        ?? null;

      return [
        billingCycle,
        match
          ? {
              id: match.id,
              billingCycle,
              amount: match.amount,
              currency: match.currency,
              validFrom: match.validFrom,
              validTo: match.validTo,
              createdAt: match.createdAt,
              createdByUserId: match.createdByUserId,
              source: 'database' as const,
            }
          : buildFallbackPriceView(code, billingCycle, at, fallbackCatalog),
      ];
    }),
  ) as Record<PlanPriceBillingCycle, PlanPriceView>;
}

function mapPriceHistory(code: AccountPlan, prices: PersistedPlanPrice[], at: Date, fallbackCatalog = getFallbackPlanPriceCatalog()) {
  if (prices.length === 0) {
    return planPriceCycles.map((billingCycle) => buildFallbackPriceView(code, billingCycle, at, fallbackCatalog));
  }

  return prices.map((price) => ({
    id: price.id,
    billingCycle: fromPrismaBillingCycle(price.billingCycle),
    amount: price.amount,
    currency: price.currency,
    validFrom: price.validFrom,
    validTo: price.validTo,
    createdAt: price.createdAt,
    createdByUserId: price.createdByUserId,
    source: 'database' as const,
  }));
}

function buildFallbackPlanCatalog(at = new Date()) {
  const fallbackCatalog = getFallbackPlanPriceCatalog();

  return (Object.keys(defaultPlanCatalog) as AccountPlan[]).map((code) => ({
    id: null,
    code,
    name: defaultPlanCatalog[code].name,
    description: defaultPlanCatalog[code].description,
    active: true,
    publiclyAvailable: defaultPlanCatalog[code].publiclyAvailable,
    sortOrder: defaultPlanCatalog[code].sortOrder,
    currency: defaultPlanCatalog[code].currency,
    amount: fallbackCatalog[code].monthly,
    validFrom: at,
    validTo: null,
    monthlyAmount: fallbackCatalog[code].monthly,
    annualAmount: fallbackCatalog[code].annual,
    currentPrices: planPriceCycles.map((billingCycle) => buildFallbackPriceView(code, billingCycle, at, fallbackCatalog)),
    priceHistory: planPriceCycles.map((billingCycle) => buildFallbackPriceView(code, billingCycle, at, fallbackCatalog)),
    maxBranches: defaultPlanCatalog[code].maxBranches,
    maxBarbers: defaultPlanCatalog[code].maxBarbers,
    maxUsers: defaultPlanCatalog[code].maxUsers,
    featuresJson: defaultPlanCatalog[code].featuresJson,
  }));
}

export async function ensurePlanCatalogSeeded(db: DbClient = prisma) {
  const fallbackCatalog = getFallbackPlanPriceCatalog();
  const now = new Date();

  try {
    for (const code of Object.keys(defaultPlanCatalog) as AccountPlan[]) {
      const definition = defaultPlanCatalog[code];
      const plan = await db.planCatalog.upsert({
        where: { code },
        update: {},
        create: {
          code,
          name: definition.name,
          description: definition.description,
          currency: definition.currency,
          active: true,
          publiclyAvailable: definition.publiclyAvailable,
          sortOrder: definition.sortOrder,
          maxBranches: definition.maxBranches,
          maxBarbers: definition.maxBarbers,
          maxUsers: definition.maxUsers,
          featuresJson: definition.featuresJson,
        },
      });

      for (const billingCycle of planPriceCycles) {
        const openPrice = await db.planPrice.findFirst({
          where: {
            planId: plan.id,
            billingCycle: toPrismaBillingCycle(billingCycle),
            validTo: null,
          },
          select: { id: true },
        });

        if (!openPrice) {
          await db.planPrice.create({
            data: {
              planId: plan.id,
              billingCycle: toPrismaBillingCycle(billingCycle),
              amount: fallbackCatalog[code][billingCycle],
              currency: plan.currency,
              validFrom: now,
            },
          });
        }
      }
    }
  } catch (error) {
    if (isPlanCatalogStorageUnavailable(error)) {
      logPlanCatalogStorageWarning();
      return;
    }

    throw error;
  }
}

export async function getPlanCatalogEntry(db: DbClient, code: AccountPlan, at = new Date()) {
  let plan = null;

  try {
    plan = await db.planCatalog.findUnique({
      where: { code },
      include: {
        prices: {
          where: {
            validFrom: { lte: at },
            OR: [
              { validTo: null },
              { validTo: { gt: at } },
            ],
          },
          orderBy: [
            { validFrom: 'desc' },
            { createdAt: 'desc' },
          ],
        },
      },
    });
  } catch (error) {
    if (isPlanCatalogStorageUnavailable(error)) {
      logPlanCatalogStorageWarning();
      return null;
    }

    throw error;
  }

  if (plan) {
    return plan;
  }

  await ensurePlanCatalogSeeded(db);

  try {
    return await db.planCatalog.findUnique({
      where: { code },
      include: {
        prices: {
          where: {
            validFrom: { lte: at },
            OR: [
              { validTo: null },
              { validTo: { gt: at } },
            ],
          },
          orderBy: [
            { validFrom: 'desc' },
            { createdAt: 'desc' },
          ],
        },
      },
    });
  } catch (error) {
    if (isPlanCatalogStorageUnavailable(error)) {
      logPlanCatalogStorageWarning();
      return null;
    }

    throw error;
  }
}

export async function resolvePlanCommercialSnapshot(
  db: DbClient,
  code: AccountPlan,
  at = new Date(),
  billingCycle: PlanPriceBillingCycle = 'monthly',
) {
  const plan = await getPlanCatalogEntry(db, code, at);
  const fallbackCatalog = getFallbackPlanPriceCatalog();
  const currentPrices = selectCurrentPrices(code, (plan?.prices ?? []) as PersistedPlanPrice[], at, fallbackCatalog);
  const selectedPrice = currentPrices[billingCycle];

  return {
    planId: plan?.id ?? null,
    code,
    name: plan?.name ?? defaultPlanCatalog[code].name,
    description: plan?.description ?? defaultPlanCatalog[code].description,
    active: plan?.active ?? true,
    publiclyAvailable: plan?.publiclyAvailable ?? defaultPlanCatalog[code].publiclyAvailable,
    maxBranches: plan?.maxBranches ?? defaultPlanCatalog[code].maxBranches,
    maxBarbers: plan?.maxBarbers ?? defaultPlanCatalog[code].maxBarbers,
    maxUsers: plan?.maxUsers ?? defaultPlanCatalog[code].maxUsers,
    featuresJson: plan?.featuresJson ?? defaultPlanCatalog[code].featuresJson,
    billingCycle,
    currency: selectedPrice.currency ?? plan?.currency ?? defaultPlanCatalog[code].currency,
    amount: selectedPrice.amount,
    validFrom: selectedPrice.validFrom,
    validTo: selectedPrice.validTo,
    monthlyAmount: currentPrices.monthly.amount,
    annualAmount: currentPrices.annual.amount,
    currentPrices: planPriceCycles.map((cycle) => currentPrices[cycle]),
  };
}

export async function listPlanCatalog(
  db: DbClient = prisma,
  options?: { publiclyAvailableOnly?: boolean; activeOnly?: boolean; at?: Date; includeHistory?: boolean; historyLimit?: number },
) {
  const at = options?.at ?? new Date();
  await ensurePlanCatalogSeeded(db);

  try {
    const plans = await db.planCatalog.findMany({
      where: {
        ...(options?.publiclyAvailableOnly ? { publiclyAvailable: true } : {}),
        ...(options?.activeOnly ? { active: true } : {}),
      },
      include: {
        prices: {
          ...(options?.includeHistory
            ? {
                orderBy: [
                  { validFrom: 'desc' },
                  { createdAt: 'desc' },
                ],
                take: options.historyLimit ?? 20,
              }
            : {
                where: {
                  validFrom: { lte: at },
                  OR: [
                    { validTo: null },
                    { validTo: { gt: at } },
                  ],
                },
                orderBy: [
                  { validFrom: 'desc' },
                  { createdAt: 'desc' },
                ],
              }),
        },
      },
      orderBy: [
        { sortOrder: 'asc' },
        { createdAt: 'asc' },
      ],
    });

    return plans.map((plan) => {
      const currentPrices = selectCurrentPrices(plan.code, plan.prices as PersistedPlanPrice[], at);
      const priceHistory = options?.includeHistory ? mapPriceHistory(plan.code, plan.prices as PersistedPlanPrice[], at) : [];

      return {
      id: plan.id,
      code: plan.code,
      name: plan.name,
      description: plan.description,
      active: plan.active,
      publiclyAvailable: plan.publiclyAvailable,
      sortOrder: plan.sortOrder,
      currency: currentPrices.monthly.currency ?? plan.currency,
      amount: currentPrices.monthly.amount,
      validFrom: currentPrices.monthly.validFrom,
      validTo: currentPrices.monthly.validTo,
      monthlyAmount: currentPrices.monthly.amount,
      annualAmount: currentPrices.annual.amount,
      currentPrices: planPriceCycles.map((cycle) => currentPrices[cycle]),
      priceHistory,
      maxBranches: plan.maxBranches,
      maxBarbers: plan.maxBarbers,
      maxUsers: plan.maxUsers,
      featuresJson: plan.featuresJson,
      };
    });
  } catch (error) {
    if (isPlanCatalogStorageUnavailable(error)) {
      logPlanCatalogStorageWarning();
      return buildFallbackPlanCatalog(at)
        .filter((plan) => (options?.publiclyAvailableOnly ? plan.publiclyAvailable : true))
        .filter((plan) => (options?.activeOnly ? plan.active : true));
    }

    throw error;
  }
}

export async function importPlanPricesFromEnv(
  db: DbClient = prisma,
  input: { replaceExisting: boolean; updatedByUserId?: string | null },
) {
  const fallbackCatalog = getFallbackPlanPriceCatalog();
  const now = new Date();

  await ensurePlanCatalogSeeded(db);

  const existingOpenPrices = await db.planPrice.findMany({
    where: { validTo: null },
    select: {
      id: true,
      planId: true,
      billingCycle: true,
      amount: true,
      currency: true,
      plan: { select: { code: true, currency: true } },
    },
  });

  const planByCode = new Map(
    (await db.planCatalog.findMany({ select: { id: true, code: true, currency: true } }))
      .map((plan) => [plan.code, plan]),
  );

  const hasExistingConfiguration = existingOpenPrices.length > 0;
  if (hasExistingConfiguration && !input.replaceExisting) {
    throw new Error('Ya existen precios vigentes en DB. Usá replaceExisting para reemplazarlos explícitamente desde .env.');
  }

  const persistChanges = async (tx: DbClient) => {
    for (const code of Object.keys(defaultPlanCatalog) as AccountPlan[]) {
      const plan = planByCode.get(code);
      if (!plan) {
        continue;
      }

      for (const billingCycle of planPriceCycles) {
        const targetAmount = fallbackCatalog[code][billingCycle];
        const currentOpenPrice = existingOpenPrices.find((price) => price.plan.code === code && fromPrismaBillingCycle(price.billingCycle) === billingCycle) ?? null;

        if (currentOpenPrice?.amount === targetAmount && currentOpenPrice.currency === plan.currency) {
          continue;
        }

        if (currentOpenPrice) {
          await tx.planPrice.update({
            where: { id: currentOpenPrice.id },
            data: { validTo: now },
          });
        }

        await tx.planPrice.create({
          data: {
            planId: plan.id,
            billingCycle: toPrismaBillingCycle(billingCycle),
            amount: targetAmount,
            currency: plan.currency,
            validFrom: now,
            createdByUserId: input.updatedByUserId ?? null,
          },
        });
      }
    }
  };

  if ('$transaction' in db) {
    await db.$transaction(async (tx) => {
      await persistChanges(tx);
    });
    return listPlanCatalog(db, { activeOnly: false, includeHistory: true, historyLimit: 24 });
  }

  await persistChanges(db);

  return listPlanCatalog(db, { activeOnly: false, includeHistory: true, historyLimit: 24 });
}

export function calculateProration(input: {
  currentAmount: number;
  targetAmount: number;
  currentPeriodStart: Date;
  currentPeriodEnd: Date;
  effectiveAt?: Date;
}) {
  const effectiveAt = input.effectiveAt ?? new Date();
  const periodStart = new Date(input.currentPeriodStart);
  const periodEnd = new Date(input.currentPeriodEnd);
  const now = effectiveAt < periodStart ? periodStart : effectiveAt;
  const totalMs = Math.max(1, periodEnd.getTime() - periodStart.getTime());
  const remainingMs = Math.max(0, periodEnd.getTime() - now.getTime());
  const totalDays = Math.max(1, Math.ceil(totalMs / (1000 * 60 * 60 * 24)));
  const remainingDays = Math.max(0, Math.ceil(remainingMs / (1000 * 60 * 60 * 24)));
  const creditAmount = Math.round((input.currentAmount * remainingMs) / totalMs);
  const proratedTargetAmount = Math.round((input.targetAmount * remainingMs) / totalMs);
  const differentialAmount = proratedTargetAmount - creditAmount;

  return {
    effectiveAt: now,
    totalDays,
    remainingDays,
    creditAmount,
    proratedTargetAmount,
    differentialAmount,
  };
}

export async function recordSubscriptionEvent(
  db: DbClient,
  input: {
    accountId: string;
    subscriptionId?: string | null;
    eventType: SubscriptionEventType;
    fromPlanCode?: AccountPlan | null;
    toPlanCode?: AccountPlan | null;
    amount?: number | null;
    currency?: string | null;
    proratedAmount?: number | null;
    creditAmount?: number | null;
    provider?: PaymentProvider | null;
    providerReferenceId?: string | null;
    metadataJson?: Prisma.InputJsonValue;
    performedByUserId?: string | null;
  },
) {
  return db.subscriptionEvent.create({
    data: {
      accountId: input.accountId,
      subscriptionId: input.subscriptionId ?? null,
      eventType: input.eventType,
      fromPlanCode: input.fromPlanCode ?? null,
      toPlanCode: input.toPlanCode ?? null,
      amount: input.amount ?? null,
      currency: input.currency ?? null,
      proratedAmount: input.proratedAmount ?? null,
      creditAmount: input.creditAmount ?? null,
      provider: input.provider ?? null,
      providerReferenceId: input.providerReferenceId ?? null,
      metadataJson: input.metadataJson,
      performedByUserId: input.performedByUserId ?? null,
    },
  });
}