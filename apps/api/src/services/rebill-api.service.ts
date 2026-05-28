import { env } from '../lib/env';
import { resolveRebillRuntimeConfig } from './rebill-config.service';

export class RebillApiError extends Error {
  constructor(
    message: string,
    readonly statusCode: number,
    readonly raw: string,
    readonly payload: unknown,
    readonly sanitized: {
      code: string | null;
      traceId: string | null;
      body: unknown;
      bodyPreview: string | null;
      validationErrors: unknown;
    } = {
      code: null,
      traceId: null,
      body: null,
      bodyPreview: null,
      validationErrors: null,
    },
    readonly context?: Record<string, unknown>,
  ) {
    super(message);
    this.name = 'RebillApiError';
  }
}

export type RebillSubscriptionPatchBody = {
  name?: string;
  description?: string | null;
  status?: 'active' | 'paused' | 'cancelled';
  amount?: number;
  cardId?: string;
  nextChargeDate?: string;
  couponId?: string | null;
  frequency?: {
    period: string;
    count: number;
  };
  repetitions?: number | null;
  remainingIterations?: number;
};

function localizeRebillText(value: string | null | undefined) {
  if (!value) {
    return undefined;
  }

  return [
    { language: 'es', text: value },
    { language: 'en', text: value },
    { language: 'pt', text: value },
  ];
}

function buildRebillSubscriptionPatchBody(input: RebillSubscriptionPatchBody) {
  return {
    ...(input.name !== undefined ? { name: localizeRebillText(input.name) } : {}),
    ...(input.description !== undefined
      ? { description: input.description ? localizeRebillText(input.description) : [] }
      : {}),
    ...(input.status !== undefined ? { status: input.status } : {}),
    ...(input.amount !== undefined ? { amount: input.amount } : {}),
    ...(input.cardId !== undefined ? { cardId: input.cardId } : {}),
    ...(input.nextChargeDate !== undefined ? { nextChargeDate: input.nextChargeDate } : {}),
    ...(input.couponId !== undefined ? { couponId: input.couponId } : {}),
    ...(input.frequency !== undefined
      ? {
          frequency: {
            period: input.frequency.period,
            count: input.frequency.count,
          },
        }
      : {}),
    ...(input.repetitions !== undefined ? { repetitions: input.repetitions } : {}),
    ...(input.remainingIterations !== undefined ? { remainingIterations: input.remainingIterations } : {}),
  } satisfies Record<string, unknown>;
}

function parseJsonSafe(raw: string) {
  if (!raw) {
    return null;
  }

  try {
    return JSON.parse(raw) as Record<string, unknown>;
  } catch {
    return null;
  }
}

function sanitizeRebillValue(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map((item) => sanitizeRebillValue(item));
  }

  if (!value || typeof value !== 'object') {
    return value;
  }

  return Object.fromEntries(
    Object.entries(value as Record<string, unknown>).map(([key, nestedValue]) => {
      if (typeof nestedValue === 'string' && /(authorization|token|secret|api[_-]?key|client[_-]?secret)/i.test(key)) {
        return [key, '***'];
      }

      if (typeof nestedValue === 'string' && /(number|card|cvv|cvc|bin|lastfour|last_four)/i.test(key)) {
        return [key, '***'];
      }

      return [key, sanitizeRebillValue(nestedValue)];
    }),
  );
}

function isLocalOrLoopbackHostname(hostname: string) {
  const normalized = hostname.trim().toLowerCase();
  return normalized === 'localhost'
    || normalized === '127.0.0.1'
    || normalized === '0.0.0.0'
    || normalized === '::1';
}

function buildRebillRedirectUrls() {
  const approved = new URL('/payment/success', env.WEB_ORIGIN);
  const pending = new URL('/payment/pending', env.WEB_ORIGIN);
  const rejected = new URL('/payment/failure', env.WEB_ORIGIN);

  if (isLocalOrLoopbackHostname(approved.hostname)) {
    return undefined;
  }

  return {
    approved: approved.toString(),
    pending: pending.toString(),
    rejected: rejected.toString(),
  };
}

