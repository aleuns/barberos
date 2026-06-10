# Política mobile operativa global

## Fecha de consolidación

10 de junio de 2026.

## Objetivo

Formalizar una política mobile operativa global para Barber Manager a partir del piloto ya estabilizado en Turnos.

Esta política busca evitar soluciones aisladas por pantalla y fijar una jerarquía consistente para navegación, contexto, filtros, contenido y edición/creación en mobile.

## Alcance

Aplica a pantallas operativas de `apps/web` y, en una fase posterior, a pantallas de plataforma/Superadmin.

En este documento no se define lógica de negocio nueva ni cambios backend. Sólo se fija política de diseño, jerarquía visual, componentes reutilizables, orden de expansión y validaciones.

## Política general

En mobile, toda pantalla operativa debe separar explícitamente:

1. navegación global;
2. contexto operativo activo;
3. acciones y filtros de pantalla;
4. contenido principal;
5. acciones persistentes de edición o creación cuando aplique.

Regla principal:

Nada interno de una pantalla debe competir con la navegación global, el contexto activo o las acciones persistentes de edición.

## Componentes base

Los siguientes componentes quedan como base compartida del sistema para mobile:

- `MobileOperationalHeader`
- `MobileContextSwitcher`
- `MobileScreenActionsBar`
- `MobileFiltersSheet`
- `MobileEditActionBar`
- `MobileBottomSheet`

Objetivo de esta capa:

- evitar que cada módulo invente su propio header mobile;
- unificar filtros como sheet modal;
- unificar acciones persistentes de edición;
- congelar comportamiento de capas, scroll y prioridad visual.

## Jerarquía operativa final

En estado normal, la jerarquía visual mobile debe ser:

1. Header global sticky.
2. Contexto activo compacto.
3. Barra de acciones o filtros de pantalla.
4. Contenido principal.

Cuando la pantalla entra en edición o creación, la jerarquía pasa a ser:

1. Header global sticky.
2. Formulario o detalle editable.
3. Footer sticky de edición.

En ese estado, la barra de acciones o filtros de pantalla debe ocultarse o perder prioridad visual y táctil.

## Estado normal de pantalla operativa

Patrón esperado:

```text
Header global sticky
☰ Pantalla · Barbería / Sucursal

Contexto activo compacto
Barbería · Sucursal ▾

Action bar de pantalla
Buscar / Filtros / Nuevo / Fecha / Estado

Contenido principal
Lista / grilla / agenda / cards
```

Reglas:

- el header global siempre queda visible;
- el contexto activo debe ser compacto y legible;
- la action bar no debe mezclarse con headers internos de cards o grillas;
- el contenido principal debe aparecer rápido y sin bloques inline que consuman media pantalla antes de llegar al valor principal.

## Filtros

Los filtros mobile deben seguir estas reglas:

- siempre en bottom sheet;
- nunca inline como bloque expandido sobre la pantalla operativa;
- no empujan contenido;
- usan backdrop;
- tienen footer fijo;
- incluyen `Limpiar`, `Cancelar` y `Aplicar`;
- trabajan con `draftFilters` hasta aplicar;
- el contador refleja sólo filtros aplicados;
- cerrar o cancelar no debe mutar el estado aplicado.

Patrón esperado:

```text
Bottom sheet de filtros
- no empuja contenido
- tiene backdrop
- usa draft hasta aplicar
- footer fijo con Limpiar / Cancelar / Aplicar
```

## Edición y creación

Toda edición mobile debe tener acciones persistentes.

Reglas:

- `Cancelar` y `Guardar` o `Aceptar` o `Confirmar` deben permanecer visibles;
- usar `MobileEditActionBar` como componente base;
- por defecto, las acciones persistentes deben renderizarse en footer sticky inferior;
- sólo usar barra superior en casos excepcionales y justificados por la pantalla;
- el formulario debe ser scrolleable sin perder las acciones;
- no dejar la única acción de guardado al final del formulario;
- el footer debe tener fondo sólido y borde superior;
- el footer debe respetar `env(safe-area-inset-bottom)`;
- el contenido debe reservar padding inferior suficiente para que el último campo no quede tapado;
- si la pantalla tiene filtros o acciones normales, esas acciones se ocultan o quedan fuera de prioridad mientras dura la edición.

Patrón esperado:

```text
Header global sticky

Formulario

Footer sticky inferior
Cancelar · Guardar/Aceptar/Confirmar
```

## Drawer de menú

El drawer mobile representa navegación global, no contenido de la pantalla.

Reglas:

- debe aparecer por encima del contexto activo;
- debe usar `portal` y `fixed` si hace falta;
- no puede quedar debajo de cards, grillas, filtros o formularios;
- su backdrop debe bloquear interacción con la pantalla operativa mientras está abierto.

## Z-index recomendado

Escala recomendada:

```text
100  Bottom sheets / modales activos
90   Drawer menú global
80   Backdrop
60   Header global mobile
58   Edit action bar
55   Screen action bar
50   Contexto activo compacto
20   Headers internos de grilla
1    Contenido normal
```

Regla de implementación:

Nada interno de una pantalla puede pasar por encima del menú, filtros, contexto o acciones persistentes de edición.

## Reglas por tipo de pantalla

### Pantallas con listas

Ejemplos:

- Clientes
- Productos
- Proveedores
- Cuentas
- Referidos
- Notificaciones

Patrón mobile:

```text
Header
Action bar: Buscar / Filtros / Nuevo
Lista
```

Los filtros van a bottom sheet.

### Pantallas con grilla o agenda

Ejemplos:

- Turnos
- Caja mensual
- Reportes

Patrón mobile:

```text
Header
Action bar específica
Grilla o contenido
```

Los headers internos nunca deben subir por encima de la action bar ni del contexto activo.

### Pantallas con formularios

Ejemplos:

- Nuevo cliente
- Editar producto
- Nueva venta
- Editar turno
- Nueva compra

Patrón mobile:

```text
Header
EditActionBar: Cancelar / Guardar
Formulario scrolleable
```

Por defecto, ese `EditActionBar` vive abajo como footer sticky inferior.

### Pantallas con detalle

Ejemplos:

- Detalle de cuenta
- Detalle de solicitud
- Detalle de beneficio
- Detalle de venta

Patrón mobile:

```text
Header
Action bar de detalle: Volver / Acción principal / Más
Contenido del detalle
```

Acciones destructivas o secundarias deben caer en `Más` o en bottom sheet, no competir con la acción principal.

## Prioridad de expansión

La prioridad no debe decidirse por afinidad técnica sino por uso operativo, exposición en navegación y necesidad de acción rápida en mobile.

### Criterios de prioridad

1. pantallas top-level visibles en sidebar operativo;
2. flujos con acción transaccional frecuente;
3. pantallas con formularios o detalle donde hoy perder acciones sea costoso;
4. pantallas con uso en sucursal o piso operativo antes que slices administrativos menos frecuentes.

### Prioridad recomendada

Primera oleada:

1. Solicitudes públicas.
2. Ventas.
3. Clientes.
4. Profesionales / Barberos.

Racional:

- `Solicitudes` es top-level, tiene badge operativo y combina listado, detalle, aprobación, rechazo y comunicación;
- `Ventas` es flujo transaccional central y ya está conectado a turnos y cobro;
- `Clientes` concentra búsqueda, alta rápida y cuenta corriente;
- `Barberos` es alta frecuencia operativa y afecta agenda y servicios habilitados.

Segunda oleada:

- Productos.
- Servicios.
- Caja.
- Compras.
- Proveedores.
- Inventario.

Racional:

- siguen siendo operativos, pero suelen tolerar mejor una migración posterior que los flujos de atención, cobro y agenda.

Tercera oleada:

- Superadmin Cuentas.
- Referidos.
- Beneficios.
- Notificaciones.
- Configuraciones.

Racional:

- son importantes, pero su frecuencia de uso mobile suele quedar detrás de la operación diaria de sucursal;
- primero conviene congelar la política en el plano operativo antes de trasladarla a plataforma.

## Orden de expansión por slices

Secuencia recomendada:

1. `Turnos` como slice base ya consolidado.
2. `Solicitudes públicas` mobile.
3. `Ventas` mobile.
4. `Clientes` y `Profesionales` mobile.
5. `Superadmin Cuentas`.

Regla de ejecución:

Documentar política, congelar jerarquía, reutilizar componentes y expandir por slices. No propagar cambios visuales módulo por módulo sin una regla previa común.

## Validaciones responsive

Cada slice debe validar como mínimo:

