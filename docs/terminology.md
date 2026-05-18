# Terminology

Guia de nomenclatura alineada con el codigo actual.

## Roles

- `Owner`: titular de la cuenta o suscripcion. No llamarlo `Admin`.
- `Barbero`: usuario operativo asociado a un profesional. El rol existe, pero todavia no queda restringido automaticamente a “solo lo mio” porque falta el vinculo estructural usuario-barbero.
- `Administrator`: operador global futuro del SaaS. No llamarlo `Super Admin`.

## Modelo vigente

- `Cuenta` es la capa comercial: plan, suscripcion, branding y acceso.
- `barberiaId` es hoy la frontera operativa real de tenancy.
- `Sucursal` existe como concepto de dominio y como campo en varios modelos, pero todavia no es una capa funcional completa en UI ni permisos.

## Regla practica para escribir docs y UI

- Cuando hables del local fisico, preferir `Sucursal`.
- Cuando describas el aislamiento operativo actual, hablar de `barberiaId` o `barbería activa`, porque eso es lo que realmente cambia hoy en la sesion.
- No proponer una migracion destructiva de `barberia` a `sucursal` hasta que el modelo multi-sucursal sea funcional de punta a punta.

## Correcciones obligatorias

- No usar `Admin` para el titular de cuenta.
- No usar `Super Admin` para el operador global.
- No afirmar que hoy existe selector funcional real de sucursal si en realidad el flujo cambia `activeBarberiaId`.
- No afirmar que el rol `BARBERO` ya esta filtrado por `barberoId` propio.

## Resumen operativo

- `Cuenta` = contenedor comercial.
- `barberiaId` = tenant operativo actual.
- `Sucursal` = direccion de evolucion del dominio, no capa plenamente implementada todavia.