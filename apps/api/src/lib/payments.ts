import {
  INITIAL_TRIAL_DAYS,
  billingCycleSchema,
  accountPlanRequiresPayment,
  accountPlanToPaidPlanId,
  getPlanCyclePrice,
  normalizeCountryCode,
  planIdToAccountPlan,
  readPlanPriceCatalogFromEnv,
  supportsMercadoPagoCountry,
  type AccountPlan,
  type BillingCycle,
} from '@barberos/shared';
import { env } from './env';
import { resolveEffectiveSubscriptionStatus } from './account-access';
import { prisma } from './prisma';
import { resolvePlanCommercialSnapshot } from '../services/plan-catalog.service';
import { getMaskedMercadoPagoRuntimeConfig, getMercadoPagoRuntimeConfigDiagnostics, resolveMercadoPagoRuntimeConfig } from '../services/mercadopago-config.service';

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

const recurringFrequencyByCycle: Record<BillingCycle, { frequency: number; frequencyType: 'months' }> = {
  monthly: { frequency: 1, frequencyType: 'months' },
};

const DEFAULT_GRACE_PERIOD_DAYS = 7;
const LEGACY_MERCADOPAGO_RETURN_PATH = '/api/payments/mercado-pago/return';
const WEB_MERCADOPAGO_RETURN_PATH = '/payment/mercadopago/return';

function buildCanonicalMercadoPagoReturnUrl(baseUrl: string) {
  return new URL(WEB_MERCADOPAGO_RETURN_PATH, baseUrl).toString();
}

function addMonths(date: Date, months: number) {
  const next = new Date(date);
  next.setMonth(next.getMonth() + months);
  return next;
}

function addDays(date: Date, days: number) {
  const next = new Date(date);
  next.setDate(next.getDate() + days);
  return next;
}

export function buildTrialWindow(startAt = new Date(), trialDays = INITIAL_TRIAL_DAYS) {
  const normalizedStartAt = new Date(startAt);

  return {
    nextBillingAt: addDays(normalizedStartAt, trialDays),
    gracePeriodEndsAt: null,
  };
}

export function buildBillingWindow(startAt = new Date(), billingCycle: BillingCycle = 'monthly') {
  const normalizedStartAt = new Date(startAt);
  const nextBillingAt = billingCycle === 'monthly' ? addMonths(normalizedStartAt, 1) : addMonths(normalizedStartAt, 1);
  const gracePeriodEndsAt = addDays(nextBillingAt, DEFAULT_GRACE_PERIOD_DAYS);

  return {
    nextBillingAt,
    gracePeriodEndsAt,
  };
}

function maskCredential(value?: string | null) {
  if (!value) {
    return '<missing>';
  }

  if (value.length <= 12) {
    return `${value.slice(0, 4)}...${value.slice(-2)}`;
  }

  return `${value.slice(0, 8)}...${value.slice(-4)}`;
}

function maskEmail(value?: string | null) {
  if (!value) {
    return null;
  }

  const [localPart = '', domain = ''] = value.split('@');
  if (!domain) {
    return `${value.slice(0, 2)}***`;
  }

  const visibleLocalPart = localPart.slice(0, 2);
  return `${visibleLocalPart}***@${domain}`;
}

function sanitizeMercadoPagoRecurringPayloadForLog(payload: Record<string, unknown>) {
  const metadata = payload.metadata as Record<string, unknown> | null | undefined;

  return {
    reason: payload.reason ?? null,
    external_reference: payload.external_reference ?? null,
    payer_email_masked: typeof payload.payer_email === 'string' ? maskEmail(payload.payer_email) : null,
    back_url: payload.back_url ?? null,
    auto_recurring: payload.auto_recurring ?? null,
    metadata_keys: metadata ? Object.keys(metadata).sort() : [],
    status: payload.status ?? null,
  };
}

