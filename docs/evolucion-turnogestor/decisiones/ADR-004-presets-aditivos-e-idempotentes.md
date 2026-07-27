# ADR-004 — Presets aditivos e idempotentes

Estado: **ACEPTADA**

Fecha: 2026-07-24

Última actualización: 2026-07-27

## Decisión

- Cada especialidad tiene un único preset vigente con servicios identificados por `key` estable.
- `version` se conserva en valor estable como metadato técnico por compatibilidad con contratos y auditoría existentes; no existe resolución por versión ni un flujo funcional de upgrades.
- La especialidad exacta tiene precedencia sobre el área; luego se usa el fallback general.
- Aplicar un preset será opt-in y confirmado durante onboarding.
- La identidad idempotente será `presetId:serviceKey` dentro de la Sucursal.
- Reaplicar no duplica servicios.
- Cambiar el catálogo no actualiza automáticamente cuentas existentes. Una reaplicación sólo agrega elementos faltantes y no sobrescribe nombres, categorías, precios o duraciones editados.
- Cambiar especialidad conserva servicios existentes y ofrece el nuevo preset; no elimina ni reemplaza datos.
- Cada confirmación se registra como un intento auditable con cuenta, Sucursal operativa, usuario, fecha, preset y versión.
- Cada ítem del intento queda clasificado como creado, existente u omitido. Un nombre ocupado por un servicio manual se omite y no se atribuye al preset.
- La operación completa, incluido el registro del intento, se ejecuta dentro de una transacción serializable.

## Consecuencias

El catálogo compartido continúa sin mutar datos por sí solo. Es una ayuda inicial para que una cuenta nueva no comience vacía, no un sistema de catálogo publicable, retroactivo o con upgrades versionados. La Línea 08 implementa la procedencia y el comando explícito; Tanda 3B agrega el consumidor visual de onboarding.
