# Adquisición — LANDING30, beneficios, referidos, campañas y prospectos

Fecha: 2026-06-11

## Objetivo

Consolidar en un solo documento el estado actual confirmado de:

- `LANDING30`;
- beneficios promocionales y overlays;
- referidos, códigos y atribución;
- registro y flujo de acceso efectivo;
- campañas y tracking de adquisición;
- brechas para futuros prospectos y métricas.

Este documento separa explícitamente:

- estado actual confirmado en código;
- estado parcial;
- diseño futuro todavía no implementado.

## Resumen ejecutivo

- `LANDING30` existe hoy en código y funciona como `BenefitCode` aplicado en alta pública.
- El alta pública comercial de la landing hoy construye `plan=pro` + `code=LANDING30` por defecto, no `plan=initial`.
- El backend ya tiene modelos y flujo completos para `BenefitTemplate`, `BenefitCode`, `BenefitAssignment`, `AccountAccessOverlay` y `effectivePlan`.
- `effectivePlan` ya existe y se resuelve a partir del overlay activo, manteniendo separado el plan real de la cuenta.
- La suscripción real no se muta para “simular” el beneficio: puede quedar `PENDING_PAYMENT` y, aun así, el acceso permitirse por overlay.
- Referidos existen y hoy mezclan dos capas: atribución (`ReferralCode`, `Referral`) y beneficio legacy (`freeDays`) o beneficio comercial moderno (`defaultBenefitCodeId`).
- No encontré modelo ni pipeline real para `Campaign`, `campaignCode`, `utm_source`, `utm_medium` o `utm_campaign`.
- No existe entidad `MarketingProspect` ni CRM de adquisición. Lo más cercano hoy son:
  - `POST /public/contact`, que envía email a `info@barberos.fashion` sin persistencia estructurada.
  - `PublicBookingLead`, que sí persiste leads, pero para public booking operativa, no para marketing de adquisición SaaS.

## Evidencia principal

- Modelos Prisma: `apps/api/prisma/schema.prisma`
- Alta pública: `apps/api/src/modules/auth.ts`
- Aplicación de beneficios: `apps/api/src/services/benefit-codes.service.ts`
- Referidos: `apps/api/src/services/referral.service.ts` y `apps/api/src/modules/referrals.ts`
- Acceso efectivo: `apps/api/src/lib/account-access.ts` y `apps/api/src/lib/account.ts`
- Landing: `apps/landing/src/App.tsx`, `apps/landing/src/data/register.ts`, `apps/landing/src/components/PlansSection.tsx`
- Registro web: `apps/web/src/pages/RegisterPage.tsx`
- Tests clave: `apps/api/src/modules/auth.register.test.ts`, `apps/landing/src/App.test.tsx`

## 1. LANDING30

### Estado actual confirmado

`LANDING30` existe hoy como código comercial real, no sólo como idea de documentación.

Dónde se define y consume hoy:

- La landing comercial fuerza `LANDING30` como beneficio por defecto en `buildCommercialRegisterHref()` en `apps/landing/src/data/register.ts`.
- La landing parsea `code` o `promo` desde querystring y lo trata como `benefitCode` en `apps/landing/src/App.tsx`.
- La pantalla de registro reconoce `LANDING30` como caso de prueba pública Professional en `apps/web/src/pages/RegisterPage.tsx`.
- El backend de alta pública recibe `benefitCode` y lo intenta aplicar después de crear cuenta + suscripción en `apps/api/src/modules/auth.ts`.
- La aplicación del código crea `BenefitAssignment` y `AccountAccessOverlay` desde `applyBenefitCodeToAccount()` en `apps/api/src/services/benefit-codes.service.ts`.

### Cómo llega desde la landing

Flujo confirmado:

1. La landing construye URL de registro con `plan=pro` y `code=LANDING30` por defecto.
2. `resolveRegisterEntry()` lee sólo `plan`, `ref`, `code` y `promo`.
3. `RegisterPage` inicializa el formulario con ese `benefitCode`.
4. `useAuth().register()` envía `benefitCode` al backend.
5. El backend aplica el beneficio luego de crear la cuenta.

Evidencia:

- `buildCommercialRegisterHref()` pone `benefitCode: options?.benefitCode ?? landingCommercialBenefitCode` y `landingCommercialBenefitCode = 'LANDING30'`.
- `resolveRegisterEntry()` transforma `code` o `promo` en `benefitCode`.
- `RegisterPage` define `publicProfessionalTrialBenefitCode = 'LANDING30'`.

### Cómo participa en registro

En alta pública, la prioridad hoy es:

1. `benefitCode` explícito del payload.
2. `defaultBenefitCodeId` del `ReferralCode` si el referido lo tiene y es aplicable.
3. Fallback legacy por `freeDays` sólo si el plan es `INITIAL` y no hay `defaultBenefitCodeId`.

