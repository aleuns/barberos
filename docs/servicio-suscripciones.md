# Servicio de Suscripciones

Esta documentacion resume el estado actual del servicio de suscripciones SaaS en Barberos.fashion, con foco en el flujo recurrente para Argentina, la preservacion de Rebill, la seleccion de provider y la separacion entre superficies operativas y analiticas.

## Estado operativo actual

- Argentina / `AR` es el pais comercial activo en esta etapa.
- `ARS` es la moneda operativa default.
- Mercado Pago es el provider SaaS default para Argentina.
- Rebill sigue preservado como provider tecnico y experimental, pero no es el default para Argentina.
- La matriz multi-pais y multi-provider sigue existiendo.
- Este diseño no elimina la futura expansion multi-pais; solo deja a Argentina como mercado activo actual.

## Objetivo del servicio

El sistema separa claramente:

- el plan comercial contratado por la cuenta
- el estado real de la suscripcion
- los cambios programados de plan
- el acceso efectivo al dashboard
- la analitica agregada de negocio para Superadmin

La fuente de verdad sigue siendo el backend, apoyado por persistencia local, webhooks y sincronizacion segura. Una redireccion del frontend no activa por si sola una cuenta paga.

## Modelo de datos

Las entidades principales siguen siendo:

- `AccountSubscription`: snapshot vivo de la suscripcion de la cuenta
- `AccountSubscriptionChange`: bitacora funcional de cambios de plan y lifecycle
- `PaymentWebhookEvent`: auditoria tecnica de eventos recibidos desde el provider

Estados de suscripcion soportados:

- `TRIAL`
- `PENDING_PAYMENT`
- `PENDING_ACTIVATION`
- `ACTIVE`
- `GRACE_PERIOD`
- `PAST_DUE`
- `PAYMENT_FAILED`
- `SUSPENDED`
- `CANCELLED`

Movimientos y cambios relevantes:

- upgrades
- downgrades
- cancelaciones
- reactivaciones
- sincronizaciones por webhook
- eventos de pago aprobado o fallido

## Estado efectivo y control de acceso

El acceso no depende solo del `status` crudo guardado en base. El backend calcula un estado efectivo para decidir si la cuenta entra, queda pendiente, suspendida o cancelada.

Regla actual de acceso:

- `TRIAL`, `ACTIVE`, `GRACE_PERIOD`: acceso operativo permitido
- `PENDING_PAYMENT`, `PENDING_ACTIVATION`, `PAST_DUE`, `PAYMENT_FAILED`: redireccion a pago pendiente
- `SUSPENDED`: pantalla suspendida
- `CANCELLED`: pantalla cancelada

Esto evita activar operaciones por una simple URL de retorno del provider.

## Provision inicial de la suscripcion

Cuando nace una cuenta, el backend crea una suscripcion inicial.

Regla actual:

- plan gratuito: `TRIAL`
- plan pago con provider automatico disponible para ese pais: `PENDING_PAYMENT`
- plan pago sin pasarela automatica disponible: `PENDING_ACTIVATION`

## Seleccion de provider

La seleccion de provider para SaaS esta centralizada y no debe romper la arquitectura futura.

Reglas actuales:

- `AR + ARS => MERCADO_PAGO`
- Rebill no es default para Argentina
- pais desconocido no debe caer silenciosamente a Argentina
- los paises inactivos en web quedan controlados como inactivos o `proximamente`
- la matriz multi-pais y multi-provider sigue viva para futura expansion

Consecuencia operativa:

- Argentina usa Mercado Pago como flujo recurrente principal
- otros providers o paises no activos no deben presentarse como oferta comercial habilitada en la web

## Validaciones antes de crear suscripcion recurrente

Antes de crear una suscripcion recurrente, el backend valida como minimo:

- importe minimo `ARS 15` para Argentina
- `payer_email` requerido y valido
- `back_url` real y soportada
- plan pago valido
- moneda `ARS` para Argentina

Comportamiento esperado:

- montos menores a `15` se bloquean localmente antes de llamar a Mercado Pago
- `ARS 15` exactos es valido
- si `payer_email` no puede resolverse desde cuenta o usuario, el endpoint falla con error controlado
- la ruta real de retorno es `/payment/mercadopago/return`
- `success_url` o `return_url` no activan la cuenta por si solas

## Mercado Pago recurrente

Endpoint principal:

- `POST /api/payments/mercado-pago/recurring-subscriptions`

Comportamiento resumido:

1. valida acceso del usuario a la cuenta
2. resuelve provider, pais, moneda y plan objetivo
3. valida reglas locales del flujo recurrente
4. crea el `preapproval` si la configuracion es valida
5. persiste referencias del provider, checkout y datos recurrentes
6. activa o mantiene el estado segun confirmacion backend segura

## Trazabilidad MP recurrente

Para `POST /preapproval` directo, la implementacion vigente agrega solo trazabilidad tecnica segura.

Decision de alcance:

- no se implementa payer enrichment real en esta etapa
- no se agregan `identification`, `address` ni `phone` al payload recurrente
- no se usan datos de `Barberia` como si fueran datos del pagador

