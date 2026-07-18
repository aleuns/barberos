# Línea 01 — Fundamentos del sistema de diseño

Estado: **IMPLEMENTACIÓN INICIAL EN RAMA**

Prioridad: P0

Última actualización: 2026-07-18

Rama de trabajo: `agent/ui-foundation-home-slice`

## Problema confirmado

Web y mobile tienen bases visuales distintas y todavía ligadas a la identidad legacy. El relevamiento de `main@4ba0b459` confirmó además pantallas extensas y patrones reutilizables incompletos.

Evidencia principal:

- web define una paleta corta en `apps/web/tailwind.config.ts` y usa numerosos valores directos en páginas;
- mobile concentra colores, espaciado y radios en `apps/mobile/src/theme/tokens.ts`, pero hasta este slice eran sólo locales;
- mobile ya tenía componentes `BF*`, aunque sin contrato compartido ni rail de acciones;
- `apps/mobile/src/screens/QuickSaleScreen.tsx` supera 800 líneas;
- web ya tiene `DataGrid` responsive y chrome mobile, pero su adopción no cubre todas las pantallas operativas;
- no existía un registro propio de iconos compartido entre plataformas.

## Decisión implementada en esta rama

Se agregó `packages/ui-foundation` como paquete TypeScript puro, sin React ni React Native.

Comparte solamente:

- tokens de espaciado, radios, tipografía, movimiento, capas y targets táctiles;
- colores semánticos;
- temas `turnogestor`, `turnosalon` y `turnoconsulta`;
- `IconName`;
- contrato y validador de `QuickAction`.

Las implementaciones visuales continúan siendo específicas por plataforma. No se comparte JSX entre React DOM y React Native.

## Compatibilidad BF

Este slice no elimina componentes `BF*` ni hace una migración visual masiva.

`apps/mobile/src/theme/tokens.ts` funciona ahora como adaptador entre el tema semántico `turnosalon` y los nombres legacy consumidos por los componentes BF:

- `ink` se resuelve desde `text`;
- `muted` desde `textMuted`;
- `accent` desde `primary`;
- `accentSoft` desde `primarySoft`.

Por lo tanto, los tres temas compartidos ya existen, pero este primer slice mobile todavía preserva la apariencia y la API BF. Web no fue migrada en esta rama.

## Primer consumidor real

Se agregaron:

- `apps/mobile/src/ui/BFIcon.tsx`;
- `apps/mobile/src/ui/BFQuickActionRail.tsx`.

`BFIcon` es el único mapa de iconos de plataforma creado por este slice. Las pantallas no deben agregar SVG, emoji o glifos ad hoc: cuando aparezca un nuevo consumidor, primero se amplía `IconName` y después su adaptador por plataforma.

El catálogo inicial es deliberadamente pequeño:

- `calendar`;
- `receipt`.

`HomeTodayScreen` usa el rail real con:

- Agenda, siempre disponible;
- Nueva venta, sólo cuando el rol actual ya cumple la regla existente `OWNER`, `ADMIN`, `CAJERO` o `BARBERO`.

Se retiraron los tiles deshabilitados de Solicitudes y Caja. Este PR no agrega placeholders, permisos nuevos ni lógica de negocio.

## Validaciones ejecutadas

- build TypeScript de `packages/ui-foundation`: correcto;
- tests del paquete: 3 de 3 correctos;
- typecheck estricto focal de `tokens.ts`, `BFIcon.tsx` y `BFQuickActionRail.tsx`: correcto;
- transpilación TSX de `HomeTodayScreen.tsx`: correcta;
- estructura de `package-lock.json` comprobada para el workspace y la dependencia mobile.

El comando completo `npm run typecheck:mobile` queda pendiente de ejecución en un checkout integral: el entorno de esta tarea sólo permitió reconstruir el grafo de fuentes mediante el conector, sin un checkout Git autenticado ni todas las dependencias nativas instaladas. No se presenta ese comando como ejecutado.

## Fuera de alcance confirmado

- BottomNavigation;
- ActionSheet o BottomSheet genérico;
- rediseño de Agenda, Detalle, Cobro o Venta rápida;
- integración web;
- iconos de especialidad;
- constructor de formularios;
- cambios de API, Prisma o permisos.

## Próximo paso recomendado

Después de integrar y validar este PR en un checkout completo:

1. ejecutar `npm install` y `npm run typecheck:mobile`;
2. hacer QA visual del Home a 360, 390 y 430 px;
3. migrar Home, Agenda y Detalle como un solo slice, agregando patrones sólo cuando tengan un consumidor real;
4. mantener `BF*` como adaptadores hasta que la migración pueda hacerse sin big bang.
