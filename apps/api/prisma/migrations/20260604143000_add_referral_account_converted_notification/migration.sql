ALTER TYPE "AppNotificationType" ADD VALUE IF NOT EXISTS 'REFERRAL_ACCOUNT_CONVERTED';
ALTER TYPE "AppNotificationArea" ADD VALUE IF NOT EXISTS 'REFERRALS';

CREATE INDEX IF NOT EXISTS "AppNotification_type_entityType_entityId_userId_idx"
ON "AppNotification"("type", "entityType", "entityId", "userId");