export function buildRebillPaymentLinkPayload(input: {
  planId: string;
  title: string;
  description: string | null;
  email: string;
  fullName: string;
  countryCode: string;
  currency: string;
  metadata?: Record<string, unknown>;
}) {
  return {
    title: [
      { language: 'es', text: input.title },
      { language: 'en', text: input.title },
    ],
    description: input.description
      ? [
          { language: 'es', text: input.description },
          { language: 'en', text: input.description },
        ]
      : undefined,
    paymentMethods: [
      { methods: ['card'], currency: input.currency },
    ],
    plan: {
      id: input.planId,
    },
    redirectUrls: buildRebillRedirectUrls(),
    prefilledFields: {
      customer: {
        email: input.email,
        fullName: input.fullName,
        countryCode: input.countryCode,
        language: 'es',
      },
    },
    showCoupon: false,
    metadata: input.metadata ?? null,
  };
}

export function sanitizeRebillApiError(raw: string) {
  const parsed = parseJsonSafe(raw);
  const message = typeof parsed?.message === 'string'
    ? parsed.message
    : typeof parsed?.error === 'string'
      ? parsed.error
      : 'Rebill no pudo procesar la solicitud.';

  return {
    raw,
    message,
    code: typeof parsed?.statusCode === 'number' ? String(parsed.statusCode) : null,
    traceId: typeof parsed?.traceId === 'string' ? parsed.traceId : null,
    validationErrors: parsed && typeof parsed === 'object'
      ? (parsed.details ?? parsed.errors ?? parsed.validationErrors ?? null)
      : null,
    body: sanitizeRebillValue(parsed),
    bodyPreview: parsed ? null : raw.trim().slice(0, 300) || null,
  };
}

async function rebillRequest<T>(path: string, input?: {
  method?: 'GET' | 'POST' | 'PATCH' | 'DELETE';
  body?: Record<string, unknown> | null;
  secretKey?: string | null;
  context?: Record<string, unknown>;
}) {
  const runtimeConfig = await resolveRebillRuntimeConfig();
  const secretKey = input?.secretKey ?? runtimeConfig.secretKey;
  if (!secretKey) {
    throw new Error('Falta REBILL_SECRET_KEY para invocar la API de Rebill.');
  }

  if (!runtimeConfig.apiBaseUrl) {
    throw new Error('Falta REBILL_API_BASE_URL para invocar la API de Rebill.');
  }

  const response = await fetch(`${runtimeConfig.apiBaseUrl}${path}`, {
    method: input?.method ?? 'GET',
    headers: {
      'x-api-key': secretKey,
      Accept: 'application/json',
      ...(input?.body ? { 'Content-Type': 'application/json' } : {}),
    },
    body: input?.body ? JSON.stringify(input.body) : undefined,
  });

  const raw = await response.text();
  const payload = parseJsonSafe(raw);
  if (!response.ok) {
    const sanitized = sanitizeRebillApiError(raw);
    throw new RebillApiError(
      sanitized.message,
      response.status,
      raw,
      payload,
      {
        code: sanitized.code,
        traceId: sanitized.traceId,
        body: sanitized.body,
        bodyPreview: sanitized.bodyPreview,
        validationErrors: sanitized.validationErrors,
      },
      input?.context ? {
        ...input.context,
        requestBody: sanitizeRebillValue(input.body ?? null),
      } : undefined,
    );
  }

  return (payload ?? {}) as T;
}

export type RebillPlanPrice = {
  amount: number;
  currency: string;
  isDefault: boolean;
};

export async function createRebillPlan(input: {
  name: string;
  description: string | null;
  billingCycle: 'monthly' | 'annual';
  prices: RebillPlanPrice[];
  active: boolean;
  metadata?: Record<string, unknown>;
}) {
  return rebillRequest<{
    id: string;
    status?: string;
    prices?: Array<{ amount: number; currency: string; isDefault?: boolean }>;
    updatedAt?: string;
    createdAt?: string;
  }>('/plans', {
    method: 'POST',
    body: {
      name: [
        { language: 'es', text: input.name },
        { language: 'en', text: input.name },
        { language: 'pt', text: input.name },
      ],
      description: input.description
        ? [
            { language: 'es', text: input.description },
            { language: 'en', text: input.description },
            { language: 'pt', text: input.description },
          ]
        : undefined,
      status: input.active ? 'active' : 'draft',
      frequency: input.billingCycle === 'annual'
        ? { period: 'year', count: 1 }
        : { period: 'month', count: 1 },
      prices: input.prices,
      metadata: {
        ...(input.metadata ?? {}),
        app: 'barberos',
      },
    },
    context: {
      resource: 'plan',
      operation: 'create',
      billingCycle: input.billingCycle,
    },
  });
}

