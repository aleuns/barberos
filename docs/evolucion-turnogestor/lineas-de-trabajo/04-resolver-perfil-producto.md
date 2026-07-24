# Línea 04 — Resolver central del perfil de producto

Estado: **COMPLETADA**

Rama: `agent/product-profile-resolver`

Base: `main@fe2c6ff`

PR: #7

Integración: `main@4e0d8aa`

Última actualización: 2026-07-24

## Objetivo

Hacer que la API produzca `ResolvedProductProfile` desde un único resolver, validado contra el contrato compartido, antes de agregar terminología, módulos, acciones o presets.

## Alcance

- conservar `resolvedProductProfileSchema` y `ResolvedProductProfile` como contrato compartido;
- centralizar el include de Prisma requerido para resolver la especialidad y su área;
- extraer la proyección desde `auth.ts` hacia un servicio puro;
- cubrir cuenta general y cuenta con especialidad mediante pruebas;
- mantener sin cambios la forma de la respuesta de registro, login y `/auth/me`.

## Fuera de alcance

- ampliar el contrato con terminología;
- resolver módulos o permisos;
- aplicar presets;
- permitir cambiar la especialidad;
- modificar onboarding o interfaces;
- cambiar Prisma o crear migraciones.

## Criterios de aceptación

- existe un solo resolver API para construir `ResolvedProductProfile`;
- el resolver valida su salida con `resolvedProductProfileSchema`;
- una cuenta sin especialidad devuelve `{ specialty: null }`;
- una cuenta con especialidad proyecta únicamente id, slug y nombre de especialidad y área;
- `auth.ts` deja de construir el perfil manualmente;
- las pruebas de registro, login y `/auth/me` permanecen verdes.

## Archivos de implementación

- `apps/api/src/services/product-profile.service.ts`;
- `apps/api/src/services/product-profile.service.test.ts`;
- `apps/api/src/modules/auth.ts`.

## Validación ejecutada

- build de `@barberos/shared`: correcto;
- `prisma generate`: correcto;
- build de API: correcto;
- pruebas puras del resolver: 2/2;
- suite focal de registro, login y `/auth/me`: 25/25;
- `git diff --check`: correcto.

## Próximo paso verificable

Continuar con terminología y módulos en una línea separada después de resolver el bloqueo operativo de infraestructura.
