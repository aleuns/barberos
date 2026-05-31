import {
  accountPlanToPaidPlanId,
  changeAccountPlanSchema,
  compareAccountPlanTier,
  cancelAccountSubscriptionSchema,
  createMercadoPagoSubscriptionSchema,
  normalizeCountryCode,
  planIdToAccountPlan,
  reactivateAccountSubscriptionSchema,
  supportsMercadoPagoCountry,
} from '@barberos/shared';
import { Prisma } from '@prisma/client';
import { FastifyInstance, type FastifyReply, type FastifyRequest } from 'fastify';
import { z } from 'zod';
import {
  buildMercadoPagoSubscriptionPreferencePayload,
  buildMercadoPagoRecurringSubscriptionPayload,
  buildBillingWindow,
  cancelMercadoPagoRecurringSubscription,
  createMercadoPagoRecurringSubscription,
  createMercadoPagoSubscriptionCheckout,
  fetchMercadoPagoAuthorizedPayment,
  fetchMercadoPagoPayment,
  fetchMercadoPagoPreapproval,
  fetchMercadoPagoPreference,
  fetchMercadoPagoCurrentUser,
  getMercadoPagoDebugConfig,
  mapMercadoPagoAuthorizedPaymentStatus,
  mapMercadoPagoPreapprovalStatus,
  mapMercadoPagoStatus,
  MercadoPagoApiError,
  MercadoPagoRecurringConfigurationError,
  paidPlanIdMatchesAccountPlan,
  resolveMercadoPagoHighRiskRetryBlock,
  resolveMercadoPagoCheckoutUrl,
  sanitizeMercadoPagoApiError,
  sanitizeMercadoPagoAuthorizedPayment,
  sanitizeMercadoPagoPayment,
  sanitizeMercadoPagoPreapproval,
  sanitizeMercadoPagoPreference,
  serializeSubscription,
  reactivateMercadoPagoRecurringSubscription,
  summarizeMercadoPagoPreapproval,
  summarizeMercadoPagoRecurringSubscriptionPayload,
  summarizeMercadoPagoPreference,
  summarizeMercadoPagoPreferencePayload,
  summarizeMercadoPagoUser,
  updateMercadoPagoRecurringSubscription,
} from '../lib/payments';
import { env } from '../lib/env';
import { prisma } from '../lib/prisma';
import { requireAuth } from '../middlewares/auth';
import { requireSuperadmin } from '../middlewares/platform';
import { applyDueSubscriptionTransition, recordAccountSubscriptionChange } from '../services/account-subscription.service';
import { resolveMercadoPagoRuntimeConfig, storeMercadoPagoLastError, validateMercadoPagoConnection } from '../services/mercadopago-config.service';
import { createAccountBillingNotifications } from '../services/notifications';
import { getPaymentGateway, normalizePaymentGatewayError } from '../services/payment-gateways';
import { calculateProration, listPlanCatalog, recordSubscriptionEvent, resolvePlanCommercialSnapshot } from '../services/plan-catalog.service';
import { fetchRebillPayment, fetchRebillSubscription } from '../services/rebill-api.service';
import { resolveRebillRuntimeConfig } from '../services/rebill-config.service';
import {
  resolveSubscriptionProviderDecisionForAccount,
  serializeSubscriptionProviderBlockedPayload,
  type BuildSubscriptionProviderSelectionContextResult,
  type SubscriptionProviderSelectionResult,
} from '../services/subscription-provider-selection.service';
import {
  reconcileRebillSubscriptionState,
  requestRebillSubscriptionDowngradeScheduled,
  requestRebillSubscriptionPlanChangeImmediate,
  requestRebillSubscriptionCancellationNow,
  requestRebillSubscriptionPause,
  requestRebillSubscriptionReactivation,
  resolveLocalPlanFromRebillRemotePlanId,
} from '../services/rebill-subscriptions.service';
import {
  mapRebillPaymentStatusToInternal,
  mapRebillSubscriptionStatusToInternal,
  normalizeRebillWebhookEvent,
  type NormalizedRebillWebhookEvent,
} from '../services/rebill-webhook.service';
import { awardReferralPointsIfEligible } from '../services/referral.service';

const pauseAccountSubscriptionSchema = z.object({
  accountId: z.string().min(1),
});

const requestAccountDeletionSchema = z.object({
  accountId: z.string().min(1),
  reason: z.string().trim().max(500).optional(),
});

const manualActivationSchema = z.object({
  periodDays: z.coerce.number().int().min(1).max(365).optional(),
  note: z.string().trim().max(200).optional(),
});

function addDays(date: Date, days: number) {
  return new Date(date.getTime() + days * 24 * 60 * 60 * 1000);
}

function resolveSubscriptionPeriodBounds(subscription: {
  currentPeriodStart?: Date | null;
  currentPeriodEnd?: Date | null;
  activatedAt?: Date | null;
  nextBillingAt?: Date | null;
}) {
  const end = subscription.currentPeriodEnd ?? subscription.nextBillingAt ?? buildBillingWindow(new Date()).nextBillingAt;
  const start = subscription.currentPeriodStart ?? subscription.activatedAt ?? (() => {
    const baseline = new Date(end);
    baseline.setMonth(baseline.getMonth() - 1);
    return baseline;
  })();

  return {
    currentPeriodStart: start,
    currentPeriodEnd: end,
  };
}

function formatPlanLabel(plan: 'INITIAL' | 'PROFESSIONAL' | 'MULTI_BRANCH') {
  switch (plan) {
    case 'MULTI_BRANCH':
      return 'Multi Sucursal';
    case 'PROFESSIONAL':
      return 'Profesional';
    case 'INITIAL':
    default:
      return 'Inicial';
  }
}

function resolveGatewayCountryCodeForSelectedProvider(input: {
  provider: 'MERCADO_PAGO' | 'REBILL' | 'MANUAL';
  requestedCountryCode: string;
  currentSubscriptionCountryCode?: string | null;
}) {
  if (
    input.provider === 'MERCADO_PAGO'
    && !supportsMercadoPagoCountry(input.requestedCountryCode)
    && input.currentSubscriptionCountryCode
    && supportsMercadoPagoCountry(input.currentSubscriptionCountryCode)
  ) {
    return normalizeCountryCode(input.currentSubscriptionCountryCode);
  }

  return normalizeCountryCode(input.requestedCountryCode);
}


function logSaasCheckoutProviderSelection(
  request: FastifyRequest,
  input: {
    accountId: string;
    context: BuildSubscriptionProviderSelectionContextResult;
    selection: SubscriptionProviderSelectionResult;
  },
) {
  request.log.info({
    subscriptionProviderSelection: {
      accountId: input.accountId,
      countryCode: input.selection.countryCode,
      currency: input.selection.currency,
      plan: input.selection.plan,
      billingCycle: input.selection.billingCycle,
      selectedProvider: input.selection.provider,
      reason: input.selection.reason,
      blockedReason: input.selection.decision === 'BLOCKED' ? input.selection.reason : null,
      existingProvider: input.context.existingProvider,
      overrideProviderPresent: input.context.accountOverrideProvider != null,
    },
  }, 'Resolved SaaS subscription provider selection');
}

function replyBlockedProviderSelection(reply: FastifyReply, selection: SubscriptionProviderSelectionResult) {
  return reply.code(409).send(serializeSubscriptionProviderBlockedPayload(selection));
}

function buildBlockedProviderSelection(
  selection: SubscriptionProviderSelectionResult,
  input: {
    reason: SubscriptionProviderSelectionResult['reason'];
    message: string;
  },
): SubscriptionProviderSelectionResult {
  return {
    ...selection,
    decision: 'BLOCKED',
    reason: input.reason,
    message: input.message,
  };
}

function replyMercadoPagoRecurringConfigurationError(
  reply: FastifyReply,
  error: MercadoPagoRecurringConfigurationError,
) {
  return reply.code(400).send({
    code: 'MERCADOPAGO_RECURRING_CONFIGURATION_ERROR',
    reason: error.code,
    message: error.message,
    provider: 'MERCADO_PAGO',
    countryCode: error.countryCode,
    currency: error.currencyId,
    amount: error.amount,
    minimumAmount: error.minimumAmount,
    payerEmailMasked: error.payerEmailMasked,
    backUrl: error.sanitizedBackUrl ?? null,
  });
}

async function persistManualSubscriptionSelection(input: {
  accountId: string;
  countryCode: string;
  plan?: 'INITIAL' | 'PROFESSIONAL' | 'MULTI_BRANCH';
}) {
  return prisma.accountSubscription.update({
    where: { accountId: input.accountId },
    data: {
      countryCode: input.countryCode,
      ...(input.plan ? { plan: input.plan } : {}),
      status: 'PENDING_ACTIVATION',
      provider: 'MANUAL',
      providerReferenceType: null,
      providerReferenceId: null,
      providerPaymentId: null,
      checkoutUrl: null,
      lastProviderStatus: 'manual_activation_required',
      nextBillingAt: null,
      gracePeriodEndsAt: null,
    },
  });
}
async function loadOwnedAccount(userId: string) {
  return prisma.cuenta.findUnique({
    where: { ownerId: userId },
    include: {
      owner: true,
      subscription: true,
    },
  });
}

async function loadAccessibleAccount(userId: string, barberiaId?: string | null) {
  const ownedAccount = await loadOwnedAccount(userId);
  if (ownedAccount) {
    return ownedAccount;
  }

  const membership = await prisma.usuarioBarberia.findFirst({
    where: {
      usuarioId: userId,
      barberiaId: barberiaId ?? undefined,
    },
    include: {
      barberia: {
        include: {
          cuenta: {
            include: {
              owner: true,
              subscription: true,
            },
          },
        },
      },
    },
    orderBy: { createdAt: 'asc' },
  });

  return membership?.barberia.cuenta ?? null;
}

async function loadCurrentOwnedAccount(userId: string) {
  const account = await loadOwnedAccount(userId);
  if (!account?.subscription) {
    return account;
  }

  const changed = await applyDueSubscriptionTransition(prisma, account.id);
  if (!changed) {
    return account;
  }

  return loadOwnedAccount(userId);
}

async function loadCurrentAccountForSession(authUser: {
  id: string;
  impersonation?: {
    active?: boolean;
    targetAccountId?: string;
  } | null;
}) {
  const targetAccountId = authUser.impersonation?.active ? authUser.impersonation.targetAccountId : null;
  if (targetAccountId) {
    const account = await prisma.cuenta.findUnique({
      where: { id: targetAccountId },
      include: {
        owner: true,
        subscription: true,
      },
    });

    if (!account?.subscription) {
      return account;
    }

    const changed = await applyDueSubscriptionTransition(prisma, account.id);
    if (!changed) {
      return account;
    }

    return prisma.cuenta.findUnique({
      where: { id: targetAccountId },
      include: {
        owner: true,
        subscription: true,
      },
    });
  }

  return loadCurrentOwnedAccount(authUser.id);
}

function isTransitionScheduled(subscription: {
  changeStatus?: 'NONE' | 'UPGRADE_PENDING' | 'DOWNGRADE_SCHEDULED' | 'PAUSE_SCHEDULED' | 'CANCELLATION_SCHEDULED' | 'CANCELLED' | 'REACTIVATION_PENDING' | null;
  changeEffectiveAt?: Date | string | null;
}, now = new Date()) {
  if (!subscription.changeEffectiveAt) {
    return false;
  }

  const effectiveAt = subscription.changeEffectiveAt instanceof Date ? subscription.changeEffectiveAt : new Date(subscription.changeEffectiveAt);
  if (Number.isNaN(effectiveAt.getTime())) {
    return false;
  }

  return ['DOWNGRADE_SCHEDULED', 'PAUSE_SCHEDULED', 'CANCELLATION_SCHEDULED'].includes(subscription.changeStatus ?? '') && effectiveAt.getTime() > now.getTime();
}

function resolveScheduledChangeEffectiveAt(subscription: { nextBillingAt?: Date | null }) {
  if (subscription.nextBillingAt) {
    return subscription.nextBillingAt;
  }

  return buildBillingWindow(new Date()).nextBillingAt;
}

