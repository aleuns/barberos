import { Prisma } from '@prisma/client';
import { prisma } from '../lib/prisma';
import { recordAccountSubscriptionChange } from './account-subscription.service';
import { getRebillPlanConfig, type RebillBillingCycle } from './rebill-plan-config.service';
import {
  getSubscription,
  patchSubscription,
  patchSubscriptionPlan,
  type RebillSubscriptionPatchBody,
} from './rebill-api.service';
import { resolveRebillRuntimeConfig } from './rebill-config.service';
import { listPlanCatalog, resolvePlanCommercialSnapshot } from './plan-catalog.service';

type AccountPlan = 'INITIAL' | 'PROFESSIONAL' | 'MULTI_BRANCH';
type AccountSubscriptionStatus = 'TRIAL' | 'PENDING_PAYMENT' | 'PENDING_ACTIVATION' | 'ACTIVE' | 'PAUSED' | 'PAST_DUE' | 'GRACE_PERIOD' | 'PAYMENT_FAILED' | 'SUSPENDED' | 'CANCELLED';
type AccountPlanChangeStatus = 'NONE' | 'UPGRADE_PENDING' | 'DOWNGRADE_SCHEDULED' | 'PAUSE_SCHEDULED' | 'CANCELLATION_SCHEDULED' | 'CANCELLED' | 'REACTIVATION_PENDING';
type RebillRemoteStatus = 'active' | 'paused' | 'retrying' | 'defaulted' | 'cancelled' | 'finished' | 'processing';
type RebillReconciliationIssue = 'UNKNOWN_REMOTE_PLAN' | null;
type RebillReconciliationCandidate = {
  id: string;
  accountId: string;
  status: AccountSubscriptionStatus;
  providerReferenceId: string | null;
  changeStatus: AccountPlanChangeStatus;
  pendingPlan: AccountPlan | null;
  lastProviderStatus: string | null;
};

type ManagedRebillAccount = {
  id: string;
  plan: AccountPlan;
  subscription: {
    id: string;
    accountId: string;
    plan: AccountPlan;
    status: AccountSubscriptionStatus;
    provider: 'REBILL' | 'MERCADO_PAGO' | 'MANUAL' | null;
    providerReferenceType: 'CHECKOUT_PREFERENCE' | 'PREAPPROVAL' | 'REBILL_SUBSCRIPTION' | null;
    providerReferenceId: string | null;
    providerPaymentId: string | null;
    changeStatus: AccountPlanChangeStatus;
    pendingPlan: AccountPlan | null;
    changeEffectiveAt: Date | null;
    cancelAtPeriodEnd: boolean;
    nextBillingAt: Date | null;
    currentPeriodEnd?: Date | null;
    lastProviderStatus: string | null;
    countryCode: string;
  };
};

type RebillSubscriptionSummary = {
  id: string | null;
  status: RebillRemoteStatus | null;
  statusDetail: string | null;
  plan: {
    id: string | null;
    title: string | null;
    amount: number | null;
    currency: string | null;
    frequency: {
      period: string | null;
      count: number | null;
    } | null;
    repetitions: number | null;
  } | null;
  amount: number | null;
  currency: string | null;
  nextChargeDate: Date | null;
  providerUpdatedAt: Date | null;
  raw: Record<string, unknown>;
};

export type NormalizedRebillSubscriptionState = {
  internalStatus: AccountSubscriptionStatus;
  remoteStatus: RebillRemoteStatus | null;
  remoteStatusDetail: string | null;
  remotePlanId: string | null;
  remotePlanTitle: string | null;
  remoteAmount: number | null;
  remoteCurrency: string | null;
  remoteNextChargeDate: Date | null;
  providerUpdatedAt: Date | null;
};

type RebillImmediatePlanChangeType = 'UPGRADE' | 'DOWNGRADE';

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : null;
}

function asString(value: unknown): string | null {
  if (typeof value === 'string') {
    const trimmed = value.trim();
    return trimmed.length > 0 ? trimmed : null;
  }

  if (typeof value === 'number' && Number.isFinite(value)) {
    return String(value);
  }

  return null;
}

function asNumber(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return value;
  }

  if (typeof value === 'string' && value.trim()) {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  }

  return null;
}