function maskIdentification(value?: string | null) {
  if (!value) {
    return null;
  }

  if (value.length <= 4) {
    return `${value.slice(0, 1)}***`;
  }

  return `${value.slice(0, 2)}***${value.slice(-2)}`;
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

export function getMercadoPagoConfig(plan: AccountPlan, countryCode: string) {
  if (!accountPlanRequiresPayment(plan) || !supportsMercadoPagoCountry(countryCode)) {
    return null;
  }

  const pricingCatalog = readPlanPriceCatalogFromEnv({
    PLAN_INITIAL_MONTHLY: env.PLAN_INITIAL_MONTHLY,
    PLAN_INITIAL_ANNUAL: env.PLAN_INITIAL_ANNUAL,
    PLAN_PROFESSIONAL_MONTHLY: env.PLAN_PROFESSIONAL_MONTHLY,
    PLAN_PROFESSIONAL_ANNUAL: env.PLAN_PROFESSIONAL_ANNUAL,
    PLAN_MULTI_BRANCH_MONTHLY: env.PLAN_MULTI_BRANCH_MONTHLY,
    PLAN_MULTI_BRANCH_ANNUAL: env.PLAN_MULTI_BRANCH_ANNUAL,
  });
  const price = getPlanCyclePrice(pricingCatalog, plan, 'monthly');

  if (!price) {
    return null;
  }

  return {
    price,
    currencyId: countryCurrencies[countryCode] ?? 'ARS',
  };
}

async function getMercadoPagoConfigAsync(plan: AccountPlan, countryCode: string) {
  if (!accountPlanRequiresPayment(plan) || !supportsMercadoPagoCountry(countryCode)) {
    return null;
  }

  const runtimeConfig = await resolveMercadoPagoRuntimeConfig();
  const snapshot = await resolvePlanCommercialSnapshot(prisma, plan);
  if (!runtimeConfig.accessToken || !snapshot.amount) {
    return null;
  }

  return {
    accessToken: runtimeConfig.accessToken,
    price: snapshot.amount,
    currencyId: countryCurrencies[countryCode] ?? snapshot.currency ?? 'ARS',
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

const mercadoPagoHighRiskStatusDetails = new Set(['cc_rejected_high_risk']);

export function isMercadoPagoHighRiskStatusDetail(value?: string | null) {
  return mercadoPagoHighRiskStatusDetails.has((value ?? '').trim().toLowerCase());
}

export function getMercadoPagoHighRiskRetryBlockedMessage() {
  return 'Mercado Pago rechazó el pago por validación de seguridad. Para evitar nuevos rechazos, esperá unas horas o probá con otro medio más adelante.';
}

function addHours(date: Date, hours: number) {
  return new Date(date.getTime() + (hours * 60 * 60 * 1000));
}

export function resolveMercadoPagoHighRiskRetryAvailableAt(subscription: {
  provider?: 'MERCADO_PAGO' | 'REBILL' | 'MANUAL' | null;
  lastPaymentStatus?: string | null;
  lastProviderStatus?: string | null;
  lastPaymentAt?: Date | string | null;
  updatedAt?: Date | string | null;
}) {
  if (subscription.provider !== 'MERCADO_PAGO') {
    return null;
  }

  if (!isMercadoPagoHighRiskStatusDetail(subscription.lastPaymentStatus) && !isMercadoPagoHighRiskStatusDetail(subscription.lastProviderStatus)) {
    return null;
  }

  const sourceValue = subscription.lastPaymentAt ?? subscription.updatedAt ?? null;
  if (!sourceValue) {
    return null;
  }

  const sourceDate = sourceValue instanceof Date ? sourceValue : new Date(sourceValue);
  if (Number.isNaN(sourceDate.getTime())) {
    return null;
  }

  return addHours(sourceDate, env.MERCADOPAGO_HIGH_RISK_RETRY_COOLDOWN_HOURS);
}

export function resolveMercadoPagoHighRiskRetryBlock(subscription: {
  provider?: 'MERCADO_PAGO' | 'REBILL' | 'MANUAL' | null;
  lastPaymentStatus?: string | null;
  lastProviderStatus?: string | null;
  lastPaymentAt?: Date | string | null;
  updatedAt?: Date | string | null;
}) {
  const retryAvailableAt = resolveMercadoPagoHighRiskRetryAvailableAt(subscription);
  if (!retryAvailableAt || retryAvailableAt.getTime() <= Date.now()) {
    return null;
  }

  return {
    active: true,
    reason: 'cc_rejected_high_risk',
    retryAvailableAt,
    message: getMercadoPagoHighRiskRetryBlockedMessage(),
  } as const;
}

export function serializeSubscription(subscription: any) {
  if (!subscription) {
    return null;
  }

  const effectiveStatus = resolveEffectiveSubscriptionStatus(subscription);
  const highRiskRetryBlock = resolveMercadoPagoHighRiskRetryBlock(subscription);

  return {
    id: subscription.id,
    plan: subscription.plan,
    countryCode: subscription.countryCode,
    status: effectiveStatus,
    provider: subscription.provider,
    providerReferenceType: subscription.providerReferenceType,
    changeStatus: subscription.changeStatus,
    pendingPlan: subscription.pendingPlan,
    changeEffectiveAt: subscription.changeEffectiveAt,
    cancelAtPeriodEnd: subscription.cancelAtPeriodEnd,
    checkoutUrl: subscription.checkoutUrl,
    activatedAt: subscription.activatedAt,
    nextBillingAt: subscription.nextBillingAt,
    gracePeriodEndsAt: subscription.gracePeriodEndsAt,
    cancelledAt: subscription.cancelledAt,
    externalReference: subscription.externalReference,
    providerReferenceId: subscription.providerReferenceId,
    providerPaymentId: subscription.providerPaymentId,
    lastProviderStatus: subscription.lastProviderStatus,
    lastPaymentStatus: subscription.lastPaymentStatus,
    lastPaymentAt: subscription.lastPaymentAt,
    paymentRetryBlockedReason: highRiskRetryBlock?.reason ?? null,
    paymentRetryBlockedUntil: highRiskRetryBlock?.retryAvailableAt ?? null,
    paymentRetryBlockedMessage: highRiskRetryBlock?.message ?? null,
    recurringAmount: subscription.recurringAmount,
    recurringCurrency: subscription.recurringCurrency,
    recurringInterval: subscription.recurringInterval,
    recurringIntervalUnit: subscription.recurringIntervalUnit,
    currentPeriodStart: subscription.currentPeriodStart,
    currentPeriodEnd: subscription.currentPeriodEnd,
    planPriceAtSubscription: subscription.planPriceAtSubscription,
    planCurrencyAtSubscription: subscription.planCurrencyAtSubscription,
    pauseRequestedAt: subscription.pauseRequestedAt,
    pausedAt: subscription.pausedAt,
    previousProviderReferenceId: subscription.previousProviderReferenceId,
    replacementProviderReferenceId: subscription.replacementProviderReferenceId,
    changeReason: subscription.changeReason,
  };
}

export async function createInitialSubscription(tx: any, account: { id: string; plan: AccountPlan; countryCode: string }) {
  const countryCode = normalizeCountryCode(account.countryCode);
  const initial = resolveInitialSubscriptionState(account.plan, countryCode);
  const planSnapshot = await resolvePlanCommercialSnapshot(tx, account.plan);

  return createInitialSubscriptionWithSnapshot(tx, account, planSnapshot);
}

export async function createInitialSubscriptionWithSnapshot(
  tx: any,
  account: { id: string; plan: AccountPlan; countryCode: string },
  planSnapshot: Awaited<ReturnType<typeof resolvePlanCommercialSnapshot>>,
  options?: { trialDays?: number },
) {
  const countryCode = normalizeCountryCode(account.countryCode);
  const initial = resolveInitialSubscriptionState(account.plan, countryCode);
  const trialWindow = initial.status === 'TRIAL' ? buildTrialWindow(new Date(), options?.trialDays ?? INITIAL_TRIAL_DAYS) : null;

  return tx.accountSubscription.create({
    data: {
      accountId: account.id,
      planCatalogId: planSnapshot.planId,
      plan: account.plan,
      countryCode,
      status: initial.status,
      provider: initial.provider,
      externalReference: `acct_${account.id}_${Date.now()}`,
      planPriceAtSubscription: planSnapshot.amount,
      planCurrencyAtSubscription: planSnapshot.currency,
      nextBillingAt: trialWindow?.nextBillingAt ?? null,
      gracePeriodEndsAt: trialWindow?.gracePeriodEndsAt ?? null,
    },
  });
}

export function getPaymentReturnUrls(input?: { successUrl?: string | null; pendingUrl?: string | null; failureUrl?: string | null }) {
  const successUrl = input?.successUrl ?? env.MERCADOPAGO_SUCCESS_URL;
  const pendingUrl = input?.pendingUrl ?? env.MERCADOPAGO_PENDING_URL;
  const failureUrl = input?.failureUrl ?? env.MERCADOPAGO_FAILURE_URL;

  return {
    success: `${successUrl}?provider=mercado_pago`,
    pending: `${pendingUrl}?provider=mercado_pago`,
    failure: `${failureUrl}?provider=mercado_pago`,
  };
}

type MercadoPagoBackUrlValidationResult =
  | { valid: true; value: string }
  | { valid: false; reason: string };

function sanitizeMercadoPagoBackUrlForLog(value?: string | null) {
  if (typeof value !== 'string') {
    return null;
  }

  const trimmedValue = value.trim();
  return trimmedValue.length > 200 ? `${trimmedValue.slice(0, 200)}...` : trimmedValue;
}

export function validateMercadoPagoBackUrl(value?: string | null, options?: { requireHttps?: boolean }): MercadoPagoBackUrlValidationResult {
  if (typeof value !== 'string' || value.length === 0) {
    return { valid: false, reason: 'missing' };
  }

  const candidate = value;

  const normalizedCandidate = candidate.toLowerCase();
  if (normalizedCandidate.includes('undefined') || normalizedCandidate.includes('null')) {
    return { valid: false, reason: 'contains_invalid_token' };
  }

  if (candidate !== candidate.trim()) {
    return { valid: false, reason: 'leading_or_trailing_whitespace' };
  }

  if (/[\u0000-\u001F\u007F\u00A0\u200B-\u200D\u2060\uFEFF\s]/.test(candidate)) {
    return { valid: false, reason: 'contains_invisible_chars' };
  }

  let parsed: URL;
  try {
    parsed = new URL(candidate);
  } catch {
    return { valid: false, reason: 'invalid_url' };
  }

  if (!['http:', 'https:'].includes(parsed.protocol)) {
    return { valid: false, reason: 'invalid_protocol' };
  }

  const hostname = parsed.hostname.toLowerCase();
  const requireHttps = options?.requireHttps ?? env.MERCADOPAGO_ENV === 'production';

  if (['localhost', '127.0.0.1', '0.0.0.0', '::1'].includes(hostname) && requireHttps) {
    return { valid: false, reason: 'local_hostname' };
  }

  if (requireHttps && parsed.protocol !== 'https:') {
    return { valid: false, reason: 'https_required' };
  }

  return { valid: true, value: candidate };
}

export function getRecurringPaymentReturnUrl(
  backUrl = env.MERCADOPAGO_BACK_URL ?? buildCanonicalMercadoPagoReturnUrl(env.WEB_ORIGIN),
  mercadopagoEnv = env.MERCADOPAGO_ENV,
) {
  const validation = validateMercadoPagoBackUrl(backUrl, { requireHttps: mercadopagoEnv === 'production' });
  if (!validation.valid) {
    throw new MercadoPagoRecurringConfigurationError({
      code: 'INVALID_BACK_URL',
      message: 'Mercado Pago recurrente requiere un back_url absoluto y compatible. Configurá una URL pública HTTPS válida antes de iniciar el preapproval.',
      sanitizedBackUrl: sanitizeMercadoPagoBackUrlForLog(backUrl),
    });
  }

  const parsedBackUrl = new URL(validation.value);
  const normalizedPathname = parsedBackUrl.pathname.replace(/\/$/, '') || '/';

  if (normalizedPathname === LEGACY_MERCADOPAGO_RETURN_PATH || normalizedPathname === '/' || normalizedPathname === '') {
    const canonicalWebReturnUrl = buildCanonicalMercadoPagoReturnUrl(parsedBackUrl.origin);
    const canonicalValidation = validateMercadoPagoBackUrl(canonicalWebReturnUrl, { requireHttps: mercadopagoEnv === 'production' });
    if (!canonicalValidation.valid) {
      throw new MercadoPagoRecurringConfigurationError({
        code: 'INVALID_BACK_URL',
        message: 'Mercado Pago recurrente requiere un back_url absoluto y compatible. Configurá una URL pública HTTPS válida antes de iniciar el preapproval.',
        sanitizedBackUrl: sanitizeMercadoPagoBackUrlForLog(canonicalWebReturnUrl),
      });
    }

    return canonicalValidation.value;
  }

  if (normalizedPathname !== WEB_MERCADOPAGO_RETURN_PATH) {
    throw new MercadoPagoRecurringConfigurationError({
      code: 'INVALID_BACK_URL',
      message: `Mercado Pago recurrente requiere un back_url apuntando a ${WEB_MERCADOPAGO_RETURN_PATH}. Configurá una ruta soportada antes de iniciar el preapproval.`,
      sanitizedBackUrl: sanitizeMercadoPagoBackUrlForLog(validation.value),
    });
  }

  parsedBackUrl.search = '';
  parsedBackUrl.hash = '';
  return parsedBackUrl.toString();
}

export const MERCADOPAGO_ARS_RECURRING_MINIMUM_AMOUNT = 15;

export class MercadoPagoRecurringConfigurationError extends Error {
  code: 'INVALID_RECURRING_AMOUNT' | 'INVALID_PAYER_EMAIL' | 'INVALID_BACK_URL';
  countryCode: string | null;
  currencyId: string | null;
  amount: number | null;
  minimumAmount: number | null;
  sanitizedBackUrl: string | null;
  payerEmailMasked: string | null;

  constructor(input: {
    code: 'INVALID_RECURRING_AMOUNT' | 'INVALID_PAYER_EMAIL' | 'INVALID_BACK_URL';
    message: string;
    countryCode?: string | null;
    currencyId?: string | null;
    amount?: number | null;
    minimumAmount?: number | null;
    sanitizedBackUrl?: string | null;
    payerEmailMasked?: string | null;
  }) {
    super(input.message);
    this.name = 'MercadoPagoRecurringConfigurationError';
    this.code = input.code;
    this.countryCode = input.countryCode ?? null;
    this.currencyId = input.currencyId ?? null;
    this.amount = input.amount ?? null;
    this.minimumAmount = input.minimumAmount ?? null;
    this.sanitizedBackUrl = input.sanitizedBackUrl ?? null;
    this.payerEmailMasked = input.payerEmailMasked ?? null;
  }
}

function assertMercadoPagoRecurringAmountIsAllowed(input: { countryCode: string; currencyId: string; amount: number }) {
  if (
    input.countryCode === 'AR'
    && input.currencyId === 'ARS'
    && input.amount < MERCADOPAGO_ARS_RECURRING_MINIMUM_AMOUNT
  ) {
    throw new MercadoPagoRecurringConfigurationError({
      code: 'INVALID_RECURRING_AMOUNT',
      message: `Mercado Pago recurrente en Argentina requiere transaction_amount >= ${MERCADOPAGO_ARS_RECURRING_MINIMUM_AMOUNT} ARS para preapproval. Ajustá el precio del plan antes de iniciar la suscripción.`,
      countryCode: input.countryCode,
      currencyId: input.currencyId,
      amount: input.amount,
      minimumAmount: MERCADOPAGO_ARS_RECURRING_MINIMUM_AMOUNT,
    });
  }
}

function assertMercadoPagoRecurringPayerEmailIsAllowed(value: string) {
  const normalizedValue = value.trim();
  const isValidEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedValue);

  if (!normalizedValue || !isValidEmail) {
    throw new MercadoPagoRecurringConfigurationError({
      code: 'INVALID_PAYER_EMAIL',
      message: 'Mercado Pago recurrente requiere payer_email presente y válido antes de crear el preapproval.',
      payerEmailMasked: maskEmail(normalizedValue),
    });
  }
}

export async function getMercadoPagoDebugConfig() {
  const runtimeConfig = await resolveMercadoPagoRuntimeConfig();
  const maskedConfig = await getMaskedMercadoPagoRuntimeConfig();

  return {
    env: runtimeConfig.environment,
    accessTokenKind: credentialKind(runtimeConfig.accessToken),
    accessTokenMasked: maskedConfig.secrets.accessToken.maskedValue,
    accessTokenLength: runtimeConfig.accessToken?.length ?? 0,
    publicKeyKind: credentialKind(runtimeConfig.publicKey),
    publicKeyMasked: maskedConfig.secrets.publicKey.maskedValue,
    configuredSellerUserId: runtimeConfig.sellerUserId ?? null,
    payerPrefillEnabled: runtimeConfig.environment !== 'sandbox',
    backUrl: runtimeConfig.backUrl ?? null,
    successUrl: runtimeConfig.successUrl,
    pendingUrl: runtimeConfig.pendingUrl,
    failureUrl: runtimeConfig.failureUrl,
    notificationUrl: runtimeConfig.notificationUrl ?? null,
    sources: runtimeConfig.sources,
  };
}

export function buildMercadoPagoSubscriptionPreferencePayload(input: {
  plan: AccountPlan;
  planId: ReturnType<typeof accountPlanToPaidPlanId>;
  billingCycle: BillingCycle;
  countryCode: string;
  account: { id: string; businessName: string; owner: { nombre: string; apellido: string; email: string } };
  subscription: { id: string; externalReference: string };
}, options?: { config?: { price: number; currencyId: string } | null }) {
  const countryCode = normalizeCountryCode(input.countryCode);
  const config = options?.config ?? getMercadoPagoConfig(input.plan, countryCode);
  if (!config) {
    return null;
  }

  const backUrls = getPaymentReturnUrls();

  const metadata = buildMercadoPagoSaasTraceMetadata({
    accountId: input.account.id,
    subscriptionId: input.subscription.id,
    planId: input.planId,
    billingCycle: input.billingCycle,
    provider: 'MERCADO_PAGO',
    environment: env.MERCADOPAGO_ENV,
  });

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
    notification_url: env.MERCADOPAGO_NOTIFICATION_URL,
    metadata,
  };

  if (supportsMercadoPagoAutoReturn(backUrls.success)) {
    payload.auto_return = 'approved';
  }

  if (env.MERCADOPAGO_ENV !== 'sandbox') {
    payload.payer = {
      email: input.account.owner.email,
      name: input.account.owner.nombre,
      surname: input.account.owner.apellido,
    };
  }

  return payload;
}

export function buildMercadoPagoRecurringSubscriptionPayload(input: {
  plan: AccountPlan;
  planId: ReturnType<typeof accountPlanToPaidPlanId>;
  billingCycle: BillingCycle;
  countryCode: string;
  account: { id: string; businessName: string; owner: { nombre: string; apellido: string; email: string } };
  subscription: { id: string; externalReference: string };
}, options?: { backUrl?: string; notificationUrl?: string | null; config?: { price: number; currencyId: string } | null }) {
  const countryCode = normalizeCountryCode(input.countryCode);
  const config = options?.config ?? getMercadoPagoConfig(input.plan, countryCode);
  if (!config) {
    return null;
  }

  assertMercadoPagoRecurringAmountIsAllowed({
    countryCode,
    currencyId: config.currencyId,
    amount: config.price,
  });
  assertMercadoPagoRecurringPayerEmailIsAllowed(input.account.owner.email);

  const recurring = recurringFrequencyByCycle[input.billingCycle];
  const backUrlValidation = validateMercadoPagoBackUrl(options?.backUrl ?? env.MERCADOPAGO_BACK_URL ?? env.WEB_ORIGIN, {
    requireHttps: env.MERCADOPAGO_ENV === 'production',
  });
  if (!backUrlValidation.valid) {
    throw new MercadoPagoRecurringConfigurationError({
      code: 'INVALID_BACK_URL',
      message: 'Mercado Pago recurrente requiere un back_url absoluto y compatible. Configurá una URL pública HTTPS válida antes de iniciar el preapproval.',
      sanitizedBackUrl: sanitizeMercadoPagoBackUrlForLog(options?.backUrl ?? env.MERCADOPAGO_BACK_URL ?? env.WEB_ORIGIN),
    });
  }

  const metadata = buildMercadoPagoSaasTraceMetadata({
    accountId: input.account.id,
    subscriptionId: input.subscription.id,
    planId: input.planId,
    billingCycle: input.billingCycle,
    provider: 'MERCADO_PAGO',
    environment: env.MERCADOPAGO_ENV,
  });

  return {
    reason: `${planLabels[input.plan]} - ${input.account.businessName}`,
    payer_email: input.account.owner.email,
    external_reference: input.subscription.externalReference,
    back_url: backUrlValidation.value,
    metadata,
    auto_recurring: {
      frequency: recurring.frequency,
      frequency_type: recurring.frequencyType,
      transaction_amount: config.price,
      currency_id: config.currencyId,
    },
  } satisfies Record<string, unknown>;
}

export function summarizeMercadoPagoPreferencePayload(payload: Record<string, unknown>) {
  const items = Array.isArray(payload.items) ? payload.items as Array<Record<string, unknown>> : [];
  const firstItem = items[0] ?? null;
  const payer = payload.payer as { email?: string | null; name?: string | null; surname?: string | null } | undefined;

  return {
    title: firstItem?.title ?? null,
    quantity: firstItem?.quantity ?? null,
    currencyId: firstItem?.currency_id ?? null,
    unitPrice: firstItem?.unit_price ?? null,
    externalReference: payload.external_reference ?? null,
    backUrls: payload.back_urls ?? null,
    autoReturn: payload.auto_return ?? null,
    notificationUrl: payload.notification_url ?? null,
    statementDescriptor: payload.statement_descriptor ?? null,
    binaryMode: payload.binary_mode ?? null,
    paymentMethods: payload.payment_methods ?? null,
    excludedPaymentMethods: payload.excluded_payment_methods ?? null,
    excludedPaymentTypes: payload.excluded_payment_types ?? null,
    installments: payload.installments ?? null,
    metadata: payload.metadata ?? null,
    payer: payer
      ? {
          emailMasked: maskEmail(payer.email),
          name: payer.name ?? null,
          surname: payer.surname ?? null,
        }
      : null,
  };
}

export function summarizeMercadoPagoRecurringSubscriptionPayload(payload: Record<string, unknown>) {
  const autoRecurring = payload.auto_recurring as {
    frequency?: number | null;
    frequency_type?: string | null;
    transaction_amount?: number | null;
    currency_id?: string | null;
  } | undefined;
  const backUrl = payload.back_url;
  const backUrlString = typeof backUrl === 'string' ? backUrl : null;
  const notificationUrl = typeof payload.notification_url === 'string' ? payload.notification_url : null;
  const metadata = payload.metadata as Record<string, unknown> | null | undefined;

  return {
    reason: payload.reason ?? null,
    externalReference: payload.external_reference ?? null,
    hasExternalReference: typeof payload.external_reference === 'string' && payload.external_reference.length > 0,
    hasPayerEmail: typeof payload.payer_email === 'string' && payload.payer_email.length > 0,
    backUrl: backUrlString,
    backUrlJson: JSON.stringify(backUrl),
    backUrlType: typeof backUrl,
    backUrlLength: backUrlString?.length ?? null,
    backUrlCharCodes: backUrlString ? Array.from(backUrlString).map((char) => char.charCodeAt(0)) : null,
    hasBackUrlsObject: Object.hasOwn(payload, 'back_urls'),
    hasAutoReturn: Object.hasOwn(payload, 'auto_return'),
    backUrlIsArray: Array.isArray(backUrl),
    backUrlIsObject: typeof backUrl === 'object' && backUrl !== null && !Array.isArray(backUrl),
    notificationUrl,
    status: payload.status ?? null,
    frequency: autoRecurring?.frequency ?? null,
    frequencyType: autoRecurring?.frequency_type ?? null,
    transactionAmount: autoRecurring?.transaction_amount ?? null,
    currencyId: autoRecurring?.currency_id ?? null,
    metadataKeys: metadata ? Object.keys(metadata).sort() : [],
  };
}

function buildMercadoPagoSaasTraceMetadata(input: {
  accountId: string;
  subscriptionId: string;
  planId: ReturnType<typeof accountPlanToPaidPlanId>;
  billingCycle: BillingCycle;
  provider: 'MERCADO_PAGO';
  environment: string;
}) {
  return {
    accountId: input.accountId,
    subscriptionId: input.subscriptionId,
    planId: input.planId,
    billingCycle: input.billingCycle,
    provider: input.provider,
    source: 'saas_subscription',
    environment: input.environment,
  } satisfies Record<string, unknown>;
}

function supportsMercadoPagoAutoReturn(url: string) {
  try {
    const parsed = new URL(url);
    return !['localhost', '127.0.0.1', '::1'].includes(parsed.hostname);
  } catch {
    return false;
  }
}

type MercadoPagoApiErrorPayload = {
  message?: string;
  error?: string;
  code?: string;
  blocked_by?: string;
  status?: number;
  cause?: Array<{
    code?: string;
    description?: string;
  }>;
};

export type MercadoPagoRejectedField = 'back_url' | 'notification_url' | null;

type MercadoPagoRecurringRequestContext = {
  payload: ReturnType<typeof summarizeMercadoPagoRecurringSubscriptionPayload>;
  backUrl: string | null;
  notificationUrl: string | null;
  configurationSource: string;
  sellerUserIdMasked: string | null;
  backUrlCharCodes: number[] | null;
};

export class MercadoPagoApiError extends Error {
  statusCode: number;
  raw: string;
  payload: MercadoPagoApiErrorPayload | null;
  context: MercadoPagoRecurringRequestContext | null;
  requestId: string | null;

  constructor(statusCode: number, raw: string, context: MercadoPagoRecurringRequestContext | null = null, requestId: string | null = null) {
    super(humanizeMercadoPagoApiError(raw));
    this.name = 'MercadoPagoApiError';
    this.statusCode = statusCode;
    this.raw = raw;
    this.payload = parseMercadoPagoApiError(raw);
    this.context = context;
    this.requestId = requestId;
  }
}

function parseMercadoPagoApiError(raw: string) {
  try {
    return JSON.parse(raw) as MercadoPagoApiErrorPayload;
  } catch {
    return null;
  }
}

function inferMercadoPagoRejectedField(raw: string): MercadoPagoRejectedField {
  const parsed = parseMercadoPagoApiError(raw);
  const details = [parsed?.message, parsed?.error, ...(parsed?.cause ?? []).flatMap((item) => [item.code, item.description])]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();

  if (details.includes('notification_url') || details.includes('notification url')) {
    return 'notification_url';
  }

  if (
    details.includes('invalid value for back_url')
    || details.includes('invalid_back_url')
    || details.includes('invalid back_url')
    || details.includes('back_url is required')
    || details.includes('back_url must be valid')
    || details.includes('back_url')
    || details.includes('back_urls')
  ) {
    return 'back_url';
  }

  return null;
}

export function humanizeMercadoPagoApiError(raw: string) {
  const parsed = parseMercadoPagoApiError(raw);
  const apiCode = parsed?.code?.toLowerCase() ?? '';
  const blockedBy = parsed?.blocked_by?.toLowerCase() ?? '';
  const details = [parsed?.message, parsed?.error, ...(parsed?.cause ?? []).flatMap((item) => [item.code, item.description])]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();

  if (
    parsed?.status === 403
    && (apiCode === 'pa_unauthorized_result_from_policies' || blockedBy === 'policyagent')
  ) {
    return 'Mercado Pago rechazó la creación de la suscripción por una política de autorización de la cuenta o del producto. Verificá que la cuenta vendedora tenga habilitado el uso de suscripciones/preapproval, que el pagador sea válido y, para Argentina/ARS, que transaction_amount sea al menos 15.';
  }

  if (details.includes('same') && details.includes('user')) {
    return 'Mercado Pago rechazó el intento porque la cuenta compradora y la cuenta vendedora coinciden. Creá la preferencia con el Access Token TEST del vendedor e iniciá el checkout con un comprador TEST distinto.';
  }

  if (details.includes('unauthorized') || details.includes('invalid access token') || details.includes('invalid_token')) {
    return 'Mercado Pago rechazó la credencial configurada en el backend. Revisá la credencial del vendedor configurada en .env.';
  }

  const rejectedField = inferMercadoPagoRejectedField(raw);
  if (rejectedField === 'back_url') {
    return 'Mercado Pago rechazó la URL de retorno configurada. Revisá mercadopago.back_url.';
  }

  if (rejectedField === 'notification_url') {
    return 'Mercado Pago rechazó la URL de notificación/webhook configurada.';
  }

  return 'Mercado Pago no pudo crear el checkout en este entorno. Revisá la configuración del vendedor de prueba y volvé a intentar.';
}

export function sanitizeMercadoPagoApiError(raw: string) {
  const parsed = parseMercadoPagoApiError(raw);
  if (!parsed) {
    return {
      message: null,
      error: null,
      causes: [],
      raw,
      humanizedMessage: humanizeMercadoPagoApiError(raw),
    };
  }

  return {
    message: parsed.message ?? null,
    error: parsed.error ?? null,
    code: parsed.code ?? null,
    blockedBy: parsed.blocked_by ?? null,
    status: parsed.status ?? null,
    rejectedField: inferMercadoPagoRejectedField(raw),
    causes: (parsed.cause ?? []).map((item) => ({
      code: item.code ?? null,
      description: item.description ?? null,
    })),
    raw,
    humanizedMessage: humanizeMercadoPagoApiError(raw),
  };
}

function buildMercadoPagoApiError(statusCode: number, raw: string, context?: MercadoPagoRecurringRequestContext | null, requestId?: string | null) {
  return new MercadoPagoApiError(statusCode, raw, context ?? null, requestId ?? null);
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
  const runtimeConfig = await resolveMercadoPagoRuntimeConfig();
  const config = await getMercadoPagoConfigAsync(input.plan, normalizeCountryCode(input.countryCode));
  const payload = buildMercadoPagoSubscriptionPreferencePayload(input, { config });
  if (!config || !payload) {
    return null;
  }

  payload.back_urls = getPaymentReturnUrls({
    successUrl: runtimeConfig.successUrl,
    pendingUrl: runtimeConfig.pendingUrl,
    failureUrl: runtimeConfig.failureUrl,
  });
  payload.notification_url = runtimeConfig.notificationUrl;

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
    throw buildMercadoPagoApiError(response.status, errorText, null, response.headers.get('x-request-id'));
  }

  return response.json() as Promise<{
    id: string;
    init_point?: string;
    sandbox_init_point?: string;
    date_created?: string;
    collector_id?: number | string;
  }>;
}

