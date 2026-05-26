import { prisma } from '../lib/prisma';
import { importPlanPricesFromEnv } from '../services/plan-catalog.service';

async function main() {
  const replaceExisting = process.argv.includes('--replace-existing');
  const items = await importPlanPricesFromEnv(prisma, { replaceExisting });

  console.log(JSON.stringify({
    ok: true,
    replaceExisting,
    items: items.map((item) => ({
      code: item.code,
      monthlyAmount: item.monthlyAmount,
      annualAmount: item.annualAmount,
      currency: item.currency,
    })),
  }, null, 2));
}

void main().catch((error) => {
  console.error(error instanceof Error ? error.message : 'No pudimos importar los precios de planes desde .env.');
  process.exit(1);
}).finally(async () => {
  await prisma.$disconnect();
});