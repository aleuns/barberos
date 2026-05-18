# Continuidad operativa, backups y Superadmin Sistema

## 1. Resumen ejecutivo

Barbería Manager ya concentra datos críticos de operación diaria: clientes, turnos, ventas, caja, inventario, suscripciones, pagos y auditoría. En producción, la pérdida de PostgreSQL, un backup no restaurable, una migración fallida o un problema silencioso de webhooks puede afectar a múltiples cuentas al mismo tiempo.

Esta documentación define un plan técnico y operativo por fases para incorporar continuidad operativa real al monorepo, sin mezclar de golpe objetivos de MVP, producción con clientes pagos y un SaaS maduro con muchas barberías activas.

Objetivos centrales del plan:

- reducir riesgo de pérdida de datos;
- mejorar visibilidad técnica desde una consola de Superadmin;
- separar claramente qué va dentro del producto y qué se delega a herramientas externas;
- formalizar política de backups y restore;
- dejar prevista la evolución hacia monitoreo, PITR, auditoría sensible y métricas por tenant.

Estado actual relevante del código al momento de redactar este documento:

- el backend usa Fastify + Prisma + PostgreSQL;
- el frontend usa React + Vite;
- el tenancy operativo actual sigue centrado en `barberiaId`;
- existe JWT y control por rol tenant;
- hoy no existe todavía una superficie `/api/system/*` implementada;
- hoy no existe en el esquema Prisma un rol global `SUPERADMIN` o `SUPERADMIN_PLATFORM`; los roles visibles en código son `OWNER`, `ADMIN`, `BARBERO`, `CAJERO` y `LECTOR`.

Por eso, este documento trata el módulo `Superadmin > Sistema` como una implementación futura planificada, no como una capacidad ya disponible.

## 2. Riesgos principales

- pérdida total o parcial de PostgreSQL;
- backup inexistente, corrupto o no restaurable;
- servidor caído o saturado;
- disco lleno o crecimiento silencioso de logs;
- errores de Mercado Pago o webhooks no procesados;
- caída de email/SMTP;
- deploy fallido;
- migración Prisma fallida o inconsistente;
- error multi-tenant con exposición cruzada entre barberías;
- pérdida o falta de auditoría técnica;
- falta de visibilidad operativa ante incidentes;
- dependencia excesiva de acceso shell/manual para diagnóstico.

## 3. Conceptos base

| Concepto | Definición | Uso en este plan |
|---|---|---|
| `RPO` | Recovery Point Objective. Máxima pérdida de datos aceptable en el tiempo. | Define cuánto dato se puede perder entre el último respaldo consistente y el incidente. |
| `RTO` | Recovery Time Objective. Tiempo objetivo para recuperar el servicio. | Define cuánto puede estar caído el sistema antes de ser operativo otra vez. |
| Backup lógico | Dump exportado por herramienta como `pg_dump`. | Base de Fase 1 y complemento en Fases 2 y 3. |
| Backup físico | Copia de archivos físicos de base o snapshots del volumen/base administrada. | Más relevante en Fases 2 y 3. |
| `WAL` | Write-Ahead Log de PostgreSQL. | Base técnica para recuperación a punto en el tiempo. |
| `PITR` | Point-In-Time Recovery. Restauración a un momento exacto. | Objetivo de Fases 2 y 3. |
| Snapshot | Imagen del servidor, volumen o servicio administrado. | Complemento, no reemplazo, del backup lógico. |
| Restore | Procedimiento de recuperación desde backup. | Debe documentarse, probarse y medirse. |
| Monitoreo | Observación continua de salud técnica y operativa. | Parcial en Fase 1, más profundo en Fases 2 y 3. |
| Alertas | Notificaciones ante condiciones anómalas. | Deben priorizarse por severidad. |
| Auditoría técnica | Registro de acciones técnicas y operativas sensibles. | Visible desde Superadmin y útil para incidentes. |

## 4. Arquitectura propuesta

```text
Barbería Manager
├── API /health
├── API /api/system/*
├── Superadmin Sistema
├── PostgreSQL
├── Backups
├── Storage externo
├── Healthchecks
├── Sentry
├── Uptime/Better Stack
└── Logs centralizados
```

