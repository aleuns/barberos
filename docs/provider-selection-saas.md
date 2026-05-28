# Fase 8 - Diseño de provider selection por país/cuenta

## Objetivo

## Estado implementado Fase 8.6

El selector SaaS ya está activo y mantiene un único provider efectivo por contexto.

Reglas vigentes:

- no existe `USER_CHOICE` en frontend ni selección múltiple visible al usuario final
- cuentas existentes conservan su provider actual cuando aplica `EXISTING_PROVIDER`
- override por cuenta tiene prioridad sobre la policy por país solo si no existe provider sticky
- la policy por país sigue siendo la única forma de cambiar el default global
- si el provider resuelto no está operativo, el checkout bloquea con respuesta funcional clara

## Shape funcional de bloqueo

Cuando el selector o el checkout SaaS bloquean una decisión, la respuesta funcional usa este shape:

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

Notas:

- `provider` informa el provider intentado aun cuando la decisión final sea `BLOCKED`
- `reason` se mantiene estable para tests, preview y checkout real
- `message` cambia según el origen de la decisión para explicar si el problema viene de `ACCOUNT_OVERRIDE`, `COUNTRY_DEFAULT` o configuración del gateway

## Mensajes visibles relevantes

Casos que hoy deben verse con mensaje claro:

- provider seleccionado deshabilitado
- configuración faltante de Mercado Pago
- configuración faltante de Rebill
- Rebill sin `remotePlanId` para plan, ciclo o moneda
- país sin policy automática soportada
- `existingProvider` preservado para evitar migraciones automáticas
- override no operativo o inválido para el país actual

## Trazabilidad y auditoría

### Checkout real

El checkout SaaS registra una traza segura con:

- `accountId`
- `countryCode`
- `currency`
- `plan`
- `billingCycle`
- `selectedProvider`
- `reason`
- `blockedReason`
- `existingProvider`
- `overrideProviderPresent`

No se registran tokens, secretos ni headers completos.

### Superadmin

Los cambios manuales de policy y override se auditan en `technicalAuditLog` con `source = SUPERADMIN_PROVIDER_SELECTION`.

Metadata mínima esperada:

- `actorUserId`
- `action`
- `previousValue`
- `newValue`
- `accountId` cuando aplica

## Consistencia preview vs checkout

Para el mismo contexto con `accountId`, el preview Superadmin y el checkout real comparten exactamente la misma resolución porque ambos usan el mismo resolvedor `context + selection`.

Diferencias permitidas:

- preview no crea checkout
- preview no crea payment-link
- preview no persiste `AccountSubscription`
- preview no crea `PaymentWebhookEvent`

## QA final provider selection

Checklist final:

- `AR` nueva -> Mercado Pago.
- `BR` nueva -> Rebill.
- `BR` sin `remotePlanId` -> `BLOCKED`.
- `Rebill disabled` -> `BLOCKED`.
- Cuenta MP existente en `BR` -> conserva MP.
- Cuenta Rebill existente en `AR` -> conserva Rebill.
- Override a Rebill sin `existingProvider` -> Rebill si operativo.
- Override a MP en país no soportado -> `BLOCKED`.
- Preview no crea checkout.
- Checkout bloqueado no crea payment-link.
- MP recurrente `ARS < 15` bloquea local.
- MP recurrente con `ARS 15` + `payer_email` + `back_url` raíz crea `preapproval`.

Diseñar cómo Barber Manager debe elegir el proveedor de pagos para suscripciones SaaS sin cambiar todavía el comportamiento productivo actual.

Restricciones de esta fase:

- no implementar todavía
- no tocar código productivo
- no cambiar el provider default actual en runtime
- no tocar Mercado Pago en su comportamiento vigente
- no migrar automáticamente cuentas existentes entre gateways

## Estado actual en código

### 1. Dónde se decide hoy el provider de una suscripción

Hoy el provider se decide en dos niveles:

- default global por scope en `apps/api/src/services/payment-gateways.ts` mediante `resolveDefaultPaymentProviderForScope(scope)`
- orquestación del checkout y la suscripción en `apps/api/src/modules/payments.ts`

Para `PLATFORM_SAAS`, los endpoints de checkout crean el gateway así:

- `const provider = resolveDefaultPaymentProviderForScope('PLATFORM_SAAS')`
- `const gateway = getPaymentGateway({ provider, scope: 'PLATFORM_SAAS' })`

