import type { AccountPlan } from '@barberos/shared';
import { Prisma } from '@prisma/client';
import { prisma } from '../lib/prisma';
import { buildSystemBackupSummary } from '../lib/backups';
import { getMaskedMercadoPagoRuntimeConfig } from './mercadopago-config.service';
import { getMaskedRebillRuntimeConfig } from './rebill-config.service';
import { getMaskedSmtpRuntimeConfig } from './smtp-config.service';

type DbClient = Prisma.TransactionClient | typeof prisma;

const planCodes = ['INITIAL', 'PROFESSIONAL', 'MULTI_BRANCH'] as const satisfies readonly AccountPlan[];
const mrrStatuses = ['ACTIVE', 'GRACE_PERIOD', 'PAST_DUE', 'PAYMENT_FAILED'] as const;
const paidAccountStatuses = ['ACTIVE', 'GRACE_PERIOD', 'PAST_DUE', 'PAYMENT_FAILED', 'PENDING_PAYMENT', 'PENDING_ACTIVATION'] as const;
const delinquentStatuses = ['GRACE_PERIOD', 'PAST_DUE', 'PAYMENT_FAILED', 'SUSPENDED'] as const;
const pendingStatuses = ['PENDING_PAYMENT', 'PENDING_ACTIVATION'] as const;
const riskStatusValues = ['PAST_DUE', 'GRACE_PERIOD', 'PAYMENT_FAILED', 'SUSPENDED'] as const;

type RiskSeverity = 'low' | 'medium' | 'high' | 'critical';
type RiskType =
  | 'PAST_DUE'
  | 'GRACE_PERIOD'
  | 'PAYMENT_FAILED'
  | 'SUSPENDED'
  | 'RECENT_CANCELLED'
  | 'RECENT_FAILED_PAYMENT'
  | 'AGED_PENDING_PAYMENT'
  | 'WEBHOOK_UNPROCESSED'
  | 'TECHNICAL_ERROR'
  | 'BACKUP_OVERDUE'
  | 'BACKUP_FAILED'
  | 'CONFIGURATION_INCOMPLETE'
  | 'INACTIVE_ACCOUNT';

type PlatformRiskItem = {
  id: string;
  severity: RiskSeverity;
  type: RiskType;
  component: string;
  accountId: string | null;
  accountName: string | null;
  detail: string;
  detectedAt: string;
  suggestedAction: string;
  linkTo: string | null;
};

type BarbershopPerformanceRisk = 'low' | 'medium' | 'high';

type PlatformBarbershopPerformanceRow = {
  accountId: string;
  businessName: string;
  plan: AccountPlan;
  subscriptionStatus: string | null;
  lastAccessAt: string | null;
  activeUsers: number;
  activeBarbers: number;
  appointmentsCount: number;
  publicBookingsCount: number;
  salesCount: number;
  operationalAmount: number;
  newClientsCount: number;
  suggestedRisk: BarbershopPerformanceRisk;
};

type PlatformReferralRankingRow = {
  referrerId: string;
  referrerName: string;
  referrerType: string | null;
  invitedCount: number;
  convertedCount: number;
  conversionRate: number;
  points: number;
  rewards: number;
  generatedAmount: number;
  lastReferredAt: string | null;
};

const severityRank: Record<RiskSeverity, number> = {
  critical: 4,
  high: 3,
  medium: 2,
  low: 1,
};

type CurrencyLike = string | null | undefined;

function startOfMonth(date: Date) {
  return new Date(date.getFullYear(), date.getMonth(), 1);
}

function addMonths(date: Date, months: number) {
  return new Date(date.getFullYear(), date.getMonth() + months, 1);
}

function startOfDay(date: Date) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

function startOfLast24Hours(date: Date) {
  return new Date(date.getTime() - 24 * 60 * 60 * 1000);
}

function subtractDays(date: Date, days: number) {
  return new Date(date.getTime() - days * 24 * 60 * 60 * 1000);
}

function addDays(date: Date, days: number) {
  return new Date(date.getTime() + days * 24 * 60 * 60 * 1000);
}

function monthKey(date: Date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  return `${year}-${month}`;
}

function monthLabel(date: Date) {
  return new Intl.DateTimeFormat('es-AR', { month: 'short', year: 'numeric' }).format(date);
}

function sanitizeAmount(value: number | null | undefined) {
  return Number.isFinite(value) ? Math.max(0, value ?? 0) : 0;
}

function resolveDisplayCurrency(currencies: CurrencyLike[]) {
  const normalized = currencies
    .map((value) => value?.trim().toUpperCase())
    .filter((value): value is string => Boolean(value));

  if (normalized.length === 0) {
    return {
      displayCurrency: 'ARS',
      availableCurrencies: ['ARS'],
      hasMixedCurrencies: false,
    };
  }

  const counts = new Map<string, number>();
  for (const currency of normalized) {
    counts.set(currency, (counts.get(currency) ?? 0) + 1);
  }

  const availableCurrencies = Array.from(new Set(normalized)).sort();
  const displayCurrency = Array.from(counts.entries()).sort((left, right) => {
    if (right[1] !== left[1]) {
      return right[1] - left[1];
    }

    return left[0].localeCompare(right[0]);
  })[0]?.[0] ?? 'ARS';

  return {
    displayCurrency,
    availableCurrencies,
    hasMixedCurrencies: availableCurrencies.length > 1,
  };
}

function estimateRecurringAmount(input: {
  recurringAmount?: number | null;
  planPriceAtSubscription?: number | null;
}) {
  return sanitizeAmount(input.recurringAmount) || sanitizeAmount(input.planPriceAtSubscription);
}

function estimateMonthlyAmount(input: {
  recurringAmount?: number | null;
  recurringInterval?: number | null;
  recurringIntervalUnit?: string | null;
  planPriceAtSubscription?: number | null;
}) {
  const baseAmount = estimateRecurringAmount(input);
  if (baseAmount <= 0) {
    return 0;
  }

  const interval = Math.max(1, input.recurringInterval ?? 1);
  const unit = input.recurringIntervalUnit?.trim().toLowerCase() ?? 'month';

  if (unit.startsWith('year')) {
    return Math.round(baseAmount / (interval * 12));
  }

  if (unit.startsWith('month')) {
    return Math.round(baseAmount / interval);
  }

  return baseAmount;
}

function buildPlanAccumulator() {
  return Object.fromEntries(planCodes.map((plan) => [plan, {
    plan,
    approvedTotal: 0,
    pendingTotal: 0,
    failedTotal: 0,
    approvedCount: 0,
    pendingCount: 0,
    failedCount: 0,
  }])) as Record<AccountPlan, {
    plan: AccountPlan;
    approvedTotal: number;
    pendingTotal: number;
    failedTotal: number;
    approvedCount: number;
    pendingCount: number;
    failedCount: number;
  }>;
}