### Principios de arquitectura

- mantener separado el monitoreo técnico del flujo tenant operativo;
- no exponer secretos, strings de conexión o tokens en endpoints del sistema;
- usar el producto para visibilidad y operación segura, pero delegar observabilidad profunda a servicios especializados;
- mantener la consola `Superadmin > Sistema` como superficie de síntesis y acción básica, no como reemplazo de infraestructura;
- no introducir restore automático de producción vía UI.

## 5. Qué va dentro del Superadmin

Superadmin `Sistema` debe consolidar información operativa de alto nivel, con acceso restringido a rol global de plataforma.

Superficies previstas:

- Estado del sistema.
- Backups.
- Alertas.
- Auditoría técnica.
- Métricas SaaS.
- Estado de pagos y webhooks.
- Estado de deploy/migraciones en fases posteriores.
- Estado por tenant/barbería en fases posteriores.

Capacidades aptas para UI:

- consultar estado consolidado;
- listar backups y su resultado;
- marcar restore probado;
- listar alertas y resolver alertas;
- filtrar auditoría técnica;
- ver métricas agregadas por plataforma;
- ver incidentes o degradaciones recientes.

Capacidades que no deben ir en UI:

- restaurar producción automáticamente;
- mostrar secrets;
- editar dumps o credenciales;
- operar PITR manualmente sin controles externos;
- reemplazar controles de infraestructura del proveedor cloud.

## 6. Qué se delega a terceros

| Capacidad | Dentro de Barbería Manager | Herramienta externa recomendada |
|---|---|---|
| Uptime básico | Resumen y estado visible | Better Stack, Uptime Kuma o equivalente |
| Error tracking | Resumen de errores | Sentry |
| Logs centralizados | Links, resumen y últimos fallos | Better Stack Logs, Loki/Grafana, equivalente |
| Alertas externas | Trigger y consolidación mínima | Healthchecks.io, Better Stack, email, PagerDuty futuro |
| Métricas profundas | Resumen agregado | Prometheus + Grafana o servicio administrado |
| Status page | Enlace o integración futura | Better Stack Status, Instatus o equivalente |
| Storage externo | No dentro de app | S3 compatible, Backblaze B2, R2, bucket cifrado |
| Snapshots | No dentro de app | Proveedor cloud/servicio administrado |

## 7. Fase 1 — MVP serio / producción inicial

### Objetivo

No perder la base y tener visibilidad operativa básica desde Superadmin.

### Alcance funcional y técnico

Primera implementación concreta del módulo `Sistema`.

Se busca:

- health check consolidado;
- visibilidad de PostgreSQL;
- visibilidad de backups;
- alertas internas básicas;
- auditoría técnica básica;
- métricas SaaS resumidas;
- documentación operativa de backup y restore;
- integración preparada, no necesariamente completa, con herramientas externas.

### Estado actual versus objetivo

Hoy:

- no existe `SUPERADMIN` global en Prisma;
- no existe `/api/system/*` en Fastify;
- no existen tablas técnicas de continuidad operativa;
- no existe UI `Sistema`;
- el proyecto ya tiene monitoreo funcional parcial de pagos y acceso, pero no un módulo técnico transversal.

Fase 1 agrega esa base.

### Endpoints previstos Fase 1

Todos protegidos para rol global de Superadmin:

- `GET /api/system/health`
- `GET /api/system/health/db`
- `GET /api/system/health/backups`
- `GET /api/system/alerts`
- `GET /api/system/backup-runs`
- `GET /api/system/audit-log`
- `GET /api/system/metrics-summary`

Ejemplo de respuesta de `GET /api/system/health`:

```json
{
  "status": "ok",
  "api": { "status": "ok", "checkedAt": "2026-05-18T12:00:00.000Z" },
  "database": { "status": "ok", "latencyMs": 14, "checkedAt": "2026-05-18T12:00:00.000Z" },
  "backups": { "status": "warning", "lastBackupAt": "2026-05-18T03:00:00.000Z", "backupAgeHours": 9, "lastStatus": "success" },
  "payments": { "status": "ok", "lastWebhookAt": "2026-05-18T11:58:00.000Z" },
  "disk": { "status": "ok", "usagePercent": 62 },
  "activeAlerts": 1
}
```

