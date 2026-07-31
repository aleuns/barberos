export * from './public-sites';
import { PUBLIC_MARKETING_SITE_IDS, resolvePublicMarketingSiteById, type PublicMarketingSiteId } from './public-sites';
import { z } from 'zod';

export * from './service-presets';

export * from './notifications';

const optionalNullableString = z.string().optional().nullable();

function normalizeToken(value: string) {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase();
}

export const DEFAULT_BUSINESS_TIME_ZONE = 'America/Argentina/Buenos_Aires';

function isValidTimeZone(timeZone: string | null | undefined) {
  if (!timeZone) {
    return false;
  }

  try {
    new Intl.DateTimeFormat('en-US', { timeZone }).format(new Date());
    return true;
  } catch {
    return false;
  }
}

function resolveLocalDateTimeParts(date: Date, timeZone?: string) {
  if (!timeZone) {
    return {
      year: String(date.getFullYear()),
      month: String(date.getMonth() + 1).padStart(2, '0'),
      day: String(date.getDate()).padStart(2, '0'),
      hour: String(date.getHours()).padStart(2, '0'),
      minute: String(date.getMinutes()).padStart(2, '0'),
      second: String(date.getSeconds()).padStart(2, '0'),
    };
  }

  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  });

  const parts = formatter.formatToParts(date);
  const getPart = (type: Intl.DateTimeFormatPartTypes) => parts.find((part) => part.type === type)?.value ?? '';

  return {
    year: getPart('year'),
    month: getPart('month'),
    day: getPart('day'),
    hour: getPart('hour'),
    minute: getPart('minute'),
    second: getPart('second'),
  };
}

export function getLocalDateString(value: Date | string | number = new Date(), timeZone?: string) {
  const date = value instanceof Date ? value : new Date(value);
  const parts = resolveLocalDateTimeParts(date, timeZone);
  return `${parts.year}-${parts.month}-${parts.day}`;
}

export function getLocalTimeMinutes(value: Date | string | number = new Date(), timeZone?: string) {
  const date = value instanceof Date ? value : new Date(value);
  const parts = resolveLocalDateTimeParts(date, timeZone);
  return Number(parts.hour) * 60 + Number(parts.minute);
}

export function getBusinessNowForNaiveTimestamp(value: Date | string | number = new Date(), timeZone = DEFAULT_BUSINESS_TIME_ZONE) {
  const date = value instanceof Date ? value : new Date(value);
  const parts = resolveLocalDateTimeParts(date, timeZone);
  return new Date(Date.UTC(
    Number(parts.year),
    Number(parts.month) - 1,
    Number(parts.day),
    Number(parts.hour),
    Number(parts.minute),
    Number(parts.second),
    0,
  ));
}

export function formatLocalDateInputValue(value: Date | string | number) {
  return getLocalDateString(value);
}

export function formatLocalDateInputValueForTimezone(value: Date | string | number, timeZone = DEFAULT_BUSINESS_TIME_ZONE) {
  return getLocalDateString(value, timeZone);
}