Eso está implementado en `apps/api/src/modules/auth.ts`.

### Cómo afecta `effectivePlan`

`effectivePlan` sí existe hoy.

- `buildAccessDecision()` permite acceso si encuentra un overlay activo válido en `apps/api/src/lib/account-access.ts`.
- `resolveEffectivePlan()` usa `accessDecision.accessOverlay.effectivePlan` si existe en `apps/api/src/lib/account.ts`.
- `resolveAccountEntitlements()` devuelve `realPlan` y `effectivePlan` por separado.

Consecuencia: una cuenta puede tener plan real `PROFESSIONAL` o `INITIAL`, una suscripción real `PENDING_PAYMENT`, y aun así obtener `effectivePlan` por overlay mientras el beneficio esté vigente.

### Duración real

La duración real no sale del nombre `LANDING30`, sino del template asociado.

`applyBenefitCodeToAccount()`:

- exige `template.defaultDurationDays`;
- calcula `endsAt = addDays(startsAt, defaultDurationDays)`;
- crea assignment + overlay con esa ventana.

El test `register with PROFESSIONAL + LANDING30 grants 30-day Professional access without using the 60-day base trial` confirma:

- template `LANDING_30`;
- `defaultDurationDays = 30`;
- `effectivePlan = PROFESSIONAL`;
- overlay de aproximadamente 30 días.

### Qué plan base utiliza

La landing comercial hoy usa plan base `PROFESSIONAL`, no `INITIAL`.

Evidencia:

- `buildCommercialRegisterHref()` usa `plan: options?.plan ?? 'PROFESSIONAL'`.
- El test de landing confirma `plan=pro` + `code=LANDING30`.

Importante: el backend no hardcodea una excepción mágica. Si el template de DB no tiene duración válida, el registro igualmente crea la cuenta, pero el beneficio no se aplica.

### Qué beneficios habilita

Si el código es válido y el template está bien configurado:

- crea `BenefitAssignment`;
- crea `AccountAccessOverlay`;
- incrementa `BenefitCode.usedCount`;
- permite `accessDecision.canAccessDashboard = true`;
- expone `accessDecision.reason = 'ACCESS_OVERLAY'`;
- expone `accessOverlay.effectivePlan = 'PROFESSIONAL'`.

### Qué limitaciones tiene hoy

- No hay hardcode de negocio fuera de la DB: si el template asociado no tiene `defaultDurationDays`, `LANDING30` falla como cualquier otro código.
- El beneficio no reemplaza la suscripción real: la cuenta puede seguir con `subscription.status = 'PENDING_PAYMENT'`.
- No encontré tracking de campaña o UTM asociado a `LANDING30`.
- No encontré entidad de campaña a la cual `LANDING30` quede vinculado formalmente.

## 2. Beneficios promocionales

### Matriz de existencia

#### `BenefitTemplate`

- Estado: `EXISTE`
- Evidencia: modelo Prisma en `apps/api/prisma/schema.prisma`
- Campos clave: `code`, `name`, `kind`, `active`, `accessStatus`, `effectivePlan`, `allowsPermanent`, `defaultDurationDays`
- Superficie: CRUD/listado en `apps/api/src/modules/system.ts`

#### `BenefitCode`

- Estado: `EXISTE`
- Evidencia: modelo Prisma + validación/aplicación en `apps/api/src/services/benefit-codes.service.ts`
- Campos clave: `code`, `benefitTemplateId`, `scope`, `status`, `maxUses`, `usedCount`, `startsAt`, `expiresAt`, `assignedReferrerId`
- Scope disponible: `SUPERADMIN`, `CAMPAIGN`, `PARTNER`, `INTERNAL`

#### `BenefitAssignment`

- Estado: `EXISTE`
- Evidencia: modelo Prisma y creación en `applyBenefitCodeToAccount()`
- Rol actual: registro comercial/auditoría del beneficio aplicado a una cuenta

#### `AccountAccessOverlay`

- Estado: `EXISTE`
- Evidencia: modelo Prisma y lectura en `buildAccessDecision()`
- Rol actual: efecto técnico de acceso efectivo

#### `effectivePlan`

- Estado: `EXISTE`
- Evidencia: `apps/api/src/lib/account.ts` y `apps/api/src/lib/account-access.ts`
- Rol actual: plan efectivo expuesto por entitlement según overlay activo

### Beneficios temporales

- Estado: `EXISTE`
- Evidencia: `defaultDurationDays`, `startsAt`, `endsAt`, `permanent` en modelos de templates, assignments y overlays
- Uso confirmado en registro público: sí, vía `applyBenefitCodeToAccount()` con duración en días

### Beneficios permanentes

- Estado: `PARCIAL`
- Evidencia de modelo: existe `allowsPermanent` en template y `permanent` en assignment/overlay
- Evidencia de uso en alta pública: no la encontré; `applyBenefitCodeToAccount()` actual exige duración y crea ventana temporal

