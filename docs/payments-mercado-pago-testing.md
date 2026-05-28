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
- No exponer el `ACCESS_TOKEN` completo en logs, respuestas o UI.
- No activar la cuenta solo por `success_url`.
- La activacion debe depender de backend, webhook o una consulta segura a Mercado Pago.

## Fuente operativa de configuracion

Barber Manager resuelve Mercado Pago con prioridad estricta:

1. configuracion cifrada en DB administrada desde `Sistema > Mercado Pago`
2. fallback operativo desde `.env` solo si no existe una configuracion activa en DB

Si la plataforma esta operando con fallback desde `.env`, la UI superadmin muestra un warning visible y permite importar las credenciales actuales hacia DB cifrada.

Comandos utiles:

```bash
npm run mercadopago:whoami
npm run mercadopago:import-env
```

Si ya existe configuracion en DB y queres reemplazarla explicitamente con `.env`:

```bash
npm run mercadopago:import-env -- --replace-existing
```

## 1. Configurar variables TEST en backend

Definir estas variables en el backend local:

```env
MERCADOPAGO_ENV=sandbox
MERCADOPAGO_ACCESS_TOKEN=APP_USR-... o TEST-...
MERCADOPAGO_PUBLIC_KEY=APP_USR-... o TEST-...
MERCADOPAGO_SELLER_USER_ID=TU_USER_ID_VENDEDOR_TEST
MERCADOPAGO_SUCCESS_URL=http://localhost:5174/payment/success
MERCADOPAGO_PENDING_URL=http://localhost:5174/payment/pending
MERCADOPAGO_FAILURE_URL=http://localhost:5174/payment/failure
MERCADOPAGO_WEBHOOK_URL=https://TU-URL-PUBLICA/api/payments/mercado-pago/webhook
```

Notas:

- Para Argentina usar `site_id = MLA`.
- Estas credenciales deben existir solo en backend o en tu entorno local seguro.
- `SYSTEM_SECRET_ENCRYPTION_KEY` es obligatoria para importar o persistir secretos en DB cifrada.
- El frontend no necesita `ACCESS_TOKEN`.
- El Access Token debe pertenecer al vendedor TEST. No uses la cuenta compradora para crear la preferencia.
- Podés validar la credencial actual con `npm run mercadopago:whoami`.
- En cuentas TEST creadas desde Developers es normal que Mercado Pago muestre credenciales de producción con prefijo `APP_USR`. Igual sirven para sandbox si pertenecen al vendedor TEST correcto.
- No se importan placeholders como `TEST-TU_ACCESS_TOKEN_COMPLETO` o `TU_USER_ID_VENDEDOR_TEST`.

## 2. Verificar que el backend usa el vendedor correcto

Ejecutar:

```bash
npm run mercadopago:whoami
```

Resultado esperado:

- `accessTokenKind` puede ser `TEST` o `APP_USR`.
- `tokenOwner.userId` debe coincidir con `MERCADOPAGO_SELLER_USER_ID`.
- `matchesConfiguredSeller` debe ser `true`.

Si `matchesConfiguredSeller` es `false`, la preferencia se está creando con otra cuenta y el checkout puede rechazar el flujo por mezclar comprador y vendedor.

## 3. Crear o usar usuario comprador de prueba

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

Si ya tenés una cuenta compradora TEST fuera del repositorio, reutilizala. No guardes su contraseña dentro del proyecto.

## 3.1 Usuarios sandbox vigentes

Usuarios validados para las pruebas actuales en sandbox:

- Vendedor SaaS TEST
  - userId: `3419048697`
  - username: `TESTUSER5562824404169831179`
  - role: vendedor
  - country: `AR`
- Comprador SaaS TEST
  - userId: `3421002450`
  - username: `TESTUSER6329596068888496001`
  - role: comprador
  - country: `AR`

Las contraseñas y códigos de verificación de estos usuarios no deben guardarse en el repositorio ni en `/docs`. Mantenelos en un gestor seguro fuera del proyecto.

