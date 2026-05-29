DO $$
BEGIN
	IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'PlanBillingCycle') THEN
		CREATE TYPE "PlanBillingCycle" AS ENUM ('MONTHLY', 'ANNUAL');
	END IF;
END $$;

CREATE TABLE IF NOT EXISTS "PlanCatalog" (
		"id" TEXT NOT NULL,
		"code" "AccountPlan" NOT NULL,
		"name" TEXT NOT NULL,
		"description" TEXT,
		"currency" TEXT NOT NULL DEFAULT 'ARS',
		"active" BOOLEAN NOT NULL DEFAULT true,
		"publiclyAvailable" BOOLEAN NOT NULL DEFAULT true,
		"sortOrder" INTEGER NOT NULL DEFAULT 0,
		"maxBranches" INTEGER,
		"maxBarbers" INTEGER,
		"maxUsers" INTEGER,
		"featuresJson" JSONB,
		"createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
		"updatedAt" TIMESTAMP(3) NOT NULL,

		CONSTRAINT "PlanCatalog_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "PlanCatalog_code_key" ON "PlanCatalog"("code");
CREATE INDEX IF NOT EXISTS "PlanCatalog_active_publiclyAvailable_sortOrder_idx" ON "PlanCatalog"("active", "publiclyAvailable", "sortOrder");

CREATE TABLE IF NOT EXISTS "PlanPrice" (
		"id" TEXT NOT NULL,
		"planId" TEXT NOT NULL,
		"billingCycle" "PlanBillingCycle" NOT NULL DEFAULT 'MONTHLY',
		"amount" INTEGER NOT NULL,
		"currency" TEXT NOT NULL,
		"validFrom" TIMESTAMP(3) NOT NULL,
		"validTo" TIMESTAMP(3),
		"createdByUserId" TEXT,
		"createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

		CONSTRAINT "PlanPrice_pkey" PRIMARY KEY ("id")
);

DO $$
BEGIN
	IF EXISTS (
		SELECT 1
		FROM information_schema.tables
		WHERE table_schema = 'public' AND table_name = 'PlanPrice'
	) AND NOT EXISTS (
		SELECT 1
		FROM information_schema.columns
		WHERE table_schema = 'public' AND table_name = 'PlanPrice' AND column_name = 'billingCycle'
	) THEN
		ALTER TABLE "PlanPrice"
		ADD COLUMN "billingCycle" "PlanBillingCycle" NOT NULL DEFAULT 'MONTHLY';
	END IF;
END $$;

DO $$
BEGIN
	IF NOT EXISTS (
		SELECT 1
		FROM information_schema.columns
		WHERE table_schema = 'public' AND table_name = 'AccountSubscription' AND column_name = 'planCatalogId'
	) THEN
		ALTER TABLE "AccountSubscription"
		ADD COLUMN "planCatalogId" TEXT;
	END IF;
END $$;

DROP INDEX IF EXISTS "PlanPrice_planId_validFrom_idx";
DROP INDEX IF EXISTS "PlanPrice_planId_validTo_idx";

CREATE INDEX IF NOT EXISTS "PlanPrice_planId_billingCycle_validFrom_idx" ON "PlanPrice"("planId", "billingCycle", "validFrom");
CREATE INDEX IF NOT EXISTS "PlanPrice_planId_billingCycle_validTo_idx" ON "PlanPrice"("planId", "billingCycle", "validTo");
CREATE INDEX IF NOT EXISTS "AccountSubscription_planCatalogId_idx" ON "AccountSubscription"("planCatalogId");

DO $$
BEGIN
	IF NOT EXISTS (
		SELECT 1 FROM pg_constraint WHERE conname = 'PlanPrice_planId_fkey'
	) THEN
		ALTER TABLE "PlanPrice"
		ADD CONSTRAINT "PlanPrice_planId_fkey"
		FOREIGN KEY ("planId") REFERENCES "PlanCatalog"("id") ON DELETE CASCADE ON UPDATE CASCADE;
	END IF;

	IF NOT EXISTS (
		SELECT 1 FROM pg_constraint WHERE conname = 'PlanPrice_createdByUserId_fkey'
	) THEN
		ALTER TABLE "PlanPrice"
		ADD CONSTRAINT "PlanPrice_createdByUserId_fkey"
		FOREIGN KEY ("createdByUserId") REFERENCES "Usuario"("id") ON DELETE SET NULL ON UPDATE CASCADE;
	END IF;

	IF NOT EXISTS (
		SELECT 1 FROM pg_constraint WHERE conname = 'AccountSubscription_planCatalogId_fkey'
	) THEN
		ALTER TABLE "AccountSubscription"
		ADD CONSTRAINT "AccountSubscription_planCatalogId_fkey"
		FOREIGN KEY ("planCatalogId") REFERENCES "PlanCatalog"("id") ON DELETE SET NULL ON UPDATE CASCADE;
	END IF;
END $$;