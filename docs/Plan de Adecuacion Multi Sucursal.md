# Plan de Adecuación Multi Sucursal — Barber Manager

## 1. Propósito del documento

Este documento define un plan incremental para evolucionar **Barber Manager** desde el modelo actual, donde `barberiaId` funciona como tenant operativo, hacia un modelo futuro **multi-sucursal real**, donde una **Cuenta** pueda contener una o más **Sucursales/Barberías operativas**.

El objetivo es ordenar el desarrollo en fases chicas, testeables y reversibles, evitando rediseñar todo el sistema de golpe.

---

## 2. Estado actual confirmado por relevamiento

El relevamiento técnico confirmó estos puntos:

- Existe cambio de **barbería activa** mediante `activeBarberiaId`, `selectBarberia(...)` y `POST /barberias/seleccionar`.
- Existe cambio de **sucursal activa** mediante `activeSucursalId`, `selectSucursal(...)` y `POST /sucursales/seleccionar`.
- El backend valida membership para la barbería activa y luego resuelve `sucursalId` o `allSucursales` dentro de ese contexto.
- `barberiaId` funciona hoy como tenant operativo.
- `Cuenta` existe como entidad comercial, asociada a planes, branding y suscripción.
- `sucursalId` ya existe como contexto operativo parcial, pero todavía no gobierna de forma homogénea todos los módulos ni existe una capa de permisos por sucursal.
- No existe `SUPERADMIN_PLATFORM`.
- No existe `/platform/dashboard`.
- No existen demos cargadas.
- El rol `BARBERO` existe, pero no se puede restringir correctamente porque falta vínculo usuario-barbero.
- Turnos, ventas, caja, clientes, barberos, servicios, productos, proveedores y compras dependen hoy principalmente de `barberiaId`.

## 2.1 Relación actual entre Owner, Cuenta, Barbería y Sucursal

El modelo vigente en código hoy queda así:

```text
Owner (Usuario)
└── Cuenta
        └── Barbería operativa actual
                ├── Sucursal 1
                ├── Sucursal 2
                └── Sucursal N
```

Puntos confirmados en el esquema actual:

- `Cuenta.ownerId` apunta a un único `Usuario`, por lo que la cuenta pertenece a un `Owner`.
- `Barberia.cuentaId` vincula la barbería operativa con su cuenta comercial.
- `Sucursal.barberiaId` vincula cada sucursal con una barbería concreta.
- La membership operativa del usuario sigue resolviéndose en `UsuarioBarberia`, o sea, al nivel `barberiaId`, no al nivel `sucursalId`.

Lectura práctica del modelo actual:

- Comercialmente, el `Owner` es titular de la `Cuenta`.
- Operativamente, la sesión queda aislada por `barberiaId`.
- Internamente, esa barbería puede tener una o más sucursales.
- `sucursalId` agrega cortes internos de operación, pero no reemplaza la frontera principal de aislamiento.

## 2.2 Contexto de sesión y resolución multi-sucursal ya implementada

La base técnica actual para operar por sucursal ya existe.

- `serializeSession(...)` carga las sucursales activas de la barbería, calcula `activeSucursalId` y soporta `allSucursales` para `Owner` y `SUPERADMIN`.
- `POST /sucursales/seleccionar` reemite el JWT sin cambiar `barberiaId`, pero cambiando `sucursalId` o activando `allSucursales`.
- `requireTenant` siempre resuelve `request.tenant` con:
    - `barberiaId`
    - `sucursalId`
    - `allSucursales`
    - `role`
    - `barberoId` cuando aplica

Esto significa que el sistema ya tiene dos niveles de contexto:

- aislamiento principal por `barberiaId`
- corte operativo interno por `sucursalId`

## 2.3 Mapa actual de cortes por sucursal en el código

El estado real no es homogéneo. Hay módulos ya branch-aware y otros que siguen account-wide dentro de la barbería.