## 3.2 Back URL correcto para suscripción recurrente

Para suscripciones recurrentes (`preapproval`), la evidencia real con soporte Mercado Pago mostró que el `back_url` aceptado en `MLA` debe enviarse como raíz pública compatible, no como path interno de la UI ni como callback del API.

Valor aceptado en prueba real:

```text
https://app.barberos.fashion
```

No usar por ahora en el campo `back_url` enviado a `/preapproval`:

```text
https://app.barberos.fashion/payment/success
https://api.barberos.fashion/api/payments/mercado-pago/return
```

Evidencia real:

- `transaction_amount = 15`, sin `payer_email` -> `400 payer_email is required`
- `transaction_amount = 15`, `payer_email` presente, `back_url = https://app.barberos.fashion/payment/success` -> `400 Invalid value for back_url, must be a valid URL`
- `transaction_amount = 15`, `payer_email` presente, `back_url = https://app.barberos.fashion` -> `201`, `status = pending`, `init_point` presente

Nota de implementación actual:

- el backend mantiene `success`, `pending` y `failure` para la UI, pero normaliza el `back_url` del `preapproval` a la raíz compatible
- si la configuración trae un path válido, el flujo recurrente lo reduce al origin raíz antes de llamar a Mercado Pago
- si el `back_url` no es una URL absoluta compatible, Barber Manager bloquea localmente el `preapproval`

### Shape funcional de bloqueo local para recurrente

Los bloqueos locales de configuración antes de llamar a `/preapproval` devuelven payload estructurado:

```json
{
  "code": "MERCADOPAGO_RECURRING_CONFIGURATION_ERROR",
  "reason": "INVALID_RECURRING_AMOUNT",
  "message": "Mercado Pago requiere transaction_amount >= 15 ARS para suscripciones recurrentes en Argentina.",
  "provider": "MERCADO_PAGO",
  "countryCode": "AR",
  "currency": "ARS"
}
```

Razones esperadas:

- `INVALID_RECURRING_AMOUNT`
- `INVALID_PAYER_EMAIL`
- `INVALID_BACK_URL`

Mensajes esperados:

- monto `ARS` menor a `15` bloquea localmente
- `payer_email` faltante bloquea localmente
- `back_url` inválida o no compatible bloquea localmente

Bloque sugerido para `app.barberos.fashion`:

```nginx
location = /payment/mercadopago/return {
  proxy_pass http://web:80/payment/mercadopago/return.html;
  proxy_http_version 1.1;

  proxy_set_header Host $host;
  proxy_set_header X-Real-IP $remote_addr;
  proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
  proxy_set_header X-Forwarded-Proto https;
}

location / {
  try_files $uri /index.html;
}
```

## 4. Probar flujo completo

Flujo esperado:

1. Levantar base, API y web local.
2. Confirmar que `npm run mercadopago:whoami` devuelve `matchesConfiguredSeller: true`.
3. Register con plan pago.
4. Crear `Account` con estado `pending_payment`.
5. Backend crea la suscripcion recurrente `preapproval` con el vendedor TEST.
6. Frontend redirige a `sandbox_init_point` o `init_point` de la suscripcion.
7. Iniciar sesión en checkout con la cuenta compradora TEST.
8. Pagar con una tarjeta de prueba aprobada.
9. Volver por `success`, `pending` o `failure`.
10. Webhook o consulta backend confirma el pago.
11. Habilitar dashboard solo cuando el backend confirme el estado correcto.

Resultado esperado:

- `success_url` por si sola no activa nada.
- El dashboard queda habilitado solo si la suscripcion pasa a `ACTIVE` desde backend.
- En upgrades, `Cuenta.plan` no debe cambiar hasta que Mercado Pago informe la suscripcion recurrente como `ACTIVE`.

## 5. Comandos exactos

```bash
docker compose up -d
npm install
npm run prisma:push
npm run prisma:generate
env -u NODE_OPTIONS npm run dev:api
env -u NODE_OPTIONS npm run dev:web
npm run mercadopago:whoami
```