### Overlays existentes

- Estado: `EXISTE`
- Evidencia: `AccountAccessOverlay` + `buildAccessDecision()`
- Regla clave: un overlay activo válido con `accessStatus` en `TRIAL`, `ACTIVE` o `GRACE_PERIOD` permite acceso al dashboard aunque la suscripción real requiera pago

### Beneficios permanentes vs temporales

Conclusión práctica:

- infraestructura de beneficio: `EXISTE`;
- overlay temporal usable hoy: `EXISTE`;
- overlay permanente operado y validado en alta pública: `PARCIAL`.

## 3. Referidos

### Modelo actual confirmado

Existen hoy:

- `ReferralReferrer`
- `ReferralCode`
- `Referral`
- `ReferralPointLedger`
- `ReferralRewardPolicy`

Todos están en `apps/api/prisma/schema.prisma`.

### Cómo funciona hoy

- `ReferralCode` sigue siendo el código de invitación principal.
- Puede otorgar `freeDays` legacy.
- También puede apuntar a `defaultBenefitCodeId`, que habilita beneficio comercial moderno para el invitado.
- `Referral` registra la atribución entre referente, código y cuenta referida.
- `ReferralPointLedger` registra recompensas de puntos.
- `ReferralRewardPolicy` define políticas, pero lo que se ve operativo hoy es principalmente rewards por puntos.

### Puntos

- Estado: `EXISTE`
- Evidencia: `ReferralPointLedger` y `ReferralRewardPolicy`
- Limitación: no encontré canje productizado de puntos hacia beneficios SaaS de adquisición o campañas.

### Relación con beneficios

- Estado: `PARCIAL Y ACTIVA`
- `ReferralCode` puede disparar beneficio por `defaultBenefitCodeId`.
- Si no hay default benefit, cae al mecanismo legacy `freeDays`.
- El código explícito `benefitCode` tiene prioridad sobre el default del referido.

### Relación con campañas

- Estado: `PARCIAL`
- Sí existe relación indirecta porque un referido puede tener `BenefitCode` asignados o por defecto.
- No existe una entidad `Campaign` que organice referentes, códigos, landings y métricas en un mismo modelo.

### Limitaciones actuales

- La capa de atribución está acoplada a referidos y altas de cuenta, no a marketing multicanal.
- No hay vínculo formal entre referido y `utm_source`/`utm_campaign`.
- No hay modelo de prospecto anterior al registro.

## 4. Registro y atribución

### Qué puede atribuirse hoy durante el alta

Se capturan hoy sólo estos elementos de adquisición:

- `plan`
- `ref` como `referralCode`
- `code` o `promo` como `benefitCode`

Evidencia: `resolveRegisterEntry()` en `packages/shared/src/index.ts`.

### Qué se guarda hoy

Si llega referido válido:

- se crea `Referral` para la cuenta nueva;
- se asocia el `ReferralCode` usado;
- se pueden disparar rewards de referido.

Si llega beneficio válido:

- se crea `BenefitAssignment`;
- se crea `AccountAccessOverlay`;
- se incrementa `BenefitCode.usedCount`.

### Qué se pierde hoy

No se guardan durante el alta:

- `utm_source`
- `utm_medium`
- `utm_campaign`
- `campaignCode`
- landing específica
- anuncio o creativo de origen
- canal de primer toque

No encontré lectura ni persistencia de esos parámetros en landing, web, shared ni backend.

### Qué no se registra

- no se persiste un “touchpoint” de marketing;
- no se persiste una entidad de campaña;
- no se persiste un prospecto previo al alta;
- no se guarda el origen de `LANDING30` más allá del propio `benefitCode` aplicado.

### Flujo actual confirmado

```mermaid
flowchart TD
  A[Landing] --> B[RegisterPage]
  B --> C[POST /api/auth/register]
  C --> D[Cuenta + Usuario + AccountSubscription]
  C --> E[Referral opcional]
  C --> F[BenefitCode explicito o default del ReferralCode]
  F --> G[BenefitAssignment]
  G --> H[AccountAccessOverlay]
  H --> I[accessDecision]
  I --> J[Onboarding o app]
```

### Ejemplo `?code=LANDING30`

Hoy `?code=LANDING30`:

- sí llega a registro;
- sí se normaliza como `benefitCode`;
- sí se envía al backend;
- sí puede crear overlay;
- no crea por sí mismo entidad de campaña;
- no guarda UTM ni source adicional.

## 5. Campañas

### Qué existe hoy

Existe sólo una capa parcial de “campaña” dentro de beneficios:

- `BenefitCode.scope` incluye `CAMPAIGN`.
- La UI de beneficios de sistema permite elegir `CAMPAIGN` como scope.

