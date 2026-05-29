import { defaultSaasPaymentProviderPolicy, getDefaultSaasPaymentProviderForCountry, normalizeCountryCode, paymentProviderSchema, supportsMercadoPagoCountry, type AccountPlan, type PaymentProvider } from '@barberos/shared';
import { prisma } from '../lib/prisma';
import { resolveMercadoPagoRuntimeConfig } from './mercadopago-config.service';
import { resolvePlanCommercialSnapshot } from './plan-catalog.service';
import { resolveRebillRuntimeConfig } from './rebill-config.service';
import { getRebillPlanConfig } from './rebill-plan-config.service';
import { systemSettingsService } from './system-settings.service';

export type SubscriptionProviderSelectionBillingCycle = 'monthly' | 'annual';

export type SubscriptionProviderSelectionInput = {
  accountId?: string;
  countryCode: string;
  currency: string;
  plan: AccountPlan;
  billingCycle: SubscriptionProviderSelectionBillingCycle;
  existingProvider?: PaymentProvider | null;
  accountOverrideProvider?: PaymentProvider | null;
  countryPolicyProvider?: PaymentProvider | null;
  enabledProviders: {
    mercadoPago: boolean;
    rebill: boolean;
    manual: boolean;
  };
  configuredProviders: {
    mercadoPago: boolean;
    rebill: boolean;
  };
  remotePlans?: {
    rebillRemotePlanId?: string | null;
  };
};

export type SubscriptionProviderSelectionReason =
  | 'EXISTING_PROVIDER'
  | 'ACCOUNT_OVERRIDE'
  | 'COUNTRY_DEFAULT'
  | 'PROVIDER_DISABLED'
  | 'UNSUPPORTED_COUNTRY'
  | 'MISSING_REMOTE_PLAN'
  | 'MISSING_PROVIDER_CONFIG';

export type SubscriptionProviderSelectionResult = {
  decision: 'SELECTED' | 'BLOCKED';
  provider: PaymentProvider | null;
  reason: SubscriptionProviderSelectionReason;
  message: string;
  countryCode: string;
  currency: string;
  plan: AccountPlan;
  billingCycle: SubscriptionProviderSelectionBillingCycle;
};

export type SubscriptionProviderSelectionBlockedPayload = {
  code: 'PROVIDER_SELECTION_BLOCKED';
  reason: SubscriptionProviderSelectionReason;
  message: string;
  provider: PaymentProvider | null;
  countryCode: string;
  currency: string;
  plan: AccountPlan;
  billingCycle: SubscriptionProviderSelectionBillingCycle;
};

export type BuildSubscriptionProviderSelectionContextParams = {
  accountId: string;
  countryCode?: string | null;
  currency?: string | null;
  plan?: AccountPlan | null;
  billingCycle: SubscriptionProviderSelectionBillingCycle;
  at?: Date;
};

export type BuildSubscriptionProviderSelectionContextResult = SubscriptionProviderSelectionInput & {
  accountId: string;
};

export type SubscriptionProviderSelectionResolution = {
  context: BuildSubscriptionProviderSelectionContextResult;
  selection: SubscriptionProviderSelectionResult;
};

const stickyExistingProviderStatuses = new Set([
  'PENDING_PAYMENT',
  'PENDING_ACTIVATION',
  'ACTIVE',
  'PAUSED',
  'PAST_DUE',
  'GRACE_PERIOD',
  'PAYMENT_FAILED',
  'SUSPENDED',
] as const);

const settingsCategory = 'payments.subscription-provider-selection';

export const subscriptionProviderPolicySettingKey = 'payments.subscriptionProviderPolicy';
export const subscriptionProviderOverrideKeyPrefix = 'payments.subscriptionProviderOverride.';

export const defaultSubscriptionProviderPolicy = defaultSaasPaymentProviderPolicy satisfies Record<string, PaymentProvider>;

