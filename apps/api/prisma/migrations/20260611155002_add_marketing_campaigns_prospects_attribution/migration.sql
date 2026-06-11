-- CreateEnum
CREATE TYPE "MarketingCampaignStatus" AS ENUM ('DRAFT', 'ACTIVE', 'PAUSED', 'ARCHIVED');

-- CreateEnum
CREATE TYPE "MarketingProspectStatus" AS ENUM ('NEW', 'CONTACTED', 'QUALIFIED', 'CONVERTED', 'DISCARDED');

-- CreateEnum
CREATE TYPE "MarketingProspectSource" AS ENUM ('MANUAL', 'PUBLIC_CONTACT', 'IMPORT', 'OTHER');

-- CreateTable
CREATE TABLE "MarketingCampaign" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "status" "MarketingCampaignStatus" NOT NULL DEFAULT 'DRAFT',
    "channel" TEXT,
    "utmSource" TEXT,
    "utmMedium" TEXT,
    "landingPath" TEXT,
    "sharePath" TEXT,
    "defaultBenefitCodeId" TEXT,
    "startsAt" TIMESTAMP(3),
    "endsAt" TIMESTAMP(3),
    "metadataJson" JSONB,
    "notes" TEXT,
    "createdByUserId" TEXT,
    "updatedByUserId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MarketingCampaign_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MarketingProspect" (
    "id" TEXT NOT NULL,
    "campaignId" TEXT,
    "convertedAccountId" TEXT,
    "status" "MarketingProspectStatus" NOT NULL DEFAULT 'NEW',
    "source" "MarketingProspectSource" NOT NULL DEFAULT 'MANUAL',
    "fullName" TEXT NOT NULL,
    "businessName" TEXT,
    "instagram" TEXT,
    "city" TEXT,
    "whatsapp" TEXT,
    "email" TEXT,
    "notes" TEXT,
    "contactedAt" TIMESTAMP(3),
    "qualifiedAt" TIMESTAMP(3),
    "convertedAt" TIMESTAMP(3),
    "discardedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MarketingProspect_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MarketingAttribution" (
    "id" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "prospectId" TEXT,
    "campaignId" TEXT,
    "referralCodeId" TEXT,
    "benefitCodeId" TEXT,
    "rawCampaignCode" TEXT,
    "rawReferralCode" TEXT,
    "rawBenefitCode" TEXT,
    "utmSource" TEXT,
    "utmMedium" TEXT,
    "utmCampaign" TEXT,
    "utmContent" TEXT,
    "utmTerm" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MarketingAttribution_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "MarketingCampaign_code_key" ON "MarketingCampaign"("code");

-- CreateIndex
CREATE INDEX "MarketingCampaign_status_createdAt_idx" ON "MarketingCampaign"("status", "createdAt");

-- CreateIndex
CREATE INDEX "MarketingCampaign_defaultBenefitCodeId_idx" ON "MarketingCampaign"("defaultBenefitCodeId");

-- CreateIndex
CREATE INDEX "MarketingCampaign_startsAt_endsAt_idx" ON "MarketingCampaign"("startsAt", "endsAt");

-- CreateIndex
CREATE INDEX "MarketingProspect_status_createdAt_idx" ON "MarketingProspect"("status", "createdAt");

-- CreateIndex
CREATE INDEX "MarketingProspect_campaignId_status_createdAt_idx" ON "MarketingProspect"("campaignId", "status", "createdAt");

-- CreateIndex
CREATE INDEX "MarketingProspect_convertedAccountId_idx" ON "MarketingProspect"("convertedAccountId");

-- CreateIndex
CREATE INDEX "MarketingProspect_email_idx" ON "MarketingProspect"("email");

-- CreateIndex
CREATE INDEX "MarketingProspect_instagram_idx" ON "MarketingProspect"("instagram");

-- CreateIndex
CREATE UNIQUE INDEX "MarketingAttribution_accountId_key" ON "MarketingAttribution"("accountId");

-- CreateIndex
CREATE INDEX "MarketingAttribution_campaignId_createdAt_idx" ON "MarketingAttribution"("campaignId", "createdAt");

-- CreateIndex
CREATE INDEX "MarketingAttribution_prospectId_idx" ON "MarketingAttribution"("prospectId");

-- CreateIndex
CREATE INDEX "MarketingAttribution_referralCodeId_idx" ON "MarketingAttribution"("referralCodeId");

-- CreateIndex
CREATE INDEX "MarketingAttribution_benefitCodeId_idx" ON "MarketingAttribution"("benefitCodeId");

-- CreateIndex
CREATE INDEX "MarketingAttribution_utmCampaign_createdAt_idx" ON "MarketingAttribution"("utmCampaign", "createdAt");

-- AddForeignKey
ALTER TABLE "MarketingCampaign" ADD CONSTRAINT "MarketingCampaign_defaultBenefitCodeId_fkey" FOREIGN KEY ("defaultBenefitCodeId") REFERENCES "BenefitCode"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MarketingProspect" ADD CONSTRAINT "MarketingProspect_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "MarketingCampaign"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MarketingProspect" ADD CONSTRAINT "MarketingProspect_convertedAccountId_fkey" FOREIGN KEY ("convertedAccountId") REFERENCES "Cuenta"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MarketingAttribution" ADD CONSTRAINT "MarketingAttribution_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "Cuenta"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MarketingAttribution" ADD CONSTRAINT "MarketingAttribution_prospectId_fkey" FOREIGN KEY ("prospectId") REFERENCES "MarketingProspect"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MarketingAttribution" ADD CONSTRAINT "MarketingAttribution_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "MarketingCampaign"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MarketingAttribution" ADD CONSTRAINT "MarketingAttribution_referralCodeId_fkey" FOREIGN KEY ("referralCodeId") REFERENCES "ReferralCode"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MarketingAttribution" ADD CONSTRAINT "MarketingAttribution_benefitCodeId_fkey" FOREIGN KEY ("benefitCodeId") REFERENCES "BenefitCode"("id") ON DELETE SET NULL ON UPDATE CASCADE;