export function formatUtcDateInputValue(value: Date | string | number) {
  const date = value instanceof Date ? value : new Date(value);
  const year = date.getUTCFullYear();
  const month = String(date.getUTCMonth() + 1).padStart(2, '0');
  const day = String(date.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function formatUtcTimeInputValue(value: Date | string | number) {
  const date = value instanceof Date ? value : new Date(value);
  const hours = String(date.getUTCHours()).padStart(2, '0');
  const minutes = String(date.getUTCMinutes()).padStart(2, '0');
  return `${hours}:${minutes}`;
}

export function formatLocalTimeInputValueForTimezone(value: Date | string | number, timeZone = DEFAULT_BUSINESS_TIME_ZONE) {
  const date = value instanceof Date ? value : new Date(value);
  const parts = resolveLocalDateTimeParts(date, timeZone);
  return `${parts.hour}:${parts.minute}`;
}

export function formatNaiveDateInputValue(value: Date | string | number) {
  return formatUtcDateInputValue(value);
}

export function formatNaiveTimeInputValue(value: Date | string | number) {
  return formatUtcTimeInputValue(value);
}

export function buildNaiveDateStartValue(date: string) {
  return new Date(`${date}T00:00:00.000Z`);
}

function buildUtcDateFromLocalParts(date: string, time: string, timeZone: string) {
  const [year, month, day] = date.split('-').map(Number);
  const [hour, minute] = time.split(':').map(Number);
  const utcGuess = Date.UTC(year, month - 1, day, hour, minute, 0, 0);
  const guessDate = new Date(utcGuess);
  const localParts = resolveLocalDateTimeParts(guessDate, timeZone);
  const asUtcForLocalParts = Date.UTC(
    Number(localParts.year),
    Number(localParts.month) - 1,
    Number(localParts.day),
    Number(localParts.hour),
    Number(localParts.minute),
    Number(localParts.second),
    0,
  );
  const offsetMs = asUtcForLocalParts - utcGuess;
  return new Date(utcGuess - offsetMs);
}

export function buildUtcDateTimeValue(date: string, time: string, timeZone = DEFAULT_BUSINESS_TIME_ZONE) {
  return buildUtcDateFromLocalParts(date, time, timeZone).toISOString();
}

export function buildUtcDateTime(date: string, time: string, timeZone = DEFAULT_BUSINESS_TIME_ZONE) {
  return buildUtcDateFromLocalParts(date, time, timeZone);
}

export function resolveBookingTimezone(
  account?: { timeZone?: string | null; timezone?: string | null; countryCode?: string | null } | null,
  barberia?: { timeZone?: string | null; timezone?: string | null; countryCode?: string | null; pais?: string | null } | null,
  sucursal?: { timeZone?: string | null; timezone?: string | null; countryCode?: string | null } | null,
  landingConfig?: { timeZone?: string | null; timezone?: string | null } | null,
): string {
  const explicitCandidates = [
    sucursal?.timeZone,
    sucursal?.timezone,
    landingConfig?.timeZone,
    landingConfig?.timezone,
    barberia?.timeZone,
    barberia?.timezone,
    account?.timeZone,
    account?.timezone,
  ];

  for (const candidate of explicitCandidates) {
    if (isValidTimeZone(candidate)) {
      return candidate as string;
    }
  }

  const normalizedCountry = (sucursal?.countryCode ?? barberia?.countryCode ?? account?.countryCode ?? '').trim().toUpperCase();
  if (normalizedCountry === 'AR') {
    return DEFAULT_BUSINESS_TIME_ZONE;
  }

  if ((barberia?.pais ?? '').trim().toLowerCase() === 'argentina') {
    return DEFAULT_BUSINESS_TIME_ZONE;
  }

  return DEFAULT_BUSINESS_TIME_ZONE;
}

const customerEmailSchema = z.string().trim().email();

export function normalizeCustomerEmail(value: string | null | undefined) {
  const normalized = (value ?? '').trim().toLowerCase();
  if (!normalized) {
    return null;
  }

  return customerEmailSchema.safeParse(normalized).success ? normalized : null;
}

export function normalizeReferralCode(value: string) {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');
}

export function normalizeSpecialtySlug(value: string | null | undefined) {
  const trimmed = (value ?? '').trim();

  if (!trimmed || /^https?:\/\//i.test(trimmed) || /[/?#&=]/.test(trimmed)) {
    return '';
  }

  return trimmed
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export function normalizeBenefitCode(value: string) {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toUpperCase()
    .replace(/\s+/g, '')
    .replace(/[^A-Z0-9_-]/g, '');
}

export function normalizeMarketingCampaignCode(value: string) {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toUpperCase()
    .replace(/\s+/g, '')
    .replace(/[^A-Z0-9_-]/g, '');
}

export function resolveRegisterPlanParam(value?: string | null): z.infer<typeof accountPlanSchema> | null {
  if (!value) {
    return null;
  }

  const normalized = normalizeToken(value).replace(/\s+/g, '_');

  switch (normalized) {
    case 'inicial':
    case 'initial':
    case 'initial_plan':
      return 'INITIAL';
    case 'pro':
    case 'professional':
    case 'professional_monthly':
    case 'professional_annual':
      return 'PROFESSIONAL';
    case 'multi':
    case 'multi_branch':
    case 'multi_branch_monthly':
    case 'multi_branch_annual':
      return 'MULTI_BRANCH';
    default:
      return null;
  }
}

export function buildRegisterPlanParam(plan: z.infer<typeof accountPlanSchema>) {
  switch (plan) {
    case 'INITIAL':
      return 'inicial';
    case 'PROFESSIONAL':
      return 'pro';
    case 'MULTI_BRANCH':
      return 'multi';
    default:
      return 'pro';
  }
}

export function buildRegisterPath(options: {
  plan: z.infer<typeof accountPlanSchema>;
  step?: 'specialty' | 'account';
  referralCode?: string | null;
  benefitCode?: string | null;
  campaignCode?: string | null;
  areaSlug?: string | null;
  specialtySlug?: string | null;
  acquisitionSiteId?: PublicMarketingSiteId | null;
  prospectId?: string | null;
  utmSource?: string | null;
  utmMedium?: string | null;
  utmCampaign?: string | null;
  utmContent?: string | null;
  utmTerm?: string | null;
  fbclid?: string | null;
}) {
  const params = new URLSearchParams();
  params.set('plan', buildRegisterPlanParam(options.plan));

  const referralCode = normalizeReferralCode(options.referralCode ?? '');
  if (referralCode) {
    params.set('ref', referralCode);
  }

  const benefitCode = normalizeBenefitCode(options.benefitCode ?? '');
  if (benefitCode) {
    params.set('code', benefitCode);
  }

  const campaignCode = normalizeMarketingCampaignCode(options.campaignCode ?? '');
  if (campaignCode) {
    params.set('campaign', campaignCode);
  }

  const areaSlug = normalizeSpecialtySlug(options.areaSlug);
  if (areaSlug) {
    params.set('area', areaSlug);
  }

  const specialtySlug = normalizeSpecialtySlug(options.specialtySlug);
  if (specialtySlug) {
    params.set('specialty', specialtySlug);
  }

  const acquisitionSiteId = resolvePublicMarketingSiteById(options.acquisitionSiteId)?.id;
  if (acquisitionSiteId) {
    params.set('site', acquisitionSiteId);
  }

  const prospectId = options.prospectId?.trim();
  if (prospectId) {
    params.set('prospect', prospectId);
  }

  const utmSource = options.utmSource?.trim();
  if (utmSource) {
    params.set('utm_source', utmSource);
  }

  const utmMedium = options.utmMedium?.trim();
  if (utmMedium) {
    params.set('utm_medium', utmMedium);
  }

  const utmCampaign = options.utmCampaign?.trim();
  if (utmCampaign) {
    params.set('utm_campaign', utmCampaign);
  }

  const utmContent = options.utmContent?.trim();
  if (utmContent) {
    params.set('utm_content', utmContent);
  }

  const utmTerm = options.utmTerm?.trim();
  if (utmTerm) {
    params.set('utm_term', utmTerm);
  }

  const fbclid = options.fbclid?.trim();
  if (fbclid) {
    params.set('fbclid', fbclid);
  }

  return `/register${options.step === 'specialty' ? '/specialty' : ''}?${params.toString()}`;
}

function normalizeMarketingLandingPath(value?: string | null) {
  const trimmed = value?.trim();

  if (!trimmed) {
    return '/';
  }

  let pathname = trimmed;

  if (/^https?:\/\//i.test(trimmed)) {
    try {
      pathname = new URL(trimmed).pathname;
    } catch {
      pathname = trimmed;
    }
  }

  pathname = pathname.split('?')[0]?.split('#')[0]?.trim() || '/';

  if (!pathname.startsWith('/')) {
    pathname = `/${pathname}`;
  }

  if (pathname === '/register' || pathname === '/registro') {
    return '/';
  }

  return pathname.replace(/\/+$/, '') || '/';
}

export function buildMarketingLandingPath(options: {
  landingPath?: string | null;
  benefitCode?: string | null;
  campaignCode?: string | null;
  prospectId?: string | null;
  utmSource?: string | null;
  utmMedium?: string | null;
  utmCampaign?: string | null;
  utmContent?: string | null;
  utmTerm?: string | null;
  fbclid?: string | null;
}) {
  const params = new URLSearchParams();

  const benefitCode = normalizeBenefitCode(options.benefitCode ?? '');
  if (benefitCode) {
    params.set('code', benefitCode);
  }

  const campaignCode = normalizeMarketingCampaignCode(options.campaignCode ?? '');
  if (campaignCode) {
    params.set('campaign', campaignCode);
  }

  const prospectId = options.prospectId?.trim();
  if (prospectId) {
    params.set('prospect', prospectId);
  }

  const utmSource = options.utmSource?.trim();
  if (utmSource) {
    params.set('utm_source', utmSource);
  }

  const utmMedium = options.utmMedium?.trim();
  if (utmMedium) {
    params.set('utm_medium', utmMedium);
  }

  const utmCampaign = options.utmCampaign?.trim();
  if (utmCampaign) {
    params.set('utm_campaign', utmCampaign);
  }

  const utmContent = options.utmContent?.trim();
  if (utmContent) {
    params.set('utm_content', utmContent);
  }

  const utmTerm = options.utmTerm?.trim();
  if (utmTerm) {
    params.set('utm_term', utmTerm);
  }

  const fbclid = options.fbclid?.trim();
  if (fbclid) {
    params.set('fbclid', fbclid);
  }

  const pathname = normalizeMarketingLandingPath(options.landingPath);
  const query = params.toString();
  return query ? `${pathname}?${query}` : pathname;
}

export function buildReferralInvitationPath(referralCode?: string | null) {
  const normalizedCode = normalizeReferralCode(referralCode ?? '');
  if (!normalizedCode) {
    return '/';
  }

  const params = new URLSearchParams({ ref: normalizedCode });
  return `/?${params.toString()}`;
}

export function buildReferralPlanSelectionPath(referralCode?: string | null) {
  return `${buildReferralInvitationPath(referralCode)}#planes`;
}

export function resolveRegisterEntry(search: string | URLSearchParams) {
  const params = typeof search === 'string'
    ? new URLSearchParams(search.startsWith('?') ? search.slice(1) : search)
    : search;
  const referralCode = normalizeReferralCode(params.get('ref') ?? '');
  const benefitCode = normalizeBenefitCode(params.get('code') ?? params.get('promo') ?? '');
  const campaignCode = normalizeMarketingCampaignCode(params.get('campaign') ?? params.get('utm_campaign') ?? '');
  const areaSlug = normalizeSpecialtySlug(params.get('area'));
  const specialtySlug = normalizeSpecialtySlug(params.get('specialty'));
  const acquisitionSiteId = resolvePublicMarketingSiteById(params.get('site'))?.id ?? null;
  const prospectId = params.get('prospect')?.trim() ?? '';
  const plan = resolveRegisterPlanParam(params.get('plan'));
  const utmSource = params.get('utm_source')?.trim() ?? '';
  const utmMedium = params.get('utm_medium')?.trim() ?? '';
  const utmCampaign = params.get('utm_campaign')?.trim() ?? '';
  const utmContent = params.get('utm_content')?.trim() ?? '';
  const utmTerm = params.get('utm_term')?.trim() ?? '';
  const fbclid = params.get('fbclid')?.trim() ?? '';

  return {
    plan,
    referralCode,
    benefitCode,
    campaignCode,
    areaSlug,
    specialtySlug,
    acquisitionSiteId,
    prospectId,
    utmSource,
    utmMedium,
    utmCampaign,
    utmContent,
    utmTerm,
    fbclid,
    redirectTo: null,
  };
}

type MetaPixelPrimitive = string | number | boolean;
type MetaPixelParamValue = MetaPixelPrimitive | MetaPixelPrimitive[];
type MetaPixelParams = Record<string, MetaPixelParamValue>;
type MetaPixelTrackOptions = {
  eventId?: string;
  custom?: boolean;
  debug?: boolean;
  dedupeKey?: string;
};
type MetaPixelPageViewOptions = {
  path?: string;
  search?: string;
  debug?: boolean;
  eventId?: string;
};
type MetaPixelInitOptions = {
  debug?: boolean;
};
type MetaPixelFunction = ((...args: unknown[]) => void) & {
  callMethod?: (...args: unknown[]) => void;
  loaded?: boolean;
  push?: (...args: unknown[]) => number;
  queue?: unknown[][];
  version?: string;
};

declare global {
  interface Window {
    fbq?: MetaPixelFunction;
    _fbq?: MetaPixelFunction;
    __barberosMetaPixelState?: {
      initializedPixelIds: Set<string>;
      seenEventKeys: Set<string>;
      lastPageViewKey: string | null;
    };
  }
}

const metaPixelScriptUrl = 'https://connect.facebook.net/en_US/fbevents.js';
const metaPixelStandardEvents = new Set(['PageView', 'ViewContent', 'Lead', 'CompleteRegistration', 'StartTrial']);

function getMetaPixelState() {
  if (typeof window === 'undefined') {
    return null;
  }

  if (!window.__barberosMetaPixelState) {
    window.__barberosMetaPixelState = {
      initializedPixelIds: new Set<string>(),
      seenEventKeys: new Set<string>(),
      lastPageViewKey: null,
    };
  }

  return window.__barberosMetaPixelState;
}

function logMetaPixel(debug: boolean | undefined, message: string, details?: Record<string, unknown>) {
  if (!debug || typeof console === 'undefined') {
    return;
  }

  console.info('[meta-pixel]', message, details ?? {});
}

function getMetaPixelFunction() {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return null;
  }

  if (window.fbq) {
    return window.fbq;
  }

  const fbq: MetaPixelFunction = (...args: unknown[]) => {
    if (typeof fbq.callMethod === 'function') {
      fbq.callMethod(...args);
      return;
    }

    fbq.queue?.push(args);
  };

  fbq.queue = [];
  fbq.loaded = true;
  fbq.version = '2.0';
  fbq.push = (...args: unknown[]) => fbq.queue?.push(args) ?? 0;

  window.fbq = fbq;
  if (!window._fbq) {
    window._fbq = fbq;
  }

  return fbq;
}

function sanitizeMetaPixelParams(params?: Record<string, unknown>) {
  const sanitized: MetaPixelParams = {};

  if (!params) {
    return sanitized;
  }

  for (const [key, value] of Object.entries(params)) {
    if (value === null || value === undefined) {
      continue;
    }

    if (typeof value === 'string') {
      const trimmed = value.trim();
      if (trimmed) {
        sanitized[key] = trimmed;
      }
      continue;
    }

    if (typeof value === 'number' || typeof value === 'boolean') {
      sanitized[key] = value;
      continue;
    }

    if (Array.isArray(value)) {
      const arrayValue = value
        .filter((entry): entry is MetaPixelPrimitive => (
          typeof entry === 'string'
          || typeof entry === 'number'
          || typeof entry === 'boolean'
        ))
        .map((entry) => (typeof entry === 'string' ? entry.trim() : entry))
        .filter((entry) => entry !== '');

      if (arrayValue.length > 0) {
        sanitized[key] = arrayValue;
      }
    }
  }

  return sanitized;
}

export function createMetaEventId(name: string) {
  const normalizedName = name.trim().toLowerCase().replace(/[^a-z0-9]+/g, '_') || 'event';
  const randomPart = typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID()
    : `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;

  return `${normalizedName}_${randomPart}`;
}

export function initMetaPixel(pixelId: string, options?: MetaPixelInitOptions) {
  const normalizedPixelId = pixelId.trim();
  if (!normalizedPixelId || typeof window === 'undefined' || typeof document === 'undefined') {
    return false;
  }

  const state = getMetaPixelState();
  const fbq = getMetaPixelFunction();
  if (!state || !fbq) {
    return false;
  }

  if (!document.querySelector('script[data-meta-pixel="true"]')) {
    const script = document.createElement('script');
    script.async = true;
    script.src = metaPixelScriptUrl;
    script.dataset.metaPixel = 'true';
    document.head.appendChild(script);
  }

  if (state.initializedPixelIds.has(normalizedPixelId)) {
    logMetaPixel(options?.debug, 'init skipped', { pixelId: normalizedPixelId });
    return true;
  }

  fbq('init', normalizedPixelId);
  state.initializedPixelIds.add(normalizedPixelId);
  logMetaPixel(options?.debug, 'initialized', { pixelId: normalizedPixelId });
  return true;
}

export function trackMetaEvent(name: string, params?: Record<string, unknown>, options?: MetaPixelTrackOptions) {
  if (typeof window === 'undefined') {
    return null;
  }

  const state = getMetaPixelState();
  const fbq = window.fbq ?? getMetaPixelFunction();
  if (!state || !fbq) {
    return null;
  }

  if (options?.dedupeKey && state.seenEventKeys.has(options.dedupeKey)) {
    logMetaPixel(options.debug, 'event skipped', { name, dedupeKey: options.dedupeKey });
    return null;
  }

  const eventId = options?.eventId ?? createMetaEventId(name);
  const sanitizedParams = sanitizeMetaPixelParams(params);
  const method = !options?.custom && metaPixelStandardEvents.has(name) ? 'track' : 'trackCustom';

  fbq(method, name, sanitizedParams, { eventID: eventId });

  if (options?.dedupeKey) {
    state.seenEventKeys.add(options.dedupeKey);
  }

  logMetaPixel(options?.debug, 'tracked', {
    name,
    eventId,
    method,
    keys: Object.keys(sanitizedParams),
  });

  return eventId;
}

export function trackMetaPageView(options?: MetaPixelPageViewOptions) {
  if (typeof window === 'undefined') {
    return null;
  }

  const state = getMetaPixelState();
  if (!state) {
    return null;
  }

  const path = options?.path ?? window.location.pathname;
  const search = options?.search ?? window.location.search;
  const pageKey = `${path}${search}`;

  if (state.lastPageViewKey === pageKey) {
    logMetaPixel(options?.debug, 'pageview skipped', { pageKey });
    return null;
  }

  state.lastPageViewKey = pageKey;

  return trackMetaEvent('PageView', {
    path,
    search: search || undefined,
  }, {
    debug: options?.debug,
    eventId: options?.eventId,
    dedupeKey: `pageview:${pageKey}`,
  });
}

export const DEFAULT_BILLING_COUNTRY = 'AR' as const;
export const DEFAULT_BILLING_CURRENCY = 'ARS' as const;

export const billingCountryCatalog = {
  AR: {
    label: 'Argentina',
    currency: 'ARS',
    defaultProvider: 'MERCADO_PAGO',
    availableProviders: ['MERCADO_PAGO', 'REBILL', 'MANUAL'],
    activeInWeb: true,
  },
  UY: {
    label: 'Uruguay',
    currency: 'UYU',
    defaultProvider: 'MERCADO_PAGO',
    availableProviders: ['MERCADO_PAGO', 'REBILL', 'MANUAL'],
    activeInWeb: false,
  },
  BR: {
    label: 'Brasil',
    currency: 'BRL',
    defaultProvider: 'REBILL',
    availableProviders: ['REBILL', 'MANUAL'],
    activeInWeb: false,
  },
  CL: {
    label: 'Chile',
    currency: 'CLP',
    defaultProvider: 'REBILL',
    availableProviders: ['MERCADO_PAGO', 'REBILL', 'MANUAL'],
    activeInWeb: false,
  },
  CO: {
    label: 'Colombia',
    currency: 'COP',
    defaultProvider: 'REBILL',
    availableProviders: ['REBILL', 'MANUAL'],
    activeInWeb: false,
  },
  MX: {
    label: 'México',
    currency: 'MXN',
    defaultProvider: 'REBILL',
    availableProviders: ['REBILL', 'MANUAL'],
    activeInWeb: false,
  },
  PE: {
    label: 'Perú',
    currency: 'PEN',
    defaultProvider: 'REBILL',
    availableProviders: ['REBILL', 'MANUAL'],
    activeInWeb: false,
  },
} as const;

export type BillingCountryCode = keyof typeof billingCountryCatalog;

export const defaultSaasPaymentProviderPolicy = {
  AR: billingCountryCatalog.AR.defaultProvider,
  UY: billingCountryCatalog.UY.defaultProvider,
  BR: billingCountryCatalog.BR.defaultProvider,
  CL: billingCountryCatalog.CL.defaultProvider,
  CO: billingCountryCatalog.CO.defaultProvider,
  MX: billingCountryCatalog.MX.defaultProvider,
  PE: billingCountryCatalog.PE.defaultProvider,
} as const;

export function getBillingCountryConfig(countryCode?: string | null) {
  if (!countryCode?.trim()) {
    return billingCountryCatalog[DEFAULT_BILLING_COUNTRY];
  }

  const normalized = normalizeCountryCode(countryCode);
  return billingCountryCatalog[normalized as BillingCountryCode] ?? null;
}

export function getBillingCurrencyForCountry(countryCode?: string | null) {
  return getBillingCountryConfig(countryCode)?.currency ?? DEFAULT_BILLING_CURRENCY;
}

export function getDefaultSaasPaymentProviderForCountry(countryCode?: string | null) {
  return getBillingCountryConfig(countryCode)?.defaultProvider ?? null;
}

export function isBillingCountryActiveInWeb(countryCode?: string | null) {
  return getBillingCountryConfig(countryCode)?.activeInWeb ?? false;
}

export function listBillingCountryOptions() {
  return (Object.entries(billingCountryCatalog) as Array<[BillingCountryCode, (typeof billingCountryCatalog)[BillingCountryCode]]>).map(([value, config]) => ({
    value,
    label: config.label,
    currency: config.currency,
    activeInWeb: config.activeInWeb,
  }));
}

const countryCodeAliases: Record<string, BillingCountryCode> = {
  ar: 'AR',
  argentina: 'AR',
  br: 'BR',
  brasil: 'BR',
  uy: 'UY',
  uruguay: 'UY',
  cl: 'CL',
  chile: 'CL',
  co: 'CO',
  colombia: 'CO',
  mx: 'MX',
  mexico: 'MX',
  méxico: 'MX',
  pe: 'PE',
  peru: 'PE',
  perú: 'PE',
};

export function normalizeCountryCode(input?: string | null): BillingCountryCode | string {
  if (!input) {
    return DEFAULT_BILLING_COUNTRY;
  }

  const trimmed = input.trim();
  const normalized = normalizeToken(trimmed).replace(/\s+/g, '');
  const aliased = countryCodeAliases[normalized];
  if (aliased) {
    return aliased;
  }

  return trimmed.toUpperCase();
}

export const userRoleSchema = z.enum(['OWNER', 'ADMIN', 'BARBERO', 'CAJERO', 'STOCK']);
export const platformRoleSchema = z.enum(['USER', 'SUPERADMIN']);
export const twoFactorMethodSchema = z.enum(['TOTP', 'EMAIL']);
export const appPermissionSchema = z.enum([
  'dashboard',
  'appointments',
  'barbers',
  'sales',
  'services',
  'inventory',
  'cash',
  'customers',
  'purchases',
  'suppliers',
  'reports',
  'settings',
]);
export const accountPlanSchema = z.enum(['INITIAL', 'PROFESSIONAL', 'MULTI_BRANCH']);
export const systemAccountRealPlanTargetSchema = z.enum(['INITIAL', 'LANDING30', 'PROFESSIONAL', 'MULTI', 'MULTI_BRANCH']);
export const accountFeatureSchema = z.enum(['ADVANCED_INVENTORY', 'PURCHASING', 'CUSTOM_BRANDING', 'PUBLIC_BOOKING', 'MULTI_BRANCH', 'ACCOUNT_LANDING', 'PROFESSIONAL_SERVICE_ASSIGNMENT', 'MULTI_BRANCH_LANDING']);
export const countryCodeSchema = z.string().trim().min(2).max(2).transform((value) => value.toUpperCase());
export const mercadoPagoCountrySchema = z.enum(['AR', 'UY', 'CL']);
export const subscriptionStatusSchema = z.enum(['TRIAL', 'PENDING_PAYMENT', 'PENDING_ACTIVATION', 'ACTIVE', 'PAUSED', 'PAST_DUE', 'GRACE_PERIOD', 'PAYMENT_FAILED', 'SUSPENDED', 'CANCELLED']);
export const paymentProviderSchema = z.enum(['MERCADO_PAGO', 'REBILL', 'MANUAL']);
export const paymentScopeSchema = z.enum(['PLATFORM_SAAS', 'ACCOUNT_CUSTOMER_PAYMENTS']);
export const accountPlanChangeStatusSchema = z.enum(['NONE', 'UPGRADE_PENDING', 'DOWNGRADE_SCHEDULED', 'PAUSE_SCHEDULED', 'CANCELLATION_SCHEDULED', 'CANCELLED', 'REACTIVATION_PENDING']);
export const billingCycleSchema = z.enum(['monthly']);
export const planPriceBillingCycleSchema = z.enum(['monthly', 'annual']);
export const systemAccountPlanChangeModeSchema = z.enum(['CHANGE_NOW', 'DOWNGRADE_AT_PERIOD_END', 'MANUAL_NO_CHARGE']);
export const paidPlanIdSchema = z.enum(['professional_monthly', 'multi_branch_monthly']);
export const INITIAL_TRIAL_DAYS = 60;
export const DEFAULT_REFERRAL_FREE_DAYS = 60;
export const referralPromotionTypeSchema = z.enum(['FREE_DAYS']);
export const accountAddonCodeSchema = z.enum(['EXTRA_BARBERS', 'EXTRA_BRANCHES', 'AI_RECEPTIONIST', 'PREMIUM_SUPPORT', 'CUSTOM_DOMAIN']);
export const accountAddonStatusSchema = z.enum(['ACTIVE', 'SCHEDULED', 'CANCELLED', 'EXPIRED']);
export const turnoEstadoSchema = z.enum(['PENDIENTE', 'CONFIRMADO', 'EN_ATENCION', 'ATENDIDO', 'CANCELADO', 'NO_ASISTIO', 'BLOQUEADO']);
export const atencionEstadoSchema = z.enum(['PENDIENTE', 'EN_ATENCION', 'ATENDIDO', 'CANCELADO', 'NO_ASISTIO']);
export const cobroEstadoSchema = z.enum(['PENDIENTE', 'COBRADO', 'NO_APLICA']);
export const ventaEstadoSchema = z.enum(['BORRADOR', 'CONFIRMADA', 'COBRADA', 'COBRADA_PARCIAL', 'ANULADA']);
export const itemTipoSchema = z.enum(['SERVICIO', 'PRODUCTO', 'AJUSTE', 'DESCUENTO']);
export const movimientoTipoSchema = z.enum(['INGRESO', 'EGRESO']);
export const movimientoCategoriaSchema = z.enum([
  'SERVICIO',
  'PRODUCTO',
  'SUELDO',
  'ALQUILER',
  'INSUMOS',
  'COMISION',
  'RETIRO',
  'COBRO_CLIENTE',
  'PAGO_PROVEEDOR',
  'AJUSTE',
  'OTRO',
]);
export const medioPagoSchema = z.enum([
  'EFECTIVO',
  'TRANSFERENCIA',
  'MERCADO_PAGO',
  'QR_MERCADO_PAGO',
  'CUENTA_DNI',
  'TARJETA_DEBITO',
  'TARJETA_CREDITO',
  'POS_EXTERNO',
  'CUENTA_CORRIENTE',
  'OTRO',
]);
export const movimientoEstadoSchema = z.enum(['CONFIRMADO', 'PENDIENTE', 'ANULADO']);
export const productoTipoInventarioSchema = z.enum(['RETAIL', 'CONSUMO_INTERNO', 'HERRAMIENTA_EQUIPO', 'SUMINISTRO']);
export const unidadMedidaSchema = z.enum(['UNIDAD', 'ML', 'LITRO', 'GRAMO', 'KG', 'PAQUETE', 'CAJA']);
export const movimientoInventarioTipoSchema = z.enum([
  'ENTRADA',
  'SALIDA',
  'AJUSTE_POSITIVO',
  'AJUSTE_NEGATIVO',
  'CONTEO_FISICO',
  'DEVOLUCION_CLIENTE',
  'DEVOLUCION_PROVEEDOR',
]);
export const movimientoInventarioOrigenSchema = z.enum(['COMPRA', 'VENTA', 'AJUSTE_MANUAL', 'CONTEO', 'MIGRACION_INICIAL', 'DEVOLUCION']);
export const compraEstadoSchema = z.enum(['BORRADOR', 'CONFIRMADA', 'ANULADA']);
export const movimientoCuentaClienteTipoSchema = z.enum(['VENTA_A_CREDITO', 'COBRO', 'AJUSTE_DEBE', 'AJUSTE_HABER', 'ANULACION']);
export const movimientoCuentaProveedorTipoSchema = z.enum(['COMPRA_A_CREDITO', 'PAGO', 'AJUSTE_DEBE', 'AJUSTE_HABER', 'ANULACION']);
export const conteoInventarioEstadoSchema = z.enum(['BORRADOR', 'CONFIRMADO', 'ANULADO']);

export const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(6),
});

export const twoFactorVerifySchema = z.object({
  challengeId: z.string().cuid(),
  code: z.string().trim().min(4).max(32),
  trustDevice: z.boolean().optional().default(false),
  deviceLabel: z.string().trim().max(80).optional().nullable(),
});

export const twoFactorTotpSetupConfirmSchema = z.object({
  challengeId: z.string().cuid(),
  code: z.string().trim().min(6).max(12),
});

export const revokeTrustedDeviceSchema = z.object({
  deviceId: z.string().cuid(),
});

const registerPlanAliases: Record<string, z.infer<typeof accountPlanSchema>> = {
  inicial: 'INITIAL',
  initial: 'INITIAL',
  pro: 'PROFESSIONAL',
  professional: 'PROFESSIONAL',
  professional_monthly: 'PROFESSIONAL',
  professional_annual: 'PROFESSIONAL',
  multi: 'MULTI_BRANCH',
  multi_branch: 'MULTI_BRANCH',
  multi_branch_monthly: 'MULTI_BRANCH',
  multi_branch_annual: 'MULTI_BRANCH',
  initial_plan: 'INITIAL',
};

const registerCountryAliases: Record<string, string> = {
  ...countryCodeAliases,
  mx: 'MX',
  mexico: 'MX',
  co: 'CO',
  colombia: 'CO',
  es: 'ES',
  espana: 'ES',
  us: 'US',
  estadosunidos: 'US',
  estados_unidos: 'US',
  unitedstates: 'US',
};

export const RESERVED_PUBLIC_SUBDOMAINS = [
  'www',
  'api',
  'app',
  'admin',
  'login',
  'checkout',
  'static',
  'cdn',
  'status',
  'docs',
  'help',
  'soporte',
  'dev',
  'test',
  'staging',
  'sandbox',
  'barberos',
  'landing',
] as const;

const reservedPublicSubdomainSet = new Set<string>(RESERVED_PUBLIC_SUBDOMAINS);
const landingSlugPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const reservedLandingSlugMessage = 'Ese nombre está reservado para la plataforma. Probá con el nombre de tu barbería.';
const invalidLandingSlugMessage = 'El slug solo puede tener letras minúsculas, números y guiones.';
const internalUploadPathPattern = /^\/uploads\/[a-zA-Z0-9/_-]+\.(jpg|jpeg|png|webp)$/i;

const optionalAssetReferenceSchema = z.string().trim().superRefine((value, context) => {
  if (!value) {
    return;
  }

  if (internalUploadPathPattern.test(value)) {
    return;
  }

  const parsed = z.string().url().safeParse(value);
  if (!parsed.success) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      message: 'Invalid url',
    });
  }
}).optional().or(z.literal('')).nullable();

export type LandingSlugValidationResult =
  | { ok: true; slug: string }
  | { ok: false; message: string };

function normalizeLandingSlugCandidate(slug: string) {
  return slug.trim().toLowerCase();
}

function normalizeHostname(hostname: string) {
  return hostname.trim().toLowerCase().replace(/:\d+$/, '');
}

function isLocalHostname(hostname: string) {
  return hostname === 'localhost' || hostname === '127.0.0.1';
}

export function isReservedPublicSubdomain(slug: string) {
  const normalized = normalizeLandingSlugCandidate(slug);
  return normalized.length > 0 && reservedPublicSubdomainSet.has(normalized);
}

export function validateLandingSlug(slug: string): LandingSlugValidationResult {
  const normalized = normalizeLandingSlugCandidate(slug);

  if (!normalized) {
    return { ok: false, message: 'El slug es obligatorio.' };
  }

  if (normalized.length < 3 || normalized.length > 50) {
    return { ok: false, message: 'El slug debe tener entre 3 y 50 caracteres.' };
  }

  if (!landingSlugPattern.test(normalized)) {
    return { ok: false, message: invalidLandingSlugMessage };
  }

  if (isReservedPublicSubdomain(normalized)) {
    return { ok: false, message: reservedLandingSlugMessage };
  }

  return { ok: true, slug: normalized };
}

export function resolveLandingSlugFromHost(hostname: string, options?: { baseDomain?: string }) {
  const normalizedHost = normalizeHostname(hostname);
  const baseDomain = normalizeHostname(options?.baseDomain ?? 'turnogestor.com');

  if (!normalizedHost || isLocalHostname(normalizedHost) || normalizedHost === baseDomain) {
    return null;
  }

  const suffix = `.${baseDomain}`;
  if (!normalizedHost.endsWith(suffix)) {
    return null;
  }

  const candidate = normalizedHost.slice(0, -suffix.length);
  if (!candidate || candidate.includes('.')) {
    return null;
  }

  const validation = validateLandingSlug(candidate);
  return validation.ok ? validation.slug : null;
}

export function buildPublicLandingUrl(slug: string, options?: {
  baseDomain?: string;
  localOrigin?: string | null;
  useSubdomain?: boolean;
  pathPrefix?: string;
}) {
  const validation = validateLandingSlug(slug);
  if (!validation.ok) {
    return null;
  }

  if (options?.useSubdomain) {
    const baseDomain = normalizeHostname(options.baseDomain ?? 'turnogestor.com');
    return `https://${validation.slug}.${baseDomain}`;
  }

  const pathPrefix = `/${(options?.pathPrefix ?? 'landing').replace(/^\/+|\/+$/g, '')}`;
  const localOrigin = options?.localOrigin?.trim().replace(/\/+$/, '') || null;
  return localOrigin ? `${localOrigin}${pathPrefix}/${validation.slug}` : `${pathPrefix}/${validation.slug}`;
}

const registerPlanSchema = z.string().trim().transform((value, context) => {
  const normalized = normalizeToken(value).replace(/\s+/g, '_');
  const mappedPlan = registerPlanAliases[normalized];

  if (mappedPlan) {
    return mappedPlan;
  }

  const upperValue = value.toUpperCase();
  const parsedAccountPlan = accountPlanSchema.safeParse(upperValue);
  if (parsedAccountPlan.success) {
    return parsedAccountPlan.data;
  }

  context.addIssue({
    code: z.ZodIssueCode.custom,
    message: 'El plan seleccionado no es válido.',
  });

  return z.NEVER;
});

const registerCountryCodeSchema = z.string().trim().transform((value, context) => {
  const normalized = normalizeToken(value).replace(/\s+/g, '');
  const aliasValue = registerCountryAliases[normalized];
  const candidate = aliasValue ?? normalizeCountryCode(value);

  if (candidate) {
    const parsedCountryCode = countryCodeSchema.safeParse(candidate);
    if (parsedCountryCode.success) {
      return parsedCountryCode.data;
    }
  }

  context.addIssue({
    code: z.ZodIssueCode.custom,
    message: 'El país seleccionado no es válido.',
  });

  return z.NEVER;
});

export const registerSchema = z.object({
  nombre: z.string().trim().min(2, 'Falta completar el nombre.'),
  apellido: z.string().trim().min(2, 'Falta completar el apellido.').optional().default('Owner'),
  email: z.string().email(),
  telefono: z.string().trim().refine(isValidWhatsappPhone, 'Ingresá un número de WhatsApp válido.'),
  businessName: z.string().trim().min(2, 'Falta completar el nombre comercial.'),
  countryCode: registerCountryCodeSchema.default(DEFAULT_BILLING_COUNTRY),
  plan: registerPlanSchema,
  password: z.string().min(6, 'La contraseña debe tener al menos 6 caracteres.'),
  referralCode: z.union([z.string(), z.undefined()]).transform((value) => {
    const normalized = normalizeReferralCode(value ?? '');
    return normalized.length > 0 ? normalized : undefined;
  }).optional(),
  benefitCode: z.union([z.string(), z.undefined()]).transform((value) => {
    const normalized = normalizeBenefitCode(value ?? '');
    return normalized.length > 0 ? normalized : undefined;
  }).optional(),
  campaignCode: z.union([z.string(), z.undefined()]).transform((value) => {
    const normalized = normalizeMarketingCampaignCode(value ?? '');
    return normalized.length > 0 ? normalized : undefined;
  }).optional(),
  specialtySlug: z.union([z.string(), z.undefined()]).transform((value) => {
    const normalized = normalizeSpecialtySlug(value);
    return normalized.length > 0 ? normalized : undefined;
  }).optional(),
  acquisitionSiteId: z.enum(PUBLIC_MARKETING_SITE_IDS).optional(),
  prospectId: z.string().trim().min(1).optional(),
  utmSource: z.string().trim().max(120).optional(),
  utmMedium: z.string().trim().max(120).optional(),
  utmCampaign: z.string().trim().max(120).optional(),
  utmContent: z.string().trim().max(120).optional(),
  utmTerm: z.string().trim().max(120).optional(),
});

export const productProfileQuickActionIdSchema = z.enum(['agenda', 'quick-sale']);

const productProfileTermSchema = z.object({
  singular: z.string().min(1),
  plural: z.string().min(1),
});

const productProfileLabelSchema = z.object({
  label: z.string().min(1),
});

const productProfileQuickActionLabelSchema = z.object({
  label: z.string().min(1),
  subtitle: z.string().min(1).optional(),
});

export const productProfileTerminologySchema = z.object({
  customer: productProfileTermSchema,
  professional: productProfileTermSchema,
  appointment: productProfileTermSchema,
  service: productProfileTermSchema,
  sale: productProfileTermSchema,
  cash: productProfileTermSchema,
  bookingRequest: productProfileTermSchema,
  agenda: productProfileLabelSchema,
});

export const productProfileNavigationSchema = z.object({
  primaryModules: z.array(appPermissionSchema),
  quickActions: z.array(productProfileQuickActionIdSchema),
  quickActionLabels: z.record(productProfileQuickActionIdSchema, productProfileQuickActionLabelSchema),
});

export const productProfileConfigurationSchema = z.object({
  terminology: productProfileTerminologySchema,
  navigation: productProfileNavigationSchema,
});

export const resolvedProductProfileSchema = z.object({
  specialty: z.object({
    id: z.string().min(1),
    slug: z.string().min(1),
    name: z.string().min(1),
    area: z.object({
      id: z.string().min(1),
      slug: z.string().min(1),
      name: z.string().min(1),
    }),
  }).nullable(),
  ...productProfileConfigurationSchema.shape,
});

const generalTerminology = {
  customer: { singular: 'Cliente', plural: 'Clientes' },
  professional: { singular: 'Profesional', plural: 'Profesionales' },
  appointment: { singular: 'Turno', plural: 'Turnos' },
  service: { singular: 'Servicio', plural: 'Servicios' },
  sale: { singular: 'Venta', plural: 'Ventas' },
  cash: { singular: 'Caja', plural: 'Caja' },
  bookingRequest: { singular: 'Solicitud de turno', plural: 'Solicitudes de turno' },
  agenda: { label: 'Agenda' },
} as const;

const consultationTerminology = {
  customer: { singular: 'Paciente', plural: 'Pacientes' },
  professional: { singular: 'Profesional', plural: 'Profesionales' },
  appointment: { singular: 'Consulta', plural: 'Consultas' },
  service: { singular: 'Prestación', plural: 'Prestaciones' },
  sale: { singular: 'Cobro', plural: 'Cobros' },
  cash: { singular: 'Caja', plural: 'Caja' },
  bookingRequest: { singular: 'Solicitud de consulta', plural: 'Solicitudes de consulta' },
  agenda: { label: 'Agenda' },
} as const;

const legalTerminology = {
  customer: { singular: 'Cliente', plural: 'Clientes' },
  professional: { singular: 'Profesional', plural: 'Profesionales' },
  appointment: { singular: 'Consulta', plural: 'Consultas' },
  service: { singular: 'Servicio', plural: 'Servicios' },
  sale: { singular: 'Honorario', plural: 'Honorarios' },
  cash: { singular: 'Cobros', plural: 'Cobros' },
  bookingRequest: { singular: 'Solicitud de consulta', plural: 'Solicitudes de consulta' },
  agenda: { label: 'Agenda' },
} as const;

const generalQuickActionLabels = {
  agenda: { label: 'Agenda', subtitle: 'Ver turnos del día' },
  'quick-sale': { label: 'Nueva venta', subtitle: 'Cobrar sin turno' },
} as const;

const consultationQuickActionLabels = {
  agenda: { label: 'Agenda', subtitle: 'Ver consultas del día' },
  'quick-sale': { label: 'Nuevo cobro', subtitle: 'Cobrar consulta' },
} as const;

const legalQuickActionLabels = {
  agenda: { label: 'Agenda', subtitle: 'Ver consultas del día' },
  'quick-sale': { label: 'Registrar honorario', subtitle: 'Cobrar consulta' },
} as const;

const generalPrimaryModules = [
  'dashboard',
  'appointments',
  'customers',
  'barbers',
  'services',
  'sales',
  'cash',
  'inventory',
  'reports',
] as const;

const consultationPrimaryModules = [
  'dashboard',
  'appointments',
  'customers',
  'barbers',
  'services',
  'sales',
  'reports',
] as const;

type ProductProfileConfigurationInput = {
  specialty?: {
    slug: string;
    area: {
      slug: string;
    };
  } | null;
};

export function resolveProductProfileConfiguration(
  input: ProductProfileConfigurationInput,
): ProductProfileConfiguration {
  const specialtySlug = input.specialty?.slug ?? null;
  const areaSlug = input.specialty?.area.slug ?? null;
  const isConsultationArea = areaSlug === 'salud'
    || areaSlug === 'salud-mental'
    || areaSlug === 'rehabilitacion';

  let terminology: ProductProfileTerminology = isConsultationArea
    ? consultationTerminology
    : areaSlug === 'legal'
      ? legalTerminology
      : generalTerminology;

  if (specialtySlug === 'barberia') {
    terminology = {
      ...generalTerminology,
      professional: { singular: 'Barbero', plural: 'Barberos' },
    };
  } else if (specialtySlug === 'veterinaria') {
    terminology = {
      ...consultationTerminology,
      customer: { singular: 'Mascota', plural: 'Mascotas' },
    };
  }

  return productProfileConfigurationSchema.parse({
    terminology,
    navigation: {
      primaryModules: isConsultationArea || areaSlug === 'legal'
        ? consultationPrimaryModules
        : generalPrimaryModules,
      quickActions: isConsultationArea || areaSlug === 'legal'
        ? ['agenda']
        : ['agenda', 'quick-sale'],
      quickActionLabels: areaSlug === 'legal'
        ? legalQuickActionLabels
        : isConsultationArea
          ? consultationQuickActionLabels
          : generalQuickActionLabels,
    },
  });
}

export type BrandKey = 'turnogestor' | 'turnosalon' | 'turnoconsulta';

export type BrandTheme = {
  brandKey: BrandKey;
  name: 'TurnoGestor' | 'TurnoSalón' | 'TurnoConsulta';
  primary: string;
  onPrimary: string;
  primarySoft: string;
  accent: string;
  secondaryAccent?: string;
  background: string;
  surface: string;
  text: string;
  muted: string;
  border: string;
};

export type BrandIdentity = {
  brandKey: BrandKey;
  name: 'TurnoGestor' | 'TurnoSalón' | 'TurnoConsulta';
  logoHorizontal: string;
  logoHorizontalLight: string;
  logoHorizontalDark: string;
  icon: string;
  favicon: string;
  splashLogo: string;
  primaryColor: string;
};

export type ProductProfileBrandInput = {
  specialty?: {
    slug?: string | null;
    area?: {
      slug?: string | null;
    } | null;
  } | null;
};

const brandThemeByKey: Record<BrandKey, BrandTheme> = {
  turnogestor: {
    brandKey: 'turnogestor',
    name: 'TurnoGestor',
    primary: '#073B46',
    onPrimary: '#FFFFFF',
    primarySoft: '#DCECEE',
    accent: '#D8B57A',
    secondaryAccent: '#D7DEE8',
    background: '#F6F7F9',
    surface: '#FFFFFF',
    text: '#102A32',
    muted: '#66777C',
    border: '#E3DDD1',
  },
  turnosalon: {
    brandKey: 'turnosalon',
    name: 'TurnoSalón',
    primary: '#0A5963',
    onPrimary: '#FFFFFF',
    primarySoft: '#DDF0EF',
    accent: '#D4AA73',
    secondaryAccent: '#D98A72',
    background: '#FAF3EA',
    surface: '#FFFFFF',
    text: '#102A32',
    muted: '#66777C',
    border: '#E8DED1',
  },
  turnoconsulta: {
    brandKey: 'turnoconsulta',
    name: 'TurnoConsulta',
    primary: '#5CA69D',
    onPrimary: '#102A32',
    primarySoft: '#E1F1EF',
    accent: '#0E4652',
    secondaryAccent: '#8CC7DE',
    background: '#F1F8F6',
    surface: '#FFFFFF',
    text: '#102A32',
    muted: '#66777C',
    border: '#D7E8E4',
  },
};

const brandIdentityByKey: Record<BrandKey, BrandIdentity> = {
  turnogestor: {
    brandKey: 'turnogestor',
    name: 'TurnoGestor',
    logoHorizontal: '/brand/turnogestor/logo-horizontal.png',
    logoHorizontalLight: '/brand/turnogestor/logo-horizontal-light.png',
    logoHorizontalDark: '/brand/turnogestor/logo-horizontal-dark.png',
    icon: '/brand/turnogestor/icon.png',
    favicon: '/brand/turnogestor/favicon.png',
    splashLogo: '/brand/turnogestor/splash-logo.png',
    primaryColor: brandThemeByKey.turnogestor.primary,
  },
  turnosalon: {
    brandKey: 'turnosalon',
    name: 'TurnoSalón',
    logoHorizontal: '/brand/turnosalon/logo-horizontal.png',
    logoHorizontalLight: '/brand/turnosalon/logo-horizontal-light.png',
    logoHorizontalDark: '/brand/turnosalon/logo-horizontal-dark.png',
    icon: '/brand/turnosalon/icon.png',
    favicon: '/brand/turnosalon/favicon.png',
    splashLogo: '/brand/turnosalon/splash-logo.png',
    primaryColor: brandThemeByKey.turnosalon.primary,
  },
  turnoconsulta: {
    brandKey: 'turnoconsulta',
    name: 'TurnoConsulta',
    logoHorizontal: '/brand/turnoconsulta/logo-horizontal.png',
    logoHorizontalLight: '/brand/turnoconsulta/logo-horizontal-light.png',
    logoHorizontalDark: '/brand/turnoconsulta/logo-horizontal-dark.png',
    icon: '/brand/turnoconsulta/icon.png',
    favicon: '/brand/turnoconsulta/favicon.png',
    splashLogo: '/brand/turnoconsulta/splash-logo.png',
    primaryColor: brandThemeByKey.turnoconsulta.primary,
  },
};

export function resolveBrandKeyForProductProfile(productProfile?: ProductProfileBrandInput | null): BrandKey {
  const specialtySlug = productProfile?.specialty?.slug?.trim().toLowerCase() ?? '';
  const areaSlug = productProfile?.specialty?.area?.slug?.trim().toLowerCase() ?? '';

  if (areaSlug === 'estetica-y-bienestar' || specialtySlug === 'barberia') {
    return 'turnosalon';
  }

  if (['salud', 'salud-mental', 'rehabilitacion', 'legal', 'veterinaria'].includes(areaSlug)) {
    return 'turnoconsulta';
  }

  return 'turnogestor';
}

export function resolveBrandTheme(productProfile?: ProductProfileBrandInput | null): BrandTheme {
  return brandThemeByKey[resolveBrandKeyForProductProfile(productProfile)];
}

export function resolveBrandForProductProfile(productProfile?: ProductProfileBrandInput | null): BrandIdentity {
  return brandIdentityByKey[resolveBrandKeyForProductProfile(productProfile)];
}

export function resolveBrandForMarketingSite(siteId?: string | null): BrandIdentity {
  if (siteId === 'salon') {
    return brandIdentityByKey.turnosalon;
  }

  if (siteId === 'consulta') {
    return brandIdentityByKey.turnoconsulta;
  }

  return brandIdentityByKey.turnogestor;
}

export function resolveBrandThemeForMarketingSite(siteId?: string | null): BrandTheme {
  if (siteId === 'salon') {
    return brandThemeByKey.turnosalon;
  }

  if (siteId === 'consulta') {
    return brandThemeByKey.turnoconsulta;
  }

  return brandThemeByKey.turnogestor;
}

export const createMercadoPagoSubscriptionSchema = z.object({
  accountId: z.string().min(1),
  planId: paidPlanIdSchema,
  billingCycle: billingCycleSchema,
  deviceSessionId: z.string().trim().min(6).max(256).optional(),
  country: z.string().trim().transform((value, context) => {
    const normalized = normalizeCountryCode(value);
    const parsedCountry = countryCodeSchema.safeParse(normalized);
    if (parsedCountry.success) {
      return parsedCountry.data;
    }

    context.addIssue({
      code: z.ZodIssueCode.custom,
      message: 'El país seleccionado no es válido.',
    });

    return z.NEVER;
  }),
});

export const createMercadoPagoPreferenceSchema = createMercadoPagoSubscriptionSchema;

export const changeAccountPlanSchema = z.object({
  accountId: z.string().min(1),
  targetPlan: accountPlanSchema,
  billingCycle: billingCycleSchema.default('monthly'),
  country: z.string().trim().transform((value, context) => {
    const normalized = normalizeCountryCode(value);
    const parsedCountry = countryCodeSchema.safeParse(normalized);
    if (parsedCountry.success) {
      return parsedCountry.data;
    }

    context.addIssue({
      code: z.ZodIssueCode.custom,
      message: 'El país seleccionado no es válido.',
    });

    return z.NEVER;
  }),
});

export function normalizeSystemAccountRealPlanTarget(targetPlan: z.infer<typeof systemAccountRealPlanTargetSchema>): z.infer<typeof accountPlanSchema> {
  switch (targetPlan) {
    case 'LANDING30':
      return 'PROFESSIONAL';
    case 'MULTI':
      return 'MULTI_BRANCH';
    default:
      return targetPlan;
  }
}

export const systemAccountRealPlanChangeSchema = z.object({
  targetPlan: systemAccountRealPlanTargetSchema.transform((value) => normalizeSystemAccountRealPlanTarget(value)),
  mode: systemAccountPlanChangeModeSchema,
  reason: z.string().trim().min(3).max(500),
  revokeActiveOverlay: z.boolean().default(false),
});

export const cancelAccountSubscriptionSchema = z.object({
  accountId: z.string().min(1),
  mode: z.enum(['now', 'period_end']).default('period_end').optional(),
});

export const reactivateAccountSubscriptionSchema = z.object({
  accountId: z.string().min(1),
});

export const createBarberiaSchema = z.object({
  nombre: z.string().min(2),
  razonSocial: z.string().optional(),
  cuit: z.string().optional(),
  telefono: z.string().trim().refine((value) => !value || isValidWhatsappPhone(value), 'Ingresá un número de WhatsApp válido.').optional(),
  email: z.string().email().optional().or(z.literal('')),
  direccion: z.string().optional(),
  ciudad: z.string().optional(),
  provincia: z.string().optional(),
  pais: z.string().min(2).default('Argentina'),
});

export const updateBarberiaSchema = createBarberiaSchema;

export const createSucursalSchema = z.object({
  nombre: z.string().min(2),
  telefono: z.string().trim().refine((value) => !value || isValidWhatsappPhone(value), 'Ingresá un número de WhatsApp válido.').optional(),
  direccion: z.string().optional(),
});

export const updateSucursalSchema = createSucursalSchema;

export const clienteSchema = z.object({
  nombre: z.string().min(2),
  apellido: z.string().min(2),
  telefono: z.string().trim().refine(isValidWhatsappPhone, 'Ingresá un número de WhatsApp válido.'),
  email: z.string().trim().email(),
  fechaNacimiento: optionalNullableString,
  observaciones: optionalNullableString,
  source: z.enum(['ADMIN', 'PUBLIC_LANDING', 'WHATSAPP', 'IMPORT']).optional().default('ADMIN'),
  acceptsTransactionalNotifications: z.boolean().optional().default(true),
  acceptsMarketingNotifications: z.boolean().optional().default(false),
  preferredChannel: z.enum(['WHATSAPP', 'EMAIL', 'SMS']).optional().nullable(),
});

export const barberoSchema = z.object({
  nombre: z.string().min(2),
  apellido: z.string().min(2),
  telefono: z.string().trim().refine(isValidWhatsappPhone, 'Ingresá un número de WhatsApp válido.'),
  email: z.string().email().optional().or(z.literal('')),
  accessEmail: z.string().email().optional().or(z.literal('')),
  createUserAccess: z.boolean().optional().default(false),
  sendActivationEmail: z.boolean().optional().default(false),
  fotoUrl: z.string().url().optional().or(z.literal('')).or(z.null()),
  fotoMimeType: z.enum(['image/jpeg', 'image/png', 'image/webp']).optional().nullable(),
  colorCalendario: z.string().default('#a95d2d'),
  porcentajeComision: z.number().min(0).max(100).default(0),
  activeForPublicBooking: z.boolean().default(true),
  acceptsPublicBookings: z.boolean().default(true),
  publicCanChoose: z.boolean().default(true),
  maxSimultaneousAppointments: z.number().int().positive().default(1),
  publicRole: optionalNullableString,
  bioShort: z.string().trim().max(240).optional().nullable(),
  observaciones: optionalNullableString,
});

export const servicioSchema = z.object({
  nombre: z.string().min(2),
  categoria: z.string().min(2),
  duracionMinutos: z.number().int().positive(),
  precio: z.number().int().nonnegative(),
  descripcion: optionalNullableString,
  isPublicVisible: z.boolean().default(true),
  isPublicBookable: z.boolean().default(true),
  bufferAfterMinutes: z.number().int().nonnegative().default(0),
  requiresApproval: z.boolean().default(false),
  showPricePublicly: z.boolean().default(true),
});

export const MAX_BANNER_PHRASE_LENGTH = 90;

export const publicBookingModeSchema = z.enum(['WHATSAPP', 'CALENDAR_REQUEST', 'CALENDAR_AUTO']);
export const appointmentOverlapPolicySchema = z.enum(['BLOCK', 'WARN', 'ALLOW']);
export const publicBookingBranchModeSchema = z.enum(['CHOOSE_BRANCH', 'DEFAULT_BRANCH', 'AUTO_BY_AVAILABILITY']);
export const publicBookingRequestStatusSchema = z.enum(['WAITING_WHATSAPP_CONFIRMATION', 'PENDING', 'APPROVED', 'REJECTED', 'CANCELLED', 'EXPIRED']);
export const publicBookingHoldStatusSchema = z.enum(['ACTIVE', 'CONFIRMED', 'EXPIRED', 'CANCELLED']);
export const publicBookingLeadStatusSchema = z.enum(['NEW', 'CONTACTED', 'CONVERTED', 'DISCARDED']);
export const publicBookingWhatsappDestinationSchema = z.enum(['BUSINESS', 'ASSISTED']);
export const clienteSourceSchema = z.enum(['ADMIN', 'PUBLIC_LANDING', 'WHATSAPP', 'IMPORT']);
export const preferredContactChannelSchema = z.enum(['WHATSAPP', 'EMAIL', 'SMS']);

const internationalPhonePattern = /^\+[1-9]\d{7,14}$/;

export function normalizeInternationalPhone(value: string | null | undefined) {
  const trimmed = (value ?? '').trim();
  if (!trimmed.startsWith('+')) {
    return null;
  }

  const normalized = `+${trimmed.slice(1).replace(/[\s\-()]+/g, '')}`;
  return internationalPhonePattern.test(normalized) ? normalized : null;
}

export function isValidInternationalPhone(value: string | null | undefined) {
  return Boolean(normalizeInternationalPhone(value));
}

function stripArgentinaDomesticMobilePrefix(digits: string) {
  for (const areaLength of [2, 3, 4]) {
    if (digits.length <= areaLength + 2) {
      continue;
    }

    if (digits.slice(areaLength, areaLength + 2) !== '15') {
      continue;
    }

    const candidate = `${digits.slice(0, areaLength)}${digits.slice(areaLength + 2)}`;
    if (candidate.length === 10) {
      return candidate;
    }
  }

  return digits;
}

export function normalizeArgentinaCustomerPhone(value: string | null | undefined) {
  const trimmed = (value ?? '').trim();
  if (!trimmed || /[a-z]/i.test(trimmed)) {
    return null;
  }

  const strict = normalizeInternationalPhone(trimmed);
  if (strict && !strict.startsWith('+54')) {
    return strict;
  }

  let digits = trimmed.replace(/\D+/g, '');
  if (!digits) {
    return null;
  }

  if (digits.startsWith('00')) {
    const fromInternationalPrefix = normalizeInternationalPhone(`+${digits.slice(2)}`);
    if (fromInternationalPrefix && !fromInternationalPrefix.startsWith('+54')) {
      return fromInternationalPrefix;
    }
    digits = digits.slice(2);
  }

  if (digits.startsWith('54')) {
    let localDigits = digits.slice(2);
    if (localDigits.startsWith('9')) {
      localDigits = localDigits.slice(1);
    }
    localDigits = stripArgentinaDomesticMobilePrefix(localDigits);
    return localDigits.length === 10 ? `+54${localDigits}` : null;
  }

  if (digits.startsWith('0')) {
    digits = digits.slice(1);
  }

  digits = stripArgentinaDomesticMobilePrefix(digits);
  return digits.length === 10 ? `+54${digits}` : null;
}

export function toWhatsappDigits(phoneE164: string | null | undefined) {
  const normalized = normalizeInternationalPhone(phoneE164);
  if (!normalized) {
    return null;
  }

  const digits = normalized.slice(1);
  if (digits.startsWith('54') && !digits.startsWith('549')) {
    return `549${digits.slice(2)}`;
  }

  return digits;
}

export function normalizeWhatsappPhone(value: string | null | undefined) {
  return toWhatsappDigits(value);
}

export function normalizeWhatsappContactPhone(value: string | null | undefined) {
  return normalizeInternationalPhone(value) ?? normalizeArgentinaCustomerPhone(value);
}

export function isValidWhatsappPhone(value: string | null | undefined) {
  return Boolean(normalizeWhatsappContactPhone(value));
}

type WhatsappBookingMessageParams = {
  customerName?: string | null;
  professionalName: string;
  serviceNames: string[];
  totalDurationMinutes: number;
  totalEstimatedPrice: number;
  branchName?: string | null;
  branchAddress?: string | null;
  branchPhone?: string | null;
  dateLabel?: string | null;
  timeLabel?: string | null;
  publicRef?: string | null;
};

type WhatsappBookingHandoffMessageParams = {
  businessName: string;
  branchName?: string | null;
  serviceNames: string[];
  professionalName?: string | null;
  dateLabel: string;
  timeLabel: string;
  publicRef: string;
};

export function buildWhatsappBookingMessage(params: WhatsappBookingMessageParams) {
  const lines = [
    'Hola, acabo de solicitar un turno desde la landing.',
    params.customerName?.trim() ? `Cliente: ${params.customerName.trim()}` : null,
    `Profesional: ${params.professionalName}`,
    `Servicios: ${params.serviceNames.join(', ')}`,
    `Duracion estimada: ${params.totalDurationMinutes} min`,
    `Total estimado: $${params.totalEstimatedPrice}`,
    params.branchName ? `Sucursal: ${params.branchName}` : null,
    params.branchAddress ? `Direccion: ${params.branchAddress}` : null,
    params.branchPhone ? `Telefono sucursal: ${params.branchPhone}` : null,
    params.dateLabel ? `Fecha: ${params.dateLabel}` : null,
    params.timeLabel ? `Horario: ${params.timeLabel}` : null,
    params.publicRef ? `Referencia: ${params.publicRef}` : null,
  ].filter((line): line is string => Boolean(line));

  return lines.join('\n');
}

export function buildWhatsappBookingHandoffMessage(params: WhatsappBookingHandoffMessageParams) {
  const lines = [
    'Hola, quiero confirmar esta solicitud de turno:',
    '',
    `Barbería: ${params.businessName}`,
    params.branchName ? `Sucursal: ${params.branchName}` : null,
    `Servicio: ${params.serviceNames.join(', ')}`,
    params.professionalName ? `Profesional: ${params.professionalName}` : null,
    `Día: ${params.dateLabel}`,
    `Hora: ${params.timeLabel}`,
    `Código: ${params.publicRef}`,
  ].filter((line): line is string => Boolean(line));

  return lines.join('\n');
}

export function buildWhatsappBookingUrl(phone: string, message: string) {
  const normalizedPhone = toWhatsappDigits(phone);
  if (!normalizedPhone) {
    return null;
  }

  return `https://wa.me/${normalizedPhone}?text=${encodeURIComponent(message)}`;
}

export const landingSlugSchema = z.string().trim().min(3).max(50).superRefine((value, context) => {
  const validation = validateLandingSlug(value);
  if (!validation.ok) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      message: validation.message,
    });
  }
}).transform((value) => normalizeLandingSlugCandidate(value));

