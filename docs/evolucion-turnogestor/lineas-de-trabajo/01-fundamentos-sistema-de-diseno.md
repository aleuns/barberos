# Línea 01 — Fundamentos del sistema de diseño

Estado: **VALIDACION**

Prioridad: P0

Última actualización: 2026-07-24

Integración: `main@e4df4c3` mediante PR #5

## Problema confirmado

Web y mobile tienen bases visuales distintas y todavía ligadas a la identidad legacy. También existen pantallas extensas y patrones reutilizables incompletos.

Evidencia principal:

- web define una paleta corta en `apps/web/tailwind.config.ts` y usa numerosos valores directos en páginas;
- mobile concentra colores, espaciado y radios en `apps/mobile/src/theme/tokens.ts`;
- mobile ya tenía componentes `BF*`, aunque sin contrato compartido ni rail de acciones;
- `apps/mobile/src/screens/QuickSaleScreen.tsx` supera 800 líneas;
- web ya tiene `DataGrid` responsive y chrome mobile, pero su adopción no cubre todas las pantallas operativas;
- no existía un registro propio de iconos compartido entre plataformas.

## Decisión vigente

`packages/ui-foundation` es un paquete TypeScript puro, sin React ni React Native.

Comparte solamente:

- tokens de espaciado, radios, tipografía, movimiento, capas y targets táctiles;
- colores semánticos y contraste verificable;
- temas `turnogestor`, `turnosalon` y `turnoconsulta`;
- `IconName`;
- contrato y validador de `QuickAction`.

Las implementaciones visuales continúan siendo específicas por plataforma. No se comparte JSX entre React DOM y React Native.

## Hechos implementados

### Resolución del paquete

`packages/ui-foundation/package.json` expone `src/index.ts` a React Native mediante el campo `react-native` y la condición homónima de `exports`. Esto permite que Metro resuelva el paquete sin un `dist` previo. Los consumidores no nativos y las declaraciones TypeScript continúan usando `dist`, generado por el build del workspace.

### Compatibilidad BF

`apps/mobile/src/theme/tokens.ts` adapta el tema semántico `turnosalon` a los nombres consumidos por los componentes BF:

- `ink` desde `text`;
- `muted` desde `textMuted`;
- `accent` desde `primary`;
- `accentSoft` desde `primarySoft`.

Los componentes `BF*` no se eliminan y la migración visual no es masiva. Web todavía no consume este paquete.

### Primer consumidor real

Se agregaron:

- `apps/mobile/src/ui/BFIcon.tsx`;
- `apps/mobile/src/ui/BFQuickActionRail.tsx`.

`BFIcon` usa un switch exhaustivo. Un nuevo `IconName` produce un error de compilación hasta que el adaptador lo implemente.

El catálogo inicial es deliberadamente pequeño:

- `calendar`;
- `receipt`.

`HomeTodayScreen` usa el rail con:

- Agenda, siempre disponible;
- Nueva venta, sólo cuando la política compartida `canAccessPermission(activeRole, 'sales')` lo permite.

Los destinos se resuelven mediante un handler exhaustivo por `HomeQuickActionId`. No se duplican roles ni se usa un fallback implícito. Los tiles deshabilitados de Solicitudes y Caja fueron retirados.

### Accesibilidad cromática

El tema TurnoSalón usa `#994a1e` como primario. Los tests cubren una relación mínima 4.5:1 en las combinaciones semánticas de texto de los tres temas.

## Validaciones ejecutadas

- build TypeScript de `packages/ui-foundation`: correcto;
- tests del paquete: 4 de 4 correctos;
- smoke de resolución de consumidor con condición `react-native`: correcto;
- typecheck estricto focal de `tokens.ts`, `BFIcon.tsx` y `BFQuickActionRail.tsx`: correcto;
- transpilación TSX focal de `HomeTodayScreen.tsx`: correcta;
- estructura del workspace y dependencia mobile: comprobada.
- `npm run typecheck:mobile`: correcto antes de integrar;
- Expo/Metro: iniciado correctamente;
- flujo `Login → ContextSelection → HomeToday`: comprobado;
- navegación de Agenda y Nueva venta: comprobada;
- Home sin overflow horizontal en 360, 390 y 430 px.

La validación en navegador responsive no sustituye una pasada en Android real, que permanece pendiente como riesgo residual aceptado al fusionar.

## Fuera de alcance

- BottomNavigation;
- ActionSheet o BottomSheet genérico;
- rediseño de Agenda, Detalle, Cobro o Venta rápida;
- integración web;
- iconos de especialidad;
- constructor de formularios;
- cambios de API, Prisma o matriz de permisos.

## Próximo paso verificable

1. Hacer QA de Home en Android real.
2. Corregir hallazgos si aparecen y registrar la evidencia.
3. Continuar con Agenda y Detalle como un slice pequeño, agregando patrones sólo cuando tengan un consumidor real.
