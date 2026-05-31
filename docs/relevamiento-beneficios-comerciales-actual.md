# Relevamiento de beneficios comerciales actuales

Fecha: 2026-05-31

Objetivo de este relevamiento: identificar si Barber Manager ya tiene una base reutilizable para beneficios comerciales, promociones, accesos sin cargo, trials extendidos, overlays de acceso o excepciones comerciales, sin implementar cambios.

## Resumen ejecutivo

- Sí existe una base reutilizable parcial en tres áreas: suscripciones locales, activación manual por Superadmin y sistema de referidos con `FREE_DAYS` + ledger de puntos.
- No existe hoy un modelo explícito de beneficios comerciales independiente de la suscripción, ni un overlay de acceso, ni un `effectivePlan` separado del plan real/comercial.
- El acceso efectivo del dashboard se resuelve en backend mediante `buildAccessDecision()` y depende de `Cuenta.isActive` + `AccountSubscription.status` efectivo. No existe una capa intermedia de excepciones comerciales.
- El sistema de referidos sí otorga beneficio comercial al invitado en forma de días gratis sobre el trial inicial, pero eso ocurre sólo al alta de cuentas `INITIAL` y no como un mecanismo general reutilizable para campañas, cortesías o beneficios manuales posteriores.
- Existe activación manual Superadmin en `POST /admin/payments/accounts/:accountId/activate-manual`. Es la pieza más cercana a un “sin cargo temporal”, pero modifica la suscripción principal, fuerza `provider = MANUAL`, puede disparar recompensas de referidos y no está modelada como overlay revocable independiente.
- Existe auditoría técnica y trazabilidad funcional suficiente para reutilizar patrones: `TechnicalAuditLog`, `AccountSubscriptionChange`, `SubscriptionEvent`, `ReferralPointLedger`.
- No existe CRUD de beneficios, catálogo de beneficios, códigos de campaña genéricos, canje real de puntos ni panel de overlays/accesos promocionales.

## 1. Modelos Prisma existentes

### Modelos centrales de acceso y suscripción

#### `Cuenta`

- Propósito actual: cuenta SaaS dueña del tenant.
- Campos relevantes: `id`, `ownerId`, `plan`, `businessName`, `countryCode`, `isActive`, `deletedAt`, `deletionReason`, `canBeRestored`, timestamps.
- Relaciones: `owner -> Usuario`, `subscription -> AccountSubscription`, `planCatalog -> PlanCatalog`, `referralCodes`, `referralsMade`, `referralsReceived`, `referralLedger`, `paymentWebhookEvents`, `subscriptionChanges`, `subscriptionEvents`.
- Utilidad para beneficios: parcial. Tiene el `plan` comercial y el flag operativo `isActive`, pero no modela beneficio temporal/permanente ni excepciones comerciales.
- Temporal o permanente: permanente como entidad de cuenta; sin vigencias comerciales propias.
- Auditoría: indirecta vía `TechnicalAuditLog`, `AccountSubscriptionChange`, `SubscriptionEvent`.
- Impacta acceso efectivo: sí, `isActive` interviene directamente en `buildAccessDecision()`.
- Mercado Pago o estado local: local.

#### `AccountSubscription`

- Propósito actual: fuente principal del estado comercial/operativo de la suscripción.
- Campos relevantes: `plan`, `countryCode`, `status`, `provider`, `providerReferenceType`, `providerReferenceId`, `providerPaymentId`, `changeStatus`, `pendingPlan`, `changeEffectiveAt`, `cancelAtPeriodEnd`, `checkoutUrl`, `lastProviderStatus`, `lastPaymentStatus`, `lastPaymentAt`, `activatedAt`, `currentPeriodStart`, `currentPeriodEnd`, `nextBillingAt`, `gracePeriodEndsAt`, `cancelledAt`, snapshot de precio recurrente.
- Relaciones: `account`, `planCatalog`, `webhookEvents`, `changes`, `events`.
- Utilidad para beneficios: alta, pero sólo como base técnica. Puede expresar trial, pendiente, activo, gracia, cancelado y activación manual. No separa suscripción real de beneficio comercial.
- Temporal o permanente: ambos, según fechas (`nextBillingAt`, `gracePeriodEndsAt`, `currentPeriodEnd`) pero dentro de la suscripción principal.
- Auditoría: sí, por `AccountSubscriptionChange` y `SubscriptionEvent`.
- Impacta acceso efectivo: sí, es la fuente directa del estado usado por `AccessDecision`.
- Mercado Pago o estado local: ambos. Guarda referencias provider y estados locales.

#### `AccountSubscriptionChange`

- Propósito actual: bitácora funcional de cambios de suscripción.
- Campos relevantes: `type`, `status`, `fromPlan`, `toPlan`, `fromProviderReferenceId`, `toProviderReferenceId`, `effectiveAt`, `note`, `payloadJson`, `processedAt`.
- Tipos existentes: `UPGRADE`, `DOWNGRADE`, `CANCELLATION`, `REACTIVATION`, `WEBHOOK_SYNC`, `PAYMENT_APPROVED`, `PAYMENT_FAILED`, `REPLACED`.
- Utilidad para beneficios: reutilizable como patrón de trazabilidad, no como storage de beneficio.
- Temporal o permanente: ambos, según cambio registrado.
- Auditoría: sí, es auditoría funcional de suscripción.
- Impacta acceso efectivo: indirectamente, porque registra cambios sobre la suscripción real.
- Mercado Pago o estado local: ambos.

#### `SubscriptionEvent`

- Propósito actual: timeline de eventos comerciales/operativos de la suscripción.
- Tipos existentes: `PLAN_CREATED`, `PAYMENT_PENDING`, `PAYMENT_APPROVED`, `PAYMENT_FAILED`, `PLAN_UPGRADED`, `PLAN_DOWNGRADED_SCHEDULED`, `PLAN_DOWNGRADED_APPLIED`, `PLAN_PAUSED`, `PLAN_REACTIVATED`, `CANCELLATION_REQUESTED`, `CANCELLATION_APPLIED`, `ACCOUNT_SOFT_DELETED`, `ACCOUNT_RESTORED`, `REACTIVATED_BY_SUPERADMIN`.
- Utilidad para beneficios: reutilizable para auditar futuros overlays o asignaciones manuales.
- Impacta acceso efectivo: indirecto.
- Mercado Pago o estado local: mixto.

