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

## Continuidad 2026-06-18 / 2026-06-19

Esta sección deja documentado todo lo que se hizo después del slice inicial para poder retomar desde otra PC sin reconstruir el contexto.

### Objetivo de esta fase

Se trabajó sobre dos frentes relacionados:

- incorporar una base geográfica real de Argentina para discovery y outreach;
- reordenar la UI de `Superadmin > Marketing` sin rehacer la tab `Prospectos`.

La prioridad operativa terminó siendo:

1. bootstrap/preview geográfico mínimo;
2. importador real Argentina con fuente oficial;
3. vista administrativa para ciudades/importador/outreach/templates;
4. diagnóstico de fallos reales en producción.

## Base geográfica y modelo operativo nuevo

Archivos principales:

- `apps/api/prisma/schema.prisma`
- `apps/api/src/services/geo-market.service.ts`
- `apps/api/src/services/geo-import-argentina.service.ts`
- `apps/api/src/modules/system.ts`
- `apps/api/src/scripts/import-geo-ar.ts`

### Nuevas entidades y uso esperado

Se agregó una base territorial mínima para marketing:

- `GeoProvince`
- `GeoCity`

`GeoCity` guarda, entre otros:

- `provinceId`
- `name`
- `slug`
- `georefId`
- `indecCode`
- `population`
- `populationYear`
- `populationSource`
- `eligibleForLaunch`
- `marketTier`
- `latitude`
- `longitude`
- `discoveryStatus`
- `discoveryRunCount`
- `outreachStatus`

Reglas que quedaron vigentes:

- elegibilidad se calcula por población mínima;
- discovery y outreach se operan por ciudad;
- `GeoCity` tiene unique por `provinceId + slug`;
- si una ciudad ya existe no se debe duplicar, sino reconciliar/actualizar.

## Preview bootstrap geográfico mínimo

Antes del importador real se implementó un bootstrap manual pequeño para destrabar smoke y preview operativo.

Ruta:

- `POST /system/marketing/geo/preview/bootstrap`

Comportamiento:

- crea/actualiza un set chico de provincias y ciudades conocidas;
- permite validar la pantalla de Ciudades, discovery y outreach sin depender aún del importador real;
- soporta `resetOperationalStatuses`.

Servicio:

- `bootstrapPreviewGeoMarket()` en `apps/api/src/services/geo-market.service.ts`

### Diagnóstico de storage no desplegado

Durante las pruebas apareció un problema real de entorno: en algunas bases no existían todavía `GeoProvince` y `GeoCity`.

Para no dejar 500 opacos se agregó detección explícita de storage faltante:

- helper `isGeoMarketStorageUnavailable()` en `apps/api/src/services/geo-market.service.ts`;
- `listGeoProvinces()` y `listGeoCities()` devuelven lista vacía si faltan tablas geográficas;
- `POST /system/marketing/geo/preview/bootstrap` y `POST /system/marketing/geo/import-argentina` devuelven `503` con mensaje accionable si falta la migración geográfica.

Mensaje esperado en ese caso:

- `GEO_MARKET_STORAGE_UNAVAILABLE`
- instrucción de aplicar `20260618110000_add_marketing_geo_foundation`

## Importador real Argentina

### Fuente de datos elegida

El importador real no usa seeds manuales sino fuentes oficiales/combinadas:

- GeoRef provincias: `https://infra.datos.gob.ar/georef/provincias.json`
- GeoRef localidades censales: `https://infra.datos.gob.ar/georef/localidades_censales.json`
- catálogo INDEC: `c2022_codigos_localidades.xlsx`
- población REDATAM CPV 2022 vía `CmdSet`

Servicio principal:

- `importArgentinaGeoMarket()` en `apps/api/src/services/geo-import-argentina.service.ts`

Ruta HTTP:

- `POST /system/marketing/geo/import-argentina`

Script CLI:

- `npm run geo:import:ar -w @barberos/api`

Payload esperado por la ruta:

- `dryRun`
- `minPopulation`
- `resetOperationalStatuses`
- `sampleSize`

### Comportamiento del importador

El importador hace:

1. carga provincias y localidades censales desde GeoRef;
2. carga catálogo oficial INDEC de códigos de localidad;
3. extrae población desde REDATAM;
4. intenta reconciliar catálogo y población de manera conservadora;
5. crea o actualiza `GeoProvince` y `GeoCity`.