Eso ocurre hoy en los flujos de suscripción recurrente y checkout de suscripción.

### 2. Dónde se decide hoy Mercado Pago como default

Hoy Mercado Pago queda fijado como default en `apps/api/src/services/payment-gateways.ts`:

- `PLATFORM_SAAS -> MERCADO_PAGO`
- `ACCOUNT_CUSTOMER_PAYMENTS -> MANUAL`

Además, `apps/api/src/lib/payments.ts` refuerza esa idea en `resolveInitialSubscriptionState(plan, countryCode)`:

- si el plan no requiere pago: `TRIAL`
- si el país soporta Mercado Pago: `PENDING_PAYMENT + MERCADO_PAGO`
- si no: `PENDING_ACTIVATION + MANUAL`

### 3. Qué datos de cuenta existen hoy para inferir país y moneda

Datos ya disponibles:

- `Cuenta.countryCode` en `apps/api/prisma/schema.prisma`
- `AccountSubscription.countryCode` en `apps/api/prisma/schema.prisma`
- `PlanCatalog.currency` y `PlanPrice.currency` como moneda comercial base
- `AccountSubscription.recurringCurrency` como moneda real de la suscripción creada
- `AccountSubscription.provider` como provider ya persistido
- `AccountSubscription.providerReferenceType` y `providerReferenceId` para conservar continuidad operativa

Datos funcionales relevantes:

- `normalizeCountryCode()` y `supportsMercadoPagoCountry()` viven en `packages/shared/src/index.ts`
- hoy `supportsMercadoPagoCountry()` solo contempla `AR`, `UY`, `CL`
- el gateway Rebill ya elige moneda preferida por `countryCode` en `apps/api/src/services/payment-gateways.ts`
- Rebill ya soporta configuración por moneda/ciclo para `ARS`, `BRL`, `CLP`, `COP`, `MXN`, `PEN`

Conclusión: para diseñar selección por país/cuenta ya existen `countryCode`, `provider`, moneda comercial y moneda real. No hace falta inferir país desde datos indirectos.

## Respuestas a las preguntas de diseño

### 4. Qué pasa si una cuenta ya tiene suscripción activa en Mercado Pago

Debe conservar su provider actual.

Justificación:

- hoy `change-plan`, `cancel`, `pause` y `reactivate` ya siguen `account.subscription.provider`
- el código actual no migra entre gateways; opera sobre el gateway existente
- cambiar de provider en una cuenta activa implica cambio de contrato externo, referencias remotas y semántica de webhook

Regla propuesta:

- cuentas existentes con suscripción activa o con referencias activas en Mercado Pago: seguir en Mercado Pago
- no migrar automáticamente a Rebill
- cualquier migración futura debe ser explícita, asistida y en una fase aparte

### 5. Qué pasa si una cuenta nueva es de Argentina

Propuesta:

- `AR -> MERCADO_PAGO` por default

Motivo:

- coincide con el comportamiento actual
- minimiza riesgo en el país ya atendido por el flujo vigente
- evita cambiar el default productivo actual en esta etapa

### 6. Qué pasa si una cuenta nueva es de Brasil, Chile, Colombia, México o Perú

Propuesta inicial:

- `BR`, `CL`, `CO`, `MX`, `PE -> REBILL` por default

Notas:

- para `CL` esto cambia la política futura, porque hoy `supportsMercadoPagoCountry()` incluye Chile
- aun así la propuesta es consistente con la capacidad multimoneda ya implementada en Rebill
- el cambio debe entrar recién cuando exista selector explícito y tests nuevos; no ahora

### 7. Qué pasa si Rebill está deshabilitado

Propuesta:

- si el país default de política es Rebill y `Rebill` está deshabilitado o no operativo, no redirigir silenciosamente a otro gateway
- bloquear checkout autoservicio con mensaje claro
- permitir salida `MANUAL` solo si existe una decisión explícita de negocio o un override de Superadmin

Motivo:

- hacer fallback automático a otro gateway cambia contrato comercial y operativo sin señal explícita
- para países Rebill-default, el fallback silencioso a Mercado Pago sería inconsistente y difícil de auditar

### 8. Qué pasa si Rebill está habilitado pero falta plan remoto para moneda o ciclo

Propuesta:

- bloquear checkout con mensaje claro
- no migrar automáticamente a Mercado Pago
- permitir override manual por Superadmin en casos puntuales

Motivo:

