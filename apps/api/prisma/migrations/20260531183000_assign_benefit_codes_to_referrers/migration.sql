-- Sprint 4E: asignar BenefitCode a referentes
ALTER TABLE "BenefitCode"
ADD COLUMN "assignedReferrerId" TEXT;

CREATE INDEX "BenefitCode_assignedReferrerId_status_idx"
ON "BenefitCode"("assignedReferrerId", "status");

ALTER TABLE "BenefitCode"
ADD CONSTRAINT "BenefitCode_assignedReferrerId_fkey"
FOREIGN KEY ("assignedReferrerId") REFERENCES "ReferralReferrer"("id")
ON DELETE SET NULL ON UPDATE CASCADE;
