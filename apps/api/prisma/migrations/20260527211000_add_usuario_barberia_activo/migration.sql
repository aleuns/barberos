ALTER TABLE "UsuarioBarberia"
ADD COLUMN "activo" BOOLEAN NOT NULL DEFAULT true;

CREATE INDEX "UsuarioBarberia_barberiaId_activo_idx"
ON "UsuarioBarberia"("barberiaId", "activo");
