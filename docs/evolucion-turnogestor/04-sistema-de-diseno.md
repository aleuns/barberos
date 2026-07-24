# Sistema de diseño

Estado: **VALIDACION**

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

## Hechos implementados

`packages/ui-foundation` es la fuente compartida para contratos sin renderizado.

Contiene:

- `tokens.ts`: espaciado, radios, tipografía, movimiento, capas y targets táctiles;
- `themes.ts`: colores semánticos y temas comerciales;
- `icons.ts`: nombres semánticos de icono;
- `quick-actions.ts`: contrato de acciones rápidas;
- tests de contrato y contraste.

El target táctil mínimo compartido es 48 px.

React Native consume el código fuente del paquete mediante el campo `react-native` y la condición `exports["."].react-native`, ambos dirigidos a `src/index.ts`. Metro no depende de que exista `dist` en un clon limpio. Los consumidores no nativos conservan `main`, `types` y las exportaciones compiladas en `dist`; los scripts raíz construyen el paquete antes del typecheck mobile.

## Temas y contraste

Existen tres temas:

- `turnogestor`;
- `turnosalon`;
- `turnoconsulta`.

Todos exponen las mismas claves semánticas: fondo, superficies, texto, borde, primario y estados de éxito, advertencia, peligro e información.

Los tests exigen una relación de contraste mínima 4.5:1 para `primary/onPrimary`, `primary/primarySoft` y `text/background` en los tres temas. El primario de TurnoSalón usa un cobre oscuro para cumplir ese contrato.

Mobile consume estos valores mediante el adaptador BF de `apps/mobile/src/theme/tokens.ts`. Esto preserva compatibilidad y no equivale a una migración completa de identidad visual. Web todavía no consume el paquete.

## Normas vigentes

### Iconos

1. El nombre semántico vive en `packages/ui-foundation/src/icons.ts`.
2. Cada plataforma mantiene un único adaptador exhaustivo.
3. Las pantallas consumen ese adaptador.
4. No se agregan SVG, emoji o glifos ad hoc dentro de pantallas.
5. Agregar un `IconName` obliga a implementar todos los adaptadores; el chequeo `never` evita fallbacks silenciosos.

El primer adaptador mobile es `apps/mobile/src/ui/BFIcon.tsx` y el catálogo inicial contiene `calendar` y `receipt`.

### QuickActionRail

El primer patrón implementado es `apps/mobile/src/ui/BFQuickActionRail.tsx`.

Reglas:

- scroll horizontal manual;
- icono y verbo visibles;
- descripción breve;
- target táctil mínimo de 48 px;
- etiqueta accesible;
- sin autoplay;
- sin acciones placeholder;
- permisos resueltos con la política compartida antes de renderizar;
- acciones recomendadas por `productProfile.navigation.quickActions` antes de aplicar permisos;
- handlers exhaustivos por identificador de acción.

`HomeTodayScreen` es el primer consumidor. Muestra Agenda y, cuando `canAccessPermission(role, 'sales')` lo permite, Nueva venta.

El perfil no autoriza acciones. Un consumidor futuro debe intersectar recomendación de perfil y permiso de rol; mientras Home no adopte el nuevo contrato, conserva su comportamiento vigente.

### Principios obligatorios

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

## Capas y estado

- Fundamentos: tokens, temas, iconos y QuickAction implementados.
- Primitivos: componentes BF conservados mediante adaptadores; normalización completa pendiente.
- Patrones: QuickActionRail mobile implementado.
- Patrones pendientes: AppHeader normalizado, BottomNavigation, MetricCardRail, EntityListItem, ActionSheet, StickyActionBar y equivalentes web.
- Composiciones de dominio: deben surgir de slices reales; no forman aún una biblioteca.

## Validación registrada

- build TypeScript de `packages/ui-foundation`: correcto;
- 4 tests del paquete: correctos;
- resolución de consumidor con condición `react-native`: correcta en smoke test;
- typecheck focal estricto de tokens, icono y rail mobile: correcto;
- transpilación TSX focal de Home: correcta.
- `npm run typecheck:mobile`: correcto antes de integrar PR #5;
- Expo/Metro y recorrido hasta `HomeToday`: correctos;
- acciones Agenda y Nueva venta: navegación comprobada;
- Home: sin overflow horizontal en 360, 390 y 430 px en navegador responsive.

## Pendiente para completar

- realizar QA de Home en Android real;
- corregir y registrar cualquier hallazgo específico de plataforma;
- continuar la adopción mediante Agenda y Detalle, sin crear patrones que no exija ese consumidor;
- extender el contrato a web sólo cuando exista un slice real que lo necesite.
