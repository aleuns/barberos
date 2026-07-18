# Línea de trabajo 02 — Fundación de dominios y verticales

Estado: **COMPLETADA**

Última actualización: 2026-07-18

Integración: `main@d046784` mediante PR #3

Base original: `main@9f9b10c`

## Objetivo

Hacer que TurnoGestor, TurnoSalón y TurnoConsulta sean entradas comerciales distintas sobre un único producto, con contenido, catálogo de especialidades, canonical y sitemap coherentes por dominio.

## Implementado

- registro tipado y central de sitios públicos en `packages/shared/src/public-sites.ts`;
- resolución de marca por hostname;
- landing compartida con propuesta principal específica por sitio;
- consultas públicas de áreas y especialidades filtradas por vertical;
- canonical de especialidades asignado según área;
- sitemap separado para TurnoGestor, TurnoSalón y TurnoConsulta;
- parámetro explícito `?site=` para que la landing consulte una API central;
- eliminación de testimonios y cifras sin respaldo;
- formulario de contacto y textos visibles neutralizados;
- textos legales reidentificados como TurnoGestor;
- Nginx de producción ya versionado en `nginx.prod.conf`.

## Validación realizada

- pruebas puras del registro de sitios: **5/5**;
- pruebas de landing y especialidades: **7/7**;
- build de `@barberos/shared`: correcto;
- build de `@barberos/landing`: correcto;
- revisión de marca residual: sólo quedan nombres técnicos heredados, compatibilidad SEO de datos existentes y el nombre del archivo de imagen social.

## Cierre verificado en producción

- builds de shared, landing, web y API correctos;
- tres portadas con marca y canonical propios;
- robots y sitemaps correctos por dominio;
- API saludable;
- redirecciones legacy correctas;
- sin cambios de datos ni migraciones.

## Deuda posterior no bloqueante

- reemplazar `barberos-fashion-preview.png` por activos sociales de cada vertical;
- revisar jurídicamente la política y los términos antes de captar cuentas reales.

## Criterios de aceptación

- cada dominio muestra su marca y propuesta;
- TurnoSalón no publica especialidades de consulta;
- TurnoConsulta no publica especialidades de salón;
- TurnoGestor presenta el catálogo general sin competir con canonicals verticales;
- no se introduce un backend o fork adicional;
- build y pruebas relevantes permanecen verdes;
- el despliegue puede reproducirse desde archivos versionados.

## Regla para agentes

Todo cambio de dominios, áreas públicas o SEO debe comenzar en el registro compartido. No agregar listas paralelas en landing, API o Nginx sin actualizar el ADR y las pruebas.
