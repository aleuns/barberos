# Línea 15 — Home y Resumen mobile

Estado: **COMPLETADA**

Base: `main@75277d0`

Tanda A: confirmada en `main@75277d0`

Tanda B: confirmada en `main@da587e8`

Última actualización: 2026-08-22

## Objetivo

Separar la operación diaria de los indicadores sin convertir Inicio en un dashboard largo y dar jerarquía visual a sus accesos rápidos sin cambiar navegación ni datos.

## Composición

- patrón: tabs estables con una ruta dedicada `Resumen`;
- visible inicialmente en Inicio: contexto, fecha, síntesis compacta del día, acciones rápidas, hasta tres próximas atenciones y alertas sólo cuando existen;
- bajo demanda: actividad, ventas o cobros, caja y stock viven en `Resumen`;
- mobile: métricas compactas de dos columnas y bottom tabs siempre disponibles;
- acciones principales: accesos rápidos y actualización permanecen dentro del flujo vertical, sin overflow horizontal.

## Implementación local

- `apps/mobile/src/api/summaryApi.ts` adapta de forma tipada el `GET /api/dashboard` existente;
- `apps/mobile/src/hooks/useSummary.ts` agrega la consulta mobile sin modificar API ni persistencia;
- `apps/mobile/src/screens/SummaryScreen.tsx` filtra actividad, ventas, caja y stock por permisos específicos;
- `apps/mobile/src/lib/summarySections.ts` centraliza esa visibilidad y tiene pruebas por rol;
- `apps/mobile/src/screens/HomeTodayScreen.tsx` elimina las cuatro métricas grandes, limita la agenda próxima a tres elementos y usa copy vertical resuelto;
- `apps/mobile/src/navigation/RootNavigator.tsx` agrega `Resumen` como destino estable para roles con permiso `dashboard`;
- `packages/ui-foundation/src/icons.ts` y `apps/mobile/src/ui/BFIcon.tsx` incorporan el icono semántico `chart`.

La actividad sensible a fecha reutiliza `useHomeToday()` porque `/dashboard` calcula el día con la zona horaria del servidor. Ventas, cobros, caja, pendientes y stock continúan consumiendo el endpoint existente. No se modificaron backend, Prisma ni migraciones.

## Permisos

- actividad requiere `appointments`;
- ventas o cobros requieren `sales`;
- caja requiere `cash`;
- stock requiere `inventory`.

El permiso `dashboard` habilita el tab, pero no expone por sí solo todas las secciones.

## Tanda Mobile Home B — Acciones rápidas

`BFQuickActionRail` conserva el rail horizontal para Agenda y agrega una variante `grid` opt-in para Home. El grid usa dos columnas, cards compactas, iconos de 48/52 px y subtítulos de hasta dos líneas. Las acciones primarias tienen mayor altura, icono y borde; la jerarquía no depende sólo del color.

`packages/ui-foundation/src/quick-actions.ts` define familias visuales con fondos suaves y foreground de contraste: agenda teal, comercio naranja, clientes celeste, resumen verde, servicios violeta, equipo azul, alertas ámbar y configuración gris cálido. No se agregaron assets ni imágenes.

`apps/mobile/src/lib/homeQuickActions.ts` resuelve las acciones contra rol, permisos, rutas mobile reales y `productProfile.navigation.quickActions`:

- Owner/Admin de salón: Agenda y Nueva venta primarias; Nuevo turno, Clientes y Resumen secundarias;
- Owner/Admin de consulta: Agenda y Nueva consulta primarias; Pacientes y Resumen secundarias, sin Nueva venta;
- Barbero/Profesional: Mi agenda y próximo turno o consulta real, sin administración avanzada;
- Cajero: venta o cobro y Caja prioritarios, con Agenda cuando el perfil la recomienda;
- Stock: Resumen, cuya pantalla ya filtra y muestra únicamente stock.

Servicios o Prestaciones no aparece porque no existe una ruta mobile real. No se crearon placeholders ni se modificó la navegación.

## Validación

- `npm run typecheck:mobile`: correcto;
- pruebas focales de terminología y secciones: 8/8;
- Samsung S24, perfil salón Owner: Inicio y Resumen recorridos con cuatro tabs y contenido completo por permisos;
- perfil Kinesiología Owner contra API y PostgreSQL locales: Inicio usa `consultas`, no ofrece `Nueva venta`, y Resumen usa `Consultas`, `Solicitudes de consulta` y `Cobros`;
- 390 y 430 px: `body` y raíz sin overflow horizontal, navegación legible y controles utilizables;
- la fixture Kinesiología fue eliminada; verificación final: cuenta 0, usuario 0 y Barberías 0;
- no se crearon turnos, ventas ni cobros y producción no fue mutada.

Validación adicional de Tanda B:

- pruebas focales de acciones, terminología y permisos: 12/12;
- Samsung S24 con Owner de salón en 390/430 dp: Agenda, Nueva venta, Nuevo turno, Clientes y Resumen visibles en grid, sin bounds horizontales fuera del viewport;
- Kinesiología Owner local en 390/430 px: Agenda, Nueva consulta, Pacientes y Resumen; sin Nueva venta ni Prestaciones placeholder;
- navegación comprobada hacia Agenda, alta guiada, Pacientes y Resumen sin crear datos;
- fixture eliminada con cuenta, usuario y Barberías en cero; densidad del S24 restaurada a 640.

## Pendiente

Revisar el diff local de Tanda B y autorizar su commit o publicación.