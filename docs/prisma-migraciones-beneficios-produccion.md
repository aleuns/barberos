# Correccion de orden de migraciones Prisma para produccion

Fecha: 2026-05-31

## Problema detectado

La migracion `20260531174500_add_benefit_codes` fallaba en produccion con `P3018` porque intentaba alterar `BenefitAssignment` y crear una foreign key hacia `BenefitTemplate` antes de que existieran esas tablas.

Error observado:

```text
ERROR: relation "BenefitAssignment" does not exist
P3018
```

## Causa raiz

El orden temporal de las migraciones estaba invertido en el bloque de beneficios:

- `20260531174500_add_benefit_codes` creaba `BenefitCode` y alteraba `BenefitAssignment`.
- `20260531193000_add_benefit_overlays` recien ahi creaba:
  - `BenefitTemplate`
  - `BenefitAssignment`
  - `AccountAccessOverlay`

Eso hacia imposible aplicar `add_benefit_codes` sobre una base limpia de produccion.

## Correccion aplicada

Se reordeno la migracion base de overlays para que corra antes que `add_benefit_codes`.

Cambio realizado en el repositorio:

- antes: `apps/api/prisma/migrations/20260531193000_add_benefit_overlays`
- ahora: `apps/api/prisma/migrations/20260531170000_add_benefit_overlays`

No se modifico logica productiva ni SQL funcional de negocio. Solo se corrigio el orden de aplicacion.

## Confirmaciones pedidas

### 1. Que migracion crea `BenefitTemplate`

- `20260531170000_add_benefit_overlays`

### 2. Que migracion crea `BenefitAssignment`

- `20260531170000_add_benefit_overlays`

### 3. Que migracion crea `AccountAccessOverlay`

- `20260531170000_add_benefit_overlays`

### 4. Que migracion crea `BenefitCode`

- `20260531174500_add_benefit_codes`

### 5. Que migracion agrega `benefitCodeId` a `BenefitAssignment`

- `20260531174500_add_benefit_codes`

### 6. Que migraciones agregan `assignedReferrerId` y `defaultBenefitCodeId`

- `assignedReferrerId`: `20260531183000_assign_benefit_codes_to_referrers`
- `defaultBenefitCodeId`: `20260531203000_add_default_benefit_code_to_referral_code`

## Orden correcto esperado

1. `20260531170000_add_benefit_overlays`
   - crea `BenefitTemplate`
   - crea `BenefitAssignment`
   - crea `AccountAccessOverlay`
2. `20260531174500_add_benefit_codes`
   - crea `BenefitCode`
   - agrega `benefitCodeId` nullable a `BenefitAssignment`
3. `20260531183000_assign_benefit_codes_to_referrers`
   - agrega `assignedReferrerId` a `BenefitCode`
4. `20260531203000_add_default_benefit_code_to_referral_code`
   - agrega `defaultBenefitCodeId` a `ReferralCode`

## Validacion realizada

Se valido localmente sobre una base PostgreSQL limpia temporal:

- `prisma migrate status`
- `prisma migrate deploy`

Resultado:

- las 29 migraciones aplicaron completas;
- el bloque de beneficios aplico en este orden:
  - `20260531170000_add_benefit_overlays`
  - `20260531174500_add_benefit_codes`
  - `20260531183000_assign_benefit_codes_to_referrers`
  - `20260531203000_add_default_benefit_code_to_referral_code`

Tambien se verifico que la base local habitual todavia no tenia aplicadas estas migraciones, por lo que el rename no rompio un historial ya aplicado en ese entorno.

## Que hacer en produccion

### Caso actual: migracion fallida registrada

Como produccion ya dejo registrada la migracion fallida `20260531174500_add_benefit_codes`, antes de reintentar hay que marcarla como rollback en `_prisma_migrations` usando Prisma.

Ejecutar desde `apps/api`:

```bash
npx prisma migrate resolve --rolled-back 20260531174500_add_benefit_codes --schema prisma/schema.prisma
```

Despues ejecutar el deploy normal:

```bash
npx prisma migrate deploy --schema prisma/schema.prisma
```

### Secuencia recomendada completa

Desde `apps/api`:

```bash
npx prisma migrate status --schema prisma/schema.prisma
npx prisma migrate resolve --rolled-back 20260531174500_add_benefit_codes --schema prisma/schema.prisma
npx prisma migrate deploy --schema prisma/schema.prisma
npx prisma migrate status --schema prisma/schema.prisma
```

## Que deberia pasar despues del fix

En produccion, al volver a correr `migrate deploy`, Prisma deberia aplicar:

1. `20260531170000_add_benefit_overlays`
2. `20260531174500_add_benefit_codes`
3. `20260531183000_assign_benefit_codes_to_referrers`
4. `20260531203000_add_default_benefit_code_to_referral_code`

sin `reset`, sin `db push` y sin tocar suscripciones, Mercado Pago, Rebill ni webhooks.

## Notas operativas

- En PostgreSQL, este tipo de fallo de migracion corre transaccionalmente, asi que el intento fallido no deberia haber dejado objetos parciales de `add_benefit_codes` aplicados.
- El paso correcto para destrabar Prisma es `migrate resolve --rolled-back ...`, no editar `_prisma_migrations` a mano.
- Si existiera otro entorno compartido que ya hubiera aplicado la migracion vieja `20260531193000_add_benefit_overlays`, ese entorno debe revisarse aparte antes de desplegar este cambio de historial. En la validacion local de este repo no aparecio ese caso.