Reglas actuales:

- si el match de catálogo es ambiguo, no fuerza `indecCode` incorrecto;
- si la población no es confiable, se deja `population = null`;
- `eligibleForLaunch` y `marketTier` se calculan a partir de población y `minPopulation`;
- si la corrida es `dryRun`, no escribe en base.

## Problemas reales detectados en producción y diagnóstico

### 1. Faltaban tablas geográficas en algunas bases

Síntoma observado:

- el frontend mostraba `Failed to load resource: the server responded with a status of 500`;
- la UI mostraba `No pudimos importar la base geográfica de Argentina.`

Error real reproducido localmente contra el servicio:

- `The table public.GeoProvince does not exist in the current database.`

Conclusión:

- no era un fallo de GeoRef ni del parser;
- el entorno apuntaba a una base que no tenía desplegada la migración geográfica.

Acción necesaria si vuelve a ocurrir:

1. verificar que la base destino tenga `GeoProvince` y `GeoCity`;
2. si no existen, correr `npm run db:migrate:deploy -w @barberos/api` en el entorno correcto.

### 2. Escrituras parciales entre reintentos

Síntoma observado por operación:

- una corrida fallaba;
- al volver a entrar aparecían algunas localidades más cargadas;
- un nuevo intento cargaba otro subset distinto.

Hipótesis confirmada:

- el importador escribía localidad por localidad;
- si una localidad rompía por unique o datos puntuales, lo anterior quedaba persistido;
- por eso el siguiente intento partía de un estado parcial.

### 3. Colisiones reales de localidades repetidas dentro de la misma provincia

Se inspeccionó la fuente real de GeoRef y se encontró que existen al menos `68` claves repetidas de la forma `provincia + slug(nombre)`.

Ejemplos reales detectados:

- `Catamarca / Colpes`
- `Catamarca / Huaycama`
- `Catamarca / Las Juntas`
- `Catamarca / Los Nacimientos`

Esto chocaba con:

- el unique de `GeoCity` por `provinceId + slug`;
- la estrategia original, que sólo generaba slug desde `city.name`.

### Corrección aplicada

Se ajustó `importArgentinaGeoMarket()` para:

- preparar las localidades una sola vez;
- detectar duplicados por `provinceKey + citySlug`;
- generar slugs desambiguados y estables usando contexto territorial;
- ejemplos resultantes: `colpes-ambato`, `colpes-poman`;
- reconciliar ciudades existentes también por `georefId`, no sólo por `provinceSlug + slug`;
- si vuelve a romper, elevar un error con contexto explícito:
   - provincia
   - localidad
   - `georefId`
   - slug resuelto

Consecuencia:

- ya no debería cortar la importación por repetir nombre dentro de la misma provincia;
- un reintento debería seguir actualizando sin duplicar lo ya importado.

## Tests agregados o reforzados

Archivos:

- `apps/api/src/services/geo-import-argentina.service.test.ts`
- `apps/api/src/modules/system.marketing-geo-import.test.ts`
- `apps/api/src/modules/system.marketing-geo-preview.test.ts`

Cobertura relevante:

- dry run real sin escritura;
- import real idempotente;
- preservación de estados operativos si no se pide reset;
- error explícito si faltan tablas geográficas;
- desambiguación de localidades repetidas dentro de la misma provincia.

Caso de test importante agregado:

- dos `Colpes` en Catamarca deben persistirse como:
   - `colpes-ambato`
   - `colpes-poman`

## UI de Superadmin > Marketing reordenada

Archivos tocados:

- `apps/web/src/pages/SystemMarketingPage.tsx`
- `apps/web/src/App.tsx`
- `apps/web/src/layouts/AppSidebar.tsx`

### Objetivo de la reorganización

No rehacer `Prospectos`, pero sacar responsabilidades mezcladas de la tab `Ciudades`.

Se dejó esta estructura:

- `Prospectos`
- `Campañas`
- `Ciudades`
- `Templates`
- `Outreach`

Además se creó una vista secundaria para el importador:

- `/app/sistema/marketing/importador-geografico`

### Estado actual de la UI

#### Prospectos