export async function updateRebillPlan(input: {
  planId: string;
  name: string;
  description: string | null;
  active: boolean;
  prices: RebillPlanPrice[];
  metadata?: Record<string, unknown>;
}) {
  return rebillRequest<{
    id: string;
    status?: string;
    prices?: Array<{ amount: number; currency: string; isDefault?: boolean }>;
    updatedAt?: string;
    createdAt?: string;
  }>(`/plans/${input.planId}`, {
    method: 'PATCH',
    body: {
      name: [
        { language: 'es', text: input.name },
        { language: 'en', text: input.name },
        { language: 'pt', text: input.name },
      ],
      description: input.description
        ? [
            { language: 'es', text: input.description },
            { language: 'en', text: input.description },
            { language: 'pt', text: input.description },
          ]
        : [],
      status: input.active ? 'active' : 'draft',
      prices: input.prices,
      metadata: {
        ...(input.metadata ?? {}),
        app: 'barberos',
      },
    },
    context: {
      resource: 'plan',
      operation: 'update',
      planId: input.planId,
    },
  });
}

export async function fetchRebillPayment(paymentId: string) {
  return rebillRequest<Record<string, unknown>>(`/payments/${paymentId}`, {
    method: 'GET',
    context: {
      resource: 'payment',
      paymentId,
    },
  });
}

export async function getSubscription(subscriptionId: string) {
  return rebillRequest<Record<string, unknown>>(`/subscriptions/${subscriptionId}`, {
    method: 'GET',
    context: {
      resource: 'subscription',
      subscriptionId,
    },
  });
}

export async function patchSubscription(subscriptionId: string, body: RebillSubscriptionPatchBody) {
  return rebillRequest<Record<string, unknown>>(`/subscriptions/${subscriptionId}`, {
    method: 'PATCH',
    body: buildRebillSubscriptionPatchBody(body),
    context: {
      resource: 'subscription',
      operation: 'patch',
      subscriptionId,
    },
  });
}

export async function patchSubscriptionPlan(subscriptionId: string, body: { planId: string }) {
  return rebillRequest<Record<string, unknown>>(`/subscriptions/${subscriptionId}/plan`, {
    method: 'PATCH',
    body: {
      planId: body.planId,
    },
    context: {
      resource: 'subscription_plan',
      operation: 'patch',
      subscriptionId,
      planId: body.planId,
    },
  });
}

export const fetchRebillSubscription = getSubscription;

export async function createRebillPaymentLink(input: {
  planId: string;
  title: string;
  description: string | null;
  email: string;
  fullName: string;
  countryCode: string;
  currency: string;
  metadata?: Record<string, unknown>;
}) {
  return rebillRequest<Record<string, unknown>>('/payment-links', {
    method: 'POST',
    body: buildRebillPaymentLinkPayload(input),
    context: {
      resource: 'payment_link',
      operation: 'create',
      planId: input.planId,
      currency: input.currency,
    },
  });
}

export function mapRebillSubscriptionStatus(status?: string | null) {
  switch ((status ?? '').toLowerCase()) {
    case 'active':
      return 'ACTIVE';
    case 'processing':
      return 'PENDING_PAYMENT';
    case 'retrying':
      return 'PAST_DUE';
    case 'paused':
      return 'PAUSED';
    case 'defaulted':
      return 'SUSPENDED';
    case 'cancelled':
    case 'finished':
      return 'CANCELLED';
    default:
      return null;
  }
}

export function mapRebillPaymentStatus(status?: string | null) {
  switch ((status ?? '').toLowerCase()) {
    case 'approved':
      return 'ACTIVE';
    case 'pending':
      return 'PENDING_PAYMENT';
    case 'rejected':
    case 'cancelled':
    case 'chargeback':
      return 'PAYMENT_FAILED';
    case 'refunded':
    case 'partially_refunded':
      return 'CANCELLED';
    default:
      return null;
  }
}