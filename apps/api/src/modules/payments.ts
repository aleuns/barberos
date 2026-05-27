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
import { FastifyInstance } from 'fastify';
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
  paidPlanIdMatchesAccountPlan,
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
import { calculateProration, listPlanCatalog, recordSubscriptionEvent, resolvePlanCommercialSnapshot } from '../services/plan-catalog.service';
import { awardReferralPointsIfEligible } from '../services/referral.service';

const pauseAccountSubscriptionSchema = z.object({
  accountId: z.string().min(1),
});

const requestAccountDeletionSchema = z.object({
  accountId: z.string().min(1),
  reason: z.string().trim().max(500).optional(),
});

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

async function activateSubscriptionManually(accountId: string, note: string) {
  return prisma.$transaction(async (tx) => {
    const current = await tx.accountSubscription.findUnique({
      where: { accountId },
      select: {
        id: true,
        accountId: true,
        plan: true,
        status: true,
        provider: true,
      },
    });

    if (!current) {
      throw new Error('No encontramos una suscripción asociada a la cuenta indicada.');
    }

    if (current.status === 'ACTIVE') {
      return current;
    }

    if (current.status !== 'PENDING_ACTIVATION' || current.provider !== 'MANUAL') {
      throw new Error('Solo se pueden activar manualmente suscripciones pendientes con proveedor manual.');
    }

    const billingWindow = buildBillingWindow(new Date());
    const subscription = await tx.accountSubscription.update({
      where: { id: current.id },
      data: {
        status: 'ACTIVE',
        activatedAt: new Date(),
        nextBillingAt: billingWindow.nextBillingAt,
        gracePeriodEndsAt: billingWindow.gracePeriodEndsAt,
        lastProviderStatus: note,
      },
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

    if (!accountId) {
      return reply.badRequest('Falta la cuenta a activar.');
    }

    try {
      const subscription = await activateSubscriptionManually(accountId, `manual_activation_by_${request.authUser!.id}`);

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

  app.get('/payments/subscription-status', { preHandler: [requireAuth] }, async (request, reply) => {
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
  });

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

      const targetPlanId = accountPlanToPaidPlanId(targetPlan);
      if (!targetPlanId) {
        return reply.badRequest('El plan indicado no puede activarse con Mercado Pago.');
      }

      const preapproval = await createMercadoPagoRecurringSubscription({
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
    const account = await loadCurrentOwnedAccount(request.authUser!.id);

    if (!account || !account.subscription || account.id !== input.accountId) {
      return reply.forbidden('No puedes iniciar pagos para esa cuenta.');
    }

    if (account.subscription.status === 'ACTIVE' && account.subscription.changeStatus !== 'UPGRADE_PENDING' && planIdToAccountPlan(input.planId) === account.plan) {
      return reply.conflict('La cuenta ya tiene una suscripción activa para ese plan.');
    }

    const countryCode = normalizeCountryCode(input.country);
    const targetPlan = planIdToAccountPlan(input.planId);

    await prisma.cuenta.update({
      where: { id: account.id },
      data: { countryCode },
    });

    await prisma.accountSubscription.update({
      where: { accountId: account.id },
      data: {
        countryCode,
        plan: targetPlan,
      },
    });

    if (!supportsMercadoPagoCountry(countryCode)) {
      const subscription = await prisma.accountSubscription.update({
        where: { accountId: account.id },
        data: {
          plan: targetPlan,
          status: 'PENDING_ACTIVATION',
          provider: 'MANUAL',
          checkoutUrl: null,
          providerReferenceType: null,
          nextBillingAt: null,
          gracePeriodEndsAt: null,
        },
      });

      return reply.code(202).send({
        checkoutUrl: null,
        subscription: serializeSubscription(subscription),
        message: 'Tu país todavía no tiene pasarela automática configurada. Te vamos a contactar para activar la cuenta.',
      });
    }

    let recurringPayloadSummary: ReturnType<typeof summarizeMercadoPagoRecurringSubscriptionPayload> | null = null;
    let currentMercadoPagoUserSummary: ReturnType<typeof summarizeMercadoPagoUser> | null = null;
    let matchesConfiguredSeller: boolean | null = null;

    try {
      const runtimeMercadoPagoConfig = await resolveMercadoPagoRuntimeConfig();

      if (runtimeMercadoPagoConfig.environment === 'production' && isMercadoPagoTestEmail(account.owner.email)) {
        throw new Error('En producción no se pueden usar compradores TEST de Mercado Pago.');
      }

      if (runtimeMercadoPagoConfig.environment === 'sandbox' && !isMercadoPagoTestEmail(account.owner.email)) {
        throw new Error('En sandbox, el comprador de Mercado Pago debe ser una cuenta TEST.');
      }

      const recurringPayload = buildMercadoPagoRecurringSubscriptionPayload({
        plan: targetPlan,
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
      }, {
        backUrl: runtimeMercadoPagoConfig.backUrl ?? undefined,
        notificationUrl: runtimeMercadoPagoConfig.notificationUrl ?? undefined,
      });
      recurringPayloadSummary = summarizeMercadoPagoRecurringSubscriptionPayload(recurringPayload ?? {});

      if (runtimeMercadoPagoConfig.environment === 'sandbox' && runtimeMercadoPagoConfig.sellerUserId) {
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
          }, 'Mercado Pago sandbox seller diagnostics failed');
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

      const preapproval = await createMercadoPagoRecurringSubscription({
        plan: targetPlan,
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
        logger: request.log,
      });

      if (!preapproval) {
        const subscription = await prisma.accountSubscription.update({
          where: { accountId: account.id },
          data: {
            plan: targetPlan,
            status: 'PENDING_PAYMENT',
            provider: 'MERCADO_PAGO',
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

      const checkoutUrl = resolveMercadoPagoCheckoutUrl(preapproval);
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
          provider: 'MERCADO_PAGO',
          providerReferenceType: 'PREAPPROVAL',
          providerReferenceId: preapproval.id,
          checkoutUrl,
          lastProviderStatus: preapproval.status ?? null,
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
      const providerError = error instanceof MercadoPagoApiError ? sanitizeMercadoPagoApiError(error.raw) : null;
      const errorStatusCode = error instanceof MercadoPagoApiError ? error.statusCode : null;
      const errorContext = error instanceof MercadoPagoApiError ? error.context : null;
      const lastErrorMessage = errorStatusCode
        ? `${errorStatusCode}: ${providerError?.humanizedMessage ?? (error instanceof Error ? error.message : 'create_preapproval_failed')}`
        : providerError?.humanizedMessage ?? (error instanceof Error ? error.message : 'create_preapproval_failed');

      await storeMercadoPagoLastError(lastErrorMessage, request.authUser?.id ?? null);
      const debugConfig = await getMercadoPagoDebugConfig();
      request.log.error({
        mercadopago: {
          ...debugConfig,
          payload: recurringPayloadSummary,
          currentUser: currentMercadoPagoUserSummary,
          matchesConfiguredSeller,
          errorStatusCode,
          errorPayload: error instanceof MercadoPagoApiError ? error.payload : null,
          errorRaw: error instanceof MercadoPagoApiError ? error.raw : null,
          errorContext,
          providerError,
        },
        accountId: account.id,
        error: error instanceof Error ? error.message : 'create_preapproval_failed',
      }, 'Mercado Pago recurring subscription creation failed');

      const subscription = await prisma.accountSubscription.update({
        where: { accountId: account.id },
        data: {
          plan: targetPlan,
          status: 'PENDING_PAYMENT',
          provider: 'MERCADO_PAGO',
          providerReferenceType: 'PREAPPROVAL',
          checkoutUrl: null,
          lastProviderStatus: error instanceof Error ? error.message : 'create_preapproval_failed',
          nextBillingAt: null,
          gracePeriodEndsAt: null,
        },
      });

      return reply.code(202).send({
        checkoutUrl: null,
        subscription: serializeSubscription(subscription),
        message: 'No pudimos iniciar la suscripción recurrente de Mercado Pago en este entorno. Verificá la configuración del backend para continuar con el pago.',
        debug: {
          payload: recurringPayloadSummary,
          currentUser: currentMercadoPagoUserSummary,
          matchesConfiguredSeller,
          errorStatusCode,
          errorMessage: error instanceof Error ? error.message : 'create_preapproval_failed',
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
    await prisma.cuenta.update({
      where: { id: account.id },
      data: { countryCode },
    });

    await prisma.accountSubscription.update({
      where: { accountId: account.id },
      data: { countryCode },
    });

    if (!supportsMercadoPagoCountry(countryCode)) {
      const subscription = await prisma.accountSubscription.update({
        where: { accountId: account.id },
        data: {
          status: 'PENDING_ACTIVATION',
          provider: 'MANUAL',
          checkoutUrl: null,
          nextBillingAt: null,
          gracePeriodEndsAt: null,
        },
      });

      return reply.code(202).send({
        checkoutUrl: null,
        subscription: serializeSubscription(subscription),
        message: 'Tu país todavía no tiene pasarela automática configurada. Te vamos a contactar para activar la cuenta.',
      });
    }

    try {
      const attemptAt = new Date().toISOString();
      const debugConfig = await getMercadoPagoDebugConfig();
      const payload = summarizeMercadoPagoPreferencePayload(buildMercadoPagoSubscriptionPreferencePayload({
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

      const preference = await createMercadoPagoSubscriptionCheckout({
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

      if (!preference) {
        const subscription = await prisma.accountSubscription.update({
          where: { accountId: account.id },
          data: {
            status: 'PENDING_PAYMENT',
            provider: 'MERCADO_PAGO',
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

      const checkoutUrl = resolveMercadoPagoCheckoutUrl(preference);
  const createdDebugConfig = await getMercadoPagoDebugConfig();
  request.log.info({ mercadopago: { ...createdDebugConfig, ...summarizeMercadoPagoPreference(preference, checkoutUrl) }, accountId: account.id }, 'Mercado Pago preference created');

      const subscription = await prisma.accountSubscription.update({
        where: { accountId: account.id },
        data: {
          status: 'PENDING_PAYMENT',
          provider: 'MERCADO_PAGO',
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
      await storeMercadoPagoLastError(error instanceof Error ? error.message : 'create_preference_failed', request.authUser?.id ?? null);
      const debugConfig = await getMercadoPagoDebugConfig();
      request.log.error({ mercadopago: debugConfig, accountId: account.id, error: error instanceof Error ? error.message : 'create_preference_failed' }, 'Mercado Pago preference creation failed');

      const subscription = await prisma.accountSubscription.update({
        where: { accountId: account.id },
        data: {
          status: 'PENDING_PAYMENT',
          provider: 'MERCADO_PAGO',
          checkoutUrl: null,
          lastProviderStatus: error instanceof Error ? error.message : 'create_preference_failed',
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
}