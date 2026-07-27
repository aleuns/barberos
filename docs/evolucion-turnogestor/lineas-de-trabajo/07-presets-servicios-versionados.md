# Línea 07 — Presets de servicios versionados

Estado: **COMPLETADA**

Rama: `agent/versioned-service-presets`

Base: `main@fc57e3d`

PR: #15

Integración: `main@2793d39`

## Alcance

Define el contrato compartido y catálogo inicial de presets sin aplicarlos todavía a datos productivos.

Incluye fallback general y presets para estética, Barbería, salud, salud mental, rehabilitación y legal. La resolución prioriza especialidad, luego área y finalmente general.

ADR-004 establece que la aplicación futura será opt-in, aditiva e idempotente y que cambiar especialidad no elimina servicios.

## Validación

- build shared correcto;
- pruebas de perfil y presets: 7/7;
- sin migraciones;
- sin endpoint;
- sin mutaciones de datos.

## Próximo paso

Validar el catálogo y publicar. Después diseñar persistencia de procedencia y onboarding en una línea separada.

## Ampliación Tanda 3A — 2026-07-27

Estado: **INTEGRADA EN `main@a82cbbd`**

Simplificación posterior: **COMMIT LOCAL PENDIENTE DE PUSH**

La primera ampliación real de TurnoSalón mantiene el modelo de dos niveles: `SpecialtyArea` representa la vertical y `Specialty` representa la especialidad o subespecialidad comercial elegida por la cuenta. Las categorías Cortes, Barba, Facial, Tratamientos y equivalentes son agrupadores operativos de `Servicio.categoria`; no se introduce una entidad `Subspecialty` ni una tabla de categorías.

El contrato compartido admite `category` en cada servicio sugerido. Los presets legacy pueden omitirla por compatibilidad, pero los nuevos presets TurnoSalón la incluyen obligatoriamente en el catálogo y quedan cubiertos por pruebas. No se incorporan precios sugeridos: todo servicio nuevo conserva precio inicial `0` para que la cuenta defina su valor.

La simplificación posterior mantiene un único preset vigente por `specialtySlug`. No existe selección por versión más alta ni coexistencia funcional de catálogos históricos. `version: 1` permanece sólo como metadato interno compatible con el contrato y la auditoría existentes.

Catálogo específico vigente:

- `barberia-v1`;
- `peluqueria-v1`;
- `manicuria-y-unas-v1`;
- `pedicuria-v1`;
- `pestanas-y-cejas-v1`;
- `depilacion-con-cera-v1`;
- `estetica-v1`;
- `cosmetologia-v1`.

Validación local:

- contrato, resolución simple, unicidad por especialidad y catálogo shared: 7/7;
- build de `packages/shared`: correcto;
- sin migración Prisma, nuevas especialidades ni cambios de landing.

El onboarding visual y la confirmación desde web se integraron en el mismo commit mediante Tanda 3B.
