CREATE TYPE "PublicBookingMode" AS ENUM ('CALENDAR', 'WHATSAPP');

ALTER TABLE "LandingConfig"
ADD COLUMN     "bookingEnabled" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "bookingMode" "PublicBookingMode" NOT NULL DEFAULT 'WHATSAPP',
ADD COLUMN     "bookingWhatsapp" TEXT,
ADD COLUMN     "bookingWhatsappText" TEXT;