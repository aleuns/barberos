-- Reconcile schema changes that existed in schema.prisma but were not represented
-- by the published migration chain. Every operation is safe to replay against an
-- environment that already received these changes through a historical db push.

DO $$
BEGIN
  CREATE TYPE "AccountDeletionSource" AS ENUM ('CUSTOMER', 'SUPERADMIN', 'SYSTEM');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END
$$;

DO $$
BEGIN
  CREATE TYPE "SubscriptionEventType" AS ENUM (
    'PLAN_CREATED',
    'PAYMENT_PENDING',
    'PAYMENT_APPROVED',
    'PAYMENT_FAILED',
    'PLAN_UPGRADED',
    'PLAN_DOWNGRADED_SCHEDULED',
    'PLAN_DOWNGRADED_APPLIED',
    'PLAN_PAUSED',
    'PLAN_REACTIVATED',
    'CANCELLATION_REQUESTED',
    'CANCELLATION_APPLIED',
    'ACCOUNT_SOFT_DELETED',
    'ACCOUNT_RESTORED',
    'REACTIVATED_BY_SUPERADMIN'
  );
EXCEPTION
  WHEN duplicate_object THEN NULL;
END
$$;

ALTER TYPE "AccountPlanChangeStatus" ADD VALUE IF NOT EXISTS 'PAUSE_SCHEDULED';
ALTER TYPE "AccountSubscriptionStatus" ADD VALUE IF NOT EXISTS 'PAUSED';
ALTER TYPE "PaymentProvider" ADD VALUE IF NOT EXISTS 'REBILL';
ALTER TYPE "PaymentProviderReferenceType" ADD VALUE IF NOT EXISTS 'REBILL_SUBSCRIPTION';

ALTER TABLE "AccountSubscription"
  ADD COLUMN IF NOT EXISTS "changeReason" TEXT,
  ADD COLUMN IF NOT EXISTS "currentPeriodEnd" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "currentPeriodStart" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "pauseRequestedAt" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "pausedAt" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "planCurrencyAtSubscription" TEXT,
  ADD COLUMN IF NOT EXISTS "planPriceAtSubscription" INTEGER,
  ADD COLUMN IF NOT EXISTS "previousProviderReferenceId" TEXT,
  ADD COLUMN IF NOT EXISTS "replacementProviderReferenceId" TEXT;

ALTER TABLE "Barbero"
  ADD COLUMN IF NOT EXISTS "especialidades" TEXT,
  ADD COLUMN IF NOT EXISTS "facebookUrl" TEXT,
  ADD COLUMN IF NOT EXISTS "instagramUrl" TEXT,
  ADD COLUMN IF NOT EXISTS "tiktokUrl" TEXT;

ALTER TABLE "Cuenta"
  ADD COLUMN IF NOT EXISTS "canBeRestored" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS "deletedAt" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "deletedBy" TEXT,
  ADD COLUMN IF NOT EXISTS "deletionReason" TEXT,
  ADD COLUMN IF NOT EXISTS "deletionRequestedAt" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "deletionSource" "AccountDeletionSource";

ALTER TABLE "MarketingProspect"
  ADD COLUMN IF NOT EXISTS "facebookUrl" TEXT,
  ADD COLUMN IF NOT EXISTS "presentation" TEXT,
  ADD COLUMN IF NOT EXISTS "tiktokUrl" TEXT;

ALTER TABLE "Usuario"
  ADD COLUMN IF NOT EXISTS "phone" TEXT,
  ADD COLUMN IF NOT EXISTS "phoneVerificationRequestedAt" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "phoneVerifiedAt" TIMESTAMP(3);