function normalizePlan(plan?: AccountPlan | null): AccountPlan {
  if (plan && planCodes.includes(plan)) {
    return plan;
  }

  return 'INITIAL';
}

function buildCurrencyMap(entries: Array<{ amount: number; currency?: CurrencyLike }>) {
  const totals = entries.reduce<Record<string, number>>((accumulator, entry) => {
    const currency = entry.currency?.trim().toUpperCase() || 'ARS';
    accumulator[currency] = (accumulator[currency] ?? 0) + sanitizeAmount(entry.amount);
    return accumulator;
  }, {});

  const metadata = resolveDisplayCurrency(entries.map((entry) => entry.currency));

  return {
    ...metadata,
    totalsByCurrency: totals,
    displayAmount: totals[metadata.displayCurrency] ?? 0,
  };
}

function riskComparator(left: PlatformRiskItem, right: PlatformRiskItem) {
  const severityDelta = severityRank[right.severity] - severityRank[left.severity];
  if (severityDelta !== 0) {
    return severityDelta;
  }

  return new Date(right.detectedAt).getTime() - new Date(left.detectedAt).getTime();
}

function accountPerformanceRiskComparator(left: PlatformBarbershopPerformanceRow, right: PlatformBarbershopPerformanceRow) {
  const riskRank: Record<BarbershopPerformanceRisk, number> = {
    high: 3,
    medium: 2,
    low: 1,
  };

  const riskDelta = riskRank[right.suggestedRisk] - riskRank[left.suggestedRisk];
  if (riskDelta !== 0) {
    return riskDelta;
  }

  return right.operationalAmount - left.operationalAmount;
}

function pushRisk(
  items: PlatformRiskItem[],
  countsByType: Record<string, number>,
  risk: Omit<PlatformRiskItem, 'id'> & { id?: string },
) {
  items.push({
    ...risk,
    id: risk.id ?? `${risk.type}-${risk.accountId ?? risk.component}-${risk.detectedAt}`,
  });
  countsByType[risk.type] = (countsByType[risk.type] ?? 0) + 1;
}

export async function getPlatformDashboardSummary(db: DbClient = prisma, now = new Date()) {
  const monthStart = startOfMonth(now);
  const nextMonthStart = addMonths(monthStart, 1);
  const last24Hours = startOfLast24Hours(now);

  const [subscriptions, approvedChangesThisMonth, activeAccounts, paidAccounts, delinquentAccounts, accountsCreatedThisMonth, cancellationsThisMonth, pendingPayments, failedPayments, errorsLast24Hours] = await Promise.all([
    db.accountSubscription.findMany({
      select: {
        plan: true,
        status: true,
        recurringAmount: true,
        recurringCurrency: true,
        recurringInterval: true,
        recurringIntervalUnit: true,
        planPriceAtSubscription: true,
        planCurrencyAtSubscription: true,
      },
    }),
    db.accountSubscriptionChange.findMany({
      where: {
        type: 'PAYMENT_APPROVED',
        createdAt: {
          gte: monthStart,
          lt: nextMonthStart,
        },
      },
      select: {
        toPlan: true,
        subscription: {
          select: {
            recurringAmount: true,
            recurringCurrency: true,
            planPriceAtSubscription: true,
            planCurrencyAtSubscription: true,
          },
        },
      },
    }),
    db.cuenta.count({ where: { isActive: true, deletedAt: null } }),
    db.accountSubscription.count({ where: { plan: { not: 'INITIAL' }, status: { in: [...paidAccountStatuses] } } }),
    db.accountSubscription.count({ where: { status: { in: [...delinquentStatuses] } } }),
    db.cuenta.count({ where: { createdAt: { gte: monthStart, lt: nextMonthStart } } }),
    db.accountSubscription.count({ where: { cancelledAt: { gte: monthStart, lt: nextMonthStart } } }),
    db.accountSubscription.count({ where: { status: { in: [...pendingStatuses] } } }),
    db.accountSubscription.count({ where: { status: 'PAYMENT_FAILED' } }),
    db.technicalAuditLog.count({
      where: {
        createdAt: { gte: last24Hours },
        OR: [
          { action: { startsWith: 'ERROR_' } },
          { action: { startsWith: 'PAYMENTS_' } },
        ],
      },
    }),
  ]);

  const mrrEntries = subscriptions
    .filter((subscription) => subscription.plan !== 'INITIAL' && mrrStatuses.includes(subscription.status as (typeof mrrStatuses)[number]))
    .map((subscription) => ({
      amount: estimateMonthlyAmount(subscription),
      currency: subscription.recurringCurrency ?? subscription.planCurrencyAtSubscription,
    }));

  const collectedEntries = approvedChangesThisMonth.map((change) => ({
    amount: estimateRecurringAmount(change.subscription ?? {}),
    currency: change.subscription?.recurringCurrency ?? change.subscription?.planCurrencyAtSubscription,
  }));

  return {
    estimatedMrr: buildCurrencyMap(mrrEntries),
    collectedThisMonth: buildCurrencyMap(collectedEntries),
    activeAccounts,
    paidAccounts,
    delinquentAccounts,
    newAccountsThisMonth: accountsCreatedThisMonth,
    cancellationsThisMonth,
    pendingPayments,
    failedPayments,
    errorsLast24Hours,
  };
}

