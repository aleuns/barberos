CREATE TYPE "MarketingOutreachChannel" AS ENUM ('WHATSAPP', 'PHONE', 'INSTAGRAM', 'EMAIL');

CREATE TYPE "MarketingOutreachQueueStatus" AS ENUM ('PENDING', 'PROCESSING', 'SENT', 'FAILED', 'SKIPPED', 'CANCELLED');

CREATE TABLE "MarketingOutreachQueueItem" (
  "id" TEXT NOT NULL,
  "cityId" TEXT NOT NULL,
  "prospectId" TEXT NOT NULL,
  "discoveryRunId" TEXT,
  "campaignId" TEXT,
  "benefitCodeId" TEXT,
  "channel" "MarketingOutreachChannel" NOT NULL,
  "status" "MarketingOutreachQueueStatus" NOT NULL DEFAULT 'PENDING',
  "priority" INTEGER NOT NULL DEFAULT 100,
  "contactValue" TEXT NOT NULL,
  "messageTemplateId" TEXT,
  "queuedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "processingAt" TIMESTAMP(3),
  "sentAt" TIMESTAMP(3),
  "failedAt" TIMESTAMP(3),
  "cancelledAt" TIMESTAMP(3),
  "errorMessage" TEXT,
  "metadataJson" JSONB,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,

  CONSTRAINT "MarketingOutreachQueueItem_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "MarketingOutreachQueueItem_prospectId_key" ON "MarketingOutreachQueueItem"("prospectId");
CREATE INDEX "MarketingOutreachQueueItem_cityId_status_queuedAt_idx" ON "MarketingOutreachQueueItem"("cityId", "status", "queuedAt");
CREATE INDEX "MarketingOutreachQueueItem_discoveryRunId_idx" ON "MarketingOutreachQueueItem"("discoveryRunId");
CREATE INDEX "MarketingOutreachQueueItem_campaignId_status_idx" ON "MarketingOutreachQueueItem"("campaignId", "status");
CREATE INDEX "MarketingOutreachQueueItem_benefitCodeId_idx" ON "MarketingOutreachQueueItem"("benefitCodeId");
CREATE INDEX "MarketingOutreachQueueItem_channel_status_idx" ON "MarketingOutreachQueueItem"("channel", "status");

ALTER TABLE "MarketingOutreachQueueItem"
ADD CONSTRAINT "MarketingOutreachQueueItem_cityId_fkey"
FOREIGN KEY ("cityId") REFERENCES "GeoCity"("id")
ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "MarketingOutreachQueueItem"
ADD CONSTRAINT "MarketingOutreachQueueItem_prospectId_fkey"
FOREIGN KEY ("prospectId") REFERENCES "MarketingProspect"("id")
ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "MarketingOutreachQueueItem"
ADD CONSTRAINT "MarketingOutreachQueueItem_discoveryRunId_fkey"
FOREIGN KEY ("discoveryRunId") REFERENCES "MarketingDiscoveryRun"("id")
ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "MarketingOutreachQueueItem"
ADD CONSTRAINT "MarketingOutreachQueueItem_campaignId_fkey"
FOREIGN KEY ("campaignId") REFERENCES "MarketingCampaign"("id")
ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "MarketingOutreachQueueItem"
ADD CONSTRAINT "MarketingOutreachQueueItem_benefitCodeId_fkey"
FOREIGN KEY ("benefitCodeId") REFERENCES "BenefitCode"("id")
ON DELETE SET NULL ON UPDATE CASCADE;