export async function createMercadoPagoRecurringSubscription(input: {
  plan: AccountPlan;
  planId: ReturnType<typeof accountPlanToPaidPlanId>;
  billingCycle: BillingCycle;
  countryCode: string;
  account: { id: string; businessName: string; owner: { nombre: string; apellido: string; email: string } };
  subscription: { id: string; externalReference: string };
  deviceSessionId?: string | null;
  logger?: { info: (payload: unknown, message?: string) => void };
}) {
  billingCycleSchema.parse(input.billingCycle);
  const runtimeConfig = await resolveMercadoPagoRuntimeConfig();
  const runtimeDiagnostics = await getMercadoPagoRuntimeConfigDiagnostics();
  const config = await getMercadoPagoConfigAsync(input.plan, normalizeCountryCode(input.countryCode));
  const payload = buildMercadoPagoRecurringSubscriptionPayload(input, {
    config,
    backUrl: runtimeConfig.backUrl ?? undefined,
    notificationUrl: runtimeConfig.notificationUrl ?? undefined,
  });
  if (!config || !payload) {
    return null;
  }

  if (env.MERCADOPAGO_RECURRING_CREATE_PENDING_ENABLED) {
    (payload as Record<string, unknown>).status = 'pending';
  }

  const requestSummary = summarizeMercadoPagoRecurringSubscriptionPayload(payload);
  const rawBackUrl = payload.back_url;
  const sellerUserIdMasked = runtimeConfig.sellerUserId ? `${runtimeConfig.sellerUserId.slice(0, 2)}***${runtimeConfig.sellerUserId.slice(-2)}` : null;
  const sanitizedPayload = sanitizeMercadoPagoRecurringPayloadForLog(payload as Record<string, unknown>);
  input.logger?.info({
    mercadopago: {
      source: runtimeConfig.source,
      effectiveEnvironment: runtimeConfig.environment,
      operational: runtimeConfig.operational,
      configurationSource: runtimeConfig.source,
      configSources: runtimeDiagnostics.sources,
      selectedConfigRecords: runtimeDiagnostics.selectedRecords,
      sellerUserIdMasked,
      payerEmail: payload.payer_email,
      payerEmailMasked: maskEmail(payload.payer_email),
      transactionAmount: payload.auto_recurring.transaction_amount,
      currencyId: payload.auto_recurring.currency_id,
      backUrl: rawBackUrl,
      backUrlJson: JSON.stringify(rawBackUrl),
      backUrlType: typeof rawBackUrl,
      backUrlLength: typeof rawBackUrl === 'string' ? rawBackUrl.length : null,
      backUrlCharCodes: typeof rawBackUrl === 'string' ? Array.from(rawBackUrl).map((char) => char.charCodeAt(0)) : null,
      notificationUrl: null,
      notificationUrlJson: JSON.stringify(null),
      notificationUrlType: 'undefined',
      notificationUrlLength: null,
      hasDeviceSessionId: Boolean(input.deviceSessionId),
      createPendingEnabled: env.MERCADOPAGO_RECURRING_CREATE_PENDING_ENABLED,
      payloadSanitized: sanitizedPayload,
      payload: requestSummary,
      hasBackUrlsObject: Object.hasOwn(payload, 'back_urls'),
      hasAutoReturn: Object.hasOwn(payload, 'auto_return'),
      backUrlIsArray: Array.isArray(rawBackUrl),
      backUrlIsObject: typeof rawBackUrl === 'object' && rawBackUrl !== null && !Array.isArray(rawBackUrl),
      notificationUrlIsArray: false,
      notificationUrlIsObject: false,
    },
  }, 'Mercado Pago recurring preapproval payload before fetch');

  const response = await fetch('https://api.mercadopago.com/preapproval', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${config.accessToken}`,
      'Content-Type': 'application/json',
      ...(input.deviceSessionId ? { 'X-meli-session-id': input.deviceSessionId } : {}),
    },
    body: JSON.stringify(payload),
  });

  if (!response.ok) {
    const errorText = await response.text();
    const parsedError = parseMercadoPagoApiError(errorText);
    const requestId = response.headers.get('x-request-id');
    const rejectedField = inferMercadoPagoRejectedField(errorText);
    input.logger?.info({
      mercadopago: {
        source: runtimeConfig.source,
        effectiveEnvironment: runtimeConfig.environment,
        configSources: runtimeDiagnostics.sources,
        selectedConfigRecords: runtimeDiagnostics.selectedRecords,
        sellerUserIdMasked,
        payloadSanitized: sanitizedPayload,
        httpStatus: response.status,
        requestId,
        rejectedField,
        rawBody: errorText,
        message: parsedError?.message ?? null,
        error: parsedError?.error ?? null,
        cause: parsedError?.cause ?? [],
        backUrl: rawBackUrl,
        backUrlJson: JSON.stringify(rawBackUrl),
        backUrlType: typeof rawBackUrl,
        backUrlLength: typeof rawBackUrl === 'string' ? rawBackUrl.length : null,
        notificationUrl: null,
        notificationUrlJson: JSON.stringify(null),
        notificationUrlType: 'undefined',
        notificationUrlLength: null,
        hasDeviceSessionId: Boolean(input.deviceSessionId),
        createPendingEnabled: env.MERCADOPAGO_RECURRING_CREATE_PENDING_ENABLED,
      },
    }, 'Mercado Pago recurring preapproval rejected by provider');
    throw buildMercadoPagoApiError(response.status, errorText, {
      payload: requestSummary,
      backUrl: rawBackUrl,
      notificationUrl: requestSummary.notificationUrl,
      configurationSource: runtimeConfig.source,
      sellerUserIdMasked,
      backUrlCharCodes: typeof rawBackUrl === 'string' ? Array.from(rawBackUrl).map((char) => char.charCodeAt(0)) : null,
    }, requestId);
  }

  return response.json() as Promise<{
    id: string;
    status?: string | null;
    external_reference?: string | null;
    reason?: string | null;
    collector_id?: string | number | null;
    application_id?: string | number | null;
    init_point?: string | null;
    sandbox_init_point?: string | null;
    back_url?: string | null;
    date_created?: string | null;
    last_modified?: string | null;
    next_payment_date?: string | null;
    auto_recurring?: {
      frequency?: number | null;
      frequency_type?: string | null;
      transaction_amount?: number | null;
      currency_id?: string | null;
      start_date?: string | null;
      end_date?: string | null;
    } | null;
  }>;
}

export async function updateMercadoPagoRecurringSubscription(input: {
  preapprovalId: string;
  plan: AccountPlan;
  billingCycle: BillingCycle;
  countryCode: string;
  businessName: string;
  status?: 'pending' | 'authorized' | 'paused' | 'cancelled';
}) {
  const config = await getMercadoPagoConfigAsync(input.plan, normalizeCountryCode(input.countryCode));
  if (!config) {
    return null;
  }

  const recurring = recurringFrequencyByCycle[input.billingCycle];
  const payload = {
    reason: `${planLabels[input.plan]} - ${input.businessName}`,
    status: input.status,
    auto_recurring: {
      frequency: recurring.frequency,
      frequency_type: recurring.frequencyType,
      transaction_amount: config.price,
      currency_id: config.currencyId,
    },
  } satisfies Record<string, unknown>;

  const response = await fetch(`https://api.mercadopago.com/preapproval/${input.preapprovalId}`, {
    method: 'PUT',
    headers: {
      Authorization: `Bearer ${config.accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
  });

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(humanizeMercadoPagoApiError(errorText));
  }

  return response.json() as Promise<{
    id: string;
    status?: string | null;
    external_reference?: string | null;
    reason?: string | null;
    back_url?: string | null;
    init_point?: string | null;
    sandbox_init_point?: string | null;
    date_created?: string | null;
    last_modified?: string | null;
    next_payment_date?: string | null;
    payer_email?: string | null;
    auto_recurring?: {
      frequency?: number | null;
      frequency_type?: string | null;
      transaction_amount?: number | null;
      currency_id?: string | null;
      start_date?: string | null;
      end_date?: string | null;
    } | null;
  }>;
}

export async function cancelMercadoPagoRecurringSubscription(input: {
  preapprovalId: string;
  plan: AccountPlan;
  billingCycle: BillingCycle;
  countryCode: string;
  businessName: string;
}) {
  return updateMercadoPagoRecurringSubscription({
    ...input,
    status: 'cancelled',
  });
}

export async function reactivateMercadoPagoRecurringSubscription(input: {
  preapprovalId: string;
  plan: AccountPlan;
  billingCycle: BillingCycle;
  countryCode: string;
  businessName: string;
}) {
  return updateMercadoPagoRecurringSubscription({
    ...input,
    status: 'authorized',
  });
}

export async function fetchMercadoPagoPayment(paymentId: string) {
  const runtimeConfig = await resolveMercadoPagoRuntimeConfig();
  if (!runtimeConfig.accessToken) {
    return null;
  }

  const response = await fetch(`https://api.mercadopago.com/v1/payments/${paymentId}`, {
    headers: {
      Authorization: `Bearer ${runtimeConfig.accessToken}`,
    },
  });

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(humanizeMercadoPagoApiError(errorText));
  }

  return response.json() as Promise<{
    id: number;
    status: string;
    status_detail?: string | null;
    operation_type?: string | null;
    payment_method_id?: string | null;
    payment_type_id?: string | null;
    issuer_id?: string | number | null;
    installments?: number | null;
    transaction_amount?: number | null;
    currency_id?: string | null;
    description?: string | null;
    external_reference?: string | null;
    date_created?: string | null;
    date_approved?: string | null;
    date_last_updated?: string | null;
    live_mode?: boolean;
    metadata?: Record<string, unknown> | null;
    order?: Record<string, unknown> | null;
    merchant_account_id?: string | null;
    collector_id?: number | string | null;
    payer?: {
      id?: string | number | null;
      email?: string | null;
      type?: string | null;
      identification?: {
        type?: string | null;
        number?: string | null;
      } | null;
    } | null;
  }>;
}

