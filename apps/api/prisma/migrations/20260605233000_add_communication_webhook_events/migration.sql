CREATE TYPE "CommunicationWebhookProcessingStatus" AS ENUM ('RECEIVED', 'PROCESSED', 'FAILED');

CREATE TABLE "CommunicationWebhookEvent" (
  "id" TEXT NOT NULL,
  "channel" "ConversationChannelType" NOT NULL,
  "provider" TEXT NOT NULL,
  "eventType" TEXT NOT NULL,
  "providerEventId" TEXT,
  "phoneNumberId" TEXT,
  "externalContactId" TEXT,
  "occurredAt" TIMESTAMP(3),
  "payloadJson" JSONB,
  "processingStatus" "CommunicationWebhookProcessingStatus" NOT NULL DEFAULT 'RECEIVED',
  "dedupeKey" TEXT NOT NULL,
  "rawBodyFingerprint" TEXT,
  "errorMessage" TEXT,
  "receivedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "processedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "CommunicationWebhookEvent_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "CommunicationWebhookEvent_dedupeKey_key" ON "CommunicationWebhookEvent"("dedupeKey");
CREATE INDEX "CommunicationWebhookEvent_channel_provider_receivedAt_idx" ON "CommunicationWebhookEvent"("channel", "provider", "receivedAt");
CREATE INDEX "CommunicationWebhookEvent_processingStatus_receivedAt_idx" ON "CommunicationWebhookEvent"("processingStatus", "receivedAt");
CREATE INDEX "CommunicationWebhookEvent_providerEventId_idx" ON "CommunicationWebhookEvent"("providerEventId");
CREATE INDEX "CommunicationWebhookEvent_phoneNumberId_receivedAt_idx" ON "CommunicationWebhookEvent"("phoneNumberId", "receivedAt");