function parseDate(value: unknown) {
  const raw = asString(value);
  if (!raw) {
    return null;
  }

  const parsed = new Date(raw);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function extractLocalizedText(value: unknown) {
  if (typeof value === 'string') {
    return value.trim() || null;
  }

  if (!Array.isArray(value)) {
    return null;
  }

  for (const entry of value) {
    const record = asRecord(entry);
    const text = asString(record?.text);
    if (text) {
      return text;
    }
  }

  return null;
}

function summarizeRemoteSubscription(remote: Record<string, unknown>): RebillSubscriptionSummary {
  const plan = asRecord(remote.plan);
  const frequency = asRecord(plan?.frequency);

  return {
    id: asString(remote.id),
    status: (asString(remote.status)?.toLowerCase() ?? null) as RebillRemoteStatus | null,
    statusDetail: asString(remote.statusDetail),
    plan: plan
      ? {
          id: asString(plan.id),
          title: extractLocalizedText(plan.title) ?? asString(plan.title),
          amount: asNumber(plan.amount),
          currency: asString(plan.currency),
          frequency: frequency
            ? {
                period: asString(frequency.period) ?? asString(frequency.type),
                count: asNumber(frequency.count) ?? asNumber(frequency.quantity),
              }
            : null,
          repetitions: asNumber(plan.repetitions),
        }
      : null,
    amount: asNumber(remote.amount),
    currency: asString(remote.currency),
    nextChargeDate: parseDate(remote.nextChargeDate),
    providerUpdatedAt: parseDate(remote.updatedAt),
    raw: remote,
  };
}

function toJsonValue(value: unknown) {
  return JSON.parse(JSON.stringify(value ?? null)) as Prisma.InputJsonValue;
}

function mapRemoteStatus(input: { remoteStatus: RebillRemoteStatus | null; currentStatus?: AccountSubscriptionStatus | null }) {
  switch (input.remoteStatus) {
    case 'active':
      return 'ACTIVE' as const;
    case 'paused':
      return 'PAUSED' as const;
    case 'retrying':
      return 'PAST_DUE' as const;
    case 'defaulted':
      return 'SUSPENDED' as const;
    case 'cancelled':
    case 'finished':
      return 'CANCELLED' as const;
    case 'processing':
      return input.currentStatus ?? 'PENDING_ACTIVATION';
    default:
      return input.currentStatus ?? 'PENDING_ACTIVATION';
  }
}

export function normalizeRebillSubscriptionState(input: { remote: Record<string, unknown>; currentStatus?: AccountSubscriptionStatus | null }): NormalizedRebillSubscriptionState {
  const summary = summarizeRemoteSubscription(input.remote);

  return {
    internalStatus: mapRemoteStatus({ remoteStatus: summary.status, currentStatus: input.currentStatus }),
    remoteStatus: summary.status,
    remoteStatusDetail: summary.statusDetail,
    remotePlanId: summary.plan?.id ?? null,
    remotePlanTitle: summary.plan?.title ?? null,
    remoteAmount: summary.amount ?? summary.plan?.amount ?? null,
    remoteCurrency: summary.currency ?? summary.plan?.currency ?? null,
    remoteNextChargeDate: summary.nextChargeDate,
    providerUpdatedAt: summary.providerUpdatedAt,
  };
}

export async function fetchRebillSubscriptionById(subscriptionId: string, currentStatus?: AccountSubscriptionStatus | null) {
  const remote = await getSubscription(subscriptionId);
  return {
    remote,
    normalized: normalizeRebillSubscriptionState({ remote, currentStatus }),
  };
}

export async function updateRebillSubscription(subscriptionId: string, body: RebillSubscriptionPatchBody, currentStatus?: AccountSubscriptionStatus | null) {
  const remote = await patchSubscription(subscriptionId, body);
  return {
    remote,
    normalized: normalizeRebillSubscriptionState({ remote, currentStatus }),
  };
}

export async function updateRebillSubscriptionPlan(subscriptionId: string, body: { planId: string }, currentStatus?: AccountSubscriptionStatus | null) {
  const remote = await patchSubscriptionPlan(subscriptionId, body);
  return {
    remote,
    normalized: normalizeRebillSubscriptionState({ remote, currentStatus }),
  };
}

async function resolveRebillTargetRemotePlan(input: {
  targetPlan: AccountPlan;
  billingCycle: RebillBillingCycle;
  currentCurrency?: string | null;
}) {
  const runtimeConfig = await resolveRebillRuntimeConfig();
  const targetPlanSnapshot = await resolvePlanCommercialSnapshot(prisma, input.targetPlan, new Date(), input.billingCycle);
  const planConfig = await getRebillPlanConfig({
    code: targetPlanSnapshot.code,
    name: targetPlanSnapshot.name,
    description: targetPlanSnapshot.description,
    active: targetPlanSnapshot.active,
    currency: targetPlanSnapshot.currency,
    monthlyAmount: targetPlanSnapshot.monthlyAmount,
    annualAmount: targetPlanSnapshot.annualAmount,
    id: targetPlanSnapshot.planId,
  });
  const cycleConfig = planConfig[input.billingCycle];
  const remotePlanId = runtimeConfig.environment === 'production'
    ? cycleConfig.remotePlanIdProduction
    : cycleConfig.remotePlanIdSandbox;

  if (!remotePlanId) {
    throw new Error(`Rebill no tiene un plan remoto sincronizado para ${input.targetPlan} (${input.billingCycle}) en ${runtimeConfig.environment}.`);
  }

  const currentCurrency = asString(input.currentCurrency)?.toUpperCase() ?? null;
  if (currentCurrency) {
    const matchingCurrency = cycleConfig.currencies.find((entry) => entry.enabled && entry.currency === currentCurrency);
    if (!matchingCurrency) {
      throw new Error(`El plan destino no tiene una configuración Rebill activa para la moneda ${currentCurrency}.`);
    }
  }

  return {
    remotePlanId,
    targetPlanSnapshot,
  };
}

export async function resolveLocalPlanFromRebillRemotePlanId(remotePlanId: string) {
  const runtimeConfig = await resolveRebillRuntimeConfig();
  const plans = await listPlanCatalog(prisma, { activeOnly: false, includeHistory: false });

  for (const plan of plans) {
    const config = await getRebillPlanConfig(plan);
    for (const cycle of ['monthly', 'annual'] as const) {
      const configuredRemotePlanId = runtimeConfig.environment === 'production'
        ? config[cycle].remotePlanIdProduction
        : config[cycle].remotePlanIdSandbox;

      if (configuredRemotePlanId === remotePlanId) {
        return {
          plan: plan.code,
          billingCycle: cycle,
        };
      }
    }
  }

  return null;
}

function assertManagedRebillSubscription(account: ManagedRebillAccount) {
  if (account.subscription.provider !== 'REBILL') {
    throw new Error('La suscripción actual no usa Rebill.');
  }

  if (account.subscription.providerReferenceType !== 'REBILL_SUBSCRIPTION' || !account.subscription.providerReferenceId) {
    throw new Error('La suscripción actual no tiene referencia remota válida en Rebill.');
  }

  return account.subscription.providerReferenceId;
}

async function updateChangePayload(changeId: string, payload: Prisma.InputJsonValue) {
  await prisma.accountSubscriptionChange.update({
    where: { id: changeId },
    data: {
      payloadJson: payload,
    },
  });
}

export async function requestRebillSubscriptionCancellationNow(input: {
  account: ManagedRebillAccount;
  actorUserId: string;
  reason?: string | null;
}) {
  const remoteSubscriptionId = assertManagedRebillSubscription(input.account);
  const snapshot = await fetchRebillSubscriptionById(remoteSubscriptionId, input.account.subscription.status);

  if (['cancelled', 'finished'].includes(snapshot.normalized.remoteStatus ?? '')) {
    throw new Error('La suscripción ya está cancelada en Rebill.');
  }

  const change = await recordAccountSubscriptionChange(prisma, {
    accountId: input.account.id,
    subscriptionId: input.account.subscription.id,
    type: 'CANCELLATION',
    status: input.account.subscription.changeStatus,
    fromPlan: input.account.plan,
    toPlan: 'INITIAL',
    fromProviderReferenceId: remoteSubscriptionId,
    toProviderReferenceId: remoteSubscriptionId,
    effectiveAt: new Date(),
    note: 'rebill_cancel_now_requested',
    payloadJson: toJsonValue({
      action: 'cancel_now',
      actorUserId: input.actorUserId,
      reason: input.reason ?? null,
      remoteSnapshot: snapshot.remote,
      request: {
        status: 'cancelled',
      },
    }),
  });

  const response = await updateRebillSubscription(remoteSubscriptionId, { status: 'cancelled' }, input.account.subscription.status);
  await prisma.accountSubscription.update({
    where: { id: input.account.subscription.id },
    data: {
      lastProviderStatus: response.normalized.remoteStatus ?? 'cancel_requested',
      changeReason: input.reason ?? 'rebill_cancel_now_requested',
      checkoutUrl: null,
    },
  });

  await updateChangePayload(change.id, toJsonValue({
    action: 'cancel_now',
    actorUserId: input.actorUserId,
    reason: input.reason ?? null,
    remoteSnapshot: snapshot.remote,
    request: {
      status: 'cancelled',
    },
    response: response.remote,
  }));

  return {
    changeId: change.id,
    remote: response.remote,
    normalized: response.normalized,
  };
}

export async function requestRebillSubscriptionPause(input: {
  account: ManagedRebillAccount;
  actorUserId: string;
  reason?: string | null;
}) {
  const remoteSubscriptionId = assertManagedRebillSubscription(input.account);
  const snapshot = await fetchRebillSubscriptionById(remoteSubscriptionId, input.account.subscription.status);

  if (['cancelled', 'finished'].includes(snapshot.normalized.remoteStatus ?? '')) {
    throw new Error('La suscripción ya no admite pausa en Rebill.');
  }

  const change = await recordAccountSubscriptionChange(prisma, {
    accountId: input.account.id,
    subscriptionId: input.account.subscription.id,
    type: 'WEBHOOK_SYNC',
    status: 'PAUSE_SCHEDULED',
    fromPlan: input.account.plan,
    toPlan: input.account.plan,
    fromProviderReferenceId: remoteSubscriptionId,
    toProviderReferenceId: remoteSubscriptionId,
    effectiveAt: new Date(),
    note: 'rebill_pause_requested',
    payloadJson: toJsonValue({
      action: 'pause',
      actorUserId: input.actorUserId,
      reason: input.reason ?? null,
      remoteSnapshot: snapshot.remote,
      request: {
        status: 'paused',
      },
    }),
  });

  const response = await updateRebillSubscription(remoteSubscriptionId, { status: 'paused' }, input.account.subscription.status);
  await prisma.accountSubscription.update({
    where: { id: input.account.subscription.id },
    data: {
      changeStatus: 'PAUSE_SCHEDULED',
      changeEffectiveAt: null,
      cancelAtPeriodEnd: false,
      pauseRequestedAt: new Date(),
      lastProviderStatus: response.normalized.remoteStatus ?? 'pause_requested',
      changeReason: input.reason ?? 'rebill_pause_requested',
      checkoutUrl: null,
    },
  });

  await updateChangePayload(change.id, toJsonValue({
    action: 'pause',
    actorUserId: input.actorUserId,
    reason: input.reason ?? null,
    remoteSnapshot: snapshot.remote,
    request: {
      status: 'paused',
    },
    response: response.remote,
  }));

  return {
    changeId: change.id,
    remote: response.remote,
    normalized: response.normalized,
  };
}

export async function requestRebillSubscriptionReactivation(input: {
  account: ManagedRebillAccount;
  actorUserId: string;
  reason?: string | null;
}) {
  const remoteSubscriptionId = assertManagedRebillSubscription(input.account);

  if (input.account.subscription.changeStatus === 'CANCELLATION_SCHEDULED' && input.account.subscription.cancelAtPeriodEnd) {
    const updated = await prisma.accountSubscription.update({
      where: { id: input.account.subscription.id },
      data: {
        changeStatus: 'NONE',
        pendingPlan: null,
        changeEffectiveAt: null,
        cancelAtPeriodEnd: false,
        lastProviderStatus: 'rebill_cancellation_schedule_cleared',
      },
    });

    await recordAccountSubscriptionChange(prisma, {
      accountId: input.account.id,
      subscriptionId: input.account.subscription.id,
      type: 'REACTIVATION',
      status: 'REACTIVATION_PENDING',
      fromPlan: input.account.plan,
      toPlan: input.account.plan,
      fromProviderReferenceId: remoteSubscriptionId,
      toProviderReferenceId: remoteSubscriptionId,
      note: 'rebill_cancel_period_end_cleared',
      payloadJson: toJsonValue({
        action: 'clear_local_cancellation_schedule',
        actorUserId: input.actorUserId,
        reason: input.reason ?? null,
      }),
      processedAt: new Date(),
    });

    return {
      localOnly: true,
      subscription: updated,
    };
  }

  const snapshot = await fetchRebillSubscriptionById(remoteSubscriptionId, input.account.subscription.status);
  if (!['paused', 'retrying'].includes(snapshot.normalized.remoteStatus ?? '')) {
    throw new Error('La suscripción no puede reactivarse desde su estado remoto actual.');
  }

  const change = await recordAccountSubscriptionChange(prisma, {
    accountId: input.account.id,
    subscriptionId: input.account.subscription.id,
    type: 'REACTIVATION',
    status: 'REACTIVATION_PENDING',
    fromPlan: input.account.plan,
    toPlan: input.account.plan,
    fromProviderReferenceId: remoteSubscriptionId,
    toProviderReferenceId: remoteSubscriptionId,
    note: 'rebill_reactivation_requested',
    payloadJson: toJsonValue({
      action: 'reactivate',
      actorUserId: input.actorUserId,
      reason: input.reason ?? null,
      remoteSnapshot: snapshot.remote,
      request: {
        status: 'active',
      },
    }),
  });

  const response = await updateRebillSubscription(remoteSubscriptionId, { status: 'active' }, input.account.subscription.status);
  await prisma.accountSubscription.update({
    where: { id: input.account.subscription.id },
    data: {
      changeStatus: 'REACTIVATION_PENDING',
      pendingPlan: null,
      changeEffectiveAt: null,
      cancelAtPeriodEnd: false,
      lastProviderStatus: response.normalized.remoteStatus ?? 'reactivation_requested',
      changeReason: input.reason ?? 'rebill_reactivation_requested',
    },
  });

  await updateChangePayload(change.id, toJsonValue({
    action: 'reactivate',
    actorUserId: input.actorUserId,
    reason: input.reason ?? null,
    remoteSnapshot: snapshot.remote,
    request: {
      status: 'active',
    },
    response: response.remote,
  }));

  return {
    changeId: change.id,
    remote: response.remote,
    normalized: response.normalized,
  };
}

export async function requestRebillSubscriptionPlanChangeImmediate(input: {
  account: ManagedRebillAccount;
  actorUserId: string;
  targetPlan: AccountPlan;
  billingCycle: RebillBillingCycle;
  changeType: RebillImmediatePlanChangeType;
  reason?: string | null;
}) {
  const remoteSubscriptionId = assertManagedRebillSubscription(input.account);
  const snapshot = await fetchRebillSubscriptionById(remoteSubscriptionId, input.account.subscription.status);

  if (['cancelled', 'finished'].includes(snapshot.normalized.remoteStatus ?? '')) {
    throw new Error('La suscripción remota no admite cambio de plan en su estado actual.');
  }

  const target = await resolveRebillTargetRemotePlan({
    targetPlan: input.targetPlan,
    billingCycle: input.billingCycle,
    currentCurrency: snapshot.normalized.remoteCurrency,
  });

  if (snapshot.normalized.remotePlanId === target.remotePlanId && input.account.plan === input.targetPlan) {
    throw new Error('La suscripción ya usa el plan remoto de destino.');
  }

  const change = await recordAccountSubscriptionChange(prisma, {
    accountId: input.account.id,
    subscriptionId: input.account.subscription.id,
    type: input.changeType,
    status: input.changeType === 'UPGRADE' ? 'UPGRADE_PENDING' : input.account.subscription.changeStatus,
    fromPlan: input.account.plan,
    toPlan: input.targetPlan,
    fromProviderReferenceId: remoteSubscriptionId,
    toProviderReferenceId: remoteSubscriptionId,
    effectiveAt: new Date(),
    note: 'rebill_plan_switch_immediate_requested',
    payloadJson: toJsonValue({
      action: 'plan_switch_immediate',
      actorUserId: input.actorUserId,
      reason: input.reason ?? null,
      targetPlan: input.targetPlan,
      billingCycle: input.billingCycle,
      remoteSnapshot: snapshot.remote,
      request: {
        planId: target.remotePlanId,
      },
    }),
  });

  const response = await updateRebillSubscriptionPlan(remoteSubscriptionId, { planId: target.remotePlanId }, input.account.subscription.status);
  await prisma.accountSubscription.update({
    where: { id: input.account.subscription.id },
    data: {
      changeStatus: input.changeType === 'UPGRADE' ? 'UPGRADE_PENDING' : input.account.subscription.changeStatus,
      pendingPlan: input.targetPlan,
      changeEffectiveAt: null,
      cancelAtPeriodEnd: false,
      checkoutUrl: null,
      lastProviderStatus: response.normalized.remoteStatus ?? 'rebill_plan_switch_immediate_requested',
      changeReason: input.reason ?? 'rebill_plan_switch_immediate',
    },
  });

  await updateChangePayload(change.id, toJsonValue({
    action: 'plan_switch_immediate',
    actorUserId: input.actorUserId,
    reason: input.reason ?? null,
    targetPlan: input.targetPlan,
    billingCycle: input.billingCycle,
    remoteSnapshot: snapshot.remote,
    request: {
      planId: target.remotePlanId,
    },
    response: response.remote,
  }));

  return {
    changeId: change.id,
    remote: response.remote,
    normalized: response.normalized,
    remotePlanId: target.remotePlanId,
    targetPlanSnapshot: target.targetPlanSnapshot,
    providerRequestAccepted: true,
    confirmationMode: 'WEBHOOK_OR_RECONCILIATION' as const,
  };
}

export async function requestRebillSubscriptionDowngradeScheduled(input: {
  account: ManagedRebillAccount;
  actorUserId: string;
  targetPlan: AccountPlan;
  billingCycle: RebillBillingCycle;
  effectiveAt: Date;
  reason?: string | null;
}) {
  const remoteSubscriptionId = assertManagedRebillSubscription(input.account);
  const snapshot = await fetchRebillSubscriptionById(remoteSubscriptionId, input.account.subscription.status);

  if (['cancelled', 'finished'].includes(snapshot.normalized.remoteStatus ?? '')) {
    throw new Error('La suscripción remota no admite downgrade programado en su estado actual.');
  }

  const target = await resolveRebillTargetRemotePlan({
    targetPlan: input.targetPlan,
    billingCycle: input.billingCycle,
    currentCurrency: snapshot.normalized.remoteCurrency,
  });

  const localSnapshot = {
    accountId: input.account.id,
    currentPlan: input.account.plan,
    subscriptionPlan: input.account.subscription.plan,
    status: input.account.subscription.status,
    providerReferenceId: remoteSubscriptionId,
    nextBillingAt: input.account.subscription.nextBillingAt?.toISOString() ?? null,
    changeStatus: input.account.subscription.changeStatus,
  };

  const change = await recordAccountSubscriptionChange(prisma, {
    accountId: input.account.id,
    subscriptionId: input.account.subscription.id,
    type: 'DOWNGRADE',
    status: 'DOWNGRADE_SCHEDULED',
    fromPlan: input.account.plan,
    toPlan: input.targetPlan,
    fromProviderReferenceId: remoteSubscriptionId,
    toProviderReferenceId: remoteSubscriptionId,
    effectiveAt: input.effectiveAt,
    note: 'rebill_downgrade_period_end_requested',
    payloadJson: toJsonValue({
      action: 'schedule_downgrade_period_end',
      actorUserId: input.actorUserId,
      reason: input.reason ?? null,
      targetPlan: input.targetPlan,
      billingCycle: input.billingCycle,
      effectiveAt: input.effectiveAt.toISOString(),
      remotePlanId: target.remotePlanId,
      currency: snapshot.normalized.remoteCurrency,
      localSnapshot,
      remoteSnapshot: snapshot.remote,
      request: null,
      response: null,
    }),
  });

  const updated = await prisma.accountSubscription.update({
    where: { id: input.account.subscription.id },
    data: {
      changeStatus: 'DOWNGRADE_SCHEDULED',
      pendingPlan: input.targetPlan,
      changeEffectiveAt: input.effectiveAt,
      cancelAtPeriodEnd: false,
      checkoutUrl: null,
      lastProviderStatus: 'rebill_downgrade_scheduled',
      changeReason: input.reason ?? 'rebill_downgrade_period_end_requested',
    },
  });

  return {
    changeId: change.id,
    subscription: updated,
    effectiveAt: input.effectiveAt,
    remotePlanId: target.remotePlanId,
    targetPlanSnapshot: target.targetPlanSnapshot,
    providerRequestAccepted: false,
    confirmationMode: 'WEBHOOK_OR_RECONCILIATION' as const,
  };
}

export async function executeRebillScheduledPlanChange(input: {
  subscriptionId: string;
  now?: Date;
}) {
  const now = input.now ?? new Date();
  const subscription = await prisma.accountSubscription.findUnique({
    where: { id: input.subscriptionId },
    include: {
      account: {
        select: {
          id: true,
          plan: true,
        },
      },
    },
  });

  if (!subscription
    || subscription.provider !== 'REBILL'
    || subscription.providerReferenceType !== 'REBILL_SUBSCRIPTION'
    || !subscription.providerReferenceId
    || subscription.changeStatus !== 'DOWNGRADE_SCHEDULED'
    || !subscription.pendingPlan) {
    return null;
  }

  if (subscription.changeEffectiveAt && subscription.changeEffectiveAt.getTime() > now.getTime()) {
    return null;
  }

  const scheduledChange = await prisma.accountSubscriptionChange.findFirst({
    where: {
      subscriptionId: subscription.id,
      note: 'rebill_downgrade_period_end_requested',
    },
    orderBy: { createdAt: 'desc' },
  });

  const payload = asRecord(scheduledChange?.payloadJson);
  const payloadRequest = asRecord(payload?.request);
  const remotePlanId = asString(payloadRequest?.planId) ?? asString(payload?.remotePlanId);

  if (!remotePlanId) {
    throw new Error('No encontramos el plan remoto destino para ejecutar el downgrade programado en Rebill.');
  }

  const response = await updateRebillSubscriptionPlan(subscription.providerReferenceId, { planId: remotePlanId }, subscription.status);
  const updated = await prisma.accountSubscription.update({
    where: { id: subscription.id },
    data: {
      changeStatus: 'DOWNGRADE_SCHEDULED',
      pendingPlan: subscription.pendingPlan,
      changeEffectiveAt: null,
      cancelAtPeriodEnd: false,
      checkoutUrl: null,
      lastProviderStatus: response.normalized.remoteStatus ?? 'rebill_scheduled_downgrade_execution_requested',
      changeReason: 'rebill_scheduled_downgrade_execution_requested',
    },
  });

  if (scheduledChange) {
    await updateChangePayload(scheduledChange.id, toJsonValue({
      ...(payload ?? {}),
      request: {
        planId: remotePlanId,
      },
      response: response.remote,
      execution: {
        requestedAt: now.toISOString(),
        subscriptionId: subscription.id,
      },
    }));

    await prisma.accountSubscriptionChange.update({
      where: { id: scheduledChange.id },
      data: {
        processedAt: now,
      },
    });
  }

  return {
    subscription: updated,
    remote: response.remote,
    normalized: response.normalized,
    remotePlanId,
    confirmationMode: 'WEBHOOK_OR_RECONCILIATION' as const,
  };
}

function buildReconciliationResolution(input: {
  current: Awaited<ReturnType<typeof prisma.accountSubscription.findUniqueOrThrow>>;
  nextStatus: AccountSubscriptionStatus;
  resolvedPlan: Awaited<ReturnType<typeof resolveLocalPlanFromRebillRemotePlanId>> | null;
  normalized: NormalizedRebillSubscriptionState;
}) {
  const { current, nextStatus, resolvedPlan, normalized } = input;
  const planConfirmed = Boolean(current.pendingPlan && resolvedPlan?.plan === current.pendingPlan);
  const pauseConfirmed = current.changeStatus === 'PAUSE_SCHEDULED' && nextStatus === 'PAUSED';
  const reactivationConfirmed = current.changeStatus === 'REACTIVATION_PENDING' && nextStatus === 'ACTIVE';
  const cancellationConfirmed = current.changeStatus === 'CANCELLATION_SCHEDULED' && nextStatus === 'CANCELLED';
  const issue: RebillReconciliationIssue = normalized.remotePlanId && !resolvedPlan ? 'UNKNOWN_REMOTE_PLAN' : null;

  return {
    issue,
    nextPlan: resolvedPlan?.plan ?? current.plan,
    nextChangeStatus: cancellationConfirmed
      ? 'CANCELLED' as const
      : (planConfirmed || pauseConfirmed || reactivationConfirmed)
        ? 'NONE' as const
        : current.changeStatus,
    nextPendingPlan: (planConfirmed || pauseConfirmed || reactivationConfirmed || cancellationConfirmed)
      ? null
      : current.pendingPlan,
    nextChangeEffectiveAt: (planConfirmed || pauseConfirmed || reactivationConfirmed || cancellationConfirmed)
      ? null
      : current.changeEffectiveAt,
    nextCancelAtPeriodEnd: (planConfirmed || pauseConfirmed || reactivationConfirmed || cancellationConfirmed)
      ? false
      : current.cancelAtPeriodEnd,
    nextLastProviderStatus: issue === 'UNKNOWN_REMOTE_PLAN'
      ? 'reconciliation_unknown_remote_plan'
      : normalized.remoteStatusDetail ?? normalized.remoteStatus ?? current.lastProviderStatus,
    cancellationConfirmed,
    pauseConfirmed,
    reactivationConfirmed,
    planConfirmed,
  };
}

export async function reconcileRebillSubscriptionState(input: {
  subscriptionId: string;
  currentStatus?: AccountSubscriptionStatus | null;
}) {
  const current = await prisma.accountSubscription.findUnique({
    where: { id: input.subscriptionId },
  });

  if (!current || current.provider !== 'REBILL' || current.providerReferenceType !== 'REBILL_SUBSCRIPTION' || !current.providerReferenceId) {
    return null;
  }

  const result = await fetchRebillSubscriptionById(current.providerReferenceId, input.currentStatus ?? current.status);
  const nextStatus = result.normalized.internalStatus;
  const resolvedPlan = result.normalized.remotePlanId
    ? await resolveLocalPlanFromRebillRemotePlanId(result.normalized.remotePlanId)
    : null;
  const resolution = buildReconciliationResolution({
    current,
    nextStatus,
    resolvedPlan,
    normalized: result.normalized,
  });

  const updated = await prisma.accountSubscription.update({
    where: { id: current.id },
    data: {
      provider: 'REBILL',
      providerReferenceType: 'REBILL_SUBSCRIPTION',
      providerReferenceId: current.providerReferenceId,
      plan: resolution.nextPlan,
      status: nextStatus,
      changeStatus: resolution.nextChangeStatus,
      pendingPlan: resolution.nextPendingPlan,
      changeEffectiveAt: resolution.nextChangeEffectiveAt,
      cancelAtPeriodEnd: resolution.nextCancelAtPeriodEnd,
      lastProviderStatus: resolution.nextLastProviderStatus,
      nextBillingAt: result.normalized.remoteNextChargeDate,
      recurringAmount: typeof result.normalized.remoteAmount === 'number' ? Math.round(result.normalized.remoteAmount) : current.recurringAmount,
      recurringCurrency: result.normalized.remoteCurrency ?? current.recurringCurrency,
      pausedAt: resolution.pauseConfirmed ? (current.pausedAt ?? new Date()) : current.pausedAt,
      cancelledAt: nextStatus === 'CANCELLED' ? (current.cancelledAt ?? new Date()) : current.cancelledAt,
    },
  });

  const changed = current.status !== updated.status
    || current.plan !== updated.plan
    || current.changeStatus !== updated.changeStatus
    || current.pendingPlan !== updated.pendingPlan
    || current.changeEffectiveAt?.getTime() !== updated.changeEffectiveAt?.getTime()
    || current.cancelAtPeriodEnd !== updated.cancelAtPeriodEnd
    || current.lastProviderStatus !== updated.lastProviderStatus
    || current.nextBillingAt?.getTime() !== updated.nextBillingAt?.getTime()
    || current.recurringAmount !== updated.recurringAmount
    || current.recurringCurrency !== updated.recurringCurrency;

  if (resolvedPlan?.plan && resolvedPlan.plan !== current.plan) {
    await prisma.cuenta.update({
      where: { id: current.accountId },
      data: { plan: resolvedPlan.plan },
    });
  }

  if (changed) {
    await recordAccountSubscriptionChange(prisma, {
      accountId: updated.accountId,
      subscriptionId: updated.id,
      type: 'WEBHOOK_SYNC',
      status: updated.changeStatus,
      fromPlan: current.plan,
      toPlan: updated.plan,
      fromProviderReferenceId: current.providerReferenceId,
      toProviderReferenceId: updated.providerReferenceId,
      effectiveAt: result.normalized.providerUpdatedAt ?? new Date(),
      note: 'reconciliation_sync',
      payloadJson: toJsonValue({
        action: 'reconciliation_sync',
        issue: resolution.issue,
        remotePlanId: result.normalized.remotePlanId,
        remoteStatus: result.normalized.remoteStatus,
        remoteStatusDetail: result.normalized.remoteStatusDetail,
        remoteSnapshot: result.remote,
      }),
      processedAt: new Date(),
    });
  }

  return {
    subscription: updated,
    changed,
    issue: resolution.issue,
    normalized: result.normalized,
  };
}

function buildRebillReconciliationWhere(input?: { accountId?: string; accountIds?: string[] }) {
  const accountFilter = input?.accountId
    ? { accountId: input.accountId }
    : input?.accountIds?.length
      ? { accountId: { in: input.accountIds } }
      : {};

  return {
    provider: 'REBILL',
    providerReferenceType: 'REBILL_SUBSCRIPTION',
    providerReferenceId: { not: null },
    ...accountFilter,
    OR: [
      {
        changeStatus: {
          in: ['UPGRADE_PENDING', 'DOWNGRADE_SCHEDULED', 'PAUSE_SCHEDULED', 'CANCELLATION_SCHEDULED', 'REACTIVATION_PENDING'],
        },
      },
      { pendingPlan: { not: null } },
      { status: { in: ['PENDING_PAYMENT', 'PENDING_ACTIVATION', 'PAST_DUE', 'GRACE_PERIOD', 'PAYMENT_FAILED', 'SUSPENDED'] } },
      { lastProviderStatus: { in: ['retrying', 'defaulted', 'processing', 'reconciliation_unknown_remote_plan'] } },
    ],
  } satisfies Prisma.AccountSubscriptionWhereInput;
}

async function listRebillReconciliationCandidates(input?: { limit?: number; accountId?: string; accountIds?: string[] }) {
  const where = buildRebillReconciliationWhere({ accountId: input?.accountId, accountIds: input?.accountIds });
  const [candidatesCount, candidates] = await Promise.all([
    prisma.accountSubscription.count({ where }),
    prisma.accountSubscription.findMany({
      where,
      select: {
        id: true,
        accountId: true,
        status: true,
        providerReferenceId: true,
        changeStatus: true,
        pendingPlan: true,
        lastProviderStatus: true,
      },
      orderBy: { updatedAt: 'asc' },
      take: input?.limit ?? 50,
    }),
  ]);

  return {
    candidatesCount,
    candidates: candidates as RebillReconciliationCandidate[],
  };
}

async function inspectRebillReconciliationCandidate(candidate: RebillReconciliationCandidate) {
  if (!candidate.providerReferenceId) {
    return {
      subscriptionId: candidate.id,
      accountId: candidate.accountId,
      changed: false,
      issue: null as RebillReconciliationIssue,
      status: 'error' as const,
      error: 'rebill_subscription_missing_reference',
    };
  }

  const current = await prisma.accountSubscription.findUniqueOrThrow({ where: { id: candidate.id } });
  const result = await fetchRebillSubscriptionById(candidate.providerReferenceId, candidate.status);
  const nextStatus = result.normalized.internalStatus;
  const resolvedPlan = result.normalized.remotePlanId
    ? await resolveLocalPlanFromRebillRemotePlanId(result.normalized.remotePlanId)
    : null;
  const resolution = buildReconciliationResolution({
    current,
    nextStatus,
    resolvedPlan,
    normalized: result.normalized,
  });

  const changed = current.status !== nextStatus
    || current.plan !== resolution.nextPlan
    || current.changeStatus !== resolution.nextChangeStatus
    || current.pendingPlan !== resolution.nextPendingPlan
    || current.changeEffectiveAt?.getTime() !== resolution.nextChangeEffectiveAt?.getTime()
    || current.cancelAtPeriodEnd !== resolution.nextCancelAtPeriodEnd
    || current.lastProviderStatus !== resolution.nextLastProviderStatus
    || current.nextBillingAt?.getTime() !== result.normalized.remoteNextChargeDate?.getTime()
    || current.recurringAmount !== (typeof result.normalized.remoteAmount === 'number' ? Math.round(result.normalized.remoteAmount) : current.recurringAmount)
    || current.recurringCurrency !== (result.normalized.remoteCurrency ?? current.recurringCurrency);

  return {
    subscriptionId: candidate.id,
    accountId: candidate.accountId,
    changed,
    issue: resolution.issue,
    status: 'ok' as const,
    normalized: result.normalized,
  };
}

export async function reconcilePendingRebillSubscriptions(input?: { limit?: number; accountId?: string; accountIds?: string[]; dryRun?: boolean }) {
  const startedAt = Date.now();
  const { candidatesCount, candidates } = await listRebillReconciliationCandidates({
    limit: input?.limit,
    accountId: input?.accountId,
    accountIds: input?.accountIds,
  });

  const results: Array<{
    subscriptionId: string;
    accountId: string;
    changed: boolean;
    issue: RebillReconciliationIssue;
    status: 'ok' | 'error';
    error?: string;
    normalized?: NormalizedRebillSubscriptionState;
  }> = [];

  for (const candidate of candidates) {
    try {
      if (input?.dryRun) {
        results.push(await inspectRebillReconciliationCandidate(candidate));
      } else {
        const result = await reconcileRebillSubscriptionState({
          subscriptionId: candidate.id,
          currentStatus: candidate.status,
        });
        results.push({
          subscriptionId: candidate.id,
          accountId: candidate.accountId,
          changed: Boolean(result?.changed),
          issue: result?.issue ?? null,
          status: 'ok',
          normalized: result?.normalized,
        });
      }
    } catch (error) {
      results.push({
        subscriptionId: candidate.id,
        accountId: candidate.accountId,
        changed: false,
        issue: null,
        status: 'error',
        error: error instanceof Error ? error.message : 'rebill_reconciliation_failed',
      });
    }
  }

  return {
    dryRun: Boolean(input?.dryRun),
    candidates: candidatesCount,
    scanned: candidates.length,
    changed: results.filter((entry) => entry.changed).length,
    unchanged: results.filter((entry) => entry.status === 'ok' && !entry.changed).length,
    issues: results.filter((entry) => entry.issue).length,
    failed: results.filter((entry) => entry.status === 'error').length,
    durationMs: Date.now() - startedAt,
    results,
  };
}
