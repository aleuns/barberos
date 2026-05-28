# Rebill para SaaS

## Objetivo de este slice

- Mantener `MERCADO_PAGO` como default operativo para `PLATFORM_SAAS`.
- Incorporar Rebill detras de configuracion segura y feature flags.
- Centralizar la estrategia comercial en la misma pantalla de `Planes`.
- No otorgar acceso desde el frontend por un `success` del checkout sin confirmacion backend.

## Variables operativas

- `REBILL_ENABLED`: habilita el proveedor en backend.
- `REBILL_ENV`: `sandbox` o `production`.
- `REBILL_API_BASE_URL`: base URL server-side para API autenticada con `x-api-key`. En este slice debe incluir `/v3`.
- `REBILL_CHECKOUT_BASE_URL`: alias publico visible al usuario para checkout cuando exista evidencia documental de que hace falta construir URLs.
- `REBILL_SECRET_KEY`: clave `sk_` solo backend.
- `REBILL_PUBLIC_KEY`: clave `pk_` para futuras integraciones SDK/frontend.
- `REBILL_WEBHOOK_SECRET`: secreto interno de la app para proteger la ruta webhook.
- `REBILL_WEBHOOK_URL`: URL publica del webhook.
- `ALLOW_REBILL_PLAN_SYNC`: guard-rail para permitir sync de planes en produccion.

## Configuracion segura

- Superadmin > Configuraciones > Variables de entorno ahora incluye Rebill.
- Las claves se guardan cifradas en DB usando `SYSTEM_SECRET_ENCRYPTION_KEY`.
- Si no existe configuracion en DB, el backend puede operar con fallback desde `.env`.
- El test de conexion usa `GET https://api.rebill.com/v3/organizations/me` con `x-api-key`.
- La página de documentación se llama `My Organization`, pero el path real es `/organizations/me`.
- `REBILL_API_BASE_URL` y `REBILL_CHECKOUT_BASE_URL` son conceptos distintos.
- `https://pay.rebill.com/barberos-sandbox` es un dominio de pago visible al usuario, no la base de API backend.
- El path anterior `/v3/my-organization` era incorrecto y explicaba el `404` observado durante la validación inicial.

## Planes

La pantalla de `Planes` sigue siendo la fuente comercial unica.

Cada plan ahora puede tener una configuracion Rebill por ciclo:

- `monthly`
- `annual`

Cada ciclo mantiene:

- `enabled`
- `remotePlanIdSandbox`
- `remotePlanIdProduction`
- `syncStatus`
- `lastSyncedAt`
- `lastError`
- monedas iniciales: `ARS`, `BRL`, `CLP`, `COP`, `MXN`, `PEN`

Reglas locales:

- un ciclo habilitado debe tener al menos una moneda activa
- la moneda default debe estar activa
- toda moneda activa debe tener `amount > 0`
- guardar configuracion local no llama a Rebill
- sincronizar con Rebill es una accion explicita
- sincronizar en produccion requiere `ALLOW_REBILL_PLAN_SYNC=true`

## Sync con Rebill

Endpoint backend:

- `POST /system/plans/:code/rebill/sync`

Body:

```json
{
  "billingCycle": "monthly"
}
```

Comportamiento:

- si ya existe `remotePlanId*` para el entorno activo, hace `PATCH ${REBILL_API_BASE_URL}/plans/:id`
- si no existe, hace `POST ${REBILL_API_BASE_URL}/plans`
- el payload usa precios multi-moneda del ciclo local
- el estado remoto se crea como `active` o `draft` segun el plan local

## Gateway SaaS

El `RebillGateway` actual usa hosted checkout con `payment-links`:

- crea un `payment-link` de tipo `plan`
- usa `paymentLink.url` como fuente de verdad si la API devuelve una URL completa
- prefija metadata con referencias locales de cuenta/suscripcion/plan/ciclo
- elige moneda por pais cuando existe (`AR`, `BR`, `CL`, `CO`, `MX`, `PE`) o cae a la default activa

Notas de integracion:

- no usar `REBILL_CHECKOUT_BASE_URL` para validar organizacion ni otras llamadas autenticadas backend
- no enviar `x-api-key` a `pay.rebill.com` salvo evidencia documental explicita
- si la API algun dia devuelve solo `slug` o `id` para checkout, recien ahi evaluar construir la URL publica con `REBILL_CHECKOUT_BASE_URL`
- mientras no exista esa evidencia, no inventar el formato final de la URL publica

Notas:

- el gateway todavia no es el default para Argentina
- si no hay plan remoto sincronizado para el ciclo/entorno, el gateway falla de forma controlada
- el acceso no debe otorgarse por redirect o success de frontend solamente

### Mensajes funcionales esperados en provider selection

Cuando la policy o un override apuntan a Rebill y no puede operarse, el checkout SaaS debe bloquear con respuesta clara:

```json
{
  "code": "PROVIDER_SELECTION_BLOCKED",
  "reason": "MISSING_REMOTE_PLAN",
  "message": "La policy del pais BR apunta a Rebill, pero falta un remotePlanId sincronizado para PROFESSIONAL (monthly, BRL).",
  "provider": "REBILL",
  "countryCode": "BR",
  "currency": "BRL",
  "plan": "PROFESSIONAL",
  "billingCycle": "monthly"
}
```

Razones frecuentes para Rebill:

- `PROVIDER_DISABLED`
- `MISSING_PROVIDER_CONFIG`
- `MISSING_REMOTE_PLAN`

Mensajes esperados:

- si `REBILL_ENABLED=false` o la config segura lo deshabilita: bloqueo claro
- si faltan credenciales o URLs requeridas: bloqueo claro
- si falta `remotePlanId` o moneda activa para el ciclo: bloqueo claro y sin crear payment-link

### Payload correcto para `payment-links` tipo plan

Endpoint real:

- `POST https://api.rebill.com/v3/payment-links`

Reglas confirmadas por doc y sandbox:

- `plan.id` es obligatorio para links recurrentes tipo `plan`
- `title` es obligatorio
- `paymentMethods` es obligatorio y debe coincidir con métodos/currency habilitados en la organización
- `prices` no corresponde cuando el link usa `plan`
- `redirectUrls` es opcional
- no usar `localhost` en `redirectUrls` porque Rebill lo rechaza
- usar `prefilledFields.customer.countryCode`, no `country`
- el endpoint exige `sk_`; `pk_` no sirve para crear ni consultar links privados

Payload mínimo validado en sandbox:

```json
{
  "title": [
    { "language": "es", "text": "Professional mensual" },
    { "language": "en", "text": "Professional mensual" }
  ],
  "description": [
    { "language": "es", "text": "Sandbox validation payment link" },
    { "language": "en", "text": "Sandbox validation payment link" }
  ],
  "paymentMethods": [
    { "methods": ["card"], "currency": "ARS" }
  ],
  "plan": {
    "id": "test_pln_07c9f8c48e0746b49820b645628304bb"
  },
  "prefilledFields": {
    "customer": {
      "email": "sandbox.rebill.validation@example.com",
      "fullName": "Sandbox Validation",
      "countryCode": "AR",
      "language": "es"
    }
  },
  "showCoupon": false,
  "metadata": {
    "provider": "REBILL",
    "scope": "PLATFORM_SAAS",
    "accountId": "sandbox-validation-account",
    "subscriptionId": "sandbox-validation-subscription",
    "planCode": "PROFESSIONAL",
    "planId": "professional_monthly",
    "billingCycle": "monthly",
    "currency": "ARS"
  }
}
```

## Webhooks

Rebill no firma webhooks con header criptografico.

Defensa en profundidad recomendada:

- usar una ruta no adivinable con `REBILL_WEBHOOK_SECRET`
- responder rapido `2xx`
- verificar el estado real via API antes de aplicar efectos finales
- deduplicar por `webhook.logId`

Webhook implementado en este slice:

- endpoint productivo esperado:
  `https://api.barberos.fashion/api/payments/rebill/webhook`
- endpoint local:
  `http://localhost:4000/api/payments/rebill/webhook`
- para pruebas locales desde el panel de Rebill usar ngrok o equivalente, por ejemplo:
  `ngrok http 4000`
- registrar en Rebill la URL publica que exponga `/api/payments/rebill/webhook`

Comportamiento implementado:

- normalizacion de `payment.*` y `subscription.*`
- auditoria completa en `PaymentWebhookEvent` con payload sanitizado
- idempotencia por `webhook.logId`
- resolucion de cuenta por `externalReference`, `metadata.accountId`, `providerReferenceId` y `providerPaymentId`
- si el evento no se puede asociar a una cuenta local, se registra igual y responde `200`
- activacion solo por webhook confirmado o por consulta backend segura a Rebill
- no se activa ninguna cuenta por frontend ni por crear el `payment-link`

Estado actual de enums y referencias Rebill:

- `PaymentProvider` en schema incluye:
  `MERCADO_PAGO`, `REBILL`, `MANUAL`