export async function fetchMercadoPagoPreference(preferenceId: string) {
  const runtimeConfig = await resolveMercadoPagoRuntimeConfig();
  if (!runtimeConfig.accessToken) {
    return null;
  }

  const response = await fetch(`https://api.mercadopago.com/checkout/preferences/${preferenceId}`, {
    headers: {
      Authorization: `Bearer ${runtimeConfig.accessToken}`,
    },
  });

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(humanizeMercadoPagoApiError(errorText));
  }

  return response.json() as Promise<{
    id: string;
    collector_id?: string | number | null;
    client_id?: string | number | null;
    external_reference?: string | null;
    init_point?: string | null;
    sandbox_init_point?: string | null;
    back_urls?: Record<string, string> | null;
    auto_return?: string | null;
    notification_url?: string | null;
    date_created?: string | null;
    last_updated?: string | null;
    expires?: boolean | null;
    expiration_date_from?: string | null;
    expiration_date_to?: string | null;
    purpose?: string | null;
    binary_mode?: boolean | null;
    marketplace?: string | null;
    marketplace_fee?: number | null;
    statement_descriptor?: string | null;
    items?: Array<{
      id?: string | null;
      title?: string | null;
      quantity?: number | null;
      unit_price?: number | null;
      currency_id?: string | null;
    }> | null;
    payment_methods?: Record<string, unknown> | null;
    metadata?: Record<string, unknown> | null;
    payer?: {
      email?: string | null;
      name?: string | null;
      surname?: string | null;
    } | null;
  }>;
}