- el gateway Rebill hoy ya falla si no existe `remotePlanId` o moneda activa para el ciclo
- ese fallo debe transformarse en regla de selección predecible, no en excepción tardía

### 9. Qué pasa si Mercado Pago está deshabilitado

Propuesta:

- para `AR`, bloquear checkout autoservicio con mensaje claro
- no cambiar automáticamente Argentina a Rebill en esta fase
- cuentas existentes con suscripción Mercado Pago siguen conservando provider histórico para su lifecycle, pero no deberían iniciar nuevas altas o reemplazos si la configuración está caída

Motivo:

- Argentina debe seguir con Mercado Pago por default según la propuesta inicial
- cambiar Argentina a Rebill como fallback sería cambiar política comercial, no solo resolver disponibilidad técnica

### 10. Tiene que existir override manual por Superadmin

Sí.

Recomendación:

- override manual por cuenta
- opcionalmente con motivo obligatorio
- con auditoría explícita
- con opción de volver a `DEFAULT_BY_COUNTRY`

Casos de uso:

- prueba controlada
- recuperación operativa
- país con política general pero cuenta excepcional
- contingencia temporal de gateway

### 11. Tiene que existir provider por país

Sí.

La política por país debe existir como capa base de selección. Propuesta inicial:

- `AR -> MERCADO_PAGO`
- `BR -> REBILL`
- `CL -> REBILL`
- `CO -> REBILL`
- `MX -> REBILL`
- `PE -> REBILL`
- cualquier otro país -> `MANUAL` o `BLOCKED`, según la política que se defina para self-serve internacional

### 12. Tiene que existir provider por cuenta

Sí.

Precedencia recomendada:

1. suscripción existente con provider ya activo
2. override manual por cuenta
3. política por país
4. fallback operativo final

### 13. Cómo se audita el provider seleccionado

Propuesta:

- registrar la decisión de selección antes de crear checkout
- incluir en auditoría:
  - `accountId`
  - `subscriptionId`
  - `countryCode`
  - `billingCycle`
  - `targetPlan`
  - `selectedProvider`
  - `selectionSource`: `EXISTING_SUBSCRIPTION`, `ACCOUNT_OVERRIDE`, `COUNTRY_POLICY`, `FALLBACK_MANUAL`, `BLOCKED`
  - `reasonCode`: por ejemplo `REBILL_DISABLED`, `REBILL_PLAN_NOT_SYNCED`, `MERCADOPAGO_DISABLED`, `COUNTRY_POLICY_AR`

Superficie recomendada de auditoría:

- `SubscriptionEvent` con un nuevo `eventType` orientado a selección, por ejemplo `PROVIDER_SELECTED`
- `metadataJson` con `selectionSource`, `reasonCode`, `countryCode`, `policyVersion`
- cuando exista override manual, evento adicional como `PROVIDER_OVERRIDE_SET` y `PROVIDER_OVERRIDE_CLEARED`

La auditoría existente ya tiene suficiente forma para provider/reference en `SubscriptionEvent`. El faltante principal es el tipo de evento y la metadata semántica.

## Propuesta de modelo

### Regla principal

Para `PLATFORM_SAAS`, la selección futura debe seguir esta secuencia:

1. Si la cuenta ya tiene una suscripción activa o persistida con provider válido, conservar ese provider.
2. Si existe override manual por cuenta, usar ese provider.
3. Si no hay override, resolver provider por país.
4. Validar que el provider resuelto esté habilitado y operativo.
5. Validar que exista configuración comercial suficiente para plan/ciclo/moneda.
6. Si falla la validación, aplicar fallback explícito y auditable.

### Política país inicial esperada

- Argentina: Mercado Pago default
- Brasil: Rebill default
- Chile: Rebill default
- Colombia: Rebill default
- México: Rebill default
- Perú: Rebill default
- cuentas existentes: conservar provider actual
- no migrar automáticamente cuentas existentes de Mercado Pago a Rebill

## Reglas de fallback

### Reglas recomendadas

1. Nunca migrar automáticamente una cuenta existente entre Mercado Pago y Rebill.
2. Nunca hacer fallback silencioso entre gateways para una cuenta nueva si eso cambia la política comercial del país.
3. Para países con provider automático no disponible, devolver error funcional claro en checkout.
4. Permitir `MANUAL` solo como decisión explícita o contingencia supervisada.

### Matriz propuesta

#### País con default Mercado Pago

- Mercado Pago operativo: usar Mercado Pago
- Mercado Pago caído o deshabilitado: bloquear checkout
- override por cuenta a Rebill: usar Rebill solo si está operativo y con plan remoto válido

