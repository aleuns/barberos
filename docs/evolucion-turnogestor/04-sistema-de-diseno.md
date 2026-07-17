# Sistema de diseño

Estado: **PROPUESTA / PENDIENTE DE RELEVAMIENTO**

## Objetivo

Crear una experiencia mobile-first, gráfica y operativa inspirada en principios de aplicaciones como PedidosYa y banca móvil:

- contexto visible;
- resumen antes que detalle;
- acciones frecuentes al alcance;
- carruseles o rails con propósito;
- navegación estable;
- formularios bajo demanda;
- divulgación progresiva;
- estados claros.

La referencia es el principio de interacción, no una copia visual de otra marca.

## Principios obligatorios

1. Una intención principal por pantalla.
2. Lectura antes que edición.
3. Resumen antes que detalle.
4. Acciones expresadas como verbos.
5. Máximo cinco destinos persistentes en navegación móvil.
6. Acciones frecuentes visibles; secundarias en ActionSheet.
7. BottomSheet para tareas breves, no para formularios extensos.
8. Barra de acción fija en altas y ediciones.
9. No colocar formularios largos en modales pequeños.
10. Toda pantalla debe contemplar carga, vacío, error, deshabilitado y éxito.
11. Validar como mínimo 360, 390 y 430 px en móvil.
12. Los colores de marca no deben quedar codificados dentro de componentes reutilizables.

## Capas de la biblioteca

### Fundamentos

- colores semánticos;
- tipografía;
- espaciado;
- radios;
- bordes;
- sombras;
- tamaños táctiles;
- breakpoints;
- animaciones;
- z-index.

### Primitivos

Button, IconButton, campos, Checkbox, RadioGroup, Switch, Badge, Chip, Avatar, Card, Divider, Skeleton, Spinner, Alert y Toast.

### Patrones

AppHeader, BottomNavigation, ContextSelector, QuickActionRail, MetricCard, EntityListItem, SearchToolbar, FilterSheet, ActionSheet, StickyActionBar, FormSection, DetailSection, Timeline y ConfirmDialog.

### Composiciones de dominio

TodayOverview, UpcomingAppointments, BookingRequests, CustomerSummary, ProfessionalAgenda, CashSummary, StockAlerts y AttentionRecordSummary.

## Carruseles permitidos

- QuickActionRail: acciones operativas.
- ModuleCardRail: familias de módulos.
- MetricCardRail: indicadores resumidos.
- PendingTaskRail: pendientes con intervención.

No usar carruseles para ocultar información crítica ni como decoración automática.

## Iconos

### Funcionales

Usar una base SVG coherente para convenciones universales. Deben envolverse detrás de una API propia que controle tamaño, color, accesibilidad y estado.

### De dominio

Puede crearse identidad propia para especialidades, recursos y módulos. Antes de producir piezas se debe definir estilo, contenedor, paleta, proporciones y tamaños de uso.

### Regla

Ninguna pantalla debe incorporar SVGs o emojis ad hoc si existe o corresponde crear un icono semántico común.

## Formularios largos

- detalle en modo lectura;
- edición explícita;
- secciones o pasos;
- acción primaria fija;
- confirmación antes de perder cambios;
- selectores complejos fuera del flujo principal;
- mobile full-screen para tareas importantes.

## Reutilización web y móvil

Compartir tokens, nombres, contratos, iconos y comportamiento esperado. Evaluar por separado si conviene compartir la implementación. React DOM y React Native pueden necesitar componentes hermanos con la misma semántica.

## Pendiente

Este documento debe actualizarse después del inventario real. Ningún nombre de componente aquí implica que ya exista.