| Área | Estado actual | Cómo está implementado hoy |
|---|---|---|
| Sesión y contexto | Implementado | `activeSucursalId`, `selectSucursal(...)`, `POST /sucursales/seleccionar`, `allSucursales`, `requireTenant` |
| Barberos | Branch-aware fuerte | listado y CRUD usan `sucursalId` activo; altas y mutaciones exigen sucursal concreta |
| Turnos | Parcial | altas y cambios exigen sucursal concreta y persisten `sucursalId`, pero `GET /turnos` sigue consultando principalmente por `barberiaId` |
| Ventas | Branch-aware fuerte | historial soporta scope `active/account`; mutaciones operativas exigen sucursal concreta; accesos combinan `barberiaId` con `sucursalId` |
| Caja diaria/mensual | Branch-aware fuerte | `/caja/diaria` y `/caja/mensual` soportan scope `active/account` y consolidado por todas las sucursales activas |
| Movimientos de caja manuales | Parcial | altas exigen sucursal concreta, pero `GET /movimientos-caja` sigue listando por `barberiaId` sin filtro automático por sucursal |
| Clientes | Mixto | padrón y resumen comercial son compartidos por `barberiaId`; altas y cobros exigen sucursal concreta; UI ya muestra sucursal de origen/actividad |
| Compras | Mixto | listado, detalle, edición y confirmación siguen centrados en `barberiaId`; los pagos sí exigen sucursal concreta porque generan caja |
| Reportes | Branch-aware fuerte | aplican `sucursalId` desde `request.tenant`; cuando `allSucursales` está activo consolidan a nivel barbería |
| Productos e inventario | Account-wide dentro de barbería | siguen filtrando por `barberiaId`; todavía no usan `sucursalId` como corte operativo |
| Proveedores | Account-wide dentro de barbería | siguen filtrando por `barberiaId`; no hay corte por sucursal |

## 2.4 Conclusión operativa del modelo existente

Con el código actual, la documentación multi-sucursal debería asumir estas reglas:

- una cuenta/barbería pertenece a un `Owner`
- una barbería puede tener una o más sucursales
- `barberiaId` sigue siendo la frontera principal de aislamiento
- `sucursalId` agrega cortes operativos internos
- ventas, caja y reportes ya soportan mejor el corte por sucursal y la vista consolidada
- turnos, clientes y compras están en estado mixto
- productos, inventario y proveedores siguen mayormente al nivel `barberiaId`
- la vista consolidada de todas las sucursales ya existe en algunos flujos mediante `allSucursales`, pero no todavía en todos los dominios

---

## 3. Modelo objetivo futuro

El modelo futuro deseado es:

```text
Cuenta / Empresa cliente
│
├── Sucursal / Barbería operativa 1
├── Sucursal / Barbería operativa 2
├── Sucursal / Barbería operativa 3
│
├── Barberos de la cuenta
│   └── asignados a una o más sucursales
│
├── Clientes de la cuenta
│   └── visibles en todas las sucursales
│
├── Proveedores de la cuenta
│   └── visibles en todas las sucursales
│
├── Compras globales de la cuenta
│   └── futura distribución a sucursales / depósitos
│
├── Turnos
│   └── generan pedidos de venta pendientes
│
└── Facturador
    └── toma pedidos pendientes, los modifica y los factura
```

### Reglas centrales del modelo objetivo

- **Cuenta** será el contenedor comercial y empresarial.
- Una **Cuenta** podrá tener una o más **Sucursales/Barberías operativas**.
- Los **barberos** pertenecerán a la cuenta.
- Los **clientes** pertenecerán a la cuenta.
- Los **proveedores** pertenecerán a la cuenta.
- Las **compras** serán globales de la cuenta.
- A futuro habrá distribución de compras y stock hacia sucursales o depósitos.
- Los **barberos** podrán estar asignados a una o más sucursales.
- Los **turnos** deberán ser coherentes con las sucursales donde el barbero está asignado.
- Un barbero no podrá tener turnos solapados aunque sean en distintas sucursales.
- Los turnos deberán generar **pedidos de venta pendientes**.
- El facturador deberá tomar esos pedidos pendientes, modificarlos y facturarlos.
- La venta final deberá quedar vinculada al pedido y, si corresponde, al turno.
- La caja deberá poder operar por sucursal y consolidarse por cuenta.
- En el futuro existirá `SUPERADMIN_PLATFORM` para administrar toda la plataforma.

---

## 4. Decisión de arquitectura pendiente

Hoy `barberiaId` cumple dos funciones mezcladas:

```text
barberiaId = tenant operativo actual
barberiaId = contenedor operativo actual sobre el que cuelgan las sucursales
```

El modelo futuro requiere separar:

```text
cuentaId = empresa / cliente / tenant comercial
sucursalId = local operativo
```

### Camino A — Mantener MVP actual

```text
Barbería = unidad operativa completa
```

Ventajas:

- Menos cambios.
- Menor riesgo.
- Compatible con el estado actual.

