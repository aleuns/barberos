export type AccessDecision = {
  canAccessDashboard: boolean;
  status: string;
  reason: string;
  redirectTo: '/app' | '/payment/pending' | '/payment/suspended' | '/payment/cancelled';
  accessOverlay?: {
    status: string;
    displayName: string | null;
    reasonCode: string | null;
    effectivePlan: string | null;
    startsAt: string | null;
    endsAt: string | null;
    permanent: boolean;
  };
};

type AccessOverlaySnapshot = {
  status: string;
  id?: string | null;
  displayName?: string | null;
  reasonCode?: string | null;
  startsAt?: Date | string | null;
  endsAt?: Date | string | null;
  permanent?: boolean | null;
  accessStatus?: string | null;
  effectivePlan?: string | null;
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

function resolveActiveAccessOverlay(overlays?: AccessOverlaySnapshot[] | null, now = new Date()) {
  for (const overlay of overlays ?? []) {
    if (overlay.status !== 'ACTIVE') {
      continue;
    }

    const startsAt = isValidDate(overlay.startsAt);
    if (startsAt && now < startsAt) {
      continue;
    }

    if (!overlay.permanent) {
      const endsAt = isValidDate(overlay.endsAt);
      if (!endsAt || now > endsAt) {
        continue;
      }
    }

    return overlay;
  }

  return null;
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

export function buildAccessDecision(account: { isActive: boolean; deletedAt?: Date | string | null; subscription?: SubscriptionSnapshot | null; accessOverlays?: AccessOverlaySnapshot[] | null } | null, now = new Date()): AccessDecision {
  if (!account) {
    return {
      canAccessDashboard: true,
      status: 'LEGACY',
      reason: 'LEGACY_NO_ACCOUNT',
      redirectTo: '/app',
    };
  }

  if (isValidDate(account.deletedAt)) {
    return {
      canAccessDashboard: false,
      status: 'SUSPENDED',
      reason: 'ACCOUNT_DELETED',
      redirectTo: '/payment/suspended',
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

  const activeOverlay = resolveActiveAccessOverlay(account.accessOverlays, now);
  if (activeOverlay && ['TRIAL', 'ACTIVE', 'GRACE_PERIOD'].includes(activeOverlay.accessStatus ?? 'ACTIVE')) {
    return {
      canAccessDashboard: true,
      status: activeOverlay.accessStatus ?? 'ACTIVE',
      reason: 'ACCESS_OVERLAY',
      redirectTo: '/app',
      accessOverlay: {
        status: activeOverlay.accessStatus ?? 'ACTIVE',
        displayName: activeOverlay.displayName ?? null,
        reasonCode: activeOverlay.reasonCode ?? null,
        effectivePlan: activeOverlay.effectivePlan ?? null,
        startsAt: isValidDate(activeOverlay.startsAt)?.toISOString() ?? null,
        endsAt: isValidDate(activeOverlay.endsAt)?.toISOString() ?? null,
        permanent: activeOverlay.permanent === true,
      },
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