export async function getPlatformRevenueMonthly(
  db: DbClient = prisma,
  input?: { months?: number; now?: Date },
) {
  const months = Math.min(24, Math.max(1, input?.months ?? 12));
  const now = input?.now ?? new Date();
  const periodStart = startOfMonth(addMonths(now, -(months - 1)));
  const periodEnd = addMonths(startOfMonth(now), 1);

  const [paymentChanges, pendingSubscriptions] = await Promise.all([
    db.accountSubscriptionChange.findMany({
      where: {
        type: { in: ['PAYMENT_APPROVED', 'PAYMENT_FAILED'] },
        createdAt: {
          gte: periodStart,
          lt: periodEnd,
        },
      },
      select: {
        type: true,
        createdAt: true,
        fromPlan: true,
        toPlan: true,
        subscription: {
          select: {
            plan: true,
            recurringAmount: true,
            recurringCurrency: true,
            planPriceAtSubscription: true,
            planCurrencyAtSubscription: true,
          },
        },
      },
    }),
    db.accountSubscription.findMany({
      where: {
        status: { in: [...pendingStatuses] },
        OR: [
          { nextBillingAt: { gte: periodStart, lt: periodEnd } },
          { nextBillingAt: null, createdAt: { gte: periodStart, lt: periodEnd } },
        ],
      },
      select: {
        plan: true,
        status: true,
        nextBillingAt: true,
        createdAt: true,
        recurringAmount: true,
        recurringCurrency: true,
        planPriceAtSubscription: true,
        planCurrencyAtSubscription: true,
      },
    }),
  ]);

  const monthBuckets = [] as Array<{
    month: string;
    label: string;
    approvedTotal: number;
    pendingTotal: number;
    failedTotal: number;
    plans: Record<AccountPlan, {
      plan: AccountPlan;
      approvedTotal: number;
      pendingTotal: number;
      failedTotal: number;
      approvedCount: number;
      pendingCount: number;
      failedCount: number;
    }>;
  }>;

  const monthMap = new Map<string, (typeof monthBuckets)[number]>();
  for (let index = 0; index < months; index += 1) {
    const date = addMonths(periodStart, index);
    const bucket = {
      month: monthKey(date),
      label: monthLabel(date),
      approvedTotal: 0,
      pendingTotal: 0,
      failedTotal: 0,
      plans: buildPlanAccumulator(),
    };
    monthBuckets.push(bucket);
    monthMap.set(bucket.month, bucket);
  }

  const currencyMetadata = resolveDisplayCurrency([
    ...paymentChanges.map((change) => change.subscription?.recurringCurrency ?? change.subscription?.planCurrencyAtSubscription),
    ...pendingSubscriptions.map((subscription) => subscription.recurringCurrency ?? subscription.planCurrencyAtSubscription),
  ]);

  for (const change of paymentChanges) {
    const bucket = monthMap.get(monthKey(change.createdAt));
    if (!bucket) {
      continue;
    }

    const plan = normalizePlan(change.toPlan ?? change.fromPlan ?? change.subscription?.plan ?? null);
    const amount = estimateRecurringAmount(change.subscription ?? {});

    if (change.type === 'PAYMENT_APPROVED') {
      bucket.approvedTotal += amount;
      bucket.plans[plan].approvedTotal += amount;
      bucket.plans[plan].approvedCount += 1;
    } else {
      bucket.failedTotal += amount;
      bucket.plans[plan].failedTotal += amount;
      bucket.plans[plan].failedCount += 1;
    }
  }

  for (const subscription of pendingSubscriptions) {
    const referenceDate = subscription.nextBillingAt ?? subscription.createdAt;
    const bucket = monthMap.get(monthKey(referenceDate));
    if (!bucket) {
      continue;
    }

    const plan = normalizePlan(subscription.plan);
    const amount = estimateRecurringAmount(subscription);
    bucket.pendingTotal += amount;
    bucket.plans[plan].pendingTotal += amount;
    bucket.plans[plan].pendingCount += 1;
  }

  const planBreakdown = buildPlanAccumulator();
  for (const bucket of monthBuckets) {
    for (const plan of planCodes) {
      planBreakdown[plan].approvedTotal += bucket.plans[plan].approvedTotal;
      planBreakdown[plan].pendingTotal += bucket.plans[plan].pendingTotal;
      planBreakdown[plan].failedTotal += bucket.plans[plan].failedTotal;
      planBreakdown[plan].approvedCount += bucket.plans[plan].approvedCount;
      planBreakdown[plan].pendingCount += bucket.plans[plan].pendingCount;
      planBreakdown[plan].failedCount += bucket.plans[plan].failedCount;
    }
  }

  return {
    period: {
      months,
      startMonth: monthKey(periodStart),
      endMonth: monthKey(addMonths(periodEnd, -1)),
    },
    displayCurrency: currencyMetadata.displayCurrency,
    availableCurrencies: currencyMetadata.availableCurrencies,
    hasMixedCurrencies: currencyMetadata.hasMixedCurrencies,
    totals: {
      approvedTotal: monthBuckets.reduce((sum, item) => sum + item.approvedTotal, 0),
      pendingTotal: monthBuckets.reduce((sum, item) => sum + item.pendingTotal, 0),
      failedTotal: monthBuckets.reduce((sum, item) => sum + item.failedTotal, 0),
    },
    months: monthBuckets.map((bucket) => ({
      ...bucket,
      plans: planCodes.map((plan) => bucket.plans[plan]),
    })),
    planBreakdown: planCodes.map((plan) => planBreakdown[plan]),
  };
}

export async function getPlatformSubscriptionsSummary(db: DbClient = prisma, now = new Date()) {
  const monthStart = startOfMonth(now);
  const nextMonthStart = addMonths(monthStart, 1);

  const [subscriptions, events] = await Promise.all([
    db.accountSubscription.findMany({
      select: {
        plan: true,
        status: true,
      },
    }),
    db.subscriptionEvent.findMany({
      where: {
        createdAt: {
          gte: monthStart,
          lt: nextMonthStart,
        },
        eventType: {
          in: ['PLAN_UPGRADED', 'PLAN_DOWNGRADED_SCHEDULED', 'PLAN_REACTIVATED', 'REACTIVATED_BY_SUPERADMIN'],
        },
      },
      select: {
        eventType: true,
      },
    }),
  ]);

  return {
    total: subscriptions.length,
    active: subscriptions.filter((item) => item.status === 'ACTIVE').length,
    trialInitial: subscriptions.filter((item) => item.status === 'TRIAL' || item.plan === 'INITIAL').length,
    pendingPayment: subscriptions.filter((item) => pendingStatuses.includes(item.status as (typeof pendingStatuses)[number])).length,
    gracePeriod: subscriptions.filter((item) => item.status === 'GRACE_PERIOD').length,
    pastDue: subscriptions.filter((item) => item.status === 'PAST_DUE').length,
    suspended: subscriptions.filter((item) => item.status === 'SUSPENDED').length,
    cancelled: subscriptions.filter((item) => item.status === 'CANCELLED').length,
    upgradesThisMonth: events.filter((item) => item.eventType === 'PLAN_UPGRADED').length,
    downgradesThisMonth: events.filter((item) => item.eventType === 'PLAN_DOWNGRADED_SCHEDULED').length,
    reactivationsThisMonth: events.filter((item) => item.eventType === 'PLAN_REACTIVATED' || item.eventType === 'REACTIVATED_BY_SUPERADMIN').length,
    period: {
      month: monthKey(monthStart),
      startedAt: monthStart.toISOString(),
      endsAt: nextMonthStart.toISOString(),
    },
  };
}

