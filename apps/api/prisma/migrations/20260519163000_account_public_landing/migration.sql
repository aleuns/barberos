ALTER TABLE "Barbero"
ADD COLUMN     "activeForPublicBooking" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "publicRole" TEXT,
ADD COLUMN     "bioShort" TEXT;

CREATE TABLE "LandingConfig" (
    "id" TEXT NOT NULL,
    "barberiaId" TEXT NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT false,
    "slug" TEXT NOT NULL,
    "title" TEXT,
    "subtitle" TEXT,
    "bannerImageUrl" TEXT,
    "bannerPhrase" TEXT,
    "aboutText" TEXT,
    "primaryColor" TEXT,
    "whatsapp" TEXT,
    "instagramUrl" TEXT,
    "facebookUrl" TEXT,
    "tiktokUrl" TEXT,
    "websiteUrl" TEXT,
    "publicEmail" TEXT,
    "publicPhone" TEXT,
    "address" TEXT,
    "city" TEXT,
    "province" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "LandingConfig_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "ProfessionalService" (
    "id" TEXT NOT NULL,
    "barberiaId" TEXT NOT NULL,
    "professionalId" TEXT NOT NULL,
    "serviceId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ProfessionalService_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "LandingConfig_barberiaId_key" ON "LandingConfig"("barberiaId");
CREATE UNIQUE INDEX "LandingConfig_slug_key" ON "LandingConfig"("slug");
CREATE INDEX "LandingConfig_enabled_idx" ON "LandingConfig"("enabled");

CREATE UNIQUE INDEX "ProfessionalService_barberiaId_professionalId_serviceId_key" ON "ProfessionalService"("barberiaId", "professionalId", "serviceId");
CREATE INDEX "ProfessionalService_professionalId_idx" ON "ProfessionalService"("professionalId");
CREATE INDEX "ProfessionalService_serviceId_idx" ON "ProfessionalService"("serviceId");

ALTER TABLE "LandingConfig" ADD CONSTRAINT "LandingConfig_barberiaId_fkey" FOREIGN KEY ("barberiaId") REFERENCES "Barberia"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "ProfessionalService" ADD CONSTRAINT "ProfessionalService_barberiaId_fkey" FOREIGN KEY ("barberiaId") REFERENCES "Barberia"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ProfessionalService" ADD CONSTRAINT "ProfessionalService_professionalId_fkey" FOREIGN KEY ("professionalId") REFERENCES "Barbero"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ProfessionalService" ADD CONSTRAINT "ProfessionalService_serviceId_fkey" FOREIGN KEY ("serviceId") REFERENCES "Servicio"("id") ON DELETE CASCADE ON UPDATE CASCADE;