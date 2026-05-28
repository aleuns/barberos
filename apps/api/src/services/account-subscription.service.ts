import type { PaymentProvider } from '@barberos/shared';
import { Prisma } from '@prisma/client';
import { prisma } from '../lib/prisma';
import { buildBillingWindow } from '../lib/payments';
import { recordSubscriptionEvent } from './plan-catalog.service';

type DbClient = Prisma.TransactionClient | typeof prisma;

type AccountWithSubscription = {
  id: string;
  plan: 'INITIAL' | 'PROFESSIONAL' | 'MULTI_BRANCH';
  subscription: {
    id: string;
    accountId: string;
    plan: 'INITIAL' | 'PROFESSIONAL' | 'MULTI_BRANCH';
    status: 'TRIAL' | 'PENDING_PAYMENT' | 'PENDING_ACTIVATION' | 'ACTIVE' | 'PAUSED' | 'PAST_DUE' | 'GRACE_PERIOD' | 'PAYMENT_FAILED' | 'SUSPENDED' | 'CANCELLED';
    provider: PaymentProvider | null;
    providerReferenceType: 'CHECKOUT_PREFERENCE' | 'PREAPPROVAL' | 'REBILL_SUBSCRIPTION' | null;
    providerReferenceId: string | null;
    providerPaymentId: string | null;
    changeStatus: 'NONE' | 'UPGRADE_PENDING' | 'DOWNGRADE_SCHEDULED' | 'PAUSE_SCHEDULED' | 'CANCELLATION_SCHEDULED' | 'CANCELLED' | 'REACTIVATION_PENDING';
    pendingPlan: 'INITIAL' | 'PROFESSIONAL' | 'MULTI_BRANCH' | null;
    changeEffectiveAt: Date | null;
    cancelAtPeriodEnd: boolean;
    nextBillingAt: Date | null;
    gracePeriodEndsAt: Date | null;
    checkoutUrl: string | null;
    cancelledAt: Date | null;
    lastProviderStatus: string | null;
    recurringAmount: number | null;
    recurringCurrency: string | null;
    recurringInterval: number | null;
    recurringIntervalUnit: string | null;
  } | null;
};

function isChangeDue(subscription: AccountWithSubscription['subscription'], now: Date) {
  if (!subscription || !subscription.changeEffectiveAt) {
    return false;
  }

  return subscription.changeEffectiveAt.getTime() <= now.getTime();
}

export async function recordAccountSubscriptionChange(
  db: DbClient,
  input: {
    accountId: string;
    subscriptionId?: string | null;
    type: 'UPGRADE' | 'DOWNGRADE' | 'CANCELLATION' | 'REACTIVATION' | 'WEBHOOK_SYNC' | 'PAYMENT_APPROVED' | 'PAYMENT_FAILED' | 'REPLACED';
    status?: 'NONE' | 'UPGRADE_PENDING' | 'DOWNGRADE_SCHEDULED' | 'PAUSE_SCHEDULED' | 'CANCELLATION_SCHEDULED' | 'CANCELLED' | 'REACTIVATION_PENDING' | null;
    fromPlan?: 'INITIAL' | 'PROFESSIONAL' | 'MULTI_BRANCH' | null;
    toPlan?: 'INITIAL' | 'PROFESSIONAL' | 'MULTI_BRANCH' | null;
    fromProviderReferenceId?: string | null;
    toProviderReferenceId?: string | null;
    effectiveAt?: Date | null;
    note?: string | null;
    payloadJson?: Prisma.InputJsonValue;
    processedAt?: Date | null;
  },
) {
  return db.accountSubscriptionChange.create({
    data: {
      accountId: input.accountId,
      subscriptionId: input.subscriptionId ?? null,
      type: input.type,
      status: input.status ?? null,
      fromPlan: input.fromPlan ?? null,
      toPlan: input.toPlan ?? null,
      fromProviderReferenceId: input.fromProviderReferenceId ?? null,
      toProviderReferenceId: input.toProviderReferenceId ?? null,
      effectiveAt: input.effectiveAt ?? null,
      note: input.note ?? null,
      payloadJson: input.payloadJson,
      processedAt: input.processedAt ?? null,
    },
  });
}

