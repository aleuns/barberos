ALTER TYPE "WhatsAppBookingSessionState" ADD VALUE IF NOT EXISTS 'REQUEST_CREATED';

ALTER TABLE "WhatsAppBookingSession"
ADD COLUMN "createdPublicBookingRequestId" TEXT;

CREATE INDEX IF NOT EXISTS "WhatsAppBookingSession_createdPublicBookingRequestId_idx"
ON "WhatsAppBookingSession"("createdPublicBookingRequestId");