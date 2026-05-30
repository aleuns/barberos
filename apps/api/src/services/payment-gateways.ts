import {
  type AccountPlan,
  type BillingCycle,
  type PaidPlanId,
  type PaymentProvider,
  type PaymentScope,
} from '@barberos/shared';
import {
  MercadoPagoApiError,
  createMercadoPagoRecurringSubscription,
  createMercadoPagoSubscriptionCheckout,
  fetchMercadoPagoPayment,
  fetchMercadoPagoPreapproval,
  fetchMercadoPagoPreference,
  mapMercadoPagoPreapprovalStatus,
  mapMercadoPagoStatus,
  resolveMercadoPagoCheckoutUrl,
  sanitizeMercadoPagoApiError,
} from '../lib/payments';
import { prisma } from '../lib/prisma';
import { resolveMercadoPagoRuntimeConfig } from './mercadopago-config.service';
import {
  RebillApiError,
  createRebillPaymentLink,
  fetchRebillPayment,
  fetchRebillSubscription,
  mapRebillPaymentStatus,
  mapRebillSubscriptionStatus,
  sanitizeRebillApiError,
} from './rebill-api.service';
import { resolvePlanCommercialSnapshot } from './plan-catalog.service';
import { getRebillPlanConfig } from './rebill-plan-config.service';
import { resolveRebillRuntimeConfig } from './rebill-config.service';

type PaymentOwner = {
  nombre: string;
  apellido: string;
  email: string;
};

type PaymentAccount = {
  id: string;
  businessName: string;
  owner: PaymentOwner;
};

type PaymentSubscription = {
  id: string;
  externalReference: string;
};

type PaymentLogger = {
  info?: (payload: unknown, message?: string) => void;
  warn?: (payload: unknown, message?: string) => void;
  error?: (payload: unknown, message?: string) => void;
};

type PaymentProviderReferenceType = 'CHECKOUT_PREFERENCE' | 'PREAPPROVAL' | 'REBILL_SUBSCRIPTION' | 'PAYMENT';

export type PaymentGatewayCheckoutInput = {
  scope: PaymentScope;
  plan: AccountPlan;
  planId: PaidPlanId;
  billingCycle: BillingCycle;
  countryCode: string;
  account: PaymentAccount;
  subscription: PaymentSubscription;
};

export type PaymentGatewaySubscriptionInput = PaymentGatewayCheckoutInput & {
  deviceSessionId?: string | null;
  logger?: PaymentLogger;
};

export type PaymentGatewayStatusInput = {
  scope: PaymentScope;
  providerReferenceType: PaymentProviderReferenceType;
  providerReferenceId: string;
};

export type PaymentGatewayRefundInput = {
  scope: PaymentScope;
  providerPaymentId: string;
  amount?: number | null;
  reason?: string | null;
};

export type PaymentGatewayWebhookInput = {
  scope: PaymentScope;
  payload: unknown;
  headers?: Record<string, string | string[] | undefined>;
  query?: Record<string, string | string[] | undefined>;
};

export type PaymentGatewayCheckoutResult = {
  provider: PaymentProvider;
  checkoutUrl: string | null;
  raw: {
    id: string;
    init_point?: string | null;
    sandbox_init_point?: string | null;
    date_created?: string | null;
    collector_id?: string | number | null;
    url?: string | null;
    status?: string | null;
    [key: string]: unknown;
  };
} | null;

export type PaymentGatewaySubscriptionResult = {
  provider: PaymentProvider;
  checkoutUrl: string | null;
  raw: {
    id: string;
    init_point?: string | null;
    sandbox_init_point?: string | null;
    status?: string | null;
    collector_id?: string | number | null;
    application_id?: string | number | null;
    next_payment_date?: string | null;
    url?: string | null;
    plan_id?: string | null;
    auto_recurring?: {
      frequency?: number | null;
      frequency_type?: string | null;
      transaction_amount?: number | null;
      currency_id?: string | null;
    } | null;
    [key: string]: unknown;
  };
} | null;