export type SubscriptionProviderPolicyCountry = keyof typeof defaultSubscriptionProviderPolicy;
export type SubscriptionProviderPolicy = Record<SubscriptionProviderPolicyCountry, PaymentProvider>;

const subscriptionProviderPolicyCountries = Object.keys(defaultSubscriptionProviderPolicy) as SubscriptionProviderPolicyCountry[];
const rebillDefaultCountries = new Set(
  subscriptionProviderPolicyCountries.filter((countryCode) => defaultSubscriptionProviderPolicy[countryCode] === 'REBILL'),
);

function cloneDefaultSubscriptionProviderPolicy(): SubscriptionProviderPolicy {
  return { ...defaultSubscriptionProviderPolicy };
}

function parsePaymentProvider(value: unknown) {
  const parsed = paymentProviderSchema.safeParse(value);
  return parsed.success ? parsed.data : null;
}

function normalizePolicyCountry(value: unknown) {
  if (typeof value !== 'string') {
    return null;
  }

  const normalized = normalizeCountryCode(value);
  return subscriptionProviderPolicyCountries.includes(normalized as SubscriptionProviderPolicyCountry)
    ? normalized as SubscriptionProviderPolicyCountry
    : null;
}

function normalizeSubscriptionProviderPolicyFromStorage(raw: unknown): SubscriptionProviderPolicy | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return null;
  }

  const next = cloneDefaultSubscriptionProviderPolicy();
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    const countryCode = normalizePolicyCountry(key);
    const provider = parsePaymentProvider(value);

    if (!countryCode || !provider) {
      return null;
    }

    next[countryCode] = provider;
  }

  return next;
}

function validateSubscriptionProviderPolicyInput(raw: Record<string, unknown>) {
  const next = cloneDefaultSubscriptionProviderPolicy();

  for (const [key, value] of Object.entries(raw)) {
    const countryCode = normalizePolicyCountry(key);
    if (!countryCode) {
      throw new Error(`La policy de provider de suscripción no admite el país ${String(key)}.`);
    }

    const provider = parsePaymentProvider(value);
    if (!provider) {
      throw new Error(`La policy de provider de suscripción no admite el provider ${String(value)} para ${countryCode}.`);
    }

    next[countryCode] = provider;
  }

  return next;
}

function buildAccountSubscriptionProviderOverrideKey(accountId: string) {
  const normalizedAccountId = accountId.trim();
  if (!normalizedAccountId) {
    throw new Error('accountId es obligatorio para resolver el override de provider.');
  }

  return `${subscriptionProviderOverrideKeyPrefix}${normalizedAccountId}`;
}

export async function getSubscriptionProviderPolicy(): Promise<SubscriptionProviderPolicy> {
  const stored = await systemSettingsService.getSetting(subscriptionProviderPolicySettingKey);
  if (!stored?.value) {
    return cloneDefaultSubscriptionProviderPolicy();
  }

  try {
    const parsed = JSON.parse(stored.value) as unknown;
    return normalizeSubscriptionProviderPolicyFromStorage(parsed) ?? cloneDefaultSubscriptionProviderPolicy();
  } catch {
    return cloneDefaultSubscriptionProviderPolicy();
  }
}

export async function updateSubscriptionProviderPolicy(
  policy: Record<string, unknown>,
  updatedByUserId?: string | null,
): Promise<SubscriptionProviderPolicy> {
  const normalizedPolicy = validateSubscriptionProviderPolicyInput(policy);

  await systemSettingsService.setSetting({
    key: subscriptionProviderPolicySettingKey,
    value: JSON.stringify(normalizedPolicy),
    category: settingsCategory,
    updatedByUserId: updatedByUserId ?? null,
    metadataJson: {
      managedBy: 'subscription-provider-selection.service',
      kind: 'country-policy',
    },
  });

  return normalizedPolicy;
}

