CREATE TYPE "BenefitTemplateKind" AS ENUM ('ACCESS_OVERLAY');
CREATE TYPE "BenefitAssignmentStatus" AS ENUM ('ACTIVE', 'REVOKED', 'EXPIRED');
CREATE TYPE "AccountAccessOverlayStatus" AS ENUM ('ACTIVE', 'REVOKED', 'EXPIRED');

CREATE TABLE "BenefitTemplate" (
  "id" TEXT NOT NULL,
  "code" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "description" TEXT,
  "kind" "BenefitTemplateKind" NOT NULL DEFAULT 'ACCESS_OVERLAY',
  "active" BOOLEAN NOT NULL DEFAULT true,
  "accessStatus" "AccountSubscriptionStatus" NOT NULL DEFAULT 'ACTIVE',
  "effectivePlan" "AccountPlan",
  "allowsPermanent" BOOLEAN NOT NULL DEFAULT false,
  "defaultDurationDays" INTEGER,
  "createdByUserId" TEXT,
  "updatedByUserId" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "BenefitTemplate_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "BenefitAssignment" (
  "id" TEXT NOT NULL,
  "templateId" TEXT NOT NULL,
  "accountId" TEXT NOT NULL,
  "status" "BenefitAssignmentStatus" NOT NULL DEFAULT 'ACTIVE',
  "note" TEXT,
  "startsAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "endsAt" TIMESTAMP(3),
  "permanent" BOOLEAN NOT NULL DEFAULT false,
  "grantedByUserId" TEXT NOT NULL,
  "revokedAt" TIMESTAMP(3),
  "revokedByUserId" TEXT,
  "revokeReason" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "BenefitAssignment_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "AccountAccessOverlay" (
  "id" TEXT NOT NULL,
  "accountId" TEXT NOT NULL,
  "benefitAssignmentId" TEXT NOT NULL,
  "status" "AccountAccessOverlayStatus" NOT NULL DEFAULT 'ACTIVE',
  "displayName" TEXT NOT NULL,
  "reasonCode" TEXT NOT NULL,
  "accessStatus" "AccountSubscriptionStatus" NOT NULL DEFAULT 'ACTIVE',
  "effectivePlan" "AccountPlan",
  "startsAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "endsAt" TIMESTAMP(3),
  "permanent" BOOLEAN NOT NULL DEFAULT false,
  "revokedAt" TIMESTAMP(3),
  "metadataJson" JSONB,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "AccountAccessOverlay_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "BenefitTemplate_code_key" ON "BenefitTemplate"("code");
CREATE INDEX "BenefitTemplate_active_kind_idx" ON "BenefitTemplate"("active", "kind");
CREATE INDEX "BenefitAssignment_accountId_status_startsAt_endsAt_idx" ON "BenefitAssignment"("accountId", "status", "startsAt", "endsAt");
CREATE INDEX "BenefitAssignment_templateId_status_idx" ON "BenefitAssignment"("templateId", "status");
CREATE UNIQUE INDEX "AccountAccessOverlay_benefitAssignmentId_key" ON "AccountAccessOverlay"("benefitAssignmentId");
CREATE INDEX "AccountAccessOverlay_accountId_status_startsAt_endsAt_idx" ON "AccountAccessOverlay"("accountId", "status", "startsAt", "endsAt");

ALTER TABLE "BenefitAssignment"
  ADD CONSTRAINT "BenefitAssignment_templateId_fkey"
  FOREIGN KEY ("templateId") REFERENCES "BenefitTemplate"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "BenefitAssignment"
  ADD CONSTRAINT "BenefitAssignment_accountId_fkey"
  FOREIGN KEY ("accountId") REFERENCES "Cuenta"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "AccountAccessOverlay"
  ADD CONSTRAINT "AccountAccessOverlay_accountId_fkey"
  FOREIGN KEY ("accountId") REFERENCES "Cuenta"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "AccountAccessOverlay"
  ADD CONSTRAINT "AccountAccessOverlay_benefitAssignmentId_fkey"
  FOREIGN KEY ("benefitAssignmentId") REFERENCES "BenefitAssignment"("id") ON DELETE CASCADE ON UPDATE CASCADE;
