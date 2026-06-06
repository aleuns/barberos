CREATE TYPE "PublicBookingWhatsappHandoffStatus" AS ENUM ('NONE', 'WAITING', 'RECEIVED', 'EXPIRED');

CREATE TYPE "PublicBookingWhatsappDestination" AS ENUM ('BUSINESS', 'ASSISTED');

ALTER TYPE "PublicBookingRequestStatus" ADD VALUE 'WAITING_WHATSAPP_CONFIRMATION';

ALTER TYPE "PublicBookingSource" ADD VALUE 'WHATSAPP';

ALTER TABLE "LandingConfig"
ADD COLUMN "bookingConfirmationMode" "PublicBookingMode" NOT NULL DEFAULT 'CALENDAR_REQUEST',
ADD COLUMN "bookingWhatsappDestination" "PublicBookingWhatsappDestination" NOT NULL DEFAULT 'BUSINESS';

ALTER TABLE "PublicBookingRequest"
ADD COLUMN "contactPhoneNormalized" TEXT,
ADD COLUMN "publicRef" TEXT,
ADD COLUMN "publicRefExpiresAt" TIMESTAMP(3),
ADD COLUMN "whatsappHandoffStatus" "PublicBookingWhatsappHandoffStatus" NOT NULL DEFAULT 'NONE',
ADD COLUMN "whatsappThreadId" TEXT,
ADD COLUMN "whatsappWaId" TEXT,
ADD COLUMN "receivedViaWhatsAppAt" TIMESTAMP(3);

CREATE UNIQUE INDEX "PublicBookingRequest_publicRef_key" ON "PublicBookingRequest"("publicRef");
CREATE INDEX "PublicBookingRequest_contactPhoneNormalized_createdAt_idx" ON "PublicBookingRequest"("contactPhoneNormalized", "createdAt");
CREATE INDEX "PublicBookingRequest_publicRef_publicRefExpiresAt_idx" ON "PublicBookingRequest"("publicRef", "publicRefExpiresAt");