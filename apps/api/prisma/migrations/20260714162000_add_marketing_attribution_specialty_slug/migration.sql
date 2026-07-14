ALTER TABLE "MarketingAttribution"
ADD COLUMN "specialtySlug" TEXT;

CREATE INDEX "MarketingAttribution_specialtySlug_createdAt_idx"
ON "MarketingAttribution"("specialtySlug", "createdAt");