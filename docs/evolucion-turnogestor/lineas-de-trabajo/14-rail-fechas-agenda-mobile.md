# Línea 14 — Rail de fechas para Agenda mobile

Estado: **VALIDACION**

Base de implementación local: `main@6e27ff1`

Última actualización: 2026-07-26

## Objetivo

Permitir recorrer la Agenda diaria sin abandonar la pantalla mediante un rail horizontal compacto, inspirado en selectores de fechas de reservas. Cada opción usa exactamente dos renglones:

```text
Mar 11 Ago
2 t
```

El patrón debe ser reutilizable por Owner, profesional y, en una etapa futura, cliente. El componente representa fechas y una métrica breve; no conoce roles, permisos ni el significado de esa métrica.

## Contrato visual

- primera línea: día abreviado, número y mes abreviado;
- segunda línea: métrica breve (`0 t`, `1 t`, `5 t`);
- ancho estable por opción;
- selección visible por borde y fondo semánticos;
- scroll horizontal manual;
- fecha actual visible inicialmente;
- target táctil mínimo de 48 px;
- sin precios, tercera línea ni descripciones dentro de la opción.

## Semántica por consumidor

| Consumidor | Métrica | Alcance |
|---|---|---|
| Owner | cantidad de turnos | contexto de Sucursal activo o vista consolidada autorizada |
| Profesional | cantidad de sus turnos | filtro y permisos del profesional autenticado |
| Cliente futuro | cantidad de horarios disponibles | disponibilidad pública; nunca ocupación interna de terceros |

Para cliente debe usarse una etiqueta como `5 disp.`, no `5 t`.

## V1

- siete fechas consecutivas desde el día actual;
- conteos reales obtenidos con el endpoint existente `GET /api/turnos?fecha=`;
- selección de una fecha actualiza título, lista, vacío y acción de refrescar;
- Agenda conserva agrupación por horario y navegación a Detalle;
- el alta de turno permanece sin preselección de fecha en esta línea;
- no se modifica API, Prisma, permisos ni disponibilidad pública.

## Componentes

| Pieza | Responsabilidad |
|---|---|
| `BFDateRail` | render genérico de fechas y métrica breve |
| `useAgendaDateRange` | rango de siete días, consultas y conteos |
| `AgendaScreen` | fecha seleccionada y lista diaria |

`BFDateRail` vive en mobile porque sólo existe un consumidor React Native real. Un contrato en `ui-foundation` se evaluará cuando aparezca un segundo consumidor o una implementación web; no se comparte JSX anticipadamente.

## Riesgos

| Riesgo | Mitigación |
|---|---|
| Siete requests al entrar | rango corto, cache de React Query y `staleTime` |
| Conteos obsoletos al cambiar contexto | query key incluye cuenta y Sucursal activas |
| Exponer ocupación en app cliente | métrica de disponibilidad en endpoint y consumidor futuros |
| Confundir fecha local | usar zona de negocio compartida y claves `YYYY-MM-DD` |
| Convertirlo en calendario complejo | V1 sin vista semanal/mensual ni salto lejano |

## Fuera de alcance

- calendario mensual;
- rango infinito;
- navegación por semanas;
- disponibilidad pública para clientes;
- cambios al alta o reprogramación;
- endpoint agregado de conteos;
- filtros nuevos por profesional.

## Validación esperada

- tests de UI foundation sólo si se modifica ese paquete;
- `npm run typecheck:mobile`;
- `git diff --check`;
- Android: siete fechas, dos renglones, cambio de día, conteos y vacío;
- Owner con Sucursal concreta y vista consolidada;
- 360, 390 y 430 dp;
- tres temas.

## Estado local

Este trabajo se realiza directamente sobre `main` sin commit, push ni deploy. Debe permanecer como cambio local hasta revisar el diff y completar el smoke Android.

## Implementación local

- `apps/mobile/src/ui/BFDateRail.tsx`: rail genérico de dos renglones, selección y accesibilidad;
- `apps/mobile/src/hooks/useAgendaDateRange.ts`: siete fechas, cache por contexto y conteos reales;
- `apps/mobile/src/screens/AgendaScreen.tsx`: selección de fecha, título, lista, vacío y refresco dinámicos.

Validación ejecutada:

- `npm run typecheck:mobile`: correcto;
- Android emulado: `Dom 26 Jul` mostró `0 t` y `Lun 27 Jul` mostró `2 t`;
- selección de `Lun 27 Jul`: encabezado `AGENDA · LUN 27 JUL`, dos turnos reales y agrupación `09 HS` / `11 HS`;
- selector de Sucursal permaneció en `Casa Matriz Recoleta`;
- 360, 390 y 430 dp: dos renglones estables, selección visible y scroll horizontal sin superposición;
- perfil profesional: el endpoint existente fuerza `barberoId` y Sucursal del rol `BARBERO`, por lo que los conteos heredan su alcance autorizado;
- sin cambios de API, Prisma, permisos o disponibilidad pública.

Pendiente:

- validar vista consolidada Owner y los tres temas;
- revisar diff antes de autorizar commit.