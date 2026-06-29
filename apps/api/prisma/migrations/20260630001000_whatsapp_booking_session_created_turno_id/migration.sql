ALTER TYPE "WhatsAppBookingSessionState" ADD VALUE IF NOT EXISTS 'BOOKING_CREATED';

ALTER TABLE "WhatsAppBookingSession"
ADD COLUMN "createdTurnoId" TEXT;

CREATE INDEX IF NOT EXISTS "WhatsAppBookingSession_createdTurnoId_idx"
ON "WhatsAppBookingSession"("createdTurnoId");