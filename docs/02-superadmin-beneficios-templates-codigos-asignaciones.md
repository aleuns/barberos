# Superadmin — Beneficios, templates, códigos y asignaciones

## Fecha de trabajo

1, 2 y 3 de junio de 2026.

## Objetivo

Ordenar la superficie de Superadmin > Beneficios y overlays para que los agentes entiendan:

- qué es un template;
- qué es un código;
- qué es una asignación;
- qué es un overlay;
- qué se puede editar;
- qué significa revocar;
- qué significa desactivar un código.

## Modelo conceptual

```text
BenefitTemplate = define qué se otorga
BenefitCode = código que permite aplicar ese beneficio
BenefitAssignment = registro comercial/auditoría del beneficio otorgado
AccountAccessOverlay = efecto técnico sobre el acceso efectivo
```

## Templates

El template define el beneficio real.

Ejemplo:

```text
Template: Landing 30 días Free Pro
Key: LANDING_30
Plan efectivo: Professional
Duración: 30 días
Permanente: No
Activo: Sí
```

El campo crítico es:

```text
defaultDurationDays
```

Si está en `null`, la UI muestra `Sin default` o equivalente y el backend no puede crear un overlay temporal válido.

## Edición de templates

Se decidió implementar edición de `BenefitTemplate` desde Superadmin.

Campos editables esperados:

- nombre;
- key interna, con cuidado si ya está en uso;
- descripción;
- status aplicado;
- plan efectivo;
- duración por defecto en días;
- permanente sí/no;
- activo sí/no.

Reglas:

- Si `permanent = true`, la duración puede quedar vacía o deshabilitada.
- Si `permanent = false`, la duración debe ser positiva.
- Editar un template afecta futuros canjes.
- No recalcula overlays/asignaciones ya creadas.

Advertencia al editar:

```text
Este template tiene N códigos activos asociados. Los cambios afectarán nuevos canjes, no beneficios ya aplicados.
```

Si tiene asignaciones existentes:

```text
Este template tiene N beneficios ya aplicados. Los cambios no modifican beneficios ya otorgados.
```

## Códigos

Un código permite aplicar un template.

Ejemplo:

```text
BenefitCode: LANDING30
Template asociado: LANDING_30
Origen: plataforma / landing pública
Activo: Sí
```

El código no define la duración del beneficio.

La duración sale del template.

## Desactivar un código

Regla funcional:

```text
Desactivar un BenefitCode bloquea nuevos canjes.
No revoca beneficios ya aplicados.
```

Ejemplo:

```text
Cuenta A canjeó LANDING30 el 03/06.
Overlay activo hasta 03/07.

El 10/06 se desactiva LANDING30.

Cuenta A mantiene el overlay hasta 03/07.
Cuenta B ya no puede usar LANDING30.
```

## Revocar

`Revocar` aplica sobre una asignación ya otorgada a una cuenta concreta.

No es lo mismo que desactivar el código.

```text
Desactivar código = bloquea nuevos canjes.
Revocar asignación = quita el beneficio ya otorgado a esa cuenta.
```

Casos reales de revocación:

- beneficio aplicado a cuenta equivocada;
- abuso/fraude;
- beneficio manual cargado por error;
- convenio terminado;
- beneficio permanente que debe cortarse;
- plan efectivo incorrecto.

Confirmación recomendada:

```text
Esta acción quitará el beneficio activo de esta cuenta. El código seguirá existiendo para nuevos canjes si continúa activo.
```

Para beneficios permanentes:

```text
Este beneficio es permanente. Si lo revocás, la cuenta perderá el acceso otorgado por esta asignación.
```

## Pantalla Códigos — Copiar link

Se decidió que la acción principal no debe ser `Copiar código`, sino `Copiar link`.

Motivo: el uso operativo principal es compartir por WhatsApp, email o redes.

Regla de link público:

```text
Link para compartir → https://barberos.fashion/
Registro interno → https://app.barberos.fashion/register
```

Ejemplo para referente:

```text
https://barberos.fashion/?ref=PELITOJULI
```

Ejemplo para código de beneficio:

```text
https://barberos.fashion/?code=LANDING30
```

No usar como link compartible principal:

```text
https://app.barberos.fashion/register...
```

La landing pública debe preservar el código y llevarlo al registro.

## Pantalla Asignaciones

La pantalla inicial tenía dos bloques redundantes para el usuario:

1. cards grandes de `Overlays activos`;
2. historial/listado de asignaciones.

Decisión UX:

```text
Asignaciones = listado principal.
Overlay = detalle técnico.
Auditoría = detalle bajo demanda.
```

Se decidió quitar visualmente el bloque de cards grandes y dejar una lista compacta.

## Lista compacta de asignaciones

Columnas recomendadas:

1. Cuenta
   - nombre comercial;
   - email corto debajo si entra.

2. Beneficio
   - nombre del template;
   - código aplicado debajo.

3. Plan efectivo
   - Professional / Multi Sucursal / Inicial.

4. Inicio
   - fecha/hora corta.

5. Vencimiento
   - fecha/hora corta;
   - `Permanente` si no vence.

6. Creado por
   - nombre o email corto;
   - `Sistema` o `Alta pública` si corresponde.

7. Estado
   - Activa / Vencida / Revocada.

8. Acciones
   - Revocar;
   - Ver detalle si se implementa.

Eliminar columna `Auditoría` del listado principal.

La auditoría completa debe ir a drawer/modal/detalle bajo demanda.

## Texto helper recomendado

```text
Beneficios aplicados a cuentas. Pueden otorgar acceso temporal o permanente sin modificar la suscripción real.
```

## Filtros recomendados

- Estado: activas, vencidas, revocadas, todas.
- Código.
- Template.
- Cuenta/email.
- Tipo: temporal/permanente.
- Vencimiento.

Mantener scope pequeño si complica.

## No tocar

- Mercado Pago.
- Rebill.
- Provider selection.
- Suscripción real.
- Registro, salvo tareas específicas LANDING30.
- Modelos backend si sólo se necesita mejorar UI.

## Tests esperados

Frontend:

- Templates muestra duración `30 días` cuando `defaultDurationDays = 30`.
- Editar template carga valores actuales.
- Guardar duración llama endpoint correcto.
- Códigos muestra `Copiar link`.
- `Copiar link` copia URL pública `barberos.fashion`.
- Asignaciones ya no muestra cards grandes de overlays.
- Asignaciones muestra lista compacta con columnas definidas.
- No muestra columna `Auditoría` en listado principal.
- Revocar sigue visible para activas.

Backend, sólo si se toca endpoint:

- Listado devuelve inicio, vencimiento, creado por, código, template, plan efectivo y estado.
- Revocar no desactiva `BenefitCode`.
- Revocar no afecta otras asignaciones.

