DELETE FROM "PublicBookingAccessToken";

ALTER TABLE "PublicBookingAccessToken"
  DROP CONSTRAINT IF EXISTS "PublicBookingAccessToken_publicBookingRequestId_fkey";

DROP INDEX IF EXISTS "PublicBookingAccessToken_publicBookingRequestId_purpose_revokedAt_idx";
DROP INDEX IF EXISTS "PublicBookingAccessToken_publicBookingRequestId_purpose_rev_idx";

ALTER TABLE "PublicBookingAccessToken"
  DROP COLUMN "publicBookingRequestId",
  ADD COLUMN "turnoId" TEXT NOT NULL;

CREATE INDEX "PublicBookingAccessToken_turnoId_purpose_revokedAt_idx"
  ON "PublicBookingAccessToken"("turnoId", "purpose", "revokedAt");

ALTER TABLE "PublicBookingAccessToken"
  ADD CONSTRAINT "PublicBookingAccessToken_turnoId_fkey"
  FOREIGN KEY ("turnoId") REFERENCES "Turno"("id") ON DELETE CASCADE ON UPDATE CASCADE;