La web local debe abrir en `http://localhost:5174`.

## 6. Webhooks locales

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

Importante:

- `MERCADOPAGO_WEBHOOK_URL` debe ser una URL publica real para que el webhook funcione.
- Si la preferencia queda con `notification_url` en `http://localhost:4000/...`, Mercado Pago no podra confirmar el resultado final desde internet.

## 7. Endpoint interno esperado

El frontend debe hablar solo con el backend de Barber Manager:

```http
POST /api/payments/mercado-pago/recurring-subscriptions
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
  "checkoutUrl": "https://...",
  "subscription": {
    "providerReferenceType": "PREAPPROVAL",
    "providerReferenceId": "preapp_123"
  }
}
```

Comportamiento esperado:

- El frontend llama al backend.
- El backend crea la suscripcion recurrente usando el `MERCADOPAGO_ACCESS_TOKEN` privado.
- El frontend recibe `checkoutUrl`.
- El frontend redirige a Mercado Pago.

## 7.1 Endpoints de diagnostico profundo

Para dejar de probar a ciegas, Barber Manager ahora expone estos endpoints de backend para validar la integracion sandbox con datos reales de Mercado Pago:

```http
GET /api/payments/mercadopago/debug/me
GET /api/payments/mercadopago/status/:paymentId
GET /api/payments/mercadopago/preference/:preferenceId
GET /api/payments/mercadopago/preapproval/:preapprovalId
GET /api/payments/mercadopago/authorized-payment/:authorizedPaymentId
```

Uso esperado:

- `debug/me` confirma que el token activo pertenece al vendedor TEST correcto.
- `status/:paymentId` consulta el pago real en Mercado Pago y devuelve un JSON sanitizado con:
  - `status`
  - `status_detail`
  - `payment_method_id`
  - `payment_type_id`
  - `transaction_amount`
  - `currency_id`
  - `external_reference`
  - `date_created`
  - `date_approved`
  - `date_last_updated`
  - `live_mode`
  - `metadata`
  - `order`
  - `collector_id`
  - `merchant_account_id`
  - `payer` con email e identificacion enmascarados
- `preference/:preferenceId` permite inspeccionar la preferencia real cuando el checkout falla antes de generar `payment_id` o antes de redirigir a Barber Manager.
- `preapproval/:preapprovalId` permite inspeccionar la suscripcion recurrente creada en Mercado Pago, su estado y proximo cobro.
- `authorized-payment/:authorizedPaymentId` permite inspeccionar el cobro concreto asociado a una suscripcion recurrente.

## 7.2 Webhooks recurrentes esperados

El webhook de Barber Manager ahora debe aceptar y procesar estos recursos de Mercado Pago:

- `payment`
- `preapproval`
- `authorized_payment`

Comportamiento esperado:

- Cada webhook se audita en `PaymentWebhookEvent`.
- `preapproval` sincroniza el estado general de la suscripcion recurrente.
- `authorized_payment` actualiza el ultimo estado de cobro y puede re-sincronizar la suscripcion asociada.
- El plan operativo de la cuenta se actualiza solo cuando la suscripcion queda `ACTIVE`.

## 7.3 Politica local de cambios de plan

Primera version implementada para Barber Manager:

- Upgrade: crea un `preapproval` nuevo. La cuenta queda con `changeStatus = UPGRADE_PENDING` y el plan operativo no cambia hasta que Mercado Pago confirme la nueva suscripcion. Cuando el nuevo `preapproval` queda `ACTIVE`, Barber Manager intenta cancelar la suscripcion anterior y recien ahi activa el nuevo plan.
- Downgrade entre planes pagos: se programa localmente con `changeStatus = DOWNGRADE_SCHEDULED`, se mantiene el plan actual hasta `changeEffectiveAt` y se actualiza el `preapproval` actual para que el proximo cobro use el importe del plan menor.
- Downgrade a `INITIAL`: se programa para fin de ciclo y se cancela la renovacion automatica en Mercado Pago en el momento de la solicitud.
- Cancelacion del servicio: usa `changeStatus = CANCELLATION_SCHEDULED`, cancela la renovacion automatica en Mercado Pago y mantiene acceso premium hasta `changeEffectiveAt`. Al vencer, la cuenta vuelve a `INITIAL` con estado `TRIAL`.
- Reactivacion: si la cancelacion todavia no vencio, intenta reactivar el `preapproval` actual y limpia la cancelacion programada.

