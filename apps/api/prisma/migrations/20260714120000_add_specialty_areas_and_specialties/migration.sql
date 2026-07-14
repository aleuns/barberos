-- CreateEnum
CREATE TYPE "SpecialtyStatus" AS ENUM ('ACTIVE', 'INACTIVE');

-- CreateTable
CREATE TABLE "SpecialtyArea" (
    "id" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "status" "SpecialtyStatus" NOT NULL DEFAULT 'ACTIVE',
    "displayOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SpecialtyArea_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Specialty" (
    "id" TEXT NOT NULL,
    "areaId" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "pluralName" TEXT,
    "aliasesJson" JSONB,
    "status" "SpecialtyStatus" NOT NULL DEFAULT 'ACTIVE',
    "displayOrder" INTEGER NOT NULL DEFAULT 0,
    "recommendedPlan" "AccountPlan" DEFAULT 'PROFESSIONAL',
    "benefitCode" TEXT NOT NULL DEFAULT 'LANDING30',
    "campaignCode" TEXT,
    "seoTitle" TEXT,
    "seoDescription" TEXT,
    "heroTitle" TEXT,
    "heroSubtitle" TEXT,
    "positioning" TEXT,
    "painPointsJson" JSONB,
    "adaptedFeaturesJson" JSONB,
    "exampleServicesJson" JSONB,
    "serviceCategoriesJson" JSONB,
    "faqJson" JSONB,
    "canonicalPath" TEXT,
    "sitemapPriority" DOUBLE PRECISION,
    "sitemapChangefreq" TEXT,
    "primaryCtaLabel" TEXT,
    "secondaryCtaLabel" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Specialty_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "SpecialtyArea_slug_key" ON "SpecialtyArea"("slug");

-- CreateIndex
CREATE INDEX "SpecialtyArea_status_displayOrder_idx" ON "SpecialtyArea"("status", "displayOrder");

-- CreateIndex
CREATE UNIQUE INDEX "Specialty_slug_key" ON "Specialty"("slug");

-- CreateIndex
CREATE INDEX "Specialty_areaId_status_displayOrder_idx" ON "Specialty"("areaId", "status", "displayOrder");

-- AddForeignKey
ALTER TABLE "Specialty" ADD CONSTRAINT "Specialty_areaId_fkey" FOREIGN KEY ("areaId") REFERENCES "SpecialtyArea"("id") ON DELETE RESTRICT ON UPDATE CASCADE;