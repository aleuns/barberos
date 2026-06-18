CREATE TYPE "MarketingDiscoverySource" AS ENUM ('GOOGLE_PLACES');

CREATE TYPE "MarketingDiscoveryRunMode" AS ENUM ('INITIAL', 'FORCED_REFRESH', 'CRON');

CREATE TYPE "MarketingDiscoveryRunStatus" AS ENUM ('PENDING', 'RUNNING', 'COMPLETED', 'FAILED');

CREATE TABLE "MarketingDiscoveryRun" (
  "id" TEXT NOT NULL,
  "cityId" TEXT NOT NULL,
  "campaignId" TEXT,
  "source" "MarketingDiscoverySource" NOT NULL DEFAULT 'GOOGLE_PLACES',
  "mode" "MarketingDiscoveryRunMode" NOT NULL DEFAULT 'INITIAL',
  "status" "MarketingDiscoveryRunStatus" NOT NULL DEFAULT 'PENDING',
  "startedAt" TIMESTAMP(3),
  "finishedAt" TIMESTAMP(3),
  "forcedReason" TEXT,
  "requestedByUserId" TEXT,
  "totalResults" INTEGER NOT NULL DEFAULT 0,
  "prospectsCreated" INTEGER NOT NULL DEFAULT 0,
  "prospectsQueued" INTEGER NOT NULL DEFAULT 0,
  "duplicatesSkipped" INTEGER NOT NULL DEFAULT 0,
  "noContactSkipped" INTEGER NOT NULL DEFAULT 0,
  "errorsCount" INTEGER NOT NULL DEFAULT 0,
  "queryConfigJson" JSONB NOT NULL,
  "metadataJson" JSONB,
  "errorMessage" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,

  CONSTRAINT "MarketingDiscoveryRun_pkey" PRIMARY KEY ("id")
);

ALTER TABLE "MarketingProspect"
ADD COLUMN "geoCityId" TEXT,
ADD COLUMN "discoveryRunId" TEXT,
ADD COLUMN "sourceExternalId" TEXT,
ADD COLUMN "sourceUrl" TEXT,
ADD COLUMN "address" TEXT,
ADD COLUMN "phone" TEXT,
ADD COLUMN "website" TEXT,
ADD COLUMN "latitude" DOUBLE PRECISION,
ADD COLUMN "longitude" DOUBLE PRECISION,
ADD COLUMN "rating" DOUBLE PRECISION,
ADD COLUMN "reviewsCount" INTEGER,
ADD COLUMN "hasContact" BOOLEAN NOT NULL DEFAULT false;

CREATE INDEX "MarketingDiscoveryRun_cityId_idx" ON "MarketingDiscoveryRun"("cityId");
CREATE INDEX "MarketingDiscoveryRun_campaignId_idx" ON "MarketingDiscoveryRun"("campaignId");
CREATE INDEX "MarketingDiscoveryRun_status_idx" ON "MarketingDiscoveryRun"("status");
CREATE INDEX "MarketingDiscoveryRun_mode_idx" ON "MarketingDiscoveryRun"("mode");

CREATE INDEX "MarketingProspect_geoCityId_idx" ON "MarketingProspect"("geoCityId");
CREATE INDEX "MarketingProspect_discoveryRunId_idx" ON "MarketingProspect"("discoveryRunId");
CREATE INDEX "MarketingProspect_sourceExternalId_idx" ON "MarketingProspect"("sourceExternalId");
CREATE INDEX "MarketingProspect_hasContact_idx" ON "MarketingProspect"("hasContact");
CREATE INDEX "MarketingProspect_latitude_longitude_idx" ON "MarketingProspect"("latitude", "longitude");
CREATE INDEX "MarketingProspect_phone_idx" ON "MarketingProspect"("phone");
CREATE INDEX "MarketingProspect_website_idx" ON "MarketingProspect"("website");

ALTER TABLE "MarketingDiscoveryRun"
ADD CONSTRAINT "MarketingDiscoveryRun_cityId_fkey"
FOREIGN KEY ("cityId") REFERENCES "GeoCity"("id")
ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "MarketingDiscoveryRun"
ADD CONSTRAINT "MarketingDiscoveryRun_campaignId_fkey"
FOREIGN KEY ("campaignId") REFERENCES "MarketingCampaign"("id")
ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "MarketingProspect"
ADD CONSTRAINT "MarketingProspect_geoCityId_fkey"
FOREIGN KEY ("geoCityId") REFERENCES "GeoCity"("id")
ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "MarketingProspect"
ADD CONSTRAINT "MarketingProspect_discoveryRunId_fkey"
FOREIGN KEY ("discoveryRunId") REFERENCES "MarketingDiscoveryRun"("id")
ON DELETE SET NULL ON UPDATE CASCADE;