export const landingGalleryItemSchema = z.object({
  imageUrl: optionalAssetReferenceSchema,
  title: z.string().trim().max(80).optional().nullable(),
  subtitle: z.string().trim().max(180).optional().nullable(),
});

export const conversationChannelSchema = z.enum([
  'WHATSAPP_CLOUD',
  'LANDING_ASSISTANT',
  'CUSTOMER_PORTAL',
  'CUSTOMER_APP',
  'EMAIL',
]);

export type ConversationChannel = z.infer<typeof conversationChannelSchema>;

export const conversationModeSchema = z.enum([
  'BOT_ACTIVE',
  'WAITING_USER',
  'HANDOFF_REQUESTED',
  'HUMAN_ACTIVE',
  'RESOLVED',
  'ERROR_RECOVERABLE',
]);

export type ConversationMode = z.infer<typeof conversationModeSchema>;

export const messageSenderTypeSchema = z.enum([
  'CUSTOMER',
  'BOT',
  'STAFF',
  'SYSTEM',
]);

export type MessageSenderType = z.infer<typeof messageSenderTypeSchema>;

export const landingAssistantVisualStateSchema = z.enum([
  'GREETING',
  'RESTING',
  'WAITING',
  'ALERT',
  'RESPONDING',
  'SCARED',
  'PROBLEM',
  'SUCCESS',
]);