export async function getPlatformRisksSummary(db: DbClient = prisma, now = new Date()) {
  const last24Hours = startOfLast24Hours(now);
  const recentWindowStart = subtractDays(now, 30);
  const oldPendingThreshold = subtractDays(now, 7);
  const inactivityThreshold = subtractDays(now, 45);
  const staleWebhookThreshold = new Date(now.getTime() - 60 * 60 * 1000);

  const [
    subscriptions,
    recentFailedPayments,
    staleWebhooks,
    recentErrors,
    backupRuns,
    mercadoPagoConfig,
    rebillConfig,
    smtpConfig,
    inactiveAccounts,
  ] = await Promise.all([
    db.accountSubscription.findMany({
      where: {
        OR: [
          { status: { in: [...riskStatusValues] } },
          { status: 'CANCELLED', cancelledAt: { gte: recentWindowStart } },
          {
            status: { in: [...pendingStatuses] },
            OR: [
              { nextBillingAt: { lte: oldPendingThreshold } },
              { nextBillingAt: null, createdAt: { lte: oldPendingThreshold } },
            ],
          },
        ],
      },
      select: {
        id: true,
        accountId: true,
        status: true,
        nextBillingAt: true,
        gracePeriodEndsAt: true,
        lastPaymentAt: true,
        cancelledAt: true,
        createdAt: true,
        updatedAt: true,
        account: {
          select: {
            businessName: true,
            updatedAt: true,
          },
        },
      },
    }),
    db.accountSubscriptionChange.findMany({
      where: {
        type: 'PAYMENT_FAILED',
        createdAt: { gte: recentWindowStart },
      },
      orderBy: { createdAt: 'desc' },
      take: 25,
      select: {
        id: true,
        createdAt: true,
        accountId: true,
        subscription: {
          select: {
            account: {
              select: {
                businessName: true,
              },
            },
          },
        },
      },
    }),
    db.paymentWebhookEvent.findMany({
      where: {
        processedAt: null,
        createdAt: { lte: staleWebhookThreshold },
      },
      orderBy: { createdAt: 'desc' },
      take: 25,
      select: {
        id: true,
        provider: true,
        action: true,
        eventType: true,
        resourceType: true,
        createdAt: true,
        accountId: true,
        account: {
          select: {
            businessName: true,
          },
        },
      },
    }),
    db.technicalAuditLog.findMany({
      where: {
        createdAt: { gte: last24Hours },
        OR: [
          { action: { startsWith: 'ERROR_' } },
          { action: { startsWith: 'PAYMENTS_' } },
        ],
      },
      orderBy: { createdAt: 'desc' },
      take: 25,
      select: {
        id: true,
        action: true,
        entityType: true,
        entityId: true,
        createdAt: true,
      },
    }),
    db.backupRun.findMany({
      orderBy: { startedAt: 'desc' },
      take: 200,
    }),
    getMaskedMercadoPagoRuntimeConfig(),
    getMaskedRebillRuntimeConfig(),
    getMaskedSmtpRuntimeConfig(),
    db.cuenta.findMany({
      where: {
        isActive: true,
        deletedAt: null,
        updatedAt: { lte: inactivityThreshold },
      },
      orderBy: { updatedAt: 'asc' },
      take: 20,
      select: {
        id: true,
        businessName: true,
        updatedAt: true,
      },
    }),
  ]);

  const countsByType: Record<string, number> = {};
  const items: PlatformRiskItem[] = [];

  for (const subscription of subscriptions) {
    const accountName = subscription.account?.businessName ?? null;

    if (subscription.status === 'PAST_DUE') {
      pushRisk(items, countsByType, {
        type: 'PAST_DUE',
        severity: 'critical',
        component: accountName ?? 'Cuenta con mora',
        accountId: subscription.accountId,
        accountName,
        detail: 'La suscripción quedó en past due y requiere regularización urgente.',
        detectedAt: (subscription.nextBillingAt ?? subscription.updatedAt).toISOString(),
        suggestedAction: 'Revisar estado del abono y contactar a la cuenta desde Suscripciones.',
        linkTo: '/app/sistema/dashboard/suscripciones',
      });
      continue;
    }

    if (subscription.status === 'GRACE_PERIOD') {
      pushRisk(items, countsByType, {
        type: 'GRACE_PERIOD',
        severity: 'high',
        component: accountName ?? 'Cuenta en grace period',
        accountId: subscription.accountId,
        accountName,
        detail: 'La cuenta está operando dentro del período de gracia posterior al vencimiento.',
        detectedAt: (subscription.gracePeriodEndsAt ?? subscription.updatedAt).toISOString(),
        suggestedAction: 'Hacer seguimiento antes de que derive en suspensión o corte.',
        linkTo: '/app/sistema/dashboard/suscripciones',
      });
      continue;
    }

    if (subscription.status === 'PAYMENT_FAILED') {
      pushRisk(items, countsByType, {
        type: 'PAYMENT_FAILED',
        severity: 'high',
        component: accountName ?? 'Cuenta con cobro fallido',
        accountId: subscription.accountId,
        accountName,
        detail: 'La suscripción registra un último pago fallido y requiere seguimiento comercial.',
        detectedAt: (subscription.lastPaymentAt ?? subscription.updatedAt).toISOString(),
        suggestedAction: 'Verificar el intento fallido y revisar reintento o medio de pago.',
        linkTo: '/app/sistema/dashboard/suscripciones',
      });
      continue;
    }

    if (subscription.status === 'SUSPENDED') {
      pushRisk(items, countsByType, {
        type: 'SUSPENDED',
        severity: 'critical',
        component: accountName ?? 'Cuenta suspendida',
        accountId: subscription.accountId,
        accountName,
        detail: 'La suscripción quedó suspendida y la cuenta necesita resolución operativa/comercial.',
        detectedAt: subscription.updatedAt.toISOString(),
        suggestedAction: 'Revisar motivo de suspensión y decidir reactivación o baja definitiva.',
        linkTo: '/app/sistema/dashboard/suscripciones',
      });
      continue;
    }

    if (subscription.status === 'CANCELLED' && subscription.cancelledAt && subscription.cancelledAt >= recentWindowStart) {
      pushRisk(items, countsByType, {
        type: 'RECENT_CANCELLED',
        severity: 'medium',
        component: accountName ?? 'Cuenta cancelada',
        accountId: subscription.accountId,
        accountName,
        detail: 'La cuenta fue cancelada recientemente y conviene revisar churn y contexto de salida.',
        detectedAt: subscription.cancelledAt.toISOString(),
        suggestedAction: 'Analizar causa de cancelación y validar si corresponde acción comercial.',
        linkTo: '/app/sistema/dashboard/suscripciones',
      });
      continue;
    }

    if (pendingStatuses.includes(subscription.status as (typeof pendingStatuses)[number])) {
      pushRisk(items, countsByType, {
        type: 'AGED_PENDING_PAYMENT',
        severity: 'medium',
        component: accountName ?? 'Cobro pendiente antiguo',
        accountId: subscription.accountId,
        accountName,
        detail: 'Hay una suscripción pendiente desde hace varios días sin resolución automática.',
        detectedAt: (subscription.nextBillingAt ?? subscription.createdAt).toISOString(),
        suggestedAction: 'Revisar checkout pendiente o estado de activación.',
        linkTo: '/app/sistema/dashboard/ventas-saas',
      });
    }
  }

  for (const change of recentFailedPayments) {
    pushRisk(items, countsByType, {
      type: 'RECENT_FAILED_PAYMENT',
      severity: 'high',
      component: change.subscription?.account?.businessName ?? 'Pago fallido reciente',
      accountId: change.accountId,
      accountName: change.subscription?.account?.businessName ?? null,
      detail: 'Se registró un intento de cobro fallido reciente en la ventana de seguimiento.',
      detectedAt: change.createdAt.toISOString(),
      suggestedAction: 'Validar motivo del rechazo y seguir el caso desde métricas de ventas y suscripciones.',
      linkTo: '/app/sistema/dashboard/ventas-saas',
    });
  }

  for (const webhook of staleWebhooks) {
    pushRisk(items, countsByType, {
      type: 'WEBHOOK_UNPROCESSED',
      severity: 'high',
      component: webhook.account?.businessName ?? `${webhook.provider} webhook`,
      accountId: webhook.accountId ?? null,
      accountName: webhook.account?.businessName ?? null,
      detail: `Webhook ${webhook.provider} sin procesar${webhook.eventType ? ` (${webhook.eventType})` : ''}${webhook.action ? ` · ${webhook.action}` : ''}.`,
      detectedAt: webhook.createdAt.toISOString(),
      suggestedAction: 'Revisar auditoría técnica y cola de procesamiento del proveedor.',
      linkTo: '/app/sistema/configuraciones/auditoria-tecnica',
    });
  }

  for (const entry of recentErrors) {
    pushRisk(items, countsByType, {
      type: 'TECHNICAL_ERROR',
      severity: entry.action.startsWith('ERROR_') ? 'critical' : 'high',
      component: entry.entityType || 'Sistema',
      accountId: null,
      accountName: null,
      detail: `Evento técnico reciente: ${entry.action}.`,
      detectedAt: entry.createdAt.toISOString(),
      suggestedAction: 'Abrir auditoría técnica y revisar el evento antes de que escale.',
      linkTo: '/app/sistema/configuraciones/auditoria-tecnica',
    });
  }

  const backupSummary = await buildSystemBackupSummary(backupRuns, now);
  const latestBackup = backupRuns[0] ?? null;

  if (backupSummary.health.status === 'RED') {
    pushRisk(items, countsByType, {
      type: latestBackup?.status === 'FAILED' ? 'BACKUP_FAILED' : 'BACKUP_OVERDUE',
      severity: 'critical',
      component: 'Backups',
      accountId: null,
      accountName: null,
      detail: backupSummary.health.message,
      detectedAt: latestBackup?.startedAt.toISOString() ?? now.toISOString(),
      suggestedAction: 'Revisar corrida de backups, cron y almacenamiento antes de seguir operando.',
      linkTo: '/app/sistema/configuraciones/backups',
    });
  } else if (backupSummary.health.status === 'YELLOW') {
    pushRisk(items, countsByType, {
      type: latestBackup?.status === 'FAILED' ? 'BACKUP_FAILED' : 'BACKUP_OVERDUE',
      severity: 'high',
      component: 'Backups',
      accountId: null,
      accountName: null,
      detail: backupSummary.health.message,
      detectedAt: latestBackup?.startedAt.toISOString() ?? now.toISOString(),
      suggestedAction: 'Verificar frescura del backup y estado de restauración.',
      linkTo: '/app/sistema/configuraciones/backups',
    });
  }

  const configRisks = [
    {
      key: 'mercadopago',
      label: 'Mercado Pago',
      operational: mercadoPagoConfig.operational,
      warningMessage: mercadoPagoConfig.warningMessage,
      errorMessage: mercadoPagoConfig.errorMessage,
    },
    {
      key: 'rebill',
      label: 'Rebill',
      operational: rebillConfig.operational,
      warningMessage: rebillConfig.warningMessage,
      errorMessage: rebillConfig.errorMessage,
    },
    {
      key: 'smtp',
      label: 'SMTP',
      operational: smtpConfig.operational,
      warningMessage: smtpConfig.warningMessage,
      errorMessage: smtpConfig.errorMessage,
    },
  ];

  for (const configRisk of configRisks) {
    if (configRisk.operational && !configRisk.warningMessage) {
      continue;
    }

    pushRisk(items, countsByType, {
      type: 'CONFIGURATION_INCOMPLETE',
      severity: configRisk.operational ? 'medium' : 'critical',
      component: configRisk.label,
      accountId: null,
      accountName: null,
      detail: configRisk.errorMessage ?? configRisk.warningMessage ?? `${configRisk.label} requiere completar variables críticas.`,
      detectedAt: now.toISOString(),
      suggestedAction: 'Completar o corregir la configuración crítica desde Variables de entorno.',
      linkTo: '/app/sistema/configuraciones/variables-entorno',
    });
  }

  for (const account of inactiveAccounts) {
    pushRisk(items, countsByType, {
      type: 'INACTIVE_ACCOUNT',
      severity: 'low',
      component: account.businessName,
      accountId: account.id,
      accountName: account.businessName,
      detail: 'La cuenta no muestra actividad reciente según el último update operativo disponible.',
      detectedAt: account.updatedAt.toISOString(),
      suggestedAction: 'Revisar adopción o posible churn desde el panel de cuentas.',
      linkTo: '/app/sistema/cuentas',
    });
  }

  const delinquentAccounts = new Set(
    subscriptions
      .filter((subscription) => riskStatusValues.includes(subscription.status as (typeof riskStatusValues)[number]))
      .map((subscription) => subscription.accountId),
  ).size;

  const sortedItems = items.sort(riskComparator).slice(0, 50);
  const critical = sortedItems.filter((item) => item.severity === 'critical').length;
  const high = sortedItems.filter((item) => item.severity === 'high').length;
  const medium = sortedItems.filter((item) => item.severity === 'medium').length;
  const low = sortedItems.filter((item) => item.severity === 'low').length;
  const technicalAlerts = sortedItems.filter((item) => ['WEBHOOK_UNPROCESSED', 'TECHNICAL_ERROR', 'BACKUP_OVERDUE', 'BACKUP_FAILED', 'CONFIGURATION_INCOMPLETE'].includes(item.type)).length;

  return {
    generatedAt: now.toISOString(),
    summary: {
      critical,
      high,
      medium,
      low,
      delinquentAccounts,
      failedPayments: recentFailedPayments.length,
      technicalAlerts,
    },
    countsByType,
    items: sortedItems,
  };
}

