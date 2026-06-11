# MarketingCampaign, prospectos y atribución mínima

Fecha: 2026-06-11

## Objetivo del slice

Implementar el primer slice operativo de marketing para Barberos.Fashion reutilizando el sistema existente de beneficios y códigos, sin tocar pagos, provider selection, Mercado Pago, Rebill ni el lifecycle real de `AccountSubscription`.

El slice implementado prioriza:

- `MarketingCampaign` relacionado con `BenefitCode`, no con `BenefitTemplate`.
- `MarketingProspect` mínimo y separado de referidos y de `PublicBookingLead`.
- persistencia no bloqueante de atribución en el alta pública.
- links únicos por prospecto reutilizando `MarketingProspect` y `MarketingAttribution`.
- una UI mínima de Superadmin para operar campañas, prospectos y revisar atribución reciente.

## Modelos agregados

Archivo: `apps/api/prisma/schema.prisma`

### `MarketingCampaign`

Campos principales:

- `code`
- `name`
- `description`
- `status`: `DRAFT | ACTIVE | PAUSED | ARCHIVED`
- `channel`
- `utmSource`
- `utmMedium`
- `landingPath`
- `sharePath`
- `defaultBenefitCodeId`
- `startsAt`
- `endsAt`
- `notes`

Relación clave:

- `defaultBenefitCodeId -> BenefitCode.id`

Decisión central:

- la campaña no define el beneficio;
- la campaña puede sugerir o transportar un `BenefitCode` comercial ya existente;
- el beneficio real sigue definido por `BenefitTemplate` a través de `BenefitCode`.

### `MarketingProspect`

Campos mínimos:

- `fullName`
- `businessName`
- `city`
- `whatsapp`
- `email`
- `notes`
- `status`: `NEW | CONTACTED | QUALIFIED | CONVERTED | DISCARDED`
- `source`: `MANUAL | PUBLIC_CONTACT | IMPORT | OTHER`
- `campaignId?`
- `convertedAccountId?`

Decisión central:

- no se mezcló con `ReferralReferrer`, `Referral`, `ReferralCode` ni `PublicBookingLead`.
- es una entidad propia de marketing/adquisición SaaS.

### `MarketingAttribution`

Campos principales:

- `accountId` único
- `prospectId?`
- `campaignId?`
- `referralCodeId?`
- `benefitCodeId?`
- `rawCampaignCode?`
- `rawReferralCode?`
- `rawBenefitCode?`
- `utmSource?`
- `utmMedium?`
- `utmCampaign?`
- `utmContent?`
- `utmTerm?`

Decisión central:

- la atribución se persiste por separado y en forma observacional;
- guarda tanto vínculos resueltos como valores `raw`;
- no bloquea el alta si una campaña, un UTM o un match no existen.

## Cambios en shared

Archivo: `packages/shared/src/index.ts`

Se agregaron:

- `normalizeMarketingCampaignCode()`
- soporte de `campaignCode` en `buildRegisterPath()`
- soporte de `prospectId` en `buildRegisterPath()`
- soporte opcional de `utmSource`, `utmMedium` y `utmCampaign` en `buildRegisterPath()`
- lectura de `campaign` y `utm_*` en `resolveRegisterEntry()`
- lectura de `prospect` en `resolveRegisterEntry()`
- soporte de `campaignCode`, `prospectId` y `utm*` en `registerSchema`

Regla importante:

- `campaign` y `utm_campaign` pueden coexistir;
- el lookup de campaña usa `campaign` y como fallback `utm_campaign`.

## Persistencia de atribución en register

Archivo: `apps/api/src/modules/auth.ts`

Después de crear cuenta y de intentar aplicar el `BenefitCode`, el backend ahora:

1. normaliza `campaignCode` o fallback `utmCampaign`;
2. intenta resolver opcionalmente `MarketingProspect` a partir de `prospectId`;
3. intenta resolver opcionalmente:
   - `MarketingCampaign`
   - `ReferralCode`
   - `BenefitCode`
4. hace `upsert` de `MarketingAttribution` por `accountId`;
5. ignora errores de atribución para no romper el registro.

Reglas del slice:

- `code` sigue resolviendo `BenefitCode`.
- `ref` sigue resolviendo `ReferralCode`.
- `campaign` o `utm_campaign` intentan resolver `MarketingCampaign.code`.
- `prospect` intenta resolver `MarketingProspect.id`.
- un mismatch no frena el alta.
- la atribución es trazabilidad, no regla de acceso.

## Links personalizados por prospecto

Este micro-slice agrega trazabilidad por prospecto sin crear nuevas tablas.

Regla aplicada:

- si el prospecto tiene campaña, el link usa `campaign`, `utm_source`, `utm_medium`, `utm_campaign`, `code` y `prospect`;
- si el prospecto no tiene campaña, el link mínimo es `/?prospect=<id>` sobre el sitio público.

Esto permite responder con mucha más precisión:

- a qué barbería se le compartió el link;
- qué prospecto terminó registrándose;
- qué campaña originó la conversión;
- qué canal y beneficio quedaron asociados a esa alta.

## Rutas de Superadmin

Archivo: `apps/api/src/modules/system.ts`

Se agregaron rutas mínimas:

### Campañas

