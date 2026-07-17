# Línea 01 — Fundamentos del sistema de diseño

Estado: **RELEVAMIENTO**

Prioridad: P0

Última actualización: 2026-07-17

## Problema

Web y móvil contienen interfaces extensas, poca jerarquía visual y componentes con distintos niveles de reutilización. Todavía no existe evidencia suficiente para definir qué debe compartirse como implementación y qué debe compartir sólo tokens y contrato.

## Resultado esperado

Un inventario comprobado y una propuesta mínima de biblioteca que permita construir el nuevo Home sin introducir componentes locales ni iniciar una reescritura total.

## Alcance inicial

- apps/web;
- apps/mobile;
- componentes BF;
- estilos y tokens;
- iconos;
- navegación;
- overlays;
- formularios;
- estados;
- pantallas más frecuentes;
- responsive móvil.

## Fuera de alcance

- rediseñar todas las páginas;
- implementar el constructor de formularios;
- renombrar entidades legacy;
- crear el catálogo completo de iconos de especialidad;
- decidir definitivamente la tecnología de catálogo antes del relevamiento.

## Tareas de relevamiento

- listar componentes por plataforma;
- localizar duplicados;
- detectar estilos directos;
- identificar librerías externas;
- inventariar iconos;
- relevar Home, Agenda, Clientes y Profesionales;
- probar anchos 360, 390 y 430;
- identificar formularios largos;
- clasificar BottomSheet, modal, drawer y ActionSheet;
- documentar estados faltantes;
- separar candidatos compartibles de específicos por plataforma.

## Entregables

1. Inventario de componentes.
2. Inventario de pantallas.
3. Mapa de patrones repetidos.
4. Propuesta de tokens.
5. Propuesta de biblioteca inicial.
6. Plan de migración del Home.
7. Riesgos y deuda no abordada.

## Criterios de aceptación

- cada afirmación relevante enlaza archivos reales;
- web y móvil se evalúan por separado;
- se explica qué se comparte y qué no;
- la propuesta inicial tiene alcance acotado;
- no se construyen componentes teóricos sin consumidor;
- el Home puede ser la primera implementación de referencia;
- el checkpoint queda actualizado.

## Validaciones esperadas

En esta fase predominan inspección de código y QA visual. Si se cambia código, agregar build, typecheck y pruebas de las superficies afectadas.
