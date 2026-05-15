import {
  billingCycleSchema,
  accountPlanRequiresPayment,
  accountPlanToPaidPlanId,
  normalizeCountryCode,
  planIdToAccountPlan,
  supportsMercadoPagoCountry,
  type AccountPlan,
  type BillingCycle,
} from '@barberia/shared';
import { env } from './env';

const planLabels: Record<AccountPlan, string> = {
  INITIAL: 'Plan Inicial',
  PROFESSIONAL: 'Plan Profesional',
  MULTI_BRANCH: 'Plan Multi Sucursal',
};

const countryCurrencies: Record<string, string> = {
  AR: 'ARS',
  UY: 'UYU',
  CL: 'CLP',
};

function maskCredential(value?: string | null) {
  if (!value) {
    return '<missing>';
  }

  if (value.length <= 12) {
    return `${value.slice(0, 4)}...${value.slice(-2)}`;
  }

  return `${value.slice(0, 8)}...${value.slice(-4)}`;
}

function credentialKind(value?: string | null) {
  if (!value) {
    return 'missing';
  }

  if (value.startsWith('TEST-')) {
    return 'TEST';
  }

  if (value.startsWith('APP_USR-')) {
    return 'APP_USR';
  }

  return 'OTHER';
}

function parseConfiguredPrice(value?: string) {
  if (!value) {
    return null;
  }

  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
}

export function getMercadoPagoConfig(plan: AccountPlan, countryCode: string) {
  if (!accountPlanRequiresPayment(plan) || !supportsMercadoPagoCountry(countryCode)) {
    return null;
  }

  const price = plan === 'PROFESSIONAL'
    ? parseConfiguredPrice(env.MERCADOPAGO_PROFESSIONAL_PRICE)
    : parseConfiguredPrice(env.MERCADOPAGO_MULTI_BRANCH_PRICE);

  if (!env.MERCADOPAGO_ACCESS_TOKEN || !price) {
    return null;
  }

  return {
    accessToken: env.MERCADOPAGO_ACCESS_TOKEN,
    price,
    currencyId: countryCurrencies[countryCode] ?? 'ARS',
  };
}

export function resolveInitialSubscriptionState(plan: AccountPlan, countryCode: string) {
  if (!accountPlanRequiresPayment(plan)) {
    return { status: 'TRIAL' as const, provider: null };
  }

  if (supportsMercadoPagoCountry(countryCode)) {
    return { status: 'PENDING_PAYMENT' as const, provider: 'MERCADO_PAGO' as const };
  }

  return { status: 'PENDING_ACTIVATION' as const, provider: 'MANUAL' as const };
}

export function serializeSubscription(subscription: any) {
  if (!subscription) {
    return null;
  }

  return {
    id: subscription.id,
    plan: subscription.plan,
    countryCode: subscription.countryCode,
    status: subscription.status,
    provider: subscription.provider,
    checkoutUrl: subscription.checkoutUrl,
    activatedAt: subscription.activatedAt,
    externalReference: subscription.externalReference,
    lastProviderStatus: subscription.lastProviderStatus,
  };
}

export async function createInitialSubscription(tx: any, account: { id: string; plan: AccountPlan; countryCode: string }) {
  const countryCode = normalizeCountryCode(account.countryCode);
  const initial = resolveInitialSubscriptionState(account.plan, countryCode);

  return tx.accountSubscription.create({
    data: {
      accountId: account.id,
      plan: account.plan,
      countryCode,
      status: initial.status,
      provider: initial.provider,
      externalReference: `acct_${account.id}_${Date.now()}`,
    },
  });
}

export function getPaymentReturnUrls() {
  return {
    success: `${env.MERCADOPAGO_SUCCESS_URL}?provider=mercado_pago`,
    pending: `${env.MERCADOPAGO_PENDING_URL}?provider=mercado_pago`,
    failure: `${env.MERCADOPAGO_FAILURE_URL}?provider=mercado_pago`,
  };
}

export function getMercadoPagoDebugConfig() {
  return {
    env: env.MERCADOPAGO_ENV,
    accessTokenKind: credentialKind(env.MERCADOPAGO_ACCESS_TOKEN),
    accessTokenMasked: maskCredential(env.MERCADOPAGO_ACCESS_TOKEN),
    publicKeyKind: credentialKind(env.MERCADOPAGO_PUBLIC_KEY),
    publicKeyMasked: maskCredential(env.MERCADOPAGO_PUBLIC_KEY),
    payerPrefillEnabled: env.MERCADOPAGO_ENV !== 'sandbox',
    successUrl: env.MERCADOPAGO_SUCCESS_URL,
    pendingUrl: env.MERCADOPAGO_PENDING_URL,
    failureUrl: env.MERCADOPAGO_FAILURE_URL,
    webhookUrl: env.MERCADOPAGO_WEBHOOK_URL ?? null,
  };
}

