# Estado y próximo paso

Última actualización: 2026-07-24

Estado general: **TERMINOLOGÍA Y NAVEGACIÓN POR PERFIL EN VALIDACIÓN**

## Hechos confirmados de producto e infraestructura

- TurnoGestor, TurnoSalón y TurnoConsulta funcionan en producción como entradas comerciales de una sola plataforma.
- Cada dominio publica canonical, `robots.txt` y sitemap propios.
- Barberos.Fashion redirige hacia la vertical o superficie correspondiente.
- No hay cuentas activas que requieran migración progresiva de datos.
- TurnoGestor es el núcleo y catálogo general; TurnoSalón y TurnoConsulta son verticales comerciales, no forks.

## Hechos confirmados ya absorbidos por `main`

- `packages/ui-foundation` centraliza tokens, temas, nombres de iconos y contratos de acciones rápidas sin compartir JSX.
- React Native resuelve el código fuente del paquete sin depender de `dist` mediante el campo y la condición `react-native`.
- los tres temas mantienen el mismo contrato semántico;
- las combinaciones cromáticas principales están cubiertas por tests de contraste AA;
- mobile adapta el tema TurnoSalón sin eliminar los componentes BF existentes;
- `BFIcon` exige implementación exhaustiva para cada `IconName`;
- `BFQuickActionRail` tiene un consumidor real en `HomeTodayScreen`;
- Nueva venta se habilita con la política compartida `sales`, sin duplicar roles;
- los handlers de acciones de Home son exhaustivos por identificador.

## Especialidad por cuenta confirmada en `main`

PR #6 fue fusionado por squash como `main@fe2c6ff`.

- `Cuenta.primarySpecialtyId` es un dato opcional de configuración.
- el registro público puede persistir `specialtySlug` válida y asociarla a la cuenta creada.
- `MarketingAttribution.acquisitionSiteId` conserva el sitio comercial de origen.
- el perfil de producto de la sesión devuelve especialidad y área cuando existen.
- las altas generales siguen funcionando sin especialidad.
- una especialidad inválida, inactiva o perteneciente a un área inactiva devuelve `422 INVALID_SPECIALTY`.
- el alta inválida no debe dejar usuario, cuenta ni atribución parcialmente creados.

## Línea activa

Rama: `agent/product-profile-terminology-modules`

Objetivo: extender el perfil resuelto con terminología, módulos primarios y acciones rápidas sin reemplazar permisos.

Implementado en la línea activa:

- fallback general con Cliente, Profesional, Turno y Servicio;
- terminología de consulta para salud, salud mental y rehabilitación;
- terminología legal;
- overrides acotados para Barbería y Veterinaria;
- módulos primarios expresados como `AppPermission`;
- acciones rápidas recomendadas por perfil;
- intersección segura con permisos mediante `resolveProfilePrimaryModules()`;
- `productProfile` tipado también en `packages/api-client`.

Validación de la línea activa:

- build shared: correcto;
- build api-client: correcto;
- generación Prisma: correcta;
- build API: correcto;
- pruebas focales de contrato y resolver: 7/7;
- suite de registro, login y `/auth/me`: 25/25;
- build web: correcto;
- typecheck mobile: correcto.

PR #7 fue fusionado como `main@4e0d8aa`; la Línea 04 del resolver quedó completada.
PR #8 fue fusionado como `main@d39c5f6`; la infraestructura quedó versionada y el gate de clon limpio fue superado.

Durante el despliegue, `prisma migrate status` devolvió `P3015` porque `.dockerignore` excluía también los `migration.sql`. La base no fue modificada, no se ejecutó `migrate deploy` y los contenedores previos continuaron activos. El hotfix agrega la excepción específica y una aserción dentro del build API.

PR #10 fue fusionado como `main@b29504c`. La imagen productiva confirmó 57/57 migraciones, se aplicó la única migración pendiente, API quedó healthy, el smoke público pasó 14/14 y el smoke autenticado pasó con limpieza del tenant temporal.

