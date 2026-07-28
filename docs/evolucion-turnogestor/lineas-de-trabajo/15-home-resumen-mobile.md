# Línea 15 — Home y Resumen mobile

Estado: **VALIDACION LOCAL**

Base: `main`, con cambios locales previos

Rama, commit, PR y push: ninguno

Última actualización: 2026-07-28

## Objetivo

Ejecutar la Tanda Mobile Home A: separar la operación diaria de los indicadores sin convertir Inicio en un dashboard largo. Tanda B queda fuera de alcance y no comenzó.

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

## Validación

- `npm run typecheck:mobile`: correcto;
- pruebas focales de terminología y secciones: 8/8;
- Samsung S24, perfil salón Owner: Inicio y Resumen recorridos con cuatro tabs y contenido completo por permisos;
- perfil Kinesiología Owner contra API y PostgreSQL locales: Inicio usa `consultas`, no ofrece `Nueva venta`, y Resumen usa `Consultas`, `Solicitudes de consulta` y `Cobros`;
- 390 y 430 px: `body` y raíz sin overflow horizontal, navegación legible y controles utilizables;
- la fixture Kinesiología fue eliminada; verificación final: cuenta 0, usuario 0 y Barberías 0;
- no se crearon turnos, ventas ni cobros y producción no fue mutada.

## Pendiente

Revisar el diff local y autorizar su publicación. No iniciar Tanda B antes de cerrar esta validación.