export async function getPlatformBarbershopsPerformance(
  db: DbClient = prisma,
  input?: { from?: Date; to?: Date; now?: Date },
) {
  const now = input?.now ?? new Date();
  const from = startOfDay(input?.from ?? subtractDays(now, 29));
  const to = startOfDay(input?.to ?? now);
  const toExclusive = addDays(to, 1);
  const recentActivityThreshold = subtractDays(now, 21);
  const lowActivityThreshold = subtractDays(now, 45);

  const [accounts, appointmentGroups, salesGroups, publicBookingGroups, newClientGroups, activeBarberRows, activeUserRows] = await Promise.all([
    db.cuenta.findMany({
      where: { deletedAt: null },
      select: {
        id: true,
        businessName: true,
        plan: true,
        updatedAt: true,
        subscription: {
          select: {
            status: true,
            updatedAt: true,
            lastPaymentAt: true,
          },
        },
        barberias: {
          select: {
            id: true,
            updatedAt: true,
          },
        },
      },
      orderBy: { businessName: 'asc' },
    }),
    db.turno.groupBy({
      by: ['barberiaId'],
      where: {
        fecha: { gte: from, lt: toExclusive },
      },
      _count: { _all: true },
      _max: { updatedAt: true },
    }),
    db.venta.groupBy({
      by: ['barberiaId'],
      where: {
        fecha: { gte: from, lt: toExclusive },
        estado: { in: ['CONFIRMADA', 'COBRADA', 'COBRADA_PARCIAL'] },
      },
      _count: { _all: true },
      _sum: { total: true },
      _max: { updatedAt: true },
    }),
    db.turno.groupBy({
      by: ['barberiaId'],
      where: {
        createdAt: { gte: from, lt: toExclusive },
        source: 'PUBLIC_LANDING',
      },
      _count: { _all: true },
      _max: { updatedAt: true },
    }),
    db.cliente.groupBy({
      by: ['barberiaId'],
      where: {
        createdAt: { gte: from, lt: toExclusive },
      },
      _count: { _all: true },
      _max: { updatedAt: true },
    }),
    db.barbero.findMany({
      where: {
        activo: true,
        barberia: { cuentaId: { not: null } },
      },
      select: {
        id: true,
        barberiaId: true,
        updatedAt: true,
      },
    }),
    db.usuarioBarberia.findMany({
      where: {
        activo: true,
        barberia: { cuentaId: { not: null } },
      },
      select: {
        usuarioId: true,
        barberiaId: true,
        updatedAt: true,
      },
    }),
  ]);

  const accountByBarbershopId = new Map<string, string>();
  for (const account of accounts) {
    for (const barbershop of account.barberias) {
      accountByBarbershopId.set(barbershop.id, account.id);
    }
  }

  const appointmentsByAccount = new Map<string, { count: number; lastAt: Date | null }>();
  for (const group of appointmentGroups) {
    const accountId = accountByBarbershopId.get(group.barberiaId);
    if (!accountId) {
      continue;
    }

    const current = appointmentsByAccount.get(accountId) ?? { count: 0, lastAt: null };
    current.count += group._count._all;
    if (group._max.updatedAt && (!current.lastAt || group._max.updatedAt > current.lastAt)) {
      current.lastAt = group._max.updatedAt;
    }
    appointmentsByAccount.set(accountId, current);
  }

  const salesByAccount = new Map<string, { count: number; amount: number; lastAt: Date | null }>();
  for (const group of salesGroups) {
    const accountId = accountByBarbershopId.get(group.barberiaId);
    if (!accountId) {
      continue;
    }

    const current = salesByAccount.get(accountId) ?? { count: 0, amount: 0, lastAt: null };
    current.count += group._count._all;
    current.amount += sanitizeAmount(group._sum.total);
    if (group._max.updatedAt && (!current.lastAt || group._max.updatedAt > current.lastAt)) {
      current.lastAt = group._max.updatedAt;
    }
    salesByAccount.set(accountId, current);
  }

  const publicBookingsByAccount = new Map<string, { count: number; lastAt: Date | null }>();
  for (const group of publicBookingGroups) {
    const accountId = accountByBarbershopId.get(group.barberiaId);
    if (!accountId) {
      continue;
    }

    const current = publicBookingsByAccount.get(accountId) ?? { count: 0, lastAt: null };
    current.count += group._count._all;
    if (group._max.updatedAt && (!current.lastAt || group._max.updatedAt > current.lastAt)) {
      current.lastAt = group._max.updatedAt;
    }
    publicBookingsByAccount.set(accountId, current);
  }

  const newClientsByAccount = new Map<string, { count: number; lastAt: Date | null }>();
  for (const group of newClientGroups) {
    const accountId = accountByBarbershopId.get(group.barberiaId);
    if (!accountId) {
      continue;
    }

    const current = newClientsByAccount.get(accountId) ?? { count: 0, lastAt: null };
    current.count += group._count._all;
    if (group._max.updatedAt && (!current.lastAt || group._max.updatedAt > current.lastAt)) {
      current.lastAt = group._max.updatedAt;
    }
    newClientsByAccount.set(accountId, current);
  }

  const activeBarbersByAccount = new Map<string, { ids: Set<string>; lastAt: Date | null }>();
  for (const row of activeBarberRows) {
    const accountId = accountByBarbershopId.get(row.barberiaId);
    if (!accountId) {
      continue;
    }

    const current = activeBarbersByAccount.get(accountId) ?? { ids: new Set<string>(), lastAt: null };
    current.ids.add(row.id);
    if (!current.lastAt || row.updatedAt > current.lastAt) {
      current.lastAt = row.updatedAt;
    }
    activeBarbersByAccount.set(accountId, current);
  }

  const activeUsersByAccount = new Map<string, { ids: Set<string>; lastAt: Date | null }>();
  for (const row of activeUserRows) {
    const accountId = accountByBarbershopId.get(row.barberiaId);
    if (!accountId) {
      continue;
    }

    const current = activeUsersByAccount.get(accountId) ?? { ids: new Set<string>(), lastAt: null };
    current.ids.add(row.usuarioId);
    if (!current.lastAt || row.updatedAt > current.lastAt) {
      current.lastAt = row.updatedAt;
    }
    activeUsersByAccount.set(accountId, current);
  }

  const rows: PlatformBarbershopPerformanceRow[] = accounts.map((account) => {
    const appointments = appointmentsByAccount.get(account.id) ?? { count: 0, lastAt: null };
    const sales = salesByAccount.get(account.id) ?? { count: 0, amount: 0, lastAt: null };
    const publicBookings = publicBookingsByAccount.get(account.id) ?? { count: 0, lastAt: null };
    const newClients = newClientsByAccount.get(account.id) ?? { count: 0, lastAt: null };
    const activeUsers = activeUsersByAccount.get(account.id) ?? { ids: new Set<string>(), lastAt: null };
    const activeBarbers = activeBarbersByAccount.get(account.id) ?? { ids: new Set<string>(), lastAt: null };
    const lastAccessCandidate = [
      account.updatedAt,
      account.subscription?.updatedAt ?? null,
      account.subscription?.lastPaymentAt ?? null,
      appointments.lastAt,
      sales.lastAt,
      publicBookings.lastAt,
      newClients.lastAt,
      activeUsers.lastAt,
      activeBarbers.lastAt,
      ...account.barberias.map((barbershop) => barbershop.updatedAt),
    ].filter((value): value is Date => Boolean(value)).sort((left, right) => right.getTime() - left.getTime())[0] ?? null;

    const operationalSignals = appointments.count + sales.count + publicBookings.count + newClients.count;
    const subscriptionStatus = account.subscription?.status ?? null;
    const subscriptionWarning = Boolean(subscriptionStatus && ['PENDING_PAYMENT', 'GRACE_PERIOD', 'PAST_DUE', 'PAYMENT_FAILED', 'SUSPENDED'].includes(subscriptionStatus));
    const paidAccount = Boolean(subscriptionStatus && paidAccountStatuses.includes(subscriptionStatus as (typeof paidAccountStatuses)[number]));

    let suggestedRisk: BarbershopPerformanceRisk = 'low';
    if ((paidAccount && operationalSignals === 0) || !lastAccessCandidate || lastAccessCandidate < recentActivityThreshold) {
      suggestedRisk = paidAccount ? 'high' : 'medium';
    } else if (subscriptionWarning || operationalSignals <= 3 || lastAccessCandidate < lowActivityThreshold) {
      suggestedRisk = 'medium';
    }

    return {
      accountId: account.id,
      businessName: account.businessName,
      plan: normalizePlan(account.plan),
      subscriptionStatus,
      lastAccessAt: lastAccessCandidate?.toISOString() ?? null,
      activeUsers: activeUsers.ids.size,
      activeBarbers: activeBarbers.ids.size,
      appointmentsCount: appointments.count,
      publicBookingsCount: publicBookings.count,
      salesCount: sales.count,
      operationalAmount: sales.amount,
      newClientsCount: newClients.count,
      suggestedRisk,
    };
  }).sort(accountPerformanceRiskComparator);

  return {
    generatedAt: now.toISOString(),
    period: {
      from: from.toISOString(),
      to: to.toISOString(),
    },
    summary: {
      activeWithUsage: rows.filter((row) => row.suggestedRisk === 'low').length,
      inactiveAccounts: rows.filter((row) => row.appointmentsCount + row.salesCount + row.publicBookingsCount + row.newClientsCount === 0).length,
      appointmentsCount: rows.reduce((total, row) => total + row.appointmentsCount, 0),
      salesCount: rows.reduce((total, row) => total + row.salesCount, 0),
      operationalAmount: rows.reduce((total, row) => total + row.operationalAmount, 0),
      accounts: rows.length,
    },
    items: rows,
  };
}

