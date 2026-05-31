# Terminology

Guia de nomenclatura alineada con el codigo actual.

## Roles

- `Owner`: titular de la cuenta o suscripcion. No llamarlo `Admin`.
- `Barbero`: usuario operativo asociado a un profesional. El rol existe, pero todavia no queda restringido automaticamente a “solo lo mio” porque falta el vinculo estructural usuario-barbero.
- `Administrator`: operador global futuro del SaaS. No llamarlo `Super Admin`.

## Modelo vigente

- `Cuenta` es la capa comercial: plan, suscripcion, branding y acceso.
- `barberiaId` es hoy la frontera operativa real de tenancy.
- `Sucursal` existe como concepto de dominio, como campo en varios modelos y como selector de sesion, pero todavia no es una capa funcional completa en permisos ni en todos los dominios.

## Regla practica para escribir docs y UI

- Cuando hables del local fisico, preferir `Sucursal`.
- Cuando describas el aislamiento operativo actual, hablar de `barberiaId` o `barbería activa`, porque esa sigue siendo la frontera real de tenancy.
- Cuando describas el contexto interno de operacion diaria, podes hablar de `Sucursal activa`, porque hoy si existe selector de sesion para eso.
- No proponer una migracion destructiva de `barberia` a `sucursal` hasta que el modelo multi-sucursal sea funcional de punta a punta.

## Correcciones obligatorias

- No usar `Admin` para el titular de cuenta.
- No usar `Super Admin` para el operador global.
- No afirmar que `Sucursal` ya es tenant real o capa funcional completa solo porque hoy existe `activeSucursalId`.
- No afirmar que el rol `BARBERO` ya esta filtrado por `barberoId` propio.

## Resumen operativo

- `Cuenta` = contenedor comercial.
- `barberiaId` = tenant operativo actual.
- `Sucursal` = contexto operativo parcial ya implementado, pero no capa plenamente completa todavia.

## Referidos y beneficios

- `Referente` = quien invita o distribuye su link/codigo.
- `Referido` = quien llega invitado y registra una cuenta.
- `ReferralCode` = codigo de invitacion y atribucion del referente.
- `BenefitCode` = codigo comercial o de cortesia que otorga el beneficio.
- `defaultBenefitCodeId` = puente opcional entre `ReferralCode` y `BenefitCode` cuando el registro llega solo con `ref` y sin `code` explicito.
- `freeDays` en `ReferralCode` sigue existiendo como fallback legacy de compatibilidad. No debe asumirse como modelo objetivo de largo plazo.

## Regla funcional vigente al 2026-05-31

- `ReferralCode` atribuye.
- `BenefitCode` beneficia.
- `defaultBenefitCodeId` une ambos cuando no hay `code` explicito.
- `freeDays` queda como legacy fallback.