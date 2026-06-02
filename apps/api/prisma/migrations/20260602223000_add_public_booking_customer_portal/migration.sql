CREATE TYPE "PublicBookingAccessTokenPurpose" AS ENUM ('CUSTOMER_PORTAL');

ALTER TABLE "PublicBookingRequest"
ADD COLUMN     "approvedTurnoId" TEXT,
ADD COLUMN     "customerConfirmedAt" TIMESTAMP(3),
ADD COLUMN     "customerCancelledAt" TIMESTAMP(3),
ADD COLUMN     "customerChangeRequestedAt" TIMESTAMP(3),
ADD COLUMN     "customerChangeRequestMessage" TEXT,
ADD COLUMN     "customerChangeRequestedDatePreference" TEXT,
ADD COLUMN     "customerChangeRequestedTimePreference" TEXT,
ADD COLUMN     "publicLastEmailSentAt" TIMESTAMP(3);

CREATE TABLE "PublicBookingAccessToken" (
    "id" TEXT NOT NULL,
    "barberiaId" TEXT NOT NULL,
    "publicBookingRequestId" TEXT NOT NULL,
    "purpose" "PublicBookingAccessTokenPurpose" NOT NULL DEFAULT 'CUSTOMER_PORTAL',
    "tokenHash" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3),
    "revokedAt" TIMESTAMP(3),
    "lastUsedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "metadataJson" JSONB,

    CONSTRAINT "PublicBookingAccessToken_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "PublicBookingRequest_approvedTurnoId_key" ON "PublicBookingRequest"("approvedTurnoId");
CREATE UNIQUE INDEX "PublicBookingAccessToken_tokenHash_key" ON "PublicBookingAccessToken"("tokenHash");
CREATE INDEX "PublicBookingAccessToken_barberiaId_purpose_revokedAt_idx" ON "PublicBookingAccessToken"("barberiaId", "purpose", "revokedAt");
CREATE INDEX "PublicBookingAccessToken_publicBookingRequestId_purpose_revokedAt_idx" ON "PublicBookingAccessToken"("publicBookingRequestId", "purpose", "revokedAt");
CREATE INDEX "PublicBookingAccessToken_expiresAt_idx" ON "PublicBookingAccessToken"("expiresAt");

ALTER TABLE "PublicBookingRequest" ADD CONSTRAINT "PublicBookingRequest_approvedTurnoId_fkey" FOREIGN KEY ("approvedTurnoId") REFERENCES "Turno"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "PublicBookingAccessToken" ADD CONSTRAINT "PublicBookingAccessToken_barberiaId_fkey" FOREIGN KEY ("barberiaId") REFERENCES "Barberia"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "PublicBookingAccessToken" ADD CONSTRAINT "PublicBookingAccessToken_publicBookingRequestId_fkey" FOREIGN KEY ("publicBookingRequestId") REFERENCES "PublicBookingRequest"("id") ON DELETE CASCADE ON UPDATE CASCADE;