# Mercado Pago Sandbox Testing

Esta guia describe como probar Mercado Pago sandbox en Barber Manager sin exponer credenciales en frontend ni mezclar usuarios reales de Barber Manager con usuarios ficticios de Mercado Pago.

## Aclaracion importante

Los usuarios `Owner`, `Barbero` y `Administrator` viven en la base de datos de Barber Manager.

Los usuarios creados en Mercado Pago con `POST /users/test` son solo compradores o vendedores ficticios para sandbox. No representan usuarios reales de Barber Manager y no deben reutilizarse como cuentas operativas del sistema.

## Reglas de seguridad

- No poner credenciales reales en el repo.
- No commitear `.env`.
- No guardar tarjetas.
- No guardar `ACCESS_TOKEN` en frontend.
- No activar la cuenta solo por `success_url`.
- La activacion debe depender de backend, webhook o una consulta segura a Mercado Pago.

## 1. Configurar variables TEST en backend

Definir estas variables en el backend local:

```env
MERCADOPAGO_ENV=sandbox
MERCADOPAGO_ACCESS_TOKEN=TEST-...
MERCADOPAGO_PUBLIC_KEY=TEST-...
MERCADOPAGO_SUCCESS_URL=http://localhost:5173/payment/success
MERCADOPAGO_PENDING_URL=http://localhost:5173/payment/pending
MERCADOPAGO_FAILURE_URL=http://localhost:5173/payment/failure
MERCADOPAGO_WEBHOOK_URL=http://localhost:4000/api/payments/mercado-pago/webhook
```

Notas:

- Para Argentina usar `site_id = MLA`.
- Estas credenciales deben existir solo en backend o en tu entorno local seguro.
- El frontend no necesita `ACCESS_TOKEN`.

## 2. Crear usuario comprador de prueba

Crear un comprador ficticio de sandbox con el access token de prueba:

```http
POST https://api.mercadopago.com/users/test
Authorization: Bearer TEST_ACCESS_TOKEN
Content-Type: application/json
```

Body:

```json
{
  "site_id": "MLA",
  "description": "Barber Manager buyer test"
}
```

Ejemplo con `curl`:

```bash
curl -X POST \
  'https://api.mercadopago.com/users/test' \
  -H 'Content-Type: application/json' \
  -H 'Authorization: Bearer TEST_ACCESS_TOKEN' \
  -d '{
    "site_id": "MLA",
    "description": "Barber Manager buyer test"
  }'
```

## 3. Probar flujo completo

Flujo esperado:

1. Landing.
2. Register con plan pago.
3. Crear `Account` con estado `pending_payment`.
4. Backend crea checkout o suscripcion.
5. Redireccion a Mercado Pago.
6. Pagar con usuario test.
7. Volver por `success`, `pending` o `failure`.
8. Webhook o consulta backend confirma el pago.
9. Habilitar dashboard solo cuando el backend confirme el estado correcto.

Resultado esperado:

- `success_url` por si sola no activa nada.
- El dashboard queda habilitado solo si la suscripcion pasa a `ACTIVE` desde backend.

## 4. Webhooks locales

Mercado Pago no puede llamar `localhost` directamente.

Para pruebas locales de webhook usar `ngrok`:

```bash
ngrok http 4000
```

Luego configurar la URL publica de `ngrok` para que apunte a:

```text
/api/payments/mercado-pago/webhook
```

Ejemplo:

```text
https://tu-subdominio.ngrok-free.app/api/payments/mercado-pago/webhook
```

## 5. Endpoint interno esperado

El frontend debe hablar solo con el backend de Barber Manager:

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

Response:

```json
{
  "checkoutUrl": "https://..."
}
```

Comportamiento esperado:

- El frontend llama al backend.
- El backend crea el checkout usando el `MERCADOPAGO_ACCESS_TOKEN` privado.
- El frontend recibe `checkoutUrl`.
- El frontend redirige a Mercado Pago.

## 6. Casos a validar manualmente

### Planes

- `initial` no requiere pago.
- `professional_monthly` requiere pago.
- `multi_branch_monthly` requiere pago.

### Acceso por estado de suscripcion

- `pending_payment` no accede al dashboard.
- `active` accede al dashboard.
- `past_due` accede con banner.
- `suspended` no accede.
- `cancelled` no accede.

## Checklist manual sugerido

### Caso 1. Plan initial

1. Crear cuenta con plan `initial`.
2. Confirmar que no se intente abrir Mercado Pago.
3. Confirmar acceso normal al onboarding o dashboard.

### Caso 2. Plan professional_monthly

1. Crear cuenta con plan `professional_monthly`.
2. Confirmar que la cuenta quede en `PENDING_PAYMENT`.
3. Confirmar que el backend responda `checkoutUrl`.
4. Confirmar redireccion a Mercado Pago.

### Caso 3. Plan multi_branch_monthly

1. Repetir el flujo anterior con `multi_branch_monthly`.
2. Confirmar que tambien requiera pago.

### Caso 4. Return URL success

1. Completar el pago sandbox.
2. Volver por `/payment/success`.
3. Confirmar que la pagina solo verifique estado.
4. Confirmar que la activacion efectiva dependa del backend o webhook.

### Caso 5. Return URL pending o failure

1. Simular un flujo no aprobado o pendiente.
2. Confirmar navegacion a `/payment/pending` o `/payment/failure`.
3. Confirmar que la cuenta siga sin acceso al dashboard mientras no haya confirmacion backend.

### Caso 6. Webhook

1. Exponer backend con `ngrok`.
2. Configurar `MERCADOPAGO_WEBHOOK_URL` publica.
3. Ejecutar pago sandbox.
4. Confirmar que el webhook actualice la suscripcion en Barber Manager.

### Caso 7. Gating posterior al login

1. Iniciar sesion con cuenta en `PENDING_PAYMENT`.
2. Confirmar bloqueo de dashboard.
3. Iniciar sesion con cuenta en `ACTIVE`.
4. Confirmar acceso.
5. Iniciar sesion con cuenta en `PAST_DUE`.
6. Confirmar acceso con banner.
7. Iniciar sesion con cuenta en `SUSPENDED` o `CANCELLED`.
8. Confirmar bloqueo.
