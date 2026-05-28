import { mapRebillPaymentStatus, mapRebillSubscriptionStatus } from './rebill-api.service';

type JsonRecord = Record<string, unknown>;

type NormalizedTimestampMap = {
  eventAt: string | null;
  createdAt: string | null;
  updatedAt: string | null;
  paidAt: string | null;
};

export type NormalizedRebillWebhookEvent = {
  eventId: string | null;
  eventType: string | null;
  action: string | null;
  resourceType: 'subscription' | 'payment' | null;
  resourceId: string | null;
  subscriptionId: string | null;
  paymentId: string | null;
  status: string | null;
  amount: number | null;
  currency: string | null;
  externalReference: string | null;
  metadata: {
    accountId: string | null;
    externalReference: string | null;
    raw: JsonRecord | null;
  };
  timestamps: NormalizedTimestampMap;
  payloadJson: JsonRecord;
};

function asRecord(value: unknown): JsonRecord | null {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? value as JsonRecord
    : null;
}

function asString(value: unknown): string | null {
  if (typeof value === 'string') {
    const trimmed = value.trim();
    return trimmed.length > 0 ? trimmed : null;
  }

  if (typeof value === 'number' && Number.isFinite(value)) {
    return String(value);
  }

  return null;
}

function asNumber(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return value;
  }

  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (!trimmed) {
      return null;
    }

    const parsed = Number(trimmed);
    return Number.isFinite(parsed) ? parsed : null;
  }

  return null;
}

function asIsoTimestamp(value: unknown): string | null {
  const raw = asString(value);
  if (!raw) {
    return null;
  }

  const parsed = new Date(raw);
  return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString();
}

function sanitizeValue(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map((item) => sanitizeValue(item));
  }

  if (!value || typeof value !== 'object') {
    return value;
  }

  return Object.fromEntries(
    Object.entries(value as JsonRecord).map(([key, nestedValue]) => {
      if (typeof nestedValue === 'string' && /(authorization|token|secret|api[_-]?key|signature)/i.test(key)) {
        return [key, '***'];
      }

      return [key, sanitizeValue(nestedValue)];
    }),
  );
}

function resolveResourceType(eventType: string | null, payment: JsonRecord | null, subscription: JsonRecord | null, data: JsonRecord | null) {
  if (payment || eventType?.startsWith('payment.')) {
    return 'payment' as const;
  }

  if (subscription || eventType?.startsWith('subscription.')) {
    return 'subscription' as const;
  }

  const dataType = asString(data?.type);
  if (dataType === 'payment' || dataType === 'subscription') {
    return dataType;
  }

  return null;
}

function pickNestedRecord(...values: unknown[]) {
  for (const value of values) {
    const record = asRecord(value);
    if (record) {
      return record;
    }
  }

  return null;
}

export function mapRebillSubscriptionStatusToInternal(status?: string | null) {
  return mapRebillSubscriptionStatus(status);
}

export function mapRebillPaymentStatusToInternal(status?: string | null) {
  return mapRebillPaymentStatus(status);
}

