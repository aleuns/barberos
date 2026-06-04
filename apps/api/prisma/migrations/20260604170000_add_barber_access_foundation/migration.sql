CREATE TYPE "BarberAccessStatus" AS ENUM ('ACTIVE', 'REVOKED');
CREATE TYPE "BarberAccessSource" AS ENUM ('INVITATION', 'MANUAL_LINK', 'BACKFILL');
CREATE TYPE "BarberInvitationStatus" AS ENUM ('PENDING', 'ACCEPTED', 'EXPIRED', 'REVOKED');

DROP INDEX IF EXISTS "Barbero_usuarioId_key";
CREATE INDEX IF NOT EXISTS "Barbero_usuarioId_idx" ON "Barbero"("usuarioId");

CREATE TABLE "BarberInvitation" (
    "id" TEXT NOT NULL,
    "cuentaId" TEXT,
    "barberiaId" TEXT NOT NULL,
    "sucursalId" TEXT,
    "barberId" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "status" "BarberInvitationStatus" NOT NULL DEFAULT 'PENDING',
    "tokenHash" TEXT NOT NULL,
    "invitedByUserId" TEXT NOT NULL,
    "acceptedByUserId" TEXT,
    "supersededByInvitationId" TEXT,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "lastSentAt" TIMESTAMP(3),
    "acceptedAt" TIMESTAMP(3),
    "revokedAt" TIMESTAMP(3),
    "revokeReason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BarberInvitation_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "BarberAccess" (
    "id" TEXT NOT NULL,
    "cuentaId" TEXT,
    "barberiaId" TEXT NOT NULL,
    "sucursalId" TEXT,
    "barberId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "status" "BarberAccessStatus" NOT NULL DEFAULT 'ACTIVE',
    "source" "BarberAccessSource" NOT NULL DEFAULT 'MANUAL_LINK',
    "invitedEmail" TEXT,
    "invitedByUserId" TEXT,
    "linkedByUserId" TEXT,
    "invitationId" TEXT,
    "activatedAt" TIMESTAMP(3),
    "revokedAt" TIMESTAMP(3),
    "revokeReason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BarberAccess_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "BarberInvitation_tokenHash_key" ON "BarberInvitation"("tokenHash");

CREATE INDEX "BarberInvitation_cuentaId_status_createdAt_idx" ON "BarberInvitation"("cuentaId", "status", "createdAt");
CREATE INDEX "BarberInvitation_barberiaId_status_createdAt_idx" ON "BarberInvitation"("barberiaId", "status", "createdAt");
CREATE INDEX "BarberInvitation_sucursalId_status_createdAt_idx" ON "BarberInvitation"("sucursalId", "status", "createdAt");
CREATE INDEX "BarberInvitation_barberId_status_createdAt_idx" ON "BarberInvitation"("barberId", "status", "createdAt");
CREATE INDEX "BarberInvitation_email_status_createdAt_idx" ON "BarberInvitation"("email", "status", "createdAt");
CREATE INDEX "BarberInvitation_invitedByUserId_createdAt_idx" ON "BarberInvitation"("invitedByUserId", "createdAt");
CREATE INDEX "BarberInvitation_acceptedByUserId_createdAt_idx" ON "BarberInvitation"("acceptedByUserId", "createdAt");

CREATE INDEX "BarberAccess_cuentaId_status_createdAt_idx" ON "BarberAccess"("cuentaId", "status", "createdAt");
CREATE INDEX "BarberAccess_barberiaId_status_createdAt_idx" ON "BarberAccess"("barberiaId", "status", "createdAt");
CREATE INDEX "BarberAccess_sucursalId_status_createdAt_idx" ON "BarberAccess"("sucursalId", "status", "createdAt");
CREATE INDEX "BarberAccess_barberId_status_createdAt_idx" ON "BarberAccess"("barberId", "status", "createdAt");
CREATE INDEX "BarberAccess_userId_status_createdAt_idx" ON "BarberAccess"("userId", "status", "createdAt");
CREATE INDEX "BarberAccess_invitationId_idx" ON "BarberAccess"("invitationId");

ALTER TABLE "BarberInvitation"
  ADD CONSTRAINT "BarberInvitation_cuentaId_fkey"
  FOREIGN KEY ("cuentaId") REFERENCES "Cuenta"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "BarberInvitation"
  ADD CONSTRAINT "BarberInvitation_barberiaId_fkey"
  FOREIGN KEY ("barberiaId") REFERENCES "Barberia"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "BarberInvitation"
  ADD CONSTRAINT "BarberInvitation_sucursalId_fkey"
  FOREIGN KEY ("sucursalId") REFERENCES "Sucursal"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "BarberInvitation"
  ADD CONSTRAINT "BarberInvitation_barberId_fkey"
  FOREIGN KEY ("barberId") REFERENCES "Barbero"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "BarberInvitation"
  ADD CONSTRAINT "BarberInvitation_invitedByUserId_fkey"
  FOREIGN KEY ("invitedByUserId") REFERENCES "Usuario"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "BarberInvitation"
  ADD CONSTRAINT "BarberInvitation_acceptedByUserId_fkey"
  FOREIGN KEY ("acceptedByUserId") REFERENCES "Usuario"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "BarberAccess"
  ADD CONSTRAINT "BarberAccess_cuentaId_fkey"
  FOREIGN KEY ("cuentaId") REFERENCES "Cuenta"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "BarberAccess"
  ADD CONSTRAINT "BarberAccess_barberiaId_fkey"
  FOREIGN KEY ("barberiaId") REFERENCES "Barberia"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "BarberAccess"
  ADD CONSTRAINT "BarberAccess_sucursalId_fkey"
  FOREIGN KEY ("sucursalId") REFERENCES "Sucursal"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "BarberAccess"
  ADD CONSTRAINT "BarberAccess_barberId_fkey"
  FOREIGN KEY ("barberId") REFERENCES "Barbero"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "BarberAccess"
  ADD CONSTRAINT "BarberAccess_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "Usuario"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "BarberAccess"
  ADD CONSTRAINT "BarberAccess_invitedByUserId_fkey"
  FOREIGN KEY ("invitedByUserId") REFERENCES "Usuario"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "BarberAccess"
  ADD CONSTRAINT "BarberAccess_linkedByUserId_fkey"
  FOREIGN KEY ("linkedByUserId") REFERENCES "Usuario"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "BarberAccess"
  ADD CONSTRAINT "BarberAccess_invitationId_fkey"
  FOREIGN KEY ("invitationId") REFERENCES "BarberInvitation"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Prisma no modela índices únicos parciales con la precisión necesaria para
-- expresar "sólo un acceso ACTIVE" por barbero y por usuario+barbería.
CREATE UNIQUE INDEX "BarberAccess_one_active_per_barber_idx"
ON "BarberAccess"("barberId")
WHERE "status" = 'ACTIVE';

CREATE UNIQUE INDEX "BarberAccess_one_active_per_user_barberia_idx"
ON "BarberAccess"("userId", "barberiaId")
WHERE "status" = 'ACTIVE';

INSERT INTO "BarberAccess" (
  "id",
  "cuentaId",
  "barberiaId",
  "sucursalId",
  "barberId",
  "userId",
  "status",
  "source",
  "invitedEmail",
  "activatedAt",
  "createdAt",
  "updatedAt"
)
SELECT
  CONCAT('backfill_', b."id"),
  b."cuentaId",
  b."barberiaId",
  b."sucursalId",
  b."id",
  b."usuarioId",
  'ACTIVE'::"BarberAccessStatus",
  'BACKFILL'::"BarberAccessSource",
  b."email",
  COALESCE(b."updatedAt", b."createdAt"),
  COALESCE(b."createdAt", CURRENT_TIMESTAMP),
  COALESCE(b."updatedAt", b."createdAt", CURRENT_TIMESTAMP)
FROM "Barbero" b
INNER JOIN "UsuarioBarberia" ub
  ON ub."usuarioId" = b."usuarioId"
 AND ub."barberiaId" = b."barberiaId"
 AND ub."rol" = 'BARBERO'
 AND ub."activo" = true
WHERE b."usuarioId" IS NOT NULL
  AND NOT EXISTS (
    SELECT 1
    FROM "BarberAccess" ba
    WHERE ba."barberId" = b."id"
  );

INSERT INTO "TechnicalAuditLog" (
  "id",
  "actorUserId",
  "action",
  "entityType",
  "entityId",
  "createdAt",
  "metadataJson"
)
SELECT
  CONCAT('audit_', ba."id"),
  NULL,
  'PROFESSIONAL_ACCESS_LINKED',
  'BARBER_ACCESS',
  ba."id",
  CURRENT_TIMESTAMP,
  jsonb_build_object(
    'source', ba."source",
    'barberId', ba."barberId",
    'barberiaId', ba."barberiaId",
    'userId', ba."userId"
  )
FROM "BarberAccess" ba
WHERE ba."source" = 'BACKFILL';