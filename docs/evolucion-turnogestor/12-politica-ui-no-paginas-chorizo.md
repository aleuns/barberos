# Política UI TurnoGestor — No páginas chorizo

Estado: **OBLIGATORIA**

Aplica a cualquier agente que diseñe, implemente, revise o corrija pantallas web o mobile de TurnoGestor, con atención especial a Superadmin y anchos reducidos.

## Objetivo

Evitar interfaces largas, anchas o inusables. Las pantallas deben ser compactas, progresivas y operativas. Tener más permisos o más información disponible no justifica mostrar todo al mismo tiempo.

## Reglas obligatorias

### 1. No construir páginas chorizo

No apilar lista o tabla, detalle, edición, SEO, JSON-LD, FAQ, acciones y formularios extensos en una única página vertical interminable.

La cantidad de capacidades no determina la longitud inicial de la pantalla. El usuario debe acceder a información secundaria bajo demanda.

### 2. No permitir overflow horizontal de página

Si aparece scroll horizontal en `body` o en el layout principal, existe un bug de UX y debe corregirse antes de cerrar la tarea.

Las tablas deben reducir columnas, adaptarse o convertirse en listas o cards. Un contenedor con scroll horizontal interno sólo es aceptable cuando el contenido realmente exige formato tabular y no rompe el body.

No usar anchos fijos ni `min-width` que desborden el viewport.

### 3. Mantener las acciones dentro del viewport

Acciones como Editar, Desactivar, Ver, Guardar, Cancelar o Crear deben permanecer visibles y utilizables. No pueden quedar cortadas a la derecha, ocultas bajo barras del sistema ni depender del scroll horizontal de página.

Las acciones secundarias pueden moverse a un menú, ActionSheet, drawer o panel de detalle.

### 4. Separar lista, detalle y edición

El patrón base para entidades administrativas es:

- lista compacta;
- selección de un registro;
- detalle en panel lateral, drawer, modal o ruta específica;
- edición en drawer, modal o ruta específica;
- SEO y configuración avanzada en pestaña o acordeón cerrado por defecto.

No renderizar formularios de edición completos debajo de listas extensas.

### 5. Aplicar progressive disclosure

La vista inicial muestra primero lo operativo:

- nombre;
- estado;
- conteo o resumen breve;
- acción principal.

Mover al detalle:

- descripción extensa;
- orden y datos secundarios;
- SEO y canonical;
- FAQ y JSON-LD;
- metadata;
- textos largos;
- configuración avanzada.

### 6. Superadmin debe ser preciso, no gigante

Las pantallas Superadmin deben priorizar control, lectura rápida y acciones seguras. El acceso a más información no obliga a presentarla toda abierta.

En desktop, preferir master-detail:

- lista o tabla compacta a la izquierda;
- detalle a la derecha;
- edición bajo demanda.

### 7. En mobile usar cards o listas compactas

En mobile o ancho reducido:

- no usar tablas anchas;
- usar una card o fila compacta por entidad;
- ocultar columnas secundarias;
- apilar acciones o moverlas a un menú;
- abrir detalle en pantalla, drawer o modal, o mostrarlo asociado al registro seleccionado;
- limitar listas extensas para que el detalle no quede después de un recorrido innecesario.

### 8. Dividir formularios largos

Separar formularios extensos en secciones como:

- General;
- Landing;
- SEO;
- FAQ;
- Estado;
- Avanzado.

No abrir todas las secciones al mismo tiempo. Mantener Guardar y Cancelar visibles mediante una barra de acciones fija o sticky cuando corresponda.

No colocar formularios extensos en modales pequeños; usar un drawer amplio, modal con scroll interno controlado o ruta específica.

### 9. SEO no pertenece a la lista principal

SEO, canonical, FAQ, JSON-LD y metadata deben vivir en una pestaña SEO, acordeón avanzado, drawer de detalle o ruta específica. La lista principal sólo puede mostrar un indicador resumido si resulta operativo.

### 10. Si una tabla no entra, no se fuerza

Reducir la tabla a información esencial:

- nombre;
- estado;
- conteo o resumen;
- acción principal.

Mover columnas secundarias al detalle. En mobile, reemplazarla por cards antes que comprimir texto y acciones hasta volverlos inusables.

### 11. No duplicar navegación

Si una pantalla ya tiene menú lateral y tabs superiores, evitar que ambos compitan por espacio o provoquen scroll horizontal del body.

Las tabs deben caber, envolver de forma legible o convertirse en selector o menú en anchos reducidos. No truncar etiquetas hasta volverlas ambiguas.

## Declaración previa obligatoria

Antes de implementar una pantalla nueva o una reorganización material, el agente debe declarar:

- patrón usado: lista + detalle, cards, drawer, wizard, tabs o ruta específica;
- qué información queda visible inicialmente;
- qué información queda bajo demanda;
- cómo se comporta en mobile;
- cómo se mantendrán visibles las acciones principales.

Esta declaración debe apoyarse en el código real y en el flujo del usuario, no ser una descripción genérica.

## Validación visual mínima

Probar como mínimo:

- desktop normal;
- 430 px;
- 390 px.

Cuando la pantalla sea exclusivamente mobile nativa, validar 390 y 430 dp además del tamaño objetivo soportado por la aplicación.

En cada ancho comprobar:

- `body` o layout principal sin overflow horizontal;
- acciones principales visibles y utilizables;
- listas, cards y tablas sin cortes incoherentes;
- navegación legible;
- detalle y edición accesibles sin una página vertical innecesariamente larga;
- secciones avanzadas cerradas por defecto;
- barras fijas sin cubrir controles o contenido.

Una compilación correcta no sustituye esta validación.

## Criterio de cierre

La tarea no está terminada si:

- existe overflow horizontal del body;
- una acción queda fuera del viewport;
- una tabla se corta sin alternativa responsive;
- lista, detalle y edición continúan apilados sin control;
- SEO o formularios avanzados aparecen completamente abiertos por defecto;
- no se validaron desktop, 430 px y 390 px cuando aplican.

No aceptar “funciona” como cierre si visualmente la pantalla queda cortada o exige desplazamiento innecesario.