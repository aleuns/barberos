ALTER TABLE "LandingConfig"
ADD COLUMN "showAboutSection" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN "aboutEyebrow" TEXT,
ADD COLUMN "aboutTitle" TEXT,
ADD COLUMN "aboutMarca" TEXT,
ADD COLUMN "aboutEquipo" TEXT,
ADD COLUMN "aboutTurnos" TEXT;