export async function getAccountSubscriptionProviderOverride(accountId: string): Promise<PaymentProvider | null> {
  const stored = await systemSettingsService.getSetting(buildAccountSubscriptionProviderOverrideKey(accountId));
  if (!stored?.value) {
    return null;
  }

  return parsePaymentProvider(stored.value);
}

export async function setAccountSubscriptionProviderOverride(
  accountId: string,
  provider: PaymentProvider | null,
  updatedByUserId?: string | null,
): Promise<PaymentProvider | null> {
  const key = buildAccountSubscriptionProviderOverrideKey(accountId);

  if (provider == null) {
    await systemSettingsService.deleteSetting(key, 'global', updatedByUserId ?? null);
    return null;
  }

  const normalizedProvider = parsePaymentProvider(provider);
  if (!normalizedProvider) {
    throw new Error(`El override de provider de suscripción no admite el valor ${String(provider)}.`);
  }

  await systemSettingsService.setSetting({
    key,
    value: normalizedProvider,
    category: settingsCategory,
    updatedByUserId: updatedByUserId ?? null,
    metadataJson: {
      managedBy: 'subscription-provider-selection.service',
      kind: 'account-override',
      accountId: accountId.trim(),
    },
  });

  return normalizedProvider;
}

function buildResult(
  input: SubscriptionProviderSelectionInput,
  result: Pick<SubscriptionProviderSelectionResult, 'decision' | 'provider' | 'reason' | 'message'>,
): SubscriptionProviderSelectionResult {
  return {
    ...result,
    countryCode: normalizeCountryCode(input.countryCode),
    currency: input.currency.trim().toUpperCase(),
    plan: input.plan,
    billingCycle: input.billingCycle,
  };
}

function providerLabel(provider: PaymentProvider) {
  switch (provider) {
    case 'MERCADO_PAGO':
      return 'Mercado Pago';
    case 'REBILL':
      return 'Rebill';
    case 'MANUAL':
      return 'activacion manual';
    default:
      return provider;
  }
}

function selectionOriginLabel(input: {
  selectionReason: 'ACCOUNT_OVERRIDE' | 'COUNTRY_DEFAULT';
  countryCode: string;
}) {
  return input.selectionReason === 'ACCOUNT_OVERRIDE'
    ? 'El override configurado para esta cuenta'
    : `La policy del pais ${normalizeCountryCode(input.countryCode)}`;
}

function buildProviderBlockedMessage(input: {
  provider: PaymentProvider;
  selectionReason: 'ACCOUNT_OVERRIDE' | 'COUNTRY_DEFAULT';
  reason: 'PROVIDER_DISABLED' | 'UNSUPPORTED_COUNTRY' | 'MISSING_REMOTE_PLAN' | 'MISSING_PROVIDER_CONFIG';
  countryCode: string;
  plan: AccountPlan;
  billingCycle: SubscriptionProviderSelectionBillingCycle;
  currency: string;
}) {
  const origin = selectionOriginLabel({
    selectionReason: input.selectionReason,
    countryCode: input.countryCode,
  });
  const providerName = providerLabel(input.provider);
  const currency = input.currency.trim().toUpperCase();

  switch (input.reason) {
    case 'PROVIDER_DISABLED':
      return `${origin} apunta a ${providerName}, pero ${providerName} esta deshabilitado para esta suscripcion.`;
    case 'MISSING_PROVIDER_CONFIG':
      return `${origin} apunta a ${providerName}, pero ${providerName} no tiene configuracion local suficiente para iniciar la suscripcion.`;
    case 'MISSING_REMOTE_PLAN':
      return `${origin} apunta a ${providerName}, pero falta un remotePlanId sincronizado para ${input.plan} (${input.billingCycle}, ${currency}).`;
    case 'UNSUPPORTED_COUNTRY':
      return `${origin} apunta a ${providerName}, pero ${providerName} no esta soportado para el pais ${normalizeCountryCode(input.countryCode)}.`;
    default:
      return `${origin} apunta a ${providerName}, pero no esta operativo para esta suscripcion.`;
  }
}