Eso permite clasificar códigos como de campaña, pero no constituye todavía un sistema completo de campañas.

### Qué no existe hoy

No encontré:

- modelo `Campaign`
- tabla `MarketingCampaign`
- `campaignCode`
- `campaignId`
- captura de `utm_source`
- captura de `utm_medium`
- captura de `utm_campaign`
- pipeline de reporting por campaña

### Brechas

- hoy un código puede estar marcado como `CAMPAIGN`, pero la atribución sigue quedando reducida al código mismo;
- no hay manera estructurada de comparar campañas entre sí;
- no hay fuente, medio, conjunto de anuncios o creativo persistido en la cuenta.

## 6. Prospectos

### Estado actual confirmado

`MarketingProspect` no existe hoy.

No encontré:

- modelo Prisma;
- endpoint CRUD;
- UI;
- schema compartido;
- métricas de prospectos.

### Qué sí existe y qué no debe confundirse

#### `POST /public/contact`

- Estado: `EXISTE`
- Qué hace: recibe datos del formulario de contacto de la landing y envía un email a `info@barberos.fashion`
- Limitación: no persiste una entidad estructurada de prospecto

#### `PublicBookingLead`

- Estado: `EXISTE`
- Qué hace: persiste leads de public booking/WhatsApp ligados a una barbería
- Qué no es: no es un CRM de adquisición de Barberos.Fashion

### Propuesta futura: `MarketingProspect`

Entidad propuesta para adquisición SaaS:

- `nombre`
- `instagram`
- `whatsapp`
- `email`
- `ciudad`
- `provincia`
- `pais`
- `estado`
- `campaign`
- `observaciones`

Estados sugeridos:

- `NUEVO`
- `CONTACTADO`
- `RESPONDIO`
- `INTERESADO`
- `DEMO_AGENDADA`
- `REGISTRADO`
- `CLIENTE`
- `DESCARTADO`

Recomendación conceptual:

- mantener `MarketingProspect` separado de `PublicBookingLead`;
- usarlo como capa previa al registro;
- permitir luego vincularlo con `accountId`, `referralCodeId`, `benefitCodeId` o futura `campaignId`.

## 7. Modelo futuro de marketing y adquisición

### Flujo conceptual propuesto

```mermaid
flowchart TD
  A[Prospecto] --> B[Campaña]
  B --> C[Código]
  C --> D[Landing]
  D --> E[Registro]
  E --> F[Beneficio]
  F --> G[Conversión]
  G --> H[Cliente]
```

### Cómo encaja LANDING30 en ese modelo

Hoy `LANDING30` encaja como la pieza `Código -> Beneficio`, pero sin la capa formal de:

- prospecto;
- campaña;
- tracking UTM;
- reporting consolidado.

En el modelo futuro, `LANDING30` debería ser:

- un `BenefitCode` de campaña;
- opcionalmente asociado a una `Campaign`;
- opcionalmente asociado a una landing o CTA;
- trazable desde primer toque hasta conversión a cliente pago.

## 8. Métricas futuras

Hoy no encontré una capa de métricas de adquisición completa. Como propuesta futura, conviene medir:

- prospectos captados
- prospectos contactados
- prospectos que respondieron
- demos agendadas
- registros iniciados
- registros completados
- beneficios aplicados
- conversiones a cliente pago
- tiempo promedio desde prospecto a registro
- tiempo promedio desde registro a pago
- conversiones por campaña
- conversiones por `BenefitCode`
- conversiones por `ReferralCode`

## 9. Estado por tema

### Estado actual confirmado

- `LANDING30` existe y se usa en landing + registro + backend.
- `BenefitTemplate`, `BenefitCode`, `BenefitAssignment`, `AccountAccessOverlay` y `effectivePlan` existen.
- Referidos, puntos y `defaultBenefitCodeId` existen.
- El backend ya separa acceso efectivo de suscripción real.

### Brechas confirmadas

- no hay entidad formal de campaña;
- no hay tracking UTM;
- no hay entidad de prospecto SaaS;
- no hay CRM de adquisición;
- no hay reporting consolidado por campaña.

### Diseño futuro

- `MarketingProspect`
- entidad de `Campaign`
- tracking UTM persistido
- vinculación `Prospecto -> Campaña -> Código -> Cuenta`
- métricas de conversión extremo a extremo

## 10. Conclusión práctica para agentes

Si un agente necesita intervenir hoy sobre adquisición, la foto correcta es esta:

- beneficios promocionales y overlays ya están implementados;
- `LANDING30` ya opera sobre ese sistema;
- referidos ya conviven con beneficios comerciales;
- campañas y prospectos todavía no tienen modelo propio;
- cualquier trabajo futuro de marketing debería construirse sobre la separación ya existente entre:
  - atribución por referido;
  - beneficio comercial por `BenefitCode`;
  - acceso efectivo por overlay.# Adquisición — LANDING30, beneficios, referidos, campañas y prospectos

