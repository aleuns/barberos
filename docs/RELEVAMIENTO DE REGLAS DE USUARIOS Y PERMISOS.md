# Relevamiento Correctivo Barber Manager - Barbería como tenant operativo y Sucursal como capa parcial

## 1. Resumen ejecutivo
Se confirma que hoy conviven dos selectores de contexto distintos. Por un lado, existe el cambio de barbería activa mediante `activeBarberiaId`, `selectBarberia(...)` y `POST /barberias/seleccionar`, que sigue siendo el mecanismo que cambia el tenant operativo real. Por otro lado, también existe un selector real de sucursal activa mediante `activeSucursalId`, `selectSucursal(...)` y `POST /sucursales/seleccionar`, que reemite el JWT dentro de la misma barbería activa. La evidencia principal está en `apps/web/src/layouts/AppLayout.tsx`, `apps/web/src/lib/auth.tsx`, `apps/api/src/modules/barberias.ts` y `apps/api/src/middlewares/tenant.ts`.

También se confirma que `barberiaId` sigue siendo la frontera principal de seguridad operativa actual. Turnos, ventas, caja, clientes, barberos, servicios, productos, proveedores y compras se leen o validan principalmente por `barberiaId`, aunque varios módulos ya usan `sucursalId` como contexto operativo adicional. Por eso, la conclusión correctiva actualizada es: por ahora no conviene tratar Sucursal como capa funcional completa del sistema. Sí debe tratarse como una capa operativa parcial ya existente, pero todavía subordinada a `barberiaId` y sin cobertura homogénea en permisos, aislamiento y todos los dominios.

Riesgos principales:
- La documentación vieja todavía mezcla el selector de barbería con el selector de sucursal.
- `sucursalId` ya se elige explícitamente en sesión, pero no gobierna de forma homogénea todos los módulos.
- El backend ya tiene una primera capa de permisos por rol sobre endpoints operativos, pero todavía no existe restricción por `barberoId` propio.
- No existe vínculo `usuario -> barbero`, por lo que el rol `BARBERO` no puede quedar correctamente acotado a “lo mío”.
- No existe `SUPERADMIN_PLATFORM`, `/platform`, ni slice de plataforma.

Recomendaciones prioritarias:
- Corregir el entendimiento del modelo: hoy existen cambio de barbería activa y cambio de sucursal activa, pero cumplen funciones distintas.
- Mantener `barberiaId` como clave de aislamiento.
- Eliminar del relevamiento anterior toda afirmación que niegue la existencia del selector real de sucursal.
- No modelar todavía permisos por sucursal, `user_branch_access` ni una autonomía completa de `Sucursal` hasta que exista diseño funcional de punta a punta.

## 2. Hipótesis revisada y conclusión

| Hipótesis | Estado | Evidencia | Comentario |
|---|---|---|---|
| El combo visible cambia Barbería y no Sucursal | Confirmada | `apps/web/src/layouts/AppLayout.tsx`, `apps/web/src/lib/auth.tsx`, `apps/api/src/modules/barberias.ts` | El selector usa `activeBarberiaId` y `selectBarberia` |
| El JWT se reemite al cambiar Barbería | Confirmada | `apps/api/src/modules/barberias.ts` | `POST /barberias/seleccionar` firma un nuevo token con otra `barberiaId` |
| El cambio de Barbería valida membership | Confirmada | `apps/api/src/modules/barberias.ts` | Busca `usuarioId + barberiaId` antes de aceptar el cambio |
| `barberiaId` es la frontera principal de seguridad | Confirmada | `apps/api/src/middlewares/tenant.ts`, `apps/api/src/modules/turnos.ts`, `apps/api/src/modules/ventas.ts` | La mayoría de los módulos operativos filtran por `request.tenant.barberiaId` |
| El sistema es realmente multi-barbería | Confirmada | `apps/api/prisma/schema.prisma`, `apps/api/src/modules/barberias.ts`, `apps/api/src/modules/auth.ts` | Un usuario puede tener varias memberships en `UsuarioBarberia` |
| Barbería = Account = Tenant | Parcial | `apps/api/prisma/schema.prisma`, `apps/api/src/middlewares/tenant.ts`, `apps/api/src/modules/auth.ts` | Funcionalmente el tenant operativo es `barberiaId`, pero existe `Cuenta` como entidad comercial separada |
| Existe un concepto real de Sucursal separado y activo | Confirmada | `apps/web/src/layouts/AppLayout.tsx`, `apps/web/src/lib/auth.tsx`, `apps/api/src/modules/barberias.ts`, `apps/api/src/middlewares/tenant.ts` | Ya existe selector real de sucursal y contexto de sesión asociado |
| Sucursal ya es una capa funcional completa | Rechazada | `apps/api/src/middlewares/tenant.ts`, `apps/api/src/modules/productos.ts`, `apps/api/src/modules/proveedores.ts`, `apps/api/src/modules/inventario.ts` | Ya es una capa operativa parcial, pero no gobierna todavía todo el sistema |
| Turnos, ventas, caja, clientes, barberos, servicios y productos dependen de `barberiaId` | Confirmada | `apps/api/src/modules/turnos.ts`, `apps/api/src/modules/ventas.ts`, `apps/api/src/modules/clientes.ts`, `apps/api/src/modules/barberos.ts`, `apps/api/src/modules/servicios.ts`, `apps/api/src/modules/productos.ts`, `apps/api/src/modules/movimientos-caja.ts` | Es el patrón dominante en backend |
| El rol BARBER debería filtrar por `barberiaId + barberoId` | Parcial | `apps/api/prisma/schema.prisma`, `apps/api/src/modules/barberos.ts` | Es correcto como objetivo, pero hoy no puede hacerse bien porque no existe vínculo login-barbero |
| El futuro `SUPERADMIN_PLATFORM` sería el único rol global | Parcial | `apps/api/prisma/schema.prisma`, `apps/web/src/App.tsx`, `apps/api/src/routes/index.ts` | No existe hoy, pero es consistente con el diseño deseable |

## 3. Evidencia del selector actual
### Archivos revisados
- `apps/web/src/layouts/AppLayout.tsx`
- `apps/web/src/lib/auth.tsx`
- `apps/api/src/modules/barberias.ts`
- `apps/api/src/middlewares/tenant.ts`

### `activeSucursalId`
Se guarda en el estado de auth del frontend en `apps/web/src/lib/auth.tsx`. También se persiste en `localStorage` dentro del estado general de auth.

### `selectSucursal`
`selectSucursal(sucursalId)` hace `POST /sucursales/seleccionar`, guarda el nuevo token, actualiza `activeSucursalId`, respeta `allSucursales` cuando corresponde y luego hace `refresh()`. Está en `apps/web/src/lib/auth.tsx`.

### `activeBarberiaId`
Se guarda en el estado de auth del frontend en `apps/web/src/lib/auth.tsx`. También se persiste en `localStorage` dentro del estado general de auth.

### `selectBarberia`
`selectBarberia(barberiaId)` hace `POST /barberias/seleccionar`, guarda el nuevo token, actualiza `activeBarberiaId` y luego hace `refresh()`. Está en `apps/web/src/lib/auth.tsx`.

### `POST /barberias/seleccionar`
Recibe `barberiaId`, valida que el usuario tenga membership en esa barbería y que la barbería esté activa. Después firma un nuevo JWT con esa `barberiaId`. Está en `apps/api/src/modules/barberias.ts`.

### `POST /sucursales/seleccionar`
Recibe `sucursalId`, valida que la sucursal pertenezca a la barbería activa y reemite el JWT manteniendo `barberiaId` y cambiando `sucursalId` o `allSucursales` según el caso. Está en `apps/api/src/modules/barberias.ts`.

### Reemisión de JWT
Confirmada en `apps/api/src/modules/barberias.ts` y `apps/api/src/modules/auth.ts`.

### Texto visible actual
La UI hoy distingue “Cuenta activa” y “Sucursal activa”. Esa parte ya refleja el código actual, pero la documentación previa había quedado vieja al asumir que la palabra “Sucursal” siempre escondía un cambio de barbería. La evidencia visible está en:
- `apps/web/src/layouts/AppLayout.tsx`
- `apps/web/src/shared/i18n/locales/es-AR.json`
- `apps/web/src/pages/ConfiguracionPage.tsx`
- `apps/web/src/pages/TurnosPage.tsx`

### Recomendación de copy
Si se mantiene el modelo actual, el copy debe preservar la diferencia entre:
- “Cuenta activa” o “Barbería activa” para el tenant operativo
- “Sucursal activa” para el contexto operativo interno de agenda, ventas y caja

No conviene volver a colapsar ambos conceptos en una sola etiqueta.

## 4. Nomenclatura real del sistema
La conclusión correcta es más precisa que la hipótesis inicial:

- Operativamente, `barberiaId` es el tenant efectivo.
- Comercialmente, existe `Cuenta` como entidad separada para plan, branding y suscripción.
- Por lo tanto, “Barbería = Account = Tenant” es verdadero solo a nivel funcional de aislamiento, no a nivel exacto del modelo de datos.

Evidencia:
- `apps/api/prisma/schema.prisma`
- `apps/api/src/modules/auth.ts`
- `apps/api/src/middlewares/tenant.ts`

Recomendación:
- No introducir otra entidad `Account` o `Tenant`.
- Respetar la nomenclatura actual del código.
- Hablar de “barbería activa” para tenancy operativa.
- Mantener `Cuenta` solo como agregado comercial ya existente.

## 5. Login, JWT y barbería activa
### Cómo funciona login
`POST /auth/login` valida credenciales, carga memberships y devuelve:
- `token`
- `barberias`
- `activeBarberiaId`
- `account`
- `accessDecision`

Evidencia en `apps/api/src/modules/auth.ts`.

### Qué contiene el token
El JWT contiene:
- `sub`
- `email`
- `barberiaId`

Evidencia en `apps/api/src/modules/auth.ts`, `apps/api/src/middlewares/auth.ts` y `packages/shared/src/index.ts`.

### Cómo se cambia barbería activa
Frontend:
- usa `activeBarberiaId`
- llama `selectBarberia(barberiaId)`

Backend:
- valida membership en `POST /barberias/seleccionar`
- reemite token con nueva `barberiaId`

### Cómo se valida acceso o membership
Antes de cambiar la barbería, backend busca en `UsuarioBarberia` por `usuarioId + barberiaId`. Si no existe o la barbería no está activa, rechaza el cambio. Está en `apps/api/src/modules/barberias.ts`.

### Cómo se determina `barberiaId` en backend
Se toma del JWT verificado en `apps/api/src/middlewares/auth.ts`. Luego `requireTenant` resuelve membership y rellena `request.tenant` en `apps/api/src/middlewares/tenant.ts`.

### Riesgos
- El frontend manda `x-barberia-id`, pero no se encontró consumo real en backend. Eso reduce el riesgo de spoofing por header.
- El token no lleva rol efectivo ni `barberoId`.
- La sucursal activa ya existe, pero su alcance funcional todavía es desigual entre módulos.

## 6. Roles y permisos actuales
### Roles existentes
En `apps/api/prisma/schema.prisma`:
- `OWNER`
- `ADMIN`
- `BARBERO`
- `CAJERO`
- `STOCK`

También se reflejan en `packages/shared/src/index.ts`.

### Matriz efectiva de permisos por rol
Fuente actual: `packages/shared/src/index.ts` en `rolePermissions`.

- `OWNER`: `dashboard`, `appointments`, `barbers`, `sales`, `services`, `inventory`, `cash`, `customers`, `purchases`, `suppliers`, `reports`, `settings`
- `ADMIN`: `dashboard`, `appointments`, `barbers`, `sales`, `services`, `inventory`, `cash`, `customers`, `purchases`, `suppliers`, `reports`, `settings`
- `BARBERO`: `dashboard`, `appointments`, `sales`, `reports`
- `CAJERO`: `dashboard`, `appointments`, `sales`, `cash`, `reports`
- `STOCK`: `dashboard`, `inventory`, `purchases`, `suppliers`, `reports`

### Perfil público y landing pública
El acceso público no usa ningún rol de `UsuarioBarberia`.

Estado actual verificado:

- Las rutas públicas se registran primero en `apps/api/src/routes/index.ts` mediante `registerPublicRoutes(app)`.
- La landing pública se sirve desde `GET /api/public/landing/by-slug/:slug` en `apps/api/src/modules/public.ts`.
- Esa ruta no usa `requireAuth`, `requireTenant` ni `requirePermission`.
- Por lo tanto, una persona en modo público no visualiza la landing por permisos internos ni por membership: la visualiza como visitante anónimo.
- El filtro real no es por rol, sino por publicación y plan:
   - la landing debe existir y tener `enabled=true`
   - la barbería debe estar activa
   - la cuenta debe estar activa
   - el plan debe tener feature `ACCOUNT_LANDING`
- Si además hay reservas públicas, la disponibilidad y la creación de reservas dependen de:
   - `bookingEnabled=true`
   - feature `PUBLIC_BOOKING`
   - modo `CALENDAR` para consultar disponibilidad o crear turno
   - en modo `WHATSAPP`, la landing se ve igual, pero no crea turno y deriva la conversación a WhatsApp

Conclusión práctica:

- `OWNER`, `ADMIN`, `BARBERO`, `CAJERO` y `STOCK` aplican al backoffice autenticado.
- El perfil público no tiene permisos operativos.
- El visitante público solo puede ver lo que `serializeLanding(...)` expone desde `apps/api/src/modules/public.ts`.

### Roles faltantes contra el objetivo
- `SUPERADMIN_PLATFORM`: no existe
- `RECEPTION`: no existe, el equivalente más cercano es `CAJERO`
- `BARBER`: no existe como nombre, hoy es `BARBERO`

### Dónde se asignan
La asignación visible actual se hace en `UsuarioBarberia`. Por ejemplo, al crear una barbería se crea membership `OWNER` en `apps/api/src/modules/barberias.ts`.

### Dónde se consumen
- Backend: el rol llega a `request.tenant.role` y ya gobierna acceso a endpoints operativos mediante `apps/api/src/middlewares/permissions.ts`, consumiendo la política compartida definida en `packages/shared/src/index.ts`.
- Frontend: el rol ya gobierna visibilidad de menú y acceso de rutas en `apps/web/src/App.tsx`, `apps/web/src/layouts/AppSidebar.tsx` y `apps/web/src/lib/permissions.ts`. Configuración sigue mostrando el rol en `apps/web/src/pages/ConfiguracionPage.tsx`.

### Brechas
- Ya existe protección de rutas por rol en backend para el perímetro operativo principal.
- Frontend y backend ya comparten la misma matriz de permisos, pero sigue faltando granularidad por `barberoId` propio para `BARBERO`.
- No hay permisos por sucursal.
- No hay filtro especial para `BARBERO`.
- No existe superadmin.

## 7. Revisión de entidades principales

| Entidad | Tabla/modelo/archivo | Tiene `barberiaId` | Tiene `sucursalId` | Filtra por `barberiaId` | Riesgo | Recomendación |
|---|---|---:|---:|---:|---|---|
| Usuario | `apps/api/prisma/schema.prisma` `Usuario` | No | No | N/A | Medio | Mantener membership como fuente de acceso |
| Barbería | `apps/api/prisma/schema.prisma` `Barberia` | N/A | No | Sí vía selección | Bajo | Mantener como frontera operativa |
| Membresía | `apps/api/prisma/schema.prisma` `UsuarioBarberia` | Sí | No | Sí | Bajo | Mantener como control de acceso |
| Barbero | `apps/api/prisma/schema.prisma`, `apps/api/src/modules/barberos.ts` | Sí | Sí | Sí | Alto | Agregar luego vínculo con usuario |
| Cliente | `apps/api/prisma/schema.prisma`, `apps/api/src/modules/clientes.ts` | Sí | Sí | Sí | Medio | Mantener foco en `barberiaId` |
| Turno | `apps/api/prisma/schema.prisma`, `apps/api/src/modules/turnos.ts` | Sí | Sí | Sí | Medio | No volver obligatorio `sucursalId` funcional por ahora |
| Servicio | `apps/api/prisma/schema.prisma`, `apps/api/src/modules/servicios.ts` | Sí | No | Sí | Bajo | Mantener |
| Producto | `apps/api/prisma/schema.prisma`, `apps/api/src/modules/productos.ts` | Sí | No | Sí | Bajo | Mantener |
| Venta | `apps/api/prisma/schema.prisma`, `apps/api/src/modules/ventas.ts` | Sí | Sí | Sí | Medio | Mantener filtro por `barberiaId`; no sobreinterpretar `sucursalId` |
| VentaItem | `apps/api/prisma/schema.prisma` `VentaItem` | No directo | No | Sí a través de `Venta` | Bajo | Mantener |
| MovimientoCaja | `apps/api/prisma/schema.prisma`, `apps/api/src/modules/movimientos-caja.ts` | Sí | Sí | Sí | Medio | Mantener corte por `barberiaId` |
| Compra | `apps/api/prisma/schema.prisma` | Sí | No | Sí | Bajo | Mantener |
| Proveedor | `apps/api/prisma/schema.prisma` | Sí | No | Sí | Bajo | Mantener |
| Planes/abonos | `apps/api/prisma/schema.prisma` `Cuenta`, `AccountSubscription` | No `barberiaId` directo | No | No operativo | Bajo | Mantenerlos como capa comercial |

## 8. Turnos
El modelo `Turno` tiene `barberiaId` y `sucursalId` en `apps/api/prisma/schema.prisma`. Sin embargo, en la práctica operativa actual:

- el endpoint `POST /turnos` toma `barberiaId` y `sucursalId` desde `request.tenant` en `apps/api/src/modules/turnos.ts`
- valida cliente, barbero y servicio por `barberiaId`
- calcula disponibilidad por `barberoId + fecha + hora`
- evita solapamientos por `barberiaId + barberoId + día`

Esto confirma que el modelo funcional real de turnos está centrado en `barberiaId`. `sucursalId` existe, se persiste, pero no forma parte de un flujo funcional elegido por usuario.

Frontend:
- el formulario de turno en `apps/web/src/features/appointments/components/AppointmentDialog.tsx` permite elegir cliente, servicio, barbero, fecha y horario
- no expone un selector propio de sucursal dentro del alta de turno; usa el contexto de sucursal activa resuelto por la sesión
- la agenda sigue dependiendo principalmente de `barberiaId`, aunque varios flujos operan con `sucursalId` desde el tenant, en `apps/web/src/pages/TurnosPage.tsx`

### Brechas
- `sucursalId` en turnos ya existe como contexto operativo, pero todavía no gobierna por completo el modelo funcional.
- No debe exigirse todavía como capa operativa separada.
- La recomendación correcta es reforzar `barberiaId`, no introducir sucursal activa.

## 9. Ventas
La entidad `Venta` tiene `barberiaId` y `sucursalId` en `apps/api/prisma/schema.prisma`. En backend:

- `GET /ventas` filtra por `request.tenant.barberiaId`
- `POST /ventas` crea con `barberiaId` y `sucursalId` tomados del tenant
- `POST /ventas/desde-turno/:turnoId` usa `barberiaId` del tenant y también `sucursalId` del tenant
- valida cliente, barbero, turno, servicio y productos por `barberiaId`

Evidencia en `apps/api/src/modules/ventas.ts`.

Frontend:
- el facturador en `apps/web/src/pages/VentasPage.tsx` no tiene selector de sucursal
- depende completamente de la barbería activa y del backend

Conclusión:
- ventas hoy pertenecen funcionalmente a `barberiaId`
- `sucursalId` existe, pero no es una dimensión elegible ni central del flujo actual

### Brechas
- si la venta nace desde turno, hoy no se usa la sucursal del turno, sino la derivada por tenant
- eso confirma que sucursal todavía no es capa funcional madura

## 10. Caja
La entidad `MovimientoCaja` tiene `barberiaId` y `sucursalId` en `apps/api/prisma/schema.prisma`. Los endpoints:

- `GET /movimientos-caja`
- `POST /movimientos-caja`
- `GET /caja/diaria`
- `GET /caja/mensual`

filtran por `barberiaId` y no ofrecen corte funcional por sucursal. Ver `apps/api/src/modules/movimientos-caja.ts` y `apps/api/src/modules/caja.ts`.

Los ingresos por ventas también terminan usando `sucursalId` derivado del tenant actual en `apps/api/src/modules/ventas.ts`.

Frontend:
- `apps/web/src/pages/CajaDiariaPage.tsx` no tiene selector de sucursal
- `apps/web/src/pages/CajaMensualPage.tsx` tampoco

Conclusión:
- caja hoy es claramente por barbería
- `sucursalId` está presente en datos, pero no funciona como eje real de consulta o permisos

## 11. Barberos y usuarios BARBER
`Barbero` tiene `barberiaId` y `sucursalId` en `apps/api/prisma/schema.prisma`, y sus endpoints filtran por `barberiaId` en `apps/api/src/modules/barberos.ts`.

No existe:
- `usuarioId` en `Barbero`
- `barberoId` en `Usuario`
- tabla puente dedicada entre login y profesional

Por eso, aunque el rol `BARBERO` exista, el sistema no puede hoy restringir correctamente:
- mis turnos
- mis ventas
- mis clientes
- mis comisiones

La recomendación correcta sigue siendo:
- filtro futuro por `barberiaId + barberoId`
- pero no se puede implementar bien hasta crear la relación estructural

## 12. Clientes
`Cliente` tiene `barberiaId` y `sucursalId` en `apps/api/prisma/schema.prisma`. Sus endpoints filtran por `barberiaId` en `apps/api/src/modules/clientes.ts`.

Uso actual:
- en turnos, se valida por `barberiaId`
- en ventas, se valida por `barberiaId`
- en cuenta corriente, se valida por `barberiaId`

Conclusión:
- clientes pertenecen funcionalmente a la barbería
- `sucursalId` existe pero no gobierna el modelo funcional actual

## 13. Sucursal: existencia real o capa parcial
### Sí existe tabla o modelo `Sucursal`
Está en `apps/api/prisma/schema.prisma`.

### Sí existe `sucursalId`
Aparece en:
- `Cliente`
- `Barbero`
- `Turno`
- `Venta`
- `MovimientoCaja`

### Sí existe selector real de sucursal
Sí se encontró:
- `activeSucursalId`
- store de sucursal activa
- `selectSucursal(...)`
- `POST /sucursales/seleccionar`
- soporte para `allSucursales`

La sesión ya puede cambiar de sucursal dentro de la barbería activa.

### No hay módulo funcional completo de sucursales
No apareció un módulo dedicado para ABM completo de sucursales ni una capa de permisos por sucursal. La selección actual vive dentro de `apps/api/src/modules/barberias.ts`.

### No hay permisos por sucursal
No se encontró:
- `user_branch_access`
- Admin de Sucursal
- branch-level ACL

### Sí hay divergencia entre dominios
La palabra “Sucursal” ya no es solo copy. Ahora existe como contexto de sesión real, pero su adopción no es uniforme en todos los dominios:
- `apps/web/src/layouts/AppLayout.tsx`
- `apps/web/src/pages/ConfiguracionPage.tsx`
- `apps/web/src/shared/i18n/locales/es-AR.json`

### Qué debe eliminarse del relevamiento anterior
Debe corregirse y eliminarse como recomendación actual:
- `sucursalId` obligatorio en turnos
- `sucursalId` obligatorio en ventas
- `sucursalId` obligatorio en caja
- Admin de Sucursal
- `user_branch_access`

Conclusión correctiva:
- Sucursal existe en el modelo y en la sesión operativa
- Sucursal ya es una capa parcial para algunos flujos
- no debe tratarse todavía como capa funcional completa ni como frontera principal de aislamiento

## 14. Superadmin y plataforma
No se encontró:
- `SUPERADMIN_PLATFORM`
- rutas `/platform`
- dashboard de plataforma
- menú de plataforma
- endpoints globales reservados

Evidencia:
- `apps/api/prisma/schema.prisma`
- `apps/web/src/App.tsx`
- `apps/api/src/routes/index.ts`

Sobre el usuario futuro `alejandro@barberos.fashion`:
- no existe seed hoy
- no existe slice técnico para alojarlo
- sería correcto incorporarlo recién con la fase de plataforma

## 15. Demos y seeds
Hoy existe solo el archivo de seed en `apps/api/prisma/seed.ts`, pero no genera datos; solo imprime que la seed está omitida.

No se encontró:
- `is_demo`
- `demo_profile`
- datos demo actuales
- seed/reset demo
- usuario plataforma

Dónde convendría hacerlo a futuro:
- base de bootstrap en `apps/api/prisma/seed.ts`
- scripts complementarios en `apps/api/package.json`

## 16. Matriz de cumplimiento corregida

| Regla esperada | Estado actual | Evidencia | Riesgo | Recomendación |
|---|---|---|---|---|
| El combo visible cambia Barbería y no Sucursal | Cumple | `apps/web/src/layouts/AppLayout.tsx`, `apps/web/src/lib/auth.tsx`, `apps/api/src/modules/barberias.ts` | Bajo | Mantener copy alineado con barbería activa |
| `barberiaId` es la frontera principal | Cumple | `apps/api/src/middlewares/tenant.ts` y módulos operativos | Bajo | Mantener |
| Cambio de barbería activa valida membership | Cumple | `apps/api/src/modules/barberias.ts` | Bajo | Mantener |
| Backend evita confiar libremente en `barberiaId` del frontend | Cumple | `apps/api/src/middlewares/auth.ts`, `apps/api/src/middlewares/tenant.ts`, `apps/web/src/lib/api.ts` | Bajo | Mantener patrón y revisar endpoints nuevos |
| Existe selector real de sucursal | Cumple | `apps/web/src/layouts/AppLayout.tsx`, `apps/web/src/lib/auth.tsx`, `apps/api/src/modules/barberias.ts` | Bajo | Mantenerlo como contexto operativo, no como tenant |
| Hay permisos por sucursal | No cumple | búsquedas globales sin resultados | Bajo | No introducirlos ahora |
| Turnos dependen de `barberiaId` | Cumple | `apps/api/src/modules/turnos.ts` | Bajo | Mantener |
| Ventas dependen de `barberiaId` | Cumple | `apps/api/src/modules/ventas.ts` | Bajo | Mantener |
| Caja depende de `barberiaId` | Cumple | `apps/api/src/modules/movimientos-caja.ts`, `apps/api/src/modules/caja.ts` | Bajo | Mantener |
| Clientes dependen de `barberiaId` | Cumple | `apps/api/src/modules/clientes.ts` | Bajo | Mantener |
| Barberos dependen de `barberiaId` | Cumple | `apps/api/src/modules/barberos.ts` | Bajo | Mantener |
| Servicios dependen de `barberiaId` | Cumple | `apps/api/src/modules/servicios.ts` | Bajo | Mantener |
| Productos dependen de `barberiaId` | Cumple | `apps/api/src/modules/productos.ts` | Bajo | Mantener |
| Backend protege endpoints operativos por rol | Cumple | `apps/api/src/middlewares/permissions.ts`, módulos operativos y `packages/shared/src/index.ts` | Bajo | Mantener política compartida |
| Rol BARBER restringido por `barberoId` propio | No cumple | `apps/api/prisma/schema.prisma`, `apps/api/src/modules/barberos.ts` | Alto | Agregar relación login-barbero más adelante |
| Existe `SUPERADMIN_PLATFORM` | No cumple | `apps/api/prisma/schema.prisma`, `apps/web/src/App.tsx` | Medio | Crear en fase 3 |
| Existen demos/seed demo | No cumple | `apps/api/prisma/seed.ts` | Bajo | Resolver en fase 4 |

## 17. Plan incremental corregido
### Fase 1
- Corregir copy/UI de “Sucursal” a “Barbería activa”. Aplicado en header, configuración, onboarding y agenda.
- Validar que el cambio de barbería activa controle membership.
- Revisar señales de `barberiaId` desde frontend. Aplicado en cliente removiendo el header redundante `x-barberia-id`.
- Reforzar filtros críticos por `barberiaId`.

### Fase 2
- Reforzar turnos, ventas, caja, clientes, barberos, productos y servicios con `barberiaId`.
- Reforzar rol `BARBERO` con filtro por `barberoId` propio.
- Agregar tests de aislamiento entre barberías.

### Fase 3
- Superadmin.
- Usuario `alejandro@barberos.fashion`.
- Rutas `/platform` protegidas.
- Dashboard plataforma inicial.

### Fase 4
- Demo Simple.
- Demo Premium.
- Seed/reset demo.
- Usuarios demo por rol.

### Fase 5 futura
- Evaluar si realmente hace falta una entidad Sucursal.
- Si hace falta, diseñarla como nueva capa por encima o por debajo del tenant operativo real.
- No implementarla ahora.

## 18. Archivos revisados
- `apps/api/prisma/schema.prisma`: modelo de datos completo, roles, barberías, sucursales y entidades operativas.
- `apps/api/src/middlewares/auth.ts`: extracción de JWT y `barberiaId`.
- `apps/api/src/middlewares/permissions.ts`: autorización operativa por rol basada en la barbería activa.
- `apps/api/src/middlewares/tenant.ts`: resolución de barbería activa y `sucursalId` derivada.
- `apps/api/src/modules/auth.ts`: login, register, serialización de sesión, `activeBarberiaId`.
- `apps/api/src/modules/barberias.ts`: memberships, creación y selección de barbería.
- `apps/api/src/routes/index.ts`: módulos registrados, ausencia de `/platform` y de sucursales.
- `apps/api/src/modules/servicios.ts`: CRUD de servicios por `barberiaId`.
- `apps/api/src/modules/productos.ts`: inventario por `barberiaId`.
- `apps/api/src/modules/turnos.ts`: agenda por `barberiaId`, solapamiento y referencias.
- `apps/api/src/modules/ventas.ts`: facturación y cobros por `barberiaId`.
- `apps/api/src/modules/clientes.ts`: clientes y cuenta corriente por `barberiaId`.
- `apps/api/src/modules/barberos.ts`: profesionales por `barberiaId`.
- `apps/api/src/modules/movimientos-caja.ts`: movimientos de caja por `barberiaId`.
- `apps/api/src/modules/caja.ts`: caja diaria y mensual por `barberiaId`.
- `apps/api/src/modules/reportes.ts`: reportes por `barberiaId`.
- `apps/api/prisma/seed.ts`: seed actual vacía.
- `apps/web/src/lib/auth.tsx`: auth provider, `activeBarberiaId`, `selectBarberia`, localStorage.
- `apps/web/src/lib/api.ts`: cliente HTTP; se removió el header redundante `x-barberia-id`.
- `apps/web/src/layouts/AppLayout.tsx`: combo visible que cambia barbería.
- `apps/web/src/App.tsx`: guards por auth/plan, sin `/platform`.
- `apps/web/src/pages/TurnosPage.tsx`: agenda sin selector de sucursal.
- `apps/web/src/pages/VentasPage.tsx`: facturador sin selector de sucursal.
- `apps/web/src/pages/CajaDiariaPage.tsx`: caja diaria sin selector de sucursal.
- `apps/web/src/pages/ConfiguracionPage.tsx`: UI de barbería activa y listado de barberías.
- `apps/web/src/shared/i18n/locales/es-AR.json`: copy corregido para hablar de barbería activa donde corresponde.
- `packages/shared/src/index.ts`: política compartida de permisos operativos entre frontend y backend.

## 19. Estado de cambios propuestos
### Aplicado
1. Se corrigió el informe anterior: el selector visible cambia Barbería, no Sucursal.
2. Se corrigió el copy frontend que llamaba “Sucursal” a la barbería activa.
3. Se removió del cliente web el header redundante `x-barberia-id`.
4. Se implementó autorización por rol en backend para el perímetro operativo principal usando la barbería activa.
5. Se unificó la matriz de permisos operativos en `packages/shared`.

### Pendiente
1. Mantener `barberiaId` como frontera principal de aislamiento y permisos.
2. Eliminar por ahora del diseño cualquier recomendación sobre sucursal activa, `user_branch_access`, Admin de Sucursal y `sucursalId` obligatorio.
3. Reforzar la documentación técnica para distinguir:
   - `Barberia` como tenant operativo
   - `Cuenta` como entidad comercial
4. Mantener todos los módulos operativos filtrados por `barberiaId`.
5. Diseñar después la restricción del rol `BARBERO` por `barberoId` propio.
6. Crear luego el slice `SUPERADMIN_PLATFORM`.
7. Resolver más adelante demos/seeds de plataforma.
8. Recién en una fase futura decidir si `Sucursal` debe existir de verdad como capa funcional.
