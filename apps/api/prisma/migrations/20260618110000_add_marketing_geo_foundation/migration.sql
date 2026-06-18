CREATE TYPE "MarketingMarketTier" AS ENUM ('MICRO', 'SMALL', 'MEDIUM', 'LARGE', 'STRATEGIC');

CREATE TYPE "MarketingCityDiscoveryStatus" AS ENUM ('NOT_DISCOVERED', 'DISCOVERY_RUNNING', 'IMPORTED', 'FAILED');

CREATE TYPE "MarketingCityOutreachStatus" AS ENUM ('NOT_STARTED', 'READY', 'CONTACTING', 'PAUSED', 'EXHAUSTED');

ALTER TYPE "MarketingProspectSource" ADD VALUE IF NOT EXISTS 'GOOGLE_PLACES';

CREATE TABLE "GeoProvince" (
  "id" TEXT NOT NULL,
  "countryCode" TEXT NOT NULL DEFAULT 'AR',
  "code" TEXT,
  "name" TEXT NOT NULL,
  "slug" TEXT NOT NULL,
  "georefId" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,

  CONSTRAINT "GeoProvince_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "GeoCity" (
  "id" TEXT NOT NULL,
  "countryCode" TEXT NOT NULL DEFAULT 'AR',
  "provinceId" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "slug" TEXT NOT NULL,
  "georefId" TEXT,
  "indecCode" TEXT,
  "population" INTEGER,
  "populationYear" INTEGER,
  "populationSource" TEXT,
  "eligibleForLaunch" BOOLEAN NOT NULL DEFAULT false,
  "marketTier" "MarketingMarketTier" NOT NULL DEFAULT 'SMALL',
  "latitude" DOUBLE PRECISION,
  "longitude" DOUBLE PRECISION,
  "discoveryStatus" "MarketingCityDiscoveryStatus" NOT NULL DEFAULT 'NOT_DISCOVERED',
  "discoveredAt" TIMESTAMP(3),
  "discoveryForcedAt" TIMESTAMP(3),
  "discoveryRunCount" INTEGER NOT NULL DEFAULT 0,
  "outreachStatus" "MarketingCityOutreachStatus" NOT NULL DEFAULT 'NOT_STARTED',
  "outreachStartedAt" TIMESTAMP(3),
  "outreachExhaustedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,

  CONSTRAINT "GeoCity_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "GeoProvince_slug_key" ON "GeoProvince"("slug");
CREATE INDEX "GeoProvince_countryCode_idx" ON "GeoProvince"("countryCode");
CREATE INDEX "GeoProvince_name_idx" ON "GeoProvince"("name");

CREATE UNIQUE INDEX "GeoCity_provinceId_slug_key" ON "GeoCity"("provinceId", "slug");
CREATE INDEX "GeoCity_eligibleForLaunch_idx" ON "GeoCity"("eligibleForLaunch");
CREATE INDEX "GeoCity_population_idx" ON "GeoCity"("population");
CREATE INDEX "GeoCity_discoveryStatus_idx" ON "GeoCity"("discoveryStatus");
CREATE INDEX "GeoCity_outreachStatus_idx" ON "GeoCity"("outreachStatus");
CREATE INDEX "GeoCity_latitude_longitude_idx" ON "GeoCity"("latitude", "longitude");

ALTER TABLE "GeoCity"
ADD CONSTRAINT "GeoCity_provinceId_fkey"
FOREIGN KEY ("provinceId") REFERENCES "GeoProvince"("id")
ON DELETE RESTRICT ON UPDATE CASCADE;