Fecha: 2026-06-11

## Objetivo

Consolidar en un solo documento el estado actual confirmado de:

- `LANDING30`;
- beneficios promocionales y overlays;
- referidos, códigos y atribución;
- registro y flujo de acceso efectivo;
- campañas y tracking de adquisición;
- brechas para futuros prospectos y métricas.

Este documento separa explícitamente:

- estado actual confirmado en código;
- estado parcial;
- diseño futuro todavía no implementado.

## Resumen ejecutivo

- `LANDING30` existe hoy en código y funciona como `BenefitCode` aplicado en alta pública.
- El alta pública comercial de la landing hoy construye `plan=pro` + `code=LANDING30` por defecto, no `plan=initial`.
- El backend ya tiene modelos y flujo completos para `BenefitTemplate`, `BenefitCode`, `BenefitAssignment`, `AccountAccessOverlay` y `effectivePlan`.
- `effectivePlan` ya existe y se resuelve a partir del overlay activo, manteniendo separado el plan real de la cuenta.
- La suscripción real no se muta para “simular” el beneficio: puede quedar `PENDING_PAYMENT` y, aun así, el acceso permitirse por overlay.
- Referidos existen y hoy mezclan dos capas: atribución (`ReferralCode`, `Referral`) y beneficio legacy (`freeDays`) o beneficio comercial moderno (`defaultBenefitCodeId`).
- No encontré modelo ni pipeline real para `Campaign`, `campaignCode`, `utm_source`, `utm_medium` o `utm_campaign`.
- No existe entidad `MarketingProspect` ni CRM de adquisición. Lo más cercano hoy son:
- `POST /public/contact`, que envía email a `info@barberos.fashion` sin persistencia estructurada.
- `PublicBookingLead`, que sí persiste leads, pero para public booking operativa, no para marketing de adquisición SaaS.

## Evidencia principal

- Modelos Prisma: `apps/api/prisma/schema.prisma`
- Alta pública: `apps/api/src/modules/auth.ts`
- Aplicación de beneficios: `apps/api/src/services/benefit-codes.service.ts`
- Referidos: `apps/api/src/services/referral.service.ts` y `apps/api/src/modules/referrals.ts`
- Acceso efectivo: `apps/api/src/lib/account-access.ts` y `apps/api/src/lib/account.ts`
- Landing: `apps/landing/src/App.tsx`, `apps/landing/src/data/register.ts`, `apps/landing/src/components/PlansSection.tsx`
- Registro web: `apps/web/src/pages/RegisterPage.tsx`
- Tests clave: `apps/api/src/modules/auth.register.test.ts`, `apps/landing/src/App.test.tsx`

## 1. LANDING30

### Estado actual confirmado

`LANDING30` existe hoy como código comercial real, no sólo como idea de documentación.

Dónde se define y consume hoy:

- La landing comercial fuerza `LANDING30` como beneficio por defecto en `buildCommercialRegisterHref()` en `apps/landing/src/data/register.ts`.
- La landing parsea `code` o `promo` desde querystring y lo trata como `benefitCode` en `apps/landing/src/App.tsx`.
- La pantalla de registro reconoce `LANDING30` como caso de prueba pública Professional en `apps/web/src/pages/RegisterPage.tsx`.
- El backend de alta pública recibe `benefitCode` y lo intenta aplicar después de crear cuenta + suscripción en `apps/api/src/modules/auth.ts`.
- La aplicación del código crea `BenefitAssignment` y `AccountAccessOverlay` desde `applyBenefitCodeToAccount()` en `apps/api/src/services/benefit-codes.service.ts`.

### Cómo llega desde la landing

Flujo confirmado:

1. La landing construye URL de registro con `plan=pro` y `code=LANDING30` por defecto.
2. `resolveRegisterEntry()` lee sólo `plan`, `ref`, `code` y `promo`.
3. `RegisterPage` inicializa el formulario con ese `benefitCode`.
4. `useAuth().register()` envía `benefitCode` al backend.
5. El backend aplica el beneficio luego de crear la cuenta.

Evidencia:

- `buildCommercialRegisterHref()` pone `benefitCode: options?.benefitCode ?? landingCommercialBenefitCode` y `landingCommercialBenefitCode = 'LANDING30'`.
- `resolveRegisterEntry()` transforma `code` o `promo` en `benefitCode`.
- `RegisterPage` define `publicProfessionalTrialBenefitCode = 'LANDING30'`.

### Cómo participa en registro

En alta pública, la prioridad hoy es:

1. `benefitCode` explícito del payload.
2. `defaultBenefitCodeId` del `ReferralCode` si el referido lo tiene y es aplicable.
3. Fallback legacy por `freeDays` sólo si el plan es `INITIAL` y no hay `defaultBenefitCodeId`.