Auditoria local:

- Los webhooks siguen en `PaymentWebhookEvent`.
- Los cambios funcionales de plan y lifecycle quedan en `AccountSubscriptionChange`.

Endpoints nuevos:

```http
POST /api/payments/subscription/change-plan
POST /api/payments/subscription/cancel
POST /api/payments/subscription/reactivate
```

Cuando la web vuelve por `/payment/success`, `/payment/pending` o `/payment/failure`, las pantallas consultan ese endpoint si reciben `payment_id` o `collection_id`.

Si el checkout queda en una pantalla propia de Mercado Pago como `.../congrats/recover/error`, usar `preference/:preferenceId` con el `pref_id` o `preference_id` visible en la URL.

## 7.2 Diagnostico de preferencia rota

Si el endpoint de preferencia devuelve algo como esto:

```json
{
  "back_urls": {
    "failure": "",
    "pending": "",
    "success": ""
  },
  "notification_url": "http://localhost:4000/api/payments/mercado-pago/webhook"
}
```

la preferencia no tiene retorno utilizable para Barber Manager.

Consecuencias:

- Si el checkout falla, Mercado Pago puede no volver a `/payment/failure`.
- Si el pago queda pendiente o aprobado, el webhook no podra confirmar el estado desde localhost.

Accion recomendada:

1. Exponer frontend y backend con una URL publica temporal.
2. Configurar `MERCADOPAGO_SUCCESS_URL`, `MERCADOPAGO_PENDING_URL`, `MERCADOPAGO_FAILURE_URL` y `MERCADOPAGO_WEBHOOK_URL` con esas URLs publicas.
3. Crear una preferencia nueva.
4. Revalidar `back_urls` y `notification_url` con el endpoint de preferencia.

## 7.3 Evidencia minima que hay que capturar en cada rechazo

Si Mercado Pago rechaza o deja pendiente el cobro, registrar siempre:

1. URL completa de retorno en el navegador.
2. `payment_id` o `collection_id`.
3. `merchant_order_id`.
4. `preference_id`.
5. `status`.
6. `status_detail`.
7. `payment_method_id`.
8. `payment_type_id`.
9. `external_reference`.
10. `transaction_amount`.
11. `x-request-id` de la respuesta de Mercado Pago.

Para suscripciones recurrentes `preapproval` en Argentina (`country = AR`, `currency_id = ARS`), el monto minimo admitido por soporte de Mercado Pago es `15`.

- si `transaction_amount < 15`, Barber Manager ahora bloquea localmente la solicitud antes de llamar a `/preapproval`
- `payer_email` es obligatorio; si falta o es inválido, Barber Manager bloquea localmente la solicitud antes de llamar a `/preapproval`
- el rechazo remoto `403 PA_UNAUTHORIZED_RESULT_FROM_POLICIES` puede aparecer cuando se intenta crear un `preapproval` ARS por debajo de ese minimo
- en una prueba real exitosa con `transaction_amount = 15`, `payer_email` válido y `back_url = https://app.barberos.fashion`, Mercado Pago respondió `201` con `x-request-id = f50392d0-94ba-468f-bf03-2905b314badf`
- si el error persiste con `transaction_amount >= 15`, capturar tambien `application_id` y `x-request-id` para soporte

Con eso ya no hace falta cambiar de tarjeta a ciegas: el motivo tecnico queda expuesto desde la API y en el bloque `Diagnostico Mercado Pago` que aparece en desarrollo.

