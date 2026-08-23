-- AlterTable
ALTER TABLE "WhatsAppChannel" ADD COLUMN     "wahaInstanceId" TEXT,
ADD COLUMN     "wahaSessionId" TEXT,
ADD COLUMN     "wahaSessionState" TEXT;

-- CreateIndex
CREATE INDEX "WhatsAppChannel_wahaSessionId_idx" ON "WhatsAppChannel"("wahaSessionId");
