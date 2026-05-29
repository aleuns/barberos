DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'ReferralReferrerType') THEN
        CREATE TYPE "ReferralReferrerType" AS ENUM ('ACCOUNT', 'EXTERNAL', 'PARTNER', 'INFLUENCER', 'EVENT', 'OTHER');
    END IF;

    IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'ReferralRewardTriggerEvent') THEN
        CREATE TYPE "ReferralRewardTriggerEvent" AS ENUM ('ACCOUNT_CREATED', 'FIRST_PAYMENT_APPROVED', 'SECOND_PAYMENT_APPROVED', 'SUBSCRIPTION_ACTIVE_60_DAYS');
    END IF;

    IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'ReferralRewardType') THEN
        CREATE TYPE "ReferralRewardType" AS ENUM ('POINTS', 'PLATFORM_CREDIT', 'FREE_DAYS_FOR_REFERRER', 'FREE_MONTH_FOR_REFERRER', 'MANUAL_PAYOUT', 'ADDON_CREDIT');
    END IF;

    IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'ReferralRewardPolicyStatus') THEN
        CREATE TYPE "ReferralRewardPolicyStatus" AS ENUM ('ACTIVE', 'PAUSED');
    END IF;

    IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'ReferralRewardLedgerStatus') THEN
        CREATE TYPE "ReferralRewardLedgerStatus" AS ENUM ('PENDING', 'CONFIRMED', 'CANCELLED', 'SETTLED');
    END IF;
END $$;

-- AlterTable
ALTER TABLE "ReferralCode"
ADD COLUMN IF NOT EXISTS "referrerType" "ReferralReferrerType" NOT NULL DEFAULT 'ACCOUNT';

-- AlterTable
ALTER TABLE "ReferralPointLedger"
ADD COLUMN IF NOT EXISTS "referrerAccountId" TEXT,
ADD COLUMN IF NOT EXISTS "event" "ReferralRewardTriggerEvent",
ADD COLUMN IF NOT EXISTS "reason" TEXT,
ADD COLUMN IF NOT EXISTS "status" "ReferralRewardLedgerStatus" NOT NULL DEFAULT 'CONFIRMED',
ADD COLUMN IF NOT EXISTS "metadataJson" JSONB,
ADD COLUMN IF NOT EXISTS "confirmedAt" TIMESTAMP(3),
ADD COLUMN IF NOT EXISTS "settledAt" TIMESTAMP(3),
ADD COLUMN IF NOT EXISTS "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

-- Backfill
UPDATE "ReferralPointLedger"
SET "referrerAccountId" = CASE WHEN "type" = 'REFERRER_REWARD' THEN "accountId" ELSE NULL END,
    "reason" = COALESCE("description", "reason"),
    "confirmedAt" = COALESCE("confirmedAt", "createdAt");

-- CreateTable
CREATE TABLE IF NOT EXISTS "ReferralRewardPolicy" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "referrerType" "ReferralReferrerType" NOT NULL DEFAULT 'ACCOUNT',
    "triggerEvent" "ReferralRewardTriggerEvent" NOT NULL,
    "rewardType" "ReferralRewardType" NOT NULL DEFAULT 'POINTS',
    "points" INTEGER,
    "creditAmount" INTEGER,
    "currency" TEXT,
    "freeDays" INTEGER,
    "addonCode" "AccountAddonCode",
    "requiresPaidConversion" BOOLEAN NOT NULL DEFAULT false,
    "status" "ReferralRewardPolicyStatus" NOT NULL DEFAULT 'ACTIVE',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ReferralRewardPolicy_pkey" PRIMARY KEY ("id")
);

-- Seed minimal compatible reward policies
INSERT INTO "ReferralRewardPolicy" (
    "id",
    "name",
    "referrerType",
    "triggerEvent",
    "rewardType",
    "points",
    "requiresPaidConversion",
    "status",
    "createdAt",
    "updatedAt"
) VALUES
    ('default-account-created-account', 'Cuenta creada con referido valido', 'ACCOUNT', 'ACCOUNT_CREATED', 'POINTS', 10, false, 'ACTIVE', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    ('default-first-payment-account', 'Primer pago aprobado de la cuenta referida', 'ACCOUNT', 'FIRST_PAYMENT_APPROVED', 'POINTS', 100, true, 'ACTIVE', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    ('default-second-payment-account', 'Segundo pago aprobado de la cuenta referida', 'ACCOUNT', 'SECOND_PAYMENT_APPROVED', 'POINTS', 50, true, 'PAUSED', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
ON CONFLICT ("id") DO NOTHING;

-- CreateIndex
CREATE INDEX IF NOT EXISTS "ReferralCode_referrerType_idx" ON "ReferralCode"("referrerType");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "ReferralPointLedger_referrerAccountId_createdAt_idx" ON "ReferralPointLedger"("referrerAccountId", "createdAt");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "ReferralPointLedger_event_createdAt_idx" ON "ReferralPointLedger"("event", "createdAt");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "ReferralPointLedger_status_createdAt_idx" ON "ReferralPointLedger"("status", "createdAt");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "ReferralRewardPolicy_referrerType_triggerEvent_status_idx" ON "ReferralRewardPolicy"("referrerType", "triggerEvent", "status");

-- AddForeignKey
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'ReferralPointLedger_referrerAccountId_fkey'
    ) THEN
        ALTER TABLE "ReferralPointLedger" ADD CONSTRAINT "ReferralPointLedger_referrerAccountId_fkey" FOREIGN KEY ("referrerAccountId") REFERENCES "Cuenta"("id") ON DELETE SET NULL ON UPDATE CASCADE;
    END IF;
END $$;