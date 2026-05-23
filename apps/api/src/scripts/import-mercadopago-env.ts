import { importMercadoPagoConfigFromEnv } from '../services/mercadopago-config.service';

async function main() {
  const replaceExisting = process.argv.includes('--replace-existing');
  const config = await importMercadoPagoConfigFromEnv({ replaceExisting });

  console.log(JSON.stringify({
    ok: true,
    source: config.source,
    operational: config.operational,
    warningMessage: config.warningMessage,
    sellerUserIdMasked: config.sellerUserIdMasked,
    secrets: config.secrets,
  }, null, 2));
}

void main().catch((error) => {
  console.error(error instanceof Error ? error.message : 'No pudimos importar la configuración de Mercado Pago desde .env.');
  process.exit(1);
});