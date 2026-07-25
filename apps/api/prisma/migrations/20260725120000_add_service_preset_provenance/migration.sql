CREATE TYPE "ServicePresetApplicationOutcome" AS ENUM ('CREATED', 'EXISTING', 'SKIPPED');

ALTER TABLE "Servicio"
ADD COLUMN "presetSourceKey" TEXT;

CREATE UNIQUE INDEX "Servicio_barberiaId_presetSourceKey_key"
ON "Servicio"("barberiaId", "presetSourceKey");

CREATE TABLE "ServicePresetApplication" (
    "id" TEXT NOT NULL,
    "barberiaId" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "presetId" TEXT NOT NULL,
    "presetVersion" INTEGER NOT NULL,
    "areaSlug" TEXT,
    "specialtySlug" TEXT,
    "confirmedByUserId" TEXT NOT NULL,
    "confirmedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ServicePresetApplication_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "ServicePresetApplicationItem" (
    "id" TEXT NOT NULL,
    "applicationId" TEXT NOT NULL,
    "presetServiceKey" TEXT NOT NULL,
    "sourceKey" TEXT NOT NULL,
    "serviceName" TEXT NOT NULL,
    "outcome" "ServicePresetApplicationOutcome" NOT NULL,
    "serviceId" TEXT,
    "reason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ServicePresetApplicationItem_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "ServicePresetApplication_barberiaId_presetId_presetVersion_confirmedAt_idx"
ON "ServicePresetApplication"("barberiaId", "presetId", "presetVersion", "confirmedAt");
CREATE INDEX "ServicePresetApplication_accountId_confirmedAt_idx"
ON "ServicePresetApplication"("accountId", "confirmedAt");
CREATE INDEX "ServicePresetApplication_confirmedByUserId_confirmedAt_idx"
ON "ServicePresetApplication"("confirmedByUserId", "confirmedAt");
CREATE UNIQUE INDEX "ServicePresetApplicationItem_applicationId_presetServiceKey_key"
ON "ServicePresetApplicationItem"("applicationId", "presetServiceKey");
CREATE INDEX "ServicePresetApplicationItem_serviceId_idx"
ON "ServicePresetApplicationItem"("serviceId");
CREATE INDEX "ServicePresetApplicationItem_sourceKey_idx"
ON "ServicePresetApplicationItem"("sourceKey");

ALTER TABLE "ServicePresetApplication"
ADD CONSTRAINT "ServicePresetApplication_barberiaId_fkey"
FOREIGN KEY ("barberiaId") REFERENCES "Barberia"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ServicePresetApplication"
ADD CONSTRAINT "ServicePresetApplication_accountId_fkey"
FOREIGN KEY ("accountId") REFERENCES "Cuenta"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ServicePresetApplication"
ADD CONSTRAINT "ServicePresetApplication_confirmedByUserId_fkey"
FOREIGN KEY ("confirmedByUserId") REFERENCES "Usuario"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ServicePresetApplicationItem"
ADD CONSTRAINT "ServicePresetApplicationItem_applicationId_fkey"
FOREIGN KEY ("applicationId") REFERENCES "ServicePresetApplication"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ServicePresetApplicationItem"
ADD CONSTRAINT "ServicePresetApplicationItem_serviceId_fkey"
FOREIGN KEY ("serviceId") REFERENCES "Servicio"("id") ON DELETE SET NULL ON UPDATE CASCADE;
