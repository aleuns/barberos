import { type AccountPlan } from '@barberos/shared';
import { prisma } from '../lib/prisma';
import { systemSettingsService } from './system-settings.service';
import { createRebillPlan, updateRebillPlan } from './rebill-api.service';
import { resolveRebillRuntimeConfig } from './rebill-config.service';
import { listPlanCatalog } from './plan-catalog.service';

export const rebillSupportedCurrencies = ['ARS', 'BRL', 'CLP', 'COP', 'MXN', 'PEN'] as const;
export type RebillSupportedCurrency = (typeof rebillSupportedCurrencies)[number];
export type RebillBillingCycle = 'monthly' | 'annual';
export type RebillSyncStatus = 'NOT_SYNCED' | 'SYNCED' | 'ERROR';

export type RebillPlanCurrencyConfig = {
  currency: RebillSupportedCurrency;
  amount: number;
  enabled: boolean;
  isDefault: boolean;
};

export type RebillPlanCycleConfig = {
  enabled: boolean;
  remotePlanIdSandbox: string | null;
  remotePlanIdProduction: string | null;
  syncStatus: RebillSyncStatus;
  lastSyncedAt: string | null;
  lastError: string | null;
  currencies: RebillPlanCurrencyConfig[];
};

export type RebillPlanConfig = {
  monthly: RebillPlanCycleConfig;
  annual: RebillPlanCycleConfig;
};

type CommercialPlanView = {
  code: AccountPlan;
  currency: string;
  monthlyAmount: number;
  annualAmount: number;
  name: string;
  description: string | null;
  active: boolean;
  id: string | null;
};

const category = 'payments.rebill.plans';

function buildCycleDefaults(amount: number, currency: string): RebillPlanCycleConfig {
  return {
    enabled: false,
    remotePlanIdSandbox: null,
    remotePlanIdProduction: null,
    syncStatus: 'NOT_SYNCED',
    lastSyncedAt: null,
    lastError: null,
    currencies: rebillSupportedCurrencies.map((supportedCurrency) => ({
      currency: supportedCurrency,
      amount: supportedCurrency === currency ? amount : 0,
      enabled: supportedCurrency === currency,
      isDefault: supportedCurrency === currency,
    })),
  };
}

function defaultConfig(plan: CommercialPlanView): RebillPlanConfig {
  const normalizedCurrency = rebillSupportedCurrencies.includes(plan.currency as RebillSupportedCurrency)
    ? plan.currency as RebillSupportedCurrency
    : 'ARS';

  return {
    monthly: buildCycleDefaults(plan.monthlyAmount, normalizedCurrency),
    annual: buildCycleDefaults(plan.annualAmount, normalizedCurrency),
  };
}

function normalizeCurrencyEntry(value: unknown): RebillPlanCurrencyConfig | null {
  if (!value || typeof value !== 'object') {
    return null;
  }

  const entry = value as Record<string, unknown>;
  const currency = typeof entry.currency === 'string' ? entry.currency.toUpperCase() : '';
  if (!rebillSupportedCurrencies.includes(currency as RebillSupportedCurrency)) {
    return null;
  }

  return {
    currency: currency as RebillSupportedCurrency,
    amount: typeof entry.amount === 'number' && Number.isFinite(entry.amount) ? entry.amount : 0,
    enabled: entry.enabled === true,
    isDefault: entry.isDefault === true,
  };
}

function normalizeCycle(value: unknown, fallback: RebillPlanCycleConfig): RebillPlanCycleConfig {
  if (!value || typeof value !== 'object') {
    return fallback;
  }

  const entry = value as Record<string, unknown>;
  const currencies = Array.isArray(entry.currencies)
    ? entry.currencies.map((item) => normalizeCurrencyEntry(item)).filter(Boolean) as RebillPlanCurrencyConfig[]
    : fallback.currencies;
  const currencyMap = new Map(currencies.map((item) => [item.currency, item]));
  const mergedCurrencies = rebillSupportedCurrencies.map((currency) => currencyMap.get(currency) ?? fallback.currencies.find((item) => item.currency === currency) ?? {
    currency,
    amount: 0,
    enabled: false,
    isDefault: false,
  });

  return {
    enabled: entry.enabled === true,
    remotePlanIdSandbox: typeof entry.remotePlanIdSandbox === 'string' && entry.remotePlanIdSandbox.trim() ? entry.remotePlanIdSandbox.trim() : null,
    remotePlanIdProduction: typeof entry.remotePlanIdProduction === 'string' && entry.remotePlanIdProduction.trim() ? entry.remotePlanIdProduction.trim() : null,
    syncStatus: entry.syncStatus === 'SYNCED' || entry.syncStatus === 'ERROR' ? entry.syncStatus : 'NOT_SYNCED',
    lastSyncedAt: typeof entry.lastSyncedAt === 'string' ? entry.lastSyncedAt : null,
    lastError: typeof entry.lastError === 'string' ? entry.lastError : null,
    currencies: mergedCurrencies,
  };
}

function validateCycleConfig(cycle: RebillPlanCycleConfig, label: string) {
  if (!cycle.enabled) {
    return;
  }

  const activeCurrencies = cycle.currencies.filter((entry) => entry.enabled);
  if (activeCurrencies.length === 0) {
    throw new Error(`Rebill ${label}: activá al menos una moneda.`);
  }

  const defaultEntry = activeCurrencies.find((entry) => entry.isDefault) ?? null;
  if (!defaultEntry) {
    throw new Error(`Rebill ${label}: marcá una moneda por defecto entre las activas.`);
  }

  if (!defaultEntry.enabled) {
    throw new Error(`Rebill ${label}: la moneda por defecto debe estar activa.`);
  }

  if (activeCurrencies.some((entry) => entry.amount <= 0)) {
    throw new Error(`Rebill ${label}: cada moneda activa debe tener un importe mayor a cero.`);
  }
}

