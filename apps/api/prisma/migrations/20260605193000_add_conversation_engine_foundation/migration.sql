CREATE TYPE "ConversationChannelType" AS ENUM ('WHATSAPP');

CREATE TYPE "ConversationParticipantKind" AS ENUM (
  'CLIENTE',
  'PROFESIONAL',
  'OWNER',
  'ADMINISTRATOR',
  'DEVOPS',
  'UNKNOWN'
);

CREATE TYPE "ConversationDirection" AS ENUM ('INBOUND', 'OUTBOUND', 'SYSTEM');

CREATE TYPE "ConversationMessageKind" AS ENUM ('TEXT', 'STATUS', 'EVENT');

CREATE TYPE "ConversationResolutionStatus" AS ENUM ('RESOLVED', 'AMBIGUOUS', 'UNRESOLVED');

CREATE TABLE "ConversationThread" (
  "id" TEXT NOT NULL,
  "channel" "ConversationChannelType" NOT NULL,
  "provider" TEXT NOT NULL,
  "externalContactKey" TEXT NOT NULL,
  "externalContactId" TEXT,
  "displayName" TEXT,
  "participantPhone" TEXT,
  "participantNormalizedPhone" TEXT,
  "participantKind" "ConversationParticipantKind" NOT NULL DEFAULT 'UNKNOWN',
  "resolutionStatus" "ConversationResolutionStatus" NOT NULL DEFAULT 'UNRESOLVED',
  "resolutionSource" TEXT,
  "participantUserId" TEXT,
  "clienteId" TEXT,
  "barberoId" TEXT,
  "cuentaId" TEXT,
  "barberiaId" TEXT,
  "sucursalId" TEXT,
  "lastInboundAt" TIMESTAMP(3),
  "lastOutboundAt" TIMESTAMP(3),
  "lastMessageAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "ConversationThread_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "ConversationMessage" (
  "id" TEXT NOT NULL,
  "threadId" TEXT NOT NULL,
  "channel" "ConversationChannelType" NOT NULL,
  "provider" TEXT NOT NULL,
  "direction" "ConversationDirection" NOT NULL,
  "kind" "ConversationMessageKind" NOT NULL DEFAULT 'TEXT',
  "externalMessageId" TEXT,
  "textBody" TEXT,
  "externalStatus" TEXT,
  "payloadJson" JSONB,
  "actorKind" "ConversationParticipantKind" NOT NULL DEFAULT 'UNKNOWN',
  "participantUserId" TEXT,
  "clienteId" TEXT,
  "barberoId" TEXT,
  "cuentaId" TEXT,
  "barberiaId" TEXT,
  "sucursalId" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ConversationMessage_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "ConversationThread_externalContactKey_key" ON "ConversationThread"("externalContactKey");
CREATE UNIQUE INDEX "ConversationMessage_externalMessageId_key" ON "ConversationMessage"("externalMessageId");

CREATE INDEX "ConversationThread_channel_provider_lastMessageAt_idx" ON "ConversationThread"("channel", "provider", "lastMessageAt");
CREATE INDEX "ConversationThread_participantNormalizedPhone_idx" ON "ConversationThread"("participantNormalizedPhone");
CREATE INDEX "ConversationThread_participantKind_resolutionStatus_idx" ON "ConversationThread"("participantKind", "resolutionStatus");
CREATE INDEX "ConversationThread_cuentaId_barberiaId_sucursalId_idx" ON "ConversationThread"("cuentaId", "barberiaId", "sucursalId");
CREATE INDEX "ConversationThread_clienteId_idx" ON "ConversationThread"("clienteId");
CREATE INDEX "ConversationThread_barberoId_idx" ON "ConversationThread"("barberoId");
CREATE INDEX "ConversationThread_participantUserId_idx" ON "ConversationThread"("participantUserId");

CREATE INDEX "ConversationMessage_threadId_createdAt_idx" ON "ConversationMessage"("threadId", "createdAt");
CREATE INDEX "ConversationMessage_channel_provider_createdAt_idx" ON "ConversationMessage"("channel", "provider", "createdAt");
CREATE INDEX "ConversationMessage_actorKind_createdAt_idx" ON "ConversationMessage"("actorKind", "createdAt");
CREATE INDEX "ConversationMessage_cuentaId_barberiaId_createdAt_idx" ON "ConversationMessage"("cuentaId", "barberiaId", "createdAt");
CREATE INDEX "ConversationMessage_clienteId_createdAt_idx" ON "ConversationMessage"("clienteId", "createdAt");
CREATE INDEX "ConversationMessage_barberoId_createdAt_idx" ON "ConversationMessage"("barberoId", "createdAt");
CREATE INDEX "ConversationMessage_participantUserId_createdAt_idx" ON "ConversationMessage"("participantUserId", "createdAt");

ALTER TABLE "ConversationMessage"
ADD CONSTRAINT "ConversationMessage_threadId_fkey"
FOREIGN KEY ("threadId") REFERENCES "ConversationThread"("id") ON DELETE CASCADE ON UPDATE CASCADE;
