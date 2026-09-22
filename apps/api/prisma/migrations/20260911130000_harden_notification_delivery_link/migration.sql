ALTER TABLE "AppointmentNotificationIntent" ADD COLUMN "conversationMessageId" TEXT;

-- PostgreSQL truncated the previous hand-written name differently from Prisma.
ALTER INDEX "AppointmentNotificationIntent_barberiaId_status_nextAttemptAt_i"
  RENAME TO "AppointmentNotificationIntent_barberiaId_status_nextAttempt_idx";

CREATE UNIQUE INDEX "AppointmentNotificationIntent_conversationMessageId_key"
  ON "AppointmentNotificationIntent"("conversationMessageId");
CREATE INDEX "AppointmentNotificationIntent_status_nextAttemptAt_idx"
  ON "AppointmentNotificationIntent"("status", "nextAttemptAt");
CREATE INDEX "AppointmentNotificationIntent_status_leaseExpiresAt_idx"
  ON "AppointmentNotificationIntent"("status", "leaseExpiresAt");

ALTER TABLE "AppointmentNotificationIntent"
  ADD CONSTRAINT "AppointmentNotificationIntent_conversationMessageId_fkey"
  FOREIGN KEY ("conversationMessageId") REFERENCES "ConversationMessage"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;

-- Preserve a delivery already persisted by the previous application version.
WITH matches AS (
  SELECT i."id", MIN(m."id") AS "messageId", COUNT(*) AS count
  FROM "AppointmentNotificationIntent" i
  JOIN "ConversationMessage" m
    ON m."payloadJson" #>> '{metadata,appointmentNotificationIntentId}' = i."id"
    AND m."barberiaId" = i."barberiaId" AND m."cuentaId" = i."cuentaId"
    AND m."direction" = 'OUTBOUND'
  GROUP BY i."id"
)
UPDATE "AppointmentNotificationIntent" i
SET "conversationMessageId" = m."messageId"
FROM matches m WHERE i."id" = m."id" AND m.count = 1;

-- A previous worker may have transported without recording completion. Do not
-- invent a second delivery during upgrade; require operational investigation.
UPDATE "AppointmentNotificationIntent"
SET "status" = 'UNKNOWN', "nextAttemptAt" = NULL,
    "leaseOwner" = NULL, "leaseExpiresAt" = NULL,
    "lastError" = 'LEGACY_DELIVERY_REQUIRES_REVIEW'
WHERE "status" IN ('PROCESSING', 'FAILED');

UPDATE "AppointmentNotificationIntent" i
SET "status" = 'UNKNOWN', "nextAttemptAt" = NULL,
    "lastError" = 'LEGACY_DELIVERY_REQUIRES_REVIEW'
WHERE i."status" = 'PENDING' AND EXISTS (
  SELECT 1 FROM "ConversationMessage" m
  WHERE m."payloadJson" #>> '{metadata,appointmentNotificationIntentId}' = i."id"
);