function parseProviderDate(value?: string | null) {
  if (!value) {
    return null;
  }

  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function isMercadoPagoTestEmail(email?: string | null) {
  return typeof email === 'string' && /^test_user_.*@testuser\.com$/i.test(email);
}

type MercadoPagoReturnQuery = {
  provider: string;
  payment_id?: string;
  collection_id?: string;
  merchant_order_id?: string;
  preference_id?: string;
  status?: string;
  status_detail?: string;
  external_reference?: string;
  payment_type?: string;
  site_id?: string;
  processing_mode?: string;
  merchant_account_id?: string;
  preapproval_id?: string;
  raw: Record<string, string | string[]>;
};

type PublicMercadoPagoReturnStatus = 'approved' | 'pending' | 'rejected' | 'cancelled' | 'unknown';

function readMercadoPagoReturnQueryValue(value: unknown) {
  if (typeof value === 'string') {
    const trimmed = value.trim();
    return trimmed || undefined;
  }

  if (Array.isArray(value)) {
    const normalizedValues = value
      .map((item) => (typeof item === 'string' ? item.trim() : ''))
      .filter(Boolean);

    if (normalizedValues.length > 0) {
      return normalizedValues[0];
    }
  }

  return undefined;
}

function normalizeMercadoPagoReturnQuery(query: Record<string, unknown>) {
  const raw = Object.entries(query).reduce<Record<string, string | string[]>>((accumulator, [key, value]) => {
    if (typeof value === 'string') {
      accumulator[key] = value;
      return accumulator;
    }

    if (Array.isArray(value)) {
      const items = value.filter((item): item is string => typeof item === 'string');
      if (items.length > 0) {
        accumulator[key] = items;
      }
    }

    return accumulator;
  }, {});

  return {
    provider: readMercadoPagoReturnQueryValue(query.provider) ?? 'mercado_pago',
    payment_id: readMercadoPagoReturnQueryValue(query.payment_id),
    collection_id: readMercadoPagoReturnQueryValue(query.collection_id),
    merchant_order_id: readMercadoPagoReturnQueryValue(query.merchant_order_id),
    preference_id: readMercadoPagoReturnQueryValue(query.preference_id),
    status: readMercadoPagoReturnQueryValue(query.status) ?? readMercadoPagoReturnQueryValue(query.collection_status),
    status_detail: readMercadoPagoReturnQueryValue(query.status_detail),
    external_reference: readMercadoPagoReturnQueryValue(query.external_reference),
    payment_type: readMercadoPagoReturnQueryValue(query.payment_type),
    site_id: readMercadoPagoReturnQueryValue(query.site_id),
    processing_mode: readMercadoPagoReturnQueryValue(query.processing_mode),
    merchant_account_id: readMercadoPagoReturnQueryValue(query.merchant_account_id),
    preapproval_id: readMercadoPagoReturnQueryValue(query.preapproval_id),
    raw,
  } satisfies MercadoPagoReturnQuery;
}

function resolvePublicMercadoPagoReturnStatus(subscriptionStatus?: string | null): PublicMercadoPagoReturnStatus {
  switch (subscriptionStatus) {
    case 'ACTIVE':
    case 'TRIAL':
    case 'GRACE_PERIOD':
    case 'PAST_DUE':
      return 'approved';
    case 'PENDING_PAYMENT':
    case 'PENDING_ACTIVATION':
      return 'pending';
    case 'PAYMENT_FAILED':
      return 'rejected';
    case 'CANCELLED':
    case 'SUSPENDED':
    case 'PAUSED':
      return 'cancelled';
    default:
      return 'unknown';
  }
}

function resolvePublicMercadoPagoReturnMessage(status: PublicMercadoPagoReturnStatus) {
  switch (status) {
    case 'approved':
      return 'Pago aprobado. Ya podés ingresar a tu panel.';
    case 'pending':
      return 'Estamos verificando tu pago. Puede demorar unos instantes.';
    case 'rejected':
      return 'No pudimos aprobar el pago.';
    case 'cancelled':
      return 'El pago fue cancelado.';
    case 'unknown':
    default:
      return 'No pudimos confirmar el estado todavía.';
  }
}

function resolvePublicAccountStatus(account?: { isActive: boolean; deletedAt?: Date | null } | null) {
  if (!account) {
    return null;
  }

  return account.isActive && !account.deletedAt ? 'ACTIVE' : 'INACTIVE';
}

async function loadSubscriptionForMercadoPagoReturn(input: {
  preapprovalId?: string;
  externalReference?: string;
}) {
  if (input.preapprovalId) {
    const byPreapproval = await prisma.accountSubscription.findFirst({
      where: {
        providerReferenceType: 'PREAPPROVAL',
        providerReferenceId: input.preapprovalId,
      },
      include: { account: true },
    });

    if (byPreapproval) {
      return byPreapproval;
    }
  }

  if (!input.externalReference) {
    return null;
  }

  return prisma.accountSubscription.findUnique({
    where: { externalReference: input.externalReference },
    include: { account: true },
  });
}

async function syncMercadoPagoReturnSubscription(query: MercadoPagoReturnQuery) {
  if (query.preapproval_id) {
    const syncedByPreapproval = await syncMercadoPagoPreapprovalSubscription(query.preapproval_id).catch(() => null);
    if (syncedByPreapproval) {
      return prisma.accountSubscription.findUnique({
        where: { id: syncedByPreapproval.id },
        include: { account: true },
      });
    }
  }

  const paymentId = query.payment_id ?? query.collection_id;
  if (paymentId) {
    const syncedAuthorizedPayment = await syncMercadoPagoAuthorizedPaymentSubscription(paymentId).catch(() => null);
    if (syncedAuthorizedPayment) {
      return prisma.accountSubscription.findUnique({
        where: { id: syncedAuthorizedPayment.id },
        include: { account: true },
      });
    }

    const syncedPayment = await syncMercadoPagoSubscription(paymentId).catch(() => null);
    if (syncedPayment) {
      return prisma.accountSubscription.findUnique({
        where: { id: syncedPayment.id },
        include: { account: true },
      });
    }
  }

  const current = await loadSubscriptionForMercadoPagoReturn({
    preapprovalId: query.preapproval_id,
    externalReference: query.external_reference,
  });

  if (!current) {
    return null;
  }

  if (current.providerReferenceType === 'PREAPPROVAL' && current.providerReferenceId) {
    const refreshed = await syncMercadoPagoPreapprovalSubscription(current.providerReferenceId).catch(() => null);
    if (refreshed) {
      return prisma.accountSubscription.findUnique({
        where: { id: refreshed.id },
        include: { account: true },
      });
    }
  }

  return current;
}

async function auditMercadoPagoReturnStatus(request: FastifyRequest, input: {
  subscription: Awaited<ReturnType<typeof loadSubscriptionForMercadoPagoReturn>> | null;
  query: MercadoPagoReturnQuery;
  publicStatus: PublicMercadoPagoReturnStatus;
  message: string;
}) {
  const userAgentHeader = request.headers['user-agent'];
  const userAgent = Array.isArray(userAgentHeader) ? userAgentHeader[0] ?? null : userAgentHeader ?? null;

  await prisma.technicalAuditLog.create({
    data: {
      actorUserId: null,
      action: 'MERCADOPAGO_PUBLIC_RETURN_STATUS',
      entityType: 'AccountSubscription',
      entityId: input.subscription?.id ?? null,
      ip: request.ip,
      userAgent,
      metadataJson: {
        provider: input.query.provider,
        query: input.query.raw,
        externalReference: input.subscription?.externalReference ?? input.query.external_reference ?? null,
        preapprovalId: input.query.preapproval_id ?? input.subscription?.providerReferenceId ?? null,
        paymentId: input.query.payment_id ?? input.query.collection_id ?? null,
        publicStatus: input.publicStatus,
        subscriptionStatus: input.subscription?.status ?? null,
        accountStatus: resolvePublicAccountStatus(input.subscription?.account),
        message: input.message,
        providerStatus: input.subscription?.lastProviderStatus ?? null,
        paymentStatus: input.subscription?.lastPaymentStatus ?? null,
      },
    },
  });
}

function buildMercadoPagoReturnStatusPayload(subscription: Awaited<ReturnType<typeof loadSubscriptionForMercadoPagoReturn>> | null) {
  const publicStatus = resolvePublicMercadoPagoReturnStatus(subscription?.status);
  const message = resolvePublicMercadoPagoReturnMessage(publicStatus);

  return {
    status: publicStatus,
    subscriptionStatus: subscription?.status ?? null,
    accountStatus: resolvePublicAccountStatus(subscription?.account),
    message,
    loginUrl: `${env.WEB_ORIGIN}/login`,
    appUrl: `${env.WEB_ORIGIN}/app`,
  };
}

function hasReusableMercadoPagoCheckout(subscription: {
  plan: 'INITIAL' | 'PROFESSIONAL' | 'MULTI_BRANCH';
  status: 'TRIAL' | 'PENDING_PAYMENT' | 'PENDING_ACTIVATION' | 'ACTIVE' | 'PAUSED' | 'PAST_DUE' | 'GRACE_PERIOD' | 'PAYMENT_FAILED' | 'SUSPENDED' | 'CANCELLED';
  provider?: 'MERCADO_PAGO' | 'REBILL' | 'MANUAL' | null;
  providerReferenceType?: 'CHECKOUT_PREFERENCE' | 'PREAPPROVAL' | 'REBILL_SUBSCRIPTION' | null;
  providerReferenceId?: string | null;
  checkoutUrl?: string | null;
  changeStatus?: 'NONE' | 'UPGRADE_PENDING' | 'DOWNGRADE_SCHEDULED' | 'PAUSE_SCHEDULED' | 'CANCELLATION_SCHEDULED' | 'CANCELLED' | 'REACTIVATION_PENDING' | null;
}, targetPlan: 'INITIAL' | 'PROFESSIONAL' | 'MULTI_BRANCH') {
  if (subscription.changeStatus === 'UPGRADE_PENDING') {
    return false;
  }

  if (subscription.provider !== 'MERCADO_PAGO' || subscription.providerReferenceType !== 'PREAPPROVAL') {
    return false;
  }

  if (subscription.plan !== targetPlan) {
    return false;
  }

  if (!['ACTIVE', 'PENDING_PAYMENT', 'PENDING_ACTIVATION', 'GRACE_PERIOD', 'PAST_DUE'].includes(subscription.status)) {
    return false;
  }

  if (subscription.status === 'ACTIVE') {
    return true;
  }

  return Boolean(subscription.providerReferenceId && subscription.checkoutUrl);
}

function isIncompleteMercadoPagoPendingSubscription(subscription: {
  plan: 'INITIAL' | 'PROFESSIONAL' | 'MULTI_BRANCH';
  status: 'TRIAL' | 'PENDING_PAYMENT' | 'PENDING_ACTIVATION' | 'ACTIVE' | 'PAUSED' | 'PAST_DUE' | 'GRACE_PERIOD' | 'PAYMENT_FAILED' | 'SUSPENDED' | 'CANCELLED';
  provider?: 'MERCADO_PAGO' | 'REBILL' | 'MANUAL' | null;
  providerReferenceType?: 'CHECKOUT_PREFERENCE' | 'PREAPPROVAL' | 'REBILL_SUBSCRIPTION' | null;
  providerReferenceId?: string | null;
  checkoutUrl?: string | null;
  changeStatus?: 'NONE' | 'UPGRADE_PENDING' | 'DOWNGRADE_SCHEDULED' | 'PAUSE_SCHEDULED' | 'CANCELLATION_SCHEDULED' | 'CANCELLED' | 'REACTIVATION_PENDING' | null;
  activatedAt?: Date | string | null;
}, targetPlan: 'INITIAL' | 'PROFESSIONAL' | 'MULTI_BRANCH') {
  if (subscription.changeStatus === 'UPGRADE_PENDING') {
    return false;
  }

  if (subscription.provider !== 'MERCADO_PAGO' || subscription.providerReferenceType !== 'PREAPPROVAL') {
    return false;
  }

  const retryablePendingStatus = subscription.status === 'PENDING_PAYMENT'
    || subscription.status === 'PAYMENT_FAILED'
    || (subscription.status === 'CANCELLED' && !subscription.activatedAt);

  if (subscription.plan !== targetPlan || !retryablePendingStatus) {
    return false;
  }

  return !subscription.providerReferenceId || !subscription.checkoutUrl;
}

async function applyAccountPlanFromSubscription(tx: Prisma.TransactionClient, subscription: { accountId: string; plan: 'INITIAL' | 'PROFESSIONAL' | 'MULTI_BRANCH'; status: string }) {
  if (subscription.status !== 'ACTIVE') {
    return;
  }

  await tx.cuenta.update({
    where: { id: subscription.accountId },
    data: { plan: subscription.plan },
  });
}

async function syncMercadoPagoSubscription(paymentId: string) {
  const payment = await fetchMercadoPagoPayment(paymentId);
  if (!payment?.external_reference) {
    return null;
  }

  const externalReference = String(payment.external_reference);
  const providerPaymentId = String(payment.id);
  const providerStatusDetail = payment.status_detail ?? payment.status;
  const nextStatus = mapMercadoPagoStatus(payment.status);
  const billingWindow = nextStatus === 'ACTIVE' ? buildBillingWindow(new Date()) : null;

  return prisma.$transaction(async (tx) => {
    const current = await tx.accountSubscription.findUniqueOrThrow({ where: { externalReference } });
    const subscription = await tx.accountSubscription.update({
      where: { externalReference },
      data: {
        status: nextStatus,
        providerReferenceType: 'CHECKOUT_PREFERENCE',
        providerPaymentId,
        lastProviderStatus: providerStatusDetail,
        lastPaymentStatus: providerStatusDetail,
        lastPaymentAt: parseProviderDate(payment.date_last_updated ?? payment.date_approved ?? payment.date_created),
        activatedAt: nextStatus === 'ACTIVE' ? new Date() : null,
        nextBillingAt: billingWindow?.nextBillingAt ?? null,
        gracePeriodEndsAt: billingWindow?.gracePeriodEndsAt ?? null,
      },
    });

    if (nextStatus === 'ACTIVE') {
      await applyAccountPlanFromSubscription(tx, subscription);
      await awardReferralPointsIfEligible(subscription.accountId, subscription.plan, tx);
    }

    await recordAccountSubscriptionChange(tx, {
      accountId: subscription.accountId,
      subscriptionId: subscription.id,
      type: nextStatus === 'ACTIVE' ? 'PAYMENT_APPROVED' : 'PAYMENT_FAILED',
      fromPlan: current.plan,
      toPlan: subscription.plan,
      fromProviderReferenceId: current.providerReferenceId,
      toProviderReferenceId: subscription.providerReferenceId,
      note: `mercadopago_payment_${providerStatusDetail}`,
      processedAt: new Date(),
    });

    const isNewPaymentEvent = current.providerPaymentId !== providerPaymentId || current.lastPaymentStatus !== providerStatusDetail || current.status !== nextStatus;
    if (isNewPaymentEvent) {
      if (nextStatus === 'ACTIVE') {
        await createAccountBillingNotifications(tx, {
          accountId: subscription.accountId,
          type: 'PAYMENT_APPROVED',
          severity: 'SUCCESS',
          area: 'PAYMENTS',
          title: 'Pago de suscripcion acreditado',
          message: `El pago del plan ${formatPlanLabel(subscription.plan)} se acreditó correctamente.`,
          targetUrl: '/app/configuracion/plan/estado',
          entityType: 'ACCOUNT_SUBSCRIPTION',
          entityId: subscription.id,
          metadata: {
            source: 'MERCADOPAGO_CHECKOUT',
            providerPaymentId,
            status: providerStatusDetail,
          },
        });
      } else if (nextStatus === 'PAYMENT_FAILED') {
        await createAccountBillingNotifications(tx, {
          accountId: subscription.accountId,
          type: 'SUBSCRIPTION_PAST_DUE',
          severity: 'WARNING',
          area: 'SUBSCRIPTIONS',
          title: 'No pudimos activar la suscripcion',
          message: `El cobro inicial del plan ${formatPlanLabel(subscription.plan)} fue rechazado. Revisá el medio de pago para continuar.`,
          targetUrl: '/app/configuracion/plan/estado',
          entityType: 'ACCOUNT_SUBSCRIPTION',
          entityId: subscription.id,
          metadata: {
            source: 'MERCADOPAGO_CHECKOUT',
            providerPaymentId,
            status: providerStatusDetail,
          },
        });
      }
    }

    return subscription;
  });
}

async function syncMercadoPagoPreapprovalSubscription(preapprovalId: string) {
  const preapproval = await fetchMercadoPagoPreapproval(preapprovalId);
  if (!preapproval?.id) {
    return null;
  }

  const current = preapproval.external_reference
    ? await prisma.accountSubscription.findUnique({
        where: { externalReference: String(preapproval.external_reference) },
        include: { account: true },
      })
    : await prisma.accountSubscription.findFirst({
        where: {
          providerReferenceType: 'PREAPPROVAL',
          providerReferenceId: String(preapproval.id),
        },
        include: { account: true },
      });

  if (!current) {
    return null;
  }

  const nextStatus = mapMercadoPagoPreapprovalStatus(preapproval.status);
  const replacementProviderReferenceId = current.changeStatus === 'UPGRADE_PENDING' && current.providerReferenceId && current.providerReferenceId !== String(preapproval.id)
    ? current.providerReferenceId
    : null;

  if (replacementProviderReferenceId && nextStatus === 'ACTIVE') {
    await cancelMercadoPagoRecurringSubscription({
      preapprovalId: replacementProviderReferenceId,
      plan: current.plan,
      billingCycle: 'monthly',
      countryCode: current.countryCode,
      businessName: current.account.businessName,
    });
  }

  return prisma.$transaction(async (tx) => {
    const checkoutUrl = resolveMercadoPagoCheckoutUrl(preapproval);
    const preservedStatus = isTransitionScheduled(current) && nextStatus === 'CANCELLED'
      ? current.status
      : nextStatus;
    const targetPlan = current.changeStatus === 'UPGRADE_PENDING' && current.pendingPlan && nextStatus === 'ACTIVE'
      ? current.pendingPlan
      : current.plan;
    const subscription = await tx.accountSubscription.update({
      where: { id: current.id },
      data: {
        status: preservedStatus,
        plan: targetPlan,
        provider: 'MERCADO_PAGO',
        providerReferenceType: 'PREAPPROVAL',
        providerReferenceId: String(preapproval.id),
        checkoutUrl,
        changeStatus: current.changeStatus === 'UPGRADE_PENDING' && nextStatus === 'ACTIVE' ? 'NONE' : current.changeStatus,
        pendingPlan: current.changeStatus === 'UPGRADE_PENDING' && nextStatus === 'ACTIVE' ? null : current.pendingPlan,
        changeEffectiveAt: current.changeStatus === 'UPGRADE_PENDING' && nextStatus === 'ACTIVE' ? null : current.changeEffectiveAt,
        cancelAtPeriodEnd: current.changeStatus === 'UPGRADE_PENDING' && nextStatus === 'ACTIVE' ? false : current.cancelAtPeriodEnd,
        lastProviderStatus: preapproval.status ?? current.lastProviderStatus,
        activatedAt: nextStatus === 'ACTIVE' ? current.activatedAt ?? new Date() : current.activatedAt,
        nextBillingAt: parseProviderDate(preapproval.next_payment_date) ?? current.nextBillingAt,
        cancelledAt: preservedStatus === 'CANCELLED' ? parseProviderDate(preapproval.last_modified) ?? new Date() : current.cancelledAt,
        recurringAmount: typeof preapproval.auto_recurring?.transaction_amount === 'number'
          ? Math.round(preapproval.auto_recurring.transaction_amount)
          : current.recurringAmount,
        recurringCurrency: preapproval.auto_recurring?.currency_id ?? current.recurringCurrency,
        recurringInterval: preapproval.auto_recurring?.frequency ?? current.recurringInterval,
        recurringIntervalUnit: preapproval.auto_recurring?.frequency_type ?? current.recurringIntervalUnit,
      },
    });

    if (nextStatus === 'ACTIVE') {
      await applyAccountPlanFromSubscription(tx, subscription);
      await awardReferralPointsIfEligible(subscription.accountId, subscription.plan, tx);
    }

    await recordAccountSubscriptionChange(tx, {
      accountId: subscription.accountId,
      subscriptionId: subscription.id,
      type: current.changeStatus === 'UPGRADE_PENDING' && nextStatus === 'ACTIVE' ? 'REPLACED' : 'WEBHOOK_SYNC',
      status: subscription.changeStatus,
      fromPlan: current.plan,
      toPlan: subscription.plan,
      fromProviderReferenceId: replacementProviderReferenceId ?? current.providerReferenceId,
      toProviderReferenceId: subscription.providerReferenceId,
      effectiveAt: parseProviderDate(preapproval.last_modified),
      note: `mercadopago_preapproval_${preapproval.status ?? 'unknown'}`,
      processedAt: new Date(),
    });

    return subscription;
  });
}

async function syncMercadoPagoAuthorizedPaymentSubscription(authorizedPaymentId: string) {
  const authorizedPayment = await fetchMercadoPagoAuthorizedPayment(authorizedPaymentId);
  if (!authorizedPayment?.id) {
    return null;
  }

  const preapprovalId = authorizedPayment.preapproval_id ? String(authorizedPayment.preapproval_id) : null;
  const baseSubscription = preapprovalId
    ? await syncMercadoPagoPreapprovalSubscription(preapprovalId)
    : null;

  return prisma.$transaction(async (tx) => {
    const current = baseSubscription
      ? await tx.accountSubscription.findUnique({ where: { id: baseSubscription.id } })
      : authorizedPayment.external_reference
        ? await tx.accountSubscription.findUnique({ where: { externalReference: String(authorizedPayment.external_reference) } })
        : null;

    if (!current) {
      return null;
    }

    const nextStatus = mapMercadoPagoAuthorizedPaymentStatus(authorizedPayment.status);
    const subscription = await tx.accountSubscription.update({
      where: { id: current.id },
      data: {
        status: nextStatus,
        providerPaymentId: String(authorizedPayment.id),
        lastPaymentStatus: authorizedPayment.status_detail ?? authorizedPayment.status ?? current.lastPaymentStatus,
        lastPaymentAt: parseProviderDate(authorizedPayment.date_last_updated ?? authorizedPayment.date_created),
        lastProviderStatus: authorizedPayment.status_detail ?? authorizedPayment.status ?? current.lastProviderStatus,
      },
    });

    if (nextStatus === 'ACTIVE') {
      await applyAccountPlanFromSubscription(tx, subscription);
      await awardReferralPointsIfEligible(subscription.accountId, subscription.plan, tx);
    }

    await recordAccountSubscriptionChange(tx, {
      accountId: subscription.accountId,
      subscriptionId: subscription.id,
      type: nextStatus === 'ACTIVE' ? 'PAYMENT_APPROVED' : 'PAYMENT_FAILED',
      status: subscription.changeStatus,
      fromPlan: current.plan,
      toPlan: subscription.plan,
      fromProviderReferenceId: current.providerReferenceId,
      toProviderReferenceId: subscription.providerReferenceId,
      note: `mercadopago_authorized_payment_${authorizedPayment.status ?? 'unknown'}`,
      processedAt: new Date(),
    });

    const providerPaymentId = String(authorizedPayment.id);
    const providerStatus = authorizedPayment.status_detail ?? authorizedPayment.status ?? current.lastPaymentStatus;
    const isNewPaymentEvent = current.providerPaymentId !== providerPaymentId || current.lastPaymentStatus !== providerStatus || current.status !== nextStatus;
    if (isNewPaymentEvent) {
      if (nextStatus === 'ACTIVE') {
        await createAccountBillingNotifications(tx, {
          accountId: subscription.accountId,
          type: 'PAYMENT_APPROVED',
          severity: 'SUCCESS',
          area: 'PAYMENTS',
          title: 'Cobro recurrente acreditado',
          message: `El pago recurrente del plan ${formatPlanLabel(subscription.plan)} fue aprobado.`,
          targetUrl: '/app/configuracion/plan/estado',
          entityType: 'ACCOUNT_SUBSCRIPTION',
          entityId: subscription.id,
          metadata: {
            source: 'MERCADOPAGO_AUTHORIZED_PAYMENT',
            providerPaymentId,
            status: providerStatus,
          },
        });
      } else if (nextStatus === 'PAYMENT_FAILED') {
        await createAccountBillingNotifications(tx, {
          accountId: subscription.accountId,
          type: 'SUBSCRIPTION_PAST_DUE',
          severity: 'WARNING',
          area: 'SUBSCRIPTIONS',
          title: 'Suscripcion con cobro pendiente',
          message: `No pudimos cobrar el plan ${formatPlanLabel(subscription.plan)}. Revisá el medio de pago para evitar interrupciones.`,
          targetUrl: '/app/configuracion/plan/estado',
          entityType: 'ACCOUNT_SUBSCRIPTION',
          entityId: subscription.id,
          metadata: {
            source: 'MERCADOPAGO_AUTHORIZED_PAYMENT',
            providerPaymentId,
            status: providerStatus,
          },
        });
      }
    }

    return subscription;
  });
}

async function recordMercadoPagoWebhookEvent(input: {
  eventType?: string | null;
  action?: string | null;
  resourceType?: string | null;
  resourceId?: string | null;
  externalReference?: string | null;
  accountId?: string | null;
  subscriptionId?: string | null;
  requestId?: string | null;
  payloadJson?: Prisma.InputJsonValue;
}) {
  return prisma.paymentWebhookEvent.create({
    data: {
      provider: 'MERCADO_PAGO',
      eventType: input.eventType ?? null,
      action: input.action ?? null,
      resourceType: input.resourceType ?? null,
      resourceId: input.resourceId ?? null,
      externalReference: input.externalReference ?? null,
      accountId: input.accountId ?? null,
      subscriptionId: input.subscriptionId ?? null,
      requestId: input.requestId ?? null,
      payloadJson: input.payloadJson,
    },
  });
}

function toJsonValue(value: unknown) {
  return JSON.parse(JSON.stringify(value ?? null)) as Prisma.InputJsonValue;
}

async function recordRebillWebhookEvent(input: {
  eventId?: string | null;
  eventType?: string | null;
  action?: string | null;
  resourceType?: string | null;
  resourceId?: string | null;
  externalReference?: string | null;
  accountId?: string | null;
  subscriptionId?: string | null;
  payloadJson?: Prisma.InputJsonValue;
}) {
  return prisma.paymentWebhookEvent.create({
    data: {
      provider: 'REBILL',
      eventType: input.eventType ?? null,
      action: input.action ?? null,
      resourceType: input.resourceType ?? null,
      resourceId: input.resourceId ?? null,
      externalReference: input.externalReference ?? null,
      accountId: input.accountId ?? null,
      subscriptionId: input.subscriptionId ?? null,
      requestId: input.eventId ?? null,
      payloadJson: input.payloadJson,
    },
  });
}

async function findExistingRebillWebhookEvent(eventId: string | null) {
  if (!eventId) {
    return null;
  }

  return prisma.paymentWebhookEvent.findFirst({
    where: {
      provider: 'REBILL',
      requestId: eventId,
    },
    select: { id: true },
  });
}

type ResolvedRebillSubscription = Awaited<ReturnType<typeof prisma.accountSubscription.findUnique>>;

async function resolveRebillWebhookSubscription(input: NormalizedRebillWebhookEvent) {
  if (input.metadata.accountId) {
    const byAccountId = await prisma.accountSubscription.findUnique({
      where: { accountId: input.metadata.accountId },
    });
    if (byAccountId) {
      return byAccountId;
    }
  }

  const externalReference = input.externalReference ?? input.metadata.externalReference;
  if (externalReference) {
    const byExternalReference = await prisma.accountSubscription.findUnique({
      where: { externalReference },
    });
    if (byExternalReference) {
      return byExternalReference;
    }
  }

  if (input.subscriptionId) {
    const bySubscriptionId = await prisma.accountSubscription.findFirst({
      where: {
        provider: 'REBILL',
        providerReferenceId: input.subscriptionId,
      },
    });
    if (bySubscriptionId) {
      return bySubscriptionId;
    }
  }

  if (input.paymentId) {
    const byPaymentId = await prisma.accountSubscription.findFirst({
      where: {
        provider: 'REBILL',
        providerPaymentId: input.paymentId,
      },
    });
    if (byPaymentId) {
      return byPaymentId;
    }
  }

  return null;
}

function shouldVerifyRebillWebhook(input: NormalizedRebillWebhookEvent) {
  if (input.resourceType === 'subscription') {
    return mapRebillSubscriptionStatusToInternal(input.status) === 'ACTIVE';
  }

  if (input.resourceType === 'payment') {
    return mapRebillPaymentStatusToInternal(input.status) === 'ACTIVE';
  }

  return false;
}

async function verifyRebillWebhookEvent(input: NormalizedRebillWebhookEvent) {
  if (!shouldVerifyRebillWebhook(input)) {
    return input;
  }

  if (input.resourceType === 'subscription' && input.subscriptionId) {
    try {
      const subscription = await fetchRebillSubscription(input.subscriptionId);
      return normalizeRebillWebhookEvent({
        webhook: {
          id: input.eventId,
          logId: input.eventId,
          event: input.eventType,
        },
        data: {
          subscription,
        },
      });
    } catch {
      return input;
    }
  }

  if (input.resourceType === 'payment' && input.paymentId) {
    try {
      const payment = await fetchRebillPayment(input.paymentId);
      return normalizeRebillWebhookEvent({
        webhook: {
          id: input.eventId,
          logId: input.eventId,
          event: input.eventType,
        },
        data: {
          payment,
        },
      });
    } catch {
      return input;
    }
  }

  return input;
}

async function syncRebillWebhookSubscription(input: NormalizedRebillWebhookEvent) {
  const normalized = await verifyRebillWebhookEvent(input);
  const current = await resolveRebillWebhookSubscription(normalized);

  if (!current) {
    return {
      normalized,
      subscription: null,
      changed: false,
    };
  }

  const mappedStatus = normalized.resourceType === 'subscription'
    ? mapRebillSubscriptionStatusToInternal(normalized.status)
    : normalized.resourceType === 'payment'
      ? mapRebillPaymentStatusToInternal(normalized.status)
      : null;

  if (!mappedStatus) {
    return {
      normalized,
      subscription: current,
      changed: false,
    };
  }

  let syncedLocalPlan: Awaited<ReturnType<typeof resolveLocalPlanFromRebillRemotePlanId>> | null = null;
  if (normalized.resourceType === 'subscription' && normalized.subscriptionId) {
    try {
      const remoteSubscription = await fetchRebillSubscription(normalized.subscriptionId);
      const remotePlan = remoteSubscription.plan && typeof remoteSubscription.plan === 'object'
        ? remoteSubscription.plan as { id?: unknown }
        : null;
      const remotePlanId = typeof remotePlan?.id === 'string' && remotePlan.id.trim()
        ? remotePlan.id.trim()
        : null;
      syncedLocalPlan = remotePlanId ? await resolveLocalPlanFromRebillRemotePlanId(remotePlanId) : null;
    } catch {
      syncedLocalPlan = null;
    }
  }

  return prisma.$transaction(async (tx) => {
    const fresh = await tx.accountSubscription.findUniqueOrThrow({ where: { id: current.id } });
    const paymentTimestamp = parseProviderDate(normalized.timestamps.paidAt ?? normalized.timestamps.updatedAt ?? normalized.timestamps.eventAt);
    const nextStatus = normalized.resourceType === 'payment' && mappedStatus === 'PENDING_PAYMENT' && fresh.status === 'ACTIVE'
      ? fresh.status
      : mappedStatus;
    const shouldActivate = nextStatus === 'ACTIVE' && fresh.status !== 'ACTIVE';
    const confirmedPlan = syncedLocalPlan?.plan ?? fresh.plan;
    const planConfirmed = Boolean(fresh.pendingPlan && syncedLocalPlan?.plan === fresh.pendingPlan);
    const updated = await tx.accountSubscription.update({
      where: { id: fresh.id },
      data: {
        provider: 'REBILL',
        providerReferenceType: normalized.subscriptionId
          ? 'REBILL_SUBSCRIPTION'
          : fresh.providerReferenceType,
        providerReferenceId: normalized.subscriptionId ?? fresh.providerReferenceId,
        providerPaymentId: normalized.paymentId ?? fresh.providerPaymentId,
        plan: confirmedPlan,
        status: nextStatus,
        changeStatus: planConfirmed ? 'NONE' : fresh.changeStatus,
        pendingPlan: planConfirmed ? null : fresh.pendingPlan,
        changeEffectiveAt: planConfirmed ? null : fresh.changeEffectiveAt,
        lastProviderStatus: normalized.status ?? fresh.lastProviderStatus,
        lastPaymentStatus: normalized.resourceType === 'payment'
          ? (normalized.status ?? fresh.lastPaymentStatus)
          : fresh.lastPaymentStatus,
        lastPaymentAt: normalized.resourceType === 'payment'
          ? (paymentTimestamp ?? fresh.lastPaymentAt)
          : fresh.lastPaymentAt,
        activatedAt: shouldActivate ? new Date() : fresh.activatedAt,
        cancelledAt: nextStatus === 'CANCELLED' ? (fresh.cancelledAt ?? new Date()) : fresh.cancelledAt,
      },
    });

    if (shouldActivate) {
      await applyAccountPlanFromSubscription(tx, updated);
      await awardReferralPointsIfEligible(updated.accountId, updated.plan, tx);
    } else if (syncedLocalPlan?.plan && syncedLocalPlan.plan !== fresh.plan) {
      await tx.cuenta.update({
        where: { id: updated.accountId },
        data: { plan: syncedLocalPlan.plan },
      });
    }

    const changed = fresh.status !== updated.status
      || fresh.plan !== updated.plan
      || fresh.changeStatus !== updated.changeStatus
      || fresh.pendingPlan !== updated.pendingPlan
      || fresh.providerReferenceId !== updated.providerReferenceId
      || fresh.providerPaymentId !== updated.providerPaymentId
      || fresh.lastProviderStatus !== updated.lastProviderStatus
      || fresh.lastPaymentStatus !== updated.lastPaymentStatus;

    if (changed) {
      await recordAccountSubscriptionChange(tx, {
        accountId: updated.accountId,
        subscriptionId: updated.id,
        type: normalized.resourceType === 'payment'
          ? (nextStatus === 'ACTIVE' ? 'PAYMENT_APPROVED' : nextStatus === 'PAYMENT_FAILED' ? 'PAYMENT_FAILED' : 'WEBHOOK_SYNC')
          : 'WEBHOOK_SYNC',
        status: updated.changeStatus,
        fromPlan: fresh.plan,
        toPlan: updated.plan,
        fromProviderReferenceId: fresh.providerReferenceId,
        toProviderReferenceId: updated.providerReferenceId,
        effectiveAt: parseProviderDate(normalized.timestamps.updatedAt ?? normalized.timestamps.eventAt),
        note: `rebill_${normalized.resourceType ?? 'unknown'}_${normalized.status ?? 'unknown'}`,
        payloadJson: toJsonValue(normalized.payloadJson),
        processedAt: new Date(),
      });
    }

    return {
      normalized,
      subscription: updated,
      changed,
    };
  });
}

async function activateSubscriptionManually(accountId: string, note: string, options?: { periodDays?: number; performedByUserId?: string | null }) {
  return prisma.$transaction(async (tx) => {
    const current = await tx.accountSubscription.findUnique({
      where: { accountId },
      select: {
        id: true,
        accountId: true,
        plan: true,
        status: true,
        provider: true,
        providerReferenceId: true,
        planPriceAtSubscription: true,
        planCurrencyAtSubscription: true,
        changeStatus: true,
      },
    });

    if (!current) {
      throw new Error('No encontramos una suscripción asociada a la cuenta indicada.');
    }

    if (current.status === 'ACTIVE' && !options?.periodDays) {
      return current;
    }

    const allowTimedManualGrant = typeof options?.periodDays === 'number';

    if (!allowTimedManualGrant && (current.status !== 'PENDING_ACTIVATION' || current.provider !== 'MANUAL')) {
      throw new Error('Solo se pueden activar manualmente suscripciones pendientes con proveedor manual.');
    }

    if (allowTimedManualGrant && current.status === 'CANCELLED') {
      throw new Error('No se puede otorgar un acceso manual temporal sobre una suscripción cancelada.');
    }

    const activatedAt = new Date();
    const nextBillingAt = options?.periodDays ? addDays(activatedAt, options.periodDays) : buildBillingWindow(activatedAt).nextBillingAt;
    const gracePeriodEndsAt = addDays(nextBillingAt, 7);
    const subscription = await tx.accountSubscription.update({
      where: { id: current.id },
      data: {
        status: 'ACTIVE',
        provider: 'MANUAL',
        activatedAt,
        currentPeriodStart: activatedAt,
        currentPeriodEnd: nextBillingAt,
        nextBillingAt,
        gracePeriodEndsAt,
        checkoutUrl: null,
        lastProviderStatus: note,
      },
    });

    await recordAccountSubscriptionChange(tx, {
      accountId: subscription.accountId,
      subscriptionId: subscription.id,
      type: 'REACTIVATION',
      status: current.changeStatus,
      fromPlan: current.plan,
      toPlan: subscription.plan,
      fromProviderReferenceId: current.providerReferenceId,
      toProviderReferenceId: subscription.providerReferenceId,
      effectiveAt: activatedAt,
      note,
      payloadJson: {
        mode: options?.periodDays ? 'timed_manual_grant' : 'manual_activation',
        periodDays: options?.periodDays ?? null,
      },
      processedAt: activatedAt,
    });

    await recordSubscriptionEvent(tx, {
      accountId: subscription.accountId,
      subscriptionId: subscription.id,
      eventType: 'REACTIVATED_BY_SUPERADMIN',
      fromPlanCode: current.plan,
      toPlanCode: subscription.plan,
      amount: current.planPriceAtSubscription,
      currency: current.planCurrencyAtSubscription,
      provider: 'MANUAL',
      providerReferenceId: subscription.providerReferenceId,
      metadataJson: {
        mode: options?.periodDays ? 'timed_manual_grant' : 'manual_activation',
        periodDays: options?.periodDays ?? null,
        note,
      },
      performedByUserId: options?.performedByUserId ?? null,
    });

    await awardReferralPointsIfEligible(subscription.accountId, subscription.plan, tx);

    return subscription;
  });
}

export async function registerPaymentRoutes(app: FastifyInstance) {
  app.get('/payments/plans', async () => {
    const plans = await listPlanCatalog(prisma, { publiclyAvailableOnly: true, activeOnly: true });
    return { plans };
  });

  app.get('/payments/mercado-pago/return', async (request, reply) => {
    const redirectUrl = new URL('/payment/mercadopago/return', env.WEB_ORIGIN);
    const query = request.query as Record<string, string | string[] | undefined>;

    for (const [key, value] of Object.entries(query)) {
      if (typeof value === 'string') {
        redirectUrl.searchParams.append(key, value);
        continue;
      }

      if (Array.isArray(value)) {
        for (const item of value) {
          redirectUrl.searchParams.append(key, item);
        }
      }
    }

    return reply.redirect(redirectUrl.toString(), 302);
  });

  app.get('/payments/mercadopago/debug/me', { preHandler: [requireAuth] }, async () => {
    const debugConfig = await getMercadoPagoDebugConfig();
    const currentUser = await fetchMercadoPagoCurrentUser();
    const currentUserSummary = currentUser ? summarizeMercadoPagoUser(currentUser) : null;

    return {
      ...debugConfig,
      currentUser: currentUserSummary,
      matchesConfiguredSeller: currentUser ? String(currentUser.id) === String(debugConfig.configuredSellerUserId ?? '') : null,
    };
  });

  app.post('/admin/payments/accounts/:accountId/activate-manual', { preHandler: [requireAuth, requireSuperadmin] }, async (request, reply) => {
    const params = request.params as { accountId?: string };
    const accountId = params.accountId?.trim();
    const input = manualActivationSchema.parse(request.body ?? {});

    if (!accountId) {
      return reply.badRequest('Falta la cuenta a activar.');
    }

    try {
      const note = input.note?.trim() || `manual_activation_by_${request.authUser!.id}`;
      const subscription = await activateSubscriptionManually(accountId, note, {
        periodDays: input.periodDays,
        performedByUserId: request.authUser!.id,
      });

      return {
        accountId,
        subscription: serializeSubscription(subscription),
      };
    } catch (error) {
      if (error instanceof Error && error.message.includes('No encontramos')) {
        return reply.notFound(error.message);
      }

      return reply.badRequest(error instanceof Error ? error.message : 'No se pudo activar manualmente la suscripción.');
    }
  });

  app.get('/payments/mercadopago/status/:paymentId', { preHandler: [requireAuth] }, async (request, reply) => {
    const params = request.params as { paymentId?: string };
    const paymentId = params.paymentId?.trim();

    if (!paymentId) {
      return reply.badRequest('Falta el identificador del pago de Mercado Pago.');
    }

    const payment = await fetchMercadoPagoPayment(paymentId);
    if (!payment) {
      return reply.notFound('No encontramos el pago en Mercado Pago con ese identificador.');
    }

    const subscription = await syncMercadoPagoSubscription(paymentId).catch(() => null);

    return {
      payment: sanitizeMercadoPagoPayment(payment),
      subscription: serializeSubscription(subscription),
    };
  });

  app.get('/payments/mercadopago/preference/:preferenceId', { preHandler: [requireAuth] }, async (request, reply) => {
    const params = request.params as { preferenceId?: string };
    const preferenceId = params.preferenceId?.trim();

    if (!preferenceId) {
      return reply.badRequest('Falta el identificador de la preferencia de Mercado Pago.');
    }

    const preference = await fetchMercadoPagoPreference(preferenceId);
    if (!preference) {
      return reply.notFound('No encontramos la preferencia en Mercado Pago con ese identificador.');
    }

    const account = await loadAccessibleAccount(request.authUser!.id, request.authUser?.barberiaId ?? null);

    return {
      preference: sanitizeMercadoPagoPreference(preference),
      subscription: serializeSubscription(account?.subscription ?? null),
    };
  });

  app.get('/payments/mercadopago/preapproval/:preapprovalId', { preHandler: [requireAuth] }, async (request, reply) => {
    const params = request.params as { preapprovalId?: string };
    const preapprovalId = params.preapprovalId?.trim();

    if (!preapprovalId) {
      return reply.badRequest('Falta el identificador de la suscripción recurrente de Mercado Pago.');
    }

    const preapproval = await fetchMercadoPagoPreapproval(preapprovalId);
    if (!preapproval) {
      return reply.notFound('No encontramos la suscripción recurrente en Mercado Pago con ese identificador.');
    }

    const subscription = await syncMercadoPagoPreapprovalSubscription(preapprovalId).catch(() => null);

    return {
      preapproval: sanitizeMercadoPagoPreapproval(preapproval),
      subscription: serializeSubscription(subscription),
    };
  });

  app.get('/payments/mercadopago/authorized-payment/:authorizedPaymentId', { preHandler: [requireAuth] }, async (request, reply) => {
    const params = request.params as { authorizedPaymentId?: string };
    const authorizedPaymentId = params.authorizedPaymentId?.trim();

    if (!authorizedPaymentId) {
      return reply.badRequest('Falta el identificador del cobro recurrente de Mercado Pago.');
    }

    const authorizedPayment = await fetchMercadoPagoAuthorizedPayment(authorizedPaymentId);
    if (!authorizedPayment) {
      return reply.notFound('No encontramos el cobro recurrente en Mercado Pago con ese identificador.');
    }

    const subscription = await syncMercadoPagoAuthorizedPaymentSubscription(authorizedPaymentId).catch(() => null);

    return {
      authorizedPayment: sanitizeMercadoPagoAuthorizedPayment(authorizedPayment),
      subscription: serializeSubscription(subscription),
    };
  });

  app.get('/payments/mercado-pago/return-status', async (request) => {
    const query = normalizeMercadoPagoReturnQuery((request.query ?? {}) as Record<string, unknown>);
    const subscription = await syncMercadoPagoReturnSubscription(query);
    const payload = buildMercadoPagoReturnStatusPayload(subscription);

    await auditMercadoPagoReturnStatus(request, {
      subscription,
      query,
      publicStatus: payload.status,
      message: payload.message,
    });

    return payload;
  });

  const getCurrentSubscriptionHandler = async (request: FastifyRequest, reply: FastifyReply) => {
    const query = request.query as {
      provider?: string;
      payment_id?: string;
      collection_id?: string;
      merchant_order_id?: string;
      preference_id?: string;
      status?: string;
      status_detail?: string;
      external_reference?: string;
      payment_type?: string;
      site_id?: string;
      processing_mode?: string;
      merchant_account_id?: string;
      preapproval_id?: string;
    };

    if (query.provider === 'mercado_pago') {
      const paymentId = query.payment_id ?? query.collection_id;
      if (paymentId) {
        try {
          await syncMercadoPagoSubscription(paymentId);
        } catch {
          // Keep fallback behavior controlled for environments without valid credentials or public callbacks.
        }
      }

      if (query.preapproval_id) {
        try {
          await syncMercadoPagoPreapprovalSubscription(query.preapproval_id);
        } catch {
          // Keep fallback behavior controlled for environments without valid credentials or public callbacks.
        }
      }

      request.log.info({
        mercadopago: {
          paymentId: query.payment_id ?? query.collection_id ?? null,
          merchantOrderId: query.merchant_order_id ?? null,
          preferenceId: query.preference_id ?? null,
          status: query.status ?? null,
          statusDetail: query.status_detail ?? null,
          externalReference: query.external_reference ?? null,
          paymentType: query.payment_type ?? null,
          siteId: query.site_id ?? null,
          processingMode: query.processing_mode ?? null,
          merchantAccountId: query.merchant_account_id ?? null,
          preapprovalId: query.preapproval_id ?? null,
        },
      }, 'Mercado Pago callback params received');
    }

    let account = await loadAccessibleAccount(request.authUser!.id, request.authUser?.barberiaId ?? null);
    if (query.provider === 'mercado_pago' && account?.subscription?.providerReferenceType === 'PREAPPROVAL' && account.subscription.providerReferenceId) {
      try {
        await syncMercadoPagoPreapprovalSubscription(account.subscription.providerReferenceId);
        account = await loadAccessibleAccount(request.authUser!.id, request.authUser?.barberiaId ?? null);
      } catch {
        // Keep fallback behavior controlled for environments without valid credentials or public callbacks.
      }
    }

    if (account?.subscription?.providerReferenceType === 'REBILL_SUBSCRIPTION' && account.subscription.providerReferenceId) {
      try {
        await reconcileRebillSubscriptionState({
          subscriptionId: account.subscription.id,
          currentStatus: account.subscription.status,
        });
        account = await loadAccessibleAccount(request.authUser!.id, request.authUser?.barberiaId ?? null);
      } catch {
        // Keep fallback behavior controlled for environments without valid credentials or delayed Rebill webhooks.
      }
    }

    if (account?.subscription) {
      try {
        await applyDueSubscriptionTransition(prisma, account.id);
        account = await loadAccessibleAccount(request.authUser!.id, request.authUser?.barberiaId ?? null);
      } catch {
        // Keep fallback behavior controlled for environments without valid credentials or deferred local transitions.
      }
    }

    if (!account || !account.subscription) {
      return reply.notFound('No encontramos una suscripción asociada a esta cuenta.');
    }

    return {
      accountId: account.id,
      plan: account.plan,
      countryCode: account.countryCode,
      subscription: serializeSubscription(account.subscription),
    };
  };

  app.get('/payments/subscription-status', { preHandler: [requireAuth] }, getCurrentSubscriptionHandler);
  app.get('/payments/subscription', { preHandler: [requireAuth] }, getCurrentSubscriptionHandler);

  app.get('/payments/subscription/history', { preHandler: [requireAuth] }, async (request, reply) => {
    const account = await loadCurrentAccountForSession(request.authUser!);

    if (!account || !account.subscription) {
      return reply.notFound('No encontramos una suscripción asociada a esta cuenta.');
    }

    const changes = await prisma.accountSubscriptionChange.findMany({
      where: { accountId: account.id },
      orderBy: { createdAt: 'desc' },
      take: 20,
      select: {
        id: true,
        type: true,
        status: true,
        fromPlan: true,
        toPlan: true,
        fromProviderReferenceId: true,
        toProviderReferenceId: true,
        effectiveAt: true,
        note: true,
        processedAt: true,
        createdAt: true,
      },
    });

    return {
      accountId: account.id,
      changes,
    };
  });

  app.post('/payments/subscription/preview-change', { preHandler: [requireAuth] }, async (request, reply) => {
    const input = changeAccountPlanSchema.parse(request.body);
    const account = await loadCurrentOwnedAccount(request.authUser!.id);

    if (!account || !account.subscription || account.id !== input.accountId) {
      return reply.forbidden('No puedes calcular cambios para esa cuenta.');
    }

    const currentPlan = await resolvePlanCommercialSnapshot(prisma, account.plan);
    const targetPlan = await resolvePlanCommercialSnapshot(prisma, input.targetPlan);
    const { currentPeriodStart, currentPeriodEnd } = resolveSubscriptionPeriodBounds(account.subscription);
    const proration = calculateProration({
      currentAmount: account.subscription.planPriceAtSubscription ?? account.subscription.recurringAmount ?? currentPlan.amount,
      targetAmount: targetPlan.amount,
      currentPeriodStart,
      currentPeriodEnd,
    });

    return {
      currentPlan,
      targetPlan,
      currentPeriodStart,
      currentPeriodEnd,
      proration,
    };
  });

  app.post('/payments/subscription/change-plan', { preHandler: [requireAuth] }, async (request, reply) => {
    const input = changeAccountPlanSchema.parse(request.body);
    let account = await loadCurrentOwnedAccount(request.authUser!.id);

    if (!account || !account.subscription || account.id !== input.accountId) {
      return reply.forbidden('No puedes cambiar el plan de esa cuenta.');
    }

    const currentPlan = account.plan;
    const targetPlan = input.targetPlan;
    const comparison = compareAccountPlanTier(targetPlan, currentPlan);
    const countryCode = normalizeCountryCode(input.country);

    if (comparison === 0 && account.subscription.changeStatus !== 'CANCELLED') {
      return reply.conflict('La cuenta ya está en ese plan.');
    }

    await prisma.cuenta.update({
      where: { id: account.id },
      data: { countryCode },
    });

    const currentPlanSnapshot = await resolvePlanCommercialSnapshot(prisma, currentPlan);
    const targetPlanSnapshot = await resolvePlanCommercialSnapshot(prisma, targetPlan);
    const { currentPeriodStart, currentPeriodEnd } = resolveSubscriptionPeriodBounds(account.subscription);
    const proration = calculateProration({
      currentAmount: account.subscription.planPriceAtSubscription ?? account.subscription.recurringAmount ?? currentPlanSnapshot.amount,
      targetAmount: targetPlanSnapshot.amount,
      currentPeriodStart,
      currentPeriodEnd,
    });

    if (comparison > 0) {
      if (account.subscription.changeStatus === 'UPGRADE_PENDING') {
        return reply.conflict('Ya existe un upgrade pendiente de confirmación para esta cuenta.');
      }

      if (account.subscription.provider === 'REBILL') {
        const rebillAccount = {
          ...account,
          subscription: account.subscription,
        };

        try {
          const result = await requestRebillSubscriptionPlanChangeImmediate({
            account: rebillAccount,
            actorUserId: request.authUser!.id,
            targetPlan,
            billingCycle: input.billingCycle,
            changeType: 'UPGRADE',
          });
          account = await loadCurrentOwnedAccount(request.authUser!.id);

          await recordSubscriptionEvent(prisma, {
            accountId: rebillAccount.id,
            subscriptionId: rebillAccount.subscription.id,
            eventType: 'PLAN_UPGRADED',
            fromPlanCode: currentPlan,
            toPlanCode: targetPlan,
            amount: Math.max(proration.differentialAmount, 0),
            currency: targetPlanSnapshot.currency,
            proratedAmount: proration.proratedTargetAmount,
            creditAmount: proration.creditAmount,
            provider: 'REBILL',
            providerReferenceId: rebillAccount.subscription.providerReferenceId,
            performedByUserId: request.authUser!.id,
            metadataJson: {
              currentPeriodStart,
              currentPeriodEnd,
              remainingDays: proration.remainingDays,
              totalDays: proration.totalDays,
              confirmationMode: result.confirmationMode,
              remotePlanId: result.remotePlanId,
            },
          });

          return reply.code(202).send({
            subscription: serializeSubscription(account?.subscription ?? rebillAccount.subscription),
            proration,
            currentPlan: currentPlanSnapshot,
            targetPlan: targetPlanSnapshot,
            providerRequestAccepted: result.providerRequestAccepted,
            confirmationMode: result.confirmationMode,
            message: 'El cambio de plan fue solicitado a Rebill. La aplicación final del plan quedará confirmada por webhook o reconciliación backend.',
          });
        } catch (error) {
          if (error instanceof Error) {
            return reply.badRequest(error.message);
          }

          throw error;
        }
      }

      const targetPlanId = accountPlanToPaidPlanId(targetPlan);
      if (!targetPlanId) {
        return reply.badRequest('El plan indicado no puede activarse con Mercado Pago.');
      }

      let preapproval;
      try {
        preapproval = await createMercadoPagoRecurringSubscription({
          plan: targetPlan,
          planId: targetPlanId,
          billingCycle: input.billingCycle,
          countryCode,
          account: {
            id: account.id,
            businessName: account.businessName,
            owner: {
              nombre: account.owner.nombre,
              apellido: account.owner.apellido,
              email: account.owner.email,
            },
          },
          subscription: {
            id: account.subscription.id,
            externalReference: account.subscription.externalReference,
          },
        });
      } catch (error) {
        if (error instanceof MercadoPagoRecurringConfigurationError) {
          await storeMercadoPagoLastError(error.message, request.authUser?.id ?? null);
          return replyMercadoPagoRecurringConfigurationError(reply, error);
        }

        throw error;
      }

      if (!preapproval) {
        return reply.code(202).send({
          checkoutUrl: null,
          subscription: serializeSubscription(account.subscription),
          message: 'Mercado Pago todavía no está configurado en este entorno. No pudimos iniciar el upgrade.',
        });
      }

      const checkoutUrl = resolveMercadoPagoCheckoutUrl(preapproval);
      const subscription = await prisma.accountSubscription.update({
        where: { accountId: account.id },
        data: {
          countryCode,
          changeStatus: 'UPGRADE_PENDING',
          pendingPlan: targetPlan,
          changeEffectiveAt: null,
          cancelAtPeriodEnd: false,
          previousProviderReferenceId: account.subscription.providerReferenceId,
          replacementProviderReferenceId: preapproval.id,
          changeReason: 'upgrade',
          checkoutUrl,
          lastProviderStatus: 'upgrade_pending',
        },
      });

      await recordAccountSubscriptionChange(prisma, {
        accountId: account.id,
        subscriptionId: subscription.id,
        type: 'UPGRADE',
        status: 'UPGRADE_PENDING',
        fromPlan: currentPlan,
        toPlan: targetPlan,
        fromProviderReferenceId: account.subscription.providerReferenceId,
        toProviderReferenceId: preapproval.id,
        note: 'upgrade_requested',
      });

      await recordSubscriptionEvent(prisma, {
        accountId: account.id,
        subscriptionId: subscription.id,
        eventType: 'PLAN_UPGRADED',
        fromPlanCode: currentPlan,
        toPlanCode: targetPlan,
        amount: Math.max(proration.differentialAmount, 0),
        currency: targetPlanSnapshot.currency,
        proratedAmount: proration.proratedTargetAmount,
        creditAmount: proration.creditAmount,
        provider: 'MERCADO_PAGO',
        providerReferenceId: preapproval.id,
        performedByUserId: request.authUser!.id,
        metadataJson: {
          currentPeriodStart,
          currentPeriodEnd,
          remainingDays: proration.remainingDays,
          totalDays: proration.totalDays,
        },
      });

      if (mapMercadoPagoPreapprovalStatus(preapproval.status) === 'ACTIVE') {
        await syncMercadoPagoPreapprovalSubscription(preapproval.id);
        account = await loadCurrentOwnedAccount(request.authUser!.id);
      }

      return {
        checkoutUrl,
        subscription: serializeSubscription(account?.subscription ?? subscription),
        proration,
        currentPlan: currentPlanSnapshot,
        targetPlan: targetPlanSnapshot,
        message: 'Tu cambio de plan se aplicará cuando Mercado Pago confirme la nueva suscripción.',
      };
    }

    const effectiveAt = resolveScheduledChangeEffectiveAt(account.subscription);

    if (account.subscription.provider === 'REBILL') {
      const rebillAccount = {
        ...account,
        subscription: account.subscription,
      };

      try {
        const result = await requestRebillSubscriptionDowngradeScheduled({
          account: rebillAccount,
          actorUserId: request.authUser!.id,
          targetPlan,
          billingCycle: input.billingCycle,
          effectiveAt,
        });

        await recordSubscriptionEvent(prisma, {
          accountId: rebillAccount.id,
          subscriptionId: rebillAccount.subscription.id,
          eventType: 'PLAN_DOWNGRADED_SCHEDULED',
          fromPlanCode: currentPlan,
          toPlanCode: targetPlan,
          currency: targetPlanSnapshot.currency,
          provider: 'REBILL',
          providerReferenceId: rebillAccount.subscription.providerReferenceId,
          performedByUserId: request.authUser!.id,
          metadataJson: {
            effectiveAt,
            confirmationMode: result.confirmationMode,
            remotePlanId: result.remotePlanId,
          },
        });

        return reply.code(202).send({
          subscription: serializeSubscription(result.subscription),
          proration,
          currentPlan: currentPlanSnapshot,
          targetPlan: targetPlanSnapshot,
          providerRequestAccepted: result.providerRequestAccepted,
          confirmationMode: result.confirmationMode,
          message: 'El downgrade quedó programado para el fin del período. Rebill se actualizará en la fecha efectiva y la confirmación final llegará por webhook o reconciliación backend.',
        });
      } catch (error) {
        if (error instanceof Error) {
          return reply.badRequest(error.message);
        }

        throw error;
      }
    }

    if (targetPlan === 'INITIAL') {
      if (account.subscription.providerReferenceType === 'PREAPPROVAL' && account.subscription.providerReferenceId) {
        await cancelMercadoPagoRecurringSubscription({
          preapprovalId: account.subscription.providerReferenceId,
          plan: account.subscription.plan,
          billingCycle: input.billingCycle,
          countryCode,
          businessName: account.businessName,
        });
      }

      const subscription = await prisma.accountSubscription.update({
        where: { accountId: account.id },
        data: {
          countryCode,
          changeStatus: 'DOWNGRADE_SCHEDULED',
          pendingPlan: 'INITIAL',
          changeEffectiveAt: effectiveAt,
          cancelAtPeriodEnd: true,
          checkoutUrl: null,
          lastProviderStatus: 'downgrade_scheduled',
        },
      });

      await recordAccountSubscriptionChange(prisma, {
        accountId: account.id,
        subscriptionId: subscription.id,
        type: 'DOWNGRADE',
        status: 'DOWNGRADE_SCHEDULED',
        fromPlan: currentPlan,
        toPlan: targetPlan,
        fromProviderReferenceId: account.subscription.providerReferenceId,
        effectiveAt,
        note: 'downgrade_to_initial_scheduled',
      });

      await recordSubscriptionEvent(prisma, {
        accountId: account.id,
        subscriptionId: subscription.id,
        eventType: 'PLAN_DOWNGRADED_SCHEDULED',
        fromPlanCode: currentPlan,
        toPlanCode: targetPlan,
        currency: targetPlanSnapshot.currency,
        performedByUserId: request.authUser!.id,
        metadataJson: { effectiveAt },
      });

      return reply.code(202).send({
        subscription: serializeSubscription(subscription),
        proration,
        message: 'Tu plan actual seguirá activo hasta el final del período ya abonado. El nuevo plan se aplicará en el próximo ciclo.',
      });
    }

    if (account.subscription.providerReferenceType === 'PREAPPROVAL' && account.subscription.providerReferenceId) {
      await updateMercadoPagoRecurringSubscription({
        preapprovalId: account.subscription.providerReferenceId,
        plan: targetPlan,
        billingCycle: input.billingCycle,
        countryCode,
        businessName: account.businessName,
      });
    }

    const subscription = await prisma.accountSubscription.update({
      where: { accountId: account.id },
      data: {
        countryCode,
        changeStatus: 'DOWNGRADE_SCHEDULED',
        pendingPlan: targetPlan,
        changeEffectiveAt: effectiveAt,
        cancelAtPeriodEnd: false,
        checkoutUrl: null,
        lastProviderStatus: 'downgrade_scheduled',
      },
    });

    await recordAccountSubscriptionChange(prisma, {
      accountId: account.id,
      subscriptionId: subscription.id,
      type: 'DOWNGRADE',
      status: 'DOWNGRADE_SCHEDULED',
      fromPlan: currentPlan,
      toPlan: targetPlan,
      fromProviderReferenceId: account.subscription.providerReferenceId,
      toProviderReferenceId: account.subscription.providerReferenceId,
      effectiveAt,
      note: 'downgrade_scheduled',
    });

    await recordSubscriptionEvent(prisma, {
      accountId: account.id,
      subscriptionId: subscription.id,
      eventType: 'PLAN_DOWNGRADED_SCHEDULED',
      fromPlanCode: currentPlan,
      toPlanCode: targetPlan,
      currency: targetPlanSnapshot.currency,
      performedByUserId: request.authUser!.id,
      metadataJson: { effectiveAt },
    });

    return reply.code(202).send({
      subscription: serializeSubscription(subscription),
      proration,
      message: 'Tu plan actual seguirá activo hasta el final del período ya abonado. El nuevo plan se aplicará en el próximo ciclo.',
    });
  });

  app.post('/payments/subscription/cancel', { preHandler: [requireAuth] }, async (request, reply) => {
    const input = cancelAccountSubscriptionSchema.parse(request.body);
    const account = await loadCurrentOwnedAccount(request.authUser!.id);

    if (!account || !account.subscription || account.id !== input.accountId) {
      return reply.forbidden('No puedes cancelar esa cuenta.');
    }

    if (account.subscription.provider === 'REBILL') {
      const rebillAccount = {
        ...account,
        subscription: account.subscription,
      };

      if (input.mode === 'now') {
        try {
          await requestRebillSubscriptionCancellationNow({
            account: rebillAccount,
            actorUserId: request.authUser!.id,
          });
        } catch (error) {
          if (error instanceof Error) {
            return reply.badRequest(error.message);
          }

          throw error;
        }

        const refreshed = await loadCurrentOwnedAccount(request.authUser!.id);
        const subscription = refreshed?.subscription ?? account.subscription;

        await recordSubscriptionEvent(prisma, {
          accountId: account.id,
          subscriptionId: account.subscription.id,
          eventType: 'CANCELLATION_REQUESTED',
          fromPlanCode: account.plan,
          toPlanCode: 'INITIAL',
          provider: 'REBILL',
          providerReferenceId: account.subscription.providerReferenceId,
          performedByUserId: request.authUser!.id,
          metadataJson: { mode: 'now', provider: 'REBILL' },
        });

        return reply.code(202).send({
          subscription: serializeSubscription(subscription),
          message: 'La cancelación fue solicitada a Rebill. El estado final quedará confirmado por webhook o reconciliación backend.',
        });
      }

      const effectiveAt = resolveScheduledChangeEffectiveAt(account.subscription);
      const subscription = await prisma.accountSubscription.update({
        where: { accountId: account.id },
        data: {
          changeStatus: 'CANCELLATION_SCHEDULED',
          pendingPlan: 'INITIAL',
          changeEffectiveAt: effectiveAt,
          cancelAtPeriodEnd: true,
          checkoutUrl: null,
          lastProviderStatus: 'rebill_cancel_period_end_requested',
        },
      });

      await recordAccountSubscriptionChange(prisma, {
        accountId: account.id,
        subscriptionId: subscription.id,
        type: 'CANCELLATION',
        status: 'CANCELLATION_SCHEDULED',
        fromPlan: account.plan,
        toPlan: 'INITIAL',
        fromProviderReferenceId: account.subscription.providerReferenceId,
        toProviderReferenceId: account.subscription.providerReferenceId,
        effectiveAt,
        note: 'rebill_cancel_period_end_requested',
        payloadJson: toJsonValue({
          action: 'cancel_period_end',
          provider: 'REBILL',
          effectiveAt,
        }),
      });

      await recordSubscriptionEvent(prisma, {
        accountId: account.id,
        subscriptionId: subscription.id,
        eventType: 'CANCELLATION_REQUESTED',
        fromPlanCode: account.plan,
        toPlanCode: 'INITIAL',
        provider: 'REBILL',
        providerReferenceId: account.subscription.providerReferenceId,
        performedByUserId: request.authUser!.id,
        metadataJson: { effectiveAt, mode: 'period_end', provider: 'REBILL' },
      });

      return reply.code(202).send({
        subscription: serializeSubscription(subscription),
        message: 'La cancelación quedó programada para el fin del período vigente. La llamada a Rebill se ejecutará en la fecha efectiva.',
      });
    }

    const effectiveAt = resolveScheduledChangeEffectiveAt(account.subscription);

    if (account.subscription.providerReferenceType === 'PREAPPROVAL' && account.subscription.providerReferenceId) {
      await cancelMercadoPagoRecurringSubscription({
        preapprovalId: account.subscription.providerReferenceId,
        plan: account.subscription.plan,
        billingCycle: 'monthly',
        countryCode: account.subscription.countryCode,
        businessName: account.businessName,
      });
    }

    const subscription = await prisma.accountSubscription.update({
      where: { accountId: account.id },
      data: {
        changeStatus: 'CANCELLATION_SCHEDULED',
        pendingPlan: 'INITIAL',
        changeEffectiveAt: effectiveAt,
        cancelAtPeriodEnd: true,
        checkoutUrl: null,
        lastProviderStatus: 'cancellation_scheduled',
      },
    });

    await recordAccountSubscriptionChange(prisma, {
      accountId: account.id,
      subscriptionId: subscription.id,
      type: 'CANCELLATION',
      status: 'CANCELLATION_SCHEDULED',
      fromPlan: account.plan,
      toPlan: 'INITIAL',
      fromProviderReferenceId: account.subscription.providerReferenceId,
      effectiveAt,
      note: 'cancellation_scheduled',
    });

    await recordSubscriptionEvent(prisma, {
      accountId: account.id,
      subscriptionId: subscription.id,
      eventType: 'CANCELLATION_REQUESTED',
      fromPlanCode: account.plan,
      toPlanCode: 'INITIAL',
      provider: account.subscription.provider ?? null,
      providerReferenceId: account.subscription.providerReferenceId,
      performedByUserId: request.authUser!.id,
      metadataJson: { effectiveAt },
    });

    return reply.code(202).send({
      subscription: serializeSubscription(subscription),
      message: 'No se realizarán nuevos cobros. Tu plan seguirá activo hasta el final del período vigente.',
    });
  });

  app.post('/payments/subscription/pause', { preHandler: [requireAuth] }, async (request, reply) => {
    const input = pauseAccountSubscriptionSchema.parse(request.body);
    const account = await loadCurrentOwnedAccount(request.authUser!.id);

    if (!account || !account.subscription || account.id !== input.accountId) {
      return reply.forbidden('No puedes pausar esa cuenta.');
    }

    if (account.subscription.provider === 'REBILL') {
      const rebillAccount = {
        ...account,
        subscription: account.subscription,
      };

      try {
        await requestRebillSubscriptionPause({
          account: rebillAccount,
          actorUserId: request.authUser!.id,
        });
      } catch (error) {
        if (error instanceof Error) {
          return reply.badRequest(error.message);
        }

        throw error;
      }

      const refreshed = await loadCurrentOwnedAccount(request.authUser!.id);
      const subscription = refreshed?.subscription ?? account.subscription;

      await recordSubscriptionEvent(prisma, {
        accountId: account.id,
        subscriptionId: account.subscription.id,
        eventType: 'PLAN_PAUSED',
        fromPlanCode: account.plan,
        toPlanCode: account.plan,
        provider: 'REBILL',
        providerReferenceId: account.subscription.providerReferenceId,
        performedByUserId: request.authUser!.id,
        metadataJson: { scheduled: false, provider: 'REBILL' },
      });

      return reply.code(202).send({
        subscription: serializeSubscription(subscription),
        message: 'La pausa fue solicitada a Rebill. El estado final quedará confirmado por webhook o reconciliación backend.',
      });
    }

    const effectiveAt = resolveScheduledChangeEffectiveAt(account.subscription);

    if (account.subscription.providerReferenceType === 'PREAPPROVAL' && account.subscription.providerReferenceId) {
      await updateMercadoPagoRecurringSubscription({
        preapprovalId: account.subscription.providerReferenceId,
        plan: account.subscription.plan,
        billingCycle: 'monthly',
        countryCode: account.subscription.countryCode,
        businessName: account.businessName,
        status: 'paused',
      });
    }

    const subscription = await prisma.accountSubscription.update({
      where: { accountId: account.id },
      data: {
        changeStatus: 'PAUSE_SCHEDULED',
        pendingPlan: null,
        changeEffectiveAt: effectiveAt,
        cancelAtPeriodEnd: true,
        pauseRequestedAt: new Date(),
        checkoutUrl: null,
        lastProviderStatus: 'pause_scheduled',
      },
    });

    await recordSubscriptionEvent(prisma, {
      accountId: account.id,
      subscriptionId: subscription.id,
      eventType: 'PLAN_PAUSED',
      fromPlanCode: account.plan,
      toPlanCode: account.plan,
      provider: account.subscription.provider ?? null,
      providerReferenceId: account.subscription.providerReferenceId,
      performedByUserId: request.authUser!.id,
      metadataJson: { effectiveAt, scheduled: true },
    });

    return reply.code(202).send({
      subscription: serializeSubscription(subscription),
      message: 'La pausa quedó programada para el final del período vigente. No se generarán nuevos cobros.',
    });
  });

  app.post('/payments/subscription/reactivate', { preHandler: [requireAuth] }, async (request, reply) => {
    const input = reactivateAccountSubscriptionSchema.parse(request.body);
    const account = await loadCurrentOwnedAccount(request.authUser!.id);

    if (!account || !account.subscription || account.id !== input.accountId) {
      return reply.forbidden('No puedes reactivar esa cuenta.');
    }

    if (account.subscription.provider === 'REBILL') {
      const rebillAccount = {
        ...account,
        subscription: account.subscription,
      };

      let result;
      try {
        result = await requestRebillSubscriptionReactivation({
          account: rebillAccount,
          actorUserId: request.authUser!.id,
        });
      } catch (error) {
        if (error instanceof Error) {
          return reply.badRequest(error.message);
        }

        throw error;
      }

      const refreshed = await loadCurrentOwnedAccount(request.authUser!.id);
      const subscription = refreshed?.subscription ?? account.subscription;

      await recordSubscriptionEvent(prisma, {
        accountId: account.id,
        subscriptionId: account.subscription.id,
        eventType: 'PLAN_REACTIVATED',
        fromPlanCode: account.plan,
        toPlanCode: account.plan,
        provider: 'REBILL',
        providerReferenceId: account.subscription.providerReferenceId,
        performedByUserId: request.authUser!.id,
        metadataJson: { provider: 'REBILL', localOnly: 'localOnly' in result },
      });

      return {
        subscription: serializeSubscription(subscription),
        message: 'La reactivación fue registrada. El estado final quedará confirmado por webhook o reconciliación backend.',
      };
    }

    if (!['CANCELLATION_SCHEDULED', 'PAUSE_SCHEDULED'].includes(account.subscription.changeStatus) || !account.subscription.providerReferenceId) {
      return reply.badRequest('No hay una cancelación o pausa programada que se pueda reactivar.');
    }

    await reactivateMercadoPagoRecurringSubscription({
      preapprovalId: account.subscription.providerReferenceId,
      plan: account.subscription.plan,
      billingCycle: 'monthly',
      countryCode: account.subscription.countryCode,
      businessName: account.businessName,
    });

    const subscription = await prisma.accountSubscription.update({
      where: { accountId: account.id },
      data: {
        changeStatus: 'NONE',
        pendingPlan: null,
        changeEffectiveAt: null,
        cancelAtPeriodEnd: false,
        lastProviderStatus: 'reactivation_pending',
      },
    });

    await recordAccountSubscriptionChange(prisma, {
      accountId: account.id,
      subscriptionId: subscription.id,
      type: 'REACTIVATION',
      status: 'REACTIVATION_PENDING',
      fromPlan: account.plan,
      toPlan: account.plan,
      toProviderReferenceId: account.subscription.providerReferenceId,
      note: 'reactivation_requested',
    });

    await recordSubscriptionEvent(prisma, {
      accountId: account.id,
      subscriptionId: subscription.id,
      eventType: 'PLAN_REACTIVATED',
      fromPlanCode: account.plan,
      toPlanCode: account.plan,
      provider: account.subscription.provider ?? null,
      providerReferenceId: account.subscription.providerReferenceId,
      performedByUserId: request.authUser!.id,
      metadataJson: { previousChangeStatus: account.subscription.changeStatus },
    });

    return {
      subscription: serializeSubscription(subscription),
      message: 'La renovación automática fue reactivada. Tu servicio seguirá cobrando normalmente en el próximo ciclo.',
    };
  });

  app.post('/payments/account/request-deletion', { preHandler: [requireAuth] }, async (request, reply) => {
    const input = requestAccountDeletionSchema.parse(request.body);
    const account = await loadCurrentOwnedAccount(request.authUser!.id);

    if (!account || account.id !== input.accountId) {
      return reply.forbidden('No puedes solicitar la baja definitiva de esa cuenta.');
    }

    const updatedAccount = await prisma.cuenta.update({
      where: { id: account.id },
      data: {
        deletionRequestedAt: new Date(),
        deletionReason: input.reason ?? null,
        deletionSource: 'CUSTOMER',
        canBeRestored: true,
      },
    });

    if (account.subscription) {
      await recordSubscriptionEvent(prisma, {
        accountId: account.id,
        subscriptionId: account.subscription.id,
        eventType: 'ACCOUNT_SOFT_DELETED',
        fromPlanCode: account.plan,
        toPlanCode: account.plan,
        performedByUserId: request.authUser!.id,
        metadataJson: { requestedOnly: true, reason: input.reason ?? null },
      });
    }

    return {
      accountId: updatedAccount.id,
      deletionRequestedAt: updatedAccount.deletionRequestedAt,
      canBeRestored: updatedAccount.canBeRestored,
      message: 'La solicitud de baja definitiva quedó registrada. Tus datos no se eliminarán físicamente.',
    };
  });

  app.post('/payments/mercado-pago/recurring-subscriptions', { preHandler: [requireAuth] }, async (request, reply) => {
    const input = createMercadoPagoSubscriptionSchema.parse(request.body);
    let account = await loadCurrentOwnedAccount(request.authUser!.id);

    if (!account || !account.subscription || account.id !== input.accountId) {
      return reply.forbidden('No puedes iniciar pagos para esa cuenta.');
    }

    const countryCode = normalizeCountryCode(input.country);
    const targetPlan = planIdToAccountPlan(input.planId);
    const hadIncompletePendingCheckout = isIncompleteMercadoPagoPendingSubscription(account.subscription, targetPlan);

    if (account.subscription.providerReferenceId && (hasReusableMercadoPagoCheckout(account.subscription, targetPlan) || hadIncompletePendingCheckout)) {
      const refreshed = await syncMercadoPagoPreapprovalSubscription(account.subscription.providerReferenceId).catch(() => null);
      if (refreshed) {
        const reloadedAccount = await loadCurrentOwnedAccount(request.authUser!.id);
        if (!reloadedAccount || !reloadedAccount.subscription || reloadedAccount.id !== input.accountId) {
          return reply.forbidden('No puedes iniciar pagos para esa cuenta.');
        }

        account = reloadedAccount;
      }
    }

    const currentSubscription = account.subscription;
    if (!currentSubscription) {
      return reply.forbidden('No puedes iniciar pagos para esa cuenta.');
    }

    if (currentSubscription.status === 'ACTIVE' && currentSubscription.changeStatus !== 'UPGRADE_PENDING' && targetPlan === currentSubscription.plan) {
      return {
        checkoutUrl: null,
        subscription: serializeSubscription(currentSubscription),
        message: 'La cuenta ya tiene una suscripción activa para ese plan.',
      };
    }

    const highRiskRetryBlock = resolveMercadoPagoHighRiskRetryBlock(currentSubscription);
    if (highRiskRetryBlock && targetPlan === currentSubscription.plan) {
      request.log.info({
        mercadopago: {
          accountId: account.id,
          subscriptionId: currentSubscription.id,
          lastPaymentStatus: currentSubscription.lastPaymentStatus ?? null,
          lastProviderStatus: currentSubscription.lastProviderStatus ?? null,
          retryAvailableAt: highRiskRetryBlock.retryAvailableAt,
          cooldownHours: env.MERCADOPAGO_HIGH_RISK_RETRY_COOLDOWN_HOURS,
        },
      }, 'Mercado Pago recurring retry blocked by antifraud cooldown');

      return reply.code(429).send({
        checkoutUrl: null,
        subscription: serializeSubscription(currentSubscription),
        message: highRiskRetryBlock.message,
      });
    }

    if (hasReusableMercadoPagoCheckout(currentSubscription, targetPlan)) {
      return {
        checkoutUrl: currentSubscription.checkoutUrl ?? null,
        subscription: serializeSubscription(currentSubscription),
        message: currentSubscription.status === 'ACTIVE'
          ? 'La cuenta ya tiene una suscripción activa para ese plan.'
          : 'Ya existe una suscripción pendiente para este plan. Reutilizá el checkout existente.',
      };
    }

    const recoveredIncompletePendingCheckout = hadIncompletePendingCheckout
      || isIncompleteMercadoPagoPendingSubscription(currentSubscription, targetPlan);

    const { context: providerSelectionContext, selection: providerSelection } = await resolveSubscriptionProviderDecisionForAccount({
      accountId: account.id,
      countryCode,
      plan: targetPlan,
      billingCycle: input.billingCycle,
    });
    logSaasCheckoutProviderSelection(request, {
      accountId: account.id,
      context: providerSelectionContext,
      selection: providerSelection,
    });

    if (providerSelection.decision === 'BLOCKED') {
      return replyBlockedProviderSelection(reply, providerSelection);
    }

    if (!providerSelection.provider) {
      return replyBlockedProviderSelection(reply, buildBlockedProviderSelection(providerSelection, {
        reason: 'MISSING_PROVIDER_CONFIG',
        message: 'No se pudo resolver un provider operativo para esta suscripción.',
      }));
    }

    const provider = providerSelection.provider;
    const gatewayCountryCode = resolveGatewayCountryCodeForSelectedProvider({
      provider,
      requestedCountryCode: countryCode,
      currentSubscriptionCountryCode: currentSubscription.countryCode,
    });

    await prisma.cuenta.update({
      where: { id: account.id },
      data: { countryCode },
    });

    await prisma.accountSubscription.update({
      where: { accountId: account.id },
      data: {
        countryCode: gatewayCountryCode,
        plan: targetPlan,
      },
    });

    if (provider === 'MANUAL') {
      const subscription = await persistManualSubscriptionSelection({
        accountId: account.id,
        countryCode,
        plan: targetPlan,
      });

      return reply.code(202).send({
        checkoutUrl: null,
        subscription: serializeSubscription(subscription),
        message: 'La suscripción requiere activación manual. Te vamos a contactar para activarla.',
      });
    }

    const gateway = getPaymentGateway({ provider, scope: 'PLATFORM_SAAS' });

    if (provider === 'REBILL') {
      try {
        const rebillRuntimeConfig = await resolveRebillRuntimeConfig();
        if (!rebillRuntimeConfig.enabled) {
          return replyBlockedProviderSelection(reply, buildBlockedProviderSelection(providerSelection, {
            reason: 'PROVIDER_DISABLED',
            message: 'Rebill está deshabilitado para esta selección de suscripción.',
          }));
        }

        if (!rebillRuntimeConfig.operational) {
          return replyBlockedProviderSelection(reply, buildBlockedProviderSelection(providerSelection, {
            reason: 'MISSING_PROVIDER_CONFIG',
            message: 'Rebill no tiene configuración local suficiente para iniciar la suscripción.',
          }));
        }

        const paymentLinkResult = await gateway.createSubscription({
          scope: 'PLATFORM_SAAS',
          plan: targetPlan,
          planId: input.planId,
          billingCycle: input.billingCycle,
          countryCode: gatewayCountryCode,
          account: {
            id: account.id,
            businessName: account.businessName,
            owner: {
              nombre: account.owner.nombre,
              apellido: account.owner.apellido,
              email: account.owner.email,
            },
          },
          subscription: {
            id: currentSubscription.id,
            externalReference: currentSubscription.externalReference,
          },
          logger: request.log,
        });

        const paymentLink = paymentLinkResult?.raw ?? null;
        if (!paymentLink) {
          const subscription = await prisma.accountSubscription.update({
            where: { accountId: account.id },
            data: {
              plan: targetPlan,
              status: 'PENDING_PAYMENT',
              provider,
              providerReferenceType: null,
              providerReferenceId: null,
              providerPaymentId: null,
              checkoutUrl: null,
              lastProviderStatus: 'rebill_not_configured',
              nextBillingAt: null,
              gracePeriodEndsAt: null,
            },
          });

          return reply.code(202).send({
            checkoutUrl: null,
            subscription: serializeSubscription(subscription),
            message: 'Rebill todavía no está configurado en este entorno. Verificá la configuración del backend para continuar con el pago.',
          });
        }

        const checkoutUrl = paymentLinkResult?.checkoutUrl ?? null;
        const paymentStatus = typeof paymentLink.status === 'string' ? paymentLink.status : null;
        const nextStatus = mapRebillPaymentStatusToInternal(paymentStatus) ?? 'PENDING_PAYMENT';

        request.log.info({
          rebill: {
            paymentLinkId: typeof paymentLink.id === 'string' ? paymentLink.id : null,
            status: paymentStatus,
            checkoutUrlPresent: Boolean(checkoutUrl),
          },
          accountId: account.id,
        }, 'Rebill payment link created');

        const subscription = await prisma.accountSubscription.update({
          where: { accountId: account.id },
          data: {
            plan: targetPlan,
            status: nextStatus,
            provider,
            providerReferenceType: null,
            providerReferenceId: null,
            providerPaymentId: typeof paymentLink.id === 'string' ? paymentLink.id : null,
            checkoutUrl,
            lastProviderStatus: paymentStatus,
            lastPaymentStatus: paymentStatus,
            recurringCurrency: typeof paymentLink.currency_id === 'string' ? paymentLink.currency_id : providerSelection.currency,
            nextBillingAt: null,
            gracePeriodEndsAt: null,
            activatedAt: nextStatus === 'ACTIVE' ? new Date() : null,
            cancelledAt: nextStatus === 'CANCELLED' ? new Date() : null,
          },
        });

        if (subscription.status === 'ACTIVE') {
          await prisma.cuenta.update({
            where: { id: subscription.accountId },
            data: { plan: subscription.plan },
          });
        }

        return {
          checkoutUrl,
          subscription: serializeSubscription(subscription),
        };
      } catch (error) {
        const normalizedGatewayError = normalizePaymentGatewayError(error, provider);
        request.log.error({
          accountId: account.id,
          provider,
          error: normalizedGatewayError.message,
        }, 'Rebill payment link creation failed');

        const subscription = await prisma.accountSubscription.update({
          where: { accountId: account.id },
          data: {
            plan: targetPlan,
            status: 'PENDING_PAYMENT',
            provider,
            providerReferenceType: null,
            providerReferenceId: null,
            providerPaymentId: null,
            checkoutUrl: null,
            lastProviderStatus: normalizedGatewayError.message,
            nextBillingAt: null,
            gracePeriodEndsAt: null,
          },
        });

        return reply.code(202).send({
          checkoutUrl: null,
          subscription: serializeSubscription(subscription),
          message: 'No pudimos iniciar Rebill en este entorno. Verificá la configuración del backend para continuar con el pago.',
        });
      }
    }

    let recurringPayloadSummary: ReturnType<typeof summarizeMercadoPagoRecurringSubscriptionPayload> | null = null;
    let currentMercadoPagoUserSummary: ReturnType<typeof summarizeMercadoPagoUser> | null = null;
    let matchesConfiguredSeller: boolean | null = null;

    try {
      const runtimeMercadoPagoConfig = await resolveMercadoPagoRuntimeConfig();
      const payerEmailCandidates = [account.owner.email, request.authUser?.email]
        .map((value) => value?.trim() ?? '')
        .filter(Boolean);
      const resolvedPayerEmail = payerEmailCandidates.find((value) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value))
        ?? payerEmailCandidates[0]
        ?? '';

      const recurringPayload = buildMercadoPagoRecurringSubscriptionPayload({
        plan: targetPlan,
        planId: input.planId,
        billingCycle: input.billingCycle,
        countryCode: gatewayCountryCode,
        account: {
          id: account.id,
          businessName: account.businessName,
          owner: {
            nombre: account.owner.nombre,
            apellido: account.owner.apellido,
            email: resolvedPayerEmail,
          },
        },
        subscription: {
          id: currentSubscription.id,
          externalReference: currentSubscription.externalReference,
        },
      }, {
        backUrl: runtimeMercadoPagoConfig.backUrl ?? undefined,
        notificationUrl: runtimeMercadoPagoConfig.notificationUrl ?? undefined,
      });
      recurringPayloadSummary = summarizeMercadoPagoRecurringSubscriptionPayload(recurringPayload ?? {});

      if (runtimeMercadoPagoConfig.environment === 'production' && isMercadoPagoTestEmail(resolvedPayerEmail)) {
        throw new Error('En producción no se pueden usar compradores TEST de Mercado Pago.');
      }

      if (runtimeMercadoPagoConfig.environment === 'sandbox' && !isMercadoPagoTestEmail(resolvedPayerEmail)) {
        throw new Error('En sandbox, el comprador de Mercado Pago debe ser una cuenta TEST.');
      }

      if (runtimeMercadoPagoConfig.sellerUserId) {
        try {
          const validation = await validateMercadoPagoConnection({ sellerUserId: runtimeMercadoPagoConfig.sellerUserId });
          currentMercadoPagoUserSummary = summarizeMercadoPagoUser(validation.user);
          matchesConfiguredSeller = validation.matchesConfiguredSeller;

          if (matchesConfiguredSeller === false) {
            throw new Error('El access token de Mercado Pago no pertenece al vendedor configurado.');
          }
        } catch (error) {
          if (error instanceof Error && error.message === 'El access token de Mercado Pago no pertenece al vendedor configurado.') {
            throw error;
          }

          const debugConfig = await getMercadoPagoDebugConfig();
          request.log.warn({
            mercadopago: {
              ...debugConfig,
              currentUserError: error instanceof Error ? error.message : 'fetch_current_user_failed',
            },
          }, 'Mercado Pago seller diagnostics failed');
        }
      }

      const debugConfig = await getMercadoPagoDebugConfig();
      request.log.info({
        mercadopago: {
          ...debugConfig,
          payload: recurringPayloadSummary,
          currentUser: currentMercadoPagoUserSummary,
          matchesConfiguredSeller,
          internalUserId: request.authUser!.id,
          accountId: account.id,
          currentPlan: account.plan,
          targetPlan,
          planId: input.planId,
          billingCycle: input.billingCycle,
          amount: recurringPayloadSummary.transactionAmount ?? null,
          currencyId: recurringPayloadSummary.currencyId ?? null,
        },
      }, 'Creating Mercado Pago recurring subscription');

      const preapprovalResult = await gateway.createSubscription({
        scope: 'PLATFORM_SAAS',
        plan: targetPlan,
        planId: input.planId,
        billingCycle: input.billingCycle,
        countryCode: gatewayCountryCode,
        account: {
          id: account.id,
          businessName: account.businessName,
          owner: {
            nombre: account.owner.nombre,
            apellido: account.owner.apellido,
            email: resolvedPayerEmail,
          },
        },
        subscription: {
          id: currentSubscription.id,
          externalReference: currentSubscription.externalReference,
        },
        deviceSessionId: input.deviceSessionId ?? null,
        logger: request.log,
      });

      const preapproval = preapprovalResult?.raw ?? null;

      if (!preapproval) {
        const subscription = await prisma.accountSubscription.update({
          where: { accountId: account.id },
          data: {
            plan: targetPlan,
            status: 'PENDING_PAYMENT',
            provider,
            providerReferenceType: 'PREAPPROVAL',
            checkoutUrl: null,
            lastProviderStatus: 'mercadopago_not_configured',
            nextBillingAt: null,
            gracePeriodEndsAt: null,
          },
        });

        return reply.code(202).send({
          checkoutUrl: null,
          subscription: serializeSubscription(subscription),
          message: 'Mercado Pago todavía no está configurado en este entorno. Verificá la configuración del backend para continuar con el pago.',
        });
      }

      const checkoutUrl = preapprovalResult?.checkoutUrl ?? null;
      const createdDebugConfig = await getMercadoPagoDebugConfig();
      request.log.info({
        mercadopago: {
          ...createdDebugConfig,
          currentUser: currentMercadoPagoUserSummary,
          matchesConfiguredSeller,
          ...summarizeMercadoPagoPreapproval(preapproval, checkoutUrl),
        },
        accountId: account.id,
      }, 'Mercado Pago recurring subscription created');

      const subscription = await prisma.accountSubscription.update({
        where: { accountId: account.id },
        data: {
          plan: targetPlan,
          status: mapMercadoPagoPreapprovalStatus(preapproval.status),
          provider,
          providerReferenceType: 'PREAPPROVAL',
          providerReferenceId: preapproval.id,
          checkoutUrl,
          lastProviderStatus: recoveredIncompletePendingCheckout
            ? 'Suscripción pendiente incompleta recuperada; se generó un nuevo checkout.'
            : preapproval.status ?? null,
          nextBillingAt: parseProviderDate(preapproval.next_payment_date),
          gracePeriodEndsAt: null,
          activatedAt: mapMercadoPagoPreapprovalStatus(preapproval.status) === 'ACTIVE' ? new Date() : null,
          cancelledAt: mapMercadoPagoPreapprovalStatus(preapproval.status) === 'CANCELLED' ? new Date() : null,
          recurringAmount: typeof preapproval.auto_recurring?.transaction_amount === 'number' ? Math.round(preapproval.auto_recurring.transaction_amount) : null,
          recurringCurrency: preapproval.auto_recurring?.currency_id ?? null,
          recurringInterval: preapproval.auto_recurring?.frequency ?? null,
          recurringIntervalUnit: preapproval.auto_recurring?.frequency_type ?? null,
        },
      });

      if (subscription.status === 'ACTIVE') {
        await prisma.cuenta.update({
          where: { id: subscription.accountId },
          data: { plan: subscription.plan },
        });
      }

      return {
        checkoutUrl,
        subscription: serializeSubscription(subscription),
      };
    } catch (error) {
      if (error instanceof MercadoPagoRecurringConfigurationError) {
        await storeMercadoPagoLastError(error.message, request.authUser?.id ?? null);
        request.log.warn({
          mercadopago: {
            payload: recurringPayloadSummary,
            currentUser: currentMercadoPagoUserSummary,
            matchesConfiguredSeller,
            code: error.code,
            countryCode: error.countryCode,
            currencyId: error.currencyId,
            amount: error.amount,
            minimumAmount: error.minimumAmount,
            payerEmailMasked: error.payerEmailMasked,
            backUrl: recurringPayloadSummary?.backUrl ?? error.sanitizedBackUrl ?? null,
            transactionAmount: recurringPayloadSummary?.transactionAmount ?? error.amount,
            currency: recurringPayloadSummary?.currencyId ?? error.currencyId,
          },
          accountId: account.id,
        }, 'Mercado Pago recurring subscription blocked by local validation');

        return replyMercadoPagoRecurringConfigurationError(reply, error);
      }

      const normalizedGatewayError = normalizePaymentGatewayError(error, provider);
      const providerError = error instanceof MercadoPagoApiError ? sanitizeMercadoPagoApiError(error.raw) : null;
      const errorStatusCode = error instanceof MercadoPagoApiError ? error.statusCode : null;
      const errorRequestId = error instanceof MercadoPagoApiError ? error.requestId : null;
      const errorContext = error instanceof MercadoPagoApiError ? error.context : null;
      const clientMessageBase = providerError?.humanizedMessage ?? normalizedGatewayError.message;
      const clientMessage = providerError?.rejectedField || !errorRequestId
        ? clientMessageBase
        : `${clientMessageBase} Ref MP: ${errorRequestId}.`;
      const lastErrorMessage = errorStatusCode
        ? `${errorStatusCode}: ${clientMessageBase}`
        : clientMessageBase;

      await storeMercadoPagoLastError(lastErrorMessage, request.authUser?.id ?? null);
      const debugConfig = await getMercadoPagoDebugConfig();
      request.log.error({
        mercadopago: {
          ...debugConfig,
          payload: recurringPayloadSummary,
          currentUser: currentMercadoPagoUserSummary,
          matchesConfiguredSeller,
          errorStatusCode,
          errorCode: providerError?.code ?? null,
          errorMessage: providerError?.message ?? normalizedGatewayError.message,
          errorRequestId,
          rejectedField: providerError?.rejectedField ?? null,
          backUrl: errorContext?.backUrl ?? recurringPayloadSummary?.backUrl ?? null,
          transactionAmount: errorContext?.payload.transactionAmount ?? recurringPayloadSummary?.transactionAmount ?? null,
          currency: errorContext?.payload.currencyId ?? recurringPayloadSummary?.currencyId ?? null,
          errorPayload: error instanceof MercadoPagoApiError ? error.payload : null,
          errorContext,
          providerError,
        },
        accountId: account.id,
        error: normalizedGatewayError.message,
      }, 'Mercado Pago recurring subscription creation failed');

      const subscription = await prisma.accountSubscription.update({
        where: { accountId: account.id },
        data: {
          plan: targetPlan,
          status: 'PENDING_PAYMENT',
          provider,
          providerReferenceType: 'PREAPPROVAL',
          checkoutUrl: null,
          lastProviderStatus: clientMessageBase,
          nextBillingAt: null,
          gracePeriodEndsAt: null,
        },
      });

      return reply.code(202).send({
        checkoutUrl: null,
        subscription: serializeSubscription(subscription),
        message: clientMessage,
        debug: {
          payload: recurringPayloadSummary,
          currentUser: currentMercadoPagoUserSummary,
          matchesConfiguredSeller,
          gatewayError: normalizedGatewayError,
          errorStatusCode,
          errorRequestId,
          rejectedField: providerError?.rejectedField ?? null,
          errorMessage: normalizedGatewayError.message,
          backUrl: errorContext?.backUrl ?? recurringPayloadSummary?.backUrl ?? null,
          transactionAmount: errorContext?.payload.transactionAmount ?? recurringPayloadSummary?.transactionAmount ?? null,
          currency: errorContext?.payload.currencyId ?? recurringPayloadSummary?.currencyId ?? null,
          errorPayload: error instanceof MercadoPagoApiError ? error.payload : null,
          errorContext,
          providerError,
        },
      });
    }
  });

  app.post('/payments/mercado-pago/subscriptions', { preHandler: [requireAuth] }, async (request, reply) => {
    const input = createMercadoPagoSubscriptionSchema.parse(request.body);
    const account = await loadOwnedAccount(request.authUser!.id);

    if (!account || !account.subscription || account.id !== input.accountId) {
      return reply.forbidden('No puedes iniciar pagos para esa cuenta.');
    }

    if (!paidPlanIdMatchesAccountPlan(input.planId, account.plan)) {
      return reply.badRequest('El plan indicado no coincide con la suscripción de la cuenta.');
    }

    const countryCode = normalizeCountryCode(input.country);

    const { context: providerSelectionContext, selection: providerSelection } = await resolveSubscriptionProviderDecisionForAccount({
      accountId: account.id,
      countryCode,
      plan: account.plan,
      billingCycle: input.billingCycle,
    });
    logSaasCheckoutProviderSelection(request, {
      accountId: account.id,
      context: providerSelectionContext,
      selection: providerSelection,
    });

    if (providerSelection.decision === 'BLOCKED') {
      return replyBlockedProviderSelection(reply, providerSelection);
    }

    if (!providerSelection.provider) {
      return replyBlockedProviderSelection(reply, buildBlockedProviderSelection(providerSelection, {
        reason: 'MISSING_PROVIDER_CONFIG',
        message: 'No se pudo resolver un provider operativo para esta suscripción.',
      }));
    }

    const provider = providerSelection.provider;
    const gatewayCountryCode = resolveGatewayCountryCodeForSelectedProvider({
      provider,
      requestedCountryCode: countryCode,
      currentSubscriptionCountryCode: account.subscription.countryCode,
    });

    await prisma.cuenta.update({
      where: { id: account.id },
      data: { countryCode },
    });

    await prisma.accountSubscription.update({
      where: { accountId: account.id },
      data: { countryCode: gatewayCountryCode },
    });

    if (provider === 'MANUAL') {
      const subscription = await persistManualSubscriptionSelection({
        accountId: account.id,
        countryCode,
      });

      return reply.code(202).send({
        checkoutUrl: null,
        subscription: serializeSubscription(subscription),
        message: 'La suscripción requiere activación manual. Te vamos a contactar para activarla.',
      });
    }

    const gateway = getPaymentGateway({ provider, scope: 'PLATFORM_SAAS' });

    if (provider === 'REBILL') {
      try {
        const rebillRuntimeConfig = await resolveRebillRuntimeConfig();
        if (!rebillRuntimeConfig.enabled) {
          return replyBlockedProviderSelection(reply, buildBlockedProviderSelection(providerSelection, {
            reason: 'PROVIDER_DISABLED',
            message: 'Rebill está deshabilitado para esta selección de suscripción.',
          }));
        }

        if (!rebillRuntimeConfig.operational) {
          return replyBlockedProviderSelection(reply, buildBlockedProviderSelection(providerSelection, {
            reason: 'MISSING_PROVIDER_CONFIG',
            message: 'Rebill no tiene configuración local suficiente para iniciar la suscripción.',
          }));
        }

        const paymentLinkResult = await gateway.createSubscription({
          scope: 'PLATFORM_SAAS',
          plan: account.plan,
          planId: input.planId,
          billingCycle: input.billingCycle,
          countryCode: gatewayCountryCode,
          account: {
            id: account.id,
            businessName: account.businessName,
            owner: {
              nombre: account.owner.nombre,
              apellido: account.owner.apellido,
              email: account.owner.email,
            },
          },
          subscription: {
            id: account.subscription.id,
            externalReference: account.subscription.externalReference,
          },
          logger: request.log,
        });

        const paymentLink = paymentLinkResult?.raw ?? null;
        if (!paymentLink) {
          const subscription = await prisma.accountSubscription.update({
            where: { accountId: account.id },
            data: {
              status: 'PENDING_PAYMENT',
              provider,
              providerReferenceType: null,
              providerReferenceId: null,
              providerPaymentId: null,
              checkoutUrl: null,
              lastProviderStatus: 'rebill_not_configured',
              nextBillingAt: null,
              gracePeriodEndsAt: null,
            },
          });

          return reply.code(202).send({
            checkoutUrl: null,
            subscription: serializeSubscription(subscription),
            message: 'Rebill todavía no está configurado en este entorno. Verificá la configuración del backend para continuar con el pago.',
          });
        }

        const checkoutUrl = paymentLinkResult?.checkoutUrl ?? null;
        const paymentStatus = typeof paymentLink.status === 'string' ? paymentLink.status : null;
        const nextStatus = mapRebillPaymentStatusToInternal(paymentStatus) ?? 'PENDING_PAYMENT';

        request.log.info({
          rebill: {
            paymentLinkId: typeof paymentLink.id === 'string' ? paymentLink.id : null,
            status: paymentStatus,
            checkoutUrlPresent: Boolean(checkoutUrl),
          },
          accountId: account.id,
        }, 'Rebill payment link created');

        const subscription = await prisma.accountSubscription.update({
          where: { accountId: account.id },
          data: {
            status: nextStatus,
            provider,
            providerReferenceType: null,
            providerReferenceId: null,
            providerPaymentId: typeof paymentLink.id === 'string' ? paymentLink.id : null,
            checkoutUrl,
            lastProviderStatus: paymentStatus,
            lastPaymentStatus: paymentStatus,
            recurringCurrency: typeof paymentLink.currency_id === 'string' ? paymentLink.currency_id : providerSelection.currency,
            nextBillingAt: null,
            gracePeriodEndsAt: null,
            activatedAt: nextStatus === 'ACTIVE' ? new Date() : null,
            cancelledAt: nextStatus === 'CANCELLED' ? new Date() : null,
          },
        });

        if (subscription.status === 'ACTIVE') {
          await prisma.cuenta.update({
            where: { id: subscription.accountId },
            data: { plan: subscription.plan },
          });
        }

        return {
          checkoutUrl,
          subscription: serializeSubscription(subscription),
        };
      } catch (error) {
        const normalizedGatewayError = normalizePaymentGatewayError(error, provider);
        request.log.error({
          accountId: account.id,
          provider,
          error: normalizedGatewayError.message,
        }, 'Rebill payment link creation failed');

        const subscription = await prisma.accountSubscription.update({
          where: { accountId: account.id },
          data: {
            status: 'PENDING_PAYMENT',
            provider,
            providerReferenceType: null,
            providerReferenceId: null,
            providerPaymentId: null,
            checkoutUrl: null,
            lastProviderStatus: normalizedGatewayError.message,
            nextBillingAt: null,
            gracePeriodEndsAt: null,
          },
        });

        return reply.code(202).send({
          checkoutUrl: null,
          subscription: serializeSubscription(subscription),
          message: 'No pudimos iniciar Rebill en este entorno. Verificá la configuración del backend para continuar con el pago.',
        });
      }
    }

    try {
      const attemptAt = new Date().toISOString();
      const debugConfig = await getMercadoPagoDebugConfig();
      const payload = summarizeMercadoPagoPreferencePayload(buildMercadoPagoSubscriptionPreferencePayload({
        plan: account.plan,
        planId: input.planId,
        billingCycle: input.billingCycle,
        countryCode: gatewayCountryCode,
        account: {
          id: account.id,
          businessName: account.businessName,
          owner: {
            nombre: account.owner.nombre,
            apellido: account.owner.apellido,
            email: account.owner.email,
          },
        },
        subscription: {
          id: account.subscription.id,
          externalReference: account.subscription.externalReference,
        },
      }) ?? {});

      request.log.info({
        mercadopago: {
          ...debugConfig,
          payload,
          attemptedAt: attemptAt,
          internalUserId: request.authUser!.id,
          accountId: account.id,
          plan: account.plan,
          planId: input.planId,
          billingCycle: input.billingCycle,
          amount: payload.unitPrice ?? null,
          currencyId: payload.currencyId ?? null,
        },
      }, 'Creating Mercado Pago preference');

      const preferenceResult = await gateway.createCheckoutPayment({
        scope: 'PLATFORM_SAAS',
        plan: account.plan,
        planId: input.planId,
        billingCycle: input.billingCycle,
        countryCode,
        account: {
          id: account.id,
          businessName: account.businessName,
          owner: {
            nombre: account.owner.nombre,
            apellido: account.owner.apellido,
            email: account.owner.email,
          },
        },
        subscription: {
          id: account.subscription.id,
          externalReference: account.subscription.externalReference,
        },
      });

      const preference = preferenceResult?.raw ?? null;

      if (!preference) {
        const subscription = await prisma.accountSubscription.update({
          where: { accountId: account.id },
          data: {
            status: 'PENDING_PAYMENT',
            provider,
            checkoutUrl: null,
            lastProviderStatus: 'mercadopago_not_configured',
            nextBillingAt: null,
            gracePeriodEndsAt: null,
          },
        });

        return reply.code(202).send({
          checkoutUrl: null,
          subscription: serializeSubscription(subscription),
          message: 'Mercado Pago todavía no está configurado en este entorno. Verificá la configuración del backend para continuar con el pago.',
        });
      }

      const checkoutUrl = preferenceResult?.checkoutUrl ?? null;
      const createdDebugConfig = await getMercadoPagoDebugConfig();
      request.log.info({
        mercadopago: {
          ...createdDebugConfig,
          ...summarizeMercadoPagoPreference({
            id: preference.id,
            init_point: preference.init_point ?? undefined,
            sandbox_init_point: preference.sandbox_init_point ?? undefined,
          }, checkoutUrl),
        },
        accountId: account.id,
      }, 'Mercado Pago preference created');

      const subscription = await prisma.accountSubscription.update({
        where: { accountId: account.id },
        data: {
          status: 'PENDING_PAYMENT',
          provider,
          providerReferenceId: preference.id,
          checkoutUrl,
          nextBillingAt: null,
          gracePeriodEndsAt: null,
        },
      });

      return {
        checkoutUrl,
        subscription: serializeSubscription(subscription),
      };
    } catch (error) {
      const normalizedGatewayError = normalizePaymentGatewayError(error, provider);
      await storeMercadoPagoLastError(normalizedGatewayError.message, request.authUser?.id ?? null);
      const debugConfig = await getMercadoPagoDebugConfig();
      request.log.error({ mercadopago: debugConfig, accountId: account.id, error: normalizedGatewayError.message }, 'Mercado Pago preference creation failed');

      const subscription = await prisma.accountSubscription.update({
        where: { accountId: account.id },
        data: {
          status: 'PENDING_PAYMENT',
          provider,
          checkoutUrl: null,
          lastProviderStatus: normalizedGatewayError.message,
          nextBillingAt: null,
          gracePeriodEndsAt: null,
        },
      });

      return reply.code(202).send({
        checkoutUrl: null,
        subscription: serializeSubscription(subscription),
        message: 'No pudimos iniciar Mercado Pago en este entorno. Verificá la configuración del backend para continuar con el pago.',
      });
    }
  });

  app.post('/payments/mercado-pago/webhook', async (request) => {
    const body = request.body as { data?: { id?: string | number }; type?: string; action?: string } | null;
    const query = request.query as { 'data.id'?: string; id?: string; topic?: string; type?: string };

    const resourceId = String(body?.data?.id ?? query['data.id'] ?? query.id ?? '');
    const eventType = body?.type ?? body?.action ?? query.type ?? query.topic ?? '';
    const action = body?.action ?? null;
    const resourceType = eventType.includes('authorized_payment')
      ? 'authorized_payment'
      : eventType.includes('preapproval')
        ? 'preapproval'
        : eventType.includes('payment')
          ? 'payment'
          : null;

    request.log.info({
      mercadopago: {
        headers: {
          contentType: request.headers['content-type'] ?? null,
          userAgent: request.headers['user-agent'] ?? null,
          xSignature: request.headers['x-signature'] ?? null,
          xRequestId: request.headers['x-request-id'] ?? null,
        },
        query,
        body: {
          type: body?.type ?? null,
          action: body?.action ?? null,
          dataId: body?.data?.id ?? null,
        },
      },
    }, 'Mercado Pago webhook received');

    const payloadJson = JSON.parse(JSON.stringify({
      query,
      body: {
        type: body?.type ?? null,
        action: body?.action ?? null,
        dataId: body?.data?.id ?? null,
      },
    })) as Prisma.InputJsonValue;

    const webhookEvent = await recordMercadoPagoWebhookEvent({
      eventType,
      action,
      resourceType,
      resourceId: resourceId || null,
      requestId: typeof request.headers['x-request-id'] === 'string' ? request.headers['x-request-id'] : null,
      payloadJson,
    }).catch(() => null);

    if (!resourceId || !resourceType) {
      return { ok: true };
    }

    let subscription = null;

    try {
      if (resourceType === 'authorized_payment') {
        subscription = await syncMercadoPagoAuthorizedPaymentSubscription(resourceId);
      } else if (resourceType === 'preapproval') {
        subscription = await syncMercadoPagoPreapprovalSubscription(resourceId);
      } else {
        subscription = await syncMercadoPagoSubscription(resourceId);
      }
    } catch {
      // Webhook remains idempotent even when the provider is not configured locally.
    }

    if (webhookEvent) {
      await prisma.paymentWebhookEvent.update({
        where: { id: webhookEvent.id },
        data: {
          externalReference: subscription?.externalReference ?? null,
          accountId: subscription?.accountId ?? null,
          subscriptionId: subscription?.id ?? null,
          processedAt: new Date(),
        },
      }).catch(() => null);
    }

    return { ok: true };
  });

  app.post('/payments/rebill/webhook', async (request) => {
    const normalized = normalizeRebillWebhookEvent(request.body);

    request.log.info({
      rebill: {
        headers: {
          contentType: request.headers['content-type'] ?? null,
          userAgent: request.headers['user-agent'] ?? null,
          xRequestId: request.headers['x-request-id'] ?? null,
        },
        eventId: normalized.eventId,
        eventType: normalized.eventType,
        resourceType: normalized.resourceType,
        resourceId: normalized.resourceId,
      },
    }, 'Rebill webhook received');

    const duplicate = await findExistingRebillWebhookEvent(normalized.eventId);
    if (duplicate) {
      return { ok: true };
    }

    const webhookEvent = await recordRebillWebhookEvent({
      eventId: normalized.eventId,
      eventType: normalized.eventType,
      action: normalized.action,
      resourceType: normalized.resourceType,
      resourceId: normalized.resourceId,
      externalReference: normalized.externalReference ?? normalized.metadata.externalReference,
      payloadJson: toJsonValue(normalized.payloadJson),
    }).catch(() => null);

    const result = await syncRebillWebhookSubscription(normalized).catch((error) => {
      request.log.error({
        rebill: {
          eventId: normalized.eventId,
          eventType: normalized.eventType,
          resourceType: normalized.resourceType,
          resourceId: normalized.resourceId,
        },
        error: error instanceof Error ? error.message : 'rebill_webhook_sync_failed',
      }, 'Rebill webhook sync failed');

      return {
        normalized,
        subscription: null as ResolvedRebillSubscription,
        changed: false,
      };
    });

    if (webhookEvent) {
      await prisma.paymentWebhookEvent.update({
        where: { id: webhookEvent.id },
        data: {
          externalReference: result.normalized.externalReference ?? result.normalized.metadata.externalReference,
          accountId: result.subscription?.accountId ?? result.normalized.metadata.accountId,
          subscriptionId: result.subscription?.id ?? null,
          processedAt: new Date(),
        },
      }).catch(() => null);
    }

    return { ok: true };
  });
}