### Modelos Prisma previstos Fase 1

#### `SystemHealthCheck`

Uso: snapshot periódico o registro manual de chequeos técnicos.

Campos previstos:

- `id`
- `component`
- `status`
- `checkedAt`
- `latencyMs`
- `message`
- `metadataJson`

#### `SystemAlert`

- `id`
- `severity`: `low | medium | high | critical`
- `component`
- `title`
- `message`
- `status`: `active | resolved`
- `createdAt`
- `resolvedAt`
- `metadataJson`

#### `BackupRun`

- `id`
- `status`: `success | failed | running`
- `startedAt`
- `finishedAt`
- `sizeBytes`
- `destination`
- `errorMessage`
- `checksum`
- `restoreTestedAt`
- `metadataJson`

#### `TechnicalAuditLog`

- `id`
- `actorUserId` nullable
- `action`
- `entityType`
- `entityId` nullable
- `ip` nullable
- `userAgent` nullable
- `createdAt`
- `metadataJson`

### Pantallas previstas Fase 1

#### Sistema > Estado

- cards: API, PostgreSQL, Backups, Pagos, Email, Disco, Alertas;
- semáforos: verde `ok`, amarillo `warning`, rojo `critical`;
- último backup exitoso;
- cantidad de alertas activas;
- métricas SaaS:
  - cuentas activas;
  - usuarios activos;
  - turnos de hoy;
  - ventas de hoy;
  - pagos pendientes;
  - errores últimas 24 hs.

#### Sistema > Backups

- tabla de `BackupRun`;
- columnas: estado, inicio, fin, duración, tamaño, destino, error;
- acción segura: `Marcar restore probado`;
- sin restore automático de producción.

#### Sistema > Alertas

- tabla de `SystemAlert`;
- filtros por severidad, componente y estado;
- acción para resolver alerta.

#### Sistema > Auditoría técnica

- tabla de `TechnicalAuditLog`;
- filtros por acción, usuario, fecha y entidad.

### Integraciones externas preparadas Fase 1

- `HEALTHCHECKS_BACKUP_PING_URL`
- `SENTRY_DSN`
- `UPTIME_STATUS_URL`

No es obligatorio implementar llamadas reales a todos los servicios en esta fase, pero sí definir contratos internos y puntos de extensión.

### Política de backups Fase 1

- backup diario con `pg_dump`;
- carpeta local temporal: `/backups/barberia-manager`;
- subida a storage externo;
- retención:
  - 7 backups diarios;
  - 4 backups semanales;
  - 6 backups mensuales;
- script previsto: `backup-db.sh`;
- script previsto: `restore-db.sh`;
- alerta si falla el backup;
- documentación de backup, restore y prueba manual de restauración.

### Política de restore Fase 1

- restore solo manual y asistido;
- restore preferentemente en staging o base temporal antes de tocar producción;
- validación de integridad posterior al restore;
- registrar `restoreTestedAt` cuando el restore se verifique correctamente.

### Seguridad Fase 1

- todos los `/api/system/*` deben requerir rol global de Superadmin;
- no exponer secrets, claves, tokens o connection strings;
- el endpoint público `/health`, si existe, debe devolver estado genérico mínimo;
- excluir backups del repositorio;
- no guardar dumps de producción en Git;
- acceso por menor privilegio;
- logs técnicos sin datos sensibles innecesarios.

### Criterios de aceptación Fase 1

- existe esta documentación completa;
- un usuario no superadmin no puede acceder a `/api/system/*`;
- Superadmin puede ver `Sistema > Estado`;
- se muestra correctamente estado de DB;
- se muestra último backup si hay registro en `BackupRun`;
- se listan alertas activas;
- se pueden resolver alertas;
- se puede consultar auditoría técnica;
- no se rompe el flujo multi-barbería actual;
- `npm run build` pasa en frontend y backend;
- Prisma `generate` y `push` o `migrate` funcionan correctamente.

### Riesgos Fase 1

- asumir que un dump existe sin probar restore;
- creer que un webhook de pago está sano solo porque no hubo error visible;
- mezclar rol tenant `ADMIN` con rol global de plataforma;
- generar demasiado alcance en UI antes de tener modelo técnico estable.

### Recomendaciones Fase 1

- introducir primero el rol global/platform en auth y permisos;
- separar `system` del tenant operativo;
- registrar `BackupRun` desde scripts o cron centralizado;
- instrumentar un primer `/health` privado antes de métricas complejas.

## 8. Fase 2 — Producción con clientes pagos

### Objetivo

Reducir pérdida de datos y profesionalizar operación.

### Alcance Fase 2

- backups diarios;
- backup automático antes de cada deploy;
- WAL/PITR;
- monitoreo de API y DB;
- prueba mensual de restore;
- producción y staging separados;
- logs centralizados;
- snapshots del servidor;
- alertas automáticas externas;
- registro de incidentes;
- validación post-deploy;
- registro de migraciones Prisma;
- auditoría técnica ampliada.

### Política de backups Fase 2

- mantener `pg_dump` diario;
- agregar backup previo a deploy;
- agregar `WAL archiving`/`PITR`;
- definir `RPO` objetivo de 1 hora o menos;
- definir `RTO` objetivo entre 1 y 2 horas;
- subir backups cifrados a storage externo;
- validar integridad automáticamente;
- prueba mensual de restore en staging.

### Qué se amplía en Superadmin Fase 2

- estado del último backup pre-deploy;
- estado de `WAL/PITR`;
- último restore probado;
- ambientes disponibles: producción y staging;
- último deploy;
- última migración ejecutada;
- errores últimos 60 minutos;
- incidentes abiertos;
- estado de servicios externos.

### Herramientas externas recomendadas Fase 2

- Healthchecks.io para cron de backup;
- Sentry para frontend y backend;
- Better Stack o Uptime Kuma para uptime;
- Grafana/Loki o Better Stack Logs para logs centralizados;
- snapshots del proveedor cloud.

### Criterios de aceptación Fase 2

- existe backup previo a deploy;
- existe restore probado en staging;
- Superadmin muestra fecha del último restore probado;
- se monitorea API y DB;
- existen alertas por backup fallido, API caída, DB caída o disco alto;
- los logs no dependen solo de archivos locales o PM2;
- producción y staging están separados;
- existe procedimiento documentado de recuperación.

### Riesgos Fase 2

- subestimar complejidad de PITR;
- no separar staging y producción suficientemente;
- confiar en snapshots como único mecanismo de backup;
- no versionar ni validar migraciones antes de deploy.

### Recomendaciones Fase 2

- automatizar backup pre-deploy desde pipeline;
- registrar despliegues y migraciones en tablas o metadata técnica;
- centralizar logs antes de escalar monitoreo fino;
- probar restore mensual con checklist fijo.

## 9. Fase 3 — SaaS con muchas barberías activas

### Objetivo

Continuidad real, menor pérdida de datos y operación SaaS madura.

### Alcance Fase 3

- PostgreSQL administrado o réplica;
- PITR con retención configurable 7/14/30 días;
- backups inmutables;
- infraestructura documentada;
- runbook de recuperación;
- monitoreo 24/7 básico;
- estado del sistema multi-servicio;
- métricas por tenant/barbería;
- auditoría de operaciones sensibles;
- gestión de incidentes;
- revisión periódica de seguridad;
- revisión periódica de costos de infraestructura;
- métricas de negocio y técnicas integradas.

### Política de backups Fase 3

- PostgreSQL administrado o réplica administrada;
- PITR activo;
- backups cifrados e inmutables;
- retención por política:
  - 7 días mínimo;
  - 14 días recomendado;
  - 30 días para operación madura;
- storage externo con versionado e inmutabilidad;
- restore drill periódico;
- responsables definidos;
- `RPO` objetivo: 5 a 15 minutos;
- `RTO` objetivo: menos de 1 hora.

### Qué se amplía en Superadmin Fase 3

- estado multi-servicio;
- estado por tenant/barbería;
- métricas de actividad por cuenta;
- errores agrupados por tenant;
- estado de pagos y suscripciones;
- alertas por cuenta;
- auditoría sensible:
  - cambios de plan;
  - cambios de permisos;
  - cambios de caja;
  - operaciones de superadmin;
  - cambios de suscripción;
  - webhooks de pago;
  - eliminación o modificación crítica de datos.

### Métricas por tenant/barbería

- barberías activas;
- usuarios activos;
- turnos por día;
- ventas por día;
- cajas cerradas;
- cuentas con pago pendiente;
- último acceso;
- errores por cuenta;
- uso de funcionalidades;
- sucursales activas;
- barberos activos.

### Herramientas externas recomendadas Fase 3

- PostgreSQL administrado o réplica administrada;
- Better Stack, Grafana Cloud o Prometheus + Grafana;
- Sentry;
- logs centralizados;
- Healthchecks.io o equivalente;
- storage externo con versionado/inmutabilidad;
- status page si aplica.

### Criterios de aceptación Fase 3

- hay PITR real con retención definida;
- hay backups inmutables;
- hay runbook de recuperación;
- hay métricas por tenant/barbería;
- hay auditoría de operaciones sensibles;
- hay alertas 24/7 o esquema equivalente;
- hay pruebas periódicas de restore;
- la caída de un componente crítico genera alerta;
- Superadmin permite detectar problemas técnicos y de negocio rápidamente.

### Riesgos Fase 3

- exceso de complejidad sin runbooks claros;
- observabilidad fragmentada entre demasiadas herramientas;
- costos crecientes de retención, logs y métricas;
- alert fatigue si no se jerarquizan bien las severidades.

### Recomendaciones Fase 3

- formalizar responsables operativos;
- definir calendario de drills de restore;
- revisar costos por tenant y por herramienta;
- separar métricas técnicas de negocio para no mezclar urgencias.

## 10. Modelos Prisma previstos

### `SystemHealthCheck`

Campos sugeridos:

- `id String @id @default(cuid())`
- `component String`
- `status String`
- `checkedAt DateTime @default(now())`
- `latencyMs Int?`
- `message String?`
- `metadataJson Json?`

Uso: snapshots históricos de salud por componente.

### `SystemAlert`

Campos sugeridos:

- `id String @id @default(cuid())`
- `severity String`
- `component String`
- `title String`
- `message String`
- `status String @default("active")`
- `createdAt DateTime @default(now())`
- `resolvedAt DateTime?`
- `metadataJson Json?`

Uso: alertas activas y resueltas, visibles en UI y útiles para incidentes.

### `BackupRun`

Campos sugeridos:

- `id String @id @default(cuid())`
- `status String`
- `startedAt DateTime`
- `finishedAt DateTime?`
- `sizeBytes BigInt?`
- `destination String?`
- `errorMessage String?`
- `checksum String?`
- `restoreTestedAt DateTime?`
- `metadataJson Json?`

Uso: trazabilidad de backups y restores probados.

### `TechnicalAuditLog`

Campos sugeridos:

- `id String @id @default(cuid())`
- `actorUserId String?`
- `action String`
- `entityType String`
- `entityId String?`
- `ip String?`
- `userAgent String?`
- `createdAt DateTime @default(now())`
- `metadataJson Json?`

Uso: auditoría técnica transversal del sistema y de acciones de superadmin.

## 11. Endpoints previstos

| Endpoint | Método | Seguridad | Propósito | Respuesta esperada |
|---|---|---|---|---|
| `/api/system/health` | `GET` | Superadmin | Estado consolidado | Resumen por componente y alertas activas |
| `/api/system/health/db` | `GET` | Superadmin | Chequeo puntual de DB | Estado, latencia, timestamp |
| `/api/system/health/backups` | `GET` | Superadmin | Estado del backup | Último backup, edad y estado |
| `/api/system/alerts` | `GET` | Superadmin | Listado de alertas | Tabla filtrable |
| `/api/system/alerts/:id/resolve` | `POST` o `PATCH` | Superadmin | Resolver alerta | Alerta actualizada |
| `/api/system/backup-runs` | `GET` | Superadmin | Historial de backups | Lista de `BackupRun` |
| `/api/system/backup-runs/:id/mark-restore-tested` | `POST` | Superadmin | Marcar restore probado | Backup actualizado |
| `/api/system/audit-log` | `GET` | Superadmin | Auditoría técnica | Lista filtrable |
| `/api/system/metrics-summary` | `GET` | Superadmin | Métricas de plataforma | KPIs SaaS agregados |

### Seguridad prevista

- todos los endpoints requieren rol global de plataforma;
- no deben filtrar ni depender de `barberiaId` tenant para su autorización;
- no deben devolver tokens, secrets, passwords, URLs firmadas o connection strings;
- el endpoint público `/health` debe ser mínimo y no revelar detalles internos.

## 12. Pantallas previstas

### Sistema > Estado

- cards por componente;
- estado general `ok | warning | critical`;
- último backup exitoso;
- alertas activas;
- KPIs SaaS agregados;
- indicador de pagos/webhooks.

### Sistema > Backups

- tabla de `BackupRun`;
- filtros por estado y fecha;
- detalle de error y checksum;
- acción segura `Marcar restore probado`.

### Sistema > Alertas

- tabla con severidad, componente, título, estado, creación y resolución;
- filtros por severidad, componente, estado;
- resolver alerta;
- futuro vínculo con incidente.

### Sistema > Auditoría técnica

- tabla de eventos técnicos;
- filtros por acción, usuario, entidad y fechas;
- detalle JSON resumido cuando corresponda.

## 13. Política de backups

| Fase | Frecuencia | Destino | Retención | Cifrado | Restore | RPO | RTO |
|---|---|---|---|---|---|---|---|
| Fase 1 | Diario `pg_dump` | Carpeta local temporal + storage externo | 7 diarios, 4 semanales, 6 mensuales | Recomendado al subir a storage | Manual, probado de forma manual | 24 h | 4 a 8 h aceptable para MVP serio |
| Fase 2 | Diario + pre-deploy + WAL | Storage externo cifrado + snapshots | Diario + PITR con objetivo <= 1 h | Sí | Restore en staging mensual | <= 1 h | 1 a 2 h |
| Fase 3 | PITR + backups inmutables + réplica/snapshots | Storage externo con versionado/inmutabilidad | 7/14/30 días según política | Sí, obligatorio | Drills periódicos y runbook formal | 5 a 15 min | < 1 h |

## 14. Política de alertas

| Severidad | Uso esperado | Ejemplos |
|---|---|---|
| `critical` | Impacto inmediato y alto | API caída, DB caída, backup totalmente fallido sin respaldo reciente, disco > 95%, error multi-tenant crítico |
| `high` | Riesgo alto pero no caída total | backup viejo, webhook de pagos degradado, migración fallida, errores 500 repetidos, SSL por vencer pronto |
| `medium` | Desviación operativa relevante | muchos login fallidos, correo degradado, errores agrupados por tenant, cuenta premium con pago fallido recurrente |
| `low` | Seguimiento o mantenimiento | tarea atrasada, restore pendiente de prueba, warning de capacidad o integración secundaria |

Alertas mínimas previstas:

- API caída;
- DB caída;
- backup fallido;
- backup demasiado antiguo;
- disco > 90%;
- webhook de pago fallando;
- SSL por vencer;
- errores 500 repetidos;
- muchos login fallidos;
- cuenta premium con pago fallido;
- migración fallida;
- deploy fallido.

## 15. Seguridad

- rol global de Superadmin obligatorio para `/api/system/*`;
- no exponer secrets;
- backups fuera del repo;
- cifrado en tránsito y en storage cuando aplique;
- principio de menor privilegio;
- logs sin datos sensibles innecesarios;
- auditoría de acciones críticas;
- separar rol global de plataforma de roles tenant actuales;
- no permitir restauración automática desde UI;
- no mezclar autorización de sistema con `barberiaId` operativo.

## 16. Procedimiento de backup y restore

### `backup-db.sh`

Responsabilidades previstas:

- ejecutar `pg_dump` contra producción;
- generar nombre con timestamp;
- calcular checksum;
- guardar temporalmente en `/backups/barberia-manager`;
- subir a storage externo;
- registrar `BackupRun`;
- disparar alerta si falla;
- opcionalmente hacer ping a `HEALTHCHECKS_BACKUP_PING_URL`.

### `restore-db.sh`

Responsabilidades previstas:

- seleccionar dump a restaurar;
- restaurar preferentemente en staging o base temporal;
- validar integridad;
- registrar restore probado;
- nunca restaurar producción automáticamente desde UI.

### Backup previo a deploy

Fase 2 en adelante:

- generar backup antes de migraciones y deploy;
- guardar marca de `pre-deploy backup` en `BackupRun.metadataJson`;
- asociar a versión o commit desplegado.

### Restore en staging

Procedimiento recomendado:

1. levantar ambiente staging aislado;
2. restaurar dump o punto en el tiempo;
3. correr validaciones básicas de integridad;
4. verificar login, carga tenant, ventas y suscripción;
5. marcar `restoreTestedAt`.

### Verificación de integridad

- checksum del archivo;
- tamaño esperado del dump;
- conexión exitosa a base restaurada;
- tablas críticas presentes;
- conteos mínimos consistentes en entidades clave.

### Qué hacer si falla un backup

1. generar `SystemAlert` de severidad `high` o `critical`;
2. revisar logs del job;
3. verificar espacio en disco y credenciales de storage;
4. reintentar manualmente si es seguro;
5. dejar incidente documentado si no se corrige rápido.

### Qué hacer si cae producción

1. verificar health de API y DB;
2. confirmar alcance del incidente;
3. revisar último backup exitoso y estado de PITR;
4. decidir recuperación parcial o total;
5. restaurar en staging o entorno de verificación cuando sea posible;
6. ejecutar restore según runbook;
7. validar operación crítica;
8. documentar incidente y tiempos reales.

## 17. Roadmap de implementación

### Bloque 1 — Documentación y base técnica

- cerrar este documento;
- definir rol global de plataforma;
- definir permisos y navegación `Superadmin > Sistema`;
- definir contratos de modelos y endpoints.

### Bloque 2 — Modelos Prisma

- agregar `SystemHealthCheck`;
- agregar `SystemAlert`;
- agregar `BackupRun`;
- agregar `TechnicalAuditLog`;
- preparar migración compatible con producción.

### Bloque 3 — Servicios backend

- servicio de health consolidado;
- servicio de alertas;
- servicio de backups;
- servicio de auditoría técnica;
- resumen de métricas SaaS.

### Bloque 4 — Endpoints backend

- implementar `/api/system/*`;
- proteger con rol global;
- sanitizar respuestas;
- agregar endpoint público `/health` si se decide.

### Bloque 5 — Scripts operativos

- `backup-db.sh`;
- `restore-db.sh`;
- integración con cron o scheduler;
- integración opcional con Healthchecks.

### Bloque 6 — Frontend Superadmin

- menú `Sistema`;
- pantalla `Estado`;
- pantalla `Backups`;
- pantalla `Alertas`;
- pantalla `Auditoría técnica`.

### Bloque 7 — Observabilidad externa

- integrar Sentry;
- integrar uptime;
- integrar logs centralizados;
- agregar health checks externos.

### Bloque 8 — Continuidad avanzada

- backup pre-deploy;
- staging operativo;
- PITR/WAL;
- snapshots;
- restore mensual probado.

### Bloque 9 — SaaS maduro

- métricas por tenant;
- auditoría sensible;
- incident management;
- costos e infraestructura revisados periódicamente.

## 18. Criterios de aceptación globales

### Generales

- la documentación es clara para desarrollo y operación;
- se distingue explícitamente qué pertenece a cada fase;
- no se propone restore automático desde UI;
- no se exponen secrets;
- no se rompe el flujo multi-barbería actual.

### Por fase

- Fase 1: visibilidad mínima real de DB, backups, alertas y auditoría técnica.
- Fase 2: restore probado, monitoreo profesionalizado y backups previos a deploy.
- Fase 3: PITR real, backups inmutables, métricas por tenant y operación SaaS madura.

## 19. Decisiones pendientes

- proveedor de storage externo;
- uso de Uptime Kuma o Better Stack;
- uso de Sentry Cloud o self-hosted;
- PostgreSQL administrado o en servidor propio;
- política final de retención PITR;
- política de snapshots del proveedor;
- responsables operativos y on-call;
- diseño final del rol global de plataforma;
- si `barberiaId` seguirá siendo tenant operativo o si convivirá con una capa `account/platform` más explícita.