## 8. Tarjeta de prueba para aprobado

Usar una tarjeta de prueba aprobada de Mercado Pago. No guardar estos datos en base ni en el frontend.

Ejemplo de prueba aprobada:

- Número: `5031 7557 3453 0604`
- Vencimiento: `11/30`
- CVV: `123`
- Nombre: APRO
- DNI: DNI 12345678

## 8.1 Interpretacion rapida de status_detail

Tabla operativa para sandbox:

- `accredited`: pago aprobado.
- `pending_contingency`: pago en proceso.
- `pending_review_manual`: revision manual pendiente.
- `cc_rejected_bad_filled_card_number`: numero de tarjeta invalido.
- `cc_rejected_bad_filled_date`: vencimiento invalido.
- `cc_rejected_bad_filled_security_code`: CVV invalido.
- `cc_rejected_bad_filled_other`: otro dato de tarjeta invalido.
- `cc_rejected_call_for_authorize`: requiere autorizacion del emisor.
- `cc_rejected_card_disabled`: tarjeta deshabilitada.
- `cc_rejected_duplicated_payment`: intento duplicado.
- `cc_rejected_high_risk`: rechazo por riesgo.
- `cc_rejected_insufficient_amount`: fondos insuficientes.
- `cc_rejected_invalid_installments`: cuotas invalidas.
- `cc_rejected_max_attempts`: demasiados intentos.
- `cc_rejected_other_reason`: rechazo sin motivo mas especifico.

Si aparece un `status_detail` nuevo, agregarlo al mapeo del frontend y conservar el valor tecnico exacto en el bloque de diagnostico.

## 9. Casos a validar manualmente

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

Nota para sandbox y diagnostico recurrente:

- no usar `transaction_amount` menor a `15` si el `preapproval` es `ARS`
- el script `npm run mercadopago:preapproval-diagnostics -w @barberos/api -- --payer-email ...` ahora usa `--amount 15` por default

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
4. Confirmar que el bloque `Diagnostico Mercado Pago` muestre query params y respuesta del endpoint `status/:paymentId`.
5. Confirmar que `status_detail` tenga traduccion legible sin perder el valor tecnico original.

### Caso 6. Webhook

1. Exponer backend con `ngrok`.
2. Configurar `MERCADOPAGO_WEBHOOK_URL` publica.
3. Ejecutar pago sandbox.
4. Confirmar que el webhook actualice la suscripcion en Barber Manager.
5. Revisar logs de API y verificar que queden registrados:
  - headers relevantes
  - query
  - body sanitizado
  - `paymentId`
  - tipo de evento

## 10. Protocolo de diagnostico recomendado

Cuando falle un pago sandbox, seguir siempre este orden:

1. Ejecutar `npm run mercadopago:whoami` y confirmar `matchesConfiguredSeller: true`.
2. Reproducir una sola vez el intento de checkout.
3. Capturar la URL completa de `/payment/failure` o `/payment/pending`.
4. Leer el bloque `Diagnostico Mercado Pago` de la web en desarrollo.
5. Consultar `GET /api/payments/mercadopago/status/:paymentId`.
6. Revisar el `status_detail` real antes de tocar tarjetas, montos o credenciales.
7. Recién después decidir si el problema es:
  - dato de tarjeta sandbox
  - mismatch vendedor/comprador
  - preferencia mal armada
  - webhook no alcanzable
  - retorno local sin confirmacion backend

### Caso 7. Gating posterior al login

1. Iniciar sesion con cuenta en `PENDING_PAYMENT`.
2. Confirmar bloqueo de dashboard.
3. Iniciar sesion con cuenta en `ACTIVE`.
4. Confirmar acceso.
5. Iniciar sesion con cuenta en `PAST_DUE`.
6. Confirmar acceso con banner.
7. Iniciar sesion con cuenta en `SUSPENDED` o `CANCELLED`.
8. Confirmar bloqueo.
