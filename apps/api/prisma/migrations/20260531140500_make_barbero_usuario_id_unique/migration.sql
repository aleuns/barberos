WITH ranked_barberos AS (
  SELECT
    "id",
    ROW_NUMBER() OVER (
      PARTITION BY "usuarioId"
      ORDER BY "activo" DESC, "createdAt" ASC, "id" ASC
    ) AS row_number
  FROM "Barbero"
  WHERE "usuarioId" IS NOT NULL
)
UPDATE "Barbero"
SET "usuarioId" = NULL
WHERE "id" IN (
  SELECT "id"
  FROM ranked_barberos
  WHERE row_number > 1
);

DROP INDEX IF EXISTS "Barbero_usuarioId_idx";

CREATE UNIQUE INDEX "Barbero_usuarioId_key"
ON "Barbero"("usuarioId");