El dry-run TLS posterior detectó dos configuraciones no renovables automáticamente: `manual` sin hook para Barberos.Fashion y `standalone` con el puerto 80 ocupado para TurnoGestor. Los certificados actuales siguen válidos; la línea activa migra ambos a `webroot` sin detener Nginx.

La primera solicitud webroot no emitió certificados porque el redirect HTTP a nivel `server` tenía precedencia sobre el challenge. El hotfix mueve el redirect a `location /` y exige un preflight HTTP 200 sin seguir redirecciones.

PR #11 y PR #12 quedaron integrados hasta `main@39010a2`. Los 12 hostnames respondieron el challenge con HTTP 200 sin redirects. Barberos.Fashion fue reemitido con cuatro SAN exactos y TurnoGestor con ocho; ambos vencen el 2026-10-22, usan `webroot`, conservan deploy hook y superaron el dry-run. El smoke final volvió a pasar 14/14.

## Validación ejecutada

- `prisma validate`: correcto;
- `prisma generate`: correcto;
- builds de shared, api-client, API, web y landing: correctos;
- pruebas focales de registro: 25/25;
- pruebas del contrato compartido de URLs y atribución: 11/11;
- pruebas de registro web: 6/6;
- `git diff --check`: correcto;
- el diff de `schema.prisma` contra `main` conserva sólo campos, relaciones e índices de este slice;
- las 57 migraciones se aplicaron desde cero sobre PostgreSQL temporal;
- se comprobaron las dos columnas, los dos índices y la foreign key `ON DELETE SET NULL`.

`prisma format --check` continúa fallando por bloques de alineación ya presentes en `main`. No se aplicó un reformateo global porque mezclaría deuda previa con PR #6.

La primera repetición de la suite API tuvo una falla temporal en una aserción preexistente de beneficios. La prueba aislada pasó 1/1 y la segunda suite completa pasó 25/25. Queda registrada como posible inestabilidad de reloj del entorno, no como evidencia omitida.

## Pendiente real

1. Publicar la Línea 06 sin sumar presets ni onboarding.
2. Mantener QA Android como línea separada.
3. Diseñar presets versionados e idempotentes después de integrar este contrato.

## Próximo paso verificable
Publicar el contrato central de la Línea 06. La adopción UI pertenece a B7 y no entra en este PR.

Infraestructura ya fusionada en `main`:

- `nginx.prod.conf` quedó versionado;
- existen runbooks para despliegue y recuperación segura;
- hay documentación para proteger backups y secretos;
- el smoke público de dominios quedó incorporado a la línea principal.

La infraestructura reproducible quedó completada. La siguiente línea puede incorporar terminología y módulos, pero no presets, onboarding ni cambios destructivos de datos.

## Próximo paso de producto

1. Definir terminología y módulos como contratos separados.
2. Diseñar presets versionados antes de construir el onboarding.
3. Ejecutar QA Android real como carril independiente.

El backlog, el diagrama de dependencias y los carriles paralelos están en [06-plan-de-ejecucion-pendiente.md](./06-plan-de-ejecucion-pendiente.md).

## Decisiones vigentes

- Una base funcional y una API para todas las verticales.
- Contratos semánticos compartidos; renderizado específico para web y React Native.
- Migración incremental mediante consumidores reales, sin big bang visual.
- Los componentes BF permanecen como adaptadores mientras dure la transición.
- No se renombran identificadores técnicos legacy en esta fase.
- No hay cuentas activas; se prioriza velocidad sin versionar secretos ni depender del estado manual del servidor.
- Toda nueva vertical debe agregarse al registro compartido y cubrirse con pruebas.
- No se crean componentes o iconos sin un caso de uso inmediato.

## Regla de actualización

Todo cambio material debe dejar este archivo respondiendo: qué cambió, qué se verificó, qué falta y cuál es el próximo paso.
