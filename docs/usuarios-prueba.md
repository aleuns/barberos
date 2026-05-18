# Usuarios de prueba

Este documento describe los usuarios creados por el seed de desarrollo en `apps/api/prisma/seed.ts`.

## Como generarlos

Ejecutar:

```bash
npm run seed
```

El seed es idempotente para este set de datos: primero elimina usuarios y cuentas previas con prefijo `seed.` y `seed-`, y luego vuelve a crearlos.

## Acceso rapido desde web

La app expone una pantalla alternativa de login en `/smoke-login` solo en desarrollo.

- En entorno local, desde `/login` hay un enlace directo llamado `Smoke Login`.
- Esa pantalla permite entrar con un click a cada usuario seed sin tipear email ni contraseña.

## Clave comun

Todos los usuarios seed usan la misma clave:

```text
SeedBarber2026!
```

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

- `OWNER`: `seed.initial.owner@barbermanager.test`
- `ADMIN`: `seed.initial.admin@barbermanager.test`
- `BARBERO`: `seed.initial.barbero@barbermanager.test`
- `CAJERO`: `seed.initial.cajero@barbermanager.test`
- `LECTOR`: `seed.initial.lector@barbermanager.test`

### `seed-professional-active`

- `OWNER`: `seed.professional.active.owner@barbermanager.test`
- `ADMIN`: `seed.professional.active.admin@barbermanager.test`
- `BARBERO`: `seed.professional.active.barbero@barbermanager.test`
- `CAJERO`: `seed.professional.active.cajero@barbermanager.test`
- `LECTOR`: `seed.professional.active.lector@barbermanager.test`

### `seed-multi-active`

- `OWNER`: `seed.multi.active.owner@barbermanager.test`
- `ADMIN`: `seed.multi.active.admin@barbermanager.test`
- `BARBERO`: `seed.multi.active.barbero@barbermanager.test`
- `CAJERO`: `seed.multi.active.cajero@barbermanager.test`
- `LECTOR`: `seed.multi.active.lector@barbermanager.test`

### `seed-multi-pending-payment`

- `OWNER`: `seed.multi.pending.owner@barbermanager.test`
- `BARBERO`: `seed.multi.pending.barbero@barbermanager.test`

### `seed-professional-grace-period`

- `OWNER`: `seed.professional.grace.owner@barbermanager.test`
- `BARBERO`: `seed.professional.grace.barbero@barbermanager.test`

### `seed-professional-past-due`

- `OWNER`: `seed.professional.pastdue.owner@barbermanager.test`
- `BARBERO`: `seed.professional.pastdue.barbero@barbermanager.test`

### `seed-professional-payment-failed`

- `OWNER`: `seed.professional.failed.owner@barbermanager.test`
- `BARBERO`: `seed.professional.failed.barbero@barbermanager.test`

### `seed-professional-suspended`

- `OWNER`: `seed.professional.suspended.owner@barbermanager.test`
- `BARBERO`: `seed.professional.suspended.barbero@barbermanager.test`

### `seed-professional-cancelled`

- `OWNER`: `seed.professional.cancelled.owner@barbermanager.test`
- `BARBERO`: `seed.professional.cancelled.barbero@barbermanager.test`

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