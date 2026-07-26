# Línea 12 — Clientes mobile

Estado: **VALIDACION**

Rama: `agent/mobile-clients-slice`

Base: `main@c455722`

PR: pendiente de publicación

Última actualización: 2026-07-25

## Objetivo

Incorporar el primer slice mobile de Clientes con búsqueda/lista, detalle primero en lectura y edición progresiva por secciones, sin convertir la pantalla en un formulario largo.

## Disponible antes

- búsqueda y creación rápida de clientes dentro de Venta rápida;
- endpoints tenant-aware para listar, obtener y editar clientes;
- encabezado operativo, notificaciones y selector de Sucursal;
- navegación inferior para Inicio y Agenda;
- `BFSelectionCard`, `BFBottomSheet`, estados de vista y temas por área.

No existían una entrada persistente de Clientes, un detalle mobile ni un contrato compartido para el estado del progressive disclosure.

## Implementación

- pestaña Clientes/Pacientes sólo cuando el rol tiene permiso `customers`;
- lista completa y búsqueda por nombre, teléfono o email;
- nombres adaptados desde `ResolvedProductProfile.terminology`;
- detalle con resumen de contacto antes de los datos secundarios;
- secciones Contacto, Preferencias y Observaciones;
- edición de una sola sección por vez mediante BottomSheet;
- vista consolidada de lectura y mutación sólo con Sucursal concreta;
- persistencia de contacto, nacimiento, observaciones, canal preferido y consentimientos;
- cliente API tipado con GET/PUT;
- estado compartido `DisclosureSectionState`, con JSX propio de React Native.

## Límites

- no se agregan permisos;
- no se crean historias clínicas ni formularios configurables;
- no se incorporan pagos, cuenta corriente ni historial en este slice;
- no se elimina ni renombra ningún identificador legacy;
- web no incorpora JSX sin un consumidor real.

## Validación ejecutada

- UI foundation: 8/8;
- contrato API de Clientes: 3/3 sobre PostgreSQL temporal con 59 migraciones;
- `npm run typecheck:mobile`: correcto;
- `npm run build`: correcto;
- `git diff --check`: correcto.
- Android emulado `emulator-5554`: lista, búsqueda sin resultados, detalle y guardado real;
- vista “Todas las sucursales” en lectura y bloqueo de edición;
- edición habilitada después de elegir Casa Matriz Recoleta;
- 360, 390 y 430 dp con texto largo sin recorte horizontal;
- temas TurnoGestor, TurnoSalón y TurnoConsulta;
- terminología Clientes/Pacientes;
- rol `STOCK` sin pestaña Clientes/Pacientes.

## Pendiente real

- QA en teléfono Android físico;
- publicar e integrar mediante PR.

`adb devices -l` expone sólo `emulator-5554`. El único bloqueo de QA físico es conectar un teléfono real y aceptar su clave RSA.

## Próximo slice

Historial operativo de Cliente: turnos y ventas resumidos, con acciones contextuales sólo donde los permisos y el flujo real lo justifiquen.