export type PaymentGatewayStatusResult = {
  provider: PaymentProvider;
  providerReferenceType: PaymentProviderReferenceType;
  providerReferenceId: string;
  externalStatus: string | null;
  internalStatus: InternalPaymentStatus | null;
  raw: unknown;
};

export type PaymentGatewayRefundResult = {
  provider: PaymentProvider;
  accepted: boolean;
  raw: unknown;
};

export type PaymentGatewayWebhookResult = {
  provider: PaymentProvider;
  eventType: string | null;
  resourceType: string | null;
  resourceId: string | null;
  raw: unknown;
};

export type ResolvedPaymentProviderConfig = {
  provider: PaymentProvider;
  scope: PaymentScope;
  enabled: boolean;
  operational: boolean;
  environment: string;
  source: string;
  settings: Record<string, unknown> | null;
};

export type PaymentGatewayErrorDetails = {
  provider: PaymentProvider;
  message: string;
  code: string | null;
  status: number | null;
  blockedBy: string | null;
  retryable: boolean;
  raw: string | null;
};

type InternalPaymentStatus =
  | 'TRIAL'
  | 'PENDING_PAYMENT'
  | 'PENDING_ACTIVATION'
  | 'ACTIVE'
  | 'PAUSED'
  | 'PAST_DUE'
  | 'GRACE_PERIOD'
  | 'PAYMENT_FAILED'
  | 'SUSPENDED'
  | 'CANCELLED';

export class UnsupportedPaymentGatewayOperationError extends Error {
  constructor(
    readonly provider: PaymentProvider,
    readonly operation: keyof PaymentGateway,
    readonly scope: PaymentScope,
  ) {
    super(`La operación ${operation} no está disponible para ${provider} en ${scope}.`);
    this.name = 'UnsupportedPaymentGatewayOperationError';
  }
}

export interface PaymentGateway {
  readonly provider: PaymentProvider;
  readonly supportedScopes: readonly PaymentScope[];
  createCheckoutPayment(input: PaymentGatewayCheckoutInput): Promise<PaymentGatewayCheckoutResult>;
  createSubscription(input: PaymentGatewaySubscriptionInput): Promise<PaymentGatewaySubscriptionResult>;
  getPaymentStatus(input: PaymentGatewayStatusInput): Promise<PaymentGatewayStatusResult | null>;
  refundPayment(input: PaymentGatewayRefundInput): Promise<PaymentGatewayRefundResult>;
  parseWebhook(input: PaymentGatewayWebhookInput): Promise<PaymentGatewayWebhookResult>;
}

function maskSecret(value: string) {
  if (value.length <= 6) {
    return '***';
  }

  return `${value.slice(0, 2)}***${value.slice(-2)}`;
}

function sanitizeKeyValue(key: string, value: unknown) {
  if (value == null) {
    return value;
  }

  if (typeof value === 'string' && /(authorization|token|secret|api[_-]?key|client[_-]?secret)/i.test(key)) {
    return maskSecret(value);
  }

  return sanitizePaymentGatewayLogContext(value);
}

export function sanitizePaymentGatewayLogContext(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map((item) => sanitizePaymentGatewayLogContext(item));
  }

  if (!value || typeof value !== 'object') {
    return value;
  }

  return Object.fromEntries(
    Object.entries(value).map(([key, currentValue]) => [key, sanitizeKeyValue(key, currentValue)]),
  );
}

