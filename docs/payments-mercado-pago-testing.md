# Mercado Pago Testing y operacion SaaS

Esta guia resume el estado actual del flujo SaaS con Mercado Pago en Barberos.fashion y Barber Manager. No describe una operacion multi-pais activa en produccion: en esta etapa la salida comercial es Argentina-only.

## Estado operativo actual

- La plataforma comercial opera por ahora solo para Argentina.
- Pais default: Argentina (`AR`).
- Moneda default: `ARS` / pesos argentinos.
- Provider SaaS default para Argentina: `MERCADO_PAGO`.
- Rebill no es el provider default para Argentina, pero sigue preservado como provider tecnico y experimental para pruebas y futura expansion.
- La matriz multi-pais y multi-provider sigue existiendo a nivel de helpers, configuracion y servicios.
- Otros paises pueden seguir modelados en la matriz, pero en la web quedan como inactivos o `proximamente`.

## Reglas de seguridad y consistencia

- No poner credenciales reales en el repo.
- No commitear `.env`.
- No guardar tarjetas.
- No guardar `ACCESS_TOKEN` en frontend.
- No exponer el `ACCESS_TOKEN` completo en logs, respuestas o UI.
- No activar la cuenta solo por `success_url`, `return_url` o una redireccion del checkout.
- La activacion depende del backend, del webhook o de una sincronizacion segura contra el proveedor.

## Superficie operativa de configuracion

La configuracion operativa de Mercado Pago se administra desde Superadmin en `Configuraciones > Variables de entorno` y no desde un menu visible `Mercado Pago`.

Resolucion actual:

1. configuracion cifrada en DB administrada por Superadmin
2. fallback operativo desde `.env` solo si no existe configuracion activa en DB

Si la plataforma esta operando con fallback desde `.env`, la UI de Superadmin muestra la advertencia operativa correspondiente.

Comandos utiles:

```bash
npm run mercadopago:whoami
npm run mercadopago:import-env
```

Si ya existe configuracion en DB y queres reemplazarla explicitamente con `.env`:

```bash
npm run mercadopago:import-env -- --replace-existing
```

## Variables recomendadas para pruebas

```env
MERCADOPAGO_ENV=sandbox
MERCADOPAGO_ACCESS_TOKEN=APP_USR-... o TEST-...
MERCADOPAGO_PUBLIC_KEY=APP_USR-... o TEST-...
MERCADOPAGO_SELLER_USER_ID=TU_USER_ID_VENDEDOR_TEST
MERCADOPAGO_BACK_URL=https://barberos.fashion/payment/mercadopago/return
MERCADOPAGO_SUCCESS_URL=https://app.barberos.fashion/payment/success
MERCADOPAGO_PENDING_URL=https://app.barberos.fashion/payment/pending
MERCADOPAGO_FAILURE_URL=https://app.barberos.fashion/payment/failure
MERCADOPAGO_WEBHOOK_URL=https://api.barberos.fashion/api/payments/mercado-pago/webhook
```

Notas:

- Para Argentina usar `site_id = MLA`.
- Estas credenciales deben existir solo en backend o en un entorno local seguro.
- `SYSTEM_SECRET_ENCRYPTION_KEY` es obligatoria para importar o persistir secretos en DB cifrada.
- El frontend no necesita `ACCESS_TOKEN`.
- El access token debe pertenecer al vendedor TEST o productivo correcto.
- No importar placeholders del tipo `TEST-TU_ACCESS_TOKEN_COMPLETO`.

Variables opcionales antifraude:

```env
MERCADOPAGO_HIGH_RISK_RETRY_COOLDOWN_HOURS=24
MERCADOPAGO_RECURRING_CREATE_PENDING_ENABLED=false
```

- `MERCADOPAGO_HIGH_RISK_RETRY_COOLDOWN_HOURS` bloquea reintentos inmediatos cuando el último `status_detail` persistido es `cc_rejected_high_risk`.
- `MERCADOPAGO_RECURRING_CREATE_PENDING_ENABLED=true` habilita un experimento controlado para enviar `status: "pending"` al crear `preapproval` recurrente.
- El flag de `status: "pending"` es experimental y no debe quedar activo por defecto.

## Diagnostico productivo de back_url

Hallazgo confirmado en produccion:

- Mercado Pago rechazo como `back_url`:
	- `https://app.barberos.fashion/payment/mercadopago/return`
	- `https://app.barberos.fashion/payment/success`
- Mercado Pago acepto y creo `preapproval` con `HTTP 201` para:
	- `https://barberos.fashion`
	- `https://www.google.com`
	- `https://www.mercadopago.com.ar`

Conclusion operativa:

- el problema no era el modelo `preapproval`
- no era el token
- no era el seller
- no era el monto
- el rechazo estaba en usar `app.barberos.fashion` como `back_url`

Flujo definitivo aplicado:

