# Usuarios de prueba

Este documento describe los usuarios creados por los seeds explícitos de demo y desarrollo.

## Como generarlos

Ejecutar:

```bash
DEMO_PASSWORD='DemoSegura123!Aa' npm run seed:demo -w @barberos/api
```

El seed es idempotente para este set de datos y usa tracking por `SeedBatch` y `SeedBatchEntity`. No elimina por prefijos como `seed.` o `seed-`.

## Acceso rapido desde web

La app expone una pantalla alternativa de login en `/smoke-login` solo en desarrollo.

- En entorno local, desde `/login` hay un enlace directo llamado `Smoke Login`.
- Esa pantalla permite entrar con un click a cada usuario seed sin tipear email ni contraseña.

## Clave comun

Todos los usuarios seed usan la clave definida por ambiente al ejecutar el script:

- `DEMO_PASSWORD` para `seed:demo`
- `DEV_PASSWORD` o `DEMO_PASSWORD` para `seed:dev`

La contraseña debe cumplir la política mínima de seguridad.

## Cuentas incluidas

| Cuenta | Plan | Estado suscripcion | Acceso esperado |
| --- | --- | --- | --- |
| `seed-initial-trial` | `INITIAL` | `TRIAL` | entra a `/app` |
| `seed-professional-active` | `PROFESSIONAL` | `ACTIVE` | entra a `/app` |
| `seed-multi-active` | `MULTI_BRANCH` | `ACTIVE` | entra a `/app` |
| `seed-multi-pending-payment` | `MULTI_BRANCH` | `PENDING_PAYMENT` | redirige a `/payment/pending` |
| `seed-professional-grace-period` | `PROFESSIONAL` | `GRACE_PERIOD` | entra a `/app` |
| `seed-professional-past-due` | `PROFESSIONAL` | `PAST_DUE` | redirige a `/payment/pending` |
| `seed-professional-payment-failed` | `PROFESSIONAL` | `PAYMENT_FAILED` | redirige a `/payment/pending` |
| `seed-professional-suspended` | `PROFESSIONAL` | `SUSPENDED` | redirige a `/payment/suspended` |
| `seed-professional-cancelled` | `PROFESSIONAL` | `CANCELLED` | redirige a `/payment/cancelled` |

## Usuarios por cuenta

### `seed-initial-trial`

- `OWNER`: `seed.initial.owner@barberos.fashion`
- `ADMIN`: `seed.initial.admin@barberos.fashion`
- `BARBERO`: `seed.initial.barbero@barberos.fashion`
- `CAJERO`: `seed.initial.cajero@barberos.fashion`
- `STOCK`: `seed.initial.stock@barberos.fashion`

### `seed-professional-active`

- `OWNER`: `seed.professional.active.owner@barberos.fashion`
- `ADMIN`: `seed.professional.active.admin@barberos.fashion`
- `BARBERO`: `seed.professional.active.barbero@barberos.fashion`
- `CAJERO`: `seed.professional.active.cajero@barberos.fashion`
- `STOCK`: `seed.professional.active.stock@barberos.fashion`

### `seed-multi-active`

- `OWNER`: `seed.multi.active.owner@barberos.fashion`
- `ADMIN`: `seed.multi.active.admin@barberos.fashion`
- `BARBERO`: `seed.multi.active.barbero@barberos.fashion`
- `CAJERO`: `seed.multi.active.cajero@barberos.fashion`
- `STOCK`: `seed.multi.active.stock@barberos.fashion`

Caso recomendado para probar la bandeja de solicitudes públicas y las notificaciones in-app:

- cuenta: `Atlas Barber Club`
- owner: `seed.multi.active.owner@barberos.fashion`
- si el dataset fue generado con `seed:demo`, usa la `DEMO_PASSWORD` vigente al momento de sembrar
- si el dataset fue generado con `seed:dev`, usa `DEV_PASSWORD` o el fallback `DEMO_PASSWORD` de esa ejecución

En desarrollo local, si necesitás reestablecer manualmente la clave del owner para pruebas rápidas, podés actualizar el hash en PostgreSQL con una contraseña temporal fuerte y volver a entrar por la web.

### `seed-multi-pending-payment`

- `OWNER`: `seed.multi.pending.owner@barberos.fashion`
- `BARBERO`: `seed.multi.pending.barbero@barberos.fashion`

### `seed-professional-grace-period`

- `OWNER`: `seed.professional.grace.owner@barberos.fashion`
- `BARBERO`: `seed.professional.grace.barbero@barberos.fashion`

### `seed-professional-past-due`

- `OWNER`: `seed.professional.pastdue.owner@barberos.fashion`
- `BARBERO`: `seed.professional.pastdue.barbero@barberos.fashion`

### `seed-professional-payment-failed`

- `OWNER`: `seed.professional.failed.owner@barberos.fashion`
- `BARBERO`: `seed.professional.failed.barbero@barberos.fashion`

### `seed-professional-suspended`

- `OWNER`: `seed.professional.suspended.owner@barberos.fashion`
- `BARBERO`: `seed.professional.suspended.barbero@barberos.fashion`

### `seed-professional-cancelled`

- `OWNER`: `seed.professional.cancelled.owner@barberos.fashion`
- `BARBERO`: `seed.professional.cancelled.barbero@barberos.fashion`

## Verificacion sobre fecha de abono

Ahora el modelo de suscripcion ya incluye fechas para automatizar exigencia de pago:

- `nextBillingAt`
- `gracePeriodEndsAt`

Lo que si existe es:

- `Cuenta.plan`
- `AccountSubscription.status`
- `AccountSubscription.provider`
- `AccountSubscription.activatedAt`
- `AccountSubscription.nextBillingAt`
- `AccountSubscription.gracePeriodEndsAt`
- referencias del proveedor (`providerReferenceId`, `providerPaymentId`, `lastProviderStatus`, `checkoutUrl`)

En la practica, el acceso ya no depende solo del `status` persistido.

- Si una suscripcion `ACTIVE` o `GRACE_PERIOD` todavia no llego a `nextBillingAt`, entra a `/app`.
- Si pasó `nextBillingAt` pero no pasó `gracePeriodEndsAt`, se expone como `GRACE_PERIOD` y sigue entrando a `/app`.
- Si ya pasaron `nextBillingAt` y `gracePeriodEndsAt`, se expone como `PAST_DUE` y redirige a `/payment/pending`.

Las activaciones de cobro exitoso vuelven a calcular ambas fechas para el siguiente ciclo.

Sigue faltando, si queres ir un paso mas alla, persistir tambien algo como `lastPaidAt` o un historial de periodos cobrados para auditoria fina.