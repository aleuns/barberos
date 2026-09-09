CREATE TYPE "BookingOperationStatus" AS ENUM ('PROCESSING', 'CONFIRMED', 'PENDING_APPROVAL', 'SLOT_UNAVAILABLE');

CREATE TABLE "BookingOperation" (
  "id" TEXT NOT NULL,
  "cuentaId" TEXT NOT NULL,
  "barberiaId" TEXT NOT NULL,
  "operationKey" TEXT NOT NULL,
  "origin" TEXT NOT NULL,
  "fingerprint" TEXT NOT NULL,
  "status" "BookingOperationStatus" NOT NULL DEFAULT 'PROCESSING',
  "turnoId" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "BookingOperation_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "BookingOperation_barberiaId_origin_operationKey_key" ON "BookingOperation"("barberiaId", "origin", "operationKey");
CREATE INDEX "BookingOperation_cuentaId_createdAt_idx" ON "BookingOperation"("cuentaId", "createdAt");
CREATE INDEX "BookingOperation_turnoId_idx" ON "BookingOperation"("turnoId");
ALTER TABLE "BookingOperation" ADD CONSTRAINT "BookingOperation_barberiaId_fkey" FOREIGN KEY ("barberiaId") REFERENCES "Barberia"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "BookingOperation" ADD CONSTRAINT "BookingOperation_turnoId_fkey" FOREIGN KEY ("turnoId") REFERENCES "Turno"("id") ON DELETE SET NULL ON UPDATE CASCADE;
