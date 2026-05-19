# Política de seeds

## Producción

El único seed permitido en producción es:

```bash
npm run seed:superadmin
```

Debe ejecutarse con flags explícitos:

```bash
SUPERADMIN_EMAIL=admin@barberos.fashion \
SUPERADMIN_PASSWORD='CAMBIAR_PASSWORD_SEGURA' \
SUPERADMIN_NAME='Administrador Sistema' \
ALLOW_PRODUCTION_SUPERADMIN_SEED=true \
BACKUP_CONFIRMED=true \
npm run seed:superadmin
```

Este script es idempotente y no destructivo.

## Prohibido en producción

No ejecutar:

```bash
npm run seed
npm run seed:demo
npm run seed:dev
npx prisma migrate reset
```

## Desarrollo

Para cargar fixtures descartables de desarrollo:

```bash
npm run seed:dev
```

- `seed:dev` sólo corre en `development`.
- Puede limpiar batches previos sólo si fueron creados y marcados explícitamente como `DEV` mediante `SeedBatch`.
- No usa prefijos como `seed.`, `Seed` o `seed-` para borrar datos.

## Demo / staging

Para datos demo controlados:

```bash
ALLOW_STAGING_DEMO_SEED=true npm run seed:demo
```

En producción sólo se habilita de forma excepcional:

```bash
ALLOW_PRODUCTION_DEMO_SEED=true \
BACKUP_CONFIRMED=true \
I_UNDERSTAND_THIS_CAN_CREATE_DEMO_DATA=true \
npm run seed:demo
```

- `seed:demo` no borra datos reales en producción.
- Si necesita limpiar batches anteriores, lo hace únicamente por `SeedBatch`, nunca por nombres, emails o slugs.

## Bootstrap del superadmin

`seed:superadmin` asegura el usuario global:

- email: `admin@barberos.fashion`
- `platformRole: SUPERADMIN`
- activo: `true`

Comportamiento:

- si no existe, lo crea;
- si existe, asegura `SUPERADMIN` y `activo=true`;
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