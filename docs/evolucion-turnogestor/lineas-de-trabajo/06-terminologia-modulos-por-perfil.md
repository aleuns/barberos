# Línea 06 — Terminología, módulos y acciones por perfil

Estado: **COMPLETADA**

Rama: `agent/product-profile-terminology-modules`

Base: `main@14e14f5`

PR: #14

Integración: `main@fc57e3d`

Última actualización: 2026-07-24

## Objetivo

Extender `ResolvedProductProfile` con configuración útil y centralizada para terminología, módulos primarios y acciones rápidas, sin convertir la especialidad en una fuente de permisos.

## Contrato implementado

`productProfile` conserva la identidad de especialidad y agrega:

- `terminology.customer`;
- `terminology.professional`;
- `terminology.appointment`;
- `terminology.service`;
- `navigation.primaryModules`;
- `navigation.quickActions`.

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