export function sanitizeMercadoPagoPayment(payment: Awaited<ReturnType<typeof fetchMercadoPagoPayment>>) {
  if (!payment) {
    return null;
  }

  return {
    id: payment.id,
    status: payment.status,
    status_detail: payment.status_detail ?? null,
    operation_type: payment.operation_type ?? null,
    payment_method_id: payment.payment_method_id ?? null,
    payment_type_id: payment.payment_type_id ?? null,
    issuer_id: payment.issuer_id ?? null,
    installments: payment.installments ?? null,
    transaction_amount: payment.transaction_amount ?? null,
    currency_id: payment.currency_id ?? null,
    description: payment.description ?? null,
    external_reference: payment.external_reference ?? null,
    date_created: payment.date_created ?? null,
    date_approved: payment.date_approved ?? null,
    date_last_updated: payment.date_last_updated ?? null,
    live_mode: payment.live_mode ?? null,
    metadata: payment.metadata ?? null,
    order: payment.order ?? null,
    merchant_account_id: payment.merchant_account_id ?? null,
    collector_id: payment.collector_id ?? null,
    payer: payment.payer
      ? {
          id: payment.payer.id ?? null,
          emailMasked: maskEmail(payment.payer.email),
          type: payment.payer.type ?? null,
          identification: payment.payer.identification
            ? {
                type: payment.payer.identification.type ?? null,
                numberMasked: maskIdentification(payment.payer.identification.number),
              }
            : null,
        }
      : null,
  };
}

