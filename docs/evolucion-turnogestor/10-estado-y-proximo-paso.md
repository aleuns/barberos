# Estado y próximo paso

Última actualización: 2026-07-24

Estado general: **ESPECIALIDAD POR CUENTA EN VALIDACIÓN**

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

## Hechos implementados en la línea activa

Rama de producto en validación: `agent/account-specialty-profile`

Alcance candidato: convertir la especialidad de adquisición en configuración real y opcional de la cuenta, sin presets, formularios adaptativos ni cambios visuales todavía.

- `Cuenta.primarySpecialtyId` pasa a ser un dato opcional de configuración.
- el registro público puede persistir `specialtySlug` válida y asociarla a la cuenta creada.
- `MarketingAttribution.acquisitionSiteId` conserva el sitio comercial de origen.
- el perfil de producto de la sesión devuelve especialidad y área cuando existen.
- las altas generales siguen funcionando sin especialidad.
- una especialidad inválida, inactiva o perteneciente a un área inactiva devuelve `422 INVALID_SPECIALTY`.
- el alta inválida no debe dejar usuario, cuenta ni atribución parcialmente creados.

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

1. Revisar PR #6 y decidir si sale de borrador.
2. Integrarlo sin agregar presets, terminología o UI al mismo PR.
3. Aplicar la migración y ejecutar un smoke de registro, login y `/auth/me` en el entorno de destino.
4. Abrir una línea separada para centralizar la resolución de `ResolvedProductProfile`.

## Próximo paso verificable
Completar la revisión de PR #6 y su integración. Después, aplicar la migración y verificar el contrato de sesión antes de iniciar presets u onboarding.

Infraestructura ya fusionada en `main`:

- `nginx.prod.conf` quedó versionado;
- existen runbooks para despliegue y recuperación segura;
- hay documentación para proteger backups y secretos;
- el smoke público de dominios quedó incorporado a la línea principal.

La línea activa de esta rama es perfil de especialidad por cuenta. No reabrir aquí la discusión de infraestructura o fundación UI salvo para reflejar su estado ya confirmado en `main`.

## Próximo paso de producto

1. Integrar el primer slice de especialidad como configuración opcional de cuenta.
2. Centralizar el perfil resuelto y sus fallbacks.
3. Definir terminología, módulos y presets antes de construir el onboarding.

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
