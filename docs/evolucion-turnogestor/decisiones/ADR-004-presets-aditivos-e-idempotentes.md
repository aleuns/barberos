# ADR-004 — Presets aditivos, versionados e idempotentes

Estado: **ACEPTADA**

Fecha: 2026-07-24

## Decisión

- Cada preset tiene `id`, `version`, alcance de área/especialidad y servicios con `key` estable.
- La especialidad exacta tiene precedencia sobre el área; luego se usa el fallback general.
- Aplicar un preset será opt-in y confirmado durante onboarding.
- La identidad idempotente será `presetId:serviceKey` dentro de la Sucursal.
- Reaplicar no duplica servicios.
- Una versión nueva sólo agrega elementos faltantes; no sobrescribe nombres, precios o duraciones editados.
- Cambiar especialidad conserva servicios existentes y ofrece el nuevo preset; no elimina ni reemplaza datos.

## Consecuencias

La persistencia de procedencia y el comando de aplicación se implementarán en un slice posterior. El catálogo compartido no muta datos por sí solo.