- `PaymentProviderReferenceType` en schema incluye:
  `CHECKOUT_PREFERENCE`, `PREAPPROVAL`, `REBILL_SUBSCRIPTION`
- `REBILL_PAYMENT` no existe hoy en el schema
- `REBILL_PAYMENT_LINK` no existe hoy en el schema

Estado del workaround temporal:

- resuelto en desarrollo y en la base de tests
- el webhook ya persiste normalmente:
  - `provider = REBILL`
  - `providerReferenceType = REBILL_SUBSCRIPTION`
  - `providerReferenceId = subscriptionId`
  - `providerPaymentId = paymentId`
- para que los tests acepten ese valor enum, la superficie correcta a sincronizar es la base derivada de tests mediante:
  `npm run test:db:push -w @barberos/api`
- no se generó migración productiva nueva en este slice
- la deuda abierta queda solo en la estrategia de despliegue/alineación productiva si algún entorno remoto todavía no tiene aplicado ese enum

## Endpoints Superadmin involucrados

- `GET /system/rebill`
- `PUT /system/rebill`
- `POST /system/rebill/import-env`
- `POST /system/rebill/test-connection`
- `GET /system/plans`
- `PUT /system/plans/:code`
- `POST /system/plans/:code/rebill/sync`

## Validacion

La validacion del slice Rebill se separa en dos modos.

### 1. Offline o mock

Debe poder correr sin credenciales reales y sin salida a Rebill.

Cobertura esperada:

- compilacion de API y web
- reglas de negocio del plan multi-moneda y sanitizacion de errores/logs
- payloads locales y resolucion de provider
- permisos `SUPERADMIN` sobre endpoints de sistema
- confirmacion de que `MERCADO_PAGO` sigue siendo el default para `PLATFORM_SAAS`
- confirmacion de que no se intenta llamar a Rebill si `REBILL_ENABLED=false` o si falta `REBILL_SECRET_KEY`

Este modo no valida conectividad externa.

Solo puede considerarse validado si existen logs reales recuperables de tests y, cuando corresponda, de build.

Sin esos logs, el estado correcto es pendiente aunque no haya errores de editor.

### 2. Sandbox real contra Rebill

Solo puede ejecutarse si existen credenciales sandbox reales y la configuracion esta habilitada:

- `REBILL_ENABLED=true`
- `REBILL_SECRET_KEY` valida
- `REBILL_PUBLIC_KEY` valida si el checkout SDK/frontend la requiere
- `REBILL_WEBHOOK_SECRET` disponible para validar webhooks cuando ese slice se implemente
- `ALLOW_REBILL_PLAN_SYNC=true` para sincronizar planes

Cobertura esperada:

- `POST /system/rebill/test-connection` con `GET https://api.rebill.com/v3/organizations/me`
- sync de un plan sandbox con monto chico
- creacion de `payment-link` o checkout hospedado si el endpoint ya esta implementado
- registro de resultados con logs sanitizados

Resultado validado en sandbox local:

- My Organization OK:
  `GET https://api.rebill.com/v3/organizations/me`
- organización detectada:
  `Barberos (Sandbox)`
- entorno detectado:
  `sandbox`
- estado remoto actual de la organización durante esta validación:
  `in_progress`
- sync de plan chico OK para `PROFESSIONAL/monthly`
- `remotePlanId` validado:
  `test_pln_07c9f8c48e0746b49820b645628304bb`
- payment-link OK:
  `POST https://api.rebill.com/v3/payment-links`
- `paymentLink.id` validado:
  `test_pl_affafd287cdd453ab206027d5c92e7b8`
- `paymentLink.url` validada:
  `https://pay.rebill.com/barberos-sandbox/test_pl_affafd287cdd453ab206027d5c92e7b8`
- `type` validado:
  `plan`
- `status` validado:
  `active`
- no se activó ninguna cuenta local por crear el payment-link
- webhook Rebill OK en pruebas focalizadas del backend:
  `POST /api/payments/rebill/webhook`
- suite focalizada validada:
  `9 tests / 9 OK`
- cobertura validada del webhook:
  payload invalido controlado, nueva suscripcion registra evento, pago pending no activa, pago approved activa, pago failed no activa, suscripcion active activa, duplicado no duplica cambios, evento sin cuenta se registra sin romper, payload persistido sin secrets

Validacion real end-to-end del webhook en sandbox:

- URL publica de webhook usada:
  `https://undertone-bleak-sandfish.ngrok-free.dev/api/payments/rebill/webhook`
