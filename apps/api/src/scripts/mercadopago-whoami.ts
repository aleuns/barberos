import { fetchMercadoPagoCurrentUser, getMercadoPagoDebugConfig, summarizeMercadoPagoUser } from '../lib/payments';
import { resolveMercadoPagoRuntimeConfig } from '../services/mercadopago-config.service';

async function main() {
  const runtimeConfig = await resolveMercadoPagoRuntimeConfig();
  if (!runtimeConfig.accessToken) {
    throw new Error('Falta MERCADOPAGO_ACCESS_TOKEN en el entorno local.');
  }

  const user = await fetchMercadoPagoCurrentUser();
  if (!user) {
    throw new Error('No pudimos consultar la cuenta de Mercado Pago configurada en el backend.');
  }

  const configuredSellerUserId = runtimeConfig.sellerUserId ?? null;
  const tokenOwner = summarizeMercadoPagoUser(user);
  const matchesConfiguredSeller = configuredSellerUserId ? tokenOwner.userId === configuredSellerUserId : null;
  const debugConfig = await getMercadoPagoDebugConfig();

  console.log(JSON.stringify({
    mercadopago: debugConfig,
    tokenOwner,
    matchesConfiguredSeller,
  }, null, 2));

  if (matchesConfiguredSeller === false) {
    process.exitCode = 1;
  }
}

void main().catch((error) => {
  console.error(error instanceof Error ? error.message : 'No pudimos validar la cuenta configurada de Mercado Pago.');
  process.exit(1);
});