Desventajas:

- No resuelve bien cadenas con varias sucursales.
- No permite barberos compartidos entre sucursales.
- No permite clientes globales de cuenta.
- No permite proveedores globales de cuenta.
- No prepara bien stock multi-depósito.

### Camino B — Evolucionar a cuenta multi-sucursal real

```text
Cuenta
└── Sucursales / Barberías operativas
```

Ventajas:

- Modelo correcto para barberías con varias sucursales.
- Permite consolidado por cuenta.
- Permite operación por sucursal.
- Permite stock multi-depósito.
- Permite permisos por sucursal en el futuro.

Desventajas:

- Requiere rediseño incremental.
- No conviene hacerlo todo junto.
- Necesita migraciones, adaptación de backend, frontend y tests.

### Recomendación

No hacer la opción B de golpe. Avanzar en fases.

---

# 5. Los 15 puntos de adecuación

---

## Punto 1 — Cuenta como entidad superior

### Estado actual

Existe `Cuenta`, pero operativamente el sistema usa `barberiaId` como tenant real.

### Objetivo funcional

Que la cuenta sea el contenedor superior:

```text
Cuenta
├── Sucursal Centro
├── Sucursal Norte
└── Sucursal Shopping
```

### Modelo de datos sugerido

```text
cuentas
- id
- nombre
- planId
- estado
- branding
- datosFacturacion
```

### Reglas

- Todo dato global pertenece a `cuentaId`.
- Todo dato operativo pertenece a `cuentaId + sucursalId` cuando corresponda.

### Cambios backend

- Relevar cómo se usa hoy `Cuenta`.
- Definir si `cuentaId` será el nuevo tenant superior.
- Preparar servicios para resolver contexto de cuenta.

### Cambios frontend

- Separar visualmente “cuenta” de “barbería/sucursal operativa”.
- Evitar llamar “Sucursal” al selector que hoy cambia `barberiaId`.

### Tests mínimos

- Usuario no puede acceder a cuentas ajenas.
- Owner ve solo sus cuentas.
- Superadmin futuro ve todas las cuentas.

### Riesgos

- Migrar de `barberiaId` a `cuentaId` sin plan puede romper todos los filtros.

### Fase recomendada

Fase 5.

---

## Punto 2 — Barbería/Sucursal como local operativo

### Estado actual

`barberiaId` funciona como tenant operativo. `sucursalId` ya existe como selector de sesión y contexto parcial, pero todavía no es una capa funcional completa.

### Objetivo funcional

Definir la sucursal como local operativo real.

### Modelo de datos sugerido

```text
sucursales
- id
- cuentaId
- nombre
- direccion
- telefono
- activa
```

### Reglas

- La sucursal es donde ocurren turnos, ventas, caja y stock.
- La sucursal no reemplaza a la cuenta.
- La cuenta consolida todas las sucursales.

### Cambios backend

- Crear endpoints reales de sucursales.
- Validar que toda sucursal pertenezca a la cuenta.

### Cambios frontend

- Consolidar el selector real de sucursal ya existente.
- Diferenciar explícitamente selector de barbería activa y selector de sucursal activa.

### Tests mínimos

- No se puede operar con sucursal de otra cuenta.
- Owner puede ver todas las sucursales de su cuenta.

### Riesgos

- Confundir `barberiaId` actual con `sucursalId` futuro.

### Fase recomendada

Fase 5.

---

## Punto 3 — Barberos de la cuenta

### Estado actual

El barbero depende de `barberiaId`.

### Objetivo funcional

El barbero debe pertenecer a la cuenta y poder trabajar en una o más sucursales.

### Modelo de datos sugerido

```text
barberos
- id
- cuentaId
- nombre
- telefono
- email
- activo
```

### Cambios backend

- Migrar o preparar barberos para pertenecer a cuenta.
- Validar barberos por cuenta.

### Cambios frontend

- Mostrar barberos de la cuenta.
- En turnos, filtrar barberos según sucursal seleccionada cuando exista asignación.

### Tests mínimos

- Un barbero pertenece a una sola cuenta.
- Un barbero no puede ser usado en turnos de otra cuenta.

### Riesgos

- Duplicar barberos por sucursal en lugar de tener un barbero global de cuenta.

### Fase recomendada

Fase 5.

---

## Punto 4 — Asignación barbero-sucursal

### Estado actual

No existe asignación real many-to-many entre barbero y sucursal.

### Objetivo funcional

