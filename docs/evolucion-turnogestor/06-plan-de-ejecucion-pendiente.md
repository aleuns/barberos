# Plan de ejecución pendiente

Estado: **PROPUESTA VIGENTE**

Última actualización: 2026-08-22

Base confirmada: `main@beeb1d3` (2026-08-04)

Última línea completada: Línea 18, temas de marca verticales (confirmada en `main`)

Despliegue pendiente: producción sigue en `main@486fe14`, 50 commits por detrás, con las migraciones destructivas `20260803120000` y `20260803130000` sin aplicar.

## Objetivo

Ordenar el trabajo posterior a la fundación de dominios sin mezclar en un mismo PR configuración de cuenta, experiencia visual, infraestructura y capacidades específicas de TurnoConsulta.

Este documento define secuencia y dependencias. No afirma como implementadas las tareas propuestas.

## Estado de las líneas de PR

| Línea | Estado confirmado | Acción |
|---|---|---|
| PR #4 — reproducibilidad y runbooks | Fusionado en `main` como `b25722c` | Mantener la recuperación completa de infraestructura como carril separado |
| PR #5 — UI foundation y Home | Fusionado en `main` como `e4df4c3` | Conservar QA Android como riesgo residual; no reabrir el PR |
| PR #6 — especialidad principal de cuenta | Fusionado en `main` como `fe2c6ff` | Aplicar migración y smoke en el entorno de destino |
| PR #7 — resolver de perfil | Fusionado en `main` como `4e0d8aa` | Continuar terminología y módulos en una línea posterior |
| PR #8 — infraestructura productiva reproducible | Fusionado en `main` como `d39c5f6` | Línea completada en producción |
| PR #10 — migraciones dentro de la imagen API | Fusionado en `main` como `b29504c` | Gate permanente de 57/57 migraciones |
| PR #11 y #12 — renovación TLS webroot | Fusionados en `main` hasta `39010a2` | Renovación automática validada |
| PR #14 — terminología y módulos | Fusionado como `fc57e3d` | Mantener permisos como autorización final |
| PR #15 — catálogo versionado de presets | Fusionado como `2793d39` | Catálogo compartido completado |
| PR #17 — procedencia y aplicación de presets | Fusionado en `main@33238cd` | Migración aplicada en producción; onboarding separado |
| PR #18 — Agenda y Detalle mobile | Fusionado como `cb48755` | Mantener QA Android físico como bloqueo residual |
| PR #20 — reconciliación del baseline | Fusionado como `70b7f5b` | Desplegado en producción como parte de `main@486fe14` |
| PR #23 — alta y reprogramación mobile | Fusionado como `3200ff7` | Continuar Clientes en una línea separada; mantener QA físico como bloqueo residual |

La rama histórica de PR #5 contiene commits posteriores al squash merge. No debe usarse como indicador del contenido actual de `main`.

## Diagrama de dependencias

```mermaid
flowchart TD
    A["A. Fundación de cuenta ✅"]
    B["Producción y smoke ✅"]
    C["B1. Resolver ProductProfile ✅"]
    D["B2. Resolver terminología y módulos ✅"]
    E["B3. Diseñar y aplicar presets idempotentes ✅"]
    F["B4. Construir onboarding y cambio controlado de especialidad"]
    G["B5. Consumir el perfil en Home y Agenda"]
    H["C1. Slice mobile de Agenda y Detalle ✅"]
    I["C2. QA Android emulado ✅ / físico bloqueado"]
    N["C3. Alta y reprogramación guiada ✅"]
    O["C4. Clientes mobile"]
    J["D. Infraestructura reproducible ✅"]
    K["Deploy, migraciones 59/59 y TLS ✅"]
    L["E1. Definir permisos, privacidad y auditoría"]
    M["E2. Registro de atención y formularios"]

    A --> B
    A --> C
    C --> D
    C --> E
    D --> F
    E --> F
    D --> G
    E --> G
    G --> H --> N --> O
    H --> I
    J --> K
    C --> L --> M
```

Los carriles C, D y E pueden avanzar en paralelo después de integrar PR #6, pero no deben compartir PR salvo que exista una dependencia técnica directa.

## Backlog secuenciado

### A — Cerrar la fundación de configuración de cuenta

| ID | Tarea | Estado | Evidencia de salida |
|---|---|---|---|
| A1 | Revisión final e integración de PR #6 | COMPLETADA | Squash merge `fe2c6ff` |
| A2 | Aplicar la migración aditiva en el entorno de destino | COMPLETADA | `20260718180000_link_account_primary_specialty` aplicada |
| A3 | Smoke de registro, login y `/auth/me` | COMPLETADA | Perfil `psicologia` estable y tenant temporal eliminado |

### B — Convertir la especialidad en configuración útil

