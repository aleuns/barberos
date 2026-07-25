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
- Cada confirmación se registra como un intento auditable con cuenta, Sucursal operativa, usuario, fecha, preset y versión.
- Cada ítem del intento queda clasificado como creado, existente u omitido. Un nombre ocupado por un servicio manual se omite y no se atribuye al preset.
- La operación completa, incluido el registro del intento, se ejecuta dentro de una transacción serializable.

## Consecuencias

El catálogo compartido continúa sin mutar datos por sí solo. La Línea 08 implementa la procedencia y el comando explícito; el onboarding visual permanece separado.
