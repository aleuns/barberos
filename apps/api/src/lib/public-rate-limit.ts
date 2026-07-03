type PublicRateLimitBucket = {
  limit: number;
  windowMs: number;
};

type PublicRateLimitRecord = {
  count: number;
  resetAt: number;
};

const records = new Map<string, PublicRateLimitRecord>();

export const PUBLIC_RATE_LIMITS = {
  contact: { limit: 5, windowMs: 15 * 60 * 1000 },
  availability: { limit: 40, windowMs: 5 * 60 * 1000 },
  bookings: { limit: 5, windowMs: 15 * 60 * 1000 },
  'booking-holds': { limit: 8, windowMs: 15 * 60 * 1000 },
  'booking-requests': { limit: 8, windowMs: 15 * 60 * 1000 },
  'booking-access:get': { limit: 20, windowMs: 15 * 60 * 1000 },
  'booking-access:confirm': { limit: 8, windowMs: 15 * 60 * 1000 },
  'booking-access:request-change': { limit: 8, windowMs: 15 * 60 * 1000 },
  'booking-access:cancel': { limit: 8, windowMs: 15 * 60 * 1000 },
  'landing-assistant-create': { limit: 12, windowMs: 15 * 60 * 1000 },
  'landing-assistant-messages': { limit: 40, windowMs: 15 * 60 * 1000 },
  'whatsapp-leads': { limit: 10, windowMs: 15 * 60 * 1000 },
} satisfies Record<string, PublicRateLimitBucket>;

export function consumePublicRateLimit(bucketName: keyof typeof PUBLIC_RATE_LIMITS, key: string, now = Date.now()) {
  const bucket = PUBLIC_RATE_LIMITS[bucketName];
  const recordKey = `${bucketName}:${key}`;
  const current = records.get(recordKey);

  if (!current || current.resetAt <= now) {
    const next = {
      count: 1,
      resetAt: now + bucket.windowMs,
    };
    records.set(recordKey, next);
    return {
      allowed: true,
      remaining: bucket.limit - 1,
      retryAfterSeconds: Math.ceil(bucket.windowMs / 1000),
    };
  }

  if (current.count >= bucket.limit) {
    return {
      allowed: false,
      remaining: 0,
      retryAfterSeconds: Math.max(1, Math.ceil((current.resetAt - now) / 1000)),
    };
  }

  current.count += 1;
  records.set(recordKey, current);
  return {
    allowed: true,
    remaining: Math.max(0, bucket.limit - current.count),
    retryAfterSeconds: Math.max(1, Math.ceil((current.resetAt - now) / 1000)),
  };
}

export function resetPublicRateLimiterForTests() {
  records.clear();
}