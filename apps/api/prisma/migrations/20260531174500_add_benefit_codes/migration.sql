-- CreateEnum
CREATE TYPE "BenefitCodeScope" AS ENUM ('SUPERADMIN', 'CAMPAIGN', 'PARTNER', 'INTERNAL');

-- CreateEnum
CREATE TYPE "BenefitCodeStatus" AS ENUM ('ACTIVE', 'INACTIVE', 'EXPIRED', 'REVOKED');

-- CreateTable
CREATE TABLE "BenefitCode" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "benefitTemplateId" TEXT NOT NULL,
    "scope" "BenefitCodeScope" NOT NULL DEFAULT 'SUPERADMIN',
    "status" "BenefitCodeStatus" NOT NULL DEFAULT 'ACTIVE',
    "maxUses" INTEGER,
    "usedCount" INTEGER NOT NULL DEFAULT 0,
    "startsAt" TIMESTAMP(3),
    "expiresAt" TIMESTAMP(3),
    "createdByUserId" TEXT,
    "reason" TEXT,
    "metadataJson" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BenefitCode_pkey" PRIMARY KEY ("id")
);

-- AlterTable
ALTER TABLE "BenefitAssignment" ADD COLUMN "benefitCodeId" TEXT;

-- AddCheck
ALTER TABLE "BenefitCode" ADD CONSTRAINT "BenefitCode_maxUses_check" CHECK ("maxUses" IS NULL OR "usedCount" <= "maxUses");

-- CreateIndex
CREATE UNIQUE INDEX "BenefitCode_code_key" ON "BenefitCode"("code");

-- CreateIndex
CREATE INDEX "BenefitCode_benefitTemplateId_status_idx" ON "BenefitCode"("benefitTemplateId", "status");

-- CreateIndex
CREATE INDEX "BenefitCode_scope_status_idx" ON "BenefitCode"("scope", "status");

-- CreateIndex
CREATE INDEX "BenefitCode_startsAt_expiresAt_idx" ON "BenefitCode"("startsAt", "expiresAt");

-- CreateIndex
CREATE INDEX "BenefitAssignment_benefitCodeId_accountId_idx" ON "BenefitAssignment"("benefitCodeId", "accountId");

-- AddForeignKey
ALTER TABLE "BenefitCode" ADD CONSTRAINT "BenefitCode_benefitTemplateId_fkey" FOREIGN KEY ("benefitTemplateId") REFERENCES "BenefitTemplate"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BenefitAssignment" ADD CONSTRAINT "BenefitAssignment_benefitCodeId_fkey" FOREIGN KEY ("benefitCodeId") REFERENCES "BenefitCode"("id") ON DELETE SET NULL ON UPDATE CASCADE;