- verificacion de conectividad HTTP via ngrok hacia Fastify:
  `GET /api/payments/rebill/webhook -> Route GET:/api/payments/rebill/webhook not found`
  Esto es esperable y valida que ngrok llega al API local.
- payment-link sandbox usado para la corrida real:
  `https://pay.rebill.com/barberos-sandbox/test_pl_636be7e3f2df402b943e679962d94c78`
- fixture local asociado:
  - `accountId=cmppqfgb60002srfphruqr8s4`
  - `subscriptionId=cmppqfgb60004srfp7nvyw4w7`
- estado antes de pagar:
  - cuenta en plan `INITIAL`
  - suscripcion en `PENDING_PAYMENT`
  - `providerReferenceId=null`
  - `providerPaymentId=null`
  - `lastProviderStatus=null`
  - `lastPaymentStatus=null`
- eventos reales recibidos y persistidos en `PaymentWebhookEvent`:
  - `subscription.created`
    - `requestId=we_log_f5829566640a4f19ad53df33a3c58124`
    - `resourceId=test_sub_91bbb830a0864ae7a1e89658fc4118d5`
  - `payment.created`
    - `requestId=we_log_b66acd0107b44efe926575259ef19e24`
    - `resourceId=test_pay_e523754649744b19bec72c9723cd49a4`
- estado despues del webhook real:
  - cuenta en plan `PROFESSIONAL`
  - suscripcion en `ACTIVE`
  - `providerReferenceId=test_sub_91bbb830a0864ae7a1e89658fc4118d5`
  - `providerPaymentId=test_pay_e523754649744b19bec72c9723cd49a4`
  - `lastProviderStatus=approved`
  - `lastPaymentStatus=approved`
  - `activatedAt=2026-05-28T17:12:37.439Z`
- cambios registrados en `AccountSubscriptionChange`:
  - `WEBHOOK_SYNC` con nota `rebill_subscription_active`
  - `PAYMENT_APPROVED` con nota `rebill_payment_approved`

Lectura operacional del flujo observado:

- el evento que efectivamente activó esta cuenta en la corrida observada fue `subscription.created` con `status=active`
- el evento `payment.created` con `status=approved` completó la referencia de pago y dejó trazado el cobro aprobado
- ambos quedaron auditados con payloads sanitizados y asociados a la cuenta local por metadata y `externalReference`

Segunda corrida preparada para repetir la validacion real:

- túnel ngrok activo reutilizado:
  `https://undertone-bleak-sandfish.ngrok-free.dev`
- segundo fixture preparado:
  - `accountId=cmpprf67b0002srj62lii5789`
  - `subscriptionId=cmpprf67c0004srj65qglomj6`
- estado inicial del segundo fixture:
  - cuenta en plan `INITIAL`
  - suscripcion en `PENDING_PAYMENT`
  - `providerReferenceId=null`
  - `providerPaymentId=null`
  - `lastProviderStatus=null`
  - `lastPaymentStatus=null`
- segundo payment-link sandbox listo para pago:
  `https://pay.rebill.com/barberos-sandbox/test_pl_c2eb9bb0dfa943faa0c7d460a21e6c60`
- metadata incluida en el payment-link para asociacion:
  - `accountId=cmpprf67b0002srj62lii5789`
  - `subscriptionId=cmpprf67c0004srj65qglomj6`
  - `externalReference=acct-rebill-e2e-1779988880360-vy931q`

Segunda corrida real ejecutada con navegador controlado:

- checkout ejecutado sobre:
  `https://pay.rebill.com/barberos-sandbox/test_pl_c2eb9bb0dfa943faa0c7d460a21e6c60`
- resultado visible del checkout:
  `Pago exitoso`
- referencia mostrada por el checkout:
  `II1779989133821`
- estado despues del webhook real de la segunda corrida:
  - cuenta `cmpprf67b0002srj62lii5789` en plan `PROFESSIONAL`
  - suscripcion `cmpprf67c0004srj65qglomj6` en `ACTIVE`
  - `providerReferenceId=test_sub_93e72bab75094ce2b32d6132996dc6fb`
  - `providerPaymentId=test_pay_59e9eec743b542918233414a921575f1`
  - `lastProviderStatus=active`
  - `lastPaymentStatus=approved`
  - `activatedAt=2026-05-28T17:25:33.033Z`