Eso está implementado en `apps/api/src/modules/auth.ts`.

### Cómo afecta `effectivePlan`

`effectivePlan` sí existe hoy.

- `buildAccessDecision()` permite acceso si encuentra un overlay activo válido en `apps/api/src/lib/account-access.ts`.
- `resolveEffectivePlan()` usa `accessDecision.accessOverlay.effectivePlan` si existe en `apps/api/src/lib/account.ts`.
- `resolveAccountEntitlements()` devuelve `realPlan` y `effectivePlan` por separado.

Consecuencia: una cuenta puede tener plan real `PROFESSIONAL` o `INITIAL`, una suscripción real `PENDING_PAYMENT`, y aun así obtener `effectivePlan` por overlay mientras el beneficio esté vigente.

### Duración real

La duración real no sale del nombre `LANDING30`, sino del template asociado.

`applyBenefitCodeToAccount()`:

- exige `template.defaultDurationDays`;
- calcula `endsAt = addDays(startsAt, defaultDurationDays)`;
- crea assignment + overlay con esa ventana.

El test `register with PROFESSIONAL + LANDING30 grants 30-day Professional access without using the 60-day base trial` confirma:

- template `LANDING_30`;
- `defaultDurationDays = 30`;
- `effectivePlan = PROFESSIONAL`;
- overlay de aproximadamente 30 días.

### Qué plan base utiliza

La landing comercial hoy usa plan base `PROFESSIONAL`, no `INITIAL`.

Evidencia:

- `buildCommercialRegisterHref()` usa `plan: options?.plan ?? 'PROFESSIONAL'`.
- El test de landing confirma `plan=pro` + `code=LANDING30`.

Importante: el backend no hardcodea una excepción mágica. Si el template de DB no tiene duración válida, el registro igualmente crea la cuenta, pero el beneficio no se aplica.

### Qué beneficios habilita

Si el código es válido y el template está bien configurado:

- crea `BenefitAssignment`;
- crea `AccountAccessOverlay`;
- incrementa `BenefitCode.usedCount`;
- permite `accessDecision.canAccessDashboard = true`;
- expone `accessDecision.reason = 'ACCESS_OVERLAY'`;
- expone `accessOverlay.effectivePlan = 'PROFESSIONAL'`.

### Qué limitaciones tiene hoy

- No hay hardcode de negocio fuera de la DB: si el template asociado no tiene `defaultDurationDays`, `LANDING30` falla como cualquier otro código.
- El beneficio no reemplaza la suscripción real: la cuenta puede seguir con `subscription.status = 'PENDING_PAYMENT'`.
- No encontré tracking de campaña o UTM asociado a `LANDING30`.
- No encontré entidad de campaña a la cual `LANDING30` quede vinculado formalmente.

## 2. Beneficios promocionales

### Matriz de existencia

#### `BenefitTemplate`

- Estado: `EXISTE`
- Evidencia: modelo Prisma en `apps/api/prisma/schema.prisma`
- Campos clave: `code`, `name`, `kind`, `active`, `accessStatus`, `effectivePlan`, `allowsPermanent`, `defaultDurationDays`
- Superficie: CRUD/listado en `apps/api/src/modules/system.ts`

#### `BenefitCode`

- Estado: `EXISTE`
- Evidencia: modelo Prisma + validación/aplicación en `apps/api/src/services/benefit-codes.service.ts`
- Campos clave: `code`, `benefitTemplateId`, `scope`, `status`, `maxUses`, `usedCount`, `startsAt`, `expiresAt`, `assignedReferrerId`
- Scope disponible: `SUPERADMIN`, `CAMPAIGN`, `PARTNER`, `INTERNAL`

#### `BenefitAssignment`

- Estado: `EXISTE`
- Evidencia: modelo Prisma y creación en `applyBenefitCodeToAccount()`
- Rol actual: registro comercial/auditoría del beneficio aplicado a una cuenta

#### `AccountAccessOverlay`

- Estado: `EXISTE`
- Evidencia: modelo Prisma y lectura en `buildAccessDecision()`
- Rol actual: efecto técnico de acceso efectivo

#### `effectivePlan`

- Estado: `EXISTE`
- Evidencia: `apps/api/src/lib/account.ts` y `apps/api/src/lib/account-access.ts`
- Rol actual: plan efectivo expuesto por entitlement según overlay activo

### Beneficios temporales

- Estado: `EXISTE`
- Evidencia: `defaultDurationDays`, `startsAt`, `endsAt`, `permanent` en modelos de templates, assignments y overlays
- Uso confirmado en registro público: sí, vía `applyBenefitCodeToAccount()` con duración en días

### Beneficios permanentes

- Estado: `PARCIAL`
- Evidencia de modelo: existe `allowsPermanent` en template y `permanent` en assignment/overlay
- Evidencia de uso en alta pública: no la encontré; `applyBenefitCodeToAccount()` actual exige duración y crea ventana temporal

