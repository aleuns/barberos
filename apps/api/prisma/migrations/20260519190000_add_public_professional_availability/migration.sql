CREATE TABLE "ProfessionalAvailability" (
    "id" TEXT NOT NULL,
    "barberiaId" TEXT NOT NULL,
    "professionalId" TEXT NOT NULL,
    "dayOfWeek" INTEGER NOT NULL,
    "startTime" TEXT NOT NULL,
    "endTime" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ProfessionalAvailability_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "ProfessionalAvailability_professionalId_dayOfWeek_startTime_endTime_key" ON "ProfessionalAvailability"("professionalId", "dayOfWeek", "startTime", "endTime");
CREATE INDEX "ProfessionalAvailability_barberiaId_professionalId_dayOfWeek_idx" ON "ProfessionalAvailability"("barberiaId", "professionalId", "dayOfWeek");

ALTER TABLE "ProfessionalAvailability" ADD CONSTRAINT "ProfessionalAvailability_barberiaId_fkey" FOREIGN KEY ("barberiaId") REFERENCES "Barberia"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ProfessionalAvailability" ADD CONSTRAINT "ProfessionalAvailability_professionalId_fkey" FOREIGN KEY ("professionalId") REFERENCES "Barbero"("id") ON DELETE CASCADE ON UPDATE CASCADE;