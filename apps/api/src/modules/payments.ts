import {
  createMercadoPagoSubscriptionSchema,
  normalizeCountryCode,
  supportsMercadoPagoCountry,
} from '@barberia/shared';
import { FastifyInstance } from 'fastify';
import {
  buildMercadoPagoSubscriptionPreferencePayload,
  buildBillingWindow,
  createMercadoPagoSubscriptionCheckout,
  fetchMercadoPagoPayment,
  fetchMercadoPagoPreference,
  fetchMercadoPagoCurrentUser,
  getMercadoPagoDebugConfig,
  mapMercadoPagoStatus,
  paidPlanIdMatchesAccountPlan,
  resolveMercadoPagoCheckoutUrl,
  sanitizeMercadoPagoPayment,
  sanitizeMercadoPagoPreference,
  serializeSubscription,
  summarizeMercadoPagoPreference,
  summarizeMercadoPagoPreferencePayload,
  summarizeMercadoPagoUser,
} from '../lib/payments';
import { prisma } from '../lib/prisma';
import { requireAuth } from '../middlewares/auth';
import { requireSuperadmin } from '../middlewares/platform';
import { awardReferralPointsIfEligible } from '../services/referral.service';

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
    const subscription = await tx.accountSubscription.update({
      where: { externalReference },
      data: {
        status: nextStatus,
        providerPaymentId,
        lastProviderStatus: providerStatusDetail,
        activatedAt: nextStatus === 'ACTIVE' ? new Date() : null,
        nextBillingAt: billingWindow?.nextBillingAt ?? null,
        gracePeriodEndsAt: billingWindow?.gracePeriodEndsAt ?? null,
      },
    });

    if (nextStatus === 'ACTIVE') {
      await awardReferralPointsIfEligible(subscription.accountId, subscription.plan, tx);
    }

    return subscription;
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

  app.get('/payments/mercadopago/debug/me', { preHandler: [requireAuth] }, async () => {
    const user = await fetchMercadoPagoCurrentUser();

    return {
      mercadopago: getMercadoPagoDebugConfig(),
      tokenOwner: user ? summarizeMercadoPagoUser(user) : null,
      matchesConfiguredSeller: user ? String(user.id) === String(getMercadoPagoDebugConfig().configuredSellerUserId ?? '') : null,
    };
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
        },
      }, 'Mercado Pago callback params received');
    }

    const account = await loadAccessibleAccount(request.authUser!.id, request.authUser?.barberiaId ?? null);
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
          ...getMercadoPagoDebugConfig(),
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
      request.log.info({ mercadopago: { ...getMercadoPagoDebugConfig(), ...summarizeMercadoPagoPreference(preference, checkoutUrl) }, accountId: account.id }, 'Mercado Pago preference created');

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
      request.log.error({ mercadopago: getMercadoPagoDebugConfig(), accountId: account.id, error: error instanceof Error ? error.message : 'create_preference_failed' }, 'Mercado Pago preference creation failed');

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

    const paymentId = String(body?.data?.id ?? query['data.id'] ?? query.id ?? '');
    const eventType = body?.type ?? body?.action ?? query.type ?? query.topic ?? '';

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

    if (!paymentId || (!eventType.includes('payment') && eventType !== '')) {
      return { ok: true };
    }

    try {
      await syncMercadoPagoSubscription(paymentId);
    } catch {
      // Webhook remains idempotent even when the provider is not configured locally.
    }

    return { ok: true };
  });
}