### Overlays existentes

- Estado: `EXISTE`
- Evidencia: `AccountAccessOverlay` + `buildAccessDecision()`
- Regla clave: un overlay activo válido con `accessStatus` en `TRIAL`, `ACTIVE` o `GRACE_PERIOD` permite acceso al dashboard aunque la suscripción real requiera pago

### Beneficios permanentes vs temporales

Conclusión práctica:

- infraestructura de beneficio: `EXISTE`.
- overlay temporal usable hoy: `EXISTE`.
- overlay permanente operado y validado en alta pública: `PARCIAL`.

## 3. Referidos

### Modelo actual confirmado

Existen hoy:

- `ReferralReferrer`
- `ReferralCode`
- `Referral`
- `ReferralPointLedger`
- `ReferralRewardPolicy`

Todos están en `apps/api/prisma/schema.prisma`.

### Cómo funciona hoy

- `ReferralCode` sigue siendo el código de invitación principal.
- Puede otorgar `freeDays` legacy.
- También puede apuntar a `defaultBenefitCodeId`, que habilita beneficio comercial moderno para el invitado.
- `Referral` registra la atribución entre referente, código y cuenta referida.
- `ReferralPointLedger` registra recompensas de puntos.
- `ReferralRewardPolicy` define políticas, pero lo que se ve operativo hoy es principalmente rewards por puntos.

### Puntos

- Estado: `EXISTE`
- Evidencia: `ReferralPointLedger` y `ReferralRewardPolicy`
- Limitación: no encontré canje productizado de puntos hacia beneficios SaaS de adquisición o campañas.

### Relación con beneficios

- Estado: `PARCIAL Y ACTIVA`
- `ReferralCode` puede disparar beneficio por `defaultBenefitCodeId`.
- Si no hay default benefit, cae al mecanismo legacy `freeDays`.
- El código explícito `benefitCode` tiene prioridad sobre el default del referido.

### Relación con campañas

- Estado: `PARCIAL`
- Sí existe relación indirecta porque un referido puede tener `BenefitCode` asignados o por defecto.
- No existe una entidad `Campaign` que organice referentes, códigos, landings y métricas en un mismo modelo.

### Limitaciones actuales

- La capa de atribución está acoplada a referidos y altas de cuenta, no a marketing multicanal.
- No hay vínculo formal entre referido y `utm_source` o `utm_campaign`.
- No hay modelo de prospecto anterior al registro.

## 4. Registro y atribución

### Qué puede atribuirse hoy durante el alta

Se capturan hoy sólo estos elementos de adquisición:

- `plan`
- `ref` como `referralCode`
- `code` o `promo` como `benefitCode`

Evidencia: `resolveRegisterEntry()` en `packages/shared/src/index.ts`.

### Qué se guarda hoy

Si llega referido válido:

- se crea `Referral` para la cuenta nueva;
- se asocia el `ReferralCode` usado;
- se pueden disparar rewards de referido.

Si llega beneficio válido:

- se crea `BenefitAssignment`;
- se crea `AccountAccessOverlay`;
- se incrementa `BenefitCode.usedCount`.

### Qué se pierde hoy

No se guardan durante el alta:

- `utm_source`
- `utm_medium`
- `utm_campaign`
- `campaignCode`
- landing específica
- anuncio o creativo de origen
- canal de primer toque

No encontré lectura ni persistencia de esos parámetros en landing, web, shared ni backend.

### Qué no se registra

- no se persiste un “touchpoint” de marketing;
- no se persiste una entidad de campaña;
- no se persiste un prospecto previo al alta;
- no se guarda el origen de `LANDING30` más allá del propio `benefitCode` aplicado.

### Flujo actual confirmado

```mermaid
flowchart TD
  A[Landing] --> B[RegisterPage]
  B --> C[POST /api/auth/register]
  C --> D[Cuenta + Usuario + AccountSubscription]
  C --> E[Referral opcional]
  C --> F[BenefitCode explícito o default del ReferralCode]
  F --> G[BenefitAssignment]
  G --> H[AccountAccessOverlay]
  H --> I[accessDecision]
  I --> J[Onboarding o app]
```

### Ejemplo `?code=LANDING30`

Hoy `?code=LANDING30`:

- sí llega a registro;
- sí se normaliza como `benefitCode`;
- sí se envía al backend;
- sí puede crear overlay;
- no crea por sí mismo entidad de campaña;
- no guarda UTM ni source adicional.

## 5. Campañas

### Qué existe hoy

Existe sólo una capa parcial de “campaña” dentro de beneficios:

- `BenefitCode.scope` incluye `CAMPAIGN`.
- La UI de beneficios de sistema permite elegir `CAMPAIGN` como scope.