export function serializeSubscriptionProviderBlockedPayload(
  selection: SubscriptionProviderSelectionResult,
): SubscriptionProviderSelectionBlockedPayload {
  return {
    code: 'PROVIDER_SELECTION_BLOCKED',
    reason: selection.reason,
    message: selection.message,
    provider: selection.provider,
    countryCode: selection.countryCode,
    currency: selection.currency,
    plan: selection.plan,
    billingCycle: selection.billingCycle,
  };
}

function validateSelectedProvider(
  input: SubscriptionProviderSelectionInput,
  provider: PaymentProvider,
  selectionReason: 'ACCOUNT_OVERRIDE' | 'COUNTRY_DEFAULT',
): SubscriptionProviderSelectionResult {
  const normalizedCountryCode = normalizeCountryCode(input.countryCode);

  if (provider === 'REBILL') {
    if (!input.enabledProviders.rebill) {
      return buildResult(input, {
        decision: 'BLOCKED',
        provider,
        reason: 'PROVIDER_DISABLED',
        message: buildProviderBlockedMessage({
          provider,
          selectionReason,
          reason: 'PROVIDER_DISABLED',
          countryCode: input.countryCode,
          plan: input.plan,
          billingCycle: input.billingCycle,
          currency: input.currency,
        }),
      });
    }

    if (!input.configuredProviders.rebill) {
      return buildResult(input, {
        decision: 'BLOCKED',
        provider,
        reason: 'MISSING_PROVIDER_CONFIG',
        message: buildProviderBlockedMessage({
          provider,
          selectionReason,
          reason: 'MISSING_PROVIDER_CONFIG',
          countryCode: input.countryCode,
          plan: input.plan,
          billingCycle: input.billingCycle,
          currency: input.currency,
        }),
      });
    }

    if (!input.remotePlans?.rebillRemotePlanId) {
      return buildResult(input, {
        decision: 'BLOCKED',
        provider,
        reason: 'MISSING_REMOTE_PLAN',
        message: buildProviderBlockedMessage({
          provider,
          selectionReason,
          reason: 'MISSING_REMOTE_PLAN',
          countryCode: input.countryCode,
          plan: input.plan,
          billingCycle: input.billingCycle,
          currency: input.currency,
        }),
      });
    }

    return buildResult(input, {
      decision: 'SELECTED',
      provider,
      reason: selectionReason,
      message: selectionReason === 'ACCOUNT_OVERRIDE'
        ? 'La suscripción usará Rebill por override manual de la cuenta.'
        : `La suscripción usará Rebill por política de país (${normalizedCountryCode}).`,
    });
  }

  if (provider === 'MERCADO_PAGO') {
    if (!supportsMercadoPagoCountry(normalizedCountryCode)) {
      return buildResult(input, {
        decision: 'BLOCKED',
        provider,
        reason: 'UNSUPPORTED_COUNTRY',
        message: buildProviderBlockedMessage({
          provider,
          selectionReason,
          reason: 'UNSUPPORTED_COUNTRY',
          countryCode: normalizedCountryCode,
          plan: input.plan,
          billingCycle: input.billingCycle,
          currency: input.currency,
        }),
      });
    }

    if (!input.enabledProviders.mercadoPago) {
      return buildResult(input, {
        decision: 'BLOCKED',
        provider,
        reason: 'PROVIDER_DISABLED',
        message: buildProviderBlockedMessage({
          provider,
          selectionReason,
          reason: 'PROVIDER_DISABLED',
          countryCode: normalizedCountryCode,
          plan: input.plan,
          billingCycle: input.billingCycle,
          currency: input.currency,
        }),
      });
    }

    if (!input.configuredProviders.mercadoPago) {
      return buildResult(input, {
        decision: 'BLOCKED',
        provider,
        reason: 'MISSING_PROVIDER_CONFIG',
        message: buildProviderBlockedMessage({
          provider,
          selectionReason,
          reason: 'MISSING_PROVIDER_CONFIG',
          countryCode: normalizedCountryCode,
          plan: input.plan,
          billingCycle: input.billingCycle,
          currency: input.currency,
        }),
      });
    }

    return buildResult(input, {
      decision: 'SELECTED',
      provider,
      reason: selectionReason,
      message: selectionReason === 'ACCOUNT_OVERRIDE'
        ? 'La suscripción usará Mercado Pago por override manual de la cuenta.'
        : `La suscripción usará Mercado Pago por política de país (${normalizedCountryCode}).`,
    });
  }

  if (!input.enabledProviders.manual) {
    return buildResult(input, {
      decision: 'BLOCKED',
      provider,
      reason: 'PROVIDER_DISABLED',
      message: buildProviderBlockedMessage({
        provider,
        selectionReason,
        reason: 'PROVIDER_DISABLED',
        countryCode: normalizedCountryCode,
        plan: input.plan,
        billingCycle: input.billingCycle,
        currency: input.currency,
      }),
    });
  }

  return buildResult(input, {
    decision: 'SELECTED',
    provider,
    reason: selectionReason,
    message: selectionReason === 'ACCOUNT_OVERRIDE'
      ? 'La suscripción usará activación manual por override de la cuenta.'
      : `La suscripción usará activación manual por política de país (${normalizedCountryCode}).`,
  });
}

