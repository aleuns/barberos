-- PublicBookingRequest was replaced by Turno. Historical request data is intentionally discarded.
DELETE FROM "PublicBookingRequest";

ALTER TABLE "WhatsAppBookingSession"
  DROP COLUMN IF EXISTS "createdPublicBookingRequestId";

DROP TABLE IF EXISTS "PublicBookingRequest";
DROP TYPE IF EXISTS "PublicBookingRequestStatus";
DROP TYPE IF EXISTS "PublicBookingWhatsappHandoffStatus";