export type LandingAssistantVisualState = z.infer<typeof landingAssistantVisualStateSchema>;

export const landingAssistantAssetMapSchema = z.object({
  GREETING: optionalTrimmedUrlSchema(),
  RESTING: optionalTrimmedUrlSchema(),
  WAITING: optionalTrimmedUrlSchema(),
  ALERT: optionalTrimmedUrlSchema(),
  RESPONDING: optionalTrimmedUrlSchema(),
  SCARED: optionalTrimmedUrlSchema(),
  PROBLEM: optionalTrimmedUrlSchema(),
  SUCCESS: optionalTrimmedUrlSchema(),
});

export const landingAssistantPlatformConfigSchema = z.object({
  assistantEnabledGlobally: z.boolean().default(false),
  assistantName: z.string().trim().max(80).default('Asistente del salón'),
  welcomeMessage: z.string().trim().max(500).default('Hola. Soy el asistente del salón. ¿En qué te puedo ayudar hoy?'),
  collapsedTooltip: z.string().trim().max(120).default('¿Necesitás ayuda?'),
  defaultPrimaryOptions: z.array(z.string().trim().min(1).max(80)).max(8).default([
    'Reservar turno',
    'Modificar reserva',
    'Cancelar reserva',
    'Hablar con el salón',
  ]),
  handoffEnabledByDefault: z.boolean().default(true),
  askPhoneBeforeHandoff: z.boolean().default(true),
  accentColor: z.string().trim().max(20).optional().nullable(),
  assets: landingAssistantAssetMapSchema.default({
    GREETING: null,
    RESTING: null,
    WAITING: null,
    ALERT: null,
    RESPONDING: null,
    SCARED: null,
    PROBLEM: null,
    SUCCESS: null,
  }),
});

