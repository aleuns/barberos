import { env } from '../lib/env';
import { fetchMercadoPagoCurrentUser, getMercadoPagoDebugConfig, summarizeMercadoPagoUser } from '../lib/payments';

async function main() {
  if (!env.MERCADOPAGO_ACCESS_TOKEN) {
    throw new Error('Falta MERCADOPAGO_ACCESS_TOKEN en el entorno local.');
  }

  const user = await fetchMercadoPagoCurrentUser();
  if (!user) {
    throw new Error('No pudimos consultar la cuenta de Mercado Pago configurada en el backend.');
  }

  const configuredSellerUserId = env.MERCADOPAGO_SELLER_USER_ID ?? null;
  const tokenOwner = summarizeMercadoPagoUser(user);
  const matchesConfiguredSeller = configuredSellerUserId ? tokenOwner.userId === configuredSellerUserId : null;

  console.log(JSON.stringify({
    mercadopago: getMercadoPagoDebugConfig(),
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