#### `PaymentWebhookEvent`

- Propósito actual: persistir webhooks y eventos de proveedor.
- Campos relevantes: `provider`, `eventType`, `action`, `resourceType`, `resourceId`, `externalReference`, `requestId`, `accountId`, `subscriptionId`, `payloadJson`, `processedAt`.
- Utilidad para beneficios: baja. Sirve para pagos/proveedores, no para beneficios gratuitos.
- Auditoría: sí, de integración de pagos.
- Impacta acceso efectivo: indirectamente, al gatillar sincronización de suscripción.
- Mercado Pago o estado local: provider-facing.

### Modelos de planes y catálogo

#### `PlanCatalog`

- Propósito actual: catálogo de planes del SaaS.
- Campos relevantes: `code`, `name`, `description`, `currency`, `active`, `publiclyAvailable`, límites (`maxBranches`, `maxBarbers`, `maxUsers`), `featuresJson`.
- Utilidad para beneficios: parcial. Define plan comercial, no beneficio u overlay.
- Impacta acceso efectivo: indirectamente, vía `Cuenta.plan` y `AccountSubscription.plan`.
- Mercado Pago o estado local: local.

#### `PlanPrice`

- Propósito actual: historial de precios por plan y ciclo.
- Utilidad para beneficios: baja. Puede servir como referencia de valor comercial, pero no gestiona descuentos ni cortesías.

### Modelos de referidos y rewards

#### `ReferralReferrer`

- Propósito actual: entidad referente compartible, asociada o no a una `Cuenta`.
- Campos relevantes: `type`, `accountId`, `displayName`, `publicName`, `email`, `phone`, `status`, `notes`.
- Utilidad para beneficios: media. Modela quién comparte códigos y puede recibir recompensas.
- Temporal o permanente: permanente.
- Auditoría: sí, mediante `TechnicalAuditLog` en operaciones de creación, pause/archive/activate, renovación de código, envío de kit.
- Impacta acceso efectivo: no directo.
- Mercado Pago o estado local: local.

#### `ReferralCode`

- Propósito actual: código reutilizable de referido.
- Campos relevantes: `code`, `active`, `referrerType`, `promotionType`, `freeDays`, `defaultBenefitCodeId`, `accountId`, `referrerId`.
- Estado actual: `promotionType` sólo tiene `FREE_DAYS`.
- Utilidad para beneficios: sí, pero ahora en modo híbrido. Sigue pudiendo otorgar `FREE_DAYS` por compatibilidad y además puede apuntar opcionalmente a un `BenefitCode` comercial por defecto.
- Temporal o permanente: no tiene vencimiento ni `maxUses`; el código es persistente mientras `active = true`.
- Auditoría: indirecta mediante acciones administrativas auditadas.
- Impacta acceso efectivo: al momento del alta. La prioridad vigente es: `benefitCode` explícito en payload, luego `defaultBenefitCodeId` del `ReferralCode`, y recién después fallback legacy por `freeDays`.
- Mercado Pago o estado local: local.

#### `Referral`

- Propósito actual: vínculo entre referente, código y cuenta invitada.
- Campos relevantes: `status`, `initialPlan`, `awardedPlan`, `referrerAwardedPoints`, `referredAwardedPoints`, `registeredAt`, `activatedAt`, timestamps de award.
- Utilidad para beneficios: parcial. Sirve para rastrear origen/promoción del alta y premios de referido.
- Temporal o permanente: temporal en su lifecycle, permanente como historial.
- Auditoría: sí, vía ledger y audit técnico de acciones administrativas.
- Impacta acceso efectivo: indirectamente. El beneficio del invitado se aplica en registro al trial, no desde el registro `Referral` en sí.
- Mercado Pago o estado local: local, aunque algunos eventos de award dependen de primer pago aprobado.

#### `ReferralPointLedger`

- Propósito actual: ledger de puntos/recompensas.
- Campos relevantes: `type`, `event`, `points`, `description`, `reason`, `status`, `metadataJson`, `confirmedAt`, `settledAt`.
- Tipos existentes: `REFERRER_REWARD`, `REFERRED_WELCOME_REWARD`, `ADJUSTMENT`, `REDEEMED`, `REVERSED`.
- Utilidad para beneficios: media como base futura de canje. Importante: hoy existe el tipo `REDEEMED`, pero no encontré CRUD/UI/endpoint de canje real para convertir puntos en beneficios SaaS.
- Temporal o permanente: historial permanente.
- Auditoría: sí, es ledger funcional.
- Impacta acceso efectivo: no directo.
- Mercado Pago o estado local: local.

#### `ReferralRewardPolicy`

- Propósito actual: políticas de reward por evento de referido.
- Campos relevantes: `triggerEvent`, `rewardType`, `points`, `creditAmount`, `currency`, `freeDays`, `addonCode`, `requiresPaidConversion`, `status`.
- Reward types disponibles en enum: `POINTS`, `PLATFORM_CREDIT`, `FREE_DAYS_FOR_REFERRER`, `FREE_MONTH_FOR_REFERRER`, `MANUAL_PAYOUT`, `ADDON_CREDIT`.
- Utilidad para beneficios: alta como señal de diseño futuro. Ya existe vocabulario para créditos/free days/addons.
- Estado real actual: el servicio carga defaults de puntos; no encontré implementación completa que aplique `FREE_MONTH_FOR_REFERRER`, `PLATFORM_CREDIT` o beneficio SaaS directo sobre suscripción.
- Impacta acceso efectivo: no directo hoy.
- Mercado Pago o estado local: local.

### Otros modelos relevantes

#### `AccountAddonSubscription`

- Propósito actual: add-ons por cuenta con `startsAt`/`endsAt`.
- Utilidad para beneficios: media como patrón de suscripción secundaria con vigencia. No resuelve acceso de plan.
- Temporal o permanente: temporal o abierta.
- Auditoría: no específica por sí sola.
- Impacta acceso efectivo: no del dashboard/plan principal.

#### `Usuario`

- Propósito actual: identidad y seguridad.
- Utilidad para beneficios: baja directa; relevante por owner, platformRole y actor de auditoría.

#### `Barberia`