- `GET /system/marketing/campaigns`
- `POST /system/marketing/campaigns`
- `PATCH /system/marketing/campaigns/:campaignId`

### Prospectos

- `GET /system/marketing/prospects`
- `POST /system/marketing/prospects`
- `PATCH /system/marketing/prospects/:prospectId`

### Atribución

- `GET /system/marketing/attributions`

Implementación deliberadamente chica:

- no hay CRM completo;
- no hay automatizaciones;
- no hay reportes históricos agregados;
- no hay edición full de todos los campos en UI.

## Share links de campaña

La URL pública de share se resuelve sobre `barberos.fashion`.

Se usa:

- `buildRegisterPath()` para construir el path de registro
- `buildMarketingSiteUrl()` en frontend para exponer la URL pública

Regla aplicada:

- no se usa `app.barberos.fashion/register` como URL principal compartible.

## UI mínima de Superadmin

Archivos:

- `apps/web/src/pages/SystemMarketingPage.tsx`
- `apps/web/src/App.tsx`
- `apps/web/src/layouts/AppSidebar.tsx`

La UI nueva permite:

- crear campañas
- crear prospectos
- listar campañas con share link
- editar prospectos
- cambiar estado de prospectos
- copiar link único por prospecto
- mostrar último contacto y registrado sí/no en prospectos
- ver atribución reciente

También se agregó:

- ruta `/app/sistema/marketing`
- entrada `Marketing` en el sidebar de Superadmin

## Qué no hace este slice

No implementa:

- campañas multivariantes
- reportes avanzados de performance
- scraping, automatización o envíos masivos
- prospect capture desde `POST /public/contact`
- asociación automática `prospect -> account` por heurística adicional más allá de `prospectId`
- lógica especial hardcodeada para `LANDING30`
- cambios en `applyBenefitCodeToAccount()`
- cambios en overlays o en `accessDecision`

## Validación ejecutada

Orden real ejecutado:

1. `npm run prisma:generate`
2. `npm run build -w @barberos/shared`
3. `npm run build -w @barberos/api`
4. `npm run build -w @barberos/web`
5. `npm run build`

Resultado:

- Prisma OK
- shared OK
- API OK
- web OK
- monorepo completo OK

## Migración Prisma

Nombre de migración generado:

- `20260611155002_add_marketing_campaigns_prospects_attribution`

Comando usado para generarla:

- `npx prisma migrate dev --create-only --name add_marketing_campaigns_prospects_attribution --schema prisma/schema.prisma`

Nota operativa importante:

- la base local configurada en `apps/api/.env` tiene drift respecto del historial de migraciones, por lo que `migrate dev --create-only` no pudo ejecutarse directamente sobre `barberia_manager`;
- para no usar `prisma db push`, `prisma migrate reset` ni tocar datos existentes, la migración se generó contra una base temporal vacía con el historial completo aplicado por Prisma Migrate;
- luego se revisó y se recortó el SQL para dejar únicamente el diff del slice de Marketing.

Qué crea esta migración:

- enums `MarketingCampaignStatus`, `MarketingProspectStatus` y `MarketingProspectSource`
- tabla `MarketingCampaign`
- tabla `MarketingProspect`
- tabla `MarketingAttribution`
- columna `prospectId` en atribución mediante la tabla ya creada
- columnas `utmSource` y `utmMedium` en `MarketingCampaign`
- índices de campañas, prospectos y atribución
- foreign keys hacia `Cuenta`, `BenefitCode`, `ReferralCode`, `MarketingCampaign` y `MarketingProspect`

Qué no toca esta migración:

- no borra tablas existentes
- no altera pagos
- no altera suscripciones
- no altera `BenefitTemplate`
- no altera `BenefitCode` salvo relaciones inversas ya resueltas por el schema
- no toca Mercado Pago
- no toca Rebill
- no toca provider selection

Comandos de validación ejecutados:

1. `npx prisma migrate status --schema prisma/schema.prisma`
2. `npm run prisma:generate`
3. `npm run build -w @barberos/api`
4. `npm run build -w @barberos/web`
5. `npm run build`
6. `npm run test -w @barberos/api -- src/modules/auth.register.test.ts`
7. `npm run test -w @barberos/api -- src/modules/system-benefits.test.ts`

Resultado de validación:

- `migrate status` sobre la base local real informa que el entorno está atrasado/no gestionado por el historial actual de Prisma Migrate, por lo que no sirve como prueba de aplicación sobre esa base puntual;
- `prisma generate` OK;
- build API OK;
- build web OK;
- build monorepo OK;
- `auth.register.test.ts` OK;
- `system-benefits.test.ts` OK.

## Riesgos y próximos pasos

Riesgos conocidos del slice:

- la UI de marketing todavía es operativa mínima, no una mesa comercial completa;
- `MarketingProspect` todavía no se nutre de formularios públicos;
- la atribución no enlaza prospectos automáticamente en el alta;
- las métricas siguen siendo de lectura tabular, no dashboard.

Próximas subfases naturales:

1. vincular campañas a formularios públicos de contacto si el negocio lo necesita;
2. resolver asociación prospecto-cuenta en el registro cuando exista un identificador confiable;
3. agregar dashboard de campañas con conversiones y cohortes;
4. sumar filtros y edición más completa en Superadmin.