Motivo:

- el sistema no tiene todavia un buyer profile consistente del titular pagador
- el relevamiento no encontro evidencia suficiente para enriquecer `POST /preapproval` directo con esos campos sin aumentar riesgo

Campos de trazabilidad permitidos:

- `external_reference`: referencia tecnica de la suscripcion local
- `metadata.accountId`
- `metadata.subscriptionId`
- `metadata.planId`
- `metadata.billingCycle`
- `metadata.provider = MERCADO_PAGO`
- `metadata.source = saas_subscription`
- `metadata.environment`

Restricciones:

- `metadata` no debe transportar DNI, CUIT, direccion, telefono, nombre completo ni email completo
- la trazabilidad no cambia el modelo `preapproval` directo
- no modifica provider selection
- no toca Rebill
- no guarda `deviceId` en base

Objetivo:

- mejorar conciliacion tecnica
- mejorar debugging operativo
- mantener correlacion segura entre suscripcion local, `preapproval`, webhook y sincronizaciones posteriores

## Webhooks y sincronizacion

Recursos soportados:

- `payment`
- `preapproval`
- `authorized_payment`

Rol de cada uno:

- `payment`: checkout clasico
- `preapproval`: estado general de la suscripcion recurrente
- `authorized_payment`: cobro del ciclo recurrente

La activacion y conciliacion dependen de backend, webhook o sincronizacion segura. No dependen solo del retorno visual del checkout.

## Criterios operativos de aprobacion

Segun el relevamiento operativo con soporte de Mercado Pago:

- evitar self-payment
- no usar tarjeta del seller
- no usar emails internos como comprador productivo
- usar compradores reales en produccion
- reservar `test_users` para validacion tecnica
- evitar series de cobros con importes repetidos en pocas horas
- contemplar warm-up de los primeros cobros reales aprobados

## Cambios de plan

### Upgrade

- crea una nueva suscripcion recurrente cuando corresponde
- la cuenta sigue operando con el plan actual hasta confirmacion segura
- `pendingPlan` y `changeStatus` mantienen el cambio programado

### Downgrade

- si sigue siendo plan pago, se agenda para el siguiente ciclo
- si baja a `INITIAL`, se desactiva la renovacion automatica y se respeta el periodo ya pago

### Cancelacion

- deja la cuenta operativa hasta fin del periodo abonado
- programa la vuelta a `INITIAL`

### Reactivacion

- limpia la cancelacion programada y reactiva el flujo cuando aplica

## Superficies de producto y navegacion

### Configuraciones > Planes

`Configuraciones > Planes` sigue siendo la superficie para administrar:

- precios mensuales y anuales
- moneda
- limites
- features
- usuarios, barberos y sucursales
- landing publica
- reservas publicas
- modulos disponibles

Planes no debe moverse fuera de Configuraciones.

### Donde se mira cada cosa en Superadmin

- no existe menu visible `Pagos`
- no existe menu visible `Mercado Pago`
- los cobros se miran desde `Dashboard > Ventas SaaS`
- los estados de abono se miran desde `Dashboard > Suscripciones`
- los riesgos tecnicos y comerciales se miran desde `Dashboard > Riesgos` y desde `Configuraciones > Auditoria tecnica` o `Configuraciones > Variables de entorno` segun el caso

### Reglas de producto que no deben romperse

- no recrear menu `Sistema`
- no crear menu `Pagos`
- no crear menu `Mercado Pago`
- no mover `Planes` fuera de `Configuraciones`
- Dashboard muestra metricas y monitoreo
- Configuraciones administra variables, planes, backups, auditoria, versiones, seguridad y alertas tecnicas
- `Cuentas` operativo y `Dashboard > Cuentas` no son lo mismo
- `Referidos` operativo y `Dashboard > Referidos` no son lo mismo
- Rebill no se elimina aunque Argentina use Mercado Pago por defecto

## Dashboard Superadmin relacionado

La separacion actual de Superadmin es:

- `Dashboard`: estadisticas, monitoreo y control
- `Cuentas`: gestion operativa
- `Referidos`: gestion operativa
- `Notificaciones`: superficie global reservada
- `Configuraciones`: administracion tecnica y comercial

## Endpoints principales del servicio y analitica asociada

Estado e historial:

- `GET /api/payments/subscription-status`
- `GET /api/payments/subscription/history`

Gestion de plan:

- `POST /api/payments/subscription/change-plan`
- `POST /api/payments/subscription/cancel`
- `POST /api/payments/subscription/reactivate`

Mercado Pago recurrente:

- `POST /api/payments/mercado-pago/recurring-subscriptions`
- `POST /api/payments/mercado-pago/webhook`

Analitica Superadmin:

- `GET /api/platform/dashboard/summary`
- `GET /api/platform/revenue/monthly`
- `GET /api/platform/subscriptions/summary`
- `GET /api/platform/risks/summary`

## Nota sobre Rebill

Rebill sigue preservado. No fue eliminado del sistema. Lo que cambio es la politica operativa visible para el lanzamiento actual de Argentina: el default SaaS es Mercado Pago.