export function normalizePaymentGatewayError(error: unknown, provider: PaymentProvider): PaymentGatewayErrorDetails {
  if (error instanceof MercadoPagoApiError) {
    const sanitized = sanitizeMercadoPagoApiError(error.raw);
    return {
      provider,
      message: sanitized.humanizedMessage,
      code: sanitized.code ?? null,
      status: error.statusCode,
      blockedBy: sanitized.blockedBy ?? null,
      retryable: error.statusCode >= 500,
      raw: sanitized.raw,
    };
  }

  if (error instanceof RebillApiError) {
    const sanitized = sanitizeRebillApiError(error.raw);
    return {
      provider,
      message: sanitized.message,
      code: sanitized.code,
      status: error.statusCode,
      blockedBy: null,
      retryable: error.statusCode >= 500,
      raw: sanitized.raw,
    };
  }

  if (error instanceof UnsupportedPaymentGatewayOperationError) {
    return {
      provider,
      message: error.message,
      code: 'unsupported_gateway_operation',
      status: null,
      blockedBy: null,
      retryable: false,
      raw: null,
    };
  }

  return {
    provider,
    message: error instanceof Error ? error.message : 'payment_gateway_error',
    code: 'payment_gateway_error',
    status: null,
    blockedBy: null,
    retryable: false,
    raw: null,
  };
}

export function mapExternalPaymentStatus(input: {
  provider: PaymentProvider;
  status?: string | null;
  providerReferenceType?: PaymentProviderReferenceType;
}): InternalPaymentStatus | null {
  const status = input.status?.trim();
  if (!status) {
    return null;
  }

  if (input.provider === 'MERCADO_PAGO') {
    if (input.providerReferenceType === 'PREAPPROVAL') {
      return mapMercadoPagoPreapprovalStatus(status);
    }

    return mapMercadoPagoStatus(status);
  }

  if (input.provider === 'REBILL') {
    if (input.providerReferenceType === 'PREAPPROVAL' || input.providerReferenceType === 'REBILL_SUBSCRIPTION') {
      return mapRebillSubscriptionStatus(status);
    }

    return mapRebillPaymentStatus(status);
  }

  const normalized = status.toLowerCase();
  if (['approved', 'paid', 'authorized', 'active'].includes(normalized)) {
    return 'ACTIVE';
  }

  if (['pending', 'processing', 'in_process'].includes(normalized)) {
    return 'PENDING_PAYMENT';
  }

  if (['past_due', 'overdue'].includes(normalized)) {
    return 'PAST_DUE';
  }

  if (['failed', 'rejected', 'denied'].includes(normalized)) {
    return 'PAYMENT_FAILED';
  }

  if (['suspended', 'paused'].includes(normalized)) {
    return 'SUSPENDED';
  }

  if (['cancelled', 'canceled', 'revoked'].includes(normalized)) {
    return 'CANCELLED';
  }

  return null;
}

export function resolveDefaultPaymentProviderForScope(scope: PaymentScope): PaymentProvider {
  switch (scope) {
    case 'PLATFORM_SAAS':
      return 'MERCADO_PAGO';
    case 'ACCOUNT_CUSTOMER_PAYMENTS':
    default:
      return 'MANUAL';
  }
}

export async function resolvePaymentProviderConfig(input: {
  provider: PaymentProvider;
  scope: PaymentScope;
}): Promise<ResolvedPaymentProviderConfig> {
  if (input.provider === 'MERCADO_PAGO') {
    const config = await resolveMercadoPagoRuntimeConfig();
    return {
      provider: input.provider,
      scope: input.scope,
      enabled: config.operational,
      operational: config.operational,
      environment: config.environment,
      source: config.source,
      settings: sanitizePaymentGatewayLogContext({
        sellerUserId: config.sellerUserId ?? null,
        backUrl: config.backUrl ?? null,
        notificationUrl: config.notificationUrl ?? null,
        successUrl: config.successUrl,
        pendingUrl: config.pendingUrl,
        failureUrl: config.failureUrl,
      }) as Record<string, unknown>,
    };
  }

  if (input.provider === 'REBILL') {
    const config = await resolveRebillRuntimeConfig();
    return {
      provider: input.provider,
      scope: input.scope,
      enabled: config.enabled,
      operational: config.operational,
      environment: config.environment,
      source: config.source,
      settings: sanitizePaymentGatewayLogContext({
        webhookUrl: config.webhookUrl,
        allowPlanSync: config.allowPlanSync,
      }) as Record<string, unknown>,
    };
  }

  return {
    provider: input.provider,
    scope: input.scope,
    enabled: true,
    operational: true,
    environment: 'manual',
    source: 'internal',
    settings: null,
  };
}

