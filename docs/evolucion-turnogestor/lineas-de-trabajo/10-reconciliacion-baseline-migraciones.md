# Línea 10 — Reconciliación del baseline de migraciones

Estado: **COMPLETADA**

Rama: `agent/reconcile-migration-baseline`

Base: `main@bb73e00`

PR: #20

Integración: squash merge `70b7f5b`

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

Ejecutado en producción el 2026-07-25:

1. preflight correcto sobre `main@486fe14`, sin cambios tracked;
2. backup manual validado: 569587 bytes, gzip y SHA-256 correctos;
3. 59 migraciones comprobadas tanto en Git como en la imagen API;
4. presets y reconciliación aplicados únicamente con `prisma migrate deploy`;
5. `migrate status`: 59/59, sin migraciones fallidas;
6. conteos preservados: 6 cuentas, 9 usuarios y 5 turnos;
7. tablas de aplicación e ítems de presets presentes;
8. API healthy, tres `nginx -t` correctos y smoke público 14/14;
9. certificados válidos hasta 2026-10-22 y timer de Certbot activo.

No se ejecutaron `db push`, seed ni reset.

El diff productivo sólo informa la tabla histórica `_backup_WhatsAppChannel_20260702`, ajena al modelo Prisma. Se preservó porque eliminarla sería destructivo y no forma parte de esta línea. No aparecen diferencias funcionales de tablas, columnas, índices o constraints.

## Fuera de alcance

- cambiar datos comerciales o precios;
- ejecutar seeds en producción;
- modificar el modelo Prisma;
- activar Rebill o pagos;
- desplegar antes de integrar y verificar esta línea;
- resolver vulnerabilidades de dependencias.

## Pendiente

- decidir en una operación separada y explícita la retención o eliminación de la tabla histórica de backup;
- mantener la deuda de dependencias y deprecaciones de Nginx fuera de esta línea.

## Validación de código

- `npm run prisma:generate`: correcto;
- build de `@barberos/shared`: correcto;
- build de `@barberos/api`: correcto;
- prueba focal de `plan-catalog.service`: 2/2;
- `npm run build`: correcto para UI foundation, shared, API, web y landing;
- único aviso no bloqueante: el bundle principal de web continúa por encima de 500 kB.