export function normalizeRebillWebhookEvent(payload: unknown): NormalizedRebillWebhookEvent {
  const body = asRecord(payload) ?? {};
  const webhook = asRecord(body.webhook);
  const data = asRecord(body.data);
  const payment = pickNestedRecord(data?.payment, body.payment, data?.charge);
  const subscription = pickNestedRecord(data?.subscription, body.subscription);
  const metadata = pickNestedRecord(
    payment?.metadata,
    subscription?.metadata,
    data?.metadata,
    body.metadata,
  );

  const eventType = asString(webhook?.event) ?? asString(body.event);
  const resourceType = resolveResourceType(eventType, payment, subscription, data);
  const paymentId = asString(payment?.id) ?? asString(data?.paymentId) ?? asString(body.paymentId);
  const subscriptionId = asString(subscription?.id)
    ?? asString(payment?.subscriptionId)
    ?? asString(payment?.subscription_id)
    ?? asString(asRecord(payment?.subscription)?.id)
    ?? asString(data?.subscriptionId)
    ?? asString(body.subscriptionId);
  const resourceId = resourceType === 'payment'
    ? paymentId ?? asString(data?.id) ?? asString(body.id)
    : resourceType === 'subscription'
      ? subscriptionId ?? asString(data?.id) ?? asString(body.id)
      : asString(data?.id) ?? paymentId ?? subscriptionId ?? asString(body.id);
  const status = asString(payment?.status)
    ?? asString(subscription?.status)
    ?? asString(data?.status)
    ?? asString(body.status);
  const externalReference = asString(payment?.externalReference)
    ?? asString(payment?.external_reference)
    ?? asString(subscription?.externalReference)
    ?? asString(subscription?.external_reference)
    ?? asString(data?.externalReference)
    ?? asString(data?.external_reference)
    ?? asString(metadata?.externalReference)
    ?? asString(metadata?.external_reference);

  const payloadJson = sanitizeValue({
    webhook: webhook ? {
      id: asString(webhook.id),
      logId: asString(webhook.logId),
      event: eventType,
      url: asString(webhook.url),
    } : null,
    data: {
      id: asString(data?.id),
      type: resourceType,
      status,
      externalReference,
      payment: payment ? {
        id: paymentId,
        status: asString(payment.status),
        amount: asNumber(payment.amount) ?? asNumber(payment.total) ?? asNumber(payment.transactionAmount),
        currency: asString(payment.currency) ?? asString(payment.currencyCode) ?? asString(payment.currency_id),
        subscriptionId,
        externalReference: asString(payment.externalReference) ?? asString(payment.external_reference),
      } : null,
      subscription: subscription ? {
        id: subscriptionId,
        status: asString(subscription.status),
        externalReference: asString(subscription.externalReference) ?? asString(subscription.external_reference),
      } : null,
      metadata: metadata ? sanitizeValue(metadata) : null,
      timestamps: {
        eventAt: asIsoTimestamp(webhook?.createdAt) ?? asIsoTimestamp(webhook?.updatedAt) ?? asIsoTimestamp(data?.createdAt) ?? asIsoTimestamp(body.createdAt),
        createdAt: asIsoTimestamp(payment?.createdAt) ?? asIsoTimestamp(subscription?.createdAt) ?? asIsoTimestamp(data?.createdAt),
        updatedAt: asIsoTimestamp(payment?.updatedAt) ?? asIsoTimestamp(subscription?.updatedAt) ?? asIsoTimestamp(data?.updatedAt),
        paidAt: asIsoTimestamp(payment?.paidAt) ?? asIsoTimestamp(payment?.approvedAt) ?? asIsoTimestamp(data?.paidAt),
      },
    },
  }) as JsonRecord;

  return {
    eventId: asString(webhook?.logId) ?? asString(webhook?.id) ?? asString(body.id),
    eventType,
    action: eventType?.split('.').slice(1).join('.') || null,
    resourceType,
    resourceId,
    subscriptionId,
    paymentId,
    status,
    amount: asNumber(payment?.amount) ?? asNumber(payment?.total) ?? asNumber(payment?.transactionAmount) ?? asNumber(data?.amount),
    currency: asString(payment?.currency) ?? asString(payment?.currencyCode) ?? asString(payment?.currency_id) ?? asString(data?.currency),
    externalReference,
    metadata: {
      accountId: asString(metadata?.accountId),
      externalReference: asString(metadata?.externalReference) ?? asString(metadata?.external_reference),
      raw: metadata ? sanitizeValue(metadata) as JsonRecord : null,
    },
    timestamps: {
      eventAt: payloadJson.data && typeof payloadJson.data === 'object' && payloadJson.data !== null && 'timestamps' in payloadJson.data
        ? asString(asRecord((payloadJson.data as JsonRecord).timestamps)?.eventAt)
        : null,
      createdAt: payloadJson.data && typeof payloadJson.data === 'object' && payloadJson.data !== null && 'timestamps' in payloadJson.data
        ? asString(asRecord((payloadJson.data as JsonRecord).timestamps)?.createdAt)
        : null,
      updatedAt: payloadJson.data && typeof payloadJson.data === 'object' && payloadJson.data !== null && 'timestamps' in payloadJson.data
        ? asString(asRecord((payloadJson.data as JsonRecord).timestamps)?.updatedAt)
        : null,
      paidAt: payloadJson.data && typeof payloadJson.data === 'object' && payloadJson.data !== null && 'timestamps' in payloadJson.data
        ? asString(asRecord((payloadJson.data as JsonRecord).timestamps)?.paidAt)
        : null,
    },
    payloadJson,
  };
}