#### País con default Rebill

- Rebill operativo y configurado: usar Rebill
- Rebill deshabilitado: bloquear checkout
- Rebill sin plan remoto o sin moneda/ciclo: bloquear checkout
- override por cuenta a MANUAL: dejar `PENDING_ACTIVATION + MANUAL`

### Recomendación práctica

Para self-serve SaaS, el fallback por defecto debe ser `BLOCKED_WITH_MESSAGE`, no `MANUAL`.

`MANUAL` debe quedar reservado para:

- activaciones asistidas
- pruebas controladas
- contingencias aprobadas por soporte o Superadmin

## Cambios mínimos de schema si hicieran falta

### Decisión implementada en Fase 8.2

Para minimizar riesgo y evitar migraciones de schema en este slice, tanto la policy global por país como el override por cuenta se guardan en `SystemSetting`.

Storage elegido:

- policy global por país:
  - key: `payments.subscriptionProviderPolicy`
  - environment: `global`
  - value: JSON serializado, por ejemplo:
    `{"AR":"MERCADO_PAGO","BR":"REBILL","CL":"REBILL","CO":"REBILL","MX":"REBILL","PE":"REBILL"}`
- override por cuenta:
  - key: `payments.subscriptionProviderOverride.<accountId>`
  - environment: `global`
  - value: `MERCADO_PAGO`, `REBILL` o `MANUAL`

Motivo de la decisión:

- no cambia schema ni requiere migración en esta fase
- no toca `Cuenta`, `AccountSubscription` ni checkout
- permite lectura y escritura segura de configuración
- mantiene separada la policy futura del provider efectivo ya persistido en la suscripción

Trade-off aceptado:

- la lectura por cuenta no es tan directa como un campo dedicado en `Cuenta`
- esa simplificación de modelo se deja para una fase posterior, si realmente hace falta

### Cambio adicional recomendable

Extender `SubscriptionEventType` con:

- `PROVIDER_SELECTED`
- `PROVIDER_OVERRIDE_SET`
- `PROVIDER_OVERRIDE_CLEARED`
- opcional: `PROVIDER_SELECTION_BLOCKED`

## Cambios de UI Superadmin

### 1. Configuración global de política por país

Nueva sección en Superadmin > Sistema > Pagos o dentro de la configuración SaaS:

- tabla de países soportados
- provider default por país
- estado operativo por provider
- advertencias si Rebill no está configurado o si Mercado Pago no está operativo

Configuración mínima visible:

- país
- provider default
- estado operativo del provider
- nota de fallback

### 2. Override por cuenta

En detalle de cuenta o suscripción en Superadmin:

- provider actual
- fuente de selección actual
- override manual editable: `DEFAULT_BY_COUNTRY | MERCADO_PAGO | REBILL | MANUAL`
- motivo obligatorio
- usuario que aplicó el cambio
- timestamp

### 3. Visibilidad operativa

Mostrar en la UI:

- provider efectivo
- provider policy del país
- override activo o no
- si la cuenta conserva provider histórico por suscripción existente

## Tests necesarios

### Unit tests

- resolver provider por país para `AR`, `BR`, `CL`, `CO`, `MX`, `PE`
- conservar provider existente si la suscripción ya tiene `provider`
- aplicar override por cuenta antes que la política país
- bloquear si Rebill está deshabilitado en país Rebill-default
- bloquear si falta plan remoto Rebill para moneda/ciclo
- bloquear si Mercado Pago está deshabilitado en país MercadoPago-default
- no migrar automáticamente cuentas existentes entre providers

### Integration tests backend

- `POST /payments/...` para cuenta nueva `AR` usa Mercado Pago
- `POST /payments/...` para cuenta nueva `BR` usa Rebill
- `POST /payments/...` para cuenta existente con `provider = MERCADO_PAGO` mantiene Mercado Pago aunque el país hoy resuelva Rebill
- `POST /payments/...` con override por cuenta a Rebill usa Rebill
- `POST /payments/...` con override por cuenta a MANUAL deja `PENDING_ACTIVATION`
- checkout bloqueado con mensaje claro cuando el provider resuelto no está operativo
- auditoría `PROVIDER_SELECTED` y metadata de selección

### Tests de UI Superadmin

- edición de provider por país
- edición de override por cuenta
- visualización de provider efectivo y source
- validación de motivo obligatorio en override manual