- Propósito actual: sucursal/local físico operacional.
- Utilidad para beneficios: baja. No modela nada comercial del SaaS.

#### `TechnicalAuditLog`

- Propósito actual: auditoría técnica transversal.
- Campos relevantes: `actorUserId`, `action`, `entityType`, `entityId`, `ip`, `userAgent`, `metadataJson`, `createdAt`.
- Utilidad para beneficios: alta. Es la base natural para auditar asignaciones/revocaciones manuales de beneficios.
- Temporal o permanente: historial permanente.
- Impacta acceso efectivo: no directo.
- Mercado Pago o estado local: ambos, porque también registra returns/config/actions.

### Conclusión de Prisma

- Sí hay base reutilizable para:
  - trial y días gratis en alta;
  - activar manualmente una suscripción;
  - auditar cambios;
  - códigos de referido;
  - ledger de puntos/recompensas.
- No hay modelo explícito para:
  - beneficio comercial genérico;
  - código promocional genérico;
  - asignación de beneficio a cuenta;
  - overlay de acceso independiente de `AccountSubscription`;
  - plan efectivo distinto de plan real;
  - vigencia promocional independiente del proveedor.

## 2. Servicios backend relacionados

### `apps/api/src/lib/account-access.ts`

- Es la fuente principal del acceso efectivo (`AccessDecision`).
- Regla actual:
  - si `account` no existe, acceso legacy permitido;
  - si `Cuenta.isActive = false`, redirige a `/payment/suspended`;
  - `TRIAL`, `ACTIVE`, `GRACE_PERIOD` permiten dashboard;
  - `PENDING_PAYMENT`, `PENDING_ACTIVATION`, `PAST_DUE`, `PAYMENT_FAILED` bloquean y redirigen a `/payment/pending`;
  - `PAUSED`, `SUSPENDED` redirigen a `/payment/suspended`;
  - `CANCELLED` redirige a `/payment/pending` sólo si nunca se activó; si tuvo `activatedAt`, va a `/payment/cancelled`.
- Existe lógica de vencimiento local:
  - `TRIAL` pasa a `PENDING_PAYMENT` si `nextBillingAt` venció.
  - `ACTIVE`/`GRACE_PERIOD` pasan a `GRACE_PERIOD` o `PAST_DUE` según `nextBillingAt` y `gracePeriodEndsAt`.
- No existe overlay, bypass comercial ni `effectivePlan`.

### `apps/api/src/lib/payments.ts`

- Resuelve trial inicial y billing windows.
- `resolveInitialSubscriptionState()`:
  - plan no pago => `TRIAL`;
  - país Mercado Pago => `PENDING_PAYMENT`;
  - resto => `PENDING_ACTIVATION` con provider manual.
- `createInitialSubscriptionWithSnapshot()` crea la suscripción inicial y admite `trialDays` opcional.
- `serializeSubscription()` expone el estado efectivo y metadatos de retry/cooldown.
- No hay capa de overlay o excepción comercial.
- Sí hay lógica local de cooldown antifraude Mercado Pago.

### `apps/api/src/modules/payments.ts`

- Orquesta checkout, webhooks, cambios de plan, pausa, cancelación, reactivación y activación manual.
- Hallazgo clave: `activateSubscriptionManually()` es hoy el mecanismo más cercano a una cortesía manual.

#### Activación manual

- Endpoint: `POST /admin/payments/accounts/:accountId/activate-manual`.
- Requiere: `requireAuth` + `requireSuperadmin`.
- Entrada: `periodDays? (1..365)`, `note?`.
- Comportamiento:
  - si no hay `periodDays`, sólo activa suscripciones `PENDING_ACTIVATION` con `provider = MANUAL`;
  - con `periodDays`, permite un grant temporal manual incluso fuera de ese caso, excepto si `status = CANCELLED`;
  - actualiza la suscripción principal a `status = ACTIVE`, `provider = MANUAL`, setea `activatedAt`, `currentPeriodStart`, `currentPeriodEnd`, `nextBillingAt`, `gracePeriodEndsAt`, limpia `checkoutUrl` y deja `lastProviderStatus = note`.
- Riesgos/restricciones para reutilizarlo como beneficio:
  - no crea capa separada; pisa la suscripción principal;
  - no diferencia beneficio de activación operativa/manual;
  - puede disparar `awardReferralPointsIfEligible()`;
  - registra `AccountSubscriptionChange` con `type = REACTIVATION` aunque sea un grant temporal;
  - registra `SubscriptionEvent` como `REACTIVATED_BY_SUPERADMIN`;
  - no revoca automáticamente al expirar más allá del comportamiento normal de la suscripción resultante;
  - no toca explícitamente `Cuenta.plan`, pero el acceso/feature model sigue dependiendo del plan existente.

#### Cambios de plan y lifecycle

- Hay lógica para `change-plan`, `cancel`, `pause`, `reactivate`, `request-deletion`, sincronización de Mercado Pago/Rebill y transición diferida.
- Esto sirve como base de auditoría y lifecycle, pero no como beneficios promocionales desacoplados del provider.

### `apps/api/src/services/account-subscription.service.ts`

- Implementa `recordAccountSubscriptionChange()` y `applyDueSubscriptionTransition()`.
- Aplica transiciones programadas locales:
  - `PAUSE_SCHEDULED` => `PAUSED`;
  - `DOWNGRADE_SCHEDULED` => cambio de plan;
  - `CANCELLATION_SCHEDULED` => lleva cuenta a `plan = INITIAL`, `isActive = false`, suscripción `TRIAL` sin provider.
- Utilidad para beneficios: media como motor de vencimientos, pero hoy opera sobre la suscripción real, no sobre overlays.

### `apps/api/src/services/referral.service.ts`

- Componentes relevantes:
  - `validateReferralCode()`;
  - `resolveReferralTrialDays()`;
  - `createReferralForNewAccount()`;
  - `ensureReferralCodeForAccount()`;
  - `awardReferralRewardForEvent()`;
  - `awardReferralPointsIfEligible()`;
  - `createReferralRewardAdjustment()`;
  - `settleReferralRewardLedgerEntry()`;
  - `listReferralRewardPolicies()`.
