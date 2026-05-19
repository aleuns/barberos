CREATE TYPE "ReferralStatus" AS ENUM ('PENDING', 'ACTIVE', 'POINTS_AWARDED', 'CANCELLED', 'REJECTED');

CREATE TYPE "ReferralPointLedgerType" AS ENUM ('REFERRER_REWARD', 'REFERRED_WELCOME_REWARD', 'ADJUSTMENT', 'REDEEMED', 'REVERSED');

CREATE TABLE "ReferralCode" (
    "id" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ReferralCode_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "Referral" (
    "id" TEXT NOT NULL,
    "referralCodeId" TEXT NOT NULL,
    "referrerAccountId" TEXT NOT NULL,
    "referredAccountId" TEXT NOT NULL,
    "status" "ReferralStatus" NOT NULL DEFAULT 'PENDING',
    "initialPlan" "AccountPlan",
    "awardedPlan" "AccountPlan",
    "referrerAwardedPoints" INTEGER NOT NULL DEFAULT 0,
    "referredAwardedPoints" INTEGER NOT NULL DEFAULT 0,
    "registeredAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "activatedAt" TIMESTAMP(3),
    "referrerPointsAwardedAt" TIMESTAMP(3),
    "referredPointsAwardedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Referral_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "ReferralPointLedger" (
    "id" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "referralId" TEXT,
    "type" "ReferralPointLedgerType" NOT NULL,
    "points" INTEGER NOT NULL,
    "description" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ReferralPointLedger_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "ReferralCode_accountId_key" ON "ReferralCode"("accountId");
CREATE UNIQUE INDEX "ReferralCode_code_key" ON "ReferralCode"("code");
CREATE INDEX "ReferralCode_active_idx" ON "ReferralCode"("active");

CREATE UNIQUE INDEX "Referral_referredAccountId_key" ON "Referral"("referredAccountId");
CREATE INDEX "Referral_referralCodeId_idx" ON "Referral"("referralCodeId");
CREATE INDEX "Referral_referrerAccountId_status_idx" ON "Referral"("referrerAccountId", "status");
CREATE INDEX "Referral_referredAccountId_status_idx" ON "Referral"("referredAccountId", "status");
CREATE INDEX "Referral_registeredAt_idx" ON "Referral"("registeredAt");
CREATE INDEX "Referral_activatedAt_idx" ON "Referral"("activatedAt");

CREATE INDEX "ReferralPointLedger_accountId_createdAt_idx" ON "ReferralPointLedger"("accountId", "createdAt");
CREATE INDEX "ReferralPointLedger_referralId_idx" ON "ReferralPointLedger"("referralId");
CREATE INDEX "ReferralPointLedger_type_createdAt_idx" ON "ReferralPointLedger"("type", "createdAt");

ALTER TABLE "ReferralCode" ADD CONSTRAINT "ReferralCode_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "Cuenta"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "Referral" ADD CONSTRAINT "Referral_referralCodeId_fkey" FOREIGN KEY ("referralCodeId") REFERENCES "ReferralCode"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Referral" ADD CONSTRAINT "Referral_referrerAccountId_fkey" FOREIGN KEY ("referrerAccountId") REFERENCES "Cuenta"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Referral" ADD CONSTRAINT "Referral_referredAccountId_fkey" FOREIGN KEY ("referredAccountId") REFERENCES "Cuenta"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "ReferralPointLedger" ADD CONSTRAINT "ReferralPointLedger_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "Cuenta"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ReferralPointLedger" ADD CONSTRAINT "ReferralPointLedger_referralId_fkey" FOREIGN KEY ("referralId") REFERENCES "Referral"("id") ON DELETE SET NULL ON UPDATE CASCADE;