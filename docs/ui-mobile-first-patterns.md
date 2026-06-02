# UI mobile-first para operaciones

Estas reglas aplican a nuevas UX operativas del sistema web, especialmente modales y formularios de uso intensivo desde celular.

## Prioridad de diseño

- Diseñar primero para móvil y luego escalar a escritorio.
- Mantener las acciones principales visibles sin depender de scroll largo o bloques decorativos grandes.
- Preferir controles compactos pero cómodos para tocar.
- Evitar patrones que empujen acciones secundarias debajo del pliegue cuando pueden convivir en la misma fila.

## Patrón SelectWithCreateAction

Usar `SelectWithCreateAction` cuando una entidad pueda seleccionarse o crearse en contexto: cliente, servicio, producto, proveedor, barbero, categoría u otros catálogos operativos.

Layout obligatorio:

- Label.
- Fila con select expandible + botón corto `+ Nuevo`.
- Mensaje inline debajo para helper, empty state o error.

Reglas:

- El botón `+ Nuevo` va siempre al lado del select.
- El select ocupa todo el ancho disponible.
- El botón ocupa sólo su contenido y mantiene identidad de acción del sistema.
- En móvil debe permanecer en la misma fila salvo anchos extremos.
- No usar links sueltos como CTA de creación.
- No usar tarjetas grandes de empty state dentro de modales operativos.

## Mensajes de campo

Usar `FieldMessage` debajo del control para:

- helper contextual
- empty state breve
- error inline
- warning inline

Reglas:

- El error de validación o guardado parcial se muestra inline en el campo o subformulario.
- No convertir errores de campo en toast.
- Los mensajes deben ser cortos, accionables y específicos.

## Toasts

Usar toast sólo para resultado de acción:

- creación correcta
- guardado correcto
- error general de una acción remota

No usar toast para reemplazar:

- helper de campo
- empty state
- validación inline

## Modal de Turnos

En `Crear turno desde la agenda`:

- Cliente y Servicio usan `SelectWithCreateAction`.
- La creación inline permanece dentro del modal.
- Al crear correctamente, la entidad queda seleccionada automáticamente.
- El estado ya cargado del turno debe preservarse.