export async function applyDueSubscriptionTransition(db: DbClient, accountId: string, now = new Date()) {
  const account = await db.cuenta.findUnique({
    where: { id: accountId },
    include: { subscription: true },
  }) as AccountWithSubscription | null;

  if (!account?.subscription || !isChangeDue(account.subscription, now)) {
    return null;
  }

  const subscription = account.subscription;
  if (!subscription.pendingPlan && subscription.changeStatus !== 'CANCELLATION_SCHEDULED') {
    if (subscription.changeStatus !== 'PAUSE_SCHEDULED') {
      return null;
    }
  }

  if (subscription.changeStatus === 'PAUSE_SCHEDULED') {
    const updated = await db.accountSubscription.update({
      where: { id: subscription.id },
      data: {
        status: 'PAUSED',
        changeStatus: 'NONE',
        pendingPlan: null,
        changeEffectiveAt: null,
        cancelAtPeriodEnd: false,
        pauseRequestedAt: subscription.changeEffectiveAt,
        pausedAt: now,
        lastProviderStatus: 'pause_applied',
        nextBillingAt: null,
        gracePeriodEndsAt: null,
      },
    });

    await db.cuenta.update({
      where: { id: account.id },
      data: { isActive: false },
    });

    await recordAccountSubscriptionChange(db, {
      accountId: account.id,
      subscriptionId: subscription.id,
      type: 'CANCELLATION',
      status: 'NONE',
      fromPlan: subscription.plan,
      toPlan: subscription.plan,
      fromProviderReferenceId: subscription.providerReferenceId,
      toProviderReferenceId: subscription.providerReferenceId,
      effectiveAt: now,
      note: 'scheduled_pause_applied',
      processedAt: now,
    });

    await recordSubscriptionEvent(db, {
      accountId: account.id,
      subscriptionId: subscription.id,
      eventType: 'PLAN_PAUSED',
      fromPlanCode: subscription.plan,
      toPlanCode: subscription.plan,
      provider: subscription.provider ?? null,
      providerReferenceId: subscription.providerReferenceId,
    });

    return null;
  }

  if (subscription.changeStatus === 'DOWNGRADE_SCHEDULED' && subscription.pendingPlan) {
    if (subscription.provider === 'REBILL' && subscription.providerReferenceType === 'REBILL_SUBSCRIPTION' && subscription.providerReferenceId) {
      const { executeRebillScheduledPlanChange } = await import('./rebill-subscriptions.service');
      const executed = await executeRebillScheduledPlanChange({
        subscriptionId: subscription.id,
        now,
      });

      return executed?.subscription ?? null;
    }

    const targetPlan = subscription.pendingPlan;
    const billingWindow = targetPlan === 'INITIAL' ? null : buildBillingWindow(now);

    await db.cuenta.update({
      where: { id: account.id },
      data: { plan: targetPlan },
    });

    const updated = await db.accountSubscription.update({
      where: { id: subscription.id },
      data: {
        plan: targetPlan,
        status: targetPlan === 'INITIAL' ? 'TRIAL' : 'ACTIVE',
        provider: targetPlan === 'INITIAL' ? null : subscription.provider,
        providerReferenceType: targetPlan === 'INITIAL' ? null : subscription.providerReferenceType,
        providerReferenceId: targetPlan === 'INITIAL' ? null : subscription.providerReferenceId,
        providerPaymentId: targetPlan === 'INITIAL' ? null : subscription.providerPaymentId,
        changeStatus: 'NONE',
        pendingPlan: null,
        changeEffectiveAt: null,
        cancelAtPeriodEnd: false,
        checkoutUrl: null,
        cancelledAt: targetPlan === 'INITIAL' ? now : subscription.cancelledAt,
        lastProviderStatus: targetPlan === 'INITIAL' ? 'downgrade_to_initial_applied' : 'downgrade_applied',
        nextBillingAt: billingWindow?.nextBillingAt ?? null,
        gracePeriodEndsAt: billingWindow?.gracePeriodEndsAt ?? null,
        recurringAmount: targetPlan === 'INITIAL' ? null : subscription.recurringAmount,
        recurringCurrency: targetPlan === 'INITIAL' ? null : subscription.recurringCurrency,
        recurringInterval: targetPlan === 'INITIAL' ? null : subscription.recurringInterval,
        recurringIntervalUnit: targetPlan === 'INITIAL' ? null : subscription.recurringIntervalUnit,
      },
    });

    await recordAccountSubscriptionChange(db, {
      accountId: account.id,
      subscriptionId: subscription.id,
      type: 'DOWNGRADE',
      status: 'NONE',
      fromPlan: subscription.plan,
      toPlan: targetPlan,
      fromProviderReferenceId: subscription.providerReferenceId,
      toProviderReferenceId: updated.providerReferenceId,
      effectiveAt: now,
      note: 'scheduled_downgrade_applied',
      processedAt: now,
    });

    await recordSubscriptionEvent(db, {
      accountId: account.id,
      subscriptionId: subscription.id,
      eventType: 'PLAN_DOWNGRADED_APPLIED',
      fromPlanCode: subscription.plan,
      toPlanCode: targetPlan,
      provider: updated.provider ?? null,
      providerReferenceId: updated.providerReferenceId,
    });

    return updated;
  }

  if (subscription.changeStatus === 'CANCELLATION_SCHEDULED') {
    await db.cuenta.update({
      where: { id: account.id },
      data: { plan: 'INITIAL', isActive: false },
    });

    const updated = await db.accountSubscription.update({
      where: { id: subscription.id },
      data: {
        plan: 'INITIAL',
        status: 'TRIAL',
        provider: null,
        providerReferenceType: null,
        providerReferenceId: null,
        providerPaymentId: null,
        changeStatus: 'CANCELLED',
        pendingPlan: null,
        changeEffectiveAt: null,
        cancelAtPeriodEnd: false,
        checkoutUrl: null,
        cancelledAt: now,
        lastProviderStatus: 'cancellation_applied',
        nextBillingAt: null,
        gracePeriodEndsAt: null,
        recurringAmount: null,
        recurringCurrency: null,
        recurringInterval: null,
        recurringIntervalUnit: null,
      },
    });

    await recordAccountSubscriptionChange(db, {
      accountId: account.id,
      subscriptionId: subscription.id,
      type: 'CANCELLATION',
      status: 'CANCELLED',
      fromPlan: subscription.plan,
      toPlan: 'INITIAL',
      fromProviderReferenceId: subscription.providerReferenceId,
      effectiveAt: now,
      note: 'scheduled_cancellation_applied',
      processedAt: now,
    });

    await recordSubscriptionEvent(db, {
      accountId: account.id,
      subscriptionId: subscription.id,
      eventType: 'CANCELLATION_APPLIED',
      fromPlanCode: subscription.plan,
      toPlanCode: 'INITIAL',
      provider: subscription.provider ?? null,
      providerReferenceId: subscription.providerReferenceId,
    });

    return updated;
  }

  return null;
}