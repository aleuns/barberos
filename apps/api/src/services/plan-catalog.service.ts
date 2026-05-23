import { readPlanPriceCatalogFromEnv, type AccountPlan, type PaymentProvider } from '@barberos/shared';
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
    name: 'Inicial',
    description: 'Plan de entrada para una sola barberia con funcionalidades basicas.',
    currency: 'ARS',
    publiclyAvailable: true,
    sortOrder: 10,
    maxBranches: 1,
    maxBarbers: 2,
    maxUsers: 1,
    featuresJson: ['AGENDA', 'CLIENTES', 'DASHBOARD'],
  },
  PROFESSIONAL: {
    name: 'Profesional',
    description: 'Plan operativo principal para una barberia con modulos comerciales.',
    currency: 'ARS',
    publiclyAvailable: true,
    sortOrder: 20,
    maxBranches: 1,
    maxBarbers: null,
    maxUsers: null,
    featuresJson: ['AGENDA', 'CLIENTES', 'VENTAS', 'COMPRAS', 'INVENTARIO', 'LANDING'],
  },
  MULTI_BRANCH: {
    name: 'Multi Sucursal',
    description: 'Plan para cuentas con multiples sucursales y operacion ampliada.',
    currency: 'ARS',
    publiclyAvailable: true,
    sortOrder: 30,
    maxBranches: null,
    maxBarbers: null,
    maxUsers: null,
    featuresJson: ['AGENDA', 'CLIENTES', 'VENTAS', 'COMPRAS', 'INVENTARIO', 'LANDING', 'MULTI_BRANCH'],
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
        update: {
          name: definition.name,
          description: definition.description,
          currency: definition.currency,
          sortOrder: definition.sortOrder,
          maxBranches: definition.maxBranches,
          maxBarbers: definition.maxBarbers,
          maxUsers: definition.maxUsers,
          featuresJson: definition.featuresJson,
        },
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

      const openPrice = await db.planPrice.findFirst({
        where: {
          planId: plan.id,
          validTo: null,
        },
        select: { id: true },
      });

      if (!openPrice) {
        await db.planPrice.create({
          data: {
            planId: plan.id,
            amount: fallbackCatalog[code].monthly,
            currency: plan.currency,
            validFrom: now,
          },
        });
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
          orderBy: { validFrom: 'desc' },
          take: 1,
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
          orderBy: { validFrom: 'desc' },
          take: 1,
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

export async function resolvePlanCommercialSnapshot(db: DbClient, code: AccountPlan, at = new Date()) {
  const plan = await getPlanCatalogEntry(db, code, at);
  const fallbackCatalog = getFallbackPlanPriceCatalog();

  return {
    planId: plan?.id ?? null,
    code,
    name: plan?.name ?? defaultPlanCatalog[code].name,
    description: plan?.description ?? defaultPlanCatalog[code].description,
    active: plan?.active ?? true,
    publiclyAvailable: plan?.publiclyAvailable ?? defaultPlanCatalog[code].publiclyAvailable,
    currency: plan?.prices[0]?.currency ?? plan?.currency ?? defaultPlanCatalog[code].currency,
    amount: plan?.prices[0]?.amount ?? fallbackCatalog[code].monthly,
    validFrom: plan?.prices[0]?.validFrom ?? at,
    validTo: plan?.prices[0]?.validTo ?? null,
  };
}

export async function listPlanCatalog(db: DbClient = prisma, options?: { publiclyAvailableOnly?: boolean; activeOnly?: boolean; at?: Date }) {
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
          where: {
            validFrom: { lte: at },
            OR: [
              { validTo: null },
              { validTo: { gt: at } },
            ],
          },
          orderBy: { validFrom: 'desc' },
          take: 1,
        },
      },
      orderBy: [
        { sortOrder: 'asc' },
        { createdAt: 'asc' },
      ],
    });

    return plans.map((plan) => ({
      id: plan.id,
      code: plan.code,
      name: plan.name,
      description: plan.description,
      active: plan.active,
      publiclyAvailable: plan.publiclyAvailable,
      sortOrder: plan.sortOrder,
      currency: plan.prices[0]?.currency ?? plan.currency,
      amount: plan.prices[0]?.amount ?? 0,
      validFrom: plan.prices[0]?.validFrom ?? null,
      validTo: plan.prices[0]?.validTo ?? null,
      maxBranches: plan.maxBranches,
      maxBarbers: plan.maxBarbers,
      maxUsers: plan.maxUsers,
      featuresJson: plan.featuresJson,
    }));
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