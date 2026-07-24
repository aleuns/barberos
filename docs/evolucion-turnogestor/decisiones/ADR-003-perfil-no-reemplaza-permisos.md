# ADR-003 — El perfil prioriza experiencia y no reemplaza permisos

Estado: **ACEPTADA**

Fecha: 2026-07-24

## Contexto

La especialidad de cuenta necesita adaptar terminología, navegación y acciones frecuentes. Usar ese perfil como autorización mezclaría configuración comercial con seguridad y podría habilitar o bloquear operaciones sin considerar el rol activo.

## Decisión

- `ResolvedProductProfile` resuelve terminología y preferencias de navegación.
- Los módulos primarios se identifican mediante `AppPermission`.
- `navigation.primaryModules` define prioridad, no autorización.
- `navigation.quickActions` define acciones recomendadas, no acceso.
- `rolePermissions` y `canAccessPermission()` continúan siendo la fuente de autorización del cliente.
- `resolveProfilePrimaryModules()` realiza la intersección segura para consumidores.
- Las capacidades sensibles de TurnoConsulta requieren una decisión posterior de permisos, privacidad y auditoría.

## Consecuencias

- Una cuenta puede cambiar su presentación sin mutar roles.
- Un perfil nunca concede `sales`, `cash`, `inventory` u otra capacidad por sí solo.
- Los módulos autorizados que no sean primarios pueden seguir disponibles como navegación secundaria.
- Web y mobile reciben el mismo contrato resuelto desde sesión.
- Las nuevas áreas o excepciones de terminología deben incorporarse al resolver central y sus pruebas.

## Criterio de cambio

Cambiar esta separación requiere actualizar:

1. este ADR;
2. `resolvedProductProfileSchema`;
3. `rolePermissions` y sus consumidores;
4. pruebas de intersección;
5. checkpoint y línea de trabajo.
