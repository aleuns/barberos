# Terminology

Guia de nomenclatura para textos visibles, documentacion y codigo nuevo.

## Roles principales

- `Owner`: titular de la cuenta o suscripcion. Administra su propio negocio, sus sucursales, usuarios, barberos, clientes, turnos, ventas, compras, inventario, caja y reportes.
- `Barbero`: usuario operativo asociado a un profesional. Ve y opera solamente su informacion y sus permisos habilitados.
- `Administrator`: operador global de la plataforma SaaS. No es el duenio de una barberia puntual y quedara para una etapa posterior.

## Sucursal

- Cuando el sistema hable del local fisico, usar `Sucursal`.
- No hacer una migracion destructiva de `barberia` a `sucursal` todavia.
- Mantener compatibilidad tecnica con `barberiaId`, rutas existentes y contratos actuales hasta que se planifique la migracion de dominio.

## Modelo conceptual corregido

- `Account` representa la cuenta o suscripcion del `Owner`.
- `Account` tiene una o mas `Branches` o `Sucursales`.
- `Account` tiene uno o mas `Barbers`.
- `Barber` pertenece a una `Account`.
- `Barber` no queda atado obligatoriamente a una unica sucursal.
- `Barber` puede estar habilitado en una o mas `Branches`.
- La relacion `BranchBarber` o `SucursalBarbero` define que barberos se visualizan y operan en la grilla de turnos de cada sucursal.
- `User` puede estar asociado a un `Barber`.
- `User` tiene roles y permisos independientes del Barbero.
- Un `Barber` puede crear `SalesNotes` o notas de venta.
- Un `User` con permiso de ventas puede convertir una `SalesNote` en una venta mediante el facturador.
- El facturador genera `Sale`, `Payment` y `CashMovement`.
- `Administrator` ve globalmente todas las cuentas, owners, suscripciones, sucursales y metricas de la plataforma.

## Correcciones obligatorias

- No usar `Admin` para el titular de cuenta. Usar `Owner`.
- No usar `Super Admin` para el operador global del SaaS. Usar `Administrator`.
- `Owner` administra su propia cuenta o suscripcion.
- `Administrator` administra y visualiza toda la plataforma SaaS.
- `Barberia` debe tender a llamarse `Sucursal` cuando se refiere al local fisico.