- eventos reales persistidos en `PaymentWebhookEvent` para la segunda corrida:
  - `subscription.created`
    - `requestId=we_log_4b8ed91a2b994272aa03ab256a589506`
    - `resourceId=test_sub_93e72bab75094ce2b32d6132996dc6fb`
  - `payment.created`
    - `requestId=we_log_06febc584748432792581057195ab7f2`
    - `resourceId=test_pay_59e9eec743b542918233414a921575f1`

Conclusión operativa de la segunda corrida:

- el flujo volvió a activar correctamente por webhook real
- la asociacion siguió resolviéndose por metadata y `externalReference`
- la activacion no dependió de redirección frontend ni de crear el payment-link

Limpieza técnica posterior al webhook:

- se eliminó el workaround temporal del webhook para `providerReferenceType`
- el código volvió a persistir `REBILL_SUBSCRIPTION` directamente
- validaciones completadas luego de esa limpieza:
  - `payments.rebill-webhook.test.ts`: `9 / 9 OK`
  - `rebill-support.test.ts`: `14 / 14 OK`
  - `npm run build -w @barberos/api`: `OK`

## Fase 7.1-7.4 implementada

Backend agregado para operar suscripciones Rebill existentes sin tocar la semántica actual de Mercado Pago.

Superficies nuevas o extendidas:

- `apps/api/src/services/rebill-api.service.ts`
  - `getSubscription(subscriptionId)`
  - `patchSubscription(subscriptionId, body)`
  - `patchSubscriptionPlan(subscriptionId, { planId })`
- `apps/api/src/services/rebill-subscriptions.service.ts`
  - fetch remoto y normalización de suscripción Rebill
  - cancelación inmediata
  - pausa remota
  - reactivación remota
  - cambio de plan remoto inmediato
  - reconciliación backend por `GET /subscriptions/:id`
- `apps/api/src/modules/payments.ts`
  - bifurcación por provider en:
    - `POST /api/payments/subscription/change-plan`
    - `POST /api/payments/subscription/cancel`
    - `POST /api/payments/subscription/pause`
    - `POST /api/payments/subscription/reactivate`
  - alias `GET /api/payments/subscription`
  - reconciliación segura Rebill en lectura de suscripción

Reglas de esta fase:

- `provider = REBILL` usa `providerReferenceType = REBILL_SUBSCRIPTION`
- `cancel now` llama `PATCH /v3/subscriptions/:id { status: "cancelled" }`
- `cancel period_end` queda como intención local y no llama a Rebill hasta la fecha efectiva
- `pause` llama `PATCH /v3/subscriptions/:id { status: "paused" }`
- `change-plan` para `provider = REBILL`:
  - upgrade inmediato usa `PATCH /v3/subscriptions/:id/plan`
  - valida plan remoto sincronizado para el ciclo y la moneda actual
  - deja `pendingPlan` y `changeStatus = UPGRADE_PENDING` hasta confirmación backend
  - `subscription.updated` puede confirmar el plan local cuando Rebill ya refleja el `plan.id` remoto nuevo
  - downgrade programado no llama a Rebill al momento del pedido
  - el backend ejecuta `PATCH /v3/subscriptions/:id/plan` recién en la fecha efectiva
  - la respuesta síncrona de esa ejecución diferida tampoco confirma el plan final
- reconciliación backend programada:
  - busca suscripciones Rebill con cambios pendientes o estados desalineados
  - confirma estado y plan por `GET /v3/subscriptions/:id`
  - registra auditoría local con `note = reconciliation_sync`
  - si el `plan.id` remoto no puede mapearse, deja un evento auditable sin romper el flujo

## Operación por lote

Script operativo disponible:

- `npm run rebill:reconcile-subscriptions -w @barberos/api -- --dry-run --limit 5`

Flags soportados:

- `--dry-run`: consulta candidatas y estado remoto sin persistir cambios locales ni crear `AccountSubscriptionChange`
- `--limit N`: limita la cantidad de candidatas procesadas en el lote
- `--account-id <id>`: restringe la reconciliación a una cuenta concreta
- `--verbose-safe`: imprime detalle sanitizado por suscripción sin exponer secrets ni payloads completos

Cuándo usarlo:

- recuperación operativa ante webhooks perdidos o tardíos
- verificar downgrades diferidos, pausas, cancelaciones o reactivaciones pendientes
- revisar cuentas con `processing`, `retrying`, `defaulted` o planes remotos no mapeados

Métricas a mirar en la salida:

- `scanned`
- `candidates`
- `changed`
- `unchanged`
- `issues`
- `failed`
- `durationMs`

Este job no reemplaza webhooks. Sirve como recuperación y reconciliación segura cuando la verdad remota puede haberse desalineado.

