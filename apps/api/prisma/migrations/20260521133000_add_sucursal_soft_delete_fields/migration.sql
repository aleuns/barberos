ALTER TABLE "Sucursal"
ADD COLUMN "deleted" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "deletedAt" TIMESTAMP(3);

CREATE INDEX "Sucursal_barberiaId_deleted_idx" ON "Sucursal"("barberiaId", "deleted");