const mercadoPagoGateway: PaymentGateway = {
  provider: 'MERCADO_PAGO',
  supportedScopes: ['PLATFORM_SAAS', 'ACCOUNT_CUSTOMER_PAYMENTS'],
  async createCheckoutPayment(input) {
    const preference = await createMercadoPagoSubscriptionCheckout({
      plan: input.plan,
      planId: input.planId,
      billingCycle: input.billingCycle,
      countryCode: input.countryCode,
      account: input.account,
      subscription: input.subscription,
    });

    if (!preference) {
      return null;
    }

    return {
      provider: 'MERCADO_PAGO',
      checkoutUrl: resolveMercadoPagoCheckoutUrl(preference),
      raw: preference,
    };
  },
  async createSubscription(input) {
    const preapproval = await createMercadoPagoRecurringSubscription({
      plan: input.plan,
      planId: input.planId,
      billingCycle: input.billingCycle,
      countryCode: input.countryCode,
      account: input.account,
      subscription: input.subscription,
      deviceSessionId: input.deviceSessionId ?? null,
      logger: input.logger?.info ? { info: input.logger.info.bind(input.logger) } : undefined,
    });

    if (!preapproval) {
      return null;
    }

    return {
      provider: 'MERCADO_PAGO',
      checkoutUrl: resolveMercadoPagoCheckoutUrl(preapproval),
      raw: preapproval,
    };
  },
  async getPaymentStatus(input) {
    if (input.providerReferenceType === 'CHECKOUT_PREFERENCE') {
      const preference = await fetchMercadoPagoPreference(input.providerReferenceId);
      return preference ? {
        provider: 'MERCADO_PAGO',
        providerReferenceType: input.providerReferenceType,
        providerReferenceId: input.providerReferenceId,
        externalStatus: null,
        internalStatus: null,
        raw: preference,
      } : null;
    }

    if (input.providerReferenceType === 'PREAPPROVAL') {
      const preapproval = await fetchMercadoPagoPreapproval(input.providerReferenceId);
      return preapproval ? {
        provider: 'MERCADO_PAGO',
        providerReferenceType: input.providerReferenceType,
        providerReferenceId: input.providerReferenceId,
        externalStatus: preapproval.status ?? null,
        internalStatus: mapExternalPaymentStatus({
          provider: 'MERCADO_PAGO',
          providerReferenceType: input.providerReferenceType,
          status: preapproval.status ?? null,
        }),
        raw: preapproval,
      } : null;
    }

    const payment = await fetchMercadoPagoPayment(input.providerReferenceId);
    return payment ? {
      provider: 'MERCADO_PAGO',
      providerReferenceType: input.providerReferenceType,
      providerReferenceId: input.providerReferenceId,
      externalStatus: payment.status ?? null,
      internalStatus: mapExternalPaymentStatus({
        provider: 'MERCADO_PAGO',
        providerReferenceType: input.providerReferenceType,
        status: payment.status ?? null,
      }),
      raw: payment,
    } : null;
  },
  async refundPayment(input) {
    throw new UnsupportedPaymentGatewayOperationError('MERCADO_PAGO', 'refundPayment', input.scope);
  },
  async parseWebhook(input) {
    const body = (input.payload && typeof input.payload === 'object') ? input.payload as Record<string, unknown> : {};
    const data = body.data && typeof body.data === 'object' ? body.data as Record<string, unknown> : null;

    return {
      provider: 'MERCADO_PAGO',
      eventType: typeof body.type === 'string' ? body.type : null,
      resourceType: typeof body.action === 'string' ? body.action : null,
      resourceId: typeof data?.id === 'string' || typeof data?.id === 'number' ? String(data.id) : null,
      raw: input.payload,
    };
  },
};

