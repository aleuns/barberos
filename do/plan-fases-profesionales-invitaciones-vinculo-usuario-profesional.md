# Plan final por fases — Profesionales, invitaciones y vínculo usuario-profesional

## Fecha

4 de junio de 2026.

## Alcance de este documento

Consolidar una versión final, sin duplicaciones, del plan para evolucionar el acceso de profesionales en Barberia Manager.

Este documento define:

- el diagnóstico final del problema;
- el modelo objetivo recomendado;
- las reglas de compatibilidad transicional;
- la política de invitaciones y acceso;
- la necesidad de auditoría y constraints;
- el orden de implementación por fases;
- el Slice 1 implementable: schema + migración + backfill + servicio `BarberAccess` + tests focales.

No implica implementación todavía.

## Resumen ejecutivo

La base actual ya tiene piezas útiles y no conviene reemplazarlas:

- `Usuario` ya es global;
- `UsuarioBarberia` ya resuelve membership operativo por barbería/cuenta;
- `Barbero` ya es el perfil profesional operativo real;
- `requireTenant` ya resuelve hoy `tenant.barberoId` para `BARBERO`;
- módulos como agenda y dashboard ya aplican parcialmente la lógica de `sólo lo propio`.

La brecha central es que el vínculo actual depende de `Barbero.usuarioId @unique`, lo que fuerza un modelo uno-a-uno global y no soporta bien el caso objetivo: un mismo usuario trabajando como profesional en múltiples barberías/cuentas.

La decisión final recomendada es:

- `BarberAccess` pasa a ser la fuente de verdad objetivo del vínculo usuario-profesional;
- `Barbero.usuarioId` queda sólo como campo legacy temporal y no debe recibir nueva lógica de negocio;
- `BarberInvitation` modela invitación, aceptación, expiración, revocación y reenvío de forma auditable;
- en v1, un `Usuario` puede tener accesos profesionales en varias barberías/cuentas, pero sólo un `BarberAccess ACTIVE` dentro de la misma barbería/cuenta;
- se mantienen rutas y naming técnico actuales donde bajar riesgo lo justifique, pero toda la UI visible debe decir `Profesional` o `Profesionales`.

## Diagnóstico final

### Lo que ya existe y debe preservarse

- `Usuario` como identidad global.
- `UsuarioBarberia` como membership operativo por barbería.
- `Barbero` como perfil profesional operativo, con agenda, disponibilidad, servicios, landing y relaciones operativas.
- Rol `BARBERO` y permisos operativos ya definidos.
- Resolución de `tenant.barberoId` en backend.
- CRUD actual y flujos parciales de acceso en el dominio de barberos.

### Lo que está mal resuelto hoy

- `Barbero.usuarioId @unique` impone una cardinalidad global errónea para multi-cuenta.
- El flujo de acceso actual mezcla membership, vínculo operativo e invitación.
- La invitación no existe como entidad explícita con estado y trazabilidad.
- La auditoría del ciclo de acceso profesional no está modelada como primer ciudadano.
- Parte del sistema sigue dependiendo de un vínculo directo en `Barbero` en lugar de un acceso explícito por cuenta.

### Brecha exacta

El sistema no carece de modelo profesional. Lo que falta es una capa formal, auditable y multi-cuenta de acceso profesional por cuenta/barbería.

En términos prácticos, hoy el sistema cubre razonablemente:

- profesional con una sola cuenta;
- vínculo manual simple;
- scoping parcial sobre agenda propia.

No cubre correctamente:

- usuario existente con varias cuentas;
- invitación con expiración, reenvío y revocación;
- aceptación segura para usuario nuevo o existente;
- vínculo usuario-profesional desacoplado del perfil `Barbero`;
- trazabilidad completa del ciclo de vida del acceso.

## Reglas finales aprobadas

### Invitación opcional al crear profesional

Al crear un profesional:

- si se carga email, debe existir la opción de enviar invitación automáticamente;
- si se envía, el profesional queda con estado funcional `Invitación pendiente`;
- si no se envía, queda en estado funcional `Sin acceso`;
- cargar email no debe implicar envío automático obligatorio;
- la primera implementación puede conservar naming técnico actual de endpoint, pero debe soportar esta decisión explícita en el flujo.

### Fuente de verdad del vínculo

Objetivo:

- `BarberAccess` es la fuente de verdad del vínculo usuario-profesional.

Compatibilidad transicional:

- `Barbero.usuarioId` permanece sólo como legacy temporal;
- no debe recibir nueva lógica de negocio;
- no deben agregarse nuevos flujos que creen o resuelvan vínculo profesional escribiendo directamente en `Barbero.usuarioId`;
- si se necesita fallback temporal para compatibilidad de lectura, debe estar encapsulado y documentado como deuda transicional.

### Regla v1 de cardinalidad

Para v1:

- un `Usuario` puede tener accesos profesionales en múltiples barberías/cuentas;
- dentro de una misma barbería/cuenta, un `Usuario` sólo puede tener un `BarberAccess ACTIVE`;
- un `Barbero` sólo puede tener un `BarberAccess ACTIVE` a la vez;
- el vínculo es por cuenta/barbería, no global.

Esto permite multi-cuenta sin abrir todavía el caso más complejo de un mismo usuario con varios perfiles profesionales simultáneos dentro de una misma cuenta.

### Auditoría obligatoria del ciclo de acceso

Se deben registrar eventos de auditoría para:

- creación de invitación;
- reenvío de invitación;
- aceptación de invitación;
- revocación de invitación;
- vinculación manual de usuario existente;
- desvinculación o revocación de acceso.

La auditoría debe permitir responder, al menos:

- quién ejecutó la acción;
- sobre qué barbería/cuenta;
- sobre qué profesional;
- sobre qué usuario o email;
- cuándo ocurrió;
- qué estado previo y posterior aplica cuando corresponda.

### Naming visible de UI

Se mantiene compatibilidad técnica donde reduzca riesgo:

- `/api/barberos`
- `/app/barberos`
- `Barbero`
- `barberoId`
- permiso `barbers`
- rol técnico `BARBERO`

Pero en todo texto visible de UI debe decir:

- `Profesional`
- `Profesionales`
- `Acceso del profesional`
- `Invitar profesional`
- `Vincular profesional`
- `Desvincular profesional`

## Modelo objetivo recomendado

### `BarberAccess`

`BarberAccess` debe modelar el vínculo operativo efectivo entre un usuario global y un perfil profesional dentro de una barbería/cuenta.

Propuesta conceptual:

```txt
BarberAccess
- id
- cuentaId
- barberiaId
- sucursalId?
- barberId
- userId
- status: ACTIVE | REVOKED
- source: INVITATION | MANUAL_LINK | BACKFILL
- invitedEmail?
- invitedByUserId?
- linkedByUserId?
- invitationId?
- activatedAt?
- revokedAt?
- revokeReason?
- createdAt
- updatedAt
```

Notas de diseño:

- `BarberAccess` representa vínculos efectivos, no invitaciones pendientes.
- el estado funcional `Invitación pendiente` se deriva de `BarberInvitation`, no de `BarberAccess`.
- esto simplifica constraints, backfill y lectura del contexto actual.

### `BarberInvitation`

`BarberInvitation` debe modelar la invitación segura, expirable, revocable y reenviable.

Propuesta conceptual:

```txt
BarberInvitation
- id
- cuentaId
- barberiaId
- sucursalId?
- barberId
- email
- status: PENDING | ACCEPTED | EXPIRED | REVOKED
- tokenHash
- invitedByUserId
- acceptedByUserId?
- supersededByInvitationId?
- expiresAt
- lastSentAt?
- acceptedAt?
- revokedAt?
- revokeReason?
- createdAt
- updatedAt
```

Reglas:

- almacenar sólo `tokenHash`;
- el token plano se usa únicamente en el flujo de aceptación;
- una invitación aceptada, revocada o expirada no puede reutilizarse;
- reenviar debería crear una nueva invitación y superseder la anterior para maximizar trazabilidad.

### Estado funcional visible del profesional

La UI puede derivar un estado funcional simple:

- `Sin acceso`: no hay `BarberAccess ACTIVE` ni invitación pendiente vigente.
- `Invitación pendiente`: existe `BarberInvitation PENDING` vigente.
- `Vinculado`: existe `BarberAccess ACTIVE`.
- `Revocado`: hubo acceso o invitación previa revocada y no existe vínculo activo actual.

## Constraints e índices

### Reglas que deben garantizarse en base

Para v1 se deben garantizar al menos estas invariantes:

- un `Barbero` no puede tener más de un `BarberAccess ACTIVE`;
- un `Usuario` no puede tener más de un `BarberAccess ACTIVE` dentro de la misma barbería/cuenta;
- un acceso activo no puede cruzar barberías/cuentas inconsistentes entre `BarberAccess`, `Barbero` y `UsuarioBarberia`;
- una invitación pendiente vigente debe pertenecer a la misma barbería/cuenta del profesional.

### Índices únicos parciales en PostgreSQL

Esto debe validarse explícitamente en implementación porque Prisma no siempre modela bien constraints condicionales.

Conclusión de diseño:

- para las reglas `sólo un acceso activo` probablemente se necesiten índices únicos parciales en PostgreSQL;
- si Prisma no los expresa correctamente en schema, la migración debe incluir SQL raw;
- ese SQL raw debe quedar documentado dentro de la migración y en este plan como decisión deliberada.

Ejemplos conceptuales:

```sql
CREATE UNIQUE INDEX barber_access_one_active_per_barber
ON "BarberAccess" ("barberId")
WHERE "status" = 'ACTIVE';

CREATE UNIQUE INDEX barber_access_one_active_per_user_per_barbershop
ON "BarberAccess" ("userId", "barberiaId")
WHERE "status" = 'ACTIVE';
```

Si finalmente la restricción se expresa por `cuentaId` en vez de `barberiaId`, el índice debe alinearse con la dimensión efectiva de aislamiento operativo adoptada por el dominio.

## Compatibilidad transicional con `Barbero.usuarioId`

Durante la transición:

- no remover `Barbero.usuarioId` en la primera migración;
- no escribir nueva lógica de negocio sobre ese campo;
- mover gradualmente la lectura de contexto profesional hacia `BarberAccess`;
- dejar fallback temporal sólo donde sea imprescindible y con retiro planificado;
- evitar que nuevas rutas o servicios dependan de `Barbero.usuarioId` como contrato principal.

La prioridad es que el sistema deje de construir nueva deuda sobre el modelo legacy.

## Auditoría y eventos

### Eventos mínimos requeridos

Se recomienda registrar eventos de auditoría con un naming estable. El nombre exacto puede ajustarse en implementación, pero el mapa mínimo debe cubrir:

- `PROFESSIONAL_INVITATION_CREATED`
- `PROFESSIONAL_INVITATION_RESENT`
- `PROFESSIONAL_INVITATION_ACCEPTED`
- `PROFESSIONAL_INVITATION_REVOKED`
- `PROFESSIONAL_ACCESS_LINKED`
- `PROFESSIONAL_ACCESS_UNLINKED`

### Superficie de auditoría

La auditoría puede implementarse de una de estas formas:

- sobre una tabla de auditoría existente si ya cubre eventos de dominio suficientes;
- o con una tabla específica tipo `ProfessionalAccessAudit`.

Decisión pragmática:

- en Slice 1 no hace falta exponer UI ni reportes de auditoría;
- sí conviene dejar al menos el contrato y los helpers para persistir eventos cuando se creen accesos por backfill y cuando luego se agreguen invitaciones o link manual.

## Fases finales recomendadas

### Fase 0 — Documento consolidado

Objetivo:

- cerrar diagnóstico, reglas y orden de implementación.

Entregable:

- este documento final.

### Fase 1 — Base de datos, backfill y servicio de acceso

Objetivo:

- introducir la capa formal `BarberAccess`;
- dejar preparada la capa `BarberInvitation` aunque todavía no se use desde UI;
- backfillear vínculos legacy existentes;
- empezar a resolver el acceso profesional desde un servicio dedicado.

Incluye:

- schema Prisma;
- migración;
- SQL raw si hace falta para índices únicos parciales;
- backfill transicional desde `Barbero.usuarioId`;
- servicio `BarberAccess`;
- tests focales.

No incluye:

- cambios de UI;
- renombre de rutas;
- aceptación pública completa de invitación;
- refactor total de todos los módulos consumidores.

### Fase 2 — Owner/Admin: crear, invitar, reenviar, vincular, revocar, desvincular

Objetivo:

- hacer explícita la gestión del acceso profesional en backend.

Capacidades:

- crear profesional con email opcional y flag de envío automático;
- enviar invitación;
- reenviar invitación;
- vincular usuario existente;
- revocar invitación;
- revocar o desvincular acceso.

### Fase 3 — Aceptación de invitación

Objetivo:

- soportar aceptación segura para usuario nuevo o existente.

Regla recomendada:

- si el usuario ya existe, debe iniciar sesión y el email del usuario autenticado debe coincidir con el email invitado, salvo que producto defina explícitamente otra política.

### Fase 4 — Resolución centralizada del profesional actual

Objetivo:

- reemplazar la resolución actual basada en `Barbero.usuarioId` por un helper central basado en `BarberAccess`.

Resultado esperado:

- `tenant.barberoId` pasa a poblarse desde `BarberAccess ACTIVE`;
- `Barbero.usuarioId` queda sólo como fallback transicional encapsulado.

### Fase 5 — Endurecimiento de permisos `sólo lo propio`

Objetivo:

- aplicar el helper central en agenda, ventas, dashboard, reportes y otros módulos operativos del profesional.

### Fase 6 — UI Owner/Admin a `Profesionales`

Objetivo:

- cambiar toda la terminología visible a `Profesional/Profesionales`;
- mostrar estado de acceso y acciones explícitas.

### Fase 7 — UI del profesional

Objetivo:

- panel mínimo usable con agenda, turnos y perfil propio.

## Slice 1 implementable

### Objetivo del Slice 1

Entregar una base sólida de datos y dominio para que los siguientes slices no vuelvan a depender de `Barbero.usuarioId`.

El Slice 1 debe incluir sólo:

- schema;
- migración;
- backfill;
- servicio `BarberAccess`;
- tests focales.

No debe tocar UI todavía.

### Alcance técnico del Slice 1

#### 1. Schema Prisma

Agregar:

- modelo `BarberAccess`;
- modelo `BarberInvitation`;
- enums de estado necesarios;
- relaciones mínimas con `Usuario`, `Barbero`, `UsuarioBarberia` si corresponde;
- índices normales declarables en Prisma;
- documentación en comentarios de cualquier constraint que deba resolverse con SQL raw.

Mantener:

- `Barbero.usuarioId` como legacy temporal.

Prohibición expresa:

- no sumar nueva lógica sobre `Barbero.usuarioId`.

#### 2. Migración

La migración debe:

- crear tablas nuevas;
- crear enums necesarios;
- crear índices base;
- crear índices únicos parciales con SQL raw si Prisma no los modela correctamente;
- dejar comentarios claros en el SQL sobre por qué el constraint es parcial y por qué se implementa ahí.

#### 3. Backfill

El backfill debe:

- leer `Barbero.usuarioId` existentes válidos;
- crear `BarberAccess ACTIVE` con `source = BACKFILL`;
- respetar barbería/cuenta del barbero;
- no inventar vínculos cuando los datos sean ambiguos o inconsistentes;
- registrar inconsistencias detectadas para revisión manual;
- no borrar ni sobrescribir `Barbero.usuarioId` en este slice.

Casos a detectar y auditar:

- barbero con `usuarioId` pero sin membership `UsuarioBarberia` activo;
- usuario con rol `BARBERO` pero sin perfil profesional asociado;
- colisión potencial de más de un acceso activo por usuario en la misma barbería;
- colisión potencial de más de un acceso activo para el mismo barbero.

#### 4. Servicio `BarberAccess`

Crear un servicio backend dedicado que encapsule:

- resolución del acceso activo por `userId + barberiaId`;
- resolución del acceso activo por `barberId`;
- validación de unicidad funcional antes de persistir;
- creación de acceso desde backfill;
- helpers reutilizables para futuros slices de invitación y link manual.

Capacidad mínima esperada:

- `getActiveBarberAccessForUserInBarbershop(...)`
- `getActiveBarberAccessForBarber(...)`
- `createBarberAccessFromBackfill(...)`

No hace falta todavía:

- exponer endpoints nuevos;
- tocar UI;
- reemplazar todos los consumidores existentes.

#### 5. Integración mínima con middleware

Si el slice queda suficientemente acotado, puede agregarse una integración mínima y segura para que el servicio nuevo sea consumible por el middleware en el slice siguiente.

Recomendación:

- evitar refactor grande de `requireTenant` en este Slice 1;
- permitir como máximo una integración no disruptiva o un helper paralelo listo para ser adoptado en Slice 2 o 3.

#### 6. Tests focales

Debe haber tests focales de backend para cubrir:

- creación de tablas y compatibilidad con el schema;
- backfill simple de `Barbero.usuarioId -> BarberAccess ACTIVE`;
- rechazo o detección de colisión de acceso activo por usuario en misma barbería;
- rechazo o detección de colisión de acceso activo por barbero;
- resolución del acceso activo por `userId + barberiaId`;
- no dependencia de `Barbero.usuarioId` en el servicio nuevo salvo fallback transicional explícito si se implementa.

### Criterios de aceptación del Slice 1

El Slice 1 se considera correcto si:

- existe `BarberAccess` en schema y migración;
- existe `BarberInvitation` en schema aunque todavía no tenga flujo completo;
- los constraints de acceso activo quedan correctamente garantizados, incluso con SQL raw si hace falta;
- el backfill migra los vínculos existentes sin perder información;
- las inconsistencias quedan detectables y no se resuelven `por magia`;
- el nuevo servicio resuelve acceso activo sin depender de nueva lógica sobre `Barbero.usuarioId`;
- no se tocó UI.

## Endpoints futuros a adaptar, sin ejecutarlos en Slice 1

Para fases siguientes, la adaptación natural queda en estas superficies:

- creación de profesional con email opcional y envío automático de invitación;
- `POST /api/barberos/:id/access` como fachada transicional hacia el nuevo flujo;
- `POST /api/account/users/:id/link-barber` y `DELETE /api/account/users/:id/link-barber` como fachadas o rutas transicionales a link/unlink explícito;
- futuros endpoints de invitación y aceptación.

## Riesgos y mitigaciones

### Riesgo de duplicidad de fuente de verdad

Riesgo:

- convivir con `Barbero.usuarioId` y `BarberAccess` puede generar lecturas inconsistentes.

Mitigación:

- declarar formalmente que la fuente objetivo es `BarberAccess`;
- impedir nueva lógica sobre `Barbero.usuarioId`;
- encapsular cualquier fallback temporal.

### Riesgo de constraints insuficientes

Riesgo:

- Prisma no siempre alcanza para expresar invariantes condicionales por estado.

Mitigación:

- usar índices únicos parciales en PostgreSQL;
- si Prisma no los modela, incorporar SQL raw en migración y documentarlo.

### Riesgo de backfill agresivo

Riesgo:

- inferir vínculos incorrectos a partir de datos legacy.

Mitigación:

- hacer backfill conservador;
- auditar inconsistencias;
- no corregir datos ambiguos automáticamente.

### Riesgo de UX inconsistente entre UI y backend

Riesgo:

- backend listo con nuevo modelo pero UI todavía hablando de barberos.

Mitigación:

- aceptar esa convivencia técnica en slices tempranos;
- exigir que cuando se toque UI, todo texto visible pase a `Profesional/Profesionales`.

## Orden final recomendado

1. Slice 1: schema + migración + backfill + servicio `BarberAccess` + tests focales.
2. Gestión explícita de acceso en backend para Owner/Admin.
3. Aceptación de invitación para usuario nuevo o existente.
4. Resolución centralizada del profesional actual en tenant/auth.
5. Endurecimiento de permisos `sólo lo propio`.
6. UI Owner/Admin en terminología `Profesionales`.
7. UI del profesional.

## Recomendación final

La estrategia correcta no es reescribir el dominio profesional, sino cerrar la brecha estructural exacta:

- formalizar el acceso profesional por cuenta con `BarberAccess`;
- separar invitación en `BarberInvitation`;
- dejar `Barbero.usuarioId` como legacy transicional y congelado;
- garantizar unicidad real con constraints de base, aunque haya que complementar Prisma con SQL raw;
- mantener naming técnico actual donde reduzca riesgo;
- exigir `Profesional/Profesionales` en toda UI visible;
- arrancar por un Slice 1 puramente de datos y dominio, sin tocar UI.

Ese camino preserva compatibilidad, reduce riesgo y deja al sistema listo para una implementación incremental seria.

## Pendiente despues de esta iteracion

Queda pendiente, en orden recomendado:

1. Completar la gestion visible de acceso en UI con acciones explicitas de revocar invitacion, revocar acceso y vincular manualmente usuario existente sin depender de `usuarioId` como proxy visual.
2. Consolidar el alta/edicion de profesionales en terminologia visible `Profesional/Profesionales` dentro de toda la pantalla y mensajes relacionados.
3. Propagar `accessStatus` y `pendingInvitation` a otras superficies que hoy lean solo `usuarioId`, en especial flujos administrativos auxiliares y cualquier selector interno que necesite mostrar estado operativo.
4. Evaluar si `POST /api/barberos/:id/access` debe mantenerse como fachada transicional o degradarse a un flujo explicitamente manual para usuarios existentes ya autenticables.
5. Centralizar la resolucion completa del profesional autenticado y continuar retirando fallback legacy sobre `Barbero.usuarioId` donde todavia quede lectura transicional.
6. Endurecer permisos y chequeos `solo lo propio` sobre los modulos operativos que todavia dependan del vinculo legacy.
7. Completar la migracion visible de copy y flujos del Owner hacia `Profesionales`, manteniendo compatibilidad tecnica interna con `barberos` y `BARBERO`.
8. Revisar si hace falta exponer auditoria o trazabilidad operativa de invitaciones y accesos en endpoints administrativos o reportes internos.