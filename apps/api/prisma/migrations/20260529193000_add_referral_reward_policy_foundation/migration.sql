-- CreateEnum
CREATE TYPE "ReferralReferrerType" AS ENUM ('ACCOUNT', 'EXTERNAL', 'PARTNER', 'INFLUENCER', 'EVENT', 'OTHER');

-- CreateEnum
CREATE TYPE "ReferralRewardTriggerEvent" AS ENUM ('ACCOUNT_CREATED', 'FIRST_PAYMENT_APPROVED', 'SECOND_PAYMENT_APPROVED', 'SUBSCRIPTION_ACTIVE_60_DAYS');

-- CreateEnum
CREATE TYPE "ReferralRewardType" AS ENUM ('POINTS', 'PLATFORM_CREDIT', 'FREE_DAYS_FOR_REFERRER', 'FREE_MONTH_FOR_REFERRER', 'MANUAL_PAYOUT', 'ADDON_CREDIT');

-- CreateEnum
CREATE TYPE "ReferralRewardPolicyStatus" AS ENUM ('ACTIVE', 'PAUSED');

-- CreateEnum
CREATE TYPE "ReferralRewardLedgerStatus" AS ENUM ('PENDING', 'CONFIRMED', 'CANCELLED', 'SETTLED');

-- AlterTable
ALTER TABLE "ReferralCode"
ADD COLUMN "referrerType" "ReferralReferrerType" NOT NULL DEFAULT 'ACCOUNT';

-- AlterTable
ALTER TABLE "ReferralPointLedger"
ADD COLUMN "referrerAccountId" TEXT,
ADD COLUMN "event" "ReferralRewardTriggerEvent",
ADD COLUMN "reason" TEXT,
ADD COLUMN "status" "ReferralRewardLedgerStatus" NOT NULL DEFAULT 'CONFIRMED',
ADD COLUMN "metadataJson" JSONB,
ADD COLUMN "confirmedAt" TIMESTAMP(3),
ADD COLUMN "settledAt" TIMESTAMP(3),
ADD COLUMN "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

-- Backfill
UPDATE "ReferralPointLedger"
SET "referrerAccountId" = CASE WHEN "type" = 'REFERRER_REWARD' THEN "accountId" ELSE NULL END,
    "reason" = COALESCE("description", "reason"),
    "confirmedAt" = COALESCE("confirmedAt", "createdAt");

-- CreateTable
CREATE TABLE "ReferralRewardPolicy" (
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
CREATE INDEX "ReferralCode_referrerType_idx" ON "ReferralCode"("referrerType");

-- CreateIndex
CREATE INDEX "ReferralPointLedger_referrerAccountId_createdAt_idx" ON "ReferralPointLedger"("referrerAccountId", "createdAt");

-- CreateIndex
CREATE INDEX "ReferralPointLedger_event_createdAt_idx" ON "ReferralPointLedger"("event", "createdAt");

-- CreateIndex
CREATE INDEX "ReferralPointLedger_status_createdAt_idx" ON "ReferralPointLedger"("status", "createdAt");

-- CreateIndex
CREATE INDEX "ReferralRewardPolicy_referrerType_triggerEvent_status_idx" ON "ReferralRewardPolicy"("referrerType", "triggerEvent", "status");

-- AddForeignKey
ALTER TABLE "ReferralPointLedger" ADD CONSTRAINT "ReferralPointLedger_referrerAccountId_fkey" FOREIGN KEY ("referrerAccountId") REFERENCES "Cuenta"("id") ON DELETE SET NULL ON UPDATE CASCADE;