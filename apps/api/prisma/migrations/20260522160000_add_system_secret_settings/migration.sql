-- CreateTable
CREATE TABLE "SystemSecret" (
    "id" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "encryptedValue" TEXT NOT NULL,
    "iv" TEXT NOT NULL,
    "authTag" TEXT NOT NULL,
    "algorithm" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "environment" TEXT NOT NULL,
    "lastFour" TEXT,
    "metadataJson" JSONB,
    "updatedByUserId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SystemSecret_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SystemSetting" (
    "id" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "value" TEXT NOT NULL,
    "category" TEXT,
    "environment" TEXT NOT NULL DEFAULT 'global',
    "metadataJson" JSONB,
    "updatedByUserId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SystemSetting_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "SystemSecret_key_environment_key" ON "SystemSecret"("key", "environment");

-- CreateIndex
CREATE INDEX "SystemSecret_category_environment_idx" ON "SystemSecret"("category", "environment");

-- CreateIndex
CREATE UNIQUE INDEX "SystemSetting_key_environment_key" ON "SystemSetting"("key", "environment");

-- CreateIndex
CREATE INDEX "SystemSetting_category_environment_idx" ON "SystemSetting"("category", "environment");

-- AddForeignKey
ALTER TABLE "SystemSecret" ADD CONSTRAINT "SystemSecret_updatedByUserId_fkey" FOREIGN KEY ("updatedByUserId") REFERENCES "Usuario"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SystemSetting" ADD CONSTRAINT "SystemSetting_updatedByUserId_fkey" FOREIGN KEY ("updatedByUserId") REFERENCES "Usuario"("id") ON DELETE SET NULL ON UPDATE CASCADE;