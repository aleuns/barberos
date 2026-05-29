# Commercial Foundation Phase 1

Este documento deja asentado el estado de cierre del foundation comercial implementado en esta etapa. El objetivo es dejar trazabilidad funcional, operativa y de despliegue sin agregar nuevas features ni cambiar superficies de producto.

## Alcance cerrado

- Trial base de 60 dias para cuentas nuevas.
- Beneficio del invitado separado como `FREE_DAYS`.
- Recompensas del referente separadas en ledger y politicas de reward.
- Grants manuales para cuentas sin cobro inmediato.
- Foundation de add-ons lista a nivel de modelo, sin tocar todavia el cobro de add-ons.
- Reconciliacion Rebill con aislamiento por `accountId` o `accountIds` para tests y ejecuciones acotadas.
- Runner oficial de tests API en modo serial por defecto debido a DB de test compartida.

## Trial y referido

Reglas vigentes:

- El trial base de onboarding es de 60 dias.
- `ReferralCode` conserva exclusivamente el beneficio del invitado.
- `ReferralCode.promotionType` queda en `FREE_DAYS`.
- `ReferralCode.freeDays` expresa los dias extra para la cuenta invitada.
- El invitado no comparte el mismo campo de recompensa con el referente.

Consecuencia funcional:

- La cuenta invitada recibe extension de trial solo por `FREE_DAYS`.
- La cuenta referente no recibe dias gratis en el mismo campo; recibe recompensas separadas por ledger.

## Reward ledger del referente

Foundation implementado:

- `ReferralPointLedger` se conserva y se extiende; no se rompe el historial existente.
- El ledger ahora soporta `event`, `reason`, `status`, `metadataJson`, `confirmedAt`, `settledAt` y `updatedAt`.
- `ReferralRewardPolicy` define reglas de recompensa por evento y tipo de referente.
- `ReferralCode.referrerType` distingue referentes de cuenta y futuros referentes externos.

Politicas base registradas:

- `ACCOUNT_CREATED` => `+10` puntos para `ACCOUNT`.
- `FIRST_PAYMENT_APPROVED` => `+100` puntos para `ACCOUNT`.
- `SECOND_PAYMENT_APPROVED` => `+50` puntos para `ACCOUNT`, inicializado en pausa.

Estado funcional:

- El alta de una cuenta referida emite la recompensa del referente por `ACCOUNT_CREATED`.
- La primera aprobacion de pago sigue acreditando por `FIRST_PAYMENT_APPROVED`.
- El ledger permite conciliacion manual y ajustes manuales sin mezclar beneficio del invitado con recompensa del referente.

## Manual grants

Se mantiene el flujo operativo para grants manuales sin relajar seguridad:

- Superadmin puede activar manualmente cuentas previstas para acceso sin cobro inmediato.
- La activacion manual no elimina controles de autenticacion ni 2FA de Superadmin.
- Cuando corresponde, la conversion manual aprobada dispara la recompensa del referente una sola vez.

## Add-ons foundation

Se dejo lista la base de datos para add-ons, sin habilitar cobro nuevo ni menus nuevos:

- Enum `AccountAddonCode`.
- Enum `AccountAddonStatus`.
- Tabla `AccountAddonSubscription`.

Restriccion vigente:

- Esta fase no toca cobro de add-ons.
- Esta fase no agrega UX ni menu comercial para add-ons.

## Migraciones versionadas

Las migraciones Prisma versionadas existentes para este cierre son:

- `apps/api/prisma/migrations/20260529113000_commercial_model_foundation/migration.sql`
- `apps/api/prisma/migrations/20260529193000_add_referral_reward_policy_foundation/migration.sql`

Cobertura de schema:

- Foundation comercial base: `FREE_DAYS` y add-ons.
- Foundation de reward policy y ledger del referente.

## Produccion

Regla operativa:

- Produccion no debe aplicar estos cambios con `prisma db push`.
- Produccion debe aplicar migraciones versionadas con `prisma migrate deploy`.

Secuencia esperada:

1. build de imagen o artefactos
2. `npx prisma migrate deploy --schema apps/api/prisma/schema.prisma`
3. deploy de servicios

## Rebill y aislamiento de tests

Problema resuelto:

- Algunas suites API comparten una misma DB de test y mutan configuracion global como `rebill.plan.*`.
- La concurrencia por archivo podia producir interferencia entre suites aun con tests aislados verdes.

Medidas aplicadas:

- `reconcilePendingRebillSubscriptions()` admite ejecucion aislada por `accountId` o `accountIds`.
- Los tests de reconciliacion Rebill dejaron de depender del pool global de candidatos con `limit`.
- `apps/api/src/scripts/run-api-tests.ts` corre con `--test-concurrency=1` por defecto.

Override soportado:

- `API_TEST_CONCURRENCY` permite forzar otra concurrencia de manera explicita.
- Debe usarse solo si la estrategia de aislamiento de DB y settings compartidos lo soporta.

Ejemplo:

```bash
API_TEST_CONCURRENCY=2 npm run test -w @barberos/api -- src/modules/payments.rebill-subscriptions.test.ts
```

## Validacion de cierre

Checklist esperado para dejar este foundation listo para commit:

- build `@barberos/shared` verde
- build `@barberos/api` verde
- build `@barberos/web` verde
- `payments.recurring` verde
- `payments.rebill-subscriptions` verde
- corrida combinada oficial del foundation verde dos veces

## Limites de esta fase

- No se agregan nuevas features.
- No se toca el cobro de add-ons.
- No se crean menus nuevos.
- No se relaja seguridad real para que pasen tests.