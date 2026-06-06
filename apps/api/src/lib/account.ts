import { FastifyReply, FastifyRequest } from 'fastify';
import { accountAddonCatalog, accountFeatureSchema, type AccountFeature, accountPlanFeatures, type AccountPlan, getAccountPlanLimit } from '@barberos/shared';
import { prisma } from './prisma';
import { resolvePlanCommercialSnapshot } from '../services/plan-catalog.service';
import { buildAccessDecision, resolveEffectiveSubscriptionStatus, type AccessDecision } from './account-access';
import { applyDueSubscriptionTransition } from '../services/account-subscription.service';

export type AccountEntitlements = {
  accountId: string;
  realPlan: AccountPlan;
  effectivePlan: AccountPlan;
  realSubscriptionStatus: string | null;
  effectiveSubscriptionStatus: string;
  accessReason: string;
  accessDecision: AccessDecision;
  overlay: AccessDecision['accessOverlay'] | null;
  limits: {
    branches: number | null;
    barbers: number | null;
    users: number | null;
    clients: number | null;
  };
  features: AccountFeature[];
};

export type AccountLimitKey = 'branches' | 'barbers' | 'users' | 'clients';

type PlanErrorPayload = {
  code: 'PLAN_FEATURE_REQUIRED' | 'PLAN_LIMIT_REACHED';
  message: string;
  feature: string;
  limitKey?: string;
  currentUsage?: number;
  limit?: number;
  realPlan: string;
  effectivePlan: string;
  requiredPlan?: string;
  upgradeCta: {
    label: string;
    target: '/app/configuracion?tab=plan';
  };
};

const defaultUpgradeCta = {
  label: 'Mejorar plan',
  target: '/app/configuracion?tab=plan' as const,
};

const featureRequiredPlanByFeature: Partial<Record<AccountFeature, AccountPlan>> = {
  ACCOUNT_LANDING: 'MULTI_BRANCH',
  PUBLIC_BOOKING: 'MULTI_BRANCH',
  MULTI_BRANCH: 'MULTI_BRANCH',
};

const limitFeatureByKey: Record<AccountLimitKey, string> = {
  branches: 'MULTI_BRANCH',
  barbers: 'BARBERS',
  users: 'USERS',
  clients: 'CLIENTS',
};

const limitRequiredPlanByKey: Partial<Record<AccountLimitKey, AccountPlan>> = {
  branches: 'MULTI_BRANCH',
};

function resolveAccessDeniedMessage(reason: string) {
  switch (reason) {
    case 'ACCOUNT_DELETED':
      return 'La cuenta está eliminada y no puede operar sobre esta función.';
    case 'ACCOUNT_INACTIVE':
      return 'La cuenta está desactivada y no puede operar sobre esta función.';
    case 'PAYMENT_REQUIRED':
      return 'La cuenta no tiene acceso operativo disponible en este momento.';
    case 'SUBSCRIPTION_PAUSED':
      return 'La suscripción está pausada y no puede operar sobre esta función.';
    case 'SUBSCRIPTION_SUSPENDED':
      return 'La suscripción está suspendida y no puede operar sobre esta función.';
    case 'SUBSCRIPTION_CANCELLED':
      return 'La suscripción está cancelada y no puede operar sobre esta función.';
    default:
      return 'La cuenta no tiene acceso operativo disponible en este momento.';
  }
}

function buildPlanFeatureErrorPayload(entitlements: AccountEntitlements, feature: AccountFeature, message: string): PlanErrorPayload {
  return {
    code: 'PLAN_FEATURE_REQUIRED',
    message,
    feature,
    realPlan: entitlements.realPlan,
    effectivePlan: entitlements.effectivePlan,
    requiredPlan: featureRequiredPlanByFeature[feature],
    upgradeCta: defaultUpgradeCta,
  };
}