function resolveCountryDefaultProvider(countryCode: string): PaymentProvider | null {
  const normalizedCountryCode = normalizeCountryCode(countryCode);
  const defaultProvider = getDefaultSaasPaymentProviderForCountry(normalizedCountryCode);

  if (defaultProvider === 'MERCADO_PAGO') {
    return 'MERCADO_PAGO';
  }

  if (defaultProvider === 'REBILL' && rebillDefaultCountries.has(normalizedCountryCode as SubscriptionProviderPolicyCountry)) {
    return 'REBILL';
  }

  return defaultSubscriptionProviderPolicy[normalizedCountryCode as SubscriptionProviderPolicyCountry] ?? null;
}

export function resolveSubscriptionProviderSelection(
  input: SubscriptionProviderSelectionInput,
): SubscriptionProviderSelectionResult {
  const existingProvider = input.existingProvider ?? null;
  if (existingProvider) {
    return buildResult(input, {
      decision: 'SELECTED',
      provider: existingProvider,
      reason: 'EXISTING_PROVIDER',
      message: `La cuenta conserva el provider existente (${existingProvider}) para evitar migraciones automáticas.`,
    });
  }

  const overrideProvider = input.accountOverrideProvider ?? null;
  if (overrideProvider) {
    return validateSelectedProvider(input, overrideProvider, 'ACCOUNT_OVERRIDE');
  }

  const countryDefaultProvider = input.countryPolicyProvider ?? resolveCountryDefaultProvider(input.countryCode);
  if (!countryDefaultProvider) {
    return buildResult(input, {
      decision: 'BLOCKED',
      provider: null,
      reason: 'UNSUPPORTED_COUNTRY',
      message: `No existe un provider automático definido para el país ${normalizeCountryCode(input.countryCode)}.`,
    });
  }

  return validateSelectedProvider(input, countryDefaultProvider, 'COUNTRY_DEFAULT');
}

function resolvePreferredCurrencyByCountry(countryCode: string, fallbackCurrency: string) {
  switch (normalizeCountryCode(countryCode)) {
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
      return fallbackCurrency.trim().toUpperCase();
  }
}

function resolveStickyExistingProvider(subscription: {
  provider: PaymentProvider | null;
  status: string;
}) {
  return subscription.provider && stickyExistingProviderStatuses.has(subscription.status as typeof stickyExistingProviderStatuses extends Set<infer T> ? T : never)
    ? subscription.provider
    : null;
}