- `360px`;
- `390px`;
- `430px`;
- menú accesible desde cualquier scroll;
- contexto activo accesible;
- filtros en bottom sheet;
- acciones persistentes visibles en edición;
- contenido principal visible rápido;
- tests focales por pantalla;
- `npm run build -w @barberos/web`.

En pantallas con edición o creación, además validar:

- `Cancelar` visible;
- `Guardar`, `Aceptar` o `Confirmar` visible;
- action bar normal de pantalla oculta o fuera de prioridad;
- ausencia de intercepción táctil por z-index del header o del contexto.

## Reglas de no tocar

Una tarea de política mobile no debe usarse para cambiar dominio o negocio.

No tocar por defecto:

- backend;
- pagos;
- Mercado Pago;
- Rebill;
- provider selection;
- lógica de negocio de ventas, compras, agenda o suscripciones.

Regla adicional:

No mezclar una tarea de layout mobile con refactors amplios de rutas, contratos, permisos o entidades.

## Criterio para futuros agentes

Ante una nueva pantalla mobile, el agente debe decidir primero qué estado resuelve:

1. estado normal;
2. filtros;
3. edición o creación;
4. detalle;
5. navegación global o contexto.

Después debe reutilizar componentes y jerarquía existente antes de proponer un patrón nuevo.

## Resumen ejecutivo

La decisión correcta es tratar el refinamiento mobile de Turnos como política global del sistema.

Camino sano:

```text
Documentar política
→ congelar jerarquía visual
→ consolidar componentes reutilizables
→ expandir por pantalla
→ validar mobile por slice
```

Esto reduce soluciones improvisadas, mejora consistencia operativa y hace que futuras migraciones mobile sean acumulativas en vez de divergentes.# Política mobile operativa global

## Fecha de consolidación

10 de junio de 2026.

## Objetivo

Formalizar una política mobile operativa reutilizable para Barber Manager a partir del piloto validado en Turnos.

La meta no es acumular ajustes aislados por pantalla, sino congelar una jerarquía visual y de interacción común para todas las pantallas operativas antes de expandir el refinamiento al resto del sistema.

## Alcance de esta política

Aplica a pantallas operativas mobile del plano barbería/sucursal y deja preparado el camino para el plano Superadmin.

Esta política cubre:

- navegación global;
- contexto operativo activo;
- acciones y filtros de pantalla;
- contenido principal;
- acciones persistentes de edición o creación;
- reglas de capas y validación responsive.

Esta política no habilita cambios de negocio ni de backend.

## Política general

En mobile, toda pantalla operativa debe separar y priorizar explícitamente:

1. navegación global;
2. contexto operativo activo;
3. acciones y filtros de pantalla;
4. contenido principal;
5. acciones persistentes de edición o creación, cuando correspondan.

Regla principal:

Nada interno de una pantalla puede quedar por encima de la navegación global, del contexto activo, de los filtros activos ni de la barra persistente de edición.

## Componentes base reutilizables

La expansión debe apoyarse en componentes compartidos. Las pantallas no deberían inventar headers, drawers, filtros o barras de edición propias si ya existe una pieza base.

Componentes base:

- `MobileOperationalHeader`
- `MobileContextSwitcher`
- `MobileScreenActionsBar`
- `MobileFiltersSheet`
- `MobileEditActionBar`
- `MobileBottomSheet`

Objetivo de esta capa base:

- congelar layout y jerarquía mobile;
- evitar soluciones divergentes por módulo;
- simplificar validación visual y testing focal;
- permitir migración gradual por slices.

## Estado normal de pantalla operativa

Estado esperado:

```text
Header global sticky
☰ Pantalla · Barbería / Sucursal

Contexto activo compacto
Barbería · Sucursal ▾

Action bar de pantalla
Buscar / Filtros / Nuevo / Fecha / Estado

Contenido principal
Lista / grilla / agenda / cards
```

Reglas:

- el header global mobile debe permanecer sticky;
- el contexto activo debe mantenerse compacto y visible;
- la action bar de pantalla debe concentrar acciones rápidas y filtros, no fragmentarse en múltiples headers internos;
- el contenido principal debe aparecer rápido y no empezar desplazado por paneles inline;
- headers internos de tablas, grillas o agendas no deben competir con la barra de acciones.

## Estado con filtros abiertos

Patrón obligatorio:

```text
Bottom sheet de filtros
- no empuja contenido
- tiene backdrop
- tiene Limpiar / Cancelar / Aplicar
- usa draft hasta aplicar
```

Reglas:

- los filtros van siempre a `bottom sheet`, no inline;
- la apertura de filtros no debe empujar agenda, listas ni cards;
- el sheet debe abrir con backdrop;
- el footer del sheet debe quedar fijo;
- las acciones estándar son `Limpiar`, `Cancelar`, `Aplicar`;
- la pantalla debe mantener `draftFilters` separados de `appliedFilters`;
- el contador visible debe reflejar sólo filtros aplicados;
- `Cancelar` debe descartar borradores;
- `Aplicar` debe confirmar y cerrar;
- mientras el sheet esté abierto, el contenido de fondo queda en segundo plano.

## Estado de edición o creación

Patrón obligatorio:

```text
Header global sticky

Barra sticky de edición
Cancelar · Guardar/Aceptar/Confirmar

Formulario
```

Reglas:

- toda edición mobile debe tener acciones persistentes visibles;
- `Cancelar` y `Guardar`, `Aceptar` o `Confirmar` no pueden quedar sólo al final del formulario;
- la pantalla debe usar `MobileEditActionBar`;
- la barra de edición debe quedar pegada debajo del header global;
- en modo edición, la barra de acciones y filtros de pantalla pierde prioridad o se oculta;
- el formulario puede scrollear, pero la decisión principal debe seguir accesible;
- para formularios largos, las acciones destructivas o secundarias deben quedar debajo o en un sheet aparte, sin competir con la acción principal.

## Drawer de menú global

El drawer mobile representa navegación global.

Reglas:

- debe aparecer por encima del contexto activo;
- puede usar `portal` y `fixed` si hace falta;
- no puede quedar debajo de cards, grids, filtros o barras internas;
- el backdrop debe bloquear la interacción con el contenido de fondo;
- debe cerrarse de forma consistente con tap fuera o acción explícita;
- si la pantalla tiene scroll o paneles internos, el drawer sigue teniendo prioridad máxima dentro del plano operativo.

## Z-index recomendado

Escala consolidada:

```text
100  Bottom sheets / modales activos
90   Drawer menú global
80   Backdrop
60   Header global mobile
58   Edit action bar
55   Screen action bar
50   Contexto activo compacto
20   Headers internos de grilla
1    Contenido normal
```

Reglas:

- la escala debe mantenerse estable entre pantallas;
- no subir z-index de elementos internos como parche local sin revisar la jerarquía completa;
- si una pantalla necesita una capa nueva, debe justificarse sin romper la escala existente;
- una barra sticky de edición no debe quedar debajo del header global ni encima del drawer;
- un header interno de agenda o tabla nunca debe pasar por encima de navegación, filtros o edición activa.

## Reglas por tipo de pantalla

### Pantallas con listas

Ejemplos:

- Clientes
- Productos
- Proveedores
- Cuentas
- Referidos
- Notificaciones

Patrón mobile:

```text
Header
Action bar: Buscar / Filtros / Nuevo
Lista
```

Reglas:

- búsquedas y filtros fuera del body principal;
- filtros en bottom sheet;
- alta o edición con barra persistente si el formulario abre sobre la misma pantalla.

### Pantallas con grilla o agenda

Ejemplos:

- Turnos
- Caja mensual
- Reportes

Patrón mobile:

```text
Header
Action bar específica
Grilla o contenido
```

Reglas:

- la barra de acciones va por encima del contenido y por debajo del header global;
- headers internos nunca deben quedar por encima de la action bar;
- filtros y leyendas largas salen del flujo principal y pasan a sheet o panel secundario.

### Pantallas con formularios

Ejemplos:

- Nuevo cliente
- Editar producto
- Nueva venta
- Editar turno
- Nueva compra

Patrón mobile:

```text
Header
EditActionBar: Cancelar / Guardar
Formulario scrolleable
```

Reglas:

- evitar CTA principal sólo al final del form;
- los formularios deben seguir siendo legibles con scroll largo;
- si hay acciones críticas adicionales, agruparlas sin romper la prioridad de guardar.

### Pantallas con detalle

Ejemplos:

- Detalle de cuenta
- Detalle de solicitud
- Detalle de beneficio
- Detalle de venta

Patrón mobile:

```text
Header
Action bar de detalle: Volver / Acción principal / Más
Contenido del detalle
```

Reglas:

- la acción principal debe quedar clara;
- acciones destructivas o secundarias deberían agruparse en `Más` o en un bottom sheet;
- el contenido del detalle no debe mezclarse con filtros inline.

## Priorización de expansión

La prioridad no debe definirse por conveniencia técnica sino por frecuencia de uso, relación con el flujo operativo diario y cercanía a ingresos o atención al cliente.

### Prioridad alta inmediata

1. Solicitudes públicas
2. Ventas
3. Clientes
4. Profesionales

Justificación:

- `Solicitudes públicas` está pegada al flujo de Turnos y comparte estados, revisión operativa y comunicación con cliente;
- `Ventas` impacta cobro, facturación desde turno y operación diaria de caja;
- `Clientes` aparece como dependencia natural de Turnos y Ventas;
- `Profesionales` sostiene asignación operativa, disponibilidad y contexto de agenda.

### Prioridad media operativa

1. Productos
2. Servicios
3. Caja
4. Compras
5. Proveedores
6. Inventario

Justificación:

- son módulos de operación interna frecuentes, pero menos inmediatos que agenda, atención al cliente y venta diaria;
- concentran formularios largos y filtros que hoy se benefician directamente de la política definida;
- conviene migrarlos cuando la base reusable ya esté estable.

### Prioridad posterior de plataforma

1. Superadmin Cuentas
2. Referidos
3. Beneficios
4. Notificaciones
5. Configuraciones

Justificación:

- pertenecen a administración de plataforma o backoffice;
- tienen menor frecuencia operativa diaria que agenda, venta o atención;
- aun así necesitan la misma política visual para evitar excepciones en mobile.

## Orden de expansión por fases

### Fase 1

Consolidar base reusable:

- `MobileOperationalHeader`
- `MobileContextSwitcher`
- `MobileScreenActionsBar`
- `MobileFiltersSheet`
- `MobileEditActionBar`
- `MobileBottomSheet`

Objetivo:

que las demás pantallas no implementen variantes incompatibles.

### Fase 2

Expandir a pantallas operativas de mayor uso:

- Solicitudes públicas
- Ventas
- Clientes
- Profesionales

### Fase 3

Expandir a operación administrativa interna:

- Productos
- Servicios
- Caja
- Compras
- Proveedores
- Inventario

### Fase 4

Expandir al plano Superadmin:

- Cuentas
- Referidos
- Beneficios
- Notificaciones
- Configuraciones

## Slices sugeridos de implementación posterior

Después de esta documentación, la expansión recomendada es:

1. Aplicar `MobileEditActionBar` en Turnos como patrón consolidado del piloto.
2. Migrar Solicitudes públicas mobile.
3. Migrar Ventas mobile.
4. Migrar Clientes y Profesionales.
5. Migrar Superadmin Cuentas.

## Validaciones responsive obligatorias

En cada slice mobile operativo validar como mínimo:

- viewport `360px`;
- viewport `390px`;
- viewport `430px`;
- menú accesible desde cualquier scroll;
- contexto activo accesible;
- filtros como bottom sheet;
- botones de edición visibles durante scroll;
- contenido principal visible rápido;
- tests focales por pantalla;
- `build` del workspace `@barberos/web`.

Reglas de validación:

- validar primero el slice tocado, no toda la aplicación;
- medir visibilidad real de acciones persistentes, no sólo presencia en DOM;
- si una barra queda visible pero no clickeable, el slice no está validado;
- si una solución requiere tocar negocio, detener el slice y separar layout de lógica.

## Reglas de no tocar

Esta política mobile no autoriza cambios en:

- backend;
- Prisma;
- pagos;
- Mercado Pago;
- Rebill;
- provider selection;
- lógica de negocio asociada a ventas, suscripciones o integraciones.

Regla operativa:

No cambiar lógica de negocio para resolver una tarea de layout, jerarquía visual o interacción mobile.

## Criterio final

Conviene implementarlo como política global del sistema.

Camino recomendado:

```text
Documentar política
→ congelar jerarquía visual
→ consolidar componentes reutilizables
→ expandir por pantalla
→ validar mobile por slice
```

Ese orden reduce soluciones improvisadas por módulo y deja un patrón replicable para futuras pantallas operativas.