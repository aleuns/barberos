BEGIN;

-- Preview rows that were likely expired by handoff/code expiry even though the appointment is still in the future.
SELECT
  id,
  "customerName",
  status,
  "requestedStartsAt",
  "requestedEndsAt",
  "publicRef",
  "publicRefExpiresAt",
  "whatsappHandoffStatus",
  "receivedViaWhatsAppAt",
  "approvedTurnoId",
  "rejectedAt"
FROM "PublicBookingRequest"
WHERE status = 'EXPIRED'
  AND "whatsappHandoffStatus" = 'EXPIRED'
  AND "requestedEndsAt" >= NOW()
  AND "publicRefExpiresAt" IS NOT NULL
  AND "publicRefExpiresAt" < NOW()
  AND "approvedTurnoId" IS NULL
  AND "rejectedAt" IS NULL
ORDER BY "requestedStartsAt" ASC;

-- Repair only future requests that were closed by the old handoff-expiry logic.
UPDATE "PublicBookingRequest"
SET
  status = 'WAITING_WHATSAPP_CONFIRMATION',
  "updatedAt" = NOW()
WHERE status = 'EXPIRED'
  AND "whatsappHandoffStatus" = 'EXPIRED'
  AND "requestedEndsAt" >= NOW()
  AND "publicRefExpiresAt" IS NOT NULL
  AND "publicRefExpiresAt" < NOW()
  AND "approvedTurnoId" IS NULL
  AND "rejectedAt" IS NULL;

-- Review the repaired rows before committing.
SELECT
  id,
  "customerName",
  status,
  "requestedStartsAt",
  "requestedEndsAt",
  "publicRef",
  "publicRefExpiresAt",
  "whatsappHandoffStatus"
FROM "PublicBookingRequest"
WHERE "requestedEndsAt" >= NOW()
  AND "whatsappHandoffStatus" = 'EXPIRED'
  AND status = 'WAITING_WHATSAPP_CONFIRMATION'
ORDER BY "requestedStartsAt" ASC;

COMMIT;