export async function getPlatformAccountsSummary(db: DbClient = prisma, now = new Date()) {
  const monthStart = startOfMonth(now);
  const monthlyPeriodStart = startOfMonth(addMonths(now, -5));
  const nextMonthStart = addMonths(monthStart, 1);
  const inactivityThreshold = subtractDays(now, 21);

  const [accounts, subscriptions, performance] = await Promise.all([
    db.cuenta.findMany({
      where: { deletedAt: null },
      select: {
        id: true,
        plan: true,
        isActive: true,
        createdAt: true,
      },
      orderBy: { createdAt: 'asc' },
    }),
    db.accountSubscription.findMany({
      select: {
        accountId: true,
        status: true,
        cancelledAt: true,
      },
    }),
    getPlatformBarbershopsPerformance(db, {
      from: subtractDays(now, 29),
      to: now,
      now,
    }),
  ]);

  const planCounts = planCodes.map((plan) => ({
    plan,
    count: accounts.filter((account) => normalizePlan(account.plan) === plan).length,
  }));

  const subscriptionStatusCounts = Array.from(
    subscriptions.reduce<Map<string, number>>((accumulator, subscription) => {
      const key = subscription.status;
      accumulator.set(key, (accumulator.get(key) ?? 0) + 1);
      return accumulator;
    }, new Map()),
  ).sort((left, right) => right[1] - left[1]).map(([status, count]) => ({ status, count }));

  const monthlyBuckets = Array.from({ length: 6 }, (_, index) => startOfMonth(addMonths(monthlyPeriodStart, index)));
  const monthlySignups = monthlyBuckets.map((date) => {
    const key = monthKey(date);
    return {
      month: key,
      label: monthLabel(date),
      count: accounts.filter((account) => monthKey(account.createdAt) === key).length,
    };
  });
  const monthlyCancellations = monthlyBuckets.map((date) => {
    const key = monthKey(date);
    return {
      month: key,
      label: monthLabel(date),
      count: subscriptions.filter((subscription) => subscription.cancelledAt && monthKey(subscription.cancelledAt) === key).length,
    };
  });

  return {
    generatedAt: now.toISOString(),
    summary: {
      total: accounts.length,
      active: accounts.filter((account) => account.isActive).length,
      newThisMonth: accounts.filter((account) => account.createdAt >= monthStart && account.createdAt < nextMonthStart).length,
      inactiveRecent: performance.items.filter((item) => !item.lastAccessAt || new Date(item.lastAccessAt) < inactivityThreshold).length,
      highRisk: performance.items.filter((item) => item.suggestedRisk === 'high').length,
    },
    byPlan: planCounts,
    bySubscriptionStatus: subscriptionStatusCounts,
    monthlySignups,
    monthlyCancellations,
  };
}

