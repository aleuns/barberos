import {
  createMercadoPagoSubscriptionSchema,
  normalizeCountryCode,
  supportsMercadoPagoCountry,
} from '@barberia/shared';
import { FastifyInstance } from 'fastify';
import {
  createMercadoPagoSubscriptionCheckout,
  fetchMercadoPagoPayment,
  getMercadoPagoDebugConfig,
  mapMercadoPagoStatus,
  paidPlanIdMatchesAccountPlan,
  resolveMercadoPagoCheckoutUrl,
  serializeSubscription,
  summarizeMercadoPagoPreference,
} from '../lib/payments';
import { prisma } from '../lib/prisma';
import { requireAuth } from '../middlewares/auth';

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

  const nextStatus = mapMercadoPagoStatus(payment.status);

  return prisma.accountSubscription.update({
    where: { externalReference: payment.external_reference },
    data: {
      status: nextStatus,
      providerPaymentId: String(payment.id),
      lastProviderStatus: payment.status,
      activatedAt: nextStatus === 'ACTIVE' ? new Date() : null,
    },
  });
}

export async function registerPaymentRoutes(app: FastifyInstance) {
  app.get('/payments/subscription-status', { preHandler: [requireAuth] }, async (request, reply) => {
    const query = request.query as { provider?: string; payment_id?: string; collection_id?: string };

    if (query.provider === 'mercado_pago') {
      const paymentId = query.payment_id ?? query.collection_id;
      if (paymentId) {
        try {
          await syncMercadoPagoSubscription(paymentId);
        } catch {
          // Keep fallback behavior controlled for environments without valid credentials or public callbacks.
        }
      }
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
        },
      });

      return reply.code(202).send({
        checkoutUrl: null,
        subscription: serializeSubscription(subscription),
        message: 'Tu país todavía no tiene pasarela automática configurada. Te vamos a contactar para activar la cuenta.',
      });
    }

    try {
      request.log.info({ mercadopago: getMercadoPagoDebugConfig(), accountId: account.id, countryCode, planId: input.planId }, 'Creating Mercado Pago preference');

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