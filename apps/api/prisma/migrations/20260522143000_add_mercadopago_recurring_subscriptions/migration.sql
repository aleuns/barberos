-- CreateEnum
CREATE TYPE "PaymentProviderReferenceType" AS ENUM ('CHECKOUT_PREFERENCE', 'PREAPPROVAL');

-- CreateEnum
CREATE TYPE "AccountPlanChangeStatus" AS ENUM ('NONE', 'UPGRADE_PENDING', 'DOWNGRADE_SCHEDULED', 'CANCELLATION_SCHEDULED', 'CANCELLED', 'REACTIVATION_PENDING');

-- CreateEnum
CREATE TYPE "AccountSubscriptionChangeType" AS ENUM ('UPGRADE', 'DOWNGRADE', 'CANCELLATION', 'REACTIVATION', 'WEBHOOK_SYNC', 'PAYMENT_APPROVED', 'PAYMENT_FAILED', 'REPLACED');

-- AlterTable
ALTER TABLE "AccountSubscription"
ADD COLUMN     "providerReferenceType" "PaymentProviderReferenceType",
ADD COLUMN     "lastPaymentStatus" TEXT,
ADD COLUMN     "lastPaymentAt" TIMESTAMP(3),
ADD COLUMN     "cancelledAt" TIMESTAMP(3),
ADD COLUMN     "changeStatus" "AccountPlanChangeStatus" NOT NULL DEFAULT 'NONE',
ADD COLUMN     "pendingPlan" "AccountPlan",
ADD COLUMN     "changeEffectiveAt" TIMESTAMP(3),
ADD COLUMN     "cancelAtPeriodEnd" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "recurringAmount" INTEGER,
ADD COLUMN     "recurringCurrency" TEXT,
ADD COLUMN     "recurringInterval" INTEGER,
ADD COLUMN     "recurringIntervalUnit" TEXT;

-- CreateTable
CREATE TABLE "AccountSubscriptionChange" (
    "id" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "subscriptionId" TEXT,
    "type" "AccountSubscriptionChangeType" NOT NULL,
    "status" "AccountPlanChangeStatus",
    "fromPlan" "AccountPlan",
    "toPlan" "AccountPlan",
    "fromProviderReferenceId" TEXT,
    "toProviderReferenceId" TEXT,
    "effectiveAt" TIMESTAMP(3),
    "note" TEXT,
    "payloadJson" JSONB,
    "processedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AccountSubscriptionChange_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PaymentWebhookEvent" (
    "id" TEXT NOT NULL,
    "provider" "PaymentProvider" NOT NULL,
    "eventType" TEXT,
    "action" TEXT,
    "resourceType" TEXT,
    "resourceId" TEXT,
    "externalReference" TEXT,
    "requestId" TEXT,
    "accountId" TEXT,
    "subscriptionId" TEXT,
    "payloadJson" JSONB,
    "processedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PaymentWebhookEvent_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "AccountSubscription_providerReferenceType_idx" ON "AccountSubscription"("providerReferenceType");

-- CreateIndex
CREATE INDEX "AccountSubscription_providerReferenceId_idx" ON "AccountSubscription"("providerReferenceId");

-- CreateIndex
CREATE INDEX "AccountSubscription_changeStatus_idx" ON "AccountSubscription"("changeStatus");

-- CreateIndex
CREATE INDEX "AccountSubscription_changeEffectiveAt_idx" ON "AccountSubscription"("changeEffectiveAt");

-- CreateIndex
CREATE INDEX "AccountSubscriptionChange_accountId_createdAt_idx" ON "AccountSubscriptionChange"("accountId", "createdAt");

-- CreateIndex
CREATE INDEX "AccountSubscriptionChange_subscriptionId_idx" ON "AccountSubscriptionChange"("subscriptionId");

-- CreateIndex
CREATE INDEX "AccountSubscriptionChange_type_idx" ON "AccountSubscriptionChange"("type");

-- CreateIndex
CREATE INDEX "AccountSubscriptionChange_status_idx" ON "AccountSubscriptionChange"("status");

-- CreateIndex
CREATE INDEX "PaymentWebhookEvent_provider_resourceType_resourceId_idx" ON "PaymentWebhookEvent"("provider", "resourceType", "resourceId");

-- CreateIndex
CREATE INDEX "PaymentWebhookEvent_accountId_idx" ON "PaymentWebhookEvent"("accountId");

-- CreateIndex
CREATE INDEX "PaymentWebhookEvent_subscriptionId_idx" ON "PaymentWebhookEvent"("subscriptionId");

-- CreateIndex
CREATE INDEX "PaymentWebhookEvent_createdAt_idx" ON "PaymentWebhookEvent"("createdAt");

-- AddForeignKey
ALTER TABLE "PaymentWebhookEvent" ADD CONSTRAINT "PaymentWebhookEvent_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "Cuenta"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PaymentWebhookEvent" ADD CONSTRAINT "PaymentWebhookEvent_subscriptionId_fkey" FOREIGN KEY ("subscriptionId") REFERENCES "AccountSubscription"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AccountSubscriptionChange" ADD CONSTRAINT "AccountSubscriptionChange_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "Cuenta"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AccountSubscriptionChange" ADD CONSTRAINT "AccountSubscriptionChange_subscriptionId_fkey" FOREIGN KEY ("subscriptionId") REFERENCES "AccountSubscription"("id") ON DELETE SET NULL ON UPDATE CASCADE;
