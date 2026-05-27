ALTER TABLE "Barbero"
ADD COLUMN "usuarioId" TEXT;

UPDATE "Barbero" AS b
SET "usuarioId" = ub."usuarioId"
FROM "UsuarioBarberia" AS ub
JOIN "Usuario" AS u
  ON u."id" = ub."usuarioId"
WHERE ub."barberiaId" = b."barberiaId"
  AND ub."rol" = 'BARBERO'
  AND b."usuarioId" IS NULL
  AND b."email" IS NOT NULL
  AND lower(u."email") = lower(b."email");

CREATE INDEX "Barbero_usuarioId_idx"
ON "Barbero"("usuarioId");

ALTER TABLE "Barbero"
ADD CONSTRAINT "Barbero_usuarioId_fkey"
FOREIGN KEY ("usuarioId") REFERENCES "Usuario"("id") ON DELETE SET NULL ON UPDATE CASCADE;