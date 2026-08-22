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

## Ampliación Tanda 3A — 2026-07-27

Estado: **INTEGRADA EN `main@a82cbbd`**

Simplificación posterior: **COMMIT LOCAL PENDIENTE DE PUSH**

La aplicación conserva la identidad `presetId:serviceKey`, la transacción serializable y las ramas `CREATED`, `EXISTING` y `SKIPPED`. Para servicios nuevos persiste `presetService.category` en `Servicio.categoria`; únicamente los presets legacy sin categoría usan `Servicios sugeridos` como fallback seguro. El precio inicial continúa siendo `0`.

No cambia la semántica pública de `POST /api/servicios/presets/aplicar`: sigue requiriendo confirmación literal, no sobrescribe servicios existentes o manuales y no elimina datos. Cada especialidad resuelve un único preset vigente. El campo `presetVersion` permanece estable en `1` por compatibilidad técnica y auditoría, sin resolución por versión ni comportamiento de upgrade.

Validación local:

- integración focal API: 5/5 para confirmación, categorías, precio cero, reintento, fallback legacy, conflicto manual y cambio de especialidad;
- build de `apps/api` y `prisma generate`: correctos;
- base utilizada por los tests: PostgreSQL local descartable `barberia_manager_test`;
- sin migración, seed ni contacto con datos productivos.

## Onboarding Tanda 3B — 2026-07-27

Estado: **INTEGRADO EN `main@a82cbbd`**

El onboarding web existente incorpora un quinto paso entre la configuración operativa mínima y el resumen final. Cuando `account.productProfile.specialty` resuelve un preset con servicios:

- muestra la especialidad detectada;
- agrupa servicios por `category`;
- informa duración y precio todavía sin configurar;
- permite aplicar mediante confirmación explícita contra el endpoint existente;
- informa creados, ya existentes y omitidos por coincidencia;
- permite omitir el preset sin marcar todo el onboarding como omitido ni bloquear el uso.

No se agregó un endpoint GET: el preview usa el catálogo determinista de `@barberos/shared` y el POST permanece como autoridad al confirmar. Si la especialidad cambió, la validación `PRESET_NOT_CURRENT` impide aplicar una propuesta obsoleta y la interfaz muestra error.

Las cuentas sin especialidad o sin servicios sugeridos avanzan al resumen sin aplicar datos. La aplicación no es automática y no se modificaron registro, pagos, gates de acceso ni landing.

Validación local:

- tests focales de `OnboardingPage` y `OnboardingProvider`: 6/6;
- build web: correcto;
- smoke local aislado con API interceptada: desktop y 390 x 844, aplicación y feedback correctos, sin overflow horizontal;
- recarga en el paso 4 validada; el provider espera la hidratación del scope actual antes de persistir o normalizar el estado;
- sin cuentas, servicios ni aplicaciones reales creadas durante el smoke.

## Superadmin Tanda 3C — 2026-07-27

Estado: **COMPLETADA**. Confirmada en `main` (`31b0569`).

El diagnóstico confirmó que el catálogo vigente vive en `packages/shared/src/service-presets.ts`. Prisma persiste aplicaciones e ítems auditables, pero no definiciones editables del catálogo. No existe un endpoint administrativo de escritura ni un modelo global apropiado para guardar esas definiciones.

Para evitar una persistencia falsa o el abuso de campos SEO/settings tenant, Tanda 3C incorpora sólo lectura:

- ruta web `/app/sistema/configuraciones/presets-servicios`;
- endpoint `GET /api/system/service-presets` protegido por `requireAuth` y `requireSuperadmin`;
- listado de especialidades activas, origen del preset efectivo, categorías, servicios, duración y precio inicial sin configurar;
- aviso explícito de que los cambios futuros no serán retroactivos;
- sin endpoints PUT/PATCH/DELETE y sin controles engañosos de edición.

El GET consulta especialidades y resuelve el catálogo estático. No crea ni modifica `Servicio`, no registra aplicaciones y no toca cuentas. La edición real queda reservada para una Tanda 3D que deberá proponer un modelo global mínimo y solicitar autorización de migración antes de implementarse.

Validación local:

- API Superadmin/no Superadmin y ausencia de mutaciones: 2/2;
- pantalla web de lectura y selección: 1/1;
- builds API/web: correctos;
- smoke local con sesión y API interceptadas: desktop y 390 x 844, selección de especialidad y fallback correctos, sin overflow horizontal de página;
- sin migración, seed ni contacto con producción.
