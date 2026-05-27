# Relevamiento Actual de Usuarios, Roles y Permisos

Fecha: 2026-05-27

## Resumen ejecutivo

El sistema actual separa claramente dos capas:

- `Cuenta` como capa comercial, de suscripción, branding y acceso general.
- `Barberia` como frontera operativa real de tenancy.

En el modelo vigente:

- existe un rol global real en `Usuario.platformRole` con enum `PlatformRole = USER | SUPERADMIN`;
- existe una membresía operativa por barbería en `UsuarioBarberia`;
- cada `UsuarioBarberia` admite un único campo `rol` de tipo `UserRole`;
- un mismo usuario sí puede pertenecer a varias barberías, porque puede tener varias filas en `UsuarioBarberia`;
- no existe hoy un modelo multi-rol dentro de una misma barbería;
- no existe una relación explícita `Usuario -> Barbero`; el vínculo operativo del rol `BARBERO` se resuelve por coincidencia de email entre `Usuario.email` y `Barbero.email` en la barbería y sucursal activas.

También existe un modo real de plataforma:

- el `SUPERADMIN` puede acceder a `/api/system/*`;
- el frontend soporta modo `PLATFORM_SUPERADMIN`, modo `SUPERADMIN_IMPERSONATION` y modo `OPERATIONAL`;
- el `SUPERADMIN` puede impersonar al Owner de una cuenta;
- el `SUPERADMIN` ve cuentas globales y métricas globales, pero no existe todavía una gestión global de usuarios ni una gestión de usuarios por cuenta.

La brecha principal no está en autenticación o tenancy, sino en administración de usuarios:

- no hay pantalla de usuarios por cuenta;
- no hay endpoints dedicados para listar miembros de una cuenta/barbería;
- no hay invitaciones, activación/desactivación, cambio de rol, reseteo de contraseña ni vínculo explícito usuario-barbero;
- no hay soporte estructural para múltiples roles por membership.

La recomendación de primera fase es mantener `rol` único por `UsuarioBarberia`, crear primero gestión formal de memberships por cuenta y postergar multi-rol hasta cubrir endpoints, UI, seeds y tests base.

## Mapa de modelos actuales

### Enums relevantes

Revisado en [apps/api/prisma/schema.prisma](../apps/api/prisma/schema.prisma).

- `UserRole`: `OWNER`, `ADMIN`, `BARBERO`, `CAJERO`, `STOCK`.
- `PlatformRole`: `USER`, `SUPERADMIN`.
- `TwoFactorMethod`: `TOTP`, `EMAIL`.
- No existe enum `Administrator` ni `SUPERADMIN_PLATFORM` en Prisma.
- El nombre `ADMINISTRATOR` aparece hoy como valor sintético de sesión para Superadmin al construir barberías visibles, no como enum persistido.

### Usuario

Modelo `Usuario`:

- identidad base: `id`, `nombre`, `apellido`, `email`, `passwordHash`, `activo`.
- rol global: `platformRole` con default `USER`.
- seguridad: `twoFactorEnabled`, `twoFactorMethod`, `twoFactorSecretCiphertext`, `twoFactorRecoveryCodesJson`, timestamps de 2FA.
- verificación de email: `emailVerifiedAt`, `emailVerificationHash`, timestamps de envío y expiración.
- relaciones:
  - `ownedAccount: Cuenta?`
  - `barberias: UsuarioBarberia[]`
  - `authChallenges: AuthChallenge[]`
  - `trustedDevices: TrustedDevice[]`
  - `technicalAuditLogs: TechnicalAuditLog[]`
  - relaciones de auditoría y configuración global.

Conclusión:

- sí existe rol global real de plataforma;
- sí existe soporte de 2FA, devices confiables y auditoría técnica;
- no existe relación directa a `Barbero`.

### Cuenta

Modelo `Cuenta`:

- owner comercial único por `ownerId` con `@unique`.
- contiene plan, `businessName`, `countryCode`, `slug`, estado comercial, soft delete y restore.
- relaciones:
  - `owner: Usuario`
  - `subscription: AccountSubscription?`
  - `branding: AccountBranding?`
  - `barberias: Barberia[]`
  - `barberos: Barbero[]`
  - `clientes: Cliente[]`
  - `paymentWebhookEvents`, `subscriptionChanges`, `subscriptionEvents`, `appNotifications`.

Conclusión:

- `Cuenta` no reemplaza la frontera operativa;
- funciona como capa comercial y transversal a varias barberías.

### Barberia

Modelo `Barberia`:

- frontera operativa real mediante `barberiaId`.
- puede tener `cuentaId` opcional.
- concentra la mayoría de las entidades operativas: `usuarios`, `sucursales`, `clientes`, `barberos`, `turnos`, `ventas`, `compras`, inventario, landing y notificaciones.

Conclusión:

- hoy el aislamiento operativo sigue anclado en `barberiaId`.

### Sucursal

Modelo `Sucursal`:

- cuelga de `barberiaId`.
- tiene flags operativos y públicos.
- es contexto operativo parcial para turnos, ventas, caja, barberos y clientes.

Conclusión:

- no es la frontera principal de permisos;
- sí es requerida para varias mutaciones sensibles.

### UsuarioBarberia

Modelo `UsuarioBarberia`:

- campos: `usuarioId`, `barberiaId`, `rol`, timestamps.
- constraint: `@@unique([usuarioId, barberiaId])`.

Conclusiones clave:

- un usuario puede tener varias memberships en distintas barberías;
- un usuario no puede tener más de una membership en la misma barbería;
- cada membership admite un solo `rol`;
- no existe tabla `UsuarioBarberiaRole`, `MembershipRole` ni similar.

### Barbero

Modelo `Barbero`:

- contiene `cuentaId`, `barberiaId`, `sucursalId`, datos personales y operativos.
- tiene `email`, pero no `usuarioId`.
- participa en `turnos`, `ventas`, `movimientosCaja`, `ProfessionalService`, `ProfessionalAvailability`.

Conclusión:

- no existe relación explícita persistida `Usuario -> Barbero`;
- el sistema hoy depende de un vínculo implícito por email en runtime.

### Seguridad, auditoría y sistema

Modelos revisados:

- `TechnicalAuditLog`: auditoría técnica de acciones relevantes.
- `AuthChallenge`: desafíos de TOTP y email OTP.
- `TrustedDevice`: dispositivos confiables por usuario.
- `SystemSecret` y `SystemSetting`: configuración global persistida con trazabilidad.
- `SeedBatch` y `SeedBatchEntity`: trazabilidad de seeds.

Conclusión:

- la base ya tiene suficiente soporte para seguridad fuerte y auditoría;
- no tiene todavía un modelo específico de invitaciones ni de memberships avanzadas.

## Auth, sesión y JWT

### Qué devuelve login

Revisado en [apps/api/src/modules/auth.ts](../apps/api/src/modules/auth.ts).

`POST /api/auth/login` devuelve dos formatos:

- desafío 2FA si el usuario tiene doble factor habilitado y no entra con trusted device;
- sesión completa si el login se resuelve sin desafío adicional.

La sesión serializada incluye:

- `token`
- `user`
- `barberias`
- `activeBarberiaId`
- `sucursales`
- `activeSucursalId`
- `allSucursales`
- `securitySetupRequired`
- `localSuperadminTwoFactorBypassEnabled`
- `impersonation`
- `account`
- `accessDecision`

### Qué contiene el JWT

El JWT contiene:

- `sub`
- `email`
- `barberiaId`
- `sucursalId`
- `allSucursales`
- `securitySetupRequired`
- `impersonation`
- `platformRole`

No incluye el `rol` operativo directamente. Ese rol se resuelve luego por membership al construir `request.tenant`.

### Cómo se selecciona barbería activa

Revisado en [apps/api/src/modules/barberias.ts](../apps/api/src/modules/barberias.ts) y [apps/web/src/lib/auth.tsx](../apps/web/src/lib/auth.tsx).

- `POST /barberias/seleccionar` existe sólo para `SUPERADMIN` puro.
- el backend devuelve un token nuevo con `barberiaId` y sucursal default.
- el frontend reemplaza token y luego hace `refresh()`.

Conclusión:

- el Owner no cambia de barbería activa con este endpoint;
- hoy ese cambio está pensado para Administrator/Superadmin.

### Cómo se selecciona sucursal activa

- `POST /sucursales/seleccionar` requiere sesión autenticada.
- permite `sucursalId = null` sólo si el perfil puede operar sobre todas las sucursales.
- hoy eso aplica a `SUPERADMIN` y `OWNER`.

### Cómo se resuelve `request.tenant`

Revisado en [apps/api/src/middlewares/tenant.ts](../apps/api/src/middlewares/tenant.ts).

`requireTenant` hace:

- toma `barberiaId` y `sucursalId` del JWT;
- busca membership `UsuarioBarberia` en la barbería activa;
- permite fallback especial para `SUPERADMIN` impersonando Owner;
- resuelve `effectiveRole` como `OWNER` durante impersonación o como `membership.rol` en operación normal;
- resuelve `allowAllSucursales` sólo para `SUPERADMIN` y `OWNER`;
- busca `barberoId` sólo si el rol efectivo es `BARBERO`.

`request.tenant` termina conteniendo:

- `userId`
- `accountId`
- `accountPlan`
- `barberiaId`
- `sucursalId`
- `allSucursales`
- `barberoId`
- `role`

### Qué rol efectivo llega al backend

- el backend no usa `platformRole` como rol operativo normal;
- usa `request.tenant.role`, derivado de `UsuarioBarberia` o de impersonación;
- `platformRole` sólo destraba recursos de plataforma y algunos comportamientos especiales de contexto.

### Qué datos quedan en frontend

Revisado en [apps/web/src/lib/auth.tsx](../apps/web/src/lib/auth.tsx).

El frontend persiste en `localStorage`:

- token
- usuario autenticado
- barberías visibles
- barbería activa
- sucursales activas
- `allSucursales`
- estado de seguridad
- impersonación
- cuenta comercial
- `accessDecision`

También calcula:

- `sessionMode = OPERATIONAL | PLATFORM_SUPERADMIN | SUPERADMIN_IMPERSONATION`
- `effectiveRole`
- `canAccessSystem`
- `canUseAllSucursales`
- `bypassAccountStatusRedirect`
- `showOperationalContextSelectors`
- `configurationView = FULL | SECURITY_ONLY`

### Impersonación

Sí existe.

Revisado en [apps/api/src/modules/system.ts](../apps/api/src/modules/system.ts).

- `POST /system/accounts/:accountId/impersonation/start`
- `POST /system/impersonation/stop`

Comportamiento:

- el `SUPERADMIN` entra en contexto Owner de una cuenta;
- el frontend pasa a `SUPERADMIN_IMPERSONATION`;
- el rol efectivo en frontend se fuerza a `OWNER`;
- `request.tenant.role` también pasa a `OWNER`;
- queda auditoría técnica de inicio y fin.

### Modo superadmin puro y `SECURITY_ONLY`

Sí existen.

- `PLATFORM_SUPERADMIN`: Superadmin global sin contexto operativo normal.
- `configurationView = SECURITY_ONLY`: la configuración muestra sólo seguridad para Superadmin puro.
- el frontend muestra “Modo Superadmin global” y oculta selectores operativos en ese modo.

## Roles y permisos actuales

### Roles existentes

Revisado en [packages/shared/src/index.ts](../packages/shared/src/index.ts).

Roles operativos:

- `OWNER`
- `ADMIN`
- `BARBERO`
- `CAJERO`
- `STOCK`

Rol global:

- `SUPERADMIN` en `platformRole`

### Permisos existentes

Permisos declarados:

- `dashboard`
- `appointments`
- `barbers`
- `sales`
- `services`
- `inventory`
- `cash`
- `customers`
- `purchases`
- `suppliers`
- `reports`
- `settings`

### Matriz actual

Matriz en `rolePermissions`:

| Rol | Permisos |
| --- | --- |
| OWNER | dashboard, appointments, barbers, sales, services, inventory, cash, customers, purchases, suppliers, reports, settings |
| ADMIN | dashboard, appointments, barbers, sales, services, inventory, cash, customers, purchases, suppliers, reports, settings |
| BARBERO | dashboard, appointments, sales, reports |
| CAJERO | dashboard, appointments, sales, cash, reports |
| STOCK | dashboard, inventory, purchases, suppliers, reports |

Observación:

- `OWNER` y `ADMIN` hoy son equivalentes en matriz de permisos.

### Enforcement backend

Revisado en [apps/api/src/middlewares/permissions.ts](../apps/api/src/middlewares/permissions.ts).

Patrones actuales:

- `requirePermission(permission)`
- `requireAnyPermission([...])`

Esto se apoya sólo en `request.tenant.role`.

### Enforcement frontend

Revisado en [apps/web/src/lib/permissions.ts](../apps/web/src/lib/permissions.ts), [apps/web/src/App.tsx](../apps/web/src/App.tsx) y [apps/web/src/layouts/AppSidebar.tsx](../apps/web/src/layouts/AppSidebar.tsx).

Patrones actuales:

- `RoleGate`
- `FeatureGate`
- `SuperadminGate`
- filtro de sidebar por permiso

### Permisos por endpoint

Patrones observados:

- `dashboard`: [apps/api/src/modules/dashboard.ts](../apps/api/src/modules/dashboard.ts)
- `appointments`: [apps/api/src/modules/turnos.ts](../apps/api/src/modules/turnos.ts)
- `barbers`: [apps/api/src/modules/barberos.ts](../apps/api/src/modules/barberos.ts)
- `sales`: [apps/api/src/modules/ventas.ts](../apps/api/src/modules/ventas.ts)
- `services`: [apps/api/src/modules/servicios.ts](../apps/api/src/modules/servicios.ts)
- `inventory`: [apps/api/src/modules/productos.ts](../apps/api/src/modules/productos.ts) y [apps/api/src/modules/inventario.ts](../apps/api/src/modules/inventario.ts)
- `cash`: [apps/api/src/modules/movimientos-caja.ts](../apps/api/src/modules/movimientos-caja.ts)
- `customers`: [apps/api/src/modules/clientes.ts](../apps/api/src/modules/clientes.ts)
- `purchases`: [apps/api/src/modules/compras.ts](../apps/api/src/modules/compras.ts)
- `suppliers`: [apps/api/src/modules/proveedores.ts](../apps/api/src/modules/proveedores.ts)
- `settings`: [apps/api/src/modules/landing.ts](../apps/api/src/modules/landing.ts) y configuración/branch management.

### Permisos por menú

Sidebar actual:

- Top level: Dashboard, Turnos, Solicitudes, Barberos.
- Agrupados: Ventas, Servicios, Productos, Caja, Clientes, Compras, Proveedores.
- Bottom: Notificaciones, Reportes, Referidos, Configuración.
- Sistema: bloque exclusivo para Superadmin.

### Divergencias UI vs API

Se detectan divergencias intencionales:

- `CAJERO` no ve menú dedicado de clientes en sidebar porque requiere `customers`, pero sí puede usar lookup de clientes en API mediante `requireAnyPermission(['customers', 'appointments', 'sales', 'cash'])`.
- `CAJERO` tampoco tiene permiso `services`, pero puede leer servicios vía lookup en módulos operativos.
- `BARBERO` tiene permiso `reports`, pero la UI de reportes usa además una capa extra (`resolveInsightsRole`) para modular qué reportes ve.

Conclusión:

- la API permite lookups operativos más amplios que el menú visible;
- esto no es necesariamente un bug, pero debe quedar explícito en una futura estrategia de usuarios.

## Superadmin / Administrator

### Qué está implementado

- rol global real `SUPERADMIN` en `Usuario.platformRole`.
- middleware dedicado `requireSuperadmin` en [apps/api/src/middlewares/platform.ts](../apps/api/src/middlewares/platform.ts).
- rutas `/api/system/*`.
- seed dedicada en [apps/api/prisma/seed-superadmin.ts](../apps/api/prisma/seed-superadmin.ts).
- script de promoción en [apps/api/src/scripts/promote-superadmin.ts](../apps/api/src/scripts/promote-superadmin.ts).
- vistas frontend `Sistema`:
  - Estado
  - Cuentas
  - Planes
  - Versiones
  - Variables de entorno
  - Backups
  - Alertas
  - Auditoría
  - Referidos
- impersonación Owner con auditoría.

### Qué falta

- pantalla global de usuarios;
- endpoint `/api/system/users` o equivalente;
- gestión global de memberships;
- política explícita de Administrator separada de `SUPERADMIN` en nomenclatura técnica;
- listado global de usuarios por cuenta;
- operaciones administrativas sobre usuarios finales.

### Nota de terminología

Funcionalmente el rol de plataforma ya existe, pero el nombre técnico persistido hoy es `SUPERADMIN`, no `Administrator`.

## Estado de usuarios por cuenta

### Lo que sí existe

- el Owner queda modelado como `Cuenta.ownerId`.
- la barbería tiene memberships `UsuarioBarberia`.
- hay CRUD de `Barbero`, que no es lo mismo que gestión de usuarios.
- hay configuración de barberías y sucursales.

### Lo que no existe

No se encontró:

- pantalla de usuarios de la cuenta;
- endpoints para listar usuarios de una cuenta/barbería;
- invitaciones de usuario;
- cambio de rol de membership desde API/UI;
- activar/desactivar usuarios por cuenta;
- reenviar invitación;
- reseteo administrativo de contraseña;
- vincular usuario con barbero de forma explícita;
- protección específica “Owner no puede crear superadmins” porque directamente no hay flujo de gestión de usuarios.

### Validación de aislamiento

El aislamiento principal sigue estando en:

- `requireTenant`
- `barberiaId`
- membership `UsuarioBarberia`

Eso hoy protege bien la operación, pero no reemplaza un módulo de administración de usuarios.

## Estado del rol BARBERO

### Relación Usuario -> Barbero

No existe `usuarioId` en `Barbero` ni tabla `UsuarioBarbero`.

El vínculo actual se resuelve en `tenant.ts` así:

- si el rol efectivo es `BARBERO`, el middleware busca un `Barbero` activo en la barbería y sucursal activas cuyo `email` coincida con `request.authUser.email`.

Consecuencias:

- el vínculo depende de consistencia de email;
- no soporta bien escenarios de múltiples perfiles o cambios de email desacoplados;
- no es una relación robusta para futuras capacidades multi-rol.

### Filtros operativos de BARBERO

Implementado hoy:

- `GET /barberos`: devuelve sólo el barbero propio.
- `GET /turnos`: filtra por `barberoId` propio.
- `POST /turnos`: impide crear turnos para otro barbero.
- `GET /ventas`: filtra por `barberoId` propio.
- `GET /dashboard`: filtra movimientos, turnos y ventas a lo propio.
- solicitudes públicas en `landing.ts`: si el rol es `BARBERO`, filtra por `request.tenant.barberoId` y prohíbe operar solicitudes de otros barberos.

### UI del BARBERO

Visto hoy:

- ve Dashboard.
- ve Turnos.
- ve Ventas.
- ve Reportes con módulo acotado por `resolveInsightsRole`.
- no existe una pantalla nombrada “Mi agenda” o “Mis turnos”; la restricción es por datos, no por una UI dedicada.

### Brechas BARBERO

- vínculo con `Barbero` es implícito por email.
- no hay vista explícita de “Mi perfil de usuario”.
- la UX no expone claramente qué es “lo mío” frente a “lo de la barbería”; la restricción está más en backend que en el lenguaje de la UI.

## Estado del rol CAJERO

### Permisos actuales

`CAJERO` tiene:

- `dashboard`
- `appointments`
- `sales`
- `cash`
- `reports`

### Qué puede usar

Backend y pruebas muestran que `CAJERO`:

- puede ver caja diaria;
- puede operar ventas;
- puede usar lookups operativos de servicios y clientes;
- no puede crear clientes;
- no tiene permisos de `settings`;
- no tiene permisos de `barbers`;
- no tiene permisos de `customers` como gestión.

### Qué ve en UI

Por sidebar y rutas:

- ve Dashboard;
- ve Turnos;
- ve Ventas;
- ve Caja;
- ve Reportes;
- no ve Barberos;
- no ve Configuración;
- no ve Referidos;
- no ve Sistema.

### Brechas CAJERO

- el modelo conceptual no soporta coexistencia de `CAJERO + ADMIN` dentro de la misma membership;
- hoy habría que elegir un único rol más amplio o crear un rol nuevo;
- la UI y API ya distinguen lookup operativo de gestión, lo que puede servir en una futura estrategia híbrida.

## Múltiples roles por usuario

### Estado actual

Respuestas directas:

- ¿Un usuario puede tener varias memberships en distintas barberías? Sí.
- ¿Un usuario puede tener más de un rol dentro de la misma barbería? No.
- ¿`UsuarioBarberia` tiene un campo role único? Sí, `rol: UserRole`.
- ¿Existe tabla de roles múltiples? No.

### Alternativas evaluadas

#### A) Mantener rol único por `UsuarioBarberia`

Ventajas:

- mínimo impacto en backend, frontend, tests y seeds;
- mantiene simple `requireTenant` y `canAccessPermission`.

Desventajas:

- obliga a crear roles cada vez más combinados;
- no resuelve bien casos `CAJERO + ADMIN`, `BARBERO + CAJERO`, `ADMIN + STOCK`.

#### B) Multi-rol por `UsuarioBarberia` con tabla adicional

Ventajas:

- modela mejor los casos reales;
- separa membership de capabilities.

Desventajas:

- impacta Prisma, JWT indirectamente, middleware, UI, seeds y toda la suite de tests;
- obliga a estrategia de migración y compatibilidad.

#### C) Rol principal + permisos extra explícitos

Ventajas:

- incremental;
- conserva compatibilidad con `rol` actual;
- cubre casos puntuales sin migrar a multi-rol completo.

Desventajas:

- introduce dos capas de autorización;
- puede derivar en overrides difíciles de auditar si no se define bien.

#### D) Híbrido: rol principal + capability overrides

Ventajas:

- es la alternativa incremental más flexible;
- permite mantener la semántica de rol base y abrir permisos extra bien acotados.

Desventajas:

- requiere diseño claro de precedence;
- aumenta complejidad de UI y de explicación al usuario.

### Recomendación técnica actual

No migrar todavía a multi-rol puro.

Primero conviene:

- formalizar gestión de memberships;
- formalizar vínculo explícito usuario-barbero;
- cubrir tests mínimos de auth, tenant y permisos;
- recién después decidir entre C o D como transición, dejando B para una fase posterior si realmente hace falta.

## Interfaces existentes

### Pantallas presentes

Revisadas en [apps/web/src/App.tsx](../apps/web/src/App.tsx), [apps/web/src/layouts/AppSidebar.tsx](../apps/web/src/layouts/AppSidebar.tsx) y páginas asociadas.

Pantallas identificadas:

- Login
- Register
- Dashboard
- Turnos
- Clientes
- Barberos
- Servicios
- Productos / Inventario
- Proveedores
- Compras
- Ventas
- Caja diaria / Caja mensual
- Reportes
- Configuración
- Solicitudes públicas
- Referidos
- Notificaciones
- Sistema (varias pantallas globales)

No existe pantalla dedicada de usuarios.

### Qué ve cada perfil

#### Owner

- prácticamente toda la operación de tenant;
- configuración;
- todas las sucursales;
- referidos;
- reportes;
- no ve sistema global.

#### Admin

- misma matriz de permisos que Owner;
- en configuración hoy puede ver y gestionar varias secciones operativas;
- no tiene `allSucursales` automático como Owner.

#### Barbero

- dashboard, turnos, ventas, reportes;
- datos filtrados a lo propio;
- no ve configuración ni sistema.

#### Cajero

- dashboard, turnos, ventas, caja, reportes;
- no ve configuración ni sistema.

#### Stock

- dashboard, inventario, compras, proveedores, reportes;
- no ve ventas ni turnos.

#### Superadmin / Administrator de plataforma

- modo Superadmin global;
- panel Sistema;
- cuentas globales;
- planes, versiones, variables de entorno, backups, alertas, auditoría y referidos;
- no hay vista global de usuarios.

### Qué falta para una interfaz clara de usuarios

- página “Usuarios” por cuenta;
- página global “Usuarios” para Superadmin;
- estado de membership visible;
- relación visible usuario-barbero;
- edición de rol y estado del usuario;
- diferenciación visual clara entre perfil de usuario y perfil operativo de barbero.

## Endpoints existentes relevantes

### Auth y sesión

- `POST /api/auth/register`
- `POST /api/auth/login`
- `GET /api/auth/me`
- `GET /api/auth/security`
- `POST /api/auth/2fa/setup/totp/start`
- `POST /api/auth/2fa/setup/totp/confirm`
- `POST /api/auth/2fa/email/enable`
- `POST /api/auth/2fa/recovery-codes/regenerate`
- `POST /api/auth/2fa/disable`
- `POST /api/auth/2fa/verify`
- `POST /api/auth/2fa/email/resend`
- `DELETE /api/auth/trusted-devices/:id`
- `POST /api/auth/email-verification/send`
- `POST /api/auth/email-verification/confirm`

### Contexto operativo

- `POST /api/barberias/seleccionar`
- `POST /api/sucursales/seleccionar`

### Superadmin / sistema

- `GET /api/system/health`
- `GET /api/system/version`
- `GET /api/system/subscriptions`
- `POST /api/system/accounts/:accountId/impersonation/start`
- `POST /api/system/impersonation/stop`
- `POST /api/system/accounts/:accountId/restore`
- más endpoints de planes, backups, alertas, SMTP, Mercado Pago y auditoría.

### Gestión de usuarios

No se encontraron endpoints dedicados de:

- usuarios de cuenta;
- memberships;
- invitaciones;
- cambio de rol;
- activación/desactivación;
- vínculo usuario-barbero.

## Tests actuales

### Tests identificados

Backend:

- `auth.access.test.ts`
- `auth.register.test.ts`
- `auth.permissions.test.ts`
- `auth.two-factor.test.ts`
- `system.access.test.ts`
- `context.branch-selection.test.ts`
- además pruebas relacionadas en pagos, landing, backups y referidos.

Frontend:

- `App.test.tsx`
- `PublicBookingRequestsPage.test.tsx`
- tests de notificaciones.

### Qué cubren hoy

- login y `accessDecision` por estado comercial;
- visibilidad/filtro BARBERO sobre barberos, turnos y ventas;
- restricciones de CAJERO y STOCK;
- acceso a sistema para Superadmin;
- impersonación;
- selección de sucursal y modo todas las sucursales;
- 2FA.

### Brechas de tests

- no hay tests de gestión de usuarios porque la funcionalidad no existe;
- no hay tests frontend por rol para sidebar/rutas privadas;
- no hay tests de Owner administrando memberships;
- no hay tests de vínculo explícito usuario-barbero;
- no hay test de matriz completa rol -> endpoint;
- no hay tests de divergencia controlada entre UI y API.

### Tests mínimos recomendados antes de implementar cambios

- owner lista sólo usuarios de su cuenta;
- owner no ve ni modifica usuarios de otra cuenta;
- owner no puede asignar `platformRole = SUPERADMIN`;
- BARBERO sólo ve perfil y operación propia;
- ADMIN/OWNER gestionan memberships correctamente;
- vínculo usuario-barbero explícito se respeta en tenant y filtros;
- Superadmin ve cuentas y usuarios globales sin romper aislamiento operativo;
- permisos efectivos con overrides o nuevo modelo siguen respetando `barberiaId`.

## Riesgos

- romper aislamiento por `barberiaId` si la futura gestión de usuarios se apoya sólo en `Cuenta`.
- mezclar `Cuenta` con `Barberia` y terminar autorizando operación cruzada.
- usar `Sucursal` como frontera principal de permisos demasiado temprano.
- permitir que Owner edite usuarios de otra cuenta mediante endpoints globales mal filtrados.
- seguir dependiendo del match `Usuario.email == Barbero.email` para el rol BARBERO.
- duplicar lógica de permisos en frontend y backend sin una fuente clara de verdad.
- confiar en el frontend para esconder acciones sin enforcement backend.
- introducir multi-rol sin estrategia de migración, seeds y compatibilidad de tests.
- romper usuarios demo, seed de superadmin o scripts de bootstrap.

## Brechas principales

- falta gestión formal de usuarios por cuenta.
- falta gestión global de usuarios para Superadmin.
- falta relación explícita `Usuario <-> Barbero`.
- `OWNER` y `ADMIN` hoy son equivalentes en permisos.
- no existe soporte de múltiples roles por membership.
- el nombre técnico `SUPERADMIN` todavía no está alineado con la terminología objetivo `Administrator`.
- la UI no expresa claramente perfiles “mi perfil / mi agenda / mis ventas”; depende más del filtro backend.

## Recomendaciones

### Recomendación de primera fase

Primera fase recomendada:

- no tocar Prisma aún para multi-rol;
- crear modelo funcional de gestión de memberships alrededor de `UsuarioBarberia` existente;
- introducir módulo de usuarios por cuenta con rol único inicial;
- introducir vínculo explícito `Usuario -> Barbero` en una fase posterior inmediata;
- mantener `SUPERADMIN` como nombre técnico interno hasta definir migración de nomenclatura.

### Recomendación sobre modelo de roles

Orden sugerido:

1. Consolidar gestión de usuarios con `rol` único por membership.
2. Separar claramente usuario, membership y perfil barbero.
3. Agregar tests de seguridad y tenancy.
4. Recién entonces evaluar `rol principal + capabilities extra` como camino incremental.

## Plan incremental de implementación

### Fase 0: consolidación y visibilidad

- definir vocabulario oficial en código y docs: `PlatformRole SUPERADMIN` como implementación actual de `Administrator`.
- documentar diferencias entre `Cuenta`, `Barberia`, `Sucursal`, `UsuarioBarberia`, `Barbero`.
- acordar explícitamente que la frontera operativa sigue siendo `barberiaId`.

### Fase 1: gestión básica de usuarios por cuenta

- agregar endpoints de listado de usuarios por barbería/cuenta basados en `UsuarioBarberia`.
- agregar pantalla de usuarios para Owner/Admin.
- permitir alta, baja lógica y cambio de rol único por membership.
- bloquear cualquier cambio de `platformRole` desde flujos de tenant.

### Fase 2: vínculo explícito usuario-barbero

- diseñar relación formal entre `Usuario` y `Barbero`.
- migrar filtros de BARBERO desde match por email a vínculo explícito.
- agregar pruebas de consistencia de agenda, ventas y solicitudes públicas.

### Fase 3: administración global de usuarios

- agregar listado global de usuarios para Superadmin.
- mostrar memberships por barbería y cuenta.
- permitir auditoría y soporte sin mezclar permisos operativos.

### Fase 4: extensión de capacidades

- evaluar `role principal + capability overrides` como transición.
- sólo si la necesidad persiste, evaluar una tabla multi-rol real.

## Archivos revisados

- [apps/api/prisma/schema.prisma](../apps/api/prisma/schema.prisma)
- [apps/api/src/modules/auth.ts](../apps/api/src/modules/auth.ts)
- [apps/api/src/middlewares/auth.ts](../apps/api/src/middlewares/auth.ts)
- [apps/api/src/middlewares/tenant.ts](../apps/api/src/middlewares/tenant.ts)
- [apps/api/src/middlewares/permissions.ts](../apps/api/src/middlewares/permissions.ts)
- [apps/api/src/middlewares/platform.ts](../apps/api/src/middlewares/platform.ts)
- [apps/api/src/modules/barberias.ts](../apps/api/src/modules/barberias.ts)
- [apps/api/src/modules/barberos.ts](../apps/api/src/modules/barberos.ts)
- [apps/api/src/modules/turnos.ts](../apps/api/src/modules/turnos.ts)
- [apps/api/src/modules/ventas.ts](../apps/api/src/modules/ventas.ts)
- [apps/api/src/modules/landing.ts](../apps/api/src/modules/landing.ts)
- [apps/api/src/modules/dashboard.ts](../apps/api/src/modules/dashboard.ts)
- [apps/api/src/modules/system.ts](../apps/api/src/modules/system.ts)
- [apps/api/prisma/seed-superadmin.ts](../apps/api/prisma/seed-superadmin.ts)
- [apps/api/src/scripts/promote-superadmin.ts](../apps/api/src/scripts/promote-superadmin.ts)
- [apps/api/src/modules/auth.access.test.ts](../apps/api/src/modules/auth.access.test.ts)
- [apps/api/src/modules/auth.permissions.test.ts](../apps/api/src/modules/auth.permissions.test.ts)
- [apps/api/src/modules/auth.two-factor.test.ts](../apps/api/src/modules/auth.two-factor.test.ts)
- [apps/api/src/modules/system.access.test.ts](../apps/api/src/modules/system.access.test.ts)
- [apps/api/src/modules/context.branch-selection.test.ts](../apps/api/src/modules/context.branch-selection.test.ts)
- [packages/shared/src/index.ts](../packages/shared/src/index.ts)
- [apps/web/src/lib/auth.tsx](../apps/web/src/lib/auth.tsx)
- [apps/web/src/lib/permissions.ts](../apps/web/src/lib/permissions.ts)
- [apps/web/src/lib/insights.ts](../apps/web/src/lib/insights.ts)
- [apps/web/src/App.tsx](../apps/web/src/App.tsx)
- [apps/web/src/layouts/AppLayout.tsx](../apps/web/src/layouts/AppLayout.tsx)
- [apps/web/src/layouts/AppSidebar.tsx](../apps/web/src/layouts/AppSidebar.tsx)
- [apps/web/src/pages/LoginPage.tsx](../apps/web/src/pages/LoginPage.tsx)
- [apps/web/src/pages/ConfiguracionPage.tsx](../apps/web/src/pages/ConfiguracionPage.tsx)
- [apps/web/src/pages/SystemAccountsPage.tsx](../apps/web/src/pages/SystemAccountsPage.tsx)
- [apps/web/src/App.test.tsx](../apps/web/src/App.test.tsx)
- [apps/web/src/pages/PublicBookingRequestsPage.test.tsx](../apps/web/src/pages/PublicBookingRequestsPage.test.tsx)