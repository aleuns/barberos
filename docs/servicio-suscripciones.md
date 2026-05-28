# Servicio de Suscripciones

Esta documentacion resume el servicio de suscripciones actualmente implementado en Barberia Manager, con foco en el flujo recurrente de Mercado Pago, los cambios de plan, el control de acceso y la auditoria operativa.

## Objetivo

El sistema separa claramente:

- el plan comercial contratado por la cuenta
- el estado real de la suscripcion
- los cambios programados de plan
- el acceso efectivo al dashboard

La plataforma no habilita ni mantiene acceso premium solo por una redireccion del frontend. La fuente de verdad es siempre el backend, apoyado por persistencia local, webhooks y sincronizacion contra Mercado Pago.

## Modelo de datos

El servicio se apoya en tres entidades principales en Prisma:

- `AccountSubscription`: snapshot vivo de la suscripcion de la cuenta.
- `AccountSubscriptionChange`: bitacora funcional de cambios de plan y lifecycle.
- `PaymentWebhookEvent`: auditoria tecnica de eventos recibidos desde el proveedor.

Estados de suscripcion soportados:

- `TRIAL`
- `PENDING_PAYMENT`
- `PENDING_ACTIVATION`
- `ACTIVE`
- `PAST_DUE`
- `GRACE_PERIOD`
- `PAYMENT_FAILED`
- `SUSPENDED`
- `CANCELLED`

Estados de cambio de plan soportados:

- `NONE`
- `UPGRADE_PENDING`
- `DOWNGRADE_SCHEDULED`
- `CANCELLATION_SCHEDULED`
- `CANCELLED`
- `REACTIVATION_PENDING`

Tipos de auditoria funcional:

- `UPGRADE`
- `DOWNGRADE`
- `CANCELLATION`
- `REACTIVATION`
- `WEBHOOK_SYNC`
- `PAYMENT_APPROVED`
- `PAYMENT_FAILED`
- `REPLACED`

Ademas de los campos basicos, la suscripcion guarda:

- `provider`, `providerReferenceType`, `providerReferenceId`, `providerPaymentId`
- `externalReference`
- `pendingPlan`, `changeEffectiveAt`, `cancelAtPeriodEnd`
- `checkoutUrl`
- `lastProviderStatus`, `lastPaymentStatus`, `lastPaymentAt`
- `activatedAt`, `nextBillingAt`, `gracePeriodEndsAt`, `cancelledAt`
- `recurringAmount`, `recurringCurrency`, `recurringInterval`, `recurringIntervalUnit`

## Estado efectivo y control de acceso

El acceso no depende solo del `status` crudo guardado en base. El backend calcula un estado efectivo:

- si la suscripcion esta `ACTIVE` y todavia no vencio `nextBillingAt`, sigue `ACTIVE`
- si vencio `nextBillingAt` pero sigue dentro de `gracePeriodEndsAt`, pasa a `GRACE_PERIOD`
- si ya vencio la gracia, pasa a `PAST_DUE`

La decision de acceso queda asi:

- `TRIAL`, `ACTIVE`, `GRACE_PERIOD`: acceso permitido al dashboard
- `PENDING_PAYMENT`, `PENDING_ACTIVATION`, `PAST_DUE`, `PAYMENT_FAILED`: redireccion a pago pendiente
- `SUSPENDED`: redireccion a pantalla suspendida
- `CANCELLED`: redireccion a pantalla cancelada

Esto evita habilitar operaciones por una URL de retorno del proveedor si el backend no confirmo el estado real.

## Provision inicial de suscripcion

Cuando una cuenta nace, el backend crea siempre un registro de suscripcion inicial.

Regla actual:

- plan gratuito: `TRIAL`
- plan pago con pais soportado por Mercado Pago: `PENDING_PAYMENT`
- plan pago sin pasarela automatica para ese pais: `PENDING_ACTIVATION` con proveedor manual

Esto permite unificar el lifecycle desde el primer momento, incluso antes de que exista un cobro exitoso.

## Proveedor automatico: Mercado Pago recurrente

El flujo nuevo principal usa `preapproval` de Mercado Pago para suscripciones recurrentes.

### Resolucion de credenciales

La plataforma resuelve las credenciales de Mercado Pago con prioridad estricta:

- primero configuracion activa cifrada en DB
- si no existe DB activa, fallback operativo desde `.env`
- si existe DB activa pero invalida o incompleta, no cae silenciosamente a `.env`

El panel `Sistema > Mercado Pago` expone:

- fuente activa: `database`, `environment_fallback` o `missing`
- estado operativo
- warning visible cuando se usa `.env`
- accion para importar desde `.env` hacia DB cifrada

Esto permite continuidad operativa inicial sin perder el objetivo de centralizar secretos y validacion del vendedor en backend.

Endpoint principal:

- `POST /api/payments/mercado-pago/recurring-subscriptions`

Comportamiento:

