# Mercado Pago Sandbox

Barber Manager integra Mercado Pago solo desde backend.

Reglas de seguridad:

- No guardar `ACCESS_TOKEN` en frontend.
- No exponer credenciales de Mercado Pago en React.
- No commitear `.env`.
- No guardar tarjetas en Barber Manager.
- La activacion de la cuenta no depende solo de `success_url`.
- La suscripcion se confirma desde backend por webhook o consulta segura a Mercado Pago.

## Variables de entorno backend

Ejemplo para desarrollo local:

```env
MERCADOPAGO_ENV=sandbox
MERCADOPAGO_ACCESS_TOKEN=TEST_...
MERCADOPAGO_PUBLIC_KEY=TEST_...
MERCADOPAGO_SUCCESS_URL=http://localhost:5173/payment/success
MERCADOPAGO_PENDING_URL=http://localhost:5173/payment/pending
MERCADOPAGO_FAILURE_URL=http://localhost:5173/payment/failure
MERCADOPAGO_WEBHOOK_URL=http://localhost:4000/api/payments/mercado-pago/webhook
MERCADOPAGO_PROFESSIONAL_PRICE=15000
MERCADOPAGO_MULTI_BRANCH_PRICE=30000
```

## Usuario de prueba

Para Argentina usar `site_id = MLA`.

```bash
curl -X POST \
  'https://api.mercadopago.com/users/test' \
  -H 'Content-Type: application/json' \
  -H 'Authorization: Bearer TEST_ACCESS_TOKEN' \
  -d '{
    "site_id": "MLA",
    "description": "Barber Manager test user"
  }'
```

## Endpoint backend-only

El frontend nunca crea preferencias ni suscripciones directamente contra Mercado Pago. Siempre llama al backend:

```http
POST /api/payments/mercado-pago/subscriptions
```

Payload:

```json
{
  "accountId": "acc_123",
  "planId": "professional_monthly",
  "billingCycle": "monthly",
  "country": "AR"
}
```

Respuesta:

```json
{
  "checkoutUrl": "https://..."
}
```

## Flujo frontend

1. El frontend llama al backend.
2. El backend crea el checkout en Mercado Pago con el `ACCESS_TOKEN` privado.
3. El frontend recibe `checkoutUrl`.
4. El frontend redirige a Mercado Pago.
5. Barber Manager maneja `/payment/success`, `/payment/pending` y `/payment/failure`.
6. La activacion final se confirma por webhook o consulta backend a Mercado Pago.