# Línea 10 — Reconciliación del baseline de migraciones

Estado: **VALIDACION**

Rama: `agent/reconcile-migration-baseline`

Base: `main@bb73e00`

PR: pendiente de publicación

Última actualización: 2026-07-25

## Objetivo

Hacer que una base PostgreSQL vacía reconstruida únicamente con `prisma migrate deploy` coincida exactamente con `schema.prisma`, sin editar migraciones ya publicadas y sin fallar en instalaciones que recibieron parte del esquema mediante `prisma db push`.

## Hallazgo confirmado

Las 58 migraciones anteriores quedaban marcadas como aplicadas, pero `migrate diff` mostraba drift:

- enums y estados de pausa, Rebill y eliminación de cuenta;
- campos de suscripción, cuenta, usuario, profesional y prospecto;
- tabla auditable `SubscriptionEvent`;
- foreign keys e índices;
- defaults de `updatedAt`;
- nombres de índices truncados de forma distinta a Prisma.

El conteo “58/58” demostraba historial aplicado, no equivalencia con el schema.

## Implementación

La migración `20260725180000_reconcile_historical_schema_baseline`:

- agrega únicamente objetos faltantes;
- usa `IF NOT EXISTS` o bloques de catálogo para tolerar objetos existentes;
- conserva filas existentes;
- elimina un índice redundante que ya no forma parte del schema;
- normaliza defaults e índices;
- restaura foreign keys del modelo actual;
- deja `migrate diff` vacío.

No se reescriben checksums ni archivos históricos.

El soporte compartido de seeds llama `ensurePlanCatalogSeeded()` antes de crear cuentas. Esto respeta `Cuenta.plan → PlanCatalog.code` en una reconstrucción vacía y beneficia tanto `seed:dev` como `seed:demo`.

## Validación ejecutada

### Reconstrucción vacía

- PostgreSQL temporal creada desde cero;
- 59/59 migraciones aplicadas;
- `prisma migrate diff --exit-code`: sin diferencias;
- `seed:dev`: 9/9 escenarios;
- `seed:demo`: 9/9 escenarios;
- `migrate status`: actualizado.

### Esquema previamente alineado

- schema creado con `prisma db push` sólo en una base QA vacía;
- seed completo antes de aplicar la reconciliación;
- 58 migraciones anteriores marcadas como baseline de la prueba;
- migración de reconciliación aplicada sin colisiones;
- conteos preservados: 9 cuentas, 27 usuarios y 37 turnos;
- `prisma migrate diff --exit-code`: sin diferencias.

## Despliegue seguro

En producción:

1. fusionar esta línea;
2. ejecutar el preflight y backup del runbook;
3. construir la imagen y comprobar 59 migraciones en Git y en la imagen;
4. ejecutar únicamente `prisma migrate deploy`;
5. comprobar `migrate status`, health y smoke público;
6. no ejecutar `db push`, seed ni reset.

La migración de presets `20260725120000_add_service_preset_provenance` y esta reconciliación viajarán juntas si producción todavía está en 57 migraciones.

## Fuera de alcance

- cambiar datos comerciales o precios;
- ejecutar seeds en producción;
- modificar el modelo Prisma;
- activar Rebill o pagos;
- desplegar antes de integrar y verificar esta línea;
- resolver vulnerabilidades de dependencias.

## Pendiente

- revisión e integración del PR;
- despliegue productivo con backup y smoke;
- actualizar el checkpoint con el SHA real de integración y despliegue.

## Validación de código

- `npm run prisma:generate`: correcto;
- build de `@barberos/shared`: correcto;
- build de `@barberos/api`: correcto;
- prueba focal de `plan-catalog.service`: 2/2;
- `npm run build`: correcto para UI foundation, shared, API, web y landing;
- único aviso no bloqueante: el bundle principal de web continúa por encima de 500 kB.