- se preservó el comportamiento existente;
- no se rehizo la UX ni la lógica de negocio.

#### Ciudades

- quedó más compacta y territorial;
- muestra resumen operativo y filtros;
- deja de mezclar toda la tabla de outreach y la ABM de templates;
- expone acceso directo al importador geográfico.

#### Importador geográfico

- quedó como subvista separada dentro de Marketing;
- soporta `dryRun` e importación real;
- muestra resumen del preview y muestra de ciudades;
- permite `resetOperationalStatuses`.

#### Templates

- se agregó bloque `Defaults por canal`;
- se eliminó la acción fila por fila de `Marcar default` como CTA principal;
- el guardado de defaults hace patch sobre el template objetivo con `isDefault: true` y `active: true`.

#### Outreach

- se creó tab propia;
- concentra la tabla renderizada, filtros y acciones manuales;
- la columna `Intentos` hoy se muestra como `s/d` porque backend todavía no expone ese dato real.

## Limitaciones actuales que siguen abiertas

### 1. Importación no transaccional completa

El importador todavía procesa en secuencia y escribe durante la corrida.

Esto significa:

- un error en mitad de proceso puede dejar datos parciales;
- aunque ya se corrigió la colisión más evidente, todavía no es una corrida atómica full-db.

Si mañana hiciera falta endurecer esto, el siguiente paso natural sería:

1. separar `plan de escritura` de `ejecución`;
2. agrupar cambios por lotes;
3. envolver create/update en transacciones más controladas.

### 2. Métrica de `Intentos` en Outreach

La UI la pidió, pero el backend actual no guarda un contador real de intentos por `MarketingOutreachQueueItem`.

Por eso hoy:

- no se inventó un valor fake;
- se muestra `s/d`.

Si se quiere completar más adelante, hay que decidir:

- si el contador vive como campo persistido;
- o si se deriva de otro historial/evento.

### 3. Base local con drift histórico

Sigue vigente que la base local original tiene drift frente a Prisma Migrate.

Por eso:

- para validar tests se usó la base de test reseteada por schema;
- para producción/staging hay que confiar en `migrate deploy` sobre el historial correcto;
- no conviene improvisar `db push` sobre una base real cargada.

## Validaciones ejecutadas en esta fase

Backend / servicio geo:

1. `npm run test:file -w @barberos/api -- src/services/geo-import-argentina.service.test.ts`
2. `npm run test:file -w @barberos/api -- src/modules/system.marketing-geo-import.test.ts`
3. `npm run build -w @barberos/api`

Frontend:

1. `npm run build -w @barberos/web`

Checks manuales y diagnósticos relevantes:

- reproducción real del error `GeoProvince does not exist`;
- escaneo de GeoRef que encontró `68` colisiones de `provincia + slug(nombre)`;
- verificación de que el importador ahora compila y pasa tests con slugs desambiguados.

## Cómo retomar mañana desde otra PC

Si mañana se continúa esta línea de trabajo, el orden recomendado es:

1. abrir este documento;
2. revisar estos archivos primero:
    - `apps/api/src/services/geo-import-argentina.service.ts`
    - `apps/api/src/services/geo-market.service.ts`
    - `apps/api/src/modules/system.ts`
    - `apps/web/src/pages/SystemMarketingPage.tsx`
3. validar estado del entorno:
    - confirmar que la base destino tenga migración `20260618110000_add_marketing_geo_foundation` aplicada;
    - si no está, correr `npm run db:migrate:deploy -w @barberos/api` con el `DATABASE_URL` correcto;
4. correr primero `Preview importación` desde la UI;
5. si el preview cierra, correr la importación real;
6. si vuelve a fallar, leer el mensaje nuevo del backend: debería identificar localidad/provincia específica.

## Próximos pasos concretos pendientes

Lo más probable para la siguiente sesión:

1. reintentar importación real en el entorno que antes fallaba;
2. revisar si quedaron localidades parciales importadas de corridas previas y si hace falta un saneamiento puntual;
3. evaluar si conviene llevar el importador a una estrategia más transaccional;
4. decidir si la columna `Intentos` de Outreach necesita backend real;
5. seguir puliendo la reorganización visual de Marketing sólo si no interfiere con Prospectos existentes.
