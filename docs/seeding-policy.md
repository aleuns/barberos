# Política de seeds

## Producción

El único seed permitido en producción es:

```bash
npm run seed:superadmin
```

Debe ejecutarse con flags explícitos:

```bash
ADMIN_EMAIL=admin@barberos.fashion \
ADMIN_PASSWORD='CAMBIAR_PASSWORD_SEGURA' \
SUPERADMIN_NAME='Administrador Sistema' \
ALLOW_PRODUCTION_SUPERADMIN_SEED=true \
npm run seed:superadmin
```

Este script es idempotente y no destructivo.

Alias admitidos:

- email: `ADMIN_EMAIL` o `SUPERADMIN_EMAIL`
- password: `ADMIN_PASSWORD` o `SUPERADMIN_PASSWORD`

## Prohibido en producción

No ejecutar:

```bash
npm run seed
npm run seed:demo
npm run seed:dev
npx prisma migrate reset
npx prisma db push --force-reset
docker compose down -v
```

Tampoco usar `DROP`, `TRUNCATE` o `DELETE` amplios sobre datos operativos para “limpiar” entornos reales.

## Desarrollo

Para cargar fixtures descartables de desarrollo:

```bash
DEV_PASSWORD='DEV_SEGURA_123!Aa' npm run seed:dev
```

- `seed:dev` se bloquea en `production`.
- No usa prefijos como `seed.`, `Seed` o `seed-` para borrar datos.
- No imprime passwords ni credenciales demo/dev en logs.

## Demo / staging

Para datos demo controlados:

```bash
ALLOW_STAGING_DEMO_SEED=true DEMO_PASSWORD='DemoSegura123!Aa' npm run seed:demo
```

Recuperación local rápida del dataset demo:

```bash
DEMO_PASSWORD='DemoSegura123!Aa' npm run seed:demo -w @barberos/api
```

Este es el comando recomendado para reconstruir el entorno demo local después de limpiar datos seed o romper el dataset en desarrollo.

En producción sólo se habilita de forma excepcional:

```bash
ALLOW_PRODUCTION_DEMO_SEED=true \
BACKUP_CONFIRMED=true \
DEMO_PASSWORD='DemoSegura123!Aa' \
npm run seed:demo
```

- `seed:demo` no borra datos reales en producción.
- `seed:demo` es idempotente y vuelve a sincronizar los escenarios demo por claves estables.
- Nunca borra por nombres, emails, slugs o prefijos como `Demo`, `Seed`, `seed.` o `seed-`.
- No imprime passwords ni credenciales demo en logs.

## Bootstrap del superadmin

`seed:superadmin` asegura el usuario global:

- email: `admin@barberos.fashion`
- `platformRole: SUPERADMIN`
- activo: `true`

Comportamiento:

- si no existe, lo crea;
- si existe, asegura `SUPERADMIN` y `activo=true`;
- usa `upsert` por email;
- sólo resetea password con `SUPERADMIN_RESET_PASSWORD=true`.

## Password del superadmin

La contraseña debe cumplir como mínimo:

- 12 caracteres
- una mayúscula
- una minúscula
- un número
- un símbolo

## Datos demo y tracking explícito

Los datos demo/dev no se identifican por prefijos como:

- `seed.`
- `Seed `
- `seed-`
- `Demo`

En cambio, cada ejecución de seed crea un `SeedBatch` y registra las entidades creadas en `SeedBatchEntity`. Cualquier limpieza posterior sólo puede actuar sobre esos ids explícitamente marcados.

## Auditoría

Los scripts registran eventos técnicos cuando es posible, por ejemplo:

- `SUPERADMIN_BOOTSTRAP_CREATED`
- `SUPERADMIN_BOOTSTRAP_UPDATED`
- `SUPERADMIN_BOOTSTRAP_PASSWORD_RESET`
- `SEED_DEMO_STARTED`
- `SEED_DEMO_COMPLETED`
- `SEED_DEV_STARTED`
- `SEED_DEV_COMPLETED`

Nunca se audita la contraseña en texto plano.

Tampoco se imprimen passwords o credenciales demo/dev en logs de consola.

## Prueba manual del acceso Superadmin

1. Ejecutar `npm run seed:superadmin` con las variables requeridas.
2. Iniciar sesión con `admin@barberos.fashion`.
3. Verificar que la sesión devuelve `platformRole === 'SUPERADMIN'`.
4. Abrir `Superadmin > Sistema` en la web.
5. Confirmar acceso a:
   - `/app/sistema/estado`
   - `/app/sistema/backups`
   - `/app/sistema/alertas`
   - `/app/sistema/auditoria`

## Comandos seguros resumidos

Producción:

```bash
NODE_ENV=production ADMIN_EMAIL=admin@barberos.fashion ADMIN_PASSWORD='CAMBIAR_PASSWORD_SEGURA' ALLOW_PRODUCTION_SUPERADMIN_SEED=true npm run seed:superadmin -w @barberos/api
```

Demo en producción, solo excepcional:

```bash
NODE_ENV=production ALLOW_PRODUCTION_DEMO_SEED=true BACKUP_CONFIRMED=true DEMO_PASSWORD='DemoSegura123!Aa' npm run seed:demo -w @barberos/api
```

## Limpieza única del dominio seed legacy

Si ya corriste seeds viejos con `@barbermanager.test` y luego migraste a `@barberos.fashion`, podés eliminar por única vez esos usuarios legacy y toda la historia trackeada de sus batches `DEMO/DEV` con:

```bash
CONFIRM_LEGACY_SEED_CLEANUP=DELETE_LEGACY_SEED_DOMAIN npm run seed:cleanup-legacy-domain -w @barberos/api
```

El comando:

- solo apunta a usuarios `@barbermanager.test`
- solo elimina batches `DEMO/DEV` trackeados que contienen esos usuarios
- borra también sus `TechnicalAuditLog` asociados por `actorUserId`
- aborta si quedan usuarios legacy fuera de esos batches para evitar una limpieza ciega