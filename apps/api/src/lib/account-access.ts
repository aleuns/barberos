export type AccessDecision = {
  canAccessDashboard: boolean;
  status: string;
  reason: string;
  redirectTo: '/app' | '/payment/pending' | '/payment/suspended' | '/payment/cancelled';
};

type SubscriptionSnapshot = {
  status: string;
  nextBillingAt?: Date | string | null;
  gracePeriodEndsAt?: Date | string | null;
  activatedAt?: Date | string | null;
};

function isValidDate(value?: Date | string | null) {
  if (!value) {
    return null;
  }

  const parsed = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(parsed.getTime())) {
    return null;
  }

  return parsed;
}

export function resolveEffectiveSubscriptionStatus(subscription?: SubscriptionSnapshot | null, now = new Date()) {
  const rawStatus = subscription?.status ?? 'ACTIVE';

  if (!subscription) {
    return rawStatus;
  }

  if (rawStatus === 'TRIAL') {
    const trialEndsAt = isValidDate(subscription.nextBillingAt);
    if (!trialEndsAt || now < trialEndsAt) {
      return rawStatus;
    }

    return 'PENDING_PAYMENT';
  }

  if (!['ACTIVE', 'GRACE_PERIOD'].includes(rawStatus)) {
    return rawStatus;
  }

  const nextBillingAt = isValidDate(subscription.nextBillingAt);
  if (!nextBillingAt || now < nextBillingAt) {
    return rawStatus;
  }

  const gracePeriodEndsAt = isValidDate(subscription.gracePeriodEndsAt);
  if (gracePeriodEndsAt && now <= gracePeriodEndsAt) {
    return 'GRACE_PERIOD';
  }

  return 'PAST_DUE';
}

export function isPreActivationCancelledSubscription(subscription?: SubscriptionSnapshot | null) {
  return subscription?.status === 'CANCELLED' && !isValidDate(subscription.activatedAt);
}

export function buildAccessDecision(account: { isActive: boolean; subscription?: SubscriptionSnapshot | null } | null, now = new Date()): AccessDecision {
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

  const subscriptionStatus = resolveEffectiveSubscriptionStatus(account.subscription, now);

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
    case 'PAUSED':
    case 'SUSPENDED':
      return {
        canAccessDashboard: false,
        status: subscriptionStatus,
        reason: subscriptionStatus === 'PAUSED' ? 'SUBSCRIPTION_PAUSED' : 'SUBSCRIPTION_SUSPENDED',
        redirectTo: '/payment/suspended',
      };
    case 'CANCELLED':
      if (isPreActivationCancelledSubscription(account.subscription)) {
        return {
          canAccessDashboard: false,
          status: subscriptionStatus,
          reason: 'PAYMENT_REQUIRED',
          redirectTo: '/payment/pending',
        };
      }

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