| ID | Tarea | Estado | Dependencia |
|---|---|---|---|
| B1 | Adoptar el contrato compartido `ResolvedProductProfile` como fuente única y extraer un único resolver | COMPLETADA | Squash merge `4e0d8aa` |
| B2 | Definir terminología visible por perfil, con fallback general | COMPLETADA | PR #14, `fc57e3d` |
| B3 | Definir módulos y acciones rápidas habilitadas por perfil sin reemplazar permisos | COMPLETADA | PR #14 y ADR-003 |
| B4 | Diseñar presets de servicios y duraciones aditivos e idempotentes | COMPLETADA | PR #15, `2793d39`; catálogo TurnoSalón en `a82cbbd` |
| B5 | Definir política de cambio de especialidad y efecto sobre datos ya creados | COMPLETADA | ADR-004 conserva datos y aplica presets de forma opt-in |
| B6 | Persistir procedencia y aplicar presets mediante confirmación explícita | COMPLETADA | PR #17, `main@33238cd` |
| B7 | Implementar onboarding que muestre y confirme la configuración antes de aplicarla | COMPLETADA | Tanda 3B integrada en `a82cbbd` |
| B8 | Adaptar Home y Agenda como primeros consumidores reales | COMPLETADA | PR #18; `main@cb48755` |
| B9 | Observar presets vigentes desde Superadmin | COMPLETADA | Tanda 3C sólo lectura confirmada en `main@31b0569`, sin migración |
| B10 | Editar presets desde Superadmin con persistencia global | BLOQUEADA | Requiere modelo y migración explícitamente autorizados |

### C — Continuidad de experiencia

| ID | Tarea | Estado | Dependencia |
|---|---|---|---|
| C1 | QA Android físico de Home, Agenda y Detalle | BLOQUEADA | Sólo `emulator-5554`; falta serial de teléfono real |
| C2 | Slice pequeño de Agenda y Detalle con patrones compartidos | COMPLETADA | PR #18; Agenda, tarjeta y Detalle implementados |
| C3 | Agregar ActionSheet o StickyActionBar sólo si el slice los exige | COMPLETADA | BottomSheet y barra fija consumidos por Detalle |
| C4 | Revalidar 360, 390 y 430 px y estados de carga, vacío y error | COMPLETADA | Android emulado, pocos/muchos, vacío, error, tres temas y roles |
| C5 | Alta y reprogramación guiada con disponibilidad real | COMPLETADA | PR #23; squash merge `3200ff7`, QA Android emulado completo |
| C6 | Clientes mobile: lista, búsqueda, detalle y edición progresiva | COMPLETADA | Confirmada en `main@34d9c60`; queda QA en teléfono físico |
| C7 | Historial operativo y acciones contextuales de Cliente | PROPUESTA | C6 integrado |
| C8 | Rediseñar Venta rápida como ticket mobile con selectores bajo demanda | COMPLETADA | Confirmada en `main@dda6b4a`; falta recorrido autenticado en teléfono físico |
| C9 | Agregar rail reutilizable de fechas y conteos a Agenda mobile | COMPLETADA | Confirmada en `main@dda6b4a` |

### D — Reproducibilidad de producción

| ID | Tarea | Estado | Dependencia |
|---|---|---|---|
| D1 | Recuperar y versionar Compose, Dockerfiles, `.dockerignore` y configuración permitida | COMPLETADA | PR #8, `d39c5f6` |
| D2 | Validar Nginx, cache y variables requeridas sin incorporar secretos | COMPLETADA | Compose, `nginx -t` y headers correctos |
| D3 | Reconstruir desde un clon limpio | COMPLETADA | Clon limpio de `d39c5f6`; builds y runtime correctos |
| D4 | Desplegar migraciones y ejecutar smoke | COMPLETADA | Producción `486fe14`; 59/59, API healthy y smoke 14/14 |
| D5 | Automatizar renovación TLS | COMPLETADA | Dos certificados webroot; dry-run correcto |
| D6 | Corregir el baseline histórico de migraciones | COMPLETADA | PR #20; desplegado en `486fe14`; sólo persiste una tabla histórica de backup fuera del modelo |

### E — Condiciones previas de TurnoConsulta

| ID | Tarea | Estado | Dependencia |
|---|---|---|---|
| E1 | Aceptar modelo de permisos, privacidad y auditoría | PROPUESTA | B1 |
| E2 | Diseñar registro de atención genérico | PROPUESTA | E1 |
| E3 | Diseñar formularios configurables sobre el sistema de diseño | PROPUESTA | E2 y C2 |
| E4 | Elegir una especialidad piloto con usuarios reales | PROPUESTA | E1 |

## Decisiones resueltas y pendientes

ADR-004 resuelve que los presets son ayudas iniciales opt-in, aditivas e idempotentes, con un único preset vigente por especialidad. El campo técnico `version` se conserva estable por compatibilidad, sin upgrades ni actualización automática de cuentas existentes. ADR-005 resuelve entrada directa, contexto en encabezado y navegación inferior mobile.

Continúa pendiente definir quién puede cambiar `primarySpecialtyId` y las capacidades de TurnoConsulta bloqueadas hasta contar con permisos y auditoría. El onboarding de presets está integrado en `main@a82cbbd`.

Tanda 3C confirma que las definiciones de presets continúan en código y que las tablas `ServicePresetApplication*` sólo auditan aplicaciones. La vista Superadmin puede ser sólo lectura sin migración; agregar, editar o eliminar definiciones desde UI requiere persistencia global nueva y queda separado para una eventual Tanda 3D.

Estas decisiones requieren ADR sólo si cambian una decisión duradera de arquitectura o datos. La implementación no debe adelantarse mediante condicionales dispersos.

## Próximas tres acciones

1. Decidir y ejecutar el despliegue de los 50 commits pendientes y las dos migraciones destructivas, con backup y ventana (riesgo P0).
2. Completar el QA en teléfono físico de Clientes, Venta rápida y Home/Resumen mobile.
3. Resolver la decisión de canal Meta/WAHA según [Línea 19](./lineas-de-trabajo/19-canal-whatsapp-y-provider.md); no implementar cambios de canal antes de esa decisión.
