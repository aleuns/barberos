# ProspectDiscovery + Outreach Queue para Barberos.Fashion

Estado: en implementación.

## Objetivo

Extender Marketing sin reemplazar el slice existente:

- MarketingCampaign
- BenefitCode
- MarketingProspect
- MarketingAttribution

Nuevo flujo objetivo:

GeoCity
-> Discovery por Google Places
-> MarketingProspect directo
-> OutreachQueue
-> Agent API
-> Cron

## Restricciones de no regresión

No tocar ni romper:

- pagos
- Mercado Pago
- Rebill
- provider selection
- AccountSubscription
- BenefitTemplate
- BenefitCode salvo lectura o relaciones
- applyBenefitCodeToAccount()
- overlays
- accessDecision
- registro público salvo compatibilidad estricta con MarketingAttribution

## Slices

1. Geo + ciudades
2. Discovery manual con provider mock
3. Google Places real
4. Templates y render
5. Outreach Queue
6. Agent API
7. Cron discovery
8. Cron outreach y agotamiento

## Implementación iniciada en este cambio

Slice 1:

- agregar GeoProvince y GeoCity en Prisma;
- agregar enums de market tier y estados discovery/outreach por ciudad;
- agregar servicio backend geo-market.service.ts;
- agregar importador versionado de provincias/localidades argentinas vía GeoRef público;
- exponer endpoints Superadmin de provincias y ciudades;
- agregar tab Ciudades en Superadmin > Marketing.

## Validación prevista

- npm run prisma:generate
- npm run build -w @barberos/api
- npm run build -w @barberos/web

## Pendientes inmediatos después de este slice

- MarketingDiscoveryRun
- query config fija para Google Places
- discovery manual con dedupe y contacto mínimo
- creación directa de MarketingProspect y OutreachQueue

## Preview backend-driven para producción

Problema operativo detectado al revisar el slice:

- la UI de Superadmin ya lista provincias y ciudades y ya permite correr discovery manual por ciudad;
- pero si producción no tiene `GeoProvince` ni `GeoCity`, la prueba no puede arrancar desde producto;
- además el importador masivo `geo:import:ar` carga localidades desde GeoRef sin población, por lo que quedan `eligibleForLaunch=false` salvo ajuste posterior.

Para destrabar la primera prueba se agrega un bootstrap backend-driven mínimo y protegido:

- `POST /api/system/marketing/geo/preview/bootstrap`
- acceso: `SUPERADMIN`
- objetivo: sembrar un set corto, idempotente y usable para smoke sin depender de shell ni de import masivo

Set sembrado para preview:

- Buenos Aires (CABA)
- La Plata
- Cordoba
- Rosario
- Mendoza

Cada ciudad queda con:

- `population` explícita
- `populationSource = PREVIEW_MANUAL`
- `eligibleForLaunch = true`
- `marketTier` calculado
- coordenadas mínimas para provider mock o Google Places

Comportamiento importante:

- si la ciudad ya existe, el bootstrap actualiza datos base y no duplica registros;
- por defecto preserva `discoveryStatus`, `discoveryRunCount` y estados de outreach ya existentes;
- opcionalmente admite `resetOperationalStatuses=true` para reiniciar el estado operativo del preview.

## Cómo comenzar la prueba en producción

Orden sugerido:

1. deploy del backend con la ruta de bootstrap
2. ejecutar `POST /api/system/marketing/geo/preview/bootstrap`
3. abrir Superadmin > Marketing > Ciudades
4. confirmar que aparecen 5 ciudades y que figuran como elegibles
5. correr una ciudad con `Ejecutar discovery` o `Discovery + cola`

Si el entorno usa provider mock:

- el flujo sirve para validar punta a punta creación de `MarketingDiscoveryRun`, `MarketingProspect` y `MarketingOutreachQueueItem` sin depender de Google Places real.

Si el entorno usa Google Places real:

- conviene empezar con una sola ciudad y sin cola en la primera corrida;
- después repetir con `Discovery + cola` cuando la respuesta del provider ya esté validada.

## Smoke manual propuesto

Smoke 1. Bootstrap geo

- llamar `POST /api/system/marketing/geo/preview/bootstrap`
- esperar `200`
- validar `summary.citiesCreated` o `summary.citiesUpdated`
- validar que la respuesta devuelva 5 ciudades

Smoke 2. Lectura de catálogo geo

- abrir `GET /api/system/marketing/geo/provinces`
- abrir `GET /api/system/marketing/geo/cities`
- verificar que las ciudades tienen `eligibleForLaunch=true`

Smoke 3. Discovery manual sin cola

- ir a Superadmin > Marketing > Ciudades
- elegir una ciudad con `NOT_DISCOVERED`
- presionar `Ejecutar discovery`
- validar que aparece un `MarketingDiscoveryRun`
- validar que la ciudad pasa a `IMPORTED` o `FAILED`

Smoke 4. Prospectos creados

- ir a la sección Prospectos
- filtrar por ciudad
- verificar creación de prospectos con contacto mínimo
- revisar que no haya duplicados obvios en una segunda corrida sin `force`

Smoke 5. Cola manual de outreach

- correr `Discovery + cola` sobre una ciudad nueva o `Forzar + cola` sobre una ya procesada
- verificar items en `GET /api/system/marketing/outreach-queue/rendered`
- revisar canal elegido, contacto resuelto y template aplicado

Smoke 6. Cambio manual de estado

- mover un item de cola entre `PENDING`, `PROCESSING`, `SENT` o `FAILED`
- verificar que la ciudad recalcula `outreachStatus`

## Criterio de salida para esta primera prueba

La prueba queda aceptable si en producción se valida:

- bootstrap geo sin shell ni SQL manual
- lectura de ciudades desde UI
- al menos una corrida de discovery exitosa
- creación observable de prospectos
- creación observable de cola de outreach
- actualización manual de estado de cola sin inconsistencias