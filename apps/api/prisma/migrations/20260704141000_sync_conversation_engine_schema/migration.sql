DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_type
    WHERE typname = 'ConversationModeType'
  ) THEN
    CREATE TYPE "ConversationModeType" AS ENUM (
      'BOT_ACTIVE',
      'WAITING_USER',
      'HANDOFF_REQUESTED',
      'HUMAN_ACTIVE',
      'RESOLVED',
      'ERROR_RECOVERABLE'
    );
  END IF;
END $$;

DO $$ BEGIN
  ALTER TYPE "ConversationModeType" ADD VALUE 'BOT_ACTIVE';
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TYPE "ConversationModeType" ADD VALUE 'WAITING_USER';
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TYPE "ConversationModeType" ADD VALUE 'HANDOFF_REQUESTED';
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TYPE "ConversationModeType" ADD VALUE 'HUMAN_ACTIVE';
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TYPE "ConversationModeType" ADD VALUE 'RESOLVED';
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TYPE "ConversationModeType" ADD VALUE 'ERROR_RECOVERABLE';
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TYPE "ConversationChannelType" ADD VALUE 'LANDING_ASSISTANT';
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TYPE "ConversationChannelType" ADD VALUE 'CUSTOMER_PORTAL';
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TYPE "ConversationChannelType" ADD VALUE 'CUSTOMER_APP';
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TYPE "ConversationChannelType" ADD VALUE 'EMAIL';
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

ALTER TABLE "ConversationThread"
ADD COLUMN IF NOT EXISTS "mode" "ConversationModeType" NOT NULL DEFAULT 'WAITING_USER';

ALTER TABLE "ConversationThread"
ADD COLUMN IF NOT EXISTS "assignedToUserId" TEXT;

ALTER TABLE "ConversationThread"
ADD COLUMN IF NOT EXISTS "handoffReason" TEXT;

ALTER TABLE "ConversationThread"
ADD COLUMN IF NOT EXISTS "botPausedAt" TIMESTAMP(3);

ALTER TABLE "ConversationThread"
ADD COLUMN IF NOT EXISTS "humanTakenAt" TIMESTAMP(3);

ALTER TABLE "ConversationThread"
ADD COLUMN IF NOT EXISTS "resolvedAt" TIMESTAMP(3);

ALTER TABLE "ConversationThread"
ADD COLUMN IF NOT EXISTS "metadataJson" JSONB;

CREATE INDEX IF NOT EXISTS "ConversationThread_barberiaId_mode_lastMessageAt_idx"
ON "ConversationThread"("barberiaId", "mode", "lastMessageAt");