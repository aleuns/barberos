CREATE TYPE "PlanBillingCycle" AS ENUM ('MONTHLY', 'ANNUAL');

ALTER TABLE "PlanPrice"
ADD COLUMN "billingCycle" "PlanBillingCycle" NOT NULL DEFAULT 'MONTHLY';

DROP INDEX IF EXISTS "PlanPrice_planId_validFrom_idx";
DROP INDEX IF EXISTS "PlanPrice_planId_validTo_idx";

CREATE INDEX "PlanPrice_planId_billingCycle_validFrom_idx" ON "PlanPrice"("planId", "billingCycle", "validFrom");
CREATE INDEX "PlanPrice_planId_billingCycle_validTo_idx" ON "PlanPrice"("planId", "billingCycle", "validTo");