Eso permite clasificar códigos como de campaña, pero no constituye todavía un sistema completo de campañas.

### Qué no existe hoy

No encontré:

- modelo `Campaign`
- tabla `MarketingCampaign`
- `campaignCode`
- `campaignId`
- captura de `utm_source`
- captura de `utm_medium`
- captura de `utm_campaign`
- pipeline de reporting por campaña

### Brechas

- hoy un código puede estar marcado como `CAMPAIGN`, pero la atribución sigue quedando reducida al código mismo;
- no hay manera estructurada de comparar campañas entre sí;
- no hay fuente, medio, conjunto de anuncios o creativo persistido en la cuenta.

## 6. Prospectos

### Estado actual confirmado

`MarketingProspect` no existe hoy.

No encontré:

- modelo Prisma;
- endpoint CRUD;
- UI;
- schema compartido;
- métricas de prospectos.

### Qué sí existe y qué no debe confundirse

#### `POST /public/contact`

- Estado: `EXISTE`
- Qué hace: recibe datos del formulario de contacto de la landing y envía un email a `info@barberos.fashion`
- Limitación: no persiste una entidad estructurada de prospecto

#### `PublicBookingLead`

- Estado: `EXISTE`
- Qué hace: persiste leads de public booking o WhatsApp ligados a una barbería
- Qué no es: no es un CRM de adquisición de Barberos.Fashion

### Propuesta futura: `MarketingProspect`

Entidad propuesta para adquisición SaaS:

- `nombre`
- `instagram`
- `whatsapp`
- `email`
- `ciudad`
- `provincia`
- `pais`
- `estado`
- `campaign`
- `observaciones`

Estados sugeridos:

- `NUEVO`
- `CONTACTADO`
- `RESPONDIO`
- `INTERESADO`
- `DEMO_AGENDADA`
- `REGISTRADO`
- `CLIENTE`
- `DESCARTADO`

Recomendación conceptual:

- mantener `MarketingProspect` separado de `PublicBookingLead`;
- usarlo como capa previa al registro;
- permitir luego vincularlo con `accountId`, `referralCodeId`, `benefitCodeId` o futura `campaignId`.

## 7. Modelo futuro de marketing y adquisición

### Flujo conceptual propuesto

```mermaid
flowchart TD
  A[Prospecto] --> B[Campaña]
  B --> C[Código]
  C --> D[Landing]
  D --> E[Registro]
  E --> F[Beneficio]
  F --> G[Conversión]
  G --> H[Cliente]
```

### Cómo encaja LANDING30 en ese modelo

Hoy `LANDING30` encaja como la pieza `Código -> Beneficio`, pero sin la capa formal de:

- prospecto;
- campaña;
- tracking UTM;
- reporting consolidado.

En el modelo futuro, `LANDING30` debería ser:

- un `BenefitCode` de campaña;
- opcionalmente asociado a una `Campaign`;
- opcionalmente asociado a una landing o CTA;
- trazable desde primer toque hasta conversión a cliente pago.

## 8. Métricas futuras

Hoy no encontré una capa de métricas de adquisición completa. Como propuesta futura, conviene medir:

- prospectos captados
- prospectos contactados
- prospectos que respondieron
- demos agendadas
- registros iniciados
- registros completados
- beneficios aplicados
- conversiones a cliente pago
- tiempo promedio desde prospecto a registro
- tiempo promedio desde registro a pago
- conversiones por campaña
- conversiones por `BenefitCode`
- conversiones por `ReferralCode`

## 9. Estado por tema

### Estado actual confirmado

- `LANDING30` existe y se usa en landing, registro y backend.
- `BenefitTemplate`, `BenefitCode`, `BenefitAssignment`, `AccountAccessOverlay` y `effectivePlan` existen.
- Referidos, puntos y `defaultBenefitCodeId` existen.
- El backend ya separa acceso efectivo de suscripción real.

### Brechas confirmadas

- no hay entidad formal de campaña;
- no hay tracking UTM;
- no hay entidad de prospecto SaaS;
- no hay CRM de adquisición;
- no hay reporting consolidado por campaña.

### Diseño futuro

- `MarketingProspect`
- entidad de `Campaign`
- tracking UTM persistido
- vinculación `Prospecto -> Campaña -> Código -> Cuenta`
- métricas de conversión extremo a extremo

## 10. Conclusión práctica para agentes

Si un agente necesita intervenir hoy sobre adquisición, la foto correcta es esta:

- beneficios promocionales y overlays ya están implementados;
- `LANDING30` ya opera sobre ese sistema;
- referidos ya conviven con beneficios comerciales;
- campañas y prospectos todavía no tienen modelo propio;
- cualquier trabajo futuro de marketing debería construirse sobre la separación ya existente entre:
- atribución por referido;
- beneficio comercial por `BenefitCode`;
- acceso efectivo por overlay.