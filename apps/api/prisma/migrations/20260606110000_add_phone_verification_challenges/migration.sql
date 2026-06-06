CREATE TYPE "PhoneVerificationChallengeStatus" AS ENUM (
  'PENDING',
  'VERIFIED',
  'EXPIRED',
  'CANCELLED',
  'BLOCKED'
);

CREATE TABLE "PhoneVerificationChallenge" (
  "id" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "phoneE164" TEXT NOT NULL,
  "codeHash" TEXT NOT NULL,
  "status" "PhoneVerificationChallengeStatus" NOT NULL DEFAULT 'PENDING',
  "attempts" INTEGER NOT NULL DEFAULT 0,
  "maxAttempts" INTEGER NOT NULL DEFAULT 5,
  "cooldownUntil" TIMESTAMP(3),
  "expiresAt" TIMESTAMP(3) NOT NULL,
  "verifiedAt" TIMESTAMP(3),
  "lastSentAt" TIMESTAMP(3),
  "lastSentMessageId" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,

  CONSTRAINT "PhoneVerificationChallenge_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "PhoneVerificationChallenge_userId_status_createdAt_idx" ON "PhoneVerificationChallenge"("userId", "status", "createdAt");
CREATE INDEX "PhoneVerificationChallenge_phoneE164_status_createdAt_idx" ON "PhoneVerificationChallenge"("phoneE164", "status", "createdAt");
CREATE INDEX "PhoneVerificationChallenge_expiresAt_idx" ON "PhoneVerificationChallenge"("expiresAt");

ALTER TABLE "PhoneVerificationChallenge"
ADD CONSTRAINT "PhoneVerificationChallenge_userId_fkey"
FOREIGN KEY ("userId") REFERENCES "Usuario"("id") ON DELETE CASCADE ON UPDATE CASCADE;