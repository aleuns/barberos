# Plan de ejecución pendiente

Estado: **PROPUESTA VIGENTE**

Última actualización: 2026-07-25

Base confirmada: `main@946b6a4`

Línea activa: Línea 08, persistencia y aplicación idempotente de presets en validación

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

La rama histórica de PR #5 contiene commits posteriores al squash merge. No debe usarse como indicador del contenido actual de `main`.

## Diagrama de dependencias

```mermaid
flowchart TD
    A["A. Fundación de cuenta ✅"]
    B["Producción y smoke ✅"]
    C["B1. Resolver ProductProfile ✅"]
    D["B2. Resolver terminología y módulos"]
    E["B3. Diseñar presets versionados e idempotentes"]
    F["B4. Construir onboarding y cambio controlado de especialidad"]
    G["B5. Consumir el perfil en Home y Agenda"]
    H["C1. Slice mobile de Agenda y Detalle"]
    I["C2. QA Android de Home y flujos nuevos"]
    J["D. Infraestructura reproducible ✅"]
    K["Deploy, migración y TLS ✅"]
    L["E1. Definir permisos, privacidad y auditoría"]
    M["E2. Registro de atención y formularios"]

    A --> B
    A --> C
    C --> D
    C --> E
    D --> F
    E --> F
    F --> G --> H --> I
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
| B4 | Diseñar presets de servicios y duraciones versionados e idempotentes | COMPLETADA | PR #15, `2793d39` |
| B5 | Definir política de cambio de especialidad y efecto sobre datos ya creados | COMPLETADA | ADR-004 conserva datos y aplica presets de forma opt-in |
| B6 | Persistir procedencia y aplicar presets mediante confirmación explícita | VALIDACION | Línea 08; pruebas focales y migración desde cero correctas |
| B7 | Implementar onboarding que muestre y confirme la configuración antes de aplicarla | PROPUESTA | B6 integrado |
| B8 | Adaptar Home y Agenda como primeros consumidores reales | PROPUESTA | B2, B3 y contratos UI |

### C — Continuidad de experiencia

| ID | Tarea | Estado | Dependencia |
|---|---|---|---|
| C1 | QA de Home en Android real | BLOQUEADA | `adb devices -l` sin dispositivo conectado el 2026-07-24 |
| C2 | Slice pequeño de Agenda y Detalle con patrones compartidos | PROPUESTA | Fundamentos ya fusionados |
| C3 | Agregar ActionSheet o StickyActionBar sólo si el slice los exige | PROPUESTA | C2 |
| C4 | Revalidar 360, 390 y 430 px y estados de carga, vacío y error | PROPUESTA | C2 |

### D — Reproducibilidad de producción

| ID | Tarea | Estado | Dependencia |
|---|---|---|---|
| D1 | Recuperar y versionar Compose, Dockerfiles, `.dockerignore` y configuración permitida | COMPLETADA | PR #8, `d39c5f6` |
| D2 | Validar Nginx, cache y variables requeridas sin incorporar secretos | COMPLETADA | Compose, `nginx -t` y headers correctos |
| D3 | Reconstruir desde un clon limpio | COMPLETADA | Clon limpio de `d39c5f6`; builds y runtime correctos |
| D4 | Desplegar migración y ejecutar smoke | COMPLETADA | Producción `39010a2`; 14/14 y auth smoke correctos |
| D5 | Automatizar renovación TLS | COMPLETADA | Dos certificados webroot; dry-run correcto |

### E — Condiciones previas de TurnoConsulta

| ID | Tarea | Estado | Dependencia |
|---|---|---|---|
| E1 | Aceptar modelo de permisos, privacidad y auditoría | PROPUESTA | B1 |
| E2 | Diseñar registro de atención genérico | PROPUESTA | E1 |
| E3 | Diseñar formularios configurables sobre el sistema de diseño | PROPUESTA | E2 y C2 |
| E4 | Elegir una especialidad piloto con usuarios reales | PROPUESTA | E1 |

## Decisiones necesarias antes de B5

1. Si `primarySpecialtyId` podrá cambiarse después del onboarding y quién tendrá permiso.
2. Si cambiar la especialidad conserva, agrega o reemplaza presets existentes.
3. Cómo se versionan los presets para no duplicar servicios al reintentarlos.
4. Qué configuración se deriva del área y cuál de la especialidad.
5. Qué fallback ve una cuenta general sin especialidad.
6. Qué capacidades de TurnoConsulta quedan bloqueadas hasta contar con permisos y auditoría.

Estas decisiones requieren ADR sólo si cambian una decisión duradera de arquitectura o datos. La implementación no debe adelantarse mediante condicionales dispersos.

## Próximas tres acciones

1. Integrar la Línea 08 sin agregar onboarding.
2. Construir Agenda y Detalle en un PR visual separado.
3. Ejecutar QA Android sobre el emulador conectado y mantener el teléfono físico como único bloqueo de QA físico.