function buildPlanLimitErrorPayload(input: {
  entitlements: AccountEntitlements;
  limitKey: AccountLimitKey;
  currentUsage: number;
  limit: number;
  message: string;
}): PlanErrorPayload {
  return {
    code: 'PLAN_LIMIT_REACHED',
    message: input.message,
    feature: limitFeatureByKey[input.limitKey],
    limitKey: input.limitKey,
    currentUsage: input.currentUsage,
    limit: input.limit,
    realPlan: input.entitlements.realPlan,
    effectivePlan: input.entitlements.effectivePlan,
    requiredPlan: limitRequiredPlanByKey[input.limitKey],
    upgradeCta: defaultUpgradeCta,
  };
}

export function sendPlanFeatureRequired(reply: FastifyReply, entitlements: AccountEntitlements, feature: AccountFeature, message: string) {
  return reply.code(403).send(buildPlanFeatureErrorPayload(entitlements, feature, message));
}

export function sendPlanLimitReached(
  reply: FastifyReply,
  input: {
    entitlements: AccountEntitlements;
    limitKey: AccountLimitKey;
    currentUsage: number;
    limit: number;
    message: string;
  },
) {
  return reply.code(403).send(buildPlanLimitErrorPayload(input));
}

function resolveEffectivePlan(input: { realPlan: AccountPlan; accessDecision: AccessDecision }) {
  const candidate = input.accessDecision.accessOverlay?.effectivePlan;
  const planCandidate = typeof candidate === 'string' ? candidate : null;

  if (planCandidate === 'INITIAL' || planCandidate === 'PROFESSIONAL' || planCandidate === 'MULTI_BRANCH') {
    return planCandidate;
  }

  return input.realPlan;
}

const legacyPlanCatalogFeatureKeys = new Set([
  'DASHBOARD',
  'AGENDA',
  'CLIENTES',
  'VENTAS',
  'COMPRAS',
  'INVENTARIO',
  'LANDING',
]);

function resolveSnapshotFeatures(snapshot: { featuresJson?: unknown } | null | undefined, fallbackPlan: AccountPlan) {
  if (!Array.isArray(snapshot?.featuresJson)) {
    return accountPlanFeatures[fallbackPlan];
  }

  const rawFeatures = snapshot.featuresJson.filter((item): item is string => typeof item === 'string');
  if (rawFeatures.some((item) => legacyPlanCatalogFeatureKeys.has(item))) {
    return accountPlanFeatures[fallbackPlan];
  }

  const features = rawFeatures
    .map((item) => accountFeatureSchema.safeParse(item))
    .filter((result) => result.success)
    .map((result) => result.data);

  return features.length > 0 ? features : accountPlanFeatures[fallbackPlan];
}

export async function resolveAccountEntitlements(accountId: string, at = new Date()): Promise<AccountEntitlements | null> {
  const baseAccount = await prisma.cuenta.findUnique({
    where: { id: accountId },
    select: {
      id: true,
      plan: true,
      isActive: true,
      deletedAt: true,
      subscription: {
        select: {
          status: true,
          nextBillingAt: true,
          gracePeriodEndsAt: true,
          activatedAt: true,
        },
      },
      accessOverlays: {
        where: { status: 'ACTIVE' },
        orderBy: [{ startsAt: 'desc' }, { createdAt: 'desc' }],
        take: 5,
        select: {
          id: true,
          status: true,
          displayName: true,
          reasonCode: true,
          startsAt: true,
          endsAt: true,
          permanent: true,
          accessStatus: true,
          effectivePlan: true,
        },
      },
    },
  });

  if (!baseAccount) {
    return null;
  }

  let account = baseAccount;
  if (baseAccount.subscription) {
    const updatedSubscription = await applyDueSubscriptionTransition(prisma, baseAccount.id);
    if (updatedSubscription) {
      const refreshed = await prisma.cuenta.findUnique({
        where: { id: baseAccount.id },
        select: {
          id: true,
          plan: true,
          isActive: true,
          deletedAt: true,
          subscription: {
            select: {
              status: true,
              nextBillingAt: true,
              gracePeriodEndsAt: true,
              activatedAt: true,
            },
          },
          accessOverlays: {
            where: { status: 'ACTIVE' },
            orderBy: [{ startsAt: 'desc' }, { createdAt: 'desc' }],
            take: 5,
            select: {
              id: true,
              status: true,
              displayName: true,
              reasonCode: true,
              startsAt: true,
              endsAt: true,
              permanent: true,
              accessStatus: true,
              effectivePlan: true,
            },
          },
        },
      });

      if (refreshed) {
        account = refreshed;
      }
    }
  }

  const accessDecision = buildAccessDecision(account, at);
  const effectivePlan = resolveEffectivePlan({
    realPlan: account.plan,
    accessDecision,
  }) as AccountPlan;
  const [snapshot, addonEntitlements] = await Promise.all([
    resolvePlanCommercialSnapshot(prisma, effectivePlan, at),
    resolveAccountAddonEntitlements(account.id, at),
  ]);
  const features = resolveSnapshotFeatures(snapshot, effectivePlan);

  return {
    accountId: account.id,
    realPlan: account.plan,
    effectivePlan,
    realSubscriptionStatus: account.subscription?.status ?? null,
    effectiveSubscriptionStatus: resolveEffectiveSubscriptionStatus(account.subscription, at),
    accessReason: accessDecision.reason,
    accessDecision,
    overlay: accessDecision.accessOverlay ?? null,
    limits: {
      branches: snapshot.maxBranches === null ? null : snapshot.maxBranches + addonEntitlements.branches,
      barbers: snapshot.maxBarbers === null ? null : snapshot.maxBarbers + addonEntitlements.barbers,
      users: snapshot.maxUsers,
      clients: getAccountPlanLimit(effectivePlan, 'clients'),
    },
    features,
  };
}

