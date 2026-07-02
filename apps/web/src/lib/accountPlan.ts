import { accountPlanToPaidPlanId, canUseFeature as sharedCanUseFeature, hasAccountFeature, type AccountPlan, type PaidPlanId } from '@barberos/shared';

export type FrontendAccountFeature = 'ADVANCED_INVENTORY' | 'PURCHASING' | 'CUSTOM_BRANDING' | 'PUBLIC_BOOKING' | 'MULTI_BRANCH' | 'ACCOUNT_LANDING' | 'PROFESSIONAL_SERVICE_ASSIGNMENT' | 'MULTI_BRANCH_LANDING';
export type FrontendSubscriptionStatus = 'TRIAL' | 'PENDING_PAYMENT' | 'PENDING_ACTIVATION' | 'ACTIVE' | 'PAUSED' | 'PAST_DUE' | 'GRACE_PERIOD' | 'PAYMENT_FAILED' | 'SUSPENDED' | 'CANCELLED';

type FeatureSource = AccountPlan | null | undefined | {
  plan?: AccountPlan | null;
  effectivePlan?: AccountPlan | null;
  effectiveFeatures?: readonly string[] | null;
};

function resolveSourcePlan(source: FeatureSource) {
  if (!source) {
    return null;
  }

  if (typeof source === 'string') {
    return source;
  }

  return source.effectivePlan ?? source.plan ?? null;
}

export function accountHasFeature(source: FeatureSource, feature: FrontendAccountFeature) {
  if (!source) {
    return true;
  }

  if (typeof source === 'object' && Array.isArray(source.effectiveFeatures)) {
    return source.effectiveFeatures.includes(feature);
  }

  const plan = resolveSourcePlan(source);
  if (!plan) {
    return true;
  }

  return hasAccountFeature(plan, feature);
}

export function canUseFeature(source: FeatureSource, feature: FrontendAccountFeature) {
  if (!source) {
    return true;
  }

  if (typeof source === 'object' && Array.isArray(source.effectiveFeatures)) {
    return source.effectiveFeatures.includes(feature);
  }

  const plan = resolveSourcePlan(source);
  if (!plan) {
    return true;
  }

  return sharedCanUseFeature(plan, feature);
}

export function canManageOwnerWhatsAppSettings(
  source: FeatureSource,
  accessDecision?: { canAccessDashboard?: boolean | null } | null,
) {
  if (!accessDecision?.canAccessDashboard) {
    return false;
  }

  const plan = resolveSourcePlan(source);
  return plan === 'PROFESSIONAL' || plan === 'MULTI_BRANCH';
}

export function getPlanLabelKey(plan: AccountPlan | null | undefined) {
  if (!plan) {
    return null;
  }

  return `auth.register.plans.${plan}`;
}

export function toPaidPlanId(plan: AccountPlan | null | undefined) {
  if (!plan) {
    return null;
  }

  return accountPlanToPaidPlanId(plan);
}

export function resolveCheckoutPlanId(plan: AccountPlan | null | undefined, subscriptionPlan?: AccountPlan | null): PaidPlanId | null {
  const paidSubscriptionPlan = subscriptionPlan ? accountPlanToPaidPlanId(subscriptionPlan) : null;
  if (paidSubscriptionPlan) {
    return paidSubscriptionPlan;
  }

  const paidCurrentPlan = plan ? accountPlanToPaidPlanId(plan) : null;
  if (paidCurrentPlan) {
    return paidCurrentPlan;
  }

  return 'professional_monthly';
}

export function getSubscriptionRedirectPath(status: FrontendSubscriptionStatus | null | undefined, activatedAt?: string | null) {
  switch (status) {
    case 'PENDING_PAYMENT':
    case 'PENDING_ACTIVATION':
    case 'PAST_DUE':
    case 'PAYMENT_FAILED':
      return '/payment/pending';
    case 'SUSPENDED':
    case 'PAUSED':
      return '/payment/suspended';
    case 'CANCELLED':
      return activatedAt ? '/payment/cancelled' : '/payment/pending';
    default:
      return null;
  }
}