1. valida que el usuario sea duenio de la cuenta o tenga acceso a ella
2. normaliza pais y plan objetivo
3. persiste el plan objetivo en la suscripcion
4. valida reglas locales previas al `preapproval` e intenta crear la suscripcion recurrente en Mercado Pago
5. guarda `providerReferenceType = PREAPPROVAL`
6. persiste `providerReferenceId`, `checkoutUrl`, monto recurrente y proximo cobro
7. si Mercado Pago devuelve suscripcion ya activa, aplica el plan a la cuenta

Regla operativa adicional para Argentina:

- si `countryCode = AR` y `currency_id = ARS`, el `transaction_amount` minimo para `preapproval` es `15`
- si el precio configurado del plan queda por debajo de ese minimo, el backend bloquea localmente la solicitud y no llama a Mercado Pago
- `payer_email` debe estar presente y ser válido antes de crear el `preapproval`
- el `back_url` del `preapproval` se envía como raíz pública compatible; si la configuración trae un path válido, el backend lo normaliza al origin raíz antes de llamar a Mercado Pago
- esto evita rechazos remotos ambiguos como `403 PA_UNAUTHORIZED_RESULT_FROM_POLICIES` cuando el problema real es el monto minimo

Fallbacks previstos:

- si el pais no soporta Mercado Pago, pasa a `PENDING_ACTIVATION` con proveedor manual
- si Mercado Pago no esta configurado o falla la creacion, la cuenta queda `PENDING_PAYMENT` con diagnostico persistido en `lastProviderStatus`

## Sincronizacion de estado

El backend sincroniza suscripciones por tres caminos:

- callback de pantalla con `GET /api/payments/subscription-status`
- webhook de Mercado Pago
- aplicacion local de cambios programados por fecha

### Recursos sincronizados

Se soportan estos recursos de Mercado Pago:

- `payment`
- `preapproval`
- `authorized_payment`

Logica resumida:

- `payment`: sincroniza pagos de checkout clasico
- `preapproval`: sincroniza el estado general de la suscripcion recurrente
- `authorized_payment`: sincroniza el cobro concreto del ciclo recurrente y actualiza `lastPaymentStatus`

El webhook es idempotente: registra el evento y vuelve a aplicar sincronizacion sin romper el estado local ante duplicados.

## Politica de cambios de plan

### Upgrade

Endpoint:

- `POST /api/payments/subscription/change-plan`

Si el plan objetivo es mayor al actual:

1. se crea un nuevo `preapproval`
2. la cuenta sigue operando con su plan actual
3. la suscripcion queda con `changeStatus = UPGRADE_PENDING`
4. `pendingPlan` guarda el nuevo plan
5. cuando Mercado Pago confirma la nueva suscripcion como `ACTIVE`, el backend aplica el upgrade
6. si corresponde, intenta cancelar la referencia recurrente anterior

Punto importante:

- el `plan` de la cuenta no cambia al pedir el upgrade; cambia solo cuando el proveedor confirma la nueva suscripcion

### Downgrade entre planes pagos

Si el plan objetivo es menor pero sigue siendo pago:

1. se actualiza el `preapproval` actual para el proximo ciclo
2. la suscripcion queda `DOWNGRADE_SCHEDULED`
3. `pendingPlan` guarda el plan futuro
4. `changeEffectiveAt` define cuando aplicar el cambio
5. hasta entonces la cuenta sigue con el plan vigente

### Downgrade a `INITIAL`

Si el destino es el plan gratuito:

1. se cancela la renovacion automatica en Mercado Pago
2. la suscripcion queda `DOWNGRADE_SCHEDULED`
3. el plan actual sigue activo hasta fin de ciclo
4. cuando llega `changeEffectiveAt`, la cuenta vuelve a `INITIAL` y la suscripcion queda en `TRIAL`

### Cancelacion del servicio

Endpoint:

- `POST /api/payments/subscription/cancel`

Comportamiento:

1. cancela la renovacion automatica del `preapproval` actual
2. deja la cuenta operativa hasta fin del periodo ya pago
3. marca `changeStatus = CANCELLATION_SCHEDULED`
4. programa `pendingPlan = INITIAL`
5. al vencer el periodo, la cuenta vuelve a `INITIAL` y la suscripcion pasa a `TRIAL` con `changeStatus = CANCELLED`

### Reactivacion

Endpoint:

- `POST /api/payments/subscription/reactivate`

Comportamiento:

1. solo aplica si existe una cancelacion programada
2. reactiva el `preapproval` en Mercado Pago
3. limpia `pendingPlan`, `changeEffectiveAt` y `cancelAtPeriodEnd`
4. devuelve la suscripcion a `changeStatus = NONE`

## Transiciones diferidas locales

El backend tambien ejecuta cambios locales por fecha con `applyDueSubscriptionTransition()`.

Casos cubiertos:

- aplicar un downgrade programado
- aplicar una cancelacion programada

Esto asegura que una cuenta cambie de estado aunque no entre un webhook exactamente al momento del vencimiento.

## Endpoints disponibles

### Estado e historial

- `GET /api/payments/subscription-status`
- `GET /api/payments/subscription/history`

### Gestion de plan

- `POST /api/payments/subscription/change-plan`
- `POST /api/payments/subscription/cancel`
- `POST /api/payments/subscription/reactivate`

### Mercado Pago recurrente