export async function fetchMercadoPagoPreapproval(preapprovalId: string) {
  const runtimeConfig = await resolveMercadoPagoRuntimeConfig();
  if (!runtimeConfig.accessToken) {
    return null;
  }

  const response = await fetch(`https://api.mercadopago.com/preapproval/${preapprovalId}`, {
    headers: {
      Authorization: `Bearer ${runtimeConfig.accessToken}`,
    },
  });

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(humanizeMercadoPagoApiError(errorText));
  }

  return response.json() as Promise<{
    id: string;
    status?: string | null;
    external_reference?: string | null;
    reason?: string | null;
    back_url?: string | null;
    init_point?: string | null;
    sandbox_init_point?: string | null;
    date_created?: string | null;
    last_modified?: string | null;
    next_payment_date?: string | null;
    payer_email?: string | null;
    auto_recurring?: {
      frequency?: number | null;
      frequency_type?: string | null;
      transaction_amount?: number | null;
      currency_id?: string | null;
      start_date?: string | null;
      end_date?: string | null;
    } | null;
  }>;
}

export async function fetchMercadoPagoAuthorizedPayment(authorizedPaymentId: string) {
  const runtimeConfig = await resolveMercadoPagoRuntimeConfig();
  if (!runtimeConfig.accessToken) {
    return null;
  }

  const response = await fetch(`https://api.mercadopago.com/authorized_payments/${authorizedPaymentId}`, {
    headers: {
      Authorization: `Bearer ${runtimeConfig.accessToken}`,
    },
  });

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(humanizeMercadoPagoApiError(errorText));
  }

  return response.json() as Promise<{
    id: string | number;
    status?: string | null;
    status_detail?: string | null;
    external_reference?: string | null;
    preapproval_id?: string | null;
    reason?: string | null;
    date_created?: string | null;
    date_last_updated?: string | null;
    transaction_amount?: number | null;
    currency_id?: string | null;
  }>;
}

