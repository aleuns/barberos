import process from 'node:process';
import { prisma } from '../lib/prisma';
import { importArgentinaGeoMarket } from '../services/geo-import-argentina.service';

async function main() {
  console.log('Importando base geografica real de Argentina...');

  const result = await importArgentinaGeoMarket({
    dryRun: false,
    minPopulation: 10_000,
    resetOperationalStatuses: false,
    sampleSize: 10,
  });

  console.log(JSON.stringify(result.summary, null, 2));
}

void main()
  .catch((error) => {
    console.error(error instanceof Error ? error.message : 'No pudimos importar la geografía argentina.');
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });