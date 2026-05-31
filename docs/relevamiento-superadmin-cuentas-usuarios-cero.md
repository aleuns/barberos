# Relevamiento: cuentas con `Usuarios = 0` en Superadmin > Cuentas

Fecha: 2026-05-31

## Resumen ejecutivo

- La columna `Usuarios` de Superadmin no usa `Cuenta.ownerId` ni branding comercial. Cuenta usuarios distintos con `UsuarioBarberia` activa sobre barberías activas de la cuenta, exigiendo además `Usuario.activo = true` y `platformRole = USER`.
- La columna `Owner` sí viene del `Usuario` real vinculado por `Cuenta.ownerId`.
- El registro público crea `Usuario` + `Cuenta`, pero no crea `Barberia` ni `UsuarioBarberia` en ese mismo paso. La primera barbería y el primer `OWNER` operativo aparecen recién cuando el usuario completa onboarding creando la barbería inicial.
- Por eso puede existir una cuenta real con `Owner` comercial pero `Usuarios = 0`: es una cuenta pre-onboarding o incompleta desde el punto de vista operativo.
- Además, los nombres reportados por el usuario (`Barberia Referrer...`, `Referrer/Referred manual-activation...`) coinciden con fixtures de tests que crean cuentas sin barbería ni memberships, por lo que esos casos son muy probablemente datos locales residuales de pruebas.
- La seed demo/dev estándar no explica esos casos: crea cuentas completas con barbería y membership `OWNER`.

## Hallazgos principales

### 1. Qué cuenta hoy la métrica `Usuarios`