export async function resolveAccountAddonEntitlements(accountId: string, at = new Date()) {
  const items = await prisma.accountAddonSubscription.findMany({
    where: {
      accountId,
      status: 'ACTIVE',
      startsAt: { lte: at },
      OR: [
        { endsAt: null },
        { endsAt: { gt: at } },
      ],
    },
    select: {
      code: true,
      quantity: true,
    },
  });

  return items.reduce((accumulator, item) => {
    const catalogEntry = accountAddonCatalog[item.code];
    if (!catalogEntry) {
      return accumulator;
    }

    const quantity = Math.max(1, item.quantity);
    accumulator.branches += (catalogEntry.limitIncrements.branches ?? 0) * quantity;
    accumulator.barbers += (catalogEntry.limitIncrements.barbers ?? 0) * quantity;

    for (const unlock of catalogEntry.unlocks) {
      accumulator.unlocks.add(unlock);
    }

    return accumulator;
  }, {
    branches: 0,
    barbers: 0,
    unlocks: new Set<'AI_RECEPTIONIST' | 'PREMIUM_SUPPORT' | 'CUSTOM_DOMAIN'>(),
  });
}

export async function resolveAccountPlanLimit(plan: AccountPlan, limitKey: 'branches' | 'barbers' | 'users' | 'clients', accountId?: string) {
  if (accountId) {
    const entitlements = await resolveAccountEntitlements(accountId);
    if (entitlements) {
      return entitlements.limits[limitKey];
    }
  }

  if (limitKey === 'clients') {
    return getAccountPlanLimit(plan, 'clients');
  }

  const snapshot = await resolvePlanCommercialSnapshot(prisma, plan);
  const addonEntitlements = accountId ? await resolveAccountAddonEntitlements(accountId) : null;

  switch (limitKey) {
    case 'branches':
      return snapshot.maxBranches === null ? null : snapshot.maxBranches + (addonEntitlements?.branches ?? 0);
    case 'barbers':
      return snapshot.maxBarbers === null ? null : snapshot.maxBarbers + (addonEntitlements?.barbers ?? 0);
    case 'users':
      return snapshot.maxUsers;
    default:
      return null;
  }
}

