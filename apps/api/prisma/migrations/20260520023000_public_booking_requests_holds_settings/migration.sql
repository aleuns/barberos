ALTER TYPE "PublicBookingMode" RENAME VALUE 'CALENDAR' TO 'CALENDAR_AUTO';
ALTER TYPE "PublicBookingMode" ADD VALUE 'CALENDAR_REQUEST';

CREATE TYPE "AppointmentOverlapPolicy" AS ENUM ('BLOCK', 'WARN', 'ALLOW');
CREATE TYPE "PublicBookingBranchMode" AS ENUM ('CHOOSE_BRANCH', 'DEFAULT_BRANCH', 'AUTO_BY_AVAILABILITY');
CREATE TYPE "PublicBookingRequestStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED', 'CANCELLED', 'EXPIRED');
CREATE TYPE "PublicBookingHoldStatus" AS ENUM ('ACTIVE', 'CONFIRMED', 'EXPIRED', 'CANCELLED');
CREATE TYPE "PublicBookingLeadStatus" AS ENUM ('NEW', 'CONTACTED', 'CONVERTED', 'DISCARDED');
CREATE TYPE "PublicBookingSource" AS ENUM ('PUBLIC_LANDING');
CREATE TYPE "ClienteSource" AS ENUM ('ADMIN', 'PUBLIC_LANDING', 'WHATSAPP', 'IMPORT');
CREATE TYPE "PreferredContactChannel" AS ENUM ('WHATSAPP', 'EMAIL', 'SMS');
CREATE TYPE "TurnoSource" AS ENUM ('ADMIN', 'PUBLIC_LANDING');

ALTER TABLE "LandingConfig"
ADD COLUMN     "showPrices" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "showBarbers" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "showServices" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "showAddress" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "showBookingButton" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "showWhatsappButton" BOOLEAN NOT NULL DEFAULT true;

ALTER TABLE "Sucursal"
ADD COLUMN     "isPublicVisible" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "acceptsPublicBookings" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "publicBookingModeOverride" "PublicBookingMode",
ADD COLUMN     "publicWhatsappPhone" TEXT,
ADD COLUMN     "publicAddressVisible" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "publicOpeningHours" JSONB;

ALTER TABLE "Cliente"
ADD COLUMN     "source" "ClienteSource" NOT NULL DEFAULT 'ADMIN',
ADD COLUMN     "normalizedPhone" TEXT,
ADD COLUMN     "acceptsTransactionalNotifications" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "acceptsMarketingNotifications" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "preferredChannel" "PreferredContactChannel";

ALTER TABLE "Barbero"
ADD COLUMN     "acceptsPublicBookings" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "publicCanChoose" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "maxSimultaneousAppointments" INTEGER NOT NULL DEFAULT 1;

ALTER TABLE "Servicio"
ADD COLUMN     "isPublicVisible" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "isPublicBookable" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "bufferAfterMinutes" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "requiresApproval" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "showPricePublicly" BOOLEAN NOT NULL DEFAULT true;

ALTER TABLE "Turno"
ADD COLUMN     "source" "TurnoSource" NOT NULL DEFAULT 'ADMIN';