## Plan de implementación por subfases

### Fase 8.1 - Selector backend puro

- crear servicio puro `resolveSubscriptionProviderSelection(...)`
- inputs: cuenta, suscripción actual, país, plan, ciclo, runtime configs, policy país, override cuenta
- output: `selectedProvider`, `selectionSource`, `reasonCode`, `blocked`, `fallback`
- sin tocar rutas todavía

### Fase 8.2 - Persistencia de policy y override

- agregar settings en `SystemSetting` para policy global y override por cuenta
- no hacer migración de schema en este slice
- exponer helpers backend puros de lectura y escritura segura
- reutilizar la auditoría ya existente de `systemSettingsService`

### Fase 8.3 - Integración con checkout SaaS

- reemplazar `resolveDefaultPaymentProviderForScope('PLATFORM_SAAS')` en rutas SaaS por el selector nuevo
- mantener el comportamiento de cuentas existentes
- bloquear con mensajes funcionales cuando falte configuración

### Fase 8.4 - UI Superadmin

- pantalla de política país
- edición de override por cuenta
- badges de provider efectivo y source

### Fase 8.5 - Observabilidad y rollout controlado

- logs y eventos de selección
- dry-run lógico del selector para cuentas reales si se quiere validar policy antes de activar
- habilitación progresiva por país

## Recomendación final

La estrategia correcta no es reemplazar el default global de golpe, sino introducir un selector explícito para `PLATFORM_SAAS` con esta precedencia:

1. provider ya persistido en la suscripción
2. override manual por cuenta
3. policy por país
4. fallback auditable y explícito

En Fase 8.2, la precedencia documentada queda explícitamente así:

1. `existingProvider`
2. `accountOverride`
3. `countryPolicy`
4. `BLOCKED`

Y se mantiene esta regla no negociable:

- no migrar automáticamente cuentas existentes entre Mercado Pago y Rebill aunque la policy país diga otra cosa

Con esa estructura:

- Argentina puede seguir en Mercado Pago
- BR/CL/CO/MX/PE pueden pasar a Rebill en altas nuevas
- las cuentas existentes se preservan
- la operación queda auditable
- el rollout se puede hacer por subfases sin tocar todavía la producción actual

## Fase 8.1 - Contrato backend puro

Esta fase agrega un selector puro, sin side effects y sin conexión al checkout real:

- archivo: `apps/api/src/services/subscription-provider-selection.service.ts`
- función: `resolveSubscriptionProviderSelection(input)`
- alcance: resolver decisión `SELECTED | BLOCKED` sin llamadas remotas, sin persistencia y sin auditoría todavía

Contrato final:

```ts
type SubscriptionProviderSelectionInput = {
  accountId?: string;
  countryCode: string;
  currency: string;
  plan: AccountPlan;
  billingCycle: 'monthly' | 'annual';
  existingProvider?: PaymentProvider | null;
  accountOverrideProvider?: PaymentProvider | null;
  enabledProviders: {
    mercadoPago: boolean;
    rebill: boolean;
    manual: boolean;
  };
  configuredProviders: {
    mercadoPago: boolean;
    rebill: boolean;
  };
  remotePlans?: {
    rebillRemotePlanId?: string | null;
  };
};

type SubscriptionProviderSelectionResult = {
  decision: 'SELECTED' | 'BLOCKED';
  provider: PaymentProvider | null;
  reason:
    | 'EXISTING_PROVIDER'
    | 'ACCOUNT_OVERRIDE'
    | 'COUNTRY_DEFAULT'
    | 'PROVIDER_DISABLED'
    | 'UNSUPPORTED_COUNTRY'
    | 'MISSING_REMOTE_PLAN'
    | 'MISSING_PROVIDER_CONFIG';
  message: string;
  countryCode: string;
  currency: string;
  plan: AccountPlan;
  billingCycle: 'monthly' | 'annual';
};
```

Reglas implementadas en el contrato puro:

1. `existingProvider` gana siempre y devuelve `EXISTING_PROVIDER`.
2. `accountOverrideProvider` gana sobre país, pero se valida localmente.
3. Sin provider existente ni override:
   - `AR -> MERCADO_PAGO`
   - `BR/CL/CO/MX/PE -> REBILL`
   - otros países -> `BLOCKED` con `UNSUPPORTED_COUNTRY`
4. Si el provider resuelto es `REBILL`, valida:
   - `enabledProviders.rebill`
   - `configuredProviders.rebill`
   - `remotePlans.rebillRemotePlanId`
