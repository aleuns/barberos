CREATE TABLE "ConversationInboundApplication" (
  "id" TEXT NOT NULL,
  "webhookEventId" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'APPLYING',
  "threadId" TEXT,
  "inboundMessageId" TEXT,
  "outboundMessageId" TEXT,
  "outboundDeliveryId" TEXT,
  "resultJson" JSONB,
  "appliedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,

  CONSTRAINT "ConversationInboundApplication_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "ConversationInboundApplication_webhookEventId_key"
  ON "ConversationInboundApplication"("webhookEventId");
CREATE INDEX "ConversationInboundApplication_status_updatedAt_idx"
  ON "ConversationInboundApplication"("status", "updatedAt");
CREATE INDEX "ConversationInboundApplication_threadId_createdAt_idx"
  ON "ConversationInboundApplication"("threadId", "createdAt");

ALTER TABLE "ConversationInboundApplication"
  ADD CONSTRAINT "ConversationInboundApplication_webhookEventId_fkey"
  FOREIGN KEY ("webhookEventId") REFERENCES "CommunicationWebhookEvent"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;