export function sanitizeMercadoPagoPreference(preference: Awaited<ReturnType<typeof fetchMercadoPagoPreference>>) {
  if (!preference) {
    return null;
  }

  return {
    id: preference.id,
    collector_id: preference.collector_id ?? null,
    client_id: preference.client_id ?? null,
    external_reference: preference.external_reference ?? null,
    init_point: preference.init_point ?? null,
    sandbox_init_point: preference.sandbox_init_point ?? null,
    back_urls: preference.back_urls ?? null,
    auto_return: preference.auto_return ?? null,
    notification_url: preference.notification_url ?? null,
    date_created: preference.date_created ?? null,
    last_updated: preference.last_updated ?? null,
    expires: preference.expires ?? null,
    expiration_date_from: preference.expiration_date_from ?? null,
    expiration_date_to: preference.expiration_date_to ?? null,
    purpose: preference.purpose ?? null,
    binary_mode: preference.binary_mode ?? null,
    marketplace: preference.marketplace ?? null,
    marketplace_fee: preference.marketplace_fee ?? null,
    statement_descriptor: preference.statement_descriptor ?? null,
    items: preference.items ?? null,
    payment_methods: preference.payment_methods ?? null,
    metadata: preference.metadata ?? null,
    payer: preference.payer
      ? {
          emailMasked: maskEmail(preference.payer.email),
          name: preference.payer.name ?? null,
          surname: preference.payer.surname ?? null,
        }
      : null,
  };
}

