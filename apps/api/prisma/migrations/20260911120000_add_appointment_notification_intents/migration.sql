CREATE TABLE "AppointmentNotificationIntent" (
  "id" TEXT NOT NULL,
  "turnoId" TEXT NOT NULL,
  "barberiaId" TEXT NOT NULL,
  "cuentaId" TEXT NOT NULL,
  "eventType" TEXT NOT NULL,
  "eventKey" TEXT NOT NULL,
  "recipient" TEXT,
  "whatsappChannelId" TEXT,
  "provider" TEXT,
  "status" TEXT NOT NULL DEFAULT 'PENDING',
  "textBody" TEXT,
  "externalMessageId" TEXT,
  "attemptCount" INTEGER NOT NULL DEFAULT 0,
  "nextAttemptAt" TIMESTAMP(3),
  "leaseOwner" TEXT,
  "leaseExpiresAt" TIMESTAMP(3),
  "lastError" TEXT,
  "sentAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "AppointmentNotificationIntent_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "AppointmentNotificationIntent_eventKey_key" ON "AppointmentNotificationIntent"("eventKey");
CREATE INDEX "AppointmentNotificationIntent_barberiaId_status_nextAttemptAt_idx" ON "AppointmentNotificationIntent"("barberiaId", "status", "nextAttemptAt");
CREATE INDEX "AppointmentNotificationIntent_turnoId_eventType_idx" ON "AppointmentNotificationIntent"("turnoId", "eventType");
ALTER TABLE "AppointmentNotificationIntent" ADD CONSTRAINT "AppointmentNotificationIntent_turnoId_fkey" FOREIGN KEY ("turnoId") REFERENCES "Turno"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "AppointmentNotificationIntent" ADD CONSTRAINT "AppointmentNotificationIntent_barberiaId_fkey" FOREIGN KEY ("barberiaId") REFERENCES "Barberia"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "AppointmentNotificationIntent" ADD CONSTRAINT "AppointmentNotificationIntent_whatsappChannelId_fkey" FOREIGN KEY ("whatsappChannelId") REFERENCES "WhatsAppChannel"("id") ON DELETE SET NULL ON UPDATE CASCADE;