## Operación programada

Objetivo operativo:

- correr reconciliación segura cada 15 minutos como mecanismo de recuperación ante webhooks perdidos, tardíos o estados remotos desalineados
- no reemplazar webhooks ni tomar la ejecución programada como fuente primaria de verdad
- no activar el cron automáticamente en este slice

Comando local recomendado para validación previa:

- `npm run rebill:reconcile-subscriptions -w @barberos/api -- --dry-run --limit 5`

Comando de dry-run por cuenta:

- `npm run rebill:reconcile-subscriptions -w @barberos/api -- --dry-run --account-id <ACCOUNT_ID> --verbose-safe`

Comando productivo sugerido vía Docker Compose:

- `docker compose -f docker-compose.prod.yml --env-file .env.production exec -T api npm run rebill:reconcile-subscriptions -w @barberos/api -- --limit 50`

Cron sugerido:

- cada 15 minutos
- ejemplo de expresión: `*/15 * * * *`
- no habilitarlo todavía hasta definir monitoreo, alertas y ventana operativa

Métricas esperadas en cada corrida:

- `scanned`: suscripciones efectivamente inspeccionadas en el lote
- `candidates`: total de candidatas detectadas para ese filtro antes del `limit`
- `changed`: casos donde la reconciliación confirmó y persistió un cambio local
- `unchanged`: casos válidos sin cambios locales a aplicar
- `issues`: casos auditables que requieren seguimiento, por ejemplo plan remoto no mapeado
- `failed`: errores de ejecución o consulta remota que impidieron reconciliar una candidata
- `durationMs`: duración total del lote

Alertas recomendadas:

- `failed > 0`: revisar conectividad, credenciales, rate limit o errores remotos puntuales
- `issues` repetidos: revisar mapeo de planes remotos, configuración local o eventos que nunca terminan de converger
- `durationMs` alto: revisar tamaño del lote, latencia hacia Rebill o necesidad de acotar `--limit`
- `candidates` creciendo sin `changed`: revisar si hay acumulación de estados pendientes que no están cerrando por webhook ni por reconciliación

Secuencia operativa sugerida:

- primero ejecutar dry-run local o por cuenta cuando haya investigación puntual
- luego usar el comando productivo sugerido en forma manual si hay que recuperar estado real
- recién después definir la automatización por cron, sin modificar todavía la infraestructura desde este documento

Notas:

- este slice solo documenta la operación programada; no crea cron real ni modifica despliegues
- Mercado Pago no se toca
- no cambia el provider default
- no se implementa selección de provider en esta etapa

Ejemplo de salida sanitizada:

```json
{
  "ok": true,
  "mode": "dry-run",
  "environment": "sandbox",
  "scanned": 5,
  "candidates": 12,
  "changed": 2,
  "unchanged": 2,
  "issues": 1,
  "failed": 1,
  "durationMs": 842
}
```

  ## Checklist pre-producción

  Objetivo:

  - habilitar Rebill en producción de forma controlada, reversible y con evidencia operativa
  - mantener Mercado Pago sin cambios durante esta preparación
  - no habilitar todavía selección de provider ni cambiar el provider default
  - no desplegar automáticamente desde este documento

  Variables requeridas:

  - `REBILL_ENABLED`
  - `REBILL_ENV`
  - `REBILL_PUBLIC_KEY`
  - `REBILL_SECRET_KEY`
  - `REBILL_WEBHOOK_SECRET`
  - `REBILL_WEBHOOK_URL`
  - `REBILL_API_BASE_URL`
  - `REBILL_CHECKOUT_BASE_URL`
  - `ALLOW_REBILL_PLAN_SYNC`

  Valores esperados en producción:

  - `REBILL_ENABLED=true` solo cuando la ventana operativa esté aprobada
  - `REBILL_ENV=production`
  - `REBILL_API_BASE_URL` apuntando a la API autenticada de Rebill con `/v3`
  - `REBILL_CHECKOUT_BASE_URL` apuntando al dominio público de checkout esperado por negocio
  - `ALLOW_REBILL_PLAN_SYNC=true` solo durante la sincronización controlada de planes o cuando se quiera permitir ese flujo explícitamente

  Notas sobre comandos:

  - los comandos con Docker Compose de esta sección son sugeridos y deben adaptarse si el archivo o los nombres de servicio difieren del despliegue real
  - en este workspace no existe `docker-compose.prod.yml`, así que esta checklist documenta el runbook pero no valida esa infraestructura

  Checklist operativa:

  1. Backup antes de deploy.
    Ejecutar el procedimiento vigente documentado en [docs/backups.md](/home/alejandro/dev/barber/docs/backups.md) antes de continuar.
    Si el entorno productivo usa el script operativo ya documentado, la prueba manual recomendada es:
    `BACKUP_MANUAL_RUN_ENABLED=true /home/ubuntu/barber-manager/scripts/backup-postgres.sh --manual`

  2. Verificar schema y enums en base remota.
    Confirmar que la base remota ya acepta los enums y referencias usados por Rebill, especialmente `PaymentProvider = REBILL` y `PaymentProviderReferenceType = REBILL_SUBSCRIPTION`.
    Verificación sugerida:
    `docker compose -f docker-compose.prod.yml --env-file .env.production exec -T api npm run prisma:generate -w @barberos/api`
    Si hay dudas sobre el estado real de la base, no avanzar sin una comprobación directa sobre la base remota o un `migrate status` equivalente del entorno.

  3. Build de API y web.
    Comandos sugeridos:
    `docker compose -f docker-compose.prod.yml --env-file .env.production exec -T api npm run build -w @barberos/api`
    `docker compose -f docker-compose.prod.yml --env-file .env.production exec -T api npm run build -w @barberos/web`

  4. Test connection en producción.
    Opción recomendada: ejecutar desde Superadmin sobre `POST /api/system/rebill/test-connection`.
    Alternativa por API, si existe token válido de sistema:
    `curl -X POST "https://<API_PUBLIC_BASE_URL>/api/system/rebill/test-connection" -H "Authorization: Bearer <SUPERADMIN_TOKEN>" -H "Content-Type: application/json"`

  5. Sync de planes en producción.
    Ejecutar primero con el conjunto mínimo de planes y ciclos necesarios para la prueba controlada.
    Ejemplo sugerido:
    `curl -X POST "https://<API_PUBLIC_BASE_URL>/api/system/plans/PROFESSIONAL/rebill/sync" -H "Authorization: Bearer <SUPERADMIN_TOKEN>" -H "Content-Type: application/json" -d '{"billingCycle":"monthly"}'`
    Repetir por cada plan/ciclo aprobado para producción.

  6. Crear un payment-link de producción de forma controlada.
    Hacerlo con una cuenta de prueba operativa o una cuenta interna autorizada, evitando exponer el flujo a clientes reales en esta etapa.
    La recomendación es disparar el flujo desde la UI o desde el camino backend normal, no con payloads manuales fuera del circuito de negocio.

  7. Configurar webhook de producción.
    Confirmar que `REBILL_WEBHOOK_URL` apunte a la URL pública real de `POST /api/payments/rebill/webhook` y que `REBILL_WEBHOOK_SECRET` coincida con la configuración esperada del entorno.
    No avanzar si el endpoint público no responde o si la ruta sigue apuntando a sandbox o localhost.

  8. Verificar eventos seleccionados.
    Confirmar al menos eventos de `subscription.created`, `subscription.updated` y `payment.updated` durante la prueba controlada.

  9. Hacer un pago real controlado o una prueba equivalente aprobada para producción, si Rebill ofrece modalidad segura aplicable al entorno real.
    La prueba debe generar evidencia de checkout, creación o actualización de suscripción y webhook asociado.

  10. Verificar `PaymentWebhookEvent`.
     Confirmar recepción, sanitización, idempotencia y asociación correcta a la cuenta esperada.

  11. Verificar `AccountSubscription`.
     Confirmar provider `REBILL`, referencia remota, estado local esperado, fechas relevantes, plan actual y cualquier `pendingPlan` o `changeStatus` según el caso probado.

  12. Correr reconciliación en dry-run.
     Comando sugerido:
     `docker compose -f docker-compose.prod.yml --env-file .env.production exec -T api npm run rebill:reconcile-subscriptions -w @barberos/api -- --dry-run --limit 5`
     Si hay una cuenta puntual bajo revisión:
     `docker compose -f docker-compose.prod.yml --env-file .env.production exec -T api npm run rebill:reconcile-subscriptions -w @barberos/api -- --dry-run --account-id <ACCOUNT_ID> --verbose-safe`

  13. Definir plan de rollback antes de habilitar tráfico real.
     Debe incluir al menos:
     - revertir `REBILL_ENABLED` si corresponde
     - despublicar o desusar links controlados de prueba
     - conservar evidencia de webhook y reconciliación de la ventana
     - restaurar desde backup si hubiera una incidencia de datos que lo justifique

  Comandos sugeridos adicionales con Docker Compose:

  - consulta del estado actual de configuración Rebill desde la API:
    `curl -X GET "https://<API_PUBLIC_BASE_URL>/api/system/rebill" -H "Authorization: Bearer <SUPERADMIN_TOKEN>"`
  - importación controlada de configuración si el entorno usa import desde variables:
    `curl -X POST "https://<API_PUBLIC_BASE_URL>/api/system/rebill/import-env" -H "Authorization: Bearer <SUPERADMIN_TOKEN>" -H "Content-Type: application/json"`
  - reconciliación manual posterior a la prueba:
    `docker compose -f docker-compose.prod.yml --env-file .env.production exec -T api npm run rebill:reconcile-subscriptions -w @barberos/api -- --limit 50`

  Criterios de éxito:

  - variables productivas completas, coherentes y sin placeholders
  - test connection productivo exitoso
  - build API y web exitosos sobre el artefacto a desplegar
  - planes sincronizados en Rebill producción para los ciclos aprobados
  - payment-link controlado generado sin errores
  - webhook productivo recibido y persistido en `PaymentWebhookEvent`
  - `AccountSubscription` creada o actualizada con estado y referencias correctas
  - reconciliación `--dry-run` sin `failed > 0` en la prueba controlada
  - evidencia operativa guardada del flujo completo y del rollback posible

  Criterios de no avanzar:

  - faltan variables o hay placeholders en cualquier credencial o URL crítica
  - `REBILL_ENV` no apunta a producción cuando se pretende validar producción
  - falla el test connection o responde contra el entorno equivocado
  - los enums o referencias de la base remota no soportan los valores usados por Rebill
  - el build de API o web falla
  - no hay webhook público confiable o `REBILL_WEBHOOK_URL` es incorrecta
  - no se puede comprobar `PaymentWebhookEvent` o `AccountSubscription` después de la prueba
  - la reconciliación dry-run muestra `failed > 0`, `issues` inesperados o una deriva que no está explicada
  - no existe plan de rollback aprobado antes de abrir el flujo a tráfico real

  Resultado esperado de esta fase:

  - queda una checklist operativa clara para preparar producción
  - no se activa automáticamente Rebill en producción
  - no se modifica el flujo actual de Mercado Pago
  - no se habilita selección de provider en esta etapa