export async function buildSubscriptionProviderSelectionContext(
  params: BuildSubscriptionProviderSelectionContextParams,
): Promise<BuildSubscriptionProviderSelectionContextResult> {
  const account = await prisma.cuenta.findUniqueOrThrow({
    where: { id: params.accountId },
    include: {
      subscription: true,
    },
  });

  const normalizedCountryCode = normalizeCountryCode(
    params.countryCode
    ?? account.subscription?.countryCode
    ?? account.countryCode,
  );

  const targetPlan = params.plan ?? account.subscription?.pendingPlan ?? account.subscription?.plan ?? account.plan;
  const commercialSnapshot = await resolvePlanCommercialSnapshot(prisma, targetPlan, params.at ?? new Date(), params.billingCycle);
  const selectedCurrency = (
    params.currency
    ?? account.subscription?.recurringCurrency
    ?? resolvePreferredCurrencyByCountry(normalizedCountryCode, commercialSnapshot.currency)
  ).trim().toUpperCase();

  const [countryPolicy, accountOverrideProvider, mercadoPagoRuntimeConfig, rebillRuntimeConfig, rebillPlanConfig] = await Promise.all([
    getSubscriptionProviderPolicy(),
    getAccountSubscriptionProviderOverride(account.id),
    resolveMercadoPagoRuntimeConfig(),
    resolveRebillRuntimeConfig(),
    getRebillPlanConfig({
      id: commercialSnapshot.planId,
      code: commercialSnapshot.code,
      currency: commercialSnapshot.currency,
      monthlyAmount: commercialSnapshot.monthlyAmount,
      annualAmount: commercialSnapshot.annualAmount,
      name: commercialSnapshot.name,
      description: commercialSnapshot.description,
      active: commercialSnapshot.active,
    }),
  ]);

  const cycleConfig = rebillPlanConfig[params.billingCycle];
  const remotePlanId = rebillRuntimeConfig.environment === 'production'
    ? cycleConfig.remotePlanIdProduction
    : cycleConfig.remotePlanIdSandbox;
  const matchingCurrency = cycleConfig.currencies.find((entry) => entry.enabled && entry.currency === selectedCurrency) ?? null;
  const countryPolicyProvider = countryPolicy[normalizedCountryCode as SubscriptionProviderPolicyCountry] ?? null;

  return {
    accountId: account.id,
    countryCode: normalizedCountryCode,
    currency: selectedCurrency,
    plan: targetPlan,
    billingCycle: params.billingCycle,
    existingProvider: account.subscription
      ? resolveStickyExistingProvider({
          provider: account.subscription.provider ?? null,
          status: account.subscription.status,
        })
      : null,
    accountOverrideProvider,
    countryPolicyProvider,
    enabledProviders: {
      mercadoPago: true,
      rebill: rebillRuntimeConfig.enabled,
      manual: true,
    },
    configuredProviders: {
      mercadoPago: mercadoPagoRuntimeConfig.operational,
      rebill: rebillRuntimeConfig.operational,
    },
    remotePlans: {
      rebillRemotePlanId: remotePlanId && matchingCurrency ? remotePlanId : null,
    },
  };
}

export async function resolveSubscriptionProviderForAccount(
  params: BuildSubscriptionProviderSelectionContextParams,
): Promise<SubscriptionProviderSelectionResult> {
  const resolved = await resolveSubscriptionProviderDecisionForAccount(params);
  return resolved.selection;
}

export async function resolveSubscriptionProviderDecisionForAccount(
  params: BuildSubscriptionProviderSelectionContextParams,
): Promise<SubscriptionProviderSelectionResolution> {
  const context = await buildSubscriptionProviderSelectionContext(params);
  const selection = resolveSubscriptionProviderSelection(context);
  return { context, selection };
}