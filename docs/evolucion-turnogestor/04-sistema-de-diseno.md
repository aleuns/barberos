# Sistema de diseño

Estado: **IMPLEMENTACIÓN INICIAL EN RAMA**

Rama de trabajo: `agent/ui-foundation-home-slice`

## Objetivo

Crear una experiencia mobile-first, gráfica y operativa inspirada en principios de aplicaciones como PedidosYa y banca móvil:

- contexto visible;
- resumen antes que detalle;
- acciones frecuentes al alcance;
- rails con propósito;
- navegación estable;
- formularios bajo demanda;
- divulgación progresiva;
- estados claros.

La referencia es el principio de interacción, no una copia visual de otra marca.

## Estado comprobado

El sistema ya cuenta con:

- componentes BF en React Native;
- `DataGrid` responsive en web;
- chrome mobile web para header, contexto, filtros y edición;
- componentes de estado, métricas y formularios en ambas plataformas.

Las brechas principales siguen siendo:

- tokens web y mobile separados;
- iconos web importados directamente y ausencia previa de iconos mobile;
- falta de BottomNavigation y ActionSheet;
- adopción parcial de patrones mobile web;
- pantallas y formularios monolíticos.

## Fundamentos implementados

`packages/ui-foundation` es la fuente compartida para contratos sin renderizado.

Contiene:

- `tokens.ts`: espaciado, radios, tipografía, movimiento, capas y targets táctiles;
- `themes.ts`: colores semánticos y temas comerciales;
- `icons.ts`: nombres semánticos de icono;
- `quick-actions.ts`: contrato de acciones rápidas;
- tests del contrato.

El target táctil mínimo compartido es 48 px.

## Temas

Existen tres temas:

- `turnogestor`;
- `turnosalon`;
- `turnoconsulta`.

Todos exponen las mismas claves semánticas: fondo, superficies, texto, borde, primario y estados de éxito, advertencia, peligro e información.

En este slice mobile todavía consume esos valores mediante el adaptador BF de `apps/mobile/src/theme/tokens.ts`. Esto preserva compatibilidad y no equivale a una migración completa de identidad visual. Web aún no consume el paquete.

## Iconos

Regla vigente:

1. el nombre semántico vive en `packages/ui-foundation/src/icons.ts`;
2. cada plataforma mantiene un único adaptador;
3. las pantallas consumen ese adaptador;
4. no se agregan SVG, emoji o glifos ad hoc dentro de pantallas.

El primer adaptador mobile es `apps/mobile/src/ui/BFIcon.tsx` y el catálogo implementado en este slice contiene `calendar` y `receipt`.

## QuickActionRail

El primer patrón implementado es `apps/mobile/src/ui/BFQuickActionRail.tsx`.

Reglas confirmadas:

- scroll horizontal manual;
- icono y verbo visibles;
- descripción breve;
- target táctil mínimo de 48 px;
- etiqueta accesible;
- sin autoplay;
- sin acciones placeholder;
- el consumidor filtra acciones por permisos antes de renderizar.

`HomeTodayScreen` es el primer consumidor. Muestra Agenda y, cuando el rol actual lo permite, Nueva venta.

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
10. Toda pantalla contempla carga, vacío, error, deshabilitado y éxito.
11. Validar como mínimo 360, 390 y 430 px en móvil.
12. Los colores de marca no quedan codificados dentro de componentes reutilizables.
13. No compartir JSX entre web y React Native; compartir semántica y contratos.
14. No crear componentes sin un consumidor real.

## Capas previstas

### Fundamentos

Implementación inicial existente: tokens, temas, iconos y QuickAction.

### Primitivos

Mobile conserva Button, Card, campos, Chip, Badge y estados BF mediante adaptadores. La normalización completa queda pendiente.

### Patrones

Implementado: QuickActionRail mobile.

Pendientes: AppHeader normalizado, BottomNavigation, MetricCardRail, EntityListItem, ActionSheet, StickyActionBar y equivalentes web.

### Composiciones de dominio

No implementadas como biblioteca en este PR. Deben surgir de slices reales.

## Validación de este bloque

- `packages/ui-foundation` compila;
- 3 tests del paquete pasan;
- el adaptador y rail mobile pasan typecheck focal estricto;
- Home transpila correctamente;
- no se tocaron web, API, Prisma ni permisos.

Antes de fusionar debe ejecutarse `npm run typecheck:mobile` en un checkout integral y realizar QA visual de Home en 360, 390 y 430 px.
