export type AccessDecision = {
  canAccessDashboard: boolean;
  status: string;
  reason: string;
  redirectTo: '/app' | '/payment/pending' | '/payment/suspended' | '/payment/cancelled';
};

export function buildAccessDecision(account: { isActive: boolean; subscription?: { status: string } | null } | null): AccessDecision {
  if (!account) {
    return {
      canAccessDashboard: true,
      status: 'LEGACY',
      reason: 'LEGACY_NO_ACCOUNT',
      redirectTo: '/app',
    };
  }

  if (!account.isActive) {
    return {
      canAccessDashboard: false,
      status: 'SUSPENDED',
      reason: 'ACCOUNT_INACTIVE',
      redirectTo: '/payment/suspended',
    };
  }

  const subscriptionStatus = account.subscription?.status ?? 'ACTIVE';

  switch (subscriptionStatus) {
    case 'TRIAL':
    case 'ACTIVE':
    case 'GRACE_PERIOD':
      return {
        canAccessDashboard: true,
        status: subscriptionStatus,
        reason: 'SUBSCRIPTION_OK',
        redirectTo: '/app',
      };
    case 'PENDING_PAYMENT':
    case 'PENDING_ACTIVATION':
    case 'PAST_DUE':
    case 'PAYMENT_FAILED':
      return {
        canAccessDashboard: false,
        status: subscriptionStatus,
        reason: 'PAYMENT_REQUIRED',
        redirectTo: '/payment/pending',
      };
    case 'SUSPENDED':
      return {
        canAccessDashboard: false,
        status: subscriptionStatus,
        reason: 'SUBSCRIPTION_SUSPENDED',
        redirectTo: '/payment/suspended',
      };
    case 'CANCELLED':
      return {
        canAccessDashboard: false,
        status: subscriptionStatus,
        reason: 'SUBSCRIPTION_CANCELLED',
        redirectTo: '/payment/cancelled',
      };
    default:
      return {
        canAccessDashboard: false,
        status: subscriptionStatus,
        reason: 'UNKNOWN_SUBSCRIPTION_STATE',
        redirectTo: '/payment/pending',
      };
  }
}