function supportsMercadoPagoAutoReturn(url: string) {
  try {
    const parsed = new URL(url);
    return !['localhost', '127.0.0.1', '::1'].includes(parsed.hostname);
  } catch {
    return false;
  }
}

export async function createMercadoPagoSubscriptionCheckout(input: {
  plan: AccountPlan;
  planId: ReturnType<typeof accountPlanToPaidPlanId>;
  billingCycle: BillingCycle;
  countryCode: string;
  account: { id: string; businessName: string; owner: { nombre: string; apellido: string; email: string } };
  subscription: { id: string; externalReference: string };
}) {
  billingCycleSchema.parse(input.billingCycle);
  const countryCode = normalizeCountryCode(input.countryCode);
  const config = getMercadoPagoConfig(input.plan, countryCode);
  if (!config) {
    return null;
  }

  const backUrls = getPaymentReturnUrls();
  const autoReturn = supportsMercadoPagoAutoReturn(backUrls.success) ? 'approved' : undefined;
  const payload: Record<string, unknown> = {
    items: [
      {
        title: `${planLabels[input.plan]} - ${input.account.businessName}`,
        quantity: 1,
        currency_id: config.currencyId,
        unit_price: config.price,
      },
    ],
    external_reference: input.subscription.externalReference,
    back_urls: backUrls,
    auto_return: autoReturn,
    notification_url: env.MERCADOPAGO_WEBHOOK_URL,
    metadata: {
      accountId: input.account.id,
      subscriptionId: input.subscription.id,
      planId: input.planId,
      billingCycle: input.billingCycle,
      countryCode,
    },
  };

  if (env.MERCADOPAGO_ENV !== 'sandbox') {
    payload.payer = {
      email: input.account.owner.email,
      name: input.account.owner.nombre,
      surname: input.account.owner.apellido,
    };
  }

  const response = await fetch('https://api.mercadopago.com/checkout/preferences', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${config.accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
  });

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(`No se pudo crear la preferencia de Mercado Pago: ${errorText}`);
  }

  return response.json() as Promise<{ id: string; init_point?: string; sandbox_init_point?: string }>;
}

export async function fetchMercadoPagoPayment(paymentId: string) {
  if (!env.MERCADOPAGO_ACCESS_TOKEN) {
    return null;
  }

  const response = await fetch(`https://api.mercadopago.com/v1/payments/${paymentId}`, {
    headers: {
      Authorization: `Bearer ${env.MERCADOPAGO_ACCESS_TOKEN}`,
    },
  });

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(`No se pudo consultar el pago en Mercado Pago: ${errorText}`);
  }

  return response.json() as Promise<{
    id: number;
    status: string;
    external_reference?: string | null;
  }>;
}

export function mapMercadoPagoStatus(status: string) {
  switch (status) {
    case 'approved':
      return 'ACTIVE' as const;
    case 'rejected':
    case 'cancelled':
      return 'PAYMENT_FAILED' as const;
    case 'refunded':
    case 'charged_back':
      return 'CANCELLED' as const;
    default:
      return 'PENDING_PAYMENT' as const;
  }
}

export function paidPlanIdMatchesAccountPlan(planId: 'professional_monthly' | 'multi_branch_monthly', plan: AccountPlan) {
  return planIdToAccountPlan(planId) === plan;
}

export function resolveMercadoPagoCheckoutUrl(preference: { init_point?: string; sandbox_init_point?: string }) {
  if (env.MERCADOPAGO_ENV === 'sandbox') {
    return preference.sandbox_init_point ?? preference.init_point ?? null;
  }

  return preference.init_point ?? preference.sandbox_init_point ?? null;
}

export function summarizeMercadoPagoPreference(preference: { id: string; init_point?: string; sandbox_init_point?: string }, checkoutUrl: string | null) {
  return {
    preferenceId: preference.id,
    hasSandboxInitPoint: Boolean(preference.sandbox_init_point),
    hasInitPoint: Boolean(preference.init_point),
    finalCheckoutUrl: checkoutUrl,
  };
}