ALTER TABLE "ReferralCode"
ADD COLUMN "defaultBenefitCodeId" TEXT;

CREATE INDEX "ReferralCode_defaultBenefitCodeId_idx"
ON "ReferralCode" ("defaultBenefitCodeId");

ALTER TABLE "ReferralCode"
ADD CONSTRAINT "ReferralCode_defaultBenefitCodeId_fkey"
FOREIGN KEY ("defaultBenefitCodeId") REFERENCES "BenefitCode"("id")
ON DELETE SET NULL
ON UPDATE CASCADE;