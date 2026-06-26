CREATE TYPE "WhatsAppChannelOwnerType" AS ENUM ('PLATFORM', 'ACCOUNT');

CREATE TYPE "WhatsAppChannelUseCase" AS ENUM ('PLATFORM_COMMERCIAL', 'TENANT_BOOKING');

CREATE TYPE "WhatsAppChannelStatus" AS ENUM (
  'NO_CONECTADO',
  'CONECTANDO',
  'CONECTADO',
  'PENDIENTE_VERIFICACION',
  'FALTA_METODO_PAGO',
  'ERROR_PERMISOS',
  'DESCONECTADO'
);

CREATE TABLE "WhatsAppChannel" (
  "id" TEXT NOT NULL,
  "ownerType" "WhatsAppChannelOwnerType" NOT NULL,
  "useCase" "WhatsAppChannelUseCase" NOT NULL,
  "provider" TEXT NOT NULL DEFAULT 'META_CLOUD',
  "status" "WhatsAppChannelStatus" NOT NULL DEFAULT 'NO_CONECTADO',
  "accountId" TEXT,
  "barberiaId" TEXT,
  "wabaId" TEXT,
  "phoneNumberId" TEXT,
  "displayPhoneNumber" TEXT,
  "verifiedName" TEXT,
  "connectedAt" TIMESTAMP(3),
  "disconnectedAt" TIMESTAMP(3),
  "webhookSubscribedAt" TIMESTAMP(3),
  "lastError" TEXT,
  "metadataJson" JSONB,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "WhatsAppChannel_pkey" PRIMARY KEY ("id")
);

ALTER TABLE "ConversationThread"
ADD COLUMN "whatsappChannelId" TEXT;

ALTER TABLE "CommunicationWebhookEvent"
ADD COLUMN "whatsappChannelId" TEXT;

CREATE UNIQUE INDEX "WhatsAppChannel_phoneNumberId_key" ON "WhatsAppChannel"("phoneNumberId");
CREATE INDEX "WhatsAppChannel_ownerType_useCase_status_idx" ON "WhatsAppChannel"("ownerType", "useCase", "status");
CREATE INDEX "WhatsAppChannel_accountId_status_createdAt_idx" ON "WhatsAppChannel"("accountId", "status", "createdAt");
CREATE INDEX "WhatsAppChannel_barberiaId_status_createdAt_idx" ON "WhatsAppChannel"("barberiaId", "status", "createdAt");
CREATE INDEX "WhatsAppChannel_wabaId_idx" ON "WhatsAppChannel"("wabaId");
CREATE INDEX "ConversationThread_whatsappChannelId_lastMessageAt_idx" ON "ConversationThread"("whatsappChannelId", "lastMessageAt");
CREATE INDEX "CommunicationWebhookEvent_whatsappChannelId_receivedAt_idx" ON "CommunicationWebhookEvent"("whatsappChannelId", "receivedAt");

ALTER TABLE "WhatsAppChannel"
ADD CONSTRAINT "WhatsAppChannel_accountId_fkey"
FOREIGN KEY ("accountId") REFERENCES "Cuenta"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "WhatsAppChannel"
ADD CONSTRAINT "WhatsAppChannel_barberiaId_fkey"
FOREIGN KEY ("barberiaId") REFERENCES "Barberia"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "ConversationThread"
ADD CONSTRAINT "ConversationThread_whatsappChannelId_fkey"
FOREIGN KEY ("whatsappChannelId") REFERENCES "WhatsAppChannel"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "CommunicationWebhookEvent"
ADD CONSTRAINT "CommunicationWebhookEvent_whatsappChannelId_fkey"
FOREIGN KEY ("whatsappChannelId") REFERENCES "WhatsAppChannel"("id") ON DELETE SET NULL ON UPDATE CASCADE;
