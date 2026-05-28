import assert from 'node:assert/strict';
import test from 'node:test';

import {
  mapRebillPaymentStatusToInternal,
  mapRebillSubscriptionStatusToInternal,
  normalizeRebillWebhookEvent,
} from './rebill-webhook.service';

test('normalizeRebillWebhookEvent extracts subscription fields and sanitizes secrets', () => {
  const normalized = normalizeRebillWebhookEvent({
    webhook: {
      id: 'wh_123',
      logId: 'whlog_123',
      event: 'subscription.updated',
      url: 'https://api.barberos.fashion/api/payments/rebill/webhook',
    },
    data: {
      subscription: {
        id: 'sub_123',
        status: 'active',
        externalReference: 'acct_123',
        metadata: {
          accountId: 'acct_local_1',
          apiKey: 'should-not-leak',
        },
        updatedAt: '2026-05-28T14:00:00.000Z',
      },
    },
  });

  assert.deepEqual({
    eventId: normalized.eventId,
    eventType: normalized.eventType,
    resourceType: normalized.resourceType,
    resourceId: normalized.resourceId,
    subscriptionId: normalized.subscriptionId,
    status: normalized.status,
    externalReference: normalized.externalReference,
    accountId: normalized.metadata.accountId,
    updatedAt: normalized.timestamps.updatedAt,
  }, {
    eventId: 'whlog_123',
    eventType: 'subscription.updated',
    resourceType: 'subscription',
    resourceId: 'sub_123',
    subscriptionId: 'sub_123',
    status: 'active',
    externalReference: 'acct_123',
    accountId: 'acct_local_1',
    updatedAt: '2026-05-28T14:00:00.000Z',
  });

  assert.equal((normalized.payloadJson.data as Record<string, unknown>).metadata && ((normalized.payloadJson.data as Record<string, unknown>).metadata as Record<string, unknown>).apiKey, '***');
});

test('normalizeRebillWebhookEvent extracts payment fields', () => {
  const normalized = normalizeRebillWebhookEvent({
    webhook: {
      logId: 'whlog_456',
      event: 'payment.updated',
    },
    data: {
      payment: {
        id: 'pay_123',
        status: 'approved',
        amount: 60000,
        currency: 'ARS',
        subscriptionId: 'sub_123',
        externalReference: 'acct_123',
        paidAt: '2026-05-28T15:00:00.000Z',
        metadata: {
          accountId: 'acct_local_1',
        },
      },
    },
  });

  assert.deepEqual({
    resourceType: normalized.resourceType,
    resourceId: normalized.resourceId,
    paymentId: normalized.paymentId,
    subscriptionId: normalized.subscriptionId,
    amount: normalized.amount,
    currency: normalized.currency,
    paidAt: normalized.timestamps.paidAt,
  }, {
    resourceType: 'payment',
    resourceId: 'pay_123',
    paymentId: 'pay_123',
    subscriptionId: 'sub_123',
    amount: 60000,
    currency: 'ARS',
    paidAt: '2026-05-28T15:00:00.000Z',
  });
});

test('mapRebill status mappers keep activation semantics', () => {
  assert.equal(mapRebillSubscriptionStatusToInternal('active'), 'ACTIVE');
  assert.equal(mapRebillSubscriptionStatusToInternal('retrying'), 'PAST_DUE');
  assert.equal(mapRebillPaymentStatusToInternal('approved'), 'ACTIVE');
  assert.equal(mapRebillPaymentStatusToInternal('pending'), 'PENDING_PAYMENT');
  assert.equal(mapRebillPaymentStatusToInternal('rejected'), 'PAYMENT_FAILED');
});