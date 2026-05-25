CREATE TYPE "AppNotificationType" AS ENUM (
    'APPOINTMENT_REQUEST_CREATED',
    'APPOINTMENT_REQUEST_UPDATED',
    'PAYMENT_PENDING',
    'PAYMENT_FAILED',
    'SUBSCRIPTION_PAST_DUE',
    'PUBLIC_CONTACT_RECEIVED',
    'SYSTEM_ALERT_CREATED'
);

CREATE TYPE "AppNotificationSeverity" AS ENUM ('INFO', 'SUCCESS', 'WARNING', 'CRITICAL');
CREATE TYPE "AppNotificationStatus" AS ENUM ('UNREAD', 'READ', 'ARCHIVED', 'RESOLVED');
CREATE TYPE "AppNotificationChannel" AS ENUM ('IN_APP', 'EMAIL', 'SMS', 'WHATSAPP', 'WEB_PUSH');
CREATE TYPE "AppNotificationArea" AS ENUM ('APPOINTMENT_REQUESTS', 'PAYMENTS', 'SYSTEM', 'GENERAL');

CREATE TABLE "AppNotification" (
    "id" TEXT NOT NULL,
    "barberiaId" TEXT,
    "cuentaId" TEXT,
    "userId" TEXT NOT NULL,
    "type" "AppNotificationType" NOT NULL,
    "severity" "AppNotificationSeverity" NOT NULL DEFAULT 'INFO',
    "status" "AppNotificationStatus" NOT NULL DEFAULT 'UNREAD',
    "primaryChannel" "AppNotificationChannel" NOT NULL DEFAULT 'IN_APP',
    "area" "AppNotificationArea" NOT NULL DEFAULT 'GENERAL',
    "title" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "targetUrl" TEXT,
    "entityType" TEXT,
    "entityId" TEXT,
    "metadata" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "readAt" TIMESTAMP(3),
    "archivedAt" TIMESTAMP(3),
    "resolvedAt" TIMESTAMP(3),

    CONSTRAINT "AppNotification_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "AppNotification_userId_status_createdAt_idx" ON "AppNotification"("userId", "status", "createdAt");
CREATE INDEX "AppNotification_barberiaId_status_createdAt_idx" ON "AppNotification"("barberiaId", "status", "createdAt");
CREATE INDEX "AppNotification_cuentaId_status_createdAt_idx" ON "AppNotification"("cuentaId", "status", "createdAt");
CREATE INDEX "AppNotification_area_status_createdAt_idx" ON "AppNotification"("area", "status", "createdAt");
CREATE INDEX "AppNotification_entityType_entityId_idx" ON "AppNotification"("entityType", "entityId");

ALTER TABLE "AppNotification" ADD CONSTRAINT "AppNotification_barberiaId_fkey" FOREIGN KEY ("barberiaId") REFERENCES "Barberia"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "AppNotification" ADD CONSTRAINT "AppNotification_cuentaId_fkey" FOREIGN KEY ("cuentaId") REFERENCES "Cuenta"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "AppNotification" ADD CONSTRAINT "AppNotification_userId_fkey" FOREIGN KEY ("userId") REFERENCES "Usuario"("id") ON DELETE CASCADE ON UPDATE CASCADE;