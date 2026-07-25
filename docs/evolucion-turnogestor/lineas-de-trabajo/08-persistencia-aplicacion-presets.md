# Línea 08 — Persistencia y aplicación idempotente de presets

Estado: **COMPLETADA**

Rama: `agent/preset-provenance-idempotent-apply`

Base: `main@946b6a4`

PR: #17

Integración: `main@33238cd`

Última actualización: 2026-07-25

## Objetivo

Persistir la confirmación explícita de un preset y aplicar únicamente sus servicios faltantes, dentro de una transacción, sin onboarding visual ni mutaciones destructivas.

## Contrato de salida

Cada intento registra preset, versión, fecha, cuenta, Sucursal operativa y usuario que confirmó. Sus ítems distinguen:

- `CREATED`: servicio creado por ese intento y vinculado a su procedencia;
- `EXISTING`: servicio ya creado por la misma identidad estable;
- `SKIPPED`: nombre ya ocupado por un servicio sin esa procedencia, que se conserva sin alteraciones.

La identidad idempotente continúa siendo `presetId:serviceKey` dentro de `barberiaId`.

## Fuera de alcance

- onboarding o selector visual de presets;
- cambios de permisos;
- reemplazo, desactivación o edición de servicios existentes;
- precios sugeridos;
- pagos, Mercado Pago o Rebill;
- renombrado de identificadores legacy.

## Validación requerida

- confirmación explícita, primer intento, reintento, aplicación parcial y cambio de especialidad: 4/4 pruebas API correctas;
- contrato compartido de confirmación y presets: 4/4 pruebas correctas;
- `prisma generate`: correcto;
- build de `packages/shared` y `apps/api`: correcto;
- migración `20260725120000_add_service_preset_provenance` aplicada y `migrate status` actualizado;
- `git diff --check`: correcto.

Una validación posterior del seed sobre esa base temporal detectó drift histórico: el historial completo queda marcado 58/58, pero no reconstruye por sí solo todas las columnas actuales anteriores a esta línea (`Cuenta.canBeRestored` fue la primera ausencia observada). La base QA se alineó con `prisma db push` para continuar el smoke. Por lo tanto, 58/58 confirma el estado del historial y la migración nueva, no una reconstrucción íntegra del esquema vigente.

## Archivos y superficies

- `apps/api/prisma/schema.prisma`;
- migración `20260725120000_add_service_preset_provenance`;
- `apps/api/src/services/service-preset-application.service.ts`;
- `POST /api/servicios/presets/aplicar`;
- contratos de entrada y salida en `packages/shared/src/service-presets.ts`;
- pruebas focales en shared y API.

## Pendiente

- aplicar la migración en el entorno de destino;
- corregir el baseline histórico de migraciones en una línea separada;
- construir el onboarding visual en una línea posterior, sin mezclarlo con la persistencia ya integrada.
