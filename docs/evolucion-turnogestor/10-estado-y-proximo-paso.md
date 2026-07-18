# Estado y próximo paso

Última actualización: 2026-07-18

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

- pruebas focales de registro y especialidad en API: agregadas en rama;
- contrato compartido para `specialtySlug` y `acquisitionSiteId`: agregado en rama;
- la validación integral de Prisma, builds y tests sigue siendo bloqueante hasta ejecutarse sobre un entorno sano.

## Pendiente real

1. Validar migración, schema Prisma y generación de cliente sin introducir ruido de formato ajeno.
2. Ejecutar builds de shared, api-client, api, web y landing sobre la rama rebasada.
3. Ejecutar las pruebas focales de registro, especialidad y contrato compartido.
4. Confirmar que el diff final no arrastre cambios de infraestructura ni de UI foundation ya absorbidos en `main`.

## Próximo paso verificable
Completar las validaciones integrales anteriores. Después, si la rama queda estable, continuar con slices posteriores sin presentar presets, formularios adaptativos o comportamiento visual específico por especialidad como implementados.

Infraestructura ya fusionada en `main`:

- `nginx.prod.conf` quedó versionado;
- existen runbooks para despliegue y recuperación segura;
- hay documentación para proteger backups y secretos;
- el smoke público de dominios quedó incorporado a la línea principal.

La línea activa de esta rama es perfil de especialidad por cuenta. No reabrir aquí la discusión de infraestructura o fundación UI salvo para reflejar su estado ya confirmado en `main`.

## Próximo paso de producto

1. Validar e integrar el primer slice de especialidad como configuración opcional de cuenta.
2. Recién después retomar slices posteriores de experiencia sobre la base visual ya fusionada en `main`.

La implementación en rama debe considerarse incompleta hasta ejecutar migración, generación Prisma, builds y pruebas enfocadas en un entorno con dependencias sanas.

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
