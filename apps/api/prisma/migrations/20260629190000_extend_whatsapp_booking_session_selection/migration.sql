ALTER TYPE "WhatsAppBookingSessionState" ADD VALUE IF NOT EXISTS 'ASKING_BRANCH';
ALTER TYPE "WhatsAppBookingSessionState" ADD VALUE IF NOT EXISTS 'ASKING_SERVICE';
ALTER TYPE "WhatsAppBookingSessionState" ADD VALUE IF NOT EXISTS 'ASKING_PROFESSIONAL';
ALTER TYPE "WhatsAppBookingSessionState" ADD VALUE IF NOT EXISTS 'READY_FOR_SLOT_SELECTION';

ALTER TABLE "WhatsAppBookingSession"
ADD COLUMN "selectedSucursalId" TEXT,
ADD COLUMN "selectedServiceId" TEXT,
ADD COLUMN "selectedProfessionalId" TEXT,
ADD COLUMN "selectedAnyProfessional" BOOLEAN NOT NULL DEFAULT false;

CREATE INDEX "WhatsAppBookingSession_barberiaId_selectedSucursalId_selectedServiceId_state_idx"
ON "WhatsAppBookingSession"("barberiaId", "selectedSucursalId", "selectedServiceId", "state");