export type LandingAssistantPlatformConfig = z.infer<typeof landingAssistantPlatformConfigSchema>;

export const landingAssistantPublicConfigSchema = z.object({
  enabled: z.boolean().default(false),
  assistantName: z.string().trim().max(80).default('Asistente del salón'),
  welcomeMessage: z.string().trim().max(500).default('Hola. Soy el asistente del salón. ¿En qué te puedo ayudar hoy?'),
  collapsedHelpText: z.string().trim().max(120).default('¿Necesitás ayuda?'),
  handoffEnabled: z.boolean().default(true),
  askPhoneBeforeHandoff: z.boolean().default(true),
  defaultPrimaryOptions: z.array(z.string().trim().min(1).max(80)).max(8).default([
    'Reservar turno',
    'Modificar reserva',
    'Cancelar reserva',
    'Hablar con el salón',
  ]),
  accentColor: z.string().trim().max(20).optional().nullable(),
  assets: landingAssistantAssetMapSchema.default({
    GREETING: null,
    RESTING: null,
    WAITING: null,
    ALERT: null,
    RESPONDING: null,
    SCARED: null,
    PROBLEM: null,
    SUCCESS: null,
  }),
});

export type LandingAssistantPublicConfig = z.infer<typeof landingAssistantPublicConfigSchema>;

