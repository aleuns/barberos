-- CreateEnum
CREATE TYPE "ReferralReferrerStatus" AS ENUM ('ACTIVE', 'PAUSED', 'ARCHIVED');

-- CreateTable
CREATE TABLE "ReferralReferrer" (
    "id" TEXT NOT NULL,
    "type" "ReferralReferrerType" NOT NULL DEFAULT 'ACCOUNT',
    "accountId" TEXT,
    "displayName" TEXT NOT NULL,
    "publicName" TEXT,
    "email" TEXT,
    "phone" TEXT,
    "status" "ReferralReferrerStatus" NOT NULL DEFAULT 'ACTIVE',
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ReferralReferrer_pkey" PRIMARY KEY ("id")
);

-- Seed account-backed referrers for existing data before wiring mandatory foreign keys.
WITH account_sources AS (
    SELECT DISTINCT "accountId" FROM "ReferralCode" WHERE "accountId" IS NOT NULL
    UNION
    SELECT DISTINCT "referrerAccountId" AS "accountId" FROM "Referral" WHERE "referrerAccountId" IS NOT NULL
    UNION
    SELECT DISTINCT "referrerAccountId" AS "accountId" FROM "ReferralPointLedger" WHERE "referrerAccountId" IS NOT NULL
)
INSERT INTO "ReferralReferrer" (
    "id",
    "type",
    "accountId",
    "displayName",
    "publicName",
    "status",
    "createdAt",
    "updatedAt"
)
SELECT
    CONCAT('legacy-referrer-', source."accountId"),
    'ACCOUNT'::"ReferralReferrerType",
    source."accountId",
    COALESCE(branding."businessName", account."businessName"),
    COALESCE(branding."businessName", account."businessName"),
    'ACTIVE'::"ReferralReferrerStatus",
    CURRENT_TIMESTAMP,
    CURRENT_TIMESTAMP
FROM account_sources source
JOIN "Cuenta" account ON account."id" = source."accountId"
LEFT JOIN "AccountBranding" branding ON branding."accountId" = account."id"
ON CONFLICT ("id") DO NOTHING;

-- Drop and recreate foreign keys to match the new nullable account linkage.
ALTER TABLE "ReferralCode" DROP CONSTRAINT IF EXISTS "ReferralCode_accountId_fkey";
ALTER TABLE "Referral" DROP CONSTRAINT IF EXISTS "Referral_referrerAccountId_fkey";
ALTER TABLE "ReferralPointLedger" DROP CONSTRAINT IF EXISTS "ReferralPointLedger_accountId_fkey";

-- AlterTable
ALTER TABLE "ReferralCode"
    ADD COLUMN "referrerId" TEXT,
    ALTER COLUMN "accountId" DROP NOT NULL;

ALTER TABLE "Referral"
    ADD COLUMN "referrerId" TEXT,
    ALTER COLUMN "referrerAccountId" DROP NOT NULL;

ALTER TABLE "ReferralPointLedger"
    ADD COLUMN "referrerId" TEXT,
    ALTER COLUMN "accountId" DROP NOT NULL;

-- Backfill the new referrer linkage across referral storage.
UPDATE "ReferralCode" code
SET "referrerId" = referrer."id"
FROM "ReferralReferrer" referrer
WHERE referrer."accountId" = code."accountId"
  AND code."referrerId" IS NULL;

UPDATE "Referral" referral
SET "referrerId" = COALESCE(
  code."referrerId",
  (
    SELECT referrer."id"
    FROM "ReferralReferrer" referrer
    WHERE referrer."accountId" = referral."referrerAccountId"
    LIMIT 1
  )
)
FROM "ReferralCode" code
WHERE code."id" = referral."referralCodeId"
  AND referral."referrerId" IS NULL;

UPDATE "ReferralPointLedger" ledger
SET "referrerId" = COALESCE(
  (
    SELECT referral."referrerId"
    FROM "Referral" referral
    WHERE referral."id" = ledger."referralId"
    LIMIT 1
  ),
  (
    SELECT referrer."id"
    FROM "ReferralReferrer" referrer
    WHERE referrer."accountId" = ledger."referrerAccountId"
    LIMIT 1
  ),
  (
    SELECT referrer."id"
    FROM "ReferralReferrer" referrer
    WHERE referrer."accountId" = ledger."accountId"
      AND ledger."type" = 'REFERRER_REWARD'
    LIMIT 1
  )
)
WHERE ledger."referrerId" IS NULL;

UPDATE "ReferralPointLedger" ledger
SET "referrerId" = referrer."id"
FROM "ReferralReferrer" referrer
WHERE ledger."referrerId" IS NULL
  AND (
    referrer."accountId" = ledger."referrerAccountId"
    OR (ledger."type" = 'REFERRER_REWARD' AND referrer."accountId" = ledger."accountId")
  );

ALTER TABLE "ReferralCode"
    ALTER COLUMN "referrerId" SET NOT NULL;

ALTER TABLE "Referral"
    ALTER COLUMN "referrerId" SET NOT NULL;

-- DropIndex
DROP INDEX IF EXISTS "ReferralCode_accountId_key";

-- CreateIndex
CREATE UNIQUE INDEX "ReferralReferrer_accountId_key" ON "ReferralReferrer"("accountId");
CREATE INDEX "ReferralReferrer_type_status_idx" ON "ReferralReferrer"("type", "status");
CREATE INDEX "ReferralReferrer_displayName_idx" ON "ReferralReferrer"("displayName");
CREATE INDEX "ReferralReferrer_email_idx" ON "ReferralReferrer"("email");
CREATE INDEX "ReferralCode_referrerId_active_idx" ON "ReferralCode"("referrerId", "active");
CREATE INDEX "ReferralCode_accountId_idx" ON "ReferralCode"("accountId");
CREATE INDEX "Referral_referrerId_status_idx" ON "Referral"("referrerId", "status");
CREATE INDEX "ReferralPointLedger_referrerId_createdAt_idx" ON "ReferralPointLedger"("referrerId", "createdAt");

-- AddForeignKey
ALTER TABLE "ReferralReferrer" ADD CONSTRAINT "ReferralReferrer_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "Cuenta"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "ReferralCode" ADD CONSTRAINT "ReferralCode_referrerId_fkey" FOREIGN KEY ("referrerId") REFERENCES "ReferralReferrer"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ReferralCode" ADD CONSTRAINT "ReferralCode_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "Cuenta"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "Referral" ADD CONSTRAINT "Referral_referrerId_fkey" FOREIGN KEY ("referrerId") REFERENCES "ReferralReferrer"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Referral" ADD CONSTRAINT "Referral_referrerAccountId_fkey" FOREIGN KEY ("referrerAccountId") REFERENCES "Cuenta"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "ReferralPointLedger" ADD CONSTRAINT "ReferralPointLedger_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "Cuenta"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "ReferralPointLedger" ADD CONSTRAINT "ReferralPointLedger_referrerId_fkey" FOREIGN KEY ("referrerId") REFERENCES "ReferralReferrer"("id") ON DELETE SET NULL ON UPDATE CASCADE;