- `POST /api/payments/mercado-pago/recurring-subscriptions`
- `POST /api/payments/mercado-pago/webhook`

### Diagnostico tecnico

- `GET /api/payments/mercadopago/debug/me`
- `GET /api/payments/mercadopago/status/:paymentId`
- `GET /api/payments/mercadopago/preference/:preferenceId`
- `GET /api/payments/mercadopago/preapproval/:preapprovalId`
- `GET /api/payments/mercadopago/authorized-payment/:authorizedPaymentId`

Para incidentes de `preapproval` recurrente, capturar al menos:

- `transaction_amount`
- `currency_id`
- `application_id` si está presente
- `x-request-id` de la respuesta de Mercado Pago

Evidencia manual ya confirmada en MLA:

- `transaction_amount = 15` sin `payer_email` devuelve `400 payer_email is required`
- `transaction_amount = 15` con `back_url = https://app.barberos.fashion/payment/success` devuelve `400 Invalid value for back_url`
- `transaction_amount = 15` con `payer_email` válido y `back_url = https://app.barberos.fashion` devuelve `201 pending` con `init_point`

### Compatibilidad previa

Sigue existiendo el flujo anterior de checkout no recurrente:

- `POST /api/payments/mercado-pago/subscriptions`

Pero la implementacion nueva y recomendada para el servicio de suscripciones es la recurrente basada en `PREAPPROVAL`.

## Frontend afectado

La implementacion no quedo solo en backend. Tambien se incorporaron pantallas y reglas en web.

### Ruteo y gating

- el `App.tsx` redirige automaticamente segun el estado de acceso resuelto
- cuentas sin pago al dia no entran al dashboard operativo

### Pantallas de pago

- `PaymentPendingPage`: consulta estado, reintenta checkout recurrente y muestra diagnostico
- `PaymentSuccessPage`: verifica activacion post-retorno
- `PaymentFailurePage`: permite reintentar cuando el checkout no quedo aprobado
- `PaymentCancelledPage`: informa cancelacion
- `PaymentSuspendedPage`: informa suspension backend

### Configuracion

En `ConfiguracionPage` se incorporo gestion operativa del plan:

- ver estado de suscripcion
- ver proximo cobro y fin de gracia
- ver `pendingPlan`, `changeStatus` y `changeEffectiveAt`
- solicitar upgrade y downgrade
- cancelar renovacion
- reactivar renovacion
- consultar historial de cambios recientes

## Auditoria y trazabilidad

La solucion separa auditoria tecnica de auditoria funcional.

### Auditoria tecnica

`PaymentWebhookEvent` registra:

- proveedor
- tipo de evento
- accion
- recurso y request id
- payload serializado
- cuenta y suscripcion asociadas cuando se resuelven
- `processedAt`

### Auditoria funcional

`AccountSubscriptionChange` registra:

- tipo de cambio
- estado funcional
- plan anterior y siguiente
- referencias del proveedor antes y despues
- fecha efectiva
- nota y payload opcional
- marca de procesamiento

Esto permite responder tanto preguntas tecnicas como operativas.

## Cobertura automatizada

Hay tests especificos para el flujo recurrente, incluyendo:

- alta de suscripcion recurrente
- activacion por webhook `preapproval`
- upgrade pendiente sin cambio inmediato del plan de cuenta
- downgrade programado
- cancelacion con mantenimiento de acceso hasta fin de ciclo
- historial de cambios
- idempotencia ante webhooks duplicados
- sincronizacion de cobros recurrentes aprobados y rechazados
- rechazo de segunda suscripcion activa para el mismo plan

## Restricciones y decisiones actuales

- El dashboard no se habilita por volver desde `success_url`.
- Los cambios programados siguen dependiendo del backend, no del frontend.
- `MercadoPago` puede convivir con fallback manual por pais.
- El flujo de upgrade prioriza consistencia sobre inmediatez: primero confirma proveedor, despues cambia el plan operativo.
- El sistema conserva el flujo previo de preferencias simples, pero la estrategia nueva es suscripcion recurrente.

## Archivos clave

- `apps/api/prisma/schema.prisma`
- `apps/api/src/lib/payments.ts`
- `apps/api/src/lib/account-access.ts`
- `apps/api/src/services/account-subscription.service.ts`
- `apps/api/src/modules/payments.ts`
- `apps/api/src/modules/payments.recurring.test.ts`
- `apps/web/src/App.tsx`
- `apps/web/src/pages/PaymentPendingPage.tsx`
- `apps/web/src/pages/PaymentSuccessPage.tsx`
- `apps/web/src/pages/PaymentFailurePage.tsx`
- `apps/web/src/pages/PaymentCancelledPage.tsx`
- `apps/web/src/pages/PaymentSuspendedPage.tsx`
- `apps/web/src/pages/ConfiguracionPage.tsx`

## Relacion con la guia de testing

La guia `docs/payments-mercado-pago-testing.md` sigue siendo la referencia de sandbox, credenciales, pruebas locales y debugging de Mercado Pago.

Este documento complementa esa guia explicando el servicio de suscripciones como funcionalidad de producto y como diseño tecnico persistido dentro del sistema.