- Hallazgos:
  - Sí existe beneficio de acceso para el invitado: `FREE_DAYS` se aplica al trial inicial del alta (`Math.max(INITIAL_TRIAL_DAYS, resolveReferralTrialDays(...))`).
  - Ese beneficio sólo se usa en registro y sólo para cuentas en plan `INITIAL`.
  - El reward del referente queda separado como puntos/ledger, no descuenta automáticamente SaaS.
  - Hay ajustes manuales de puntos y liquidación manual de ledger.
  - No encontré canje real de puntos a beneficio SaaS, aunque el tipo `REDEEMED` exista en enum.
  - No encontré mecanismo para que el referente elija un beneficio o cree campañas propias.

### `apps/api/src/modules/system.ts`

- Expone paneles y operaciones Superadmin sobre planes, suscripciones, impersonation, restore, configuración de providers y auditoría.
- Hay soporte para override de provider de cobro (`subscription-provider-override`), pero eso sólo elige pasarela, no resuelve acceso ni beneficio.
- Relevante como base de futura administración, no como motor de beneficios.

## 3. Endpoints existentes

### Suscripciones y pagos

| Método | Ruta | Permiso | Modifica | Superadmin-only | Impacta plan/access | Auditoría / idempotencia |
| --- | --- | --- | --- | --- | --- | --- |
| `GET` | `/payments/plans` | público | no modifica | no | lista plan comercial público | sin auditoría |
| `GET` | `/payments/subscription-status` | auth | no modifica o sincroniza estado remoto según params | no | sí, devuelve suscripción efectiva | lectura; no estrictamente idempotente si sincroniza remoto |
| `GET` | `/payments/subscription/history` | auth | no | no | muestra `AccountSubscriptionChange` | lectura |
| `POST` | `/payments/subscription/preview-change` | auth | no | no | preview comercial | lectura/preview |
| `POST` | `/payments/subscription/change-plan` | auth | `Cuenta`, `AccountSubscription`, `AccountSubscriptionChange`, `SubscriptionEvent` | no | sí | auditable; no trivialmente idempotente |
| `POST` | `/payments/subscription/cancel` | auth | `AccountSubscription`, eventos | no | sí | auditable |
| `POST` | `/payments/subscription/pause` | auth | `AccountSubscription`, `Cuenta.isActive` en diferido | no | sí | auditable |
| `POST` | `/payments/subscription/reactivate` | auth | `AccountSubscription`, eventos | no | sí | auditable |
| `POST` | `/payments/account/request-deletion` | auth | `Cuenta`, eventos | no | sí | auditable |
| `POST` | `/payments/mercado-pago/recurring-subscriptions` | auth | `AccountSubscription` | no | sí | integra MP; no idempotencia fuerte |
| `POST` | `/payments/mercado-pago/subscriptions` | auth | checkout legacy/MP | no | sí | integra MP |
| `POST` | `/payments/mercado-pago/webhook` | público proveedor | `PaymentWebhookEvent`, `AccountSubscription`, cambios, eventos | no | sí | auditable por webhook + cambios |
| `POST` | `/payments/rebill/webhook` | público proveedor | similar para Rebill | no | sí | auditable |
| `POST` | `/admin/payments/accounts/:accountId/activate-manual` | auth + superadmin | `AccountSubscription`, `AccountSubscriptionChange`, `SubscriptionEvent`, posible award referral | sí | sí, acceso directo | auditable funcionalmente; no vi `TechnicalAuditLog` específico dedicado |

### Referidos

| Método | Ruta | Permiso | Modifica | Superadmin-only | Impacta acceso | Auditoría / idempotencia |
| --- | --- | --- | --- | --- | --- | --- |
| `GET` | `/referrals/codes/:code/validate` | público | no | no | sí, indirecto: informa FREE_DAYS | lectura |
| `GET` | `/referrals/codes/:code/public` | público | no | no | no | lectura |
| `GET` | `/me/referrals/summary` | auth | no | no | no directo | lectura |
| `GET` | `/me/referrals` | auth | no | no | no | lectura |
| `GET` | `/admin/referrals/summary` | auth + superadmin | no | sí | no | lectura |
| `GET` | `/admin/referrals/reward-policies` | auth + superadmin | no | sí | no | lectura |
| `POST` | `/admin/referrals/referrers` | auth + superadmin | `ReferralReferrer`, `ReferralCode` | sí | no | sí, auditable |
| `GET` | `/admin/referrals/accounts` | auth + superadmin | no | sí | no | lectura |
| `POST` | `/admin/referrals/referrers/:referrerId/send-kit` | auth + superadmin | no persistencia comercial central | sí | no | auditado |
| `POST` | `/admin/referrals/referrers/:referrerId/pause` | auth + superadmin | `ReferralReferrer.status` | sí | no | auditado |
| `POST` | `/admin/referrals/referrers/:referrerId/archive` | auth + superadmin | `ReferralReferrer.status` | sí | no | auditado |
| `POST` | `/admin/referrals/referrers/:referrerId/activate` | auth + superadmin | `ReferralReferrer.status` | sí | no | auditado |
| `POST` | `/admin/referrals/referrers/:referrerId/renew-code` | auth + superadmin | `ReferralCode` | sí | indirecto para futuros registros | auditado |
| `GET` | `/admin/referrals/audit` | auth + superadmin | no | sí | no | lectura |
| `GET` | `/admin/referrals/ledger` | auth + superadmin | no | sí | no | lectura |
| `POST` | `/admin/referrals/ledger/:ledgerId/settle` | auth + superadmin | `ReferralPointLedger.status = SETTLED` | sí | no | funcionalmente idempotente si ya estaba `SETTLED` |
| `POST` | `/admin/referrals/adjustments` | auth + superadmin | `ReferralPointLedger` | sí | no | auditable |

### Sistema / Superadmin

| Método | Ruta | Permiso | Modifica | Superadmin-only | Utilidad para beneficios |
| --- | --- | --- | --- | --- | --- |
| `GET` | `/system/audit-log` | auth + superadmin | no | sí | base de auditoría |
| `GET` | `/system/plans` | auth + superadmin | no | sí | catálogo comercial, no beneficios |
| `PUT` | `/system/plans/:code` | auth + superadmin | `PlanCatalog`, `PlanPrice` | sí | toca plan comercial, no overlay |
| `GET` | `/system/subscriptions` | auth + superadmin | no | sí | vista operativa de cuentas/suscripciones |
| `POST` | `/system/accounts/:accountId/restore` | auth + superadmin | `Cuenta`, opcional `AccountSubscription` | sí | recuperación operativa, no beneficio |
| `GET/POST` | `/system/subscription-provider-*` | auth + superadmin | settings/override | sí | provider routing, no acceso gratis |

## 4. UI existente

### `SystemAccountsPage`

- Muestra cuentas, owner, plan, estado de suscripción, cobro próximo, fin de período y acciones de impersonation/restauración.
- Endpoint principal: `GET /system/subscriptions`.
- Acciones visibles:
  - entrar como owner;
  - restaurar cuenta eliminada.
- No encontré UI para:
  - otorgar meses gratis;
  - dar sin cargo permanente;
  - extender trial;
  - revocar beneficio;
  - activar manualmente desde esta pantalla.
- Nota Sprint 4A.1:
  - la página sigue siendo una grilla operativa/listado y no ofrece un detalle de cuenta estable para montar un bloque de "Beneficios y acceso promocional" sin mezclarlo con restauración, impersonation o estado de suscripción;
  - el detalle de beneficios por cuenta queda diferido a Sprint 4B, idealmente sobre una vista de detalle dedicada o una expansión aislada por cuenta con auditoría y estado de overlay aplicable.

### `SystemReferralsPage`

- Es la UI administrativa más cercana a beneficios comerciales hoy.
- Muestra:
  - referrers, códigos, `freeDays`, estados, links públicos, QR, widget snippet;
  - audit y ledger;
  - crear referrer y renovar/pause/archive/activate código;
  - liquidar rewards y ajustes manuales de puntos.
- Endpoint/action relevante: llama `POST /admin/payments/accounts/:accountId/activate-manual` desde la acción `activateManual(accountId)`.
- Eso sugiere que hoy la activación manual se usa operacionalmente también dentro del flujo de referidos.
- Falta:
  - CRUD de beneficios genéricos;
  - revocación de acceso promocional;
  - catálogo de campañas;
  - canje de puntos a beneficios;
  - distinguir claramente “activar suscripción” de “otorgar beneficio comercial”.

### `SystemPlansPage`

- Administra catálogo de planes y precios.
- Permite cambiar nombre, descripción, límites, features y config de Rebill.
- No es UI de promociones ni descuentos sobre cuentas individuales.

### `SystemSubscriptionsPage`

- Muestra resumen agregado de estados de suscripción y movimientos del mes.
- No administra beneficios ni excepciones.

### `ConfiguracionPage`

- Owner-facing settings page con sección `PlanSubscriptionSettings` y `subscription history`.
- Funciona como UI de estado comercial, seguridad y configuración operativa.
- No encontré UI para beneficio vigente, revocación, meses gratis ni effective plan distinto del plan real.

### `PaymentPendingPage`

- Es la UI actual de cuentas sin acceso por falta de pago/activación.
- Muestra estado de suscripción, checkout, reintentos, cooldown high-risk y mensajes por `PENDING_PAYMENT`, `PENDING_ACTIVATION`, `PAYMENT_FAILED`, `CANCELLED` pre-activación.
- Sirve como superficie futura donde mostrar overlays o beneficios vigentes, pero hoy no lo hace.

### `PaymentSuccessPage`, `PaymentFailurePage`, `PaymentCancelledPage`

- Son pantallas de estado del flujo de cobro.
- No muestran beneficios promocionales.
- `PaymentCancelledPage` es explícitamente para cuenta cancelada sin acceso operativo.

### `ReferralsPage`

- Owner/referrer UI.
- Muestra código propio, link para compartir, `freeDays` para invitados, puntos/recompensas, detalle de referidos.
- El referente puede compartir código, no crear beneficios propios ni elegir reward.

### Conclusión de UI

- Sí existe UI para:
  - ver puntos y códigos de referido;
  - crear/administrar referrers desde Superadmin;
  - activar manualmente cuentas desde contexto de referidos;
  - ver acceso y estado de suscripción.
- No existe UI para:
  - beneficio vigente por cuenta;
  - meses gratis manuales desacoplados de suscripción;
  - overlay temporal/permanente;
  - revocar beneficio;
  - campañas/códigos públicos genéricos;
  - canje de puntos.

## 5. Referidos y puntos

### Respuestas puntuales

- ¿Existen `ReferralCode`, `Referral` y `ReferralPointLedger`?
  - Sí.
- ¿Los puntos se otorgan a referente e invitado?
  - Sí. `Referral` guarda `referrerAwardedPoints` y `referredAwardedPoints`. El ledger y las policies soportan rewards del referente y welcome reward del referido.
- ¿Hay canje de puntos?
  - No encontré canje operativo. Existe el tipo `REDEEMED` en enum/ledger, pero no hallé endpoint/UI/servicio de canje a beneficio SaaS.
- ¿Hay beneficios asociados a puntos?
  - Sólo como posibilidad de diseño en `ReferralRewardPolicy.rewardType`. En la implementación actual, lo operativo que encontré es points/settlement/adjustment, no acceso SaaS otorgado por puntos.
- ¿Hay códigos reutilizables fuera de referidos?
  - No. Los códigos actuales son `ReferralCode` y están atados a referrers.
- ¿El código de referido es también código de beneficio o son cosas separadas?
  - Hoy están mezclados en un mismo objeto: el `ReferralCode` incluye `promotionType = FREE_DAYS` y `freeDays`. No existe separación entre referral code y benefit code genérico.
- ¿El referente puede compartir códigos?
  - Sí, desde `ReferralsPage`, con link, copy, WhatsApp, QR/widget en la UI de sistema.
- ¿El referente puede elegir beneficios?
  - No.
- ¿El Superadmin puede crear códigos para referentes?
  - Sí, creando `ReferralReferrer` y su código asociado, o renovándolo.
- ¿Hay pantalla para eso?
  - Sí, `SystemReferralsPage`.

### Evaluación

- El sistema de referidos ya resuelve un caso concreto de beneficio comercial: `FREE_DAYS` al invitado.
- Ese sistema no alcanza como modelo general para promociones/cortesías porque:
  - está acoplado a referidos;
  - sólo conoce `FREE_DAYS`;
  - se aplica en registro, no como overlay posterior;
  - mezcla código de adquisición con reward program.

## 6. Suscripciones y acceso

### Respuestas puntuales

- ¿`Cuenta.plan` es la fuente del plan comercial?
  - Sí, junto con `AccountSubscription.plan`. El frontend usa mucho `Cuenta.plan` para features.
- ¿`AccountSubscription.status` define acceso?
  - Sí, vía `resolveEffectiveSubscriptionStatus()` y `buildAccessDecision()`.
- ¿Existe `accessDecision`?
  - Sí, backend lo computa y frontend lo respeta.
- ¿Qué estados permiten acceso?
  - `TRIAL`, `ACTIVE`, `GRACE_PERIOD`.
- ¿Qué estados bloquean?
  - `PENDING_PAYMENT`, `PENDING_ACTIVATION`, `PAST_DUE`, `PAYMENT_FAILED`, `PAUSED`, `SUSPENDED`, `CANCELLED`.
- ¿Cómo se trata `TRIAL`?
  - Permite acceso hasta `nextBillingAt`; luego cae a `PENDING_PAYMENT`.
- ¿Cómo se trata `PENDING_PAYMENT`?
  - Bloquea acceso y va a `/payment/pending`.
- ¿Cómo se trata `PENDING_ACTIVATION`?
  - Bloquea acceso y va a `/payment/pending`.
- ¿Cómo se trata `ACTIVE`?
  - Permite acceso.
- ¿Cómo se trata `CANCELLED`?
  - Si nunca se activó, se considera recuperable y va a pending; si tuvo `activatedAt`, va a cancelled.
- ¿Existe acceso manual local?
  - Sí, por activación manual Superadmin que vuelve la suscripción `ACTIVE` con provider `MANUAL`.
- ¿Existe vencimiento local de acceso?
  - Sí, con `nextBillingAt`, `gracePeriodEndsAt`, `currentPeriodEnd`, y transiciones diferidas.
- ¿Existe un campo para `effectivePlan`?
  - No.
- ¿Existe una forma de tener plan efectivo distinto del plan real?
  - No de forma explícita. Hay `pendingPlan` para cambios programados, no para overlays.

### Conclusión

- Hoy el acceso está acoplado al estado real de la suscripción.
- No hay soporte nativo para “plan real pago X, pero effective plan Y por beneficio temporal”.

## 7. Activación manual

### Dónde está implementada

- Backend: `apps/api/src/modules/payments.ts` y helper `activateSubscriptionManually()`.
- UI visible: `SystemReferralsPage` la usa para activar cuentas desde contexto de referidos.

### Respuestas puntuales

- ¿Qué endpoint usa?
  - `POST /admin/payments/accounts/:accountId/activate-manual`.
- ¿Quién puede usarla?
  - Sólo Superadmin.
- ¿Qué cambia en base?
  - `AccountSubscription`: `status = ACTIVE`, `provider = MANUAL`, fechas de período, `lastProviderStatus = note`, `checkoutUrl = null`.
  - `AccountSubscriptionChange`.
  - `SubscriptionEvent`.
  - Puede gatillar reward de referido.
- ¿Activa `AccountSubscription`?
  - Sí.
- ¿Cambia `Cuenta.plan`?
  - No directamente en el helper leído.
- ¿Genera auditoría?
  - Sí funcional en `AccountSubscriptionChange` y `SubscriptionEvent`. No encontré un `TechnicalAuditLog` específico del endpoint.
- ¿Dispara referidos?
  - Sí, llama `awardReferralPointsIfEligible()`.
- ¿Tiene vencimiento?
  - Sí, si se usa `periodDays`; si no, usa ventana de billing normal.
- ¿Sirve para “sin cargo temporal” o sólo para activar suscripción pendiente?
  - Técnicamente sirve para un grant temporal manual por `periodDays`, pero no está modelado ni nombrado como beneficio comercial.
- ¿Podría reutilizarse o conviene separarla de beneficios?
  - Conviene separarla. Es demasiado invasiva sobre la suscripción principal y mezcla activación operativa con cortesía comercial.

### Evaluación

- Es reutilizable como referencia de permisos, auditoría y vencimiento.
- No es buena base directa para el CRUD de beneficios porque no preserva la distinción entre:
  - suscripción real;
  - beneficio comercial;
  - acceso efectivo.

## 8. Auditoría

### Qué acciones ya quedan auditadas

- Configuraciones y acciones técnicas en `TechnicalAuditLog`.
- Webhooks/returns y algunas acciones de pagos en `TechnicalAuditLog`.
- Cambios funcionales de suscripción en `AccountSubscriptionChange`.
- Timeline comercial en `SubscriptionEvent`.
- Puntos y ajustes de referidos en `ReferralPointLedger`.
- Operaciones administrativas de referidos crean `TechnicalAuditLog` en el servicio.
- Impersonation y restore en system crean `TechnicalAuditLog`.

### Respuestas puntuales

- ¿Qué acciones se auditan?
  - muchas de system/config/referrals/payments; no todas de manera homogénea.
- ¿Dónde se guardan?
  - `TechnicalAuditLog`, `AccountSubscriptionChange`, `SubscriptionEvent`, `ReferralPointLedger`.
- ¿`TechnicalAuditLog` registra cambios?
  - Sí, cambios técnicos/administrativos y algunos operativos.
- ¿`AccountSubscriptionChange` registra cambios funcionales?
  - Sí.
- ¿`ReferralPointLedger` registra puntos?
  - Sí.
- ¿Falta auditoría para beneficios manuales?
  - Sí, porque no existe el concepto de beneficio manual como entidad propia.
- ¿Qué debería auditarse si se implementa CRUD de beneficios?
  - creación/edición/revocación de template;
  - creación/edición/archivo de code;
  - asignación manual a cuenta;
  - motivo, actor, vigencia, revocación y confirmación fuerte para permanentes;
  - evaluación/resolución del overlay de acceso cuando cambie el acceso efectivo.

## 9. Brechas confirmadas

Las siguientes brechas son reales según el código relevado:

- No existe CRUD de beneficios.
- No existe catálogo de beneficios.
- No existe `BenefitTemplate`.
- No existe `BenefitCode` genérico separado de `ReferralCode`.
- No existe `BenefitAssignment`.
- No existe `AccountAccessOverlay`.
- No existe acceso temporal con vencimiento independiente de la suscripción principal.
- No existe “gratis para siempre” controlado como concepto explícito.
- No existe asignación manual de beneficio desde Superadmin como entidad propia.
- No existe canje operativo de puntos.
- No existe código de campaña genérico.
- No existe panel para referentes con beneficios disponibles más allá de compartir su referral code.
- No existe `effectivePlan` distinto del plan real.
- No existe distinción persistida entre “provider subscription real” y “excepción comercial local”.
- No existe revocación granular de cortesía/beneficio sin tocar la suscripción principal.

Brechas adicionales importantes:

- El frontend usa `Cuenta.plan` para features, por lo que un beneficio futuro no puede resolverse sólo con UI.
- La activación manual actual no limpia necesariamente referencias previas de provider y no fue diseñada como overlay neutral respecto de Mercado Pago.
- La activación manual puede disparar rewards de referidos, lo cual sería un efecto lateral incorrecto para ciertos beneficios comerciales manuales.

## 10. Propuesta incremental

### Fase 1 recomendada

- Crear CRUD Superadmin de plantillas de beneficios.
- Crear asignación manual de beneficio a cuenta.
- Implementar overlay de acceso temporal/permanente separado de `AccountSubscription`.
- Resolver acceso efectivo en backend uniendo:
  - `Cuenta`;
  - `AccountSubscription`;
  - overlay activo.
- Mantener Mercado Pago intacto.
- Agregar auditoría completa.
- Permitir revocación.
- No tocar canje de puntos.
- No permitir a referentes crear beneficios.

Justificación:

- Es la fase de mayor valor con menor riesgo sobre payments.
- Reutiliza `AccessDecision`, `TechnicalAuditLog`, `AccountSubscriptionChange`/`SubscriptionEvent` como patrones, pero no deforma la suscripción principal.

### Fase 2

- Introducir `BenefitCode` para campañas.
- Soportar códigos públicos y validación en landing/register.
- Agregar `maxUses`, `validFrom`, `validUntil`, activación/archivo.

### Fase 3

- Integrar beneficios con referidos.
- Permitir que ciertos referrers reciban códigos ya preconfigurados.
- El referente sólo comparte el código; no define beneficio.

### Fase 4

- Implementar canje de puntos.
- Convertir puntos en beneficios comprables.
- Agregar historial de canjes y reversos.

## 11. Modelo recomendado, sólo propuesta

### `BenefitTemplate`

- Propósito: catálogo de tipos de beneficio administrables por Superadmin.
- Campos mínimos sugeridos:
  - `id`, `code`, `name`, `description`;
  - `kind` (`FREE_DAYS`, `FREE_MONTHS`, `FREE_FOREVER`, `PLAN_OVERRIDE`, `TRIAL_EXTENSION`, `MANUAL_ACCESS_GRANT`);
  - `durationDays?`, `durationMonths?`, `targetPlan?`, `permanent`, `active`;
  - `source` (`MANUAL`, `CAMPAIGN`, `REFERRAL`, `POINTS_REDEMPTION`).
- Relación con Cuenta: indirecta vía asignaciones.
- Relación con referidos: opcional, como template reusable por referral/campaign.
- Relación con `accessDecision`: no directa; se consume vía overlay/asignación.
- Reglas de vencimiento: definidas por template + assignment.
- `permanent = true`: permitido sólo con control reforzado.
- Auditoría necesaria: create/update/archive.

### `BenefitCode`

- Propósito: código aplicable en landing/register o desde operación comercial.
- Campos mínimos:
  - `id`, `templateId`, `code`, `active`, `public`, `maxUses`, `usedCount`, `validFrom`, `validUntil`;
  - `ownerReferrerId?`, `campaignName?`, `metadataJson?`.
- Relación con Cuenta: indirecta por aplicación/redemption.
- Relación con referidos: opcional; puede apuntar a un referrer habilitado.
- Relación con referidos: opcional; puede apuntar a un referrer habilitado y también puede ser elegido como `defaultBenefitCodeId` de su `ReferralCode` principal.
- Relación con `accessDecision`: indirecta vía assignment/overlay.
- Reglas de vencimiento: bloquea uso al vencer.
- `permanent = true`: lo determina el template/asignación, no el code por sí solo.
- Auditoría necesaria: create, renew, archive, apply, reject, set/clear como default para referral.

## 11A. Estado implementado al 2026-05-31

Sprint 4F dejó implementada la selección de `BenefitCode` por defecto para `ReferralCode`.

Modelo funcional vigente:

- `ReferralCode` atribuye.
- `BenefitCode` beneficia.
- `defaultBenefitCodeId` une ambos cuando no hay `code` explícito.
- `freeDays` queda como fallback legacy.

Regla de prioridad vigente en registro público:

1. Si llega `benefitCode` explícito en payload, se usa ese código.
2. Si no llega `benefitCode` explícito pero el `ReferralCode` tiene `defaultBenefitCodeId` válido, se usa ese beneficio por defecto.
3. Si no existe default válido, se mantiene el fallback legacy por `freeDays`.

Alcance operativo implementado:

- Superadmin puede setear el `BenefitCode` por defecto de un referente.
- Superadmin puede quitar ese default.
- Sólo se puede elegir un `BenefitCode` ya asignado al mismo referente.
- No se permite elegir códigos inactivos, revocados o vencidos.
- La acción no incrementa `usedCount`.
- La acción no crea `BenefitAssignment`.
- La acción no crea `AccountAccessOverlay`.
- La acción sólo configura la regla futura para nuevos registros.
- Si se desasigna un `BenefitCode` que era default, la referencia se limpia.
- Si se renueva el `ReferralCode` principal del referente, el default se preserva.

Endpoints incorporados:

- `PATCH /api/system/referrals/referrers/:referrerId/default-benefit-code`
- `DELETE /api/system/referrals/referrers/:referrerId/default-benefit-code`

UI incorporada en Superadmin:

- badge `Por defecto` en el código comercial seleccionado;
- acción `Usar por defecto`;
- acción `Quitar por defecto`;
- bloque informativo `Beneficio por defecto del código de invitación`;
- visibilidad explícita de `freeDays` como fallback legacy.

### `BenefitAssignment`

- Propósito: vínculo entre cuenta y beneficio otorgado.
- Campos mínimos:
  - `id`, `accountId`, `templateId`, `codeId?`, `assignedByUserId?`, `reason`, `status` (`ACTIVE`, `REVOKED`, `EXPIRED`, `SCHEDULED`), `startsAt`, `endsAt`, `permanent`, `metadataJson`.
- Relación con Cuenta: directa.
- Relación con referidos: opcional, si vino de code/referral.
- Relación con `accessDecision`: se traduce a overlay efectivo.
- Reglas de vencimiento: `endsAt` opcional, expiración automática.
- `permanent = true`: revocable, nunca “irrevocable” a nivel técnico.
- Auditoría necesaria: assign, revoke, expire, actor + motivo.

### `AccountAccessOverlay`

- Propósito: representación materializada o derivable del acceso efectivo adicional sin tocar provider.
- Campos mínimos:
  - `id`, `accountId`, `sourceType`, `sourceId`, `effectivePlan?`, `grantAccess`, `grantReason`, `startsAt`, `endsAt`, `revokedAt`, `priority`, `metadataJson`.
- Relación con Cuenta: directa.
- Relación con referidos: vía `sourceType/sourceId`.
- Relación con `accessDecision`: directa. `buildAccessDecision()` debería resolver primero suscripción real y luego overlay activo.
- Reglas de vencimiento: activo sólo dentro de ventana y no revocado.
- `permanent = true`: representable por `endsAt = null`, pero siempre revocable.
- Auditoría necesaria: create, revoke, override resolution.

## 12. Reglas de seguridad recomendadas

- Sólo Superadmin puede crear beneficios permanentes.
- Sólo Superadmin puede asignar beneficios manuales.
- Todo beneficio manual requiere motivo.
- Todo beneficio permanente requiere confirmación fuerte.
- Todo beneficio debe poder revocarse.
- No tocar Mercado Pago para beneficios gratuitos.
- No modificar `providerReferenceId` por otorgar un beneficio.
- No habilitar dashboard sólo desde frontend.
- `accessDecision` debe resolverse en backend.
- Los referentes no pueden crear beneficios.
- Los referentes sólo pueden compartir códigos previamente habilitados.
- La expiración debe ser backend-driven.
- Los overlays no deben disparar rewards de referido ni webhooks de pago.

## 13. Tests recomendados

### Matriz mínima a probar luego de Sprint 4F

1. `ref` solo con `defaultBenefitCodeId`.
2. `ref` solo con fallback `freeDays`.
3. `ref` + `code` explícito.
4. `code` solo sin `ref`.
5. `ref` inválido.
6. `code` inválido.
7. `code` agotado.
8. `defaultBenefitCodeId` desactivado o vencido.
9. desasignar un código que estaba como default.
10. revocar overlay ya aplicado por un `BenefitCode` previamente usado.

Cobertura implementada hoy:

- set y clear de `defaultBenefitCodeId` por Superadmin;
- rechazo para no-Superadmin;
- rechazo de `BenefitCode` de otro referente o no asignado;
- rechazo de `BenefitCode` inactivo o vencido;
- validación de que no se alteran `usedCount`, `BenefitAssignment` ni `AccountAccessOverlay` al configurar el default;
- registro con default del referral;
- prioridad de `benefitCode` explícito sobre el default del referral;
- fallback legacy por `freeDays`.

Casos todavía relevantes para QA manual o cobertura adicional:

- `code` solo sin `ref` en la UI pública;
- comportamiento de `code` agotado en el alta cuando no hay `ref`;
- revocación posterior de overlay ya aplicado por un `BenefitCode` usado antes del alta;
- UX pública cuando un referral tenía default configurado pero el código quedó vencido o revocado entre validación y submit.

- crear beneficio temporal;
- crear beneficio permanente;
- asignar beneficio temporal a cuenta;
- asignar beneficio permanente a cuenta;
- revocar beneficio;
- overlay activo habilita acceso;
- overlay vencido no habilita acceso;
- overlay revocado no habilita acceso;
- no superadmin no puede crear/asignar beneficios;
- beneficio no toca Mercado Pago;
- beneficio no modifica `providerReferenceId`;
- beneficio no duplica suscripciones;
- beneficio queda auditado;
- código vencido no aplica;
- código con `maxUses` agotado no aplica;
- referente no puede editar beneficio;
- overlay puede exponer `effectivePlan` sin alterar `Cuenta.plan` real;
- overlay no dispara reward de referido;
- overlay permanente sigue revocable.

## 14. Archivos revisados

- `apps/api/prisma/schema.prisma`
- `apps/api/src/lib/account-access.ts`
- `apps/api/src/lib/payments.ts`
- `apps/api/src/modules/payments.ts`
- `apps/api/src/modules/referrals.ts`
- `apps/api/src/services/referral.service.ts`
- `apps/api/src/modules/system.ts`
- `apps/api/src/modules/auth.ts`
- `apps/api/src/services/account-subscription.service.ts`
- `apps/api/src/services/plan-catalog.service.ts`
- `apps/web/src/App.tsx`
- `apps/web/src/lib/accountPlan.ts`
- `apps/web/src/pages/SystemReferralsPage.tsx`
- `apps/web/src/pages/SystemAccountsPage.tsx`
- `apps/web/src/pages/SystemPlansPage.tsx`
- `apps/web/src/pages/SystemSubscriptionsPage.tsx`
- `apps/web/src/pages/ConfiguracionPage.tsx`
- `apps/web/src/pages/PaymentPendingPage.tsx`
- `apps/web/src/pages/PaymentSuccessPage.tsx`
- `apps/web/src/pages/PaymentFailurePage.tsx`
- `apps/web/src/pages/PaymentCancelledPage.tsx`
- `apps/web/src/pages/ReferralsPage.tsx`
- `packages/shared/src/index.ts`

## Conclusión final

La base reutilizable existente es real, pero incompleta:

- reutilizable: `AccountSubscription`, `AccessDecision`, activación manual, referidos con `FREE_DAYS`, ledger de puntos, auditoría técnica/funcional;
- no reutilizable como solución final: usar la suscripción principal para representar cortesías, promociones u overlays.

La primera fase factible y segura es introducir una capa de beneficios/overlays totalmente local al backend, auditada y revocable, sin tocar Mercado Pago ni deformar la suscripción real.