export async function getPlatformReferralsSummary(
  db: DbClient = prisma,
  input?: { from?: Date; to?: Date; now?: Date },
) {
  const now = input?.now ?? new Date();
  const from = startOfDay(input?.from ?? subtractDays(now, 29));
  const to = startOfDay(input?.to ?? now);
  const toExclusive = addDays(to, 1);

  const [referralCodes, referrals, ledgerEntries] = await Promise.all([
    db.referralCode.findMany({
      select: {
        id: true,
        active: true,
        referrerId: true,
        accountId: true,
        referrer: {
          select: {
            displayName: true,
            account: {
              select: {
                businessName: true,
                plan: true,
              },
            },
          },
        },
      },
    }),
    db.referral.findMany({
      where: {
        OR: [
          { registeredAt: { gte: from, lt: toExclusive } },
          { activatedAt: { gte: from, lt: toExclusive } },
        ],
      },
      select: {
        id: true,
        referrerId: true,
        referrerAccountId: true,
        referredAccountId: true,
        status: true,
        registeredAt: true,
        activatedAt: true,
        awardedPlan: true,
        initialPlan: true,
        referrer: {
          select: {
            displayName: true,
          },
        },
        referrerAccount: {
          select: {
            businessName: true,
            plan: true,
          },
        },
        referredAccount: {
          select: {
            plan: true,
            subscription: {
              select: {
                recurringAmount: true,
                planPriceAtSubscription: true,
              },
            },
          },
        },
      },
      orderBy: { registeredAt: 'desc' },
    }),
    db.referralPointLedger.findMany({
      where: {
        createdAt: { gte: from, lt: toExclusive },
      },
      select: {
        id: true,
        accountId: true,
        referralId: true,
        type: true,
        points: true,
        createdAt: true,
      },
    }),
  ]);

  const activeCodeAccounts = new Set(referralCodes.filter((code) => code.active && code.accountId).map((code) => code.accountId as string));
  const registeredReferrals = referrals.filter((referral) => referral.registeredAt >= from && referral.registeredAt < toExclusive);
  const convertedStatuses = new Set(['ACTIVE', 'POINTS_AWARDED']);
  const convertedReferrals = referrals.filter((referral) => convertedStatuses.has(referral.status) && referral.activatedAt && referral.activatedAt >= from && referral.activatedAt < toExclusive);

  const pointsAccumulated = ledgerEntries.reduce((total, entry) => total + Math.max(0, entry.points), 0);
  const rewardsGranted = ledgerEntries.filter((entry) => entry.points > 0 && ['REFERRER_REWARD', 'REFERRED_WELCOME_REWARD'].includes(entry.type)).length;
  const generatedAmount = convertedReferrals.reduce((total, referral) => total + estimateRecurringAmount(referral.referredAccount.subscription ?? {}), 0);

  const planTotals = new Map<AccountPlan, number>();
  for (const plan of planCodes) {
    planTotals.set(plan, 0);
  }
  for (const referral of convertedReferrals) {
    const plan = normalizePlan(referral.awardedPlan ?? referral.referredAccount.plan ?? referral.initialPlan);
    planTotals.set(plan, (planTotals.get(plan) ?? 0) + 1);
  }

  const monthlyConversionsMap = new Map<string, number>();
  let cursor = startOfMonth(from);
  const lastMonth = startOfMonth(to);
  while (cursor <= lastMonth) {
    monthlyConversionsMap.set(monthKey(cursor), 0);
    cursor = addMonths(cursor, 1);
  }
  for (const referral of convertedReferrals) {
    if (!referral.activatedAt) {
      continue;
    }
    const key = monthKey(referral.activatedAt);
    monthlyConversionsMap.set(key, (monthlyConversionsMap.get(key) ?? 0) + 1);
  }

  const rankingMap = new Map<string, {
    referrerId: string;
    referrerName: string;
    referrerType: string | null;
    invitedCount: number;
    convertedCount: number;
    points: number;
    rewards: number;
    generatedAmount: number;
    lastReferredAt: Date | null;
  }>();

  for (const referral of registeredReferrals) {
    const rankingKey = referral.referrerId;
    const current = rankingMap.get(rankingKey) ?? {
      referrerId: rankingKey,
      referrerName: referral.referrerAccount?.businessName ?? referral.referrer.displayName,
      referrerType: referral.referrerAccountId ? 'Cuenta' : 'Externo',
      invitedCount: 0,
      convertedCount: 0,
      points: 0,
      rewards: 0,
      generatedAmount: 0,
      lastReferredAt: null,
    };

    current.invitedCount += 1;
    if (!current.lastReferredAt || referral.registeredAt > current.lastReferredAt) {
      current.lastReferredAt = referral.registeredAt;
    }
    rankingMap.set(rankingKey, current);
  }

  for (const referral of convertedReferrals) {
    const rankingKey = referral.referrerId;
    const current = rankingMap.get(rankingKey) ?? {
      referrerId: rankingKey,
      referrerName: referral.referrerAccount?.businessName ?? referral.referrer.displayName,
      referrerType: referral.referrerAccountId ? 'Cuenta' : 'Externo',
      invitedCount: 0,
      convertedCount: 0,
      points: 0,
      rewards: 0,
      generatedAmount: 0,
      lastReferredAt: null,
    };

    current.convertedCount += 1;
    current.generatedAmount += estimateRecurringAmount(referral.referredAccount.subscription ?? {});
    rankingMap.set(rankingKey, current);
  }

  for (const entry of ledgerEntries) {
    const referral = referrals.find((item) => item.id === entry.referralId);
    if (!referral) {
      continue;
    }

    const current = rankingMap.get(referral.referrerId);
    if (!current) {
      continue;
    }

    if (entry.accountId && entry.accountId === referral.referrerAccountId && entry.points > 0) {
      current.points += entry.points;
      if (entry.type === 'REFERRER_REWARD') {
        current.rewards += 1;
      }
    }
  }

  const ranking: PlatformReferralRankingRow[] = Array.from(rankingMap.values())
    .map((item) => ({
      referrerId: item.referrerId,
      referrerName: item.referrerName,
      referrerType: item.referrerType,
      invitedCount: item.invitedCount,
      convertedCount: item.convertedCount,
      conversionRate: item.invitedCount > 0 ? Number(((item.convertedCount / item.invitedCount) * 100).toFixed(1)) : 0,
      points: item.points,
      rewards: item.rewards,
      generatedAmount: item.generatedAmount,
      lastReferredAt: item.lastReferredAt?.toISOString() ?? null,
    }))
    .sort((left, right) => {
      if (right.generatedAmount !== left.generatedAmount) {
        return right.generatedAmount - left.generatedAmount;
      }
      if (right.points !== left.points) {
        return right.points - left.points;
      }
      return left.referrerName.localeCompare(right.referrerName);
    });

  return {
    generatedAt: now.toISOString(),
    period: {
      from: from.toISOString(),
      to: to.toISOString(),
    },
    summary: {
      totalReferrers: referralCodes.length,
      activeReferrers: activeCodeAccounts.size,
      invitedRegistered: registeredReferrals.length,
      invitedConverted: convertedReferrals.length,
      conversionRate: registeredReferrals.length > 0 ? Number(((convertedReferrals.length / registeredReferrals.length) * 100).toFixed(1)) : 0,
      pointsAccumulated,
      rewardsGranted,
      saasGeneratedAmount: generatedAmount,
    },
    referralsByPlan: Array.from(planTotals.entries()).map(([plan, count]) => ({ plan, count })),
    conversionsByMonth: Array.from(monthlyConversionsMap.entries()).map(([month, count]) => ({
      month,
      label: monthLabel(new Date(`${month}-01T00:00:00.000Z`)),
      count,
    })),
    ranking,
  };
}

export function resolvePlatformDashboardDefaultMonths() {
  return 12;
}