export function validateRebillPlanConfig(config: RebillPlanConfig) {
  validateCycleConfig(config.monthly, 'mensual');
  validateCycleConfig(config.annual, 'anual');
}

export async function getRebillPlanConfig(plan: CommercialPlanView) {
  const key = `rebill.plan.${plan.code}`;
  const stored = await systemSettingsService.getSetting(key);
  const fallback = defaultConfig(plan);
  const raw = stored?.metadataJson && typeof stored.metadataJson === 'object'
    ? stored.metadataJson as Record<string, unknown>
    : null;

  return {
    monthly: normalizeCycle(raw?.monthly, fallback.monthly),
    annual: normalizeCycle(raw?.annual, fallback.annual),
  } satisfies RebillPlanConfig;
}

export async function listRebillPlanConfigs() {
  const plans = await listPlanCatalog(prisma, { activeOnly: false, includeHistory: false });
  const entries = await Promise.all(plans.map(async (plan) => [plan.code, await getRebillPlanConfig(plan)] as const));
  return Object.fromEntries(entries) as Record<AccountPlan, RebillPlanConfig>;
}

export async function setRebillPlanConfig(input: {
  code: AccountPlan;
  config: RebillPlanConfig;
  updatedByUserId?: string | null;
}) {
  validateRebillPlanConfig(input.config);
  await systemSettingsService.setSetting({
    key: `rebill.plan.${input.code}`,
    value: 'v1',
    category,
    metadataJson: input.config as unknown as Record<string, unknown>,
    updatedByUserId: input.updatedByUserId ?? null,
  });

  const plans = await listPlanCatalog(prisma, { activeOnly: false, includeHistory: false });
  const plan = plans.find((item) => item.code === input.code);
  if (!plan) {
    throw new Error('No encontramos el plan a actualizar para Rebill.');
  }

  return getRebillPlanConfig(plan);
}

export async function attachRebillPlanConfig(input: CommercialPlanView) {
  return {
    ...input,
    rebill: await getRebillPlanConfig(input),
  };
}

export async function syncRebillPlan(input: {
  code: AccountPlan;
  billingCycle: RebillBillingCycle;
  updatedByUserId?: string | null;
}) {
  const runtimeConfig = await resolveRebillRuntimeConfig();
  if (!runtimeConfig.operational) {
    throw new Error('Rebill no está operativo. Revisá la configuración del proveedor antes de sincronizar planes.');
  }

  if (runtimeConfig.environment === 'production' && !runtimeConfig.allowPlanSync) {
    throw new Error('La sincronización de planes Rebill en producción está bloqueada. Activá ALLOW_REBILL_PLAN_SYNC para continuar.');
  }

  const plans = await listPlanCatalog(prisma, { activeOnly: false, includeHistory: false });
  const plan = plans.find((item) => item.code === input.code);
  if (!plan) {
    throw new Error('No encontramos el plan comercial a sincronizar.');
  }

  const config = await getRebillPlanConfig(plan);
  const cycleConfig = config[input.billingCycle];
  validateCycleConfig(cycleConfig, input.billingCycle === 'monthly' ? 'mensual' : 'anual');

  const prices = cycleConfig.currencies
    .filter((entry) => entry.enabled)
    .map((entry) => ({
      amount: entry.amount,
      currency: entry.currency,
      isDefault: entry.isDefault,
    }));

  const remotePlanId = runtimeConfig.environment === 'production'
    ? cycleConfig.remotePlanIdProduction
    : cycleConfig.remotePlanIdSandbox;

  const payload = {
    name: input.billingCycle === 'annual' ? `${plan.name} anual` : `${plan.name} mensual`,
    description: plan.description,
    active: plan.active,
    prices,
    metadata: {
      localPlanCode: plan.code,
      localPlanCatalogId: plan.id,
      billingCycle: input.billingCycle,
      source: 'barberos.platform_saas',
    },
  };

  const remotePlan = remotePlanId
    ? await updateRebillPlan({
        planId: remotePlanId,
        ...payload,
      })
    : await createRebillPlan({
        billingCycle: input.billingCycle,
        ...payload,
      });

  const nextCycleConfig: RebillPlanCycleConfig = {
    ...cycleConfig,
    remotePlanIdSandbox: runtimeConfig.environment === 'sandbox' ? remotePlan.id : cycleConfig.remotePlanIdSandbox,
    remotePlanIdProduction: runtimeConfig.environment === 'production' ? remotePlan.id : cycleConfig.remotePlanIdProduction,
    syncStatus: 'SYNCED',
    lastSyncedAt: new Date().toISOString(),
    lastError: null,
  };

  const nextConfig: RebillPlanConfig = {
    ...config,
    [input.billingCycle]: nextCycleConfig,
  };

  await setRebillPlanConfig({
    code: input.code,
    config: nextConfig,
    updatedByUserId: input.updatedByUserId ?? null,
  });

  return {
    environment: runtimeConfig.environment,
    billingCycle: input.billingCycle,
    remotePlanId: remotePlan.id,
    config: nextConfig,
  };
}