CREATE TABLE IF NOT EXISTS "SubscriptionEvent" (
  "id" TEXT NOT NULL,
  "accountId" TEXT NOT NULL,
  "subscriptionId" TEXT,
  "eventType" "SubscriptionEventType" NOT NULL,
  "fromPlanCode" "AccountPlan",
  "toPlanCode" "AccountPlan",
  "amount" INTEGER,
  "currency" TEXT,
  "proratedAmount" INTEGER,
  "creditAmount" INTEGER,
  "provider" "PaymentProvider",
  "providerReferenceId" TEXT,
  "metadataJson" JSONB,
  "performedByUserId" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "SubscriptionEvent_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "SubscriptionEvent_accountId_createdAt_idx"
  ON "SubscriptionEvent"("accountId", "createdAt");
CREATE INDEX IF NOT EXISTS "SubscriptionEvent_subscriptionId_createdAt_idx"
  ON "SubscriptionEvent"("subscriptionId", "createdAt");
CREATE INDEX IF NOT EXISTS "SubscriptionEvent_eventType_createdAt_idx"
  ON "SubscriptionEvent"("eventType", "createdAt");
CREATE INDEX IF NOT EXISTS "AccountSubscription_currentPeriodEnd_idx"
  ON "AccountSubscription"("currentPeriodEnd");
CREATE INDEX IF NOT EXISTS "Cuenta_isActive_deletedAt_idx"
  ON "Cuenta"("isActive", "deletedAt");
CREATE INDEX IF NOT EXISTS "MarketingOutreachQueueItem_messageTemplateId_idx"
  ON "MarketingOutreachQueueItem"("messageTemplateId");

DROP INDEX IF EXISTS "MarketingAttribution_specialtySlug_createdAt_idx";

ALTER TABLE "BarberAccess" ALTER COLUMN "updatedAt" DROP DEFAULT;
ALTER TABLE "BarberInvitation" ALTER COLUMN "updatedAt" DROP DEFAULT;
ALTER TABLE "ReferralPointLedger" ALTER COLUMN "updatedAt" DROP DEFAULT;
ALTER TABLE "ReferralReferrer" ALTER COLUMN "updatedAt" DROP DEFAULT;
ALTER TABLE "ReferralRewardPolicy" ALTER COLUMN "updatedAt" DROP DEFAULT;
ALTER TABLE "WhatsAppBookingSession" ALTER COLUMN "updatedAt" DROP DEFAULT;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'Cuenta_plan_fkey'
      AND conrelid = '"Cuenta"'::regclass
  ) THEN
    ALTER TABLE "Cuenta"
      ADD CONSTRAINT "Cuenta_plan_fkey"
      FOREIGN KEY ("plan") REFERENCES "PlanCatalog"("code")
      ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
END
$$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'SubscriptionEvent_accountId_fkey'
      AND conrelid = '"SubscriptionEvent"'::regclass
  ) THEN
    ALTER TABLE "SubscriptionEvent"
      ADD CONSTRAINT "SubscriptionEvent_accountId_fkey"
      FOREIGN KEY ("accountId") REFERENCES "Cuenta"("id")
      ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'SubscriptionEvent_subscriptionId_fkey'
      AND conrelid = '"SubscriptionEvent"'::regclass
  ) THEN
    ALTER TABLE "SubscriptionEvent"
      ADD CONSTRAINT "SubscriptionEvent_subscriptionId_fkey"
      FOREIGN KEY ("subscriptionId") REFERENCES "AccountSubscription"("id")
      ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'SubscriptionEvent_performedByUserId_fkey'
      AND conrelid = '"SubscriptionEvent"'::regclass
  ) THEN
    ALTER TABLE "SubscriptionEvent"
      ADD CONSTRAINT "SubscriptionEvent_performedByUserId_fkey"
      FOREIGN KEY ("performedByUserId") REFERENCES "Usuario"("id")
      ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END
$$;

DO $$
BEGIN
  IF to_regclass('"ProfessionalAvailability_barberiaId_professionalId_dayOfWeek_id"') IS NOT NULL
     AND to_regclass('"ProfessionalAvailability_barberiaId_professionalId_dayOfWee_idx"') IS NULL THEN
    ALTER INDEX "ProfessionalAvailability_barberiaId_professionalId_dayOfWeek_id"
      RENAME TO "ProfessionalAvailability_barberiaId_professionalId_dayOfWee_idx";
  END IF;

  IF to_regclass('"ProfessionalAvailability_professionalId_dayOfWeek_startTime_end"') IS NOT NULL
     AND to_regclass('"ProfessionalAvailability_professionalId_dayOfWeek_startTime_key"') IS NULL THEN
    ALTER INDEX "ProfessionalAvailability_professionalId_dayOfWeek_startTime_end"
      RENAME TO "ProfessionalAvailability_professionalId_dayOfWeek_startTime_key";
  END IF;

  IF to_regclass('"PublicBookingAccessToken_publicBookingRequestId_purpose_revoked"') IS NOT NULL
     AND to_regclass('"PublicBookingAccessToken_publicBookingRequestId_purpose_rev_idx"') IS NULL THEN
    ALTER INDEX "PublicBookingAccessToken_publicBookingRequestId_purpose_revoked"
      RENAME TO "PublicBookingAccessToken_publicBookingRequestId_purpose_rev_idx";
  END IF;

  IF to_regclass('"ServicePresetApplication_barberiaId_presetId_presetVersion_conf"') IS NOT NULL
     AND to_regclass('"ServicePresetApplication_barberiaId_presetId_presetVersion__idx"') IS NULL THEN
    ALTER INDEX "ServicePresetApplication_barberiaId_presetId_presetVersion_conf"
      RENAME TO "ServicePresetApplication_barberiaId_presetId_presetVersion__idx";
  END IF;

  IF to_regclass('"WhatsAppBookingSession_barberiaId_selectedSucursalId_selectedSe"') IS NOT NULL
     AND to_regclass('"WhatsAppBookingSession_barberiaId_selectedSucursalId_select_idx"') IS NULL THEN
    ALTER INDEX "WhatsAppBookingSession_barberiaId_selectedSucursalId_selectedSe"
      RENAME TO "WhatsAppBookingSession_barberiaId_selectedSucursalId_select_idx";
  END IF;
END
$$;