const manualGateway: PaymentGateway = {
  provider: 'MANUAL',
  supportedScopes: ['PLATFORM_SAAS', 'ACCOUNT_CUSTOMER_PAYMENTS'],
  async createCheckoutPayment() {
    return null;
  },
  async createSubscription() {
    return null;
  },
  async getPaymentStatus(input) {
    return {
      provider: 'MANUAL',
      providerReferenceType: input.providerReferenceType,
      providerReferenceId: input.providerReferenceId,
      externalStatus: null,
      internalStatus: null,
      raw: null,
    };
  },
  async refundPayment(input) {
    throw new UnsupportedPaymentGatewayOperationError('MANUAL', 'refundPayment', input.scope);
  },
  async parseWebhook(input) {
    return {
      provider: 'MANUAL',
      eventType: null,
      resourceType: null,
      resourceId: null,
      raw: input.payload,
    };
  },
};

const rebillGateway: PaymentGateway = {
  provider: 'REBILL',
  supportedScopes: ['PLATFORM_SAAS', 'ACCOUNT_CUSTOMER_PAYMENTS'],
  async createCheckoutPayment(input) {
    throw new UnsupportedPaymentGatewayOperationError('REBILL', 'createCheckoutPayment', input.scope);
  },
  async createSubscription(input) {
    if (input.scope !== 'PLATFORM_SAAS') {
      throw new UnsupportedPaymentGatewayOperationError('REBILL', 'createSubscription', input.scope);
    }

    const runtimeConfig = await resolveRebillRuntimeConfig();
    if (!runtimeConfig.operational) {
      return null;
    }

    const commercialSnapshot = await resolvePlanCommercialSnapshot(prisma, input.plan, new Date(), input.billingCycle);
    const planConfig = await getRebillPlanConfig({
      code: commercialSnapshot.code,
      name: commercialSnapshot.name,
      description: commercialSnapshot.description,
      active: commercialSnapshot.active,
      currency: commercialSnapshot.currency,
      monthlyAmount: commercialSnapshot.monthlyAmount,
      annualAmount: commercialSnapshot.annualAmount,
      id: commercialSnapshot.planId,
    });
    const cycleConfig = planConfig[input.billingCycle];
    const remotePlanId = runtimeConfig.environment === 'production'
      ? cycleConfig.remotePlanIdProduction
      : cycleConfig.remotePlanIdSandbox;

    if (!remotePlanId) {
      throw new Error(`Rebill no tiene un plan sincronizado para ${input.plan} (${input.billingCycle}) en ${runtimeConfig.environment}.`);
    }

    const preferredCurrency = (() => {
      switch (input.countryCode.toUpperCase()) {
        case 'AR':
          return 'ARS';
        case 'BR':
          return 'BRL';
        case 'CL':
          return 'CLP';
        case 'CO':
          return 'COP';
        case 'MX':
          return 'MXN';
        case 'PE':
          return 'PEN';
        default:
          return null;
      }
    })();

    const selectedCurrency = cycleConfig.currencies.find((entry) => entry.enabled && entry.currency === preferredCurrency)
      ?? cycleConfig.currencies.find((entry) => entry.enabled && entry.isDefault)
      ?? cycleConfig.currencies.find((entry) => entry.enabled)
      ?? null;

    if (!selectedCurrency) {
      throw new Error(`Rebill no tiene una moneda activa para ${input.plan} (${input.billingCycle}).`);
    }

    const billingCycleLabel = 'mensual';
    const fullName = `${input.account.owner.nombre} ${input.account.owner.apellido}`.trim();
    const paymentLink = await createRebillPaymentLink({
      planId: remotePlanId,
      title: `${commercialSnapshot.name} ${billingCycleLabel}`,
      description: commercialSnapshot.description,
      email: input.account.owner.email,
      fullName,
      countryCode: input.countryCode.toUpperCase(),
      currency: selectedCurrency.currency,
      metadata: {
        provider: 'REBILL',
        scope: input.scope,
        accountId: input.account.id,
        subscriptionId: input.subscription.id,
        externalReference: input.subscription.externalReference,
        planCode: input.plan,
        planId: input.planId,
        billingCycle: input.billingCycle,
        currency: selectedCurrency.currency,
      },
    });

    return {
      provider: 'REBILL',
      checkoutUrl: typeof paymentLink.url === 'string' ? paymentLink.url : null,
      raw: {
        id: typeof paymentLink.id === 'string' ? paymentLink.id : remotePlanId,
        url: typeof paymentLink.url === 'string' ? paymentLink.url : null,
        status: typeof paymentLink.status === 'string' ? paymentLink.status : null,
        plan_id: remotePlanId,
        currency_id: selectedCurrency.currency,
      },
    };
  },
  async getPaymentStatus(input) {
    if (input.providerReferenceType === 'PREAPPROVAL' || input.providerReferenceType === 'REBILL_SUBSCRIPTION') {
      const subscription = await fetchRebillSubscription(input.providerReferenceId);
      return {
        provider: 'REBILL',
        providerReferenceType: input.providerReferenceType,
        providerReferenceId: input.providerReferenceId,
        externalStatus: typeof subscription.status === 'string' ? subscription.status : null,
        internalStatus: mapRebillSubscriptionStatus(typeof subscription.status === 'string' ? subscription.status : null),
        raw: subscription,
      };
    }

    const payment = await fetchRebillPayment(input.providerReferenceId);
    return {
      provider: 'REBILL',
      providerReferenceType: input.providerReferenceType,
      providerReferenceId: input.providerReferenceId,
      externalStatus: typeof payment.status === 'string' ? payment.status : null,
      internalStatus: mapRebillPaymentStatus(typeof payment.status === 'string' ? payment.status : null),
      raw: payment,
    };
  },
  async refundPayment(input) {
    throw new UnsupportedPaymentGatewayOperationError('REBILL', 'refundPayment', input.scope);
  },
  async parseWebhook(input) {
    const body = (input.payload && typeof input.payload === 'object') ? input.payload as Record<string, unknown> : {};
    const webhook = body.webhook && typeof body.webhook === 'object' ? body.webhook as Record<string, unknown> : {};
    const data = body.data && typeof body.data === 'object' ? body.data as Record<string, unknown> : {};
    const payment = data.payment && typeof data.payment === 'object' ? data.payment as Record<string, unknown> : null;
    const subscription = data.subscription && typeof data.subscription === 'object' ? data.subscription as Record<string, unknown> : null;

    return {
      provider: 'REBILL',
      eventType: typeof webhook.event === 'string' ? webhook.event : null,
      resourceType: payment ? 'payment' : subscription ? 'subscription' : null,
      resourceId: typeof payment?.id === 'string'
        ? payment.id
        : typeof subscription?.id === 'string'
          ? subscription.id
          : typeof data.id === 'string'
            ? data.id
            : null,
      raw: input.payload,
    };
  },
};

const paymentGatewayRegistry: Record<PaymentProvider, PaymentGateway> = {
  MERCADO_PAGO: mercadoPagoGateway,
  REBILL: rebillGateway,
  MANUAL: manualGateway,
};

export function getPaymentGateway(input: { provider: PaymentProvider; scope: PaymentScope }) {
  const gateway = paymentGatewayRegistry[input.provider];
  if (!gateway.supportedScopes.includes(input.scope)) {
    throw new UnsupportedPaymentGatewayOperationError(input.provider, 'createCheckoutPayment', input.scope);
  }

  return gateway;
}