5. Si el provider resuelto es `MERCADO_PAGO`, valida:
   - país soportado por Mercado Pago
   - `enabledProviders.mercadoPago`
   - `configuredProviders.mercadoPago`
6. No hace `fetch`, no crea payment-link, no crea checkout, no persiste y no audita.

Cobertura mínima esperada:

- conservar provider existente
- override por cuenta
- defaults por país
- bloqueo por provider deshabilitado
- bloqueo por configuración faltante
- bloqueo por `remotePlanId` faltante en Rebill
- bloqueo por país no soportado
- garantía de cero llamadas HTTP remotas

## Fase 8.2 - Persistencia mínima

Esta fase agrega persistencia sin conectar todavía el selector al checkout real.

Helpers incorporados:

- `getSubscriptionProviderPolicy()`
- `updateSubscriptionProviderPolicy()`
- `getAccountSubscriptionProviderOverride(accountId)`
- `setAccountSubscriptionProviderOverride(accountId, provider | null)`

Comportamiento:

- si no existe policy persistida, se devuelve la policy default:
  - `AR -> MERCADO_PAGO`
  - `BR/CL/CO/MX/PE -> REBILL`
- la policy inválida se rechaza al escribir
- el override por cuenta se guarda por key dedicada en `SystemSetting`
- pasar `null` limpia el override
- esta fase no toca `payments.ts`, checkout, UI ni el default global actual

## Fase 8.3 - Context builder real

Esta fase agrega una capa intermedia entre el selector puro y una futura integración con checkout.

Diferencia de responsabilidades:

- selector puro:
  - `resolveSubscriptionProviderSelection(input)`
  - no lee DB
  - no lee runtime config real
  - no persiste ni audita
- context builder real:
  - `buildSubscriptionProviderSelectionContext(params)`
  - lee cuenta y suscripción desde DB
  - lee override por cuenta desde `SystemSetting`
  - lee policy país desde `SystemSetting`
  - lee config real de Mercado Pago y Rebill
  - resuelve `rebillRemotePlanId` según plan, ciclo, entorno y moneda
- resolvedor de alto nivel:
  - `resolveSubscriptionProviderForAccount(params)`
  - construye el contexto real
  - llama al selector puro
  - devuelve la decisión final

Precedencia real validada en Fase 8.3:

1. `existingProvider`
2. `accountOverride`
3. `countryPolicy`
4. `BLOCKED`

Esta fase sigue sin estar conectada al checkout:

- no modifica `payments.ts`
- no crea `payment-link`
- no crea checkout
- no crea `PaymentWebhookEvent`
- no crea `AccountSubscriptionChange`
- no audita la decisión todavía

## Fase 8.4 - Integración defensiva al checkout SaaS

Esta fase conecta el selector al flujo real de checkout SaaS en backend, sin tocar UI ni cambiar el default global histórico.

Puntos conectados:

- los endpoints de checkout SaaS en `payments.ts` ya no fuerzan `resolveDefaultPaymentProviderForScope('PLATFORM_SAAS')`
- ahora resuelven provider con `resolveSubscriptionProviderForAccount(...)`
- la resolución se ejecuta antes de crear checkout, preapproval o payment-link

Reglas aplicadas en checkout:

- `SELECTED + MERCADO_PAGO`:
  - sigue el flujo actual de Mercado Pago
  - para cuentas con provider existente Mercado Pago, se preserva el país operativo previo si el país solicitado ya no soporta MP
- `SELECTED + REBILL`:
  - usa `RebillGateway.createSubscription(...)`
  - el resultado operativo es `payment-link`
- `SELECTED + MANUAL`:
  - deja la suscripción en activación manual
  - no crea checkout automático
- `BLOCKED`:
  - responde error controlado
  - incluye `providerSelection.reason`, `message`, `countryCode`, `currency`, `plan`, `billingCycle`
  - no crea checkout
  - no crea payment-link
  - no activa la suscripción

No migración automática:

- si la cuenta ya tiene `AccountSubscription.provider`, ese provider se conserva
- no se migra automáticamente entre Mercado Pago y Rebill
- `change-plan` sigue apoyándose en el provider persistido de la suscripción vigente

Observabilidad mínima:

- se registran logs seguros con:
  - `accountId`
  - `countryCode`
  - `selectedProvider`
  - `reason`
  - `blockedReason`
- no se escriben secretos en logs