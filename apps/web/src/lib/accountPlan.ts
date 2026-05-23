import { accountPlanToPaidPlanId, canUseFeature as sharedCanUseFeature, hasAccountFeature, type AccountPlan } from '@barberos/shared';

export type FrontendAccountFeature = 'ADVANCED_INVENTORY' | 'PURCHASING' | 'CUSTOM_BRANDING' | 'PUBLIC_BOOKING' | 'MULTI_BRANCH' | 'ACCOUNT_LANDING' | 'PROFESSIONAL_SERVICE_ASSIGNMENT' | 'MULTI_BRANCH_LANDING';
export type FrontendSubscriptionStatus = 'TRIAL' | 'PENDING_PAYMENT' | 'PENDING_ACTIVATION' | 'ACTIVE' | 'PAUSED' | 'PAST_DUE' | 'GRACE_PERIOD' | 'PAYMENT_FAILED' | 'SUSPENDED' | 'CANCELLED';

export function accountHasFeature(plan: AccountPlan | null | undefined, feature: FrontendAccountFeature) {
  if (!plan) {
    return true;
  }

  return hasAccountFeature(plan, feature);
}

export function canUseFeature(plan: AccountPlan | null | undefined, feature: FrontendAccountFeature) {
  if (!plan) {
    return true;
  }

  return sharedCanUseFeature(plan, feature);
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

export function getSubscriptionRedirectPath(status: FrontendSubscriptionStatus | null | undefined) {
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
      return '/payment/cancelled';
    default:
      return null;
  }
}