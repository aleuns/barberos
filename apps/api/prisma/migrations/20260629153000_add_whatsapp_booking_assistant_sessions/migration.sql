ALTER TABLE "LandingConfig"
ADD COLUMN "whatsappAssistantEnabled" BOOLEAN NOT NULL DEFAULT false;

CREATE TYPE "WhatsAppBookingSessionSource" AS ENUM ('LANDING_WHATSAPP', 'CTWA_AD', 'ORGANIC_WHATSAPP', 'UNKNOWN');
CREATE TYPE "WhatsAppBookingSessionState" AS ENUM ('STARTED', 'HANDED_TO_HUMAN', 'CANCELLED', 'EXPIRED');

CREATE TABLE "WhatsAppBookingSession" (
  "id" TEXT NOT NULL,
  "threadId" TEXT NOT NULL,
  "accountId" TEXT NOT NULL,
  "barberiaId" TEXT NOT NULL,
  "whatsappChannelId" TEXT NOT NULL,
  "customerWaId" TEXT,
  "customerPhone" TEXT,
  "customerName" TEXT,
  "source" "WhatsAppBookingSessionSource" NOT NULL DEFAULT 'UNKNOWN',
  "sourceCode" TEXT,
  "state" "WhatsAppBookingSessionState" NOT NULL DEFAULT 'STARTED',
  "handedToHumanAt" TIMESTAMP(3),
  "lastInboundMessageId" TEXT,
  "lastInboundAt" TIMESTAMP(3),
  "lastOutboundAt" TIMESTAMP(3),
  "expiresAt" TIMESTAMP(3),
  "metadataJson" JSONB,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "WhatsAppBookingSession_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "WhatsAppBookingSession_threadId_key" ON "WhatsAppBookingSession"("threadId");
CREATE INDEX "WhatsAppBookingSession_accountId_barberiaId_state_updatedAt_idx" ON "WhatsAppBookingSession"("accountId", "barberiaId", "state", "updatedAt");
CREATE INDEX "WhatsAppBookingSession_whatsappChannelId_state_updatedAt_idx" ON "WhatsAppBookingSession"("whatsappChannelId", "state", "updatedAt");
CREATE INDEX "WhatsAppBookingSession_customerWaId_idx" ON "WhatsAppBookingSession"("customerWaId");

ALTER TABLE "WhatsAppBookingSession"
ADD CONSTRAINT "WhatsAppBookingSession_threadId_fkey"
FOREIGN KEY ("threadId") REFERENCES "ConversationThread"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "WhatsAppBookingSession"
ADD CONSTRAINT "WhatsAppBookingSession_whatsappChannelId_fkey"
FOREIGN KEY ("whatsappChannelId") REFERENCES "WhatsAppChannel"("id") ON DELETE CASCADE ON UPDATE CASCADE;