export function sanitizeMercadoPagoPreapproval(preapproval: Awaited<ReturnType<typeof fetchMercadoPagoPreapproval>>) {
  if (!preapproval) {
    return null;
  }

  return {
    id: preapproval.id,
    status: preapproval.status ?? null,
    external_reference: preapproval.external_reference ?? null,
    reason: preapproval.reason ?? null,
    back_url: preapproval.back_url ?? null,
    init_point: preapproval.init_point ?? null,
    sandbox_init_point: preapproval.sandbox_init_point ?? null,
    date_created: preapproval.date_created ?? null,
    last_modified: preapproval.last_modified ?? null,
    next_payment_date: preapproval.next_payment_date ?? null,
    payer_email_masked: maskEmail(preapproval.payer_email),
    auto_recurring: preapproval.auto_recurring ?? null,
  };
}

export function sanitizeMercadoPagoAuthorizedPayment(authorizedPayment: Awaited<ReturnType<typeof fetchMercadoPagoAuthorizedPayment>>) {
  if (!authorizedPayment) {
    return null;
  }

  return {
    id: authorizedPayment.id,
    status: authorizedPayment.status ?? null,
    status_detail: authorizedPayment.status_detail ?? null,
    external_reference: authorizedPayment.external_reference ?? null,
    preapproval_id: authorizedPayment.preapproval_id ?? null,
    reason: authorizedPayment.reason ?? null,
    date_created: authorizedPayment.date_created ?? null,
    date_last_updated: authorizedPayment.date_last_updated ?? null,
    transaction_amount: authorizedPayment.transaction_amount ?? null,
    currency_id: authorizedPayment.currency_id ?? null,
  };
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

export function mapMercadoPagoPreapprovalStatus(status?: string | null) {
  switch ((status ?? '').toLowerCase()) {
    case 'authorized':
      return 'ACTIVE' as const;
    case 'paused':
      return 'SUSPENDED' as const;
    case 'cancelled':
      return 'CANCELLED' as const;
    case 'rejected':
      return 'PAYMENT_FAILED' as const;
    case 'pending':
    default:
      return 'PENDING_PAYMENT' as const;
  }
}

export function mapMercadoPagoAuthorizedPaymentStatus(status?: string | null) {
  switch ((status ?? '').toLowerCase()) {
    case 'authorized':
    case 'approved':
      return 'ACTIVE' as const;
    case 'cancelled':
      return 'CANCELLED' as const;
    case 'rejected':
      return 'PAYMENT_FAILED' as const;
    case 'pending':
    default:
      return 'PENDING_PAYMENT' as const;
  }
}

export function paidPlanIdMatchesAccountPlan(planId: 'professional_monthly' | 'multi_branch_monthly', plan: AccountPlan) {
  return planIdToAccountPlan(planId) === plan;
}

export function resolveMercadoPagoCheckoutUrl(preference: { init_point?: string | null; sandbox_init_point?: string | null }) {
  return preference.init_point ?? preference.sandbox_init_point ?? null;
}

export function summarizeMercadoPagoPreference(preference: { id: string; init_point?: string; sandbox_init_point?: string }, checkoutUrl: string | null) {
  return {
    preferenceId: preference.id,
    createdAt: 'date_created' in preference ? (preference as { date_created?: string }).date_created ?? null : null,
    collectorId: 'collector_id' in preference ? (preference as { collector_id?: string | number }).collector_id ?? null : null,
    hasSandboxInitPoint: Boolean(preference.sandbox_init_point),
    hasInitPoint: Boolean(preference.init_point),
    finalCheckoutUrl: checkoutUrl,
  };
}

export function summarizeMercadoPagoPreapproval(preapproval: {
  id: string;
  init_point?: string | null;
  sandbox_init_point?: string | null;
  status?: string | null;
  collector_id?: string | number | null;
  application_id?: string | number | null;
}, checkoutUrl: string | null) {
  return {
    preapprovalId: preapproval.id,
    collectorId: preapproval.collector_id ?? null,
    applicationId: preapproval.application_id ?? null,
    status: preapproval.status ?? null,
    hasSandboxInitPoint: Boolean(preapproval.sandbox_init_point),
    hasInitPoint: Boolean(preapproval.init_point),
    finalCheckoutUrl: checkoutUrl,
  };
}

export async function fetchMercadoPagoCurrentUser() {
  const runtimeConfig = await resolveMercadoPagoRuntimeConfig();
  if (!runtimeConfig.accessToken) {
    return null;
  }

  const response = await fetch('https://api.mercadopago.com/users/me', {
    headers: {
      Authorization: `Bearer ${runtimeConfig.accessToken}`,
    },
  });

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(humanizeMercadoPagoApiError(errorText));
  }

  return response.json() as Promise<{ id: number | string; nickname?: string | null; email?: string | null; country_id?: string | null; site_id?: string | null }>;
}

export function summarizeMercadoPagoUser(user: { id: number | string; nickname?: string | null; email?: string | null; country_id?: string | null; site_id?: string | null }) {
  return {
    userId: String(user.id),
    nickname: user.nickname ?? null,
    emailMasked: maskEmail(user.email),
    countryId: user.country_id ?? null,
    siteId: user.site_id ?? null,
  };
}