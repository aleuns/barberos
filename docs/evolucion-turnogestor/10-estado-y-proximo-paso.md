# Estado y próximo paso

Última actualización: 2026-07-25

Estado general: **APLICACIÓN DE PRESETS EN VALIDACIÓN**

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

Rama: `agent/preset-provenance-idempotent-apply`

Base comprobada: `main@946b6a4`, limpio y alineado con `origin/main` al iniciar.

Publicación: PR #17 en draft; commit inicial `b7022a3`.

Objetivo: persistir la procedencia y aplicar el catálogo mediante una operación explícita, aditiva, idempotente y transaccional.

Disponible antes de esta línea:

- catálogo versionado y resolución por especialidad, área y fallback general;
- claves deterministas `presetId:serviceKey`;
- ADR-004 aceptada;
- ninguna migración, procedencia, operación de aplicación u onboarding.

Incorporado en la Línea 08, todavía pendiente de integración:

- registro auditable por confirmación con preset, versión, fecha, cuenta, Sucursal operativa y usuario;
- procedencia opcional en servicios creados por preset;
- ítems de resultado `CREATED`, `EXISTING` y `SKIPPED`;
- operación `POST /api/servicios/presets/aplicar`;
- confirmación literal `true`;
- transacción serializable con reintento ante conflictos;
- preservación de servicios manuales y de servicios creados bajo una especialidad anterior.

Validación:

- contratos shared: 4/4;
- escenarios API de primer intento, reintento, aplicación parcial y cambio de especialidad: 4/4;
- confirmación falsa rechazada sin persistencia;
- `prisma generate`, build shared y build API correctos;
- 58/58 migraciones aplicadas desde cero en PostgreSQL temporal;
- `git diff --check` correcto.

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

1. Revisar e integrar la Línea 08.
2. Crear un PR separado para Agenda y Detalle mobile.
3. Mantener onboarding fuera de ambos PR hasta integrar el contrato de procedencia.

## Próximo paso verificable

Publicar e integrar la Línea 08; después sincronizar `main` y comenzar Agenda/Detalle desde esa base.

Infraestructura ya fusionada en `main`:

- `nginx.prod.conf` quedó versionado;
- existen runbooks para despliegue y recuperación segura;
- hay documentación para proteger backups y secretos;
- el smoke público de dominios quedó incorporado a la línea principal.

La infraestructura reproducible quedó completada. La siguiente línea puede incorporar terminología y módulos, pero no presets, onboarding ni cambios destructivos de datos.

## Próximo paso de producto

Continuar la biblioteca visual con un consumidor real en Agenda y Detalle. El emulador Android `emulator-5554` está conectado; un teléfono físico todavía no está conectado.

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