function optionalTrimmedUrlSchema() {
  return z.union([z.string(), z.null(), z.undefined()]).transform((value, context) => {
    if (value == null) {
      return null;
    }

    const trimmed = value.trim();
    if (!trimmed) {
      return null;
    }

    if (trimmed.startsWith('/uploads/')) {
      return trimmed;
    }

    const normalized = /^[a-zA-Z][a-zA-Z\d+\-.]*:/.test(trimmed) ? trimmed : `https://${trimmed}`;

    const parsed = z.string().url().safeParse(normalized);
    if (!parsed.success) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Invalid url',
      });
      return z.NEVER;
    }

    return normalized;
  });
}

function optionalTrimmedEmailSchema() {
  return z.union([z.string(), z.null(), z.undefined()]).transform((value, context) => {
    if (value == null) {
      return null;
    }

    const trimmed = value.trim();
    if (!trimmed) {
      return null;
    }

    const parsed = z.string().email().safeParse(trimmed);
    if (!parsed.success) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Invalid email',
      });
      return z.NEVER;
    }

    return trimmed;
  });
}

export const landingConfigSchema = z.object({
  landingEnabled: z.boolean(),
  bookingEnabled: z.boolean().default(false),
  bookingMode: publicBookingModeSchema.default('WHATSAPP'),
  bookingConfirmationMode: z.enum(['CALENDAR_REQUEST', 'CALENDAR_AUTO']).default('CALENDAR_REQUEST'),
  bookingWhatsappDestination: publicBookingWhatsappDestinationSchema.default('BUSINESS'),
  bookingWhatsapp: z.string().trim().max(40).optional().nullable(),
  bookingWhatsappText: z.string().trim().max(500).optional().nullable(),
  whatsappAssistantEnabled: z.boolean().default(false),
  landingAssistantEnabled: z.boolean().default(false),
  showAboutSection: z.boolean().default(true),
  showPrices: z.boolean().default(true),
  showBarbers: z.boolean().default(true),
  showServices: z.boolean().default(true),
  showGallery: z.boolean().default(true),
  showAddress: z.boolean().default(true),
  showBookingButton: z.boolean().default(true),
  showWhatsappButton: z.boolean().default(true),
  landingSlug: landingSlugSchema,
  landingTitle: z.string().trim().max(120).optional().nullable(),
  landingSubtitle: z.string().trim().max(180).optional().nullable(),
  landingBannerImageUrl: optionalAssetReferenceSchema,
  landingBannerPhrase: z.string().trim().max(MAX_BANNER_PHRASE_LENGTH).optional().nullable(),
  landingAboutEyebrow: z.string().trim().max(80).optional().nullable(),
  landingAboutTitle: z.string().trim().max(160).optional().nullable(),
  landingAboutText: z.string().trim().max(2000).optional().nullable(),
  landingAboutMarca: z.string().trim().max(160).optional().nullable(),
  landingAboutEquipo: z.string().trim().max(160).optional().nullable(),
  landingAboutTurnos: z.string().trim().max(160).optional().nullable(),
  landingPrimaryColor: z.string().trim().max(20).optional().nullable(),
  landingWhatsapp: z.string().trim().max(40).optional().nullable(),
  landingInstagram: optionalTrimmedUrlSchema(),
  landingFacebook: optionalTrimmedUrlSchema(),
  landingTiktok: optionalTrimmedUrlSchema(),
  landingWebsite: optionalTrimmedUrlSchema(),
  landingEmail: optionalTrimmedEmailSchema(),
  landingPhone: z.string().trim().max(40).optional().nullable(),
  landingAddress: z.string().trim().max(160).optional().nullable(),
  landingCity: z.string().trim().max(80).optional().nullable(),
  landingProvince: z.string().trim().max(80).optional().nullable(),
  galleryItems: z.array(landingGalleryItemSchema).max(3).default([]),
}).superRefine((value, context) => {
  if (
    value.bookingEnabled
    && value.whatsappAssistantEnabled
    && value.bookingWhatsappDestination !== 'ASSISTED'
  ) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['bookingWhatsappDestination'],
      message: 'El asistente de WhatsApp requiere destino ASSISTED.',
    });
  }

  if (
    value.bookingEnabled
    && value.bookingMode === 'WHATSAPP'
    && value.bookingWhatsappDestination === 'BUSINESS'
    && !isValidInternationalPhone(value.bookingWhatsapp)
  ) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['bookingWhatsapp'],
      message: 'Ingresá un WhatsApp válido en formato internacional para usar reservas por WhatsApp.',
    });
  }

  if (
    value.bookingEnabled
    && value.bookingMode === 'WHATSAPP'
    && value.bookingWhatsappDestination === 'ASSISTED'
    && value.bookingConfirmationMode !== 'CALENDAR_REQUEST'
  ) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['bookingConfirmationMode'],
      message: 'WhatsApp asistido por BarberOS por ahora funciona con solicitud para aprobar.',
    });
  }
});

export const appointmentSettingsSchema = z.object({
  appointmentOverlapPolicy: appointmentOverlapPolicySchema.default('BLOCK'),
  appointmentGridIntervalMinutes: z.union([z.literal(15), z.literal(30)]).default(15),
  appointmentDefaultStatus: turnoEstadoSchema.default('PENDIENTE'),
  createDraftSaleFromAppointment: z.boolean().default(false),
});

export const publicBookingSettingsSchema = z.object({
  publicBookingHoldMinutes: z.number().int().min(5).max(30).default(10),
  publicBookingDefaultAppointmentStatus: turnoEstadoSchema.default('PENDIENTE'),
  publicBookingCreateDraftSale: z.boolean().default(false),
  publicBookingAllowChooseBranch: z.boolean().default(true),
  publicBookingAllowChooseBarber: z.boolean().default(true),
  publicBookingAllowAnyBarber: z.boolean().default(false),
  publicBookingBranchMode: publicBookingBranchModeSchema.default('CHOOSE_BRANCH'),
  defaultSucursalId: z.string().cuid().optional().nullable(),
  publicBookingRequirePhone: z.boolean().default(true),
  publicBookingRequireEmail: z.boolean().default(false),
  publicBookingRequireTransactionalConsent: z.boolean().default(true),
  publicBookingAskMarketingConsent: z.boolean().default(true),
});

const publicBookingSelectedServiceIdsSchema = z.preprocess((value) => {
  if (Array.isArray(value)) {
    return value
      .flatMap((entry) => (typeof entry === 'string' ? entry.split(',') : []))
      .map((entry) => entry.trim())
      .filter(Boolean);
  }

  if (typeof value === 'string') {
    return value.split(',').map((entry) => entry.trim()).filter(Boolean);
  }

  return value;
}, z.array(z.string().cuid()).min(1).optional());

function withPublicBookingServiceSelection<T extends z.ZodRawShape>(shape: T, options?: { required?: boolean }) {
  return z.object({
    ...shape,
    serviceId: z.string().cuid().optional(),
    serviceIds: publicBookingSelectedServiceIdsSchema,
  }).transform((value) => {
    const serviceIds = value.serviceIds && value.serviceIds.length > 0
      ? Array.from(new Set(value.serviceIds))
      : value.serviceId
        ? [value.serviceId]
        : [];

    return {
      ...value,
      serviceId: value.serviceId ?? serviceIds[0],
      serviceIds,
    };
  }).superRefine((value, context) => {
    if (options?.required !== false && (!value.serviceId || value.serviceIds.length === 0)) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Debes elegir al menos un servicio.',
        path: ['serviceId'],
      });
    }
  });
}

