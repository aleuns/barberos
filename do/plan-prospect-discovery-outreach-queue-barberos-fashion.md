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