- `reactivate`:
  - limpia localmente una cancelación programada si todavía no hubo acción remota
  - llama `PATCH /v3/subscriptions/:id { status: "active" }` si el remoto está `paused` o `retrying`
  - rechaza `cancelled` y `finished`
- la respuesta síncrona de Rebill no confirma el estado final de negocio
- la verdad final sigue viniendo de webhook o reconciliación backend segura

Normalización remota aplicada:

- `active -> ACTIVE`
- `paused -> PAUSED`
- `retrying -> PAST_DUE`
- `defaulted -> SUSPENDED`
- `cancelled -> CANCELLED`
- `finished -> CANCELLED`
- `processing -> status local actual o PENDING_ACTIVATION`

Limitaciones vigentes:

- no se implementó selección de provider
- no se cambió el default provider
- no se tocó producción
- downgrade programado Rebill sigue local hasta la fecha efectiva
- `cancel at period end` sigue siendo una intención local hasta ejecutar la acción remota en la fecha efectiva

Guard-rails:

- no imprimir `REBILL_SECRET_KEY`
- no imprimir `REBILL_WEBHOOK_SECRET`
- no imprimir `x-api-key`
- no imprimir headers completos
- no persistir ni mostrar respuestas completas sensibles de la API

### Criterio de estado

Si no hay credenciales Rebill sandbox disponibles, no marcar este slice como validado end-to-end.

En ese caso el estado correcto es:

- `build pendiente de confirmar` si no existe log real de compilacion
- `tests offline/mock OK` o `pendientes` segun su ejecucion real
- `integracion Rebill real pendiente por falta de credenciales`

## Pendiente para siguientes slices

- seleccion de proveedor por pais/cuenta sin tocar el default actual
- frontend SDK de Rebill cuando haga falta embebido en app
- refunds y operaciones avanzadas de suscripciones
- downgrade programado con ejecución diferida sobre Rebill

## Siguiente slice

El próximo slice técnico queda enfocado en:

- downgrade programado con ejecución diferida sobre Rebill
- selección de proveedor por pais/cuenta sin tocar el default actual
- sin tocar todavía el default de Argentina ni la selección dinámica de provider
