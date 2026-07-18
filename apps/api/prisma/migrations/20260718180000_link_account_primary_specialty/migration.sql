ALTER TABLE "Cuenta"
ADD COLUMN "primarySpecialtyId" TEXT;

ALTER TABLE "MarketingAttribution"
ADD COLUMN "acquisitionSiteId" TEXT;

CREATE INDEX "Cuenta_primarySpecialtyId_idx"
ON "Cuenta"("primarySpecialtyId");

CREATE INDEX "MarketingAttribution_acquisitionSiteId_createdAt_idx"
ON "MarketingAttribution"("acquisitionSiteId", "createdAt");

ALTER TABLE "Cuenta"
ADD CONSTRAINT "Cuenta_primarySpecialtyId_fkey"
FOREIGN KEY ("primarySpecialtyId") REFERENCES "Specialty"("id")
ON DELETE SET NULL ON UPDATE CASCADE;