CREATE TABLE "BarberiaSettings" (
    "id" TEXT NOT NULL,
    "barberiaId" TEXT NOT NULL,
    "appointmentOverlapPolicy" "AppointmentOverlapPolicy" NOT NULL DEFAULT 'BLOCK',
    "appointmentGridIntervalMinutes" INTEGER NOT NULL DEFAULT 15,
    "appointmentDefaultStatus" "TurnoEstado" NOT NULL DEFAULT 'PENDIENTE',
    "createDraftSaleFromAppointment" BOOLEAN NOT NULL DEFAULT false,
    "publicBookingHoldMinutes" INTEGER NOT NULL DEFAULT 10,
    "publicBookingDefaultAppointmentStatus" "TurnoEstado" NOT NULL DEFAULT 'PENDIENTE',
    "publicBookingCreateDraftSale" BOOLEAN NOT NULL DEFAULT false,
    "publicBookingAllowChooseBranch" BOOLEAN NOT NULL DEFAULT true,
    "publicBookingAllowChooseBarber" BOOLEAN NOT NULL DEFAULT true,
    "publicBookingAllowAnyBarber" BOOLEAN NOT NULL DEFAULT false,
    "publicBookingBranchMode" "PublicBookingBranchMode" NOT NULL DEFAULT 'CHOOSE_BRANCH',
    "defaultSucursalId" TEXT,
    "publicRequestBlocksSlot" BOOLEAN NOT NULL DEFAULT false,
    "publicBookingRequirePhone" BOOLEAN NOT NULL DEFAULT true,
    "publicBookingRequireEmail" BOOLEAN NOT NULL DEFAULT false,
    "publicBookingRequireTransactionalConsent" BOOLEAN NOT NULL DEFAULT true,
    "publicBookingAskMarketingConsent" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BarberiaSettings_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "ServiceBranchAvailability" (
    "id" TEXT NOT NULL,
    "serviceId" TEXT NOT NULL,
    "sucursalId" TEXT NOT NULL,
    "isAvailable" BOOLEAN NOT NULL DEFAULT true,
    "priceOverride" INTEGER,
    "durationOverride" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ServiceBranchAvailability_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "PublicBookingRequest" (
    "id" TEXT NOT NULL,
    "barberiaId" TEXT NOT NULL,
    "sucursalId" TEXT NOT NULL,
    "barberId" TEXT,
    "serviceId" TEXT NOT NULL,
    "customerId" TEXT,
    "customerName" TEXT NOT NULL,
    "customerPhone" TEXT NOT NULL,
    "customerEmail" TEXT,
    "requestedStartsAt" TIMESTAMP(3) NOT NULL,
    "requestedEndsAt" TIMESTAMP(3) NOT NULL,
    "message" TEXT,
    "status" "PublicBookingRequestStatus" NOT NULL DEFAULT 'PENDING',
    "source" "PublicBookingSource" NOT NULL DEFAULT 'PUBLIC_LANDING',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "approvedAt" TIMESTAMP(3),
    "approvedByUserId" TEXT,
    "rejectedAt" TIMESTAMP(3),
    "rejectionReason" TEXT,

    CONSTRAINT "PublicBookingRequest_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "PublicBookingHold" (
    "id" TEXT NOT NULL,
    "barberiaId" TEXT NOT NULL,
    "sucursalId" TEXT NOT NULL,
    "barberId" TEXT NOT NULL,
    "serviceId" TEXT NOT NULL,
    "customerId" TEXT,
    "startsAt" TIMESTAMP(3) NOT NULL,
    "endsAt" TIMESTAMP(3) NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "status" "PublicBookingHoldStatus" NOT NULL DEFAULT 'ACTIVE',
    "source" "PublicBookingSource" NOT NULL DEFAULT 'PUBLIC_LANDING',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "confirmedAt" TIMESTAMP(3),

    CONSTRAINT "PublicBookingHold_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "PublicBookingLead" (
    "id" TEXT NOT NULL,
    "barberiaId" TEXT NOT NULL,
    "sucursalId" TEXT,
    "barberId" TEXT,
    "serviceId" TEXT,
    "customerId" TEXT,
    "customerName" TEXT,
    "customerPhone" TEXT,
    "customerEmail" TEXT,
    "requestedStartsAt" TIMESTAMP(3),
    "requestedEndsAt" TIMESTAMP(3),
    "message" TEXT NOT NULL,
    "whatsappPhoneUsed" TEXT,
    "status" "PublicBookingLeadStatus" NOT NULL DEFAULT 'NEW',
    "source" "PublicBookingSource" NOT NULL DEFAULT 'PUBLIC_LANDING',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PublicBookingLead_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "BarberiaSettings_barberiaId_key" ON "BarberiaSettings"("barberiaId");
CREATE UNIQUE INDEX "ServiceBranchAvailability_serviceId_sucursalId_key" ON "ServiceBranchAvailability"("serviceId", "sucursalId");
CREATE INDEX "Cliente_barberiaId_normalizedPhone_idx" ON "Cliente"("barberiaId", "normalizedPhone");
CREATE INDEX "BarberiaSettings_defaultSucursalId_idx" ON "BarberiaSettings"("defaultSucursalId");
CREATE INDEX "ServiceBranchAvailability_sucursalId_idx" ON "ServiceBranchAvailability"("sucursalId");
CREATE INDEX "PublicBookingRequest_barberiaId_status_requestedStartsAt_idx" ON "PublicBookingRequest"("barberiaId", "status", "requestedStartsAt");
CREATE INDEX "PublicBookingRequest_sucursalId_requestedStartsAt_idx" ON "PublicBookingRequest"("sucursalId", "requestedStartsAt");
CREATE INDEX "PublicBookingRequest_barberId_requestedStartsAt_idx" ON "PublicBookingRequest"("barberId", "requestedStartsAt");
CREATE INDEX "PublicBookingRequest_customerId_idx" ON "PublicBookingRequest"("customerId");
CREATE INDEX "PublicBookingHold_barberiaId_status_startsAt_endsAt_idx" ON "PublicBookingHold"("barberiaId", "status", "startsAt", "endsAt");
CREATE INDEX "PublicBookingHold_barberId_status_startsAt_endsAt_idx" ON "PublicBookingHold"("barberId", "status", "startsAt", "endsAt");
CREATE INDEX "PublicBookingHold_expiresAt_status_idx" ON "PublicBookingHold"("expiresAt", "status");
CREATE INDEX "PublicBookingLead_barberiaId_status_createdAt_idx" ON "PublicBookingLead"("barberiaId", "status", "createdAt");
CREATE INDEX "PublicBookingLead_customerId_idx" ON "PublicBookingLead"("customerId");

ALTER TABLE "BarberiaSettings" ADD CONSTRAINT "BarberiaSettings_barberiaId_fkey" FOREIGN KEY ("barberiaId") REFERENCES "Barberia"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "BarberiaSettings" ADD CONSTRAINT "BarberiaSettings_defaultSucursalId_fkey" FOREIGN KEY ("defaultSucursalId") REFERENCES "Sucursal"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "ServiceBranchAvailability" ADD CONSTRAINT "ServiceBranchAvailability_serviceId_fkey" FOREIGN KEY ("serviceId") REFERENCES "Servicio"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ServiceBranchAvailability" ADD CONSTRAINT "ServiceBranchAvailability_sucursalId_fkey" FOREIGN KEY ("sucursalId") REFERENCES "Sucursal"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "PublicBookingRequest" ADD CONSTRAINT "PublicBookingRequest_barberiaId_fkey" FOREIGN KEY ("barberiaId") REFERENCES "Barberia"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "PublicBookingRequest" ADD CONSTRAINT "PublicBookingRequest_sucursalId_fkey" FOREIGN KEY ("sucursalId") REFERENCES "Sucursal"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "PublicBookingRequest" ADD CONSTRAINT "PublicBookingRequest_barberId_fkey" FOREIGN KEY ("barberId") REFERENCES "Barbero"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "PublicBookingRequest" ADD CONSTRAINT "PublicBookingRequest_serviceId_fkey" FOREIGN KEY ("serviceId") REFERENCES "Servicio"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "PublicBookingRequest" ADD CONSTRAINT "PublicBookingRequest_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Cliente"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "PublicBookingRequest" ADD CONSTRAINT "PublicBookingRequest_approvedByUserId_fkey" FOREIGN KEY ("approvedByUserId") REFERENCES "Usuario"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "PublicBookingHold" ADD CONSTRAINT "PublicBookingHold_barberiaId_fkey" FOREIGN KEY ("barberiaId") REFERENCES "Barberia"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "PublicBookingHold" ADD CONSTRAINT "PublicBookingHold_sucursalId_fkey" FOREIGN KEY ("sucursalId") REFERENCES "Sucursal"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "PublicBookingHold" ADD CONSTRAINT "PublicBookingHold_barberId_fkey" FOREIGN KEY ("barberId") REFERENCES "Barbero"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "PublicBookingHold" ADD CONSTRAINT "PublicBookingHold_serviceId_fkey" FOREIGN KEY ("serviceId") REFERENCES "Servicio"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "PublicBookingHold" ADD CONSTRAINT "PublicBookingHold_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Cliente"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "PublicBookingLead" ADD CONSTRAINT "PublicBookingLead_barberiaId_fkey" FOREIGN KEY ("barberiaId") REFERENCES "Barberia"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "PublicBookingLead" ADD CONSTRAINT "PublicBookingLead_sucursalId_fkey" FOREIGN KEY ("sucursalId") REFERENCES "Sucursal"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "PublicBookingLead" ADD CONSTRAINT "PublicBookingLead_barberId_fkey" FOREIGN KEY ("barberId") REFERENCES "Barbero"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "PublicBookingLead" ADD CONSTRAINT "PublicBookingLead_serviceId_fkey" FOREIGN KEY ("serviceId") REFERENCES "Servicio"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "PublicBookingLead" ADD CONSTRAINT "PublicBookingLead_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Cliente"("id") ON DELETE SET NULL ON UPDATE CASCADE;
