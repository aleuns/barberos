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