- `mercadopago.back_url` productiva debe apuntar a `https://barberos.fashion/payment/mercadopago/return`
- si Mercado Pago solo aceptara la raiz, la landing publica debe detectar los parametros de retorno y canonizar internamente hacia `/payment/mercadopago/return`
- el sitio de app sigue en `https://app.barberos.fashion`
- el webhook productivo se mantiene en `https://api.barberos.fashion/api/payments/mercado-pago/webhook`

## Flujo recurrente actual para SaaS

El flujo recurrente SaaS usa Mercado Pago cuando la combinacion es `AR + ARS`.

Endpoint principal:

- `POST /api/payments/mercado-pago/recurring-subscriptions`

Validaciones locales antes de llamar a Mercado Pago:

- el importe debe ser mayor o igual a `ARS 15`
- `ARS 15` exactos es valido
- `payer_email` es obligatorio
- `back_url` debe ser real, soportada y no ficticia
- la moneda operativa para Argentina debe ser `ARS`
- el plan pago debe ser valido para generar una suscripcion recurrente

### Monto minimo ARS 15

Mercado Pago recurrente en Argentina requiere `transaction_amount >= 15 ARS`.

Comportamiento esperado:

- si el importe es menor a `ARS 15`, el backend bloquea el pedido antes de llamar a Mercado Pago
- si el importe es `ARS 15` exactos, el backend permite continuar

Esto evita mandar requests invalidos al `preapproval` y hace visible el motivo real del rechazo.

### payer_email obligatorio

`payer_email` es obligatorio para crear la suscripcion recurrente.

Resolucion actual del email:

- desde la cuenta, si la cuenta ya tiene un email propietario utilizable
- desde el usuario autenticado o JWT, si corresponde y el dato existe
- si no se puede resolver un email valido, el endpoint falla con error controlado y no llama a Mercado Pago

### back_url real y soportada

El backend no debe usar `back_url` ficticias, placeholders ni rutas inventadas.

Ruta real implementada para retorno en web:

```text
/payment/mercadopago/return
```

Comportamiento esperado:

- la `back_url` enviada a Mercado Pago debe resolver a esa ruta real sobre el origen web configurado
- el backend valida que la ruta sea soportada
- el backend rechaza `back_url` invalidas, placeholders o valores no compatibles
- `success_url` y `return_url` no activan la cuenta por si solas
- para produccion, el origen publico aceptado por Mercado Pago es `https://barberos.fashion`, no `https://app.barberos.fashion`

La activacion depende de backend, webhook o sincronizacion segura.

### Retorno publico y sincronizacion backend

La vuelta desde Mercado Pago no debe depender de una sesion existente en `app.barberos.fashion`.

Implementacion vigente:

- landing publica: `GET https://barberos.fashion/payment/mercadopago/return`
- sync publico backend: `GET https://api.barberos.fashion/api/payments/mercado-pago/return-status`
- el frontend publico reenvia la query completa al backend
- el backend intenta resolver por `preapproval_id` y luego por `external_reference`
- si encuentra la suscripcion, sincroniza contra Mercado Pago y persiste el estado actualizado
- si no puede confirmar la relacion, responde `unknown` con un mensaje seguro
- al finalizar, la landing ofrece volver a `https://app.barberos.fashion/login` o abrir el panel

## Trazabilidad MP recurrente

Decision vigente:

- no se implementa payer enrichment real por ahora
- no se agregan `identification`, `address` ni `phone` al payload de `POST /preapproval` directo
- no se usan datos de `Barberia` como si fueran datos del titular pagador

Motivo:

- no existe todavia un buyer profile consistente con documento, direccion y telefono normalizado del pagador
- el relevamiento no encontro evidencia suficiente para enviar `identification`, `address` o `phone` en `POST /preapproval` directo sin aumentar riesgo tecnico u operativo

Implementacion vigente de trazabilidad tecnica:

- `external_reference`: referencia tecnica local de la suscripcion SaaS
- `metadata`: solo claves tecnicas minimas para conciliacion y debugging

Metadata permitida:

- `accountId`
- `subscriptionId`
- `planId`
- `billingCycle`
- `provider = MERCADO_PAGO`
- `source = saas_subscription`
- `environment`

Metadata prohibida:

- no usar DNI
- no usar CUIT
- no usar direccion
- no usar telefono
- no usar nombre completo
- no usar email completo si no hace falta

Politica de logs:

- registrar si se envio `external_reference`
- registrar solo `metadataKeys`
- registrar `hasDeviceSessionId: true|false`
- no loguear `deviceSessionId` completo
- no loguear tokens
- no loguear PII

## Verificacion del vendedor

Ejecutar:

```bash
npm run mercadopago:whoami
```

Resultado esperado:

