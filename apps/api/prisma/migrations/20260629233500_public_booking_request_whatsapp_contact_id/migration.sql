ALTER TABLE "PublicBookingRequest"
ALTER COLUMN "customerPhone" DROP NOT NULL;

ALTER TABLE "PublicBookingRequest"
ADD COLUMN "whatsappContactId" TEXT;

CREATE INDEX IF NOT EXISTS "PublicBookingRequest_whatsappContactId_idx"
ON "PublicBookingRequest"("whatsappContactId");