Permitir que un barbero trabaje en una o más sucursales.

### Modelo de datos sugerido

```text
barbero_sucursales
- id
- cuentaId
- barberoId
- sucursalId
- activo
```

### Reglas

- Un barbero solo puede recibir turnos en sucursales donde está asignado.
- Un barbero puede estar asignado a varias sucursales.

### Cambios backend

- Validar asignación al crear turno.
- Crear CRUD de asignaciones.

### Cambios frontend

- En ficha de barbero, permitir seleccionar sucursales asignadas.
- En agenda, mostrar disponibilidad según sucursal.

### Tests mínimos

- No se puede crear turno para barbero en sucursal no asignada.
- Sí se puede crear turno en sucursal asignada.

### Riesgos

- Permitir turnos en sucursales inválidas.

### Fase recomendada

Fase 5.

---

## Punto 5 — Cliente global de cuenta

### Estado actual

El cliente depende de `barberiaId`.

### Objetivo funcional

El cliente debe pertenecer a la cuenta y poder atenderse en cualquier sucursal.

### Modelo de datos sugerido

```text
clientes
- id
- cuentaId
- nombre
- telefono
- email
- notas
- activo
```

### Reglas

- El cliente es global de la cuenta.
- Un cliente puede tener turnos y ventas en distintas sucursales.

### Cambios backend

- Filtrar clientes por cuenta.
- Validar cliente por cuenta en turnos y ventas.

### Cambios frontend

- Buscador de clientes global de cuenta.
- Historial del cliente consolidado por cuenta, con filtros por sucursal.

### Tests mínimos

- Cliente de una cuenta no aparece en otra.
- Cliente puede tener turnos en varias sucursales de su cuenta.

### Riesgos

- Duplicación de clientes por sucursal.

### Fase recomendada

Fase 5.

---

## Punto 6 — Proveedor global de cuenta

### Estado actual

Proveedor depende de `barberiaId`.

### Objetivo funcional

Proveedor debe pertenecer a la cuenta y ser visible para todas las sucursales.

### Modelo de datos sugerido

```text
proveedores
- id
- cuentaId
- nombre
- cuit
- telefono
- email
- activo
```

### Cambios backend

- Filtrar proveedores por cuenta.
- Validar proveedor por cuenta en compras.

### Cambios frontend

- Proveedores visibles desde compras de toda la cuenta.

### Tests mínimos

- Proveedor de cuenta A no aparece en cuenta B.
- Compra solo puede usar proveedor de la misma cuenta.

### Riesgos

- Asociar proveedor a sucursal y duplicarlo innecesariamente.

### Fase recomendada

Fase 6.

---

## Punto 7 — Compras globales de cuenta

### Estado actual

Las compras dependen de `barberiaId`.

### Objetivo funcional

Las compras deben ser globales de cuenta, con futura distribución a sucursales o depósitos.

### Modelo de datos sugerido

```text
compras
- id
- cuentaId
- proveedorId
- fecha
- total
- estado

compra_items
- id
- compraId
- productoId
- cantidad
- costoUnitario
- subtotal
```

### Reglas

- La compra entra a la cuenta.
- La distribución posterior define a qué depósito o sucursal va el stock.

### Cambios backend

- Compras por cuenta.
- Preparar integración con stock.

### Cambios frontend

- Compra global.
- Pantalla futura de distribución.

### Tests mínimos

- Compra pertenece a cuenta.
- Compra solo puede usar proveedor de la cuenta.
- Compra solo puede usar productos de la cuenta.

### Riesgos

- Mezclar compra con stock de sucursal antes de tener depósitos.

### Fase recomendada

Fase 6.

---

## Punto 8 — Stock multi-depósito

### Estado actual

No hay stock multi-depósito real.

### Objetivo funcional

El stock debe manejarse por depósito o sucursal.

### Modelo de datos sugerido

```text
depositos
- id
- cuentaId
- sucursalId nullable
- nombre
- tipo

movimientos_stock
- id
- cuentaId
- productoId
- depositoOrigenId nullable
- depositoDestinoId nullable
- tipo
- cantidad
- motivo
- fecha
```

### Tipos de depósito sugeridos

```text
CENTRAL
SUCURSAL
AJUSTE
```

### Reglas

- El stock no vive solo en producto.
- El stock vive por depósito/sucursal.
- Las transferencias mueven stock entre depósitos.

### Cambios backend

- Crear modelo de depósitos.
- Crear movimientos de stock.
- Integrar ventas con egreso de stock.
- Integrar compras con ingreso de stock.

### Cambios frontend

- Pantalla de stock por depósito.
- Transferencias entre depósitos.
- Distribución de compras.

### Tests mínimos

- Stock por depósito correcto.
- Transferencia descuenta origen y suma destino.
- Venta descuenta del depósito/sucursal correcta.

### Riesgos

- Implementar stock multi-depósito antes de tener sucursales bien modeladas.

### Fase recomendada

Fase 6.

---

## Punto 9 — Turnos multi-sucursal

### Estado actual

Turno tiene `barberiaId` y `sucursalId`, pero la sucursal no se elige funcionalmente en frontend.

### Objetivo funcional

El turno debe pertenecer a la cuenta y concretarse en una sucursal.

### Modelo de datos sugerido

```text
turnos
- id
- cuentaId
- sucursalId
- clienteId
- barberoId
- servicioId
- fechaHoraInicio
- fechaHoraFin
- estado
```

### Reglas

- El cliente debe pertenecer a la cuenta.
- El barbero debe pertenecer a la cuenta.
- El barbero debe estar asignado a la sucursal elegida.
- El servicio debe pertenecer a la cuenta.
- No puede haber solapamiento del mismo barbero en ninguna sucursal.

### Cambios backend

- Validar sucursal por cuenta.
- Validar asignación barbero-sucursal.
- Validar solapamiento por cuenta + barbero + horario.

### Cambios frontend

- Aprovechar el selector real de sucursal ya existente en la sesión para que el alta de turno y la agenda expliciten mejor el contexto activo.
- Filtrar barberos disponibles según sucursal.
- Mostrar agenda por sucursal y consolidada.

### Tests mínimos

- Turno válido en sucursal asignada.
- Turno inválido en sucursal no asignada.
- Solapamiento inválido aunque sea en otra sucursal.

### Riesgos

- Asumir que `sucursalId` actual ya está listo para operar funcionalmente.

### Fase recomendada

Fase 5.

---

## Punto 10 — Coherencia de agenda del barbero

### Estado actual

El sistema evita solapamientos por barbero, pero no valida sucursales asignadas.

### Objetivo funcional

La agenda debe validar disponibilidad global del barbero dentro de la cuenta.

### Reglas

```text
barberoId + cuentaId + horario
```

Además:

```text
barbero asignado a sucursalId
```

### Cambios backend

- Centralizar lógica de disponibilidad.
- Validar contra todos los turnos del barbero en la cuenta.

### Cambios frontend

- Mostrar horarios disponibles solo después de seleccionar sucursal y barbero.

### Tests mínimos

- Barbero no puede tener dos turnos al mismo tiempo en distintas sucursales.
- Barbero puede tener turnos no solapados en distintas sucursales.

### Riesgos

- Validar solapamiento solo por sucursal y permitir doble reserva.

### Fase recomendada

Fase 5.

---

## Punto 11 — Usuario BARBERO vinculado a barbero

### Estado actual

Existe rol `BARBERO`, pero no existe vínculo estructural login-barbero.

### Objetivo funcional

Permitir que un usuario con rol BARBERO quede vinculado a un barbero real.

### Modelo de datos sugerido

Opción A:

```text
usuario_barbero
- usuarioId
- barberoId
```

Opción B:

```text
barberos
- usuarioId nullable
```

### Reglas

- Si el usuario tiene rol `BARBERO`, solo ve sus propios turnos, ventas y comisiones.
- El filtro futuro debe ser `cuentaId + barberoId`.

### Cambios backend

- Resolver `barberoId` desde usuario autenticado.
- Filtrar endpoints para rol BARBERO.

### Cambios frontend

- Menú reducido para barbero.
- “Mi agenda”, “Mis ventas”, “Mis comisiones”.

### Tests mínimos

- Barbero A no ve turnos de Barbero B.
- Barbero A no ve ventas de Barbero B.

### Riesgos

- Intentar restringir rol BARBERO solo con email o nombre.

### Fase recomendada

Fase 2.

---

## Punto 12 — Turno genera PedidoVenta pendiente

### Estado actual

Existe venta desde turno, pero no existe pedido pendiente formal.

### Objetivo funcional

Cuando se crea o confirma un turno, debe generarse un pedido de venta pendiente.

### Modelo de datos sugerido

```text
pedidos_venta
- id
- cuentaId
- sucursalId nullable en MVP actual
- turnoId nullable
- clienteId nullable
- barberoId nullable
- estado
- totalEstimado
- observaciones

pedido_venta_items
- id
- pedidoVentaId
- tipoItem
- servicioId nullable
- productoId nullable
- descripcion
- cantidad
- precioUnitario
- subtotal
```

### Estados sugeridos

```text
PENDIENTE
EN_FACTURACION
FACTURADO
CANCELADO
```

### Reglas

- El turno no debería facturarse directo.
- El turno debe dejar preparado un pedido facturable.
- El pedido se puede modificar antes de facturar.

### Cambios backend

- Crear pedido al crear o confirmar turno.
- Evitar duplicar pedidos para el mismo turno.
- Mantener relación turno-pedido.

### Cambios frontend

- Mostrar pedido pendiente asociado al turno.
- Acceso desde turno hacia facturador.

### Tests mínimos

- Crear turno genera pedido pendiente.
- Cancelar turno cancela o invalida pedido pendiente, según regla definida.
- No se generan pedidos duplicados.

### Riesgos

- Crear venta directa y pedido al mismo tiempo duplicando ingresos.

### Fase recomendada

Fase 3.

---

## Punto 13 — Facturador consume pedidos pendientes

### Estado actual

El facturador crea ventas, pero no funciona como procesador de pedidos pendientes editables.

### Objetivo funcional

El facturador debe permitir:

```text
1. Nueva venta manual
2. Facturar pedidos pendientes desde turnos
```

### Flujo objetivo

```text
Turno
→ PedidoVenta pendiente
→ Facturador abre pedido
→ Agrega/quita servicios/productos
→ Modifica importes/descuentos
→ Confirma venta
→ Genera movimiento de caja
→ Marca pedido como facturado
```

### Cambios backend

- Endpoint para listar pedidos pendientes.
- Endpoint para actualizar items de pedido.
- Endpoint para facturar pedido.
- Crear venta final desde pedido.
- Crear movimiento de caja.

### Cambios frontend

- Panel de pedidos pendientes en facturador.
- Edición de items antes de facturar.
- Confirmación de cobro.

### Tests mínimos

- Pedido pendiente se factura correctamente.
- Pedido facturado no puede facturarse dos veces.
- Venta queda vinculada al pedido.
- Caja registra ingreso correcto.

### Riesgos

- Permitir modificar pedido después de facturado.

### Fase recomendada

Fase 3.

---

## Punto 14 — Venta y caja multi-sucursal

### Estado actual

Venta y caja dependen de `barberiaId`. `sucursalId` existe, pero no es funcional.

### Objetivo funcional

Venta y caja deben operar por cuenta y sucursal.

### Modelo de datos sugerido

```text
ventas
- id
- cuentaId
- sucursalId
- pedidoVentaId nullable
- clienteId nullable
- barberoId nullable
- total
- medioPago
- estado

movimientos_caja
- id
- cuentaId
- sucursalId
- ventaId nullable
- tipo
- concepto
- monto
- medioPago
- fecha
```

### Reglas

- La caja se consulta por cuenta y por sucursal.
- El owner puede ver consolidado.
- El encargado de sucursal ve su sucursal.
- Una venta genera movimiento de caja en la sucursal correspondiente.

### Cambios backend

- Agregar filtros por sucursal.
- Consolidar por cuenta.
- Validar sucursal de la venta.

### Cambios frontend

- Reforzar en caja y ventas el selector real de sucursal ya existente y su convivencia con la vista consolidada.
- Vista consolidada para owner/admin.
- Vista limitada para admin de sucursal futuro.

### Tests mínimos

- Venta impacta caja de la sucursal correcta.
- Caja por sucursal suma correcto.
- Consolidado por cuenta suma todas las sucursales.

### Riesgos

- Mezclar movimientos de caja sin sucursal real.

### Fase recomendada

Fase 5.

---

## Punto 15 — Superadmin, demos y permisos multi-sucursal

### Estado actual

No existe `SUPERADMIN_PLATFORM`, no hay `/platform`, ni demos.

### Objetivo funcional

Crear administración global de plataforma y datos demo.

### Roles futuros sugeridos

```text
SUPERADMIN_PLATFORM
OWNER
ADMIN
ADMIN_SUCURSAL
RECEPTION / CAJERO
BARBERO
LECTOR
```

### Usuario superadmin deseado

```text
alejandro@barberos.fashion
```

### Demos deseadas

```text
Demo Simple
Demo Premium
```

### Reglas

- El rol define qué puede hacer.
- La sucursal define dónde puede hacerlo.
- El superadmin puede ver toda la plataforma.
- Los usuarios demo solo ven su demo.

### Cambios backend

- Crear rol `SUPERADMIN_PLATFORM`.
- Crear rutas `/platform`.
- Crear seed/reset demo.

### Cambios frontend

- Menú plataforma.
- Dashboard plataforma.
- Visualización de demos.

### Tests mínimos

- Superadmin ve todas las cuentas.
- Usuario normal no ve `/platform`.
- Demo Simple y Demo Premium se crean sin duplicados.

### Riesgos

- Mezclar superadmin con usuarios demo.

### Fase recomendada

Fase 4.

---

# 6. Roadmap por sprints

---

## Sprint 1 — Estabilizar modelo actual

### Objetivo

Dejar consistente el sistema actual sin introducir multi-sucursal todavía.

### Alcance

- Corregir copy “Sucursal” → “Barbería activa”.
- Documentar que hoy `barberiaId` es tenant operativo.
- Confirmar que membership se valida al cambiar barbería.
- Reforzar filtros por `barberiaId`.
- Agregar tests de aislamiento entre barberías.

### Resultado esperado

El sistema actual queda consistente y no engaña al usuario.

---

## Sprint 2 — Barbero real con login

### Objetivo

Que el rol `BARBERO` pueda ver realmente “lo mío”.

### Alcance

- Crear vínculo usuario ↔ barbero.
- Ajustar rol `BARBERO`.
- Filtrar turnos propios.
- Filtrar ventas propias.
- Preparar comisiones.

### Resultado esperado

El barbero ve solo sus datos propios.

---

## Sprint 3 — PedidoVenta desde turno

### Objetivo

Que el turno alimente naturalmente al facturador.

### Alcance

- Crear `PedidoVenta`.
- Crear `PedidoVentaItem`.
- Al crear/confirmar turno, generar pedido pendiente.
- Facturador lista pedidos pendientes.
- Facturador permite modificar items.
- Facturador confirma venta.

### Resultado esperado

El facturador puede cobrar turnos como pedidos pendientes editables.

---

## Sprint 4 — Plataforma y demos

### Objetivo

Poder administrar, vender y mostrar el sistema.

### Alcance

- Crear `SUPERADMIN_PLATFORM`.
- Crear usuario `alejandro@barberos.fashion`.
- Crear `/platform/dashboard`.
- Crear Demo Simple.
- Crear Demo Premium.
- Crear seed/reset demo.

### Resultado esperado

Existe administración global y demos comerciales cargadas.

---

## Sprint 5 — Diseño multi-sucursal real

### Objetivo

Evolucionar a sistema multi-sucursal real.

### Alcance

- Definir `cuentaId` como tenant superior.
- Definir `sucursalId` como local operativo.
- Migrar clientes a cuenta.
- Migrar barberos a cuenta.
- Crear asignación barbero-sucursal.
- Turnos con `cuentaId + sucursalId`.
- Ventas con `cuentaId + sucursalId`.
- Caja con `cuentaId + sucursalId`.
- Preparar Admin de Sucursal.

### Resultado esperado

Sistema multi-sucursal real.

---

## Sprint 6 — Compras y stock multi-depósito

### Objetivo

Implementar compras centralizadas y stock por depósito/sucursal.

### Alcance

- Proveedores globales de cuenta.
- Compras globales.
- Depósitos.
- Stock por depósito.
- Distribución a sucursales.
- Transferencias entre depósitos.

### Resultado esperado

Stock multi-depósito y compras centralizadas.

---

# 7. Orden recomendado de trabajo

```text
1. Sprint 1 — estabilizar naming y seguridad actual.
2. Sprint 2 — barbero real con login.
3. Sprint 3 — pedido de venta desde turno.
4. Sprint 4 — superadmin y demos.
5. Sprint 5 — multi-sucursal real.
6. Sprint 6 — stock multi-depósito.
```

---

# 8. Prompt para Copilot

