-- CreateEnum
CREATE TYPE "ReferralPromotionType" AS ENUM ('FREE_DAYS');

-- CreateEnum
CREATE TYPE "AccountAddonCode" AS ENUM ('EXTRA_BARBERS', 'EXTRA_BRANCHES', 'AI_RECEPTIONIST', 'PREMIUM_SUPPORT', 'CUSTOM_DOMAIN');

-- CreateEnum
CREATE TYPE "AccountAddonStatus" AS ENUM ('ACTIVE', 'SCHEDULED', 'CANCELLED', 'EXPIRED');

-- AlterTable
ALTER TABLE "ReferralCode"
ADD COLUMN "promotionType" "ReferralPromotionType" NOT NULL DEFAULT 'FREE_DAYS',
ADD COLUMN "freeDays" INTEGER NOT NULL DEFAULT 60;

-- CreateTable
CREATE TABLE "AccountAddonSubscription" (
    "id" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "code" "AccountAddonCode" NOT NULL,
    "status" "AccountAddonStatus" NOT NULL DEFAULT 'ACTIVE',
    "quantity" INTEGER NOT NULL DEFAULT 1,
    "startsAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "endsAt" TIMESTAMP(3),
    "metadataJson" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AccountAddonSubscription_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "AccountAddonSubscription_accountId_status_code_idx" ON "AccountAddonSubscription"("accountId", "status", "code");

-- CreateIndex
CREATE INDEX "AccountAddonSubscription_startsAt_idx" ON "AccountAddonSubscription"("startsAt");

-- CreateIndex
CREATE INDEX "AccountAddonSubscription_endsAt_idx" ON "AccountAddonSubscription"("endsAt");

-- AddForeignKey
ALTER TABLE "AccountAddonSubscription" ADD CONSTRAINT "AccountAddonSubscription_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "Cuenta"("id") ON DELETE CASCADE ON UPDATE CASCADE;