export async function resolveTenantAccount(request: FastifyRequest) {
  const tenant = request.tenant;
  if (!tenant) {
    return null;
  }

  if (tenant.accountId && (tenant.effectiveAccountPlan || tenant.accountPlan)) {
    return {
      id: tenant.accountId,
      plan: tenant.effectiveAccountPlan ?? tenant.accountPlan,
      realPlan: tenant.accountPlan,
      effectivePlan: tenant.effectiveAccountPlan ?? tenant.accountPlan,
    };
  }

  const barberia = await prisma.barberia.findUnique({
    where: { id: tenant.barberiaId },
    select: {
      cuenta: {
        select: {
          id: true,
          plan: true,
        },
      },
    },
  });

  return barberia?.cuenta
    ? {
        id: barberia.cuenta.id,
        plan: barberia.cuenta.plan,
        realPlan: barberia.cuenta.plan,
        effectivePlan: barberia.cuenta.plan,
      }
    : null;
}

export async function requireAccountFeature(request: FastifyRequest, reply: FastifyReply, feature: AccountFeature, message: string) {
  const tenant = request.tenant;
  if (!tenant?.accountId) {
    return false;
  }

  const entitlements = await resolveAccountEntitlements(tenant.accountId);
  if (!entitlements) {
    return false;
  }

  if (!entitlements.accessDecision.canAccessDashboard) {
    reply.forbidden(resolveAccessDeniedMessage(entitlements.accessReason));
    return true;
  }

  if (!entitlements.features.includes(feature)) {
    sendPlanFeatureRequired(reply, entitlements, feature, message);
    return true;
  }

  return false;
}

export async function enforceAccountLimit(
  request: FastifyRequest,
  reply: FastifyReply,
  limitKey: 'branches' | 'barbers' | 'users' | 'clients',
  currentCount: number,
  message: string,
) {
  const tenant = request.tenant;
  if (!tenant?.accountId) {
    return false;
  }

  const entitlements = await resolveAccountEntitlements(tenant.accountId);
  if (!entitlements) {
    return false;
  }

  if (!entitlements.accessDecision.canAccessDashboard) {
    reply.forbidden(resolveAccessDeniedMessage(entitlements.accessReason));
    return true;
  }

  const limit = entitlements.limits[limitKey];
  if (limit !== null && currentCount >= limit) {
    sendPlanLimitReached(reply, {
      entitlements,
      limitKey,
      currentUsage: currentCount,
      limit,
      message,
    });
    return true;
  }

  return false;
}

export async function getPublicAccountBySlug(slug: string) {
  const account = await prisma.cuenta.findUnique({
    where: { slug },
    include: {
      branding: true,
      barberias: {
        where: { activa: true },
        include: {
          sucursales: {
            where: { activa: true, deleted: false },
            orderBy: { createdAt: 'asc' },
            select: {
              id: true,
              nombre: true,
              direccion: true,
            },
          },
        },
        orderBy: { createdAt: 'asc' },
      },
    },
  });

  if (!account || !account.isActive) {
    return null;
  }

  const entitlements = await resolveAccountEntitlements(account.id);
  const features = new Set(entitlements?.features ?? []);

  return {
    id: account.id,
    slug: account.slug,
    plan: account.plan,
    realPlan: entitlements?.realPlan ?? account.plan,
    effectivePlan: entitlements?.effectivePlan ?? account.plan,
    businessName: account.businessName,
    phone: account.phone,
    features: {
      customBranding: features.has('CUSTOM_BRANDING'),
      publicBooking: features.has('PUBLIC_BOOKING'),
      multiBranch: features.has('MULTI_BRANCH'),
    },
    branding: account.branding
      ? {
          businessName: account.branding.businessName,
          logoUrl: account.branding.logoUrl,
          primaryColor: account.branding.primaryColor,
          loginBackgroundUrl: account.branding.loginBackgroundUrl,
          welcomeText: account.branding.welcomeText,
          publicBookingSlug: account.branding.publicBookingSlug,
          instagramUrl: account.branding.instagramUrl,
          whatsappNumber: account.branding.whatsappNumber,
        }
      : null,
    branches: account.barberias.flatMap((barberia) =>
      barberia.sucursales.map((branch) => ({
        id: branch.id,
        nombre: branch.nombre,
        direccion: branch.direccion,
        barberiaId: barberia.id,
        barberiaNombre: barberia.nombre,
      })),
    ),
  };
}