- `accessTokenKind` puede ser `TEST` o `APP_USR`
- `tokenOwner.userId` debe coincidir con `MERCADOPAGO_SELLER_USER_ID`
- `matchesConfiguredSeller` debe ser `true`

Si `matchesConfiguredSeller` es `false`, el checkout puede rechazar el flujo por mezclar comprador y vendedor.

## Usuarios sandbox

Los usuarios `Owner`, `Barbero` y `Administrator` viven en la base de datos de Barberos.

Los usuarios creados en Mercado Pago con `POST /users/test` son solo compradores o vendedores ficticios para sandbox. No representan usuarios reales del SaaS y no deben reutilizarse como cuentas operativas del sistema.

## Webhooks y sincronizacion

La explicacion operativa de webhooks se mantiene:

- `payment`: sincroniza pagos de checkout clasico
- `preapproval`: sincroniza el estado general de la suscripcion recurrente
- `authorized_payment`: sincroniza el cobro concreto del ciclo recurrente

Mercado Pago no puede llamar `localhost` directamente. Para pruebas locales de webhook se puede usar `ngrok` u otra URL publica hacia:

```text
/api/payments/mercado-pago/webhook
```

`notification_url` debe ser publica y alcanzable por Mercado Pago.

Importante:

- el webhook sigue siendo necesario para confirmacion confiable e idempotente
- el webhook no era la causa del rechazo de `back_url`

## Flujo de prueba recomendado

1. Levantar base, API y web local.
2. Confirmar que `npm run mercadopago:whoami` devuelve `matchesConfiguredSeller: true`.
3. Registrar o preparar una cuenta con plan pago en `AR` y moneda `ARS`.
4. Confirmar que el precio a enviar sea `>= 15`.
5. Confirmar que `payer_email` puede resolverse desde cuenta o usuario autenticado.
6. Confirmar que la `back_url` final apunte a `/payment/mercadopago/return`.
7. Crear la suscripcion recurrente.
8. Redirigir a `sandbox_init_point` o `init_point`.
9. Completar el checkout con un comprador TEST.
10. Esperar webhook o consulta backend para confirmar el estado real.
11. Habilitar el acceso solo cuando backend confirme la activacion.

## Criterios operativos de aprobacion segun soporte MP

- no hacer self-payment
- no usar tarjeta del seller
- no usar emails internos de la plataforma para compradores productivos
- usar compradores reales en produccion
- usar `test_users` para validacion tecnica en sandbox
- evitar importes repetidos en pocas horas
- contemplar warm-up de los primeros cobros reales

## Troubleshooting

### Monto menor a ARS 15

Problema:

- el plan o importe recurrente enviado es menor a `15`

Comportamiento esperado:

- el backend rechaza localmente la solicitud antes de llamar a Mercado Pago

Revision:

- corregir precios del plan en `Configuraciones > Planes`
- confirmar que el monto enviado para Argentina este en `ARS`

### payer_email faltante

Problema:

- no se pudo resolver `payer_email` desde cuenta ni desde el usuario autenticado

Comportamiento esperado:

- el endpoint falla con error controlado

Revision:

- verificar email del owner de la cuenta
- verificar email del usuario autenticado en el flujo actual

### payer_email invalido

Problema:

- el valor resuelto existe pero no tiene formato de email valido

Comportamiento esperado:

- el backend rechaza la solicitud con motivo controlado y no llama a Mercado Pago

### back_url invalida

Problema:

- la configuracion trae un placeholder, una URL no soportada o una ruta distinta de la implementada

Comportamiento esperado:

- el backend rechaza localmente la solicitud

Revision:

- usar la ruta real `/payment/mercadopago/return`
- revisar `WEB_ORIGIN` y `MERCADOPAGO_BACK_URL`

### notification_url no publica

Problema:

- Mercado Pago no puede alcanzar la `notification_url`

Impacto:

- la activacion y sincronizacion quedan demoradas o directamente no se actualizan

Revision:

- publicar la URL del backend
- validar certificados, DNS y reachability externa

### Credenciales Mercado Pago incorrectas

Problema:

- access token, public key o seller user id no corresponden al vendedor esperado

Revision:

- correr `npm run mercadopago:whoami`
- confirmar `matchesConfiguredSeller: true`
- revisar la fuente activa de configuracion en DB o `.env`

### Pais o moneda no activos

Problema:

- la cuenta no esta en el mercado activo actual o intenta usar una moneda no operativa para Argentina

Comportamiento esperado:

- no debe caer silenciosamente a Argentina
- los paises no activos en web deben verse como inactivos o `proximamente`

Revision:

- confirmar `countryCode = AR`
- confirmar moneda `ARS`
- revisar politica de provider y catalogo de paises compartido

## Recordatorio sobre Rebill

Rebill sigue preservado como provider tecnico y experimental. No fue eliminado. Lo que cambio es la politica operativa visible: para Argentina el default SaaS actual es Mercado Pago.