-- A durable local transport authorization fence for outbound conversation deliveries.
ALTER TABLE "ConversationOutboundDelivery"
  ADD COLUMN "transportStartedAt" TIMESTAMP(3);