```text
Necesito que tomes este documento como plan rector para evolucionar Barber Manager hacia un sistema multi-sucursal real.

Primero NO implementes código.
No crees migraciones.
No modifiques archivos de aplicación.

Objetivo inicial:
Revisar este plan, contrastarlo contra el código actual y proponer el primer paquete de implementación correspondiente al Sprint 1.

Contexto confirmado:
- Hoy existen selector de barbería activa y selector de sucursal activa, con responsabilidades distintas.
- barberiaId funciona como tenant operativo actual.
- Cuenta existe como entidad comercial.
- sucursalId ya existe como contexto operativo parcial, pero no hay permisos por sucursal ni cobertura completa en todos los módulos.
- No existe SUPERADMIN_PLATFORM.
- No existe /platform/dashboard.
- No existen demos.
- El rol BARBERO existe, pero no se puede restringir bien porque no hay vínculo usuario-barbero.
- Turnos, ventas, caja, clientes, barberos, servicios, productos, proveedores y compras dependen hoy principalmente de barberiaId.

Modelo objetivo futuro:
- Cuenta será el contenedor comercial y empresarial.
- Una cuenta podrá tener una o más sucursales/barberías operativas.
- Los barberos pertenecerán a la cuenta.
- Los clientes pertenecerán a la cuenta.
- Los proveedores pertenecerán a la cuenta.
- Las compras serán globales de la cuenta.
- A futuro habrá distribución de compras/stock a sucursales o depósitos.
- Los barberos podrán estar asignados a una o más sucursales.
- Los turnos deberán ser coherentes con las sucursales donde el barbero está asignado.
- Un barbero no podrá tener turnos solapados aunque sean en distintas sucursales.
- Los turnos deberán generar pedidos de venta pendientes.
- El facturador deberá poder tomar esos pedidos pendientes, modificarlos y facturarlos.
- La venta final deberá quedar vinculada al pedido y, si corresponde, al turno.
- La caja deberá poder operar por sucursal y consolidarse por cuenta.
- En el futuro existirá SUPERADMIN_PLATFORM para administrar toda la plataforma.

Plan de trabajo:
Sprint 1:
- Corregir copy/UI de “Sucursal” a “Barbería activa” donde técnicamente cambia barberiaId.
- Mantener filtros por barberiaId.
- Validar membership al cambiar barbería activa.
- Revisar endpoints que reciben barberiaId desde frontend.
- Agregar tests de aislamiento entre barberías.

Sprint 2:
- Crear vínculo usuario-barbero.
- Restringir rol BARBERO por barberiaId + barberoId propio.

Sprint 3:
- Crear PedidoVenta.
- Generar pedido pendiente desde turno.
- Modificar facturador para consumir pedidos pendientes.
- Confirmar pedido como venta.

Sprint 4:
- Crear SUPERADMIN_PLATFORM.
- Crear usuario alejandro@barberos.fashion.
- Crear /platform/dashboard.
- Crear Demo Simple y Demo Premium.
- Crear seed/reset demo.

Sprint 5:
- Diseñar cuenta multi-sucursal real.
- Definir cuentaId como tenant superior.
- Definir sucursalId como local operativo.
- Migrar barberos/clientes/proveedores/compras a cuentaId.
- Crear asignación barbero-sucursal.
- Turnos/ventas/caja con cuentaId + sucursalId.

Sprint 6:
- Compras globales.
- Depósitos.
- Stock multi-depósito.
- Distribución a sucursales.
- Transferencias.

Pedido concreto ahora:
1. Revisar el plan.
2. Confirmar si Sprint 1 es seguro para implementar primero.
3. Identificar archivos exactos a tocar.
4. Proponer cambios mínimos de Sprint 1.
5. Proponer tests mínimos.
6. No implementar todavía hasta recibir autorización.
```

---

# 9. Criterio general de aceptación del plan

El plan será correcto si permite:

- No romper el MVP actual.
- Corregir primero la confusión de UI/naming.
- Asegurar aislamiento por `barberiaId`.
- Implementar luego el vínculo usuario-barbero.
- Incorporar después PedidoVenta y facturación desde turnos.
- Crear posteriormente superadmin y demos.
- Recién después rediseñar multi-sucursal real.
- Finalmente evolucionar compras y stock multi-depósito.

---

# 10. Recomendación final

No iniciar la migración multi-sucursal completa todavía.

El orden más sano es:

```text
1. Ordenar el modelo actual.
2. Corregir rol BARBERO.
3. Mejorar el flujo turno → pedido → venta.
4. Crear superadmin y demos.
5. Diseñar y migrar multi-sucursal real.
6. Agregar stock multi-depósito.
```

Este orden reduce el riesgo y permite seguir entregando valor funcional mientras se prepara la arquitectura definitiva.