El endpoint de la vista es `GET /api/system/subscriptions` en [apps/api/src/modules/system.ts](/home/alejandro/dev/barberos/apps/api/src/modules/system.ts#L3657).

La métrica se calcula con una query separada sobre `UsuarioBarberia`:

- `activo: true` en `UsuarioBarberia`
- `barberia.cuentaId = account.id`
- `usuario.activo = true`
- `usuario.platformRole = 'USER'`
- `distinct: ['usuarioId']`

Conclusión: `Usuarios` cuenta usuarios operativos distintos dentro de barberías de la cuenta. No cuenta el owner comercial por `ownerId` si todavía no tiene membership operativa.

### 2. De dónde sale la columna `Owner`

La misma respuesta de `/system/subscriptions` hace `include.owner` y expone:

- `id`
- `nombre`
- `apellido`
- `email`

El modelo [Cuenta](/home/alejandro/dev/barberos/apps/api/prisma/schema.prisma#L528) tiene:

- `ownerId String @unique`
- `owner Usuario @relation("CuentaOwner", ...)`

Conclusión: la columna `Owner` viene de un `Usuario` real, pero es el owner comercial de la cuenta, no una verificación de membership `UsuarioBarberia OWNER`.

### 3. Puede existir una cuenta activa sin `UsuarioBarberia OWNER`

Sí.

Motivo:

- `Cuenta.ownerId` obliga a que exista un `Usuario` titular.
- Pero `Cuenta` no obliga a que exista `Barberia`.
- `UsuarioBarberia` depende de una `Barberia` existente.

Entonces el modelo permite:

- `Cuenta` activa
- `Usuario owner` real
- `0 barberías`
- `0 memberships`

Eso no rompe el modelo comercial, pero sí deja a la cuenta sin setup operativo.

### 4. Qué hace el registro público

El alta pública está en [apps/api/src/modules/auth.ts](/home/alejandro/dev/barberos/apps/api/src/modules/auth.ts#L737).

Ese flujo:

- crea `Usuario`
- crea `Cuenta`
- crea branding
- crea suscripción inicial
- opcionalmente crea `Referral`

En ese paso no crea:

- `Barberia`
- `Sucursal`
- `UsuarioBarberia`

Conclusión: el registro público no garantiza `UsuarioBarberia OWNER` en el alta inicial.

### 5. Cuándo se crea la primera barbería y el primer `OWNER`

Eso ocurre en `POST /api/barberias` en [apps/api/src/modules/barberias.ts](/home/alejandro/dev/barberos/apps/api/src/modules/barberias.ts#L138).

Ese flujo sí crea en transacción:

- `Barberia`
- `Sucursal Principal`
- `UsuarioBarberia` con `rol: 'OWNER'`

El frontend fuerza ese paso mediante onboarding cuando el usuario no tiene barberías activas, en [apps/web/src/App.tsx](/home/alejandro/dev/barberos/apps/web/src/App.tsx#L89).

Conclusión: hoy el sistema separa claramente:

- alta comercial de cuenta
- setup operativo de barbería/owner membership

### 6. Seeds y fixtures que explican los nombres reportados

Hay coincidencia directa con tests:

- [apps/api/src/modules/referrals.test.ts](/home/alejandro/dev/barberos/apps/api/src/modules/referrals.test.ts#L32) crea cuentas `Barberia Referrer ${suffix}`.
- [apps/api/src/modules/payments.manual-activation.test.ts](/home/alejandro/dev/barberos/apps/api/src/modules/payments.manual-activation.test.ts#L19) usa el sufijo `manual-activation-*`.
- [apps/api/src/modules/payments.manual-activation.test.ts](/home/alejandro/dev/barberos/apps/api/src/modules/payments.manual-activation.test.ts#L56) crea `Referrer ${suffix}`.
- [apps/api/src/modules/payments.manual-activation.test.ts](/home/alejandro/dev/barberos/apps/api/src/modules/payments.manual-activation.test.ts#L76) crea `Referred ${suffix}`.
- [apps/api/src/modules/auth.register.test.ts](/home/alejandro/dev/barberos/apps/api/src/modules/auth.register.test.ts#L61) también crea cuentas pendientes/incompletas sólo con `Cuenta` + `Usuario`, sin barbería.

Esos tests crean cuentas reales en la base de test/local, y varias de ellas nacen sin barbería ni membership `OWNER`.

### 7. La seed demo/dev estándar no parece ser la causa

La seed demo/dev usa `createScenarioBatchFixtures` en [apps/api/prisma/seed-support.ts](/home/alejandro/dev/barberos/apps/api/prisma/seed-support.ts#L517).

Ese helper crea:

- `Usuario`
- `Cuenta`
- `AccountBranding`
- `AccountSubscription`
- `Barberia`
- `Sucursal`
- `UsuarioBarberia OWNER`

Además, las entidades seed quedan trazadas en [SeedBatch](/home/alejandro/dev/barberos/apps/api/prisma/schema.prisma#L1946) y `SeedBatchEntity`.

Conclusión: los seeds demo/dev sí tienen una marca trazable, pero la vista de Superadmin hoy no la usa para filtrar ni etiquetar cuentas. Y esas seeds, salvo fallo/interrupción, no deberían mostrar `Usuarios = 0`.

### 8. El flujo de activación manual no crea cuentas

La activación manual está en [apps/api/src/modules/payments.ts](/home/alejandro/dev/barberos/apps/api/src/modules/payments.ts#L1394).

Ese endpoint sólo modifica la suscripción de una cuenta existente. No crea `Cuenta`, `Barberia` ni `UsuarioBarberia`.

Conclusión: si aparece una cuenta `Referred manual-activation-*`, no la creó el endpoint productivo de activación manual. La creó el fixture de test que arma el escenario previo.

## Respuestas a las preguntas

### 1. ¿La columna Usuarios cuenta `UsuarioBarberia` o cuenta otra cosa?

Cuenta usuarios distintos a partir de `UsuarioBarberia` activa dentro de barberías de la cuenta, filtrando además `Usuario.activo = true` y `platformRole = USER`.

### 2. ¿La columna Owner viene de `Usuario` real o de datos comerciales de cuenta?

Viene del `Usuario` real referenciado por `Cuenta.ownerId`.

### 3. ¿Puede existir una cuenta activa sin `UsuarioBarberia OWNER`?

Sí. Hoy el modelo y el flujo lo permiten antes de crear la primera barbería.

### 4. ¿El registro público siempre crea `Usuario` + `UsuarioBarberia OWNER`?

No. Siempre crea `Usuario` + `Cuenta`. La membership `OWNER` recién aparece cuando crea la barbería inicial.

### 5. ¿El flujo de referidos/manual-activation crea cuentas sin usuarios por diseño?

- Referidos sobre registro público: puede dejar cuentas con `0` usuarios operativos, porque el registro crea cuenta antes del onboarding.
- Manual activation productivo: no crea cuentas.
- Tests de manual activation: sí crean cuentas sin barbería ni memberships como fixture.

### 6. ¿Las cuentas con `Usuarios = 0` son fixtures de test/seed?

Las que tienen nombres como `Barberia Referrer...`, `Referrer manual-activation...` y `Referred manual-activation...` coinciden directamente con fixtures de tests.

No hay evidencia de que la seed demo/dev estándar cree esos casos por diseño.

### 7. ¿Hay alguna marca demo/test para filtrarlas?

- Para demo/dev seed: sí, indirectamente mediante `SeedBatch` y `SeedBatchEntity`.
- Para fixtures de tests unitarios/integración: no hay una marca de modelo equivalente; quedan identificables por naming convention, emails/suffixes y por ser datos locales de prueba.

### 8. ¿Qué estados tienen esas cuentas?

Por código, pueden existir en varios estados:

- `PENDING_PAYMENT`
- `TRIAL`
- `ACTIVE`
- `CANCELLED`

Porque el conteo de usuarios no depende del estado de suscripción, sólo de la existencia de barberías + memberships activas.

En particular:

- el registro público para planes pagos crea cuentas sin barbería y con pago pendiente;
- el registro público para `INITIAL` crea cuenta sin barbería pero con acceso comercial activo;
- algunos fixtures de test crean cuentas `ACTIVE` sin setup operativo.

### 9. ¿Hay riesgo operativo si una cuenta `ACTIVE` tiene `0` usuarios?

Sí.

Riesgos:

- cuenta comercialmente activa pero sin owner operativo;
- Superadmin ve un owner en tabla, pero no existe setup real en barberías;
- no hay usuarios para usar agenda, ventas, inventario o configuración operativa;
- la cuenta puede quedar “viva” en suscripción pero irresoluble desde la UX normal salvo onboarding o intervención.

### 10. ¿Qué acción Superadmin existe hoy para asignar o invitar un Owner?

No existe una acción Superadmin directa de `Asignar Owner` o `Invitar Owner` desde Sistema > Cuentas.

Hoy existe:

- impersonación a Owner: [apps/api/src/modules/system.ts](/home/alejandro/dev/barberos/apps/api/src/modules/system.ts#L3902)
- gestión operativa de usuarios de cuenta: [apps/api/src/modules/account-users.ts](/home/alejandro/dev/barberos/apps/api/src/modules/account-users.ts#L437)

Pero esa gestión operativa requiere contexto de barbería. Si la cuenta tiene `0` barberías y `0` memberships, no hay una superficie directa de resolución desde Superadmin.

## Clasificación probable de los casos observados

### Categoría A. Fixtures de test locales

Muy probable para nombres tipo:

- `Barberia Referrer...`
- `Referrer manual-activation...`
- `Referred manual-activation...`

### Categoría B. Cuentas reales pre-onboarding

Posible para registros públicos que crearon:

- `Usuario`
- `Cuenta`
- suscripción o trial

pero nunca llegaron a crear su primera barbería.

### Categoría C. Cuentas inconsistentes operativamente

Posible si una cuenta ya quedó comercialmente `ACTIVE` y sigue con `0` barberías / `0` memberships.

### Categoría D. Bug de métrica

Poco probable. La query parece coherente con la definición actual de usuario operativo.

El problema no parece ser que la métrica cuente mal, sino que la vista mezcla:

- owner comercial
- usuarios operativos

sin explicitar la diferencia.

## Propuesta de criterio

### Si son datos de test

- ocultarlos por marca demo/test cuando exista `SeedBatch`;
- para fixtures sin marca, considerar un badge `Test/local` basado en naming sólo como ayuda temporal, no como verdad de negocio;
- idealmente limpiar datos locales de tests en entornos de trabajo compartidos.

### Si son cuentas reales inconsistentes o pre-onboarding

- agregar estado operativo derivado: `Sin Owner operativo` o `Sin setup operativo`;
- distinguir en la grilla:
  - `Owner comercial` (de `Cuenta.ownerId`)
  - `Owner operativo` (membership `OWNER` activa)

### Si se requiere acción correctiva

Prioridad recomendada:

1. `Invitar / asignar Owner`
2. `Crear barbería inicial`
3. `Archivar cuenta` si era prospecto o residuo

## Reglas recomendadas

- Toda cuenta operativa con acceso al dashboard debería tener al menos una `Barberia` activa.
- Toda cuenta operativa activa debería tener al menos un `UsuarioBarberia` con `rol = OWNER` y `activo = true`.
- Si `userCount = 0`, la vista debería mostrar estado operativo `Sin Owner operativo` en lugar de parecer una cuenta normal.
- Superadmin debería poder resolverlo sin depender de impersonación sobre una cuenta vacía.

## Recomendaciones concretas para una siguiente iteración

### Cambios de diagnóstico/UI

- agregar columna o badge `Estado operativo`:
  - `Operativa`
  - `Pendiente onboarding`
  - `Sin Owner operativo`
  - `Demo/Test` cuando aplique
- mostrar contador separado de `Owners operativos`
- destacar cuentas `ACTIVE` con `Usuarios = 0` como alerta

### Cambios de datos/endpoint

- extender `/api/system/subscriptions` con:
  - `ownerMembershipCount`
  - `hasOperationalSetup`
  - `isSeedDemoOrDev` cuando exista trazabilidad por `SeedBatchEntity`

### Acciones Superadmin faltantes

- `Asignar Owner`
- `Invitar Owner`
- `Crear barbería inicial`
- `Archivar cuenta`

## Conclusión

La métrica `Usuarios` no parece estar mal calculada. El fenómeno responde a dos causas estructurales:

1. el sistema hoy permite cuentas comerciales pre-onboarding, con `Cuenta.ownerId` pero sin `Barberia` ni `UsuarioBarberia`;
2. existen fixtures de tests con nombres exactamente iguales a los observados, que también crean cuentas sin setup operativo.

Por eso la lectura correcta no es “la grilla cuenta mal”, sino “la grilla mezcla cuenta comercial y cuenta operativa sin explicar la diferencia”.