# Línea 06 — Terminología, módulos y acciones por perfil

Estado: **COMPLETADA**

Rama: `agent/product-profile-terminology-modules`

Base: `main@14e14f5`

PR: #14

Integración: `main@fc57e3d`

Última actualización: 2026-07-28

## Ampliación local mobile

Sobre `main@5e29141`, sin rama, commit ni push, se amplió el contrato existente con terminología de venta/cobro, caja, solicitudes de reserva y etiqueta de agenda. `navigation.quickActions` conserva sus identificadores por compatibilidad y `navigation.quickActionLabels` agrega label y subtitle resueltos por perfil.

Mobile consume el perfil mediante `apps/mobile/src/lib/mobileTerminology.ts`. El helper centraliza fallback y cruza recomendaciones, permisos y rutas implementadas; las pantallas no derivan vocabulario desde área o especialidad. Home, navegación, Agenda, alta/reprogramación, detalle, Clientes, cobro y Venta rápida usan el contrato resuelto.

La resolución local conserva las recomendaciones vigentes: general, salón y barbería exponen Agenda y venta rápida; salud, legal y veterinaria sólo Agenda. Los labels existen aunque la acción no se recomiende: salud/veterinaria usan `Nuevo cobro`, legal usa `Registrar honorario` y salón usa `Nueva venta`.

Validación local: builds de shared, API y api-client correctos; typecheck mobile correcto; 12/12 pruebas focales para contrato, resolver API y helper mobile; `git diff --check` correcto. Expo Web cargó en 390 y 430 px sin overflow horizontal y con controles dentro del viewport. El APK debug ARM64 se instaló y recorrió autenticado en Samsung S24 para el perfil salón: Home, Agenda, Clientes y el rail muestran `Turnos`, `Solicitudes de turno`, `Agenda`, `Clientes`, `Nueva venta` y `Cobrar sin turno`.

Se creó además una cuenta Kinesiología sólo en PostgreSQL local. El contrato y la UI mostraron `Pacientes`, `Consultas`, `Prestaciones`, `Solicitudes de consulta`, `Crear consulta` y `Agenda · Ver consultas del día`; quick-sale no apareció porque el perfil no la recomienda, mientras el contrato conserva `Nuevo cobro · Cobrar consulta`. Home, Agenda y Pacientes se validaron a 390 y 430 px sin overflow ni controles fuera del viewport. La cuenta, usuario, Barbería, Sucursal y membresía temporales se eliminaron al finalizar. No se crearon turnos, ventas ni cobros y no se mutó producción.

Estado de esta ampliación: **VALIDACIÓN LOCAL**. No forma parte todavía del estado confirmado del repositorio remoto.

## Objetivo

Extender `ResolvedProductProfile` con configuración útil y centralizada para terminología, módulos primarios y acciones rápidas, sin convertir la especialidad en una fuente de permisos.

## Contrato implementado

`productProfile` conserva la identidad de especialidad y agrega:

- `terminology.customer`;
- `terminology.professional`;
- `terminology.appointment`;
- `terminology.service`;
- `terminology.sale`;
- `terminology.cash`;
- `terminology.bookingRequest`;
- `terminology.agenda`;
- `navigation.primaryModules`;
- `navigation.quickActions`.
- `navigation.quickActionLabels`.

Cada término expone singular y plural. Los módulos usan `AppPermission`, no rutas o nombres de pantalla, para no duplicar el contrato de acceso.

## Resolución vigente

| Perfil | Persona atendida | Reserva | Prestación | Acciones rápidas |
|---|---|---|---|---|
| General y estética/bienestar | Cliente | Turno | Servicio | Agenda, venta rápida |
| Salud, salud mental y rehabilitación | Paciente | Consulta | Prestación | Agenda |
| Legal | Cliente | Consulta | Servicio | Agenda |
| Barbería | Cliente | Turno | Servicio; profesional visible como Barbero | Agenda, venta rápida |
| Veterinaria | Mascota | Consulta | Prestación | Agenda |

Los slugs no reconocidos conservan el fallback general. Las excepciones específicas están centralizadas; no se permiten condicionales distribuidos por pantalla.

## Regla de permisos

`navigation.primaryModules` expresa prioridad de producto. No otorga ni revoca acceso.

Un consumidor debe:

1. resolver los módulos primarios del perfil;
2. intersectarlos con `rolePermissions` mediante `resolveProfilePrimaryModules()`;
3. conservar las demás capacidades autorizadas como navegación secundaria cuando corresponda.

Las acciones rápidas también deben respetar su permiso operativo existente. Por ejemplo, incluir `quick-sale` en el perfil no reemplaza la comprobación de `sales`.

## Archivos

- `packages/shared/src/index.ts`;
- `packages/shared/src/product-profile.test.ts`;
- `apps/api/src/services/product-profile.service.ts`;
- `apps/api/src/services/product-profile.service.test.ts`;
- `packages/api-client/src/types.ts`;
- ADR-003;
- arquitectura, sistema de diseño, plan y checkpoint.

## Validación

- build shared;
- build api-client;
- generación Prisma;
- build API;
- pruebas focales de contrato y resolver: 7/7;
- suite de registro, login y `/auth/me`: 25/25;
- build web;
- typecheck mobile completo.

## Fuera de alcance

- presets de servicios;
- persistencia adicional;
- política de cambio de especialidad;
- onboarding;
- reemplazo masivo de labels en web o mobile;
- ocultamiento de módulos autorizado sólo por el perfil;
- permisos clínicos, privacidad o registro de atención.

## Próximo paso

Publicar el PR sin agregar presets, onboarding ni consumidores UI.