export const publicBookingAvailabilityQuerySchema = withPublicBookingServiceSelection({
  sucursalId: z.string().cuid().optional(),
  barberId: z.string().cuid().optional(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  anyBarber: z.union([z.literal('true'), z.literal('false'), z.boolean()]).optional().transform((value) => value === true || value === 'true'),
});

export const publicBookingHoldCreateSchema = withPublicBookingServiceSelection({
  sucursalId: z.string().cuid(),
  barberId: z.string().cuid().optional().nullable(),
  startsAt: z.string().datetime(),
  customerName: z.string().trim().min(2).optional().nullable(),
  customerPhone: z.string().trim().min(6).optional().nullable(),
  anyBarber: z.boolean().optional().default(false),
});

export const publicBookingConfirmationSchema = withPublicBookingServiceSelection({
  holdId: z.string().cuid(),
  customerName: z.string().trim().min(2),
  customerPhone: z.string().trim().min(1),
  customerEmail: z.string().trim().email().optional().or(z.literal('')).nullable(),
  acceptsTransactionalNotifications: z.boolean(),
  acceptsMarketingNotifications: z.boolean().optional().default(false),
  preferredChannel: preferredContactChannelSchema.optional().nullable(),
}, { required: false });

export const publicBookingRequestCreateSchema = withPublicBookingServiceSelection({
  sucursalId: z.string().cuid(),
  barberId: z.string().cuid().optional().nullable(),
  requestedStartsAt: z.string().datetime(),
  customerName: z.string().trim().min(2),
  customerPhone: z.string().trim().min(1),
  customerEmail: z.string().trim().email().optional().or(z.literal('')).nullable(),
  message: z.string().trim().max(500).optional().or(z.literal('')).nullable(),
  acceptsTransactionalNotifications: z.boolean(),
  acceptsMarketingNotifications: z.boolean().optional().default(false),
  preferredChannel: preferredContactChannelSchema.optional().nullable(),
  anyBarber: z.boolean().optional().default(false),
});

export const publicWhatsappLeadCreateSchema = z.object({
  serviceId: z.string().cuid().optional().nullable(),
  serviceIds: publicBookingSelectedServiceIdsSchema.nullable().optional(),
  sucursalId: z.string().cuid().optional().nullable(),
  barberId: z.string().cuid().optional().nullable(),
  requestedStartsAt: z.string().datetime().optional().nullable(),
  customerName: z.string().trim().min(2).optional().or(z.literal('')).nullable(),
  customerPhone: z.string().trim().min(6).optional().or(z.literal('')).nullable(),
  customerEmail: z.string().trim().email().optional().or(z.literal('')).nullable(),
  message: z.string().trim().min(2).max(1000),
}).transform((value) => ({
  ...value,
  serviceIds: value.serviceIds && value.serviceIds.length > 0
    ? Array.from(new Set(value.serviceIds))
    : value.serviceId
      ? [value.serviceId]
      : [],
}));

export const professionalServiceAssignmentSchema = z.object({
  professionalId: z.string().min(1),
  serviceIds: z.array(z.string().min(1)).default([]),
});

export const professionalAvailabilityRangeSchema = z.object({
  dayOfWeek: z.number().int().min(0).max(6),
  startTime: z.string().regex(/^\d{2}:\d{2}$/),
  endTime: z.string().regex(/^\d{2}:\d{2}$/),
});

export const professionalAvailabilityAssignmentSchema = z.object({
  professionalId: z.string().min(1),
  availability: z.array(professionalAvailabilityRangeSchema).default([]),
});

export const proveedorSchema = z.object({
  nombre: z.string().min(2),
  cuit: z.string().optional().or(z.literal('')),
  condicionIva: z.string().optional().or(z.literal('')),
  telefono: z.string().optional().or(z.literal('')),
  email: z.string().email().optional().or(z.literal('')),
  direccion: z.string().optional().or(z.literal('')),
  contacto: z.string().optional().or(z.literal('')),
  observaciones: optionalNullableString,
  activo: z.boolean().default(true),
});

const productoBaseSchema = z.object({
  nombre: z.string().min(2),
  marca: z.string().optional().or(z.literal('')),
  descripcion: z.string().optional().or(z.literal('')),
  categoria: z.string().min(2),
  tipoInventario: productoTipoInventarioSchema.default('RETAIL'),
  proveedorPrincipalId: z.string().cuid().optional().nullable(),
  codigoInterno: z.string().optional().or(z.literal('')),
  codigoBarras: z.string().optional().or(z.literal('')),
  unidadMedida: unidadMedidaSchema.default('UNIDAD'),
  precioCompra: z.number().int().nonnegative(),
  precioVenta: z.number().int().nonnegative(),
  stockInicial: z.number().int().nonnegative().default(0),
  stockMinimo: z.number().int().nonnegative(),
  stockMaximo: z.number().int().nonnegative().optional().nullable(),
  ubicacion: z.string().optional().or(z.literal('')),
  fechaVencimiento: z.string().optional().nullable(),
  activo: z.boolean().default(true),
  permiteVenta: z.boolean().default(true),
  controlaStock: z.boolean().default(true),
  esConsumoInterno: z.boolean().default(false),
  observaciones: optionalNullableString,
});

export const productoSchema = productoBaseSchema.superRefine((value, context) => {
  if (value.stockMaximo !== null && value.stockMaximo !== undefined && value.stockMaximo < value.stockMinimo) {
    context.addIssue({ code: z.ZodIssueCode.custom, path: ['stockMaximo'], message: 'El stock máximo no puede ser menor al stock mínimo' });
  }
  if (value.permiteVenta && value.precioVenta < 0) {
    context.addIssue({ code: z.ZodIssueCode.custom, path: ['precioVenta'], message: 'El precio de venta debe ser mayor o igual a cero' });
  }
});

export const productoPatchSchema = productoBaseSchema.partial().omit({ stockInicial: true });

const turnoBaseSchema = z.object({
  clienteId: z.string().cuid(),
  barberoId: z.string().cuid(),
  servicioId: z.string().cuid(),
  fecha: z.string().min(10),
  horaInicio: z.string().min(5),
  horaFin: z.string().min(5),
  estado: turnoEstadoSchema.default('PENDIENTE'),
  estadoAtencion: atencionEstadoSchema.default('PENDIENTE'),
  estadoCobro: cobroEstadoSchema.default('PENDIENTE'),
  precioEstimado: z.number().int().nonnegative().default(0),
  precioFinal: z.number().int().nonnegative().optional(),
  observaciones: optionalNullableString,
});

export const turnoSchema = turnoBaseSchema.refine((value) => value.horaFin > value.horaInicio, {
  message: 'La hora de fin debe ser mayor a la hora de inicio',
  path: ['horaFin'],
});

export const turnoPatchSchema = turnoBaseSchema.partial().refine(
  (value) => !value.horaInicio || !value.horaFin || value.horaFin > value.horaInicio,
  {
    message: 'La hora de fin debe ser mayor a la hora de inicio',
    path: ['horaFin'],
  },
);

export const movimientoCajaSchema = z.object({
  fecha: z.string().min(10),
  tipo: movimientoTipoSchema,
  categoria: movimientoCategoriaSchema,
  descripcion: z.string().min(2),
  clienteId: z.string().cuid().optional().nullable(),
  barberoId: z.string().cuid().optional().nullable(),
  servicioId: z.string().cuid().optional().nullable(),
  productoId: z.string().cuid().optional().nullable(),
  turnoId: z.string().cuid().optional().nullable(),
  ventaId: z.string().cuid().optional().nullable(),
  importe: z.number().int().positive(),
  medioPago: medioPagoSchema,
  estado: movimientoEstadoSchema.default('CONFIRMADO'),
  observaciones: optionalNullableString,
});

export const ajusteInventarioSchema = z.object({
  productoId: z.string().cuid(),
  cantidad: z.number().int().positive(),
  tipoMovimiento: z.enum(['AJUSTE_POSITIVO', 'AJUSTE_NEGATIVO']),
  observacion: z.string().min(3),
  costoUnitario: z.number().int().nonnegative().optional(),
});

export const ventaItemSchema = z.object({
  tipoItem: itemTipoSchema,
  servicioId: z.string().cuid().optional().nullable(),
  productoId: z.string().cuid().optional().nullable(),
  barberoId: z.string().cuid().optional().nullable(),
  descripcion: z.string().min(2),
  cantidad: z.number().int().positive(),
  precioUnitario: z.number().int(),
  descuento: z.number().int().nonnegative().default(0),
  subtotal: z.number().int(),
}).superRefine((value, context) => {
  if (value.tipoItem === 'SERVICIO' && !value.servicioId) {
    context.addIssue({ code: z.ZodIssueCode.custom, path: ['servicioId'], message: 'El servicio es obligatorio para items de servicio' });
  }
});

const ventaBaseSchema = z.object({
  clienteId: z.string().cuid().optional().nullable(),
  turnoId: z.string().cuid().optional().nullable(),
  barberoId: z.string().cuid().optional().nullable(),
  fecha: z.string().min(10),
  estado: ventaEstadoSchema.default('BORRADOR'),
  subtotal: z.number().int().nonnegative(),
  descuentoTotal: z.number().int().nonnegative().default(0),
  total: z.number().int().nonnegative(),
  saldoPendiente: z.number().int().nonnegative().default(0),
  observacion: optionalNullableString,
  items: z.array(ventaItemSchema).min(1),
});

export const ventaSchema = ventaBaseSchema.superRefine((value, context) => {
  if (value.total < 0) {
    context.addIssue({ code: z.ZodIssueCode.custom, path: ['total'], message: 'El total no puede ser negativo' });
  }
});

export const ventaManualSchema = ventaBaseSchema.extend({
  clienteId: z.string().cuid(),
}).superRefine((value, context) => {
  if (value.total < 0) {
    context.addIssue({ code: z.ZodIssueCode.custom, path: ['total'], message: 'El total no puede ser negativo' });
  }
});

export const ventaPatchSchema = ventaBaseSchema.partial();

export const cobroClienteSchema = z.object({
  fecha: z.string().min(10),
  medioPago: medioPagoSchema,
  monto: z.number().int().positive(),
  observacion: optionalNullableString,
});

export type MedioPago = z.infer<typeof medioPagoSchema>;

export const medioPagoLabels: Record<MedioPago, string> = {
  EFECTIVO: 'Efectivo',
  TRANSFERENCIA: 'Transferencia',
  MERCADO_PAGO: 'Mercado Pago',
  QR_MERCADO_PAGO: 'QR Mercado Pago',
  CUENTA_DNI: 'Cuenta DNI',
  TARJETA_DEBITO: 'Tarjeta de débito',
  TARJETA_CREDITO: 'Tarjeta de crédito',
  POS_EXTERNO: 'POS externo',
  CUENTA_CORRIENTE: 'Cuenta corriente',
  OTRO: 'Otro',
};

export const medioPagoUiOrder: MedioPago[] = [
  'EFECTIVO',
  'TRANSFERENCIA',
  'QR_MERCADO_PAGO',
  'MERCADO_PAGO',
  'CUENTA_DNI',
  'TARJETA_DEBITO',
  'TARJETA_CREDITO',
  'POS_EXTERNO',
  'CUENTA_CORRIENTE',
  'OTRO',
];

export function getMedioPagoLabel(medioPago: MedioPago | string | null | undefined) {
  if (!medioPago) {
    return 'Sin medio';
  }

  return medioPagoLabels[medioPago as MedioPago] ?? medioPago;
}

export function medioPagoImpactsCash(medioPago: MedioPago) {
  return medioPago !== 'CUENTA_CORRIENTE';
}

export const compraDetalleSchema = z.object({
  productoId: z.string().cuid(),
  descripcion: z.string().min(2),
  cantidad: z.number().int().positive(),
  costoUnitario: z.number().int().nonnegative(),
  descuento: z.number().int().nonnegative().default(0),
  subtotal: z.number().int().nonnegative(),
});

export const compraSchema = z.object({
  proveedorId: z.string().cuid(),
  fecha: z.string().min(10),
  numeroComprobante: z.string().optional().or(z.literal('')),
  tipoComprobante: z.string().optional().or(z.literal('')),
  estado: compraEstadoSchema.default('BORRADOR'),
  subtotal: z.number().int().nonnegative(),
  descuentoTotal: z.number().int().nonnegative().default(0),
  impuestosTotal: z.number().int().nonnegative().default(0),
  total: z.number().int().nonnegative(),
  saldoPendiente: z.number().int().nonnegative().default(0),
  observacion: optionalNullableString,
  detalles: z.array(compraDetalleSchema).min(1),
});

export const pagoProveedorSchema = z.object({
  fecha: z.string().min(10),
  medioPago: medioPagoSchema,
  monto: z.number().int().positive(),
  observacion: optionalNullableString,
  compraId: z.string().cuid().optional().nullable(),
});

export const conteoInventarioDetalleSchema = z.object({
  productoId: z.string().cuid(),
  stockSistema: z.number().int().nonnegative(),
  stockContado: z.number().int().nonnegative(),
  diferencia: z.number().int(),
  observacion: optionalNullableString,
});

export const conteoInventarioSchema = z.object({
  fecha: z.string().min(10),
  estado: conteoInventarioEstadoSchema.default('BORRADOR'),
  observacion: optionalNullableString,
  detalles: z.array(conteoInventarioDetalleSchema).min(1),
});

export type UserRole = z.infer<typeof userRoleSchema>;
export type AppPermission = z.infer<typeof appPermissionSchema>;
export type AccountPlan = z.infer<typeof accountPlanSchema>;
export type AccountFeature = z.infer<typeof accountFeatureSchema>;
export type CountryCode = z.infer<typeof countryCodeSchema>;
export type MercadoPagoCountry = z.infer<typeof mercadoPagoCountrySchema>;
export type SubscriptionStatus = z.infer<typeof subscriptionStatusSchema>;
export type PaymentProvider = z.infer<typeof paymentProviderSchema>;
export type PaymentScope = z.infer<typeof paymentScopeSchema>;
export type AccountPlanChangeStatus = z.infer<typeof accountPlanChangeStatusSchema>;
export type BillingCycle = z.infer<typeof billingCycleSchema>;
export type PaidPlanId = z.infer<typeof paidPlanIdSchema>;
export type ReferralPromotionType = z.infer<typeof referralPromotionTypeSchema>;
export type AccountAddonCode = z.infer<typeof accountAddonCodeSchema>;
export type AccountAddonStatus = z.infer<typeof accountAddonStatusSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
export type RegisterInput = z.infer<typeof registerSchema>;
export type ProductProfileQuickActionId = z.infer<typeof productProfileQuickActionIdSchema>;
export type ProductProfileTerminology = z.infer<typeof productProfileTerminologySchema>;
export type ProductProfileNavigation = z.infer<typeof productProfileNavigationSchema>;
export type ProductProfileConfiguration = z.infer<typeof productProfileConfigurationSchema>;
export type ResolvedProductProfile = z.infer<typeof resolvedProductProfileSchema>;
export type CreateMercadoPagoSubscriptionInput = z.infer<typeof createMercadoPagoSubscriptionSchema>;
export type CreateMercadoPagoPreferenceInput = z.infer<typeof createMercadoPagoPreferenceSchema>;
export type ChangeAccountPlanInput = z.infer<typeof changeAccountPlanSchema>;
export type CancelAccountSubscriptionInput = z.infer<typeof cancelAccountSubscriptionSchema>;
export type ReactivateAccountSubscriptionInput = z.infer<typeof reactivateAccountSubscriptionSchema>;
export type CreateBarberiaInput = z.infer<typeof createBarberiaSchema>;
export type UpdateBarberiaInput = z.infer<typeof updateBarberiaSchema>;
export type CreateSucursalInput = z.infer<typeof createSucursalSchema>;
export type UpdateSucursalInput = z.infer<typeof updateSucursalSchema>;
export type ClienteInput = z.infer<typeof clienteSchema>;
export type BarberoInput = z.infer<typeof barberoSchema>;
export type ServicioInput = z.infer<typeof servicioSchema>;
export type ProveedorInput = z.infer<typeof proveedorSchema>;
export type ProductoInput = z.infer<typeof productoSchema>;
export type ProductoPatchInput = z.infer<typeof productoPatchSchema>;
export type TurnoInput = z.infer<typeof turnoSchema>;
export type TurnoPatchInput = z.infer<typeof turnoPatchSchema>;
export type MovimientoCajaInput = z.infer<typeof movimientoCajaSchema>;
export type AjusteInventarioInput = z.infer<typeof ajusteInventarioSchema>;
export type VentaInput = z.infer<typeof ventaSchema>;
export type VentaManualInput = z.infer<typeof ventaManualSchema>;
export type CobroClienteInput = z.infer<typeof cobroClienteSchema>;
export type CompraInput = z.infer<typeof compraSchema>;
export type PagoProveedorInput = z.infer<typeof pagoProveedorSchema>;
export type ConteoInventarioInput = z.infer<typeof conteoInventarioSchema>;
export type TwoFactorMethod = z.infer<typeof twoFactorMethodSchema>;
export const trustedDeviceHeaderName = 'x-trusted-device-token';

export type JwtPayload = {
  sub: string;
  email: string;
  barberiaId?: string;
  sucursalId?: string | null;
  allSucursales?: boolean;
  securitySetupRequired?: boolean;
  impersonation?: {
    active: boolean;
    targetAccountId: string;
    targetBarberiaId: string;
    targetOwnerUserId: string;
    targetBusinessName?: string | null;
    sourceBarberiaId?: string | null;
    sourceSucursalId?: string | null;
  } | null;
  platformRole?: z.infer<typeof platformRoleSchema>;
};

export const rolePermissions: Record<UserRole, AppPermission[]> = {
  OWNER: ['dashboard', 'appointments', 'barbers', 'sales', 'services', 'inventory', 'cash', 'customers', 'purchases', 'suppliers', 'reports', 'settings'],
  ADMIN: ['dashboard', 'appointments', 'barbers', 'sales', 'services', 'inventory', 'cash', 'customers', 'purchases', 'suppliers', 'reports', 'settings'],
  BARBERO: ['dashboard', 'appointments', 'sales', 'reports'],
  CAJERO: ['dashboard', 'appointments', 'sales', 'cash', 'reports'],
  STOCK: ['dashboard', 'inventory', 'purchases', 'suppliers', 'reports'],
};

export function canAccessPermission(role: UserRole | null | undefined, permission: AppPermission) {
  if (!role) {
    return false;
  }

  return rolePermissions[role].includes(permission);
}

export function resolveProfilePrimaryModules(
  profile: Pick<ResolvedProductProfile, 'navigation'>,
  role: UserRole | null | undefined,
) {
  return profile.navigation.primaryModules.filter((permission) => canAccessPermission(role, permission));
}

export const appModules = [
  { key: 'dashboard', label: 'Dashboard', path: '/app/dashboard' },
  { key: 'turnos', label: 'Turnos', path: '/app/turnos' },
  { key: 'clientes', label: 'Clientes', path: '/app/clientes' },
  { key: 'barberos', label: 'Barberos', path: '/app/barberos' },
  { key: 'servicios', label: 'Servicios', path: '/app/servicios' },
  { key: 'inventario', label: 'Inventario', path: '/app/productos' },
  { key: 'proveedores', label: 'Proveedores', path: '/app/proveedores' },
  { key: 'compras', label: 'Compras', path: '/app/compras' },
  { key: 'ventas', label: 'Ventas', path: '/app/ventas' },
  { key: 'caja-diaria', label: 'Caja diaria', path: '/app/caja-diaria' },
  { key: 'caja-mensual', label: 'Caja mensual', path: '/app/caja-mensual' },
  { key: 'reportes', label: 'Reportes', path: '/app/reportes' },
  { key: 'configuracion', label: 'Configuración', path: '/app/configuracion' },
] as const;

export const accountPlanLimits: Record<AccountPlan, { branches: number; barbers: number; clients: number | null }> = {
  INITIAL: {
    branches: 1,
    barbers: 2,
    clients: null,
  },
  PROFESSIONAL: {
    branches: 1,
    barbers: 5,
    clients: null,
  },
  MULTI_BRANCH: {
    branches: 5,
    barbers: 25,
    clients: null,
  },
};

export const accountPlanFeatures: Record<AccountPlan, AccountFeature[]> = {
  INITIAL: ['ADVANCED_INVENTORY', 'PURCHASING', 'CUSTOM_BRANDING', 'PROFESSIONAL_SERVICE_ASSIGNMENT'],
  PROFESSIONAL: ['ADVANCED_INVENTORY', 'PURCHASING', 'CUSTOM_BRANDING', 'PROFESSIONAL_SERVICE_ASSIGNMENT'],
  MULTI_BRANCH: ['ADVANCED_INVENTORY', 'PURCHASING', 'CUSTOM_BRANDING', 'PUBLIC_BOOKING', 'MULTI_BRANCH', 'ACCOUNT_LANDING', 'PROFESSIONAL_SERVICE_ASSIGNMENT', 'MULTI_BRANCH_LANDING'],
};

export const accountAddonCatalog: Record<AccountAddonCode, {
  quantityStep: number;
  limitIncrements: Partial<Record<'branches' | 'barbers', number>>;
  unlocks: Array<'AI_RECEPTIONIST' | 'PREMIUM_SUPPORT' | 'CUSTOM_DOMAIN'>;
}> = {
  EXTRA_BARBERS: {
    quantityStep: 1,
    limitIncrements: { barbers: 1 },
    unlocks: [],
  },
  EXTRA_BRANCHES: {
    quantityStep: 1,
    limitIncrements: { branches: 1 },
    unlocks: [],
  },
  AI_RECEPTIONIST: {
    quantityStep: 1,
    limitIncrements: {},
    unlocks: ['AI_RECEPTIONIST'],
  },
  PREMIUM_SUPPORT: {
    quantityStep: 1,
    limitIncrements: {},
    unlocks: ['PREMIUM_SUPPORT'],
  },
  CUSTOM_DOMAIN: {
    quantityStep: 1,
    limitIncrements: {},
    unlocks: ['CUSTOM_DOMAIN'],
  },
};

export function hasAccountFeature(plan: AccountPlan, feature: AccountFeature) {
  return accountPlanFeatures[plan].includes(feature);
}

export function canUseFeature(plan: AccountPlan, feature: AccountFeature) {
  return hasAccountFeature(plan, feature);
}

export function getAccountPlanLimit(plan: AccountPlan, key: keyof (typeof accountPlanLimits)[AccountPlan]) {
  return accountPlanLimits[plan][key];
}

export function accountPlanRequiresPayment(plan: AccountPlan) {
  return plan !== 'INITIAL';
}

export type PlanPriceBillingCycle = z.infer<typeof planPriceBillingCycleSchema>;

export const defaultPlanPriceCatalog = {
  INITIAL: {
    monthly: 0,
    annual: 0,
  },
  PROFESSIONAL: {
    monthly: 40000,
    annual: 400000,
  },
  MULTI_BRANCH: {
    monthly: 60000,
    annual: 600000,
  },
} satisfies Record<AccountPlan, Record<PlanPriceBillingCycle, number>>;

export type PlanPriceCatalog = typeof defaultPlanPriceCatalog;

function parsePlanPriceValue(value: string | number | undefined) {
  if (value === undefined || value === '') {
    return undefined;
  }

  const parsed = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : undefined;
}

export function resolvePlanPriceCatalog(
  overrides?: Partial<Record<AccountPlan, Partial<Record<PlanPriceBillingCycle, string | number | undefined>>>>,
): PlanPriceCatalog {
  return {
    INITIAL: {
      monthly: parsePlanPriceValue(overrides?.INITIAL?.monthly) ?? defaultPlanPriceCatalog.INITIAL.monthly,
      annual: parsePlanPriceValue(overrides?.INITIAL?.annual) ?? defaultPlanPriceCatalog.INITIAL.annual,
    },
    PROFESSIONAL: {
      monthly: parsePlanPriceValue(overrides?.PROFESSIONAL?.monthly) ?? defaultPlanPriceCatalog.PROFESSIONAL.monthly,
      annual: parsePlanPriceValue(overrides?.PROFESSIONAL?.annual) ?? defaultPlanPriceCatalog.PROFESSIONAL.annual,
    },
    MULTI_BRANCH: {
      monthly: parsePlanPriceValue(overrides?.MULTI_BRANCH?.monthly) ?? defaultPlanPriceCatalog.MULTI_BRANCH.monthly,
      annual: parsePlanPriceValue(overrides?.MULTI_BRANCH?.annual) ?? defaultPlanPriceCatalog.MULTI_BRANCH.annual,
    },
  };
}

export function readPlanPriceCatalogFromEnv(
  source: Record<string, string | number | undefined>,
  prefix = 'PLAN',
) {
  return resolvePlanPriceCatalog({
    INITIAL: {
      monthly: source[`${prefix}_INITIAL_MONTHLY`],
      annual: source[`${prefix}_INITIAL_ANNUAL`],
    },
    PROFESSIONAL: {
      monthly: source[`${prefix}_PROFESSIONAL_MONTHLY`],
      annual: source[`${prefix}_PROFESSIONAL_ANNUAL`],
    },
    MULTI_BRANCH: {
      monthly: source[`${prefix}_MULTI_BRANCH_MONTHLY`],
      annual: source[`${prefix}_MULTI_BRANCH_ANNUAL`],
    },
  });
}

export function getPlanCyclePrice(catalog: PlanPriceCatalog, plan: AccountPlan, cycle: PlanPriceBillingCycle) {
  return catalog[plan][cycle];
}

export function getPlanMonthlyEquivalentPrice(catalog: PlanPriceCatalog, plan: AccountPlan, cycle: PlanPriceBillingCycle) {
  const price = getPlanCyclePrice(catalog, plan, cycle);
  if (cycle === 'annual' && price > 0) {
    return Math.round(price / 12);
  }

  return price;
}

export function getPlanAnnualSavingsPercentage(catalog: PlanPriceCatalog, plan: AccountPlan) {
  const monthlyPrice = getPlanCyclePrice(catalog, plan, 'monthly');
  const annualPrice = getPlanCyclePrice(catalog, plan, 'annual');

  if (monthlyPrice <= 0 || annualPrice <= 0) {
    return 0;
  }

  return Math.max(0, Math.round((1 - annualPrice / (monthlyPrice * 12)) * 100));
}

export function subscriptionAllowsDashboardAccess(status: SubscriptionStatus) {
  return status === 'TRIAL' || status === 'ACTIVE' || status === 'GRACE_PERIOD';
}

export function supportsMercadoPagoCountry(countryCode: string) {
  return mercadoPagoCountrySchema.safeParse(normalizeCountryCode(countryCode)).success;
}

export function planIdToAccountPlan(planId: PaidPlanId): AccountPlan {
  return planId === 'professional_monthly' ? 'PROFESSIONAL' : 'MULTI_BRANCH';
}

export function accountPlanToPaidPlanId(plan: AccountPlan): PaidPlanId | null {
  if (plan === 'PROFESSIONAL') {
    return 'professional_monthly';
  }

  if (plan === 'MULTI_BRANCH') {
    return 'multi_branch_monthly';
  }

  return null;
}

export function getAccountPlanTier(plan: AccountPlan) {
  switch (plan) {
    case 'INITIAL':
      return 0;
    case 'PROFESSIONAL':
      return 1;
    case 'MULTI_BRANCH':
      return 2;
    default:
      return 0;
  }
}

export function compareAccountPlanTier(left: AccountPlan, right: AccountPlan) {
  return getAccountPlanTier(left) - getAccountPlanTier(right);
}
