# Superadmin Cuentas — Desactivar, soft delete y futura purga

## Fecha de trabajo

3 de junio de 2026.

## Problema

Con el flujo de prueba pública Professional por 30 días, muchas cuentas pueden registrarse, probar y luego no pagar.

Es necesario que Superadmin pueda limpiar la grilla operativa sin borrar físicamente datos ni romper auditoría.

## Decisión funcional

Implementar un flujo de doble paso:

```text
Paso 1: Desactivar cuenta
Paso 2: Soft delete / ocultar cuenta
```

Futuro:

```text
Purga física/cascade delete de cuentas soft deleted con más de X meses
```

No implementar purga física todavía.

## Desactivar cuenta

Objetivo:

```text
Bloquear acceso operativo, pero mantener visible y auditable.
```

Efectos esperados:

- `Cuenta.isActive = false` o equivalente.
- `accessDecision` bloquea acceso.
- La cuenta sigue visible en Superadmin.
- Se registra motivo obligatorio.
- Se registra auditoría técnica.
- No se toca suscripción externa.
- No se revocan overlays automáticamente.

Confirmación sugerida:

```text
Esta acción bloqueará el acceso operativo de la cuenta. No elimina datos y no cancela cobros externos automáticamente.
```

Motivo obligatorio:

- trial vencido sin pago;
- cuenta de prueba;
- duplicada;
- abuso/fraude;
- pedido del cliente;
- otro.

## Soft delete

Objetivo:

```text
Ocultar cuenta de la grilla principal sin borrado físico.
```

Efectos esperados:

- `deletedAt != null` o equivalente.
- `deletionReason` guardado.
- `canBeRestored = true` si el modelo lo soporta.
- No aparece por defecto en Superadmin > Cuentas.
- Aparece con filtro `Eliminadas` o `Incluir eliminadas`.
- Puede restaurarse si corresponde.
- Mantiene datos históricos.

Confirmación fuerte:

```text
Esta acción ocultará la cuenta de la grilla principal de Superadmin. Los datos no se borran físicamente y podrá restaurarse si corresponde.
```

Pedir confirmación escrita:

```text
ELIMINAR
```

## Estados esperados

### Cuenta activa

- Visible normalmente.
- Puede desactivarse.
- Acciones: Ver detalle, Entrar, Usuarios, Desactivar.

### Cuenta desactivada

- Bloqueada por `accessDecision`.
- Visible en Superadmin.
- Puede soft-deletearse.
- Acciones: Ver detalle, Restaurar/Reactivar, Eliminar.

### Cuenta soft deleted

- No visible por defecto.
- Visible con filtro `Eliminadas`.
- Puede restaurarse.
- No debería permitir `Entrar` sin restaurar primero.

## Filtros de grilla

Agregar o ajustar filtros:

- Activas/no eliminadas por defecto.
- Activas.
- Inactivas.
- Con riesgo de cobro.
- Eliminadas.
- Todas incluyendo eliminadas.

Por defecto:

```text
No mostrar soft deleted.
```

## Estado administrativo en detalle

Agregar bloque:

- activa/inactiva;
- eliminada sí/no;
- `deletedAt`;
- `deletionReason`;
- última acción administrativa;
- posibilidad de restaurar.

## AccessDecision

Regla crítica:

```text
bloqueo administrativo > overlay de beneficio
```

Si una cuenta tiene overlay activo pero fue desactivada o soft deleted por Superadmin, debe quedar bloqueada.

No revocar overlays automáticamente al desactivar o soft-deletear.

Los overlays quedan como historial y vencen naturalmente, salvo revocación explícita.

## Futuro: purga física

No implementar todavía.

Futuro proceso de purga debe:

- listar candidatas;
- filtrar por soft deleted con más de X meses;
- mostrar preview de impacto;
- exigir backup;
- exigir confirmación fuerte;
- auditar;
- ejecutar cascade delete controlado.

## No hacer

- No borrar físicamente cuentas.
- No hacer cascade delete.
- No tocar pagos.
- No tocar Mercado Pago.
- No tocar Rebill.
- No tocar provider selection.
- No cancelar suscripciones externas automáticamente.
- No revocar overlays automáticamente.
- No eliminar usuarios.
- No eliminar barberías.
- No eliminar turnos, ventas, caja, clientes ni historial.
- No ocultar cuentas sin filtro de recuperación.

## Tests esperados

Backend:

- Superadmin puede desactivar cuenta activa con motivo.
- Usuario no Superadmin no puede desactivar.
- Cuenta desactivada bloquea `accessDecision`.
- Superadmin puede soft-deletear cuenta desactivada con motivo.
- Cuenta soft deleted no aparece por defecto.
- Cuenta soft deleted aparece con filtro.
- Soft delete no borra entidades históricas.
- Soft delete no toca MP/Rebill/provider selection.
- Restore limpia `deletedAt` y vuelve a mostrar cuenta.
- Overlay activo no habilita si la cuenta está desactivada o soft deleted.

Frontend:

- Activas muestran acción `Desactivar`.
- Desactivar pide motivo obligatorio.
- Desactivada muestra acción `Eliminar`.
- Eliminar pide confirmación `ELIMINAR`.
- Soft deleted desaparece del listado por defecto.
- Filtro `Eliminadas` las muestra.
- Soft deleted muestra acción `Restaurar`.
- No se muestra `Entrar` para soft deleted.

