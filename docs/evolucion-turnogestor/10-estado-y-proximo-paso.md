# Estado y próximo paso

Última actualización: 2026-07-18

Estado general: **DOMINIOS DESPLEGADOS Y VERIFICADOS**

Rama desplegada: `main`

Commit desplegado: `00bfa10`

Integración funcional: PR #3, commit `d046784d4f05bcc1abc805b47da5f3b4401d8d6b`

## Objetivo alcanzado

TurnoGestor, TurnoSalón y TurnoConsulta funcionan en producción como tres entradas comerciales sobre una sola landing y una sola API.

## Verificación de producción

- `https://turnogestor.com/`: 200, marca TurnoGestor, canonical propio.
- `https://turnosalon.com/`: 200, marca TurnoSalón, canonical propio.
- `https://turnoconsulta.com/`: 200, marca TurnoConsulta, canonical propio.
- los tres `robots.txt`: 200 y referencia al sitemap correcto.
- sitemap TurnoGestor: 2 URLs de hub, sin especialidades verticales.
- sitemap TurnoSalón: 14 URLs, sólo especialidades de salón.
- sitemap TurnoConsulta: 49 URLs, sólo especialidades de consulta.
- ningún sitemap contiene URLs de Barberos.Fashion.
- Barberos.Fashion y www redirigen a TurnoSalón.
- app.barberos.fashion redirige a app.turnogestor.com.
- api.barberos.fashion redirige a api.turnogestor.com.
- `https://api.turnogestor.com/health`: 200 con `{"ok":true}`.

## Validación técnica

- build shared: correcto;
- build landing: correcto;
- build web: correcto;
- build API: correcto;
- contenedores API, web, landing y gateway recreados;
- PostgreSQL permaneció saludable y no se ejecutaron migraciones ni operaciones de datos.

## Línea operativa activa: reproducibilidad de producción

Estado: **EN_CURSO**

Reproducibilidad desde un clon limpio: **BLOQUEADA**

Confirmado en `main`:

- `nginx.prod.conf` está versionado;
- existen instrucciones para proteger backups y secretos;
- el flujo público de dominios puede verificarse sin modificar producción.

Bloqueo pendiente:

- `docker-compose.prod.yml` no está versionado;
- los Dockerfiles de API, web y landing no están versionados;
- `.dockerignore` y los Nginx internos de web y landing no están versionados;
- estos archivos deben recuperarse desde el servidor, revisarse sin secretos y validarse desde un clon limpio.

No afirmar que producción es reproducible hasta cerrar esos puntos con evidencia.

## Deuda posterior no bloqueante

1. Crear activos sociales estáticos propios para cada dominio.
2. Revisar jurídicamente política y términos antes de captar cuentas reales.
3. Revisar y limpiar backups sueltos del checkout productivo después de confirmar los nuevos ignores.
4. Resolver fuera de producción el stash y la rama backup creados para preservar cambios locales anteriores.

## Próximo paso verificable

1. Revisar y fusionar la protección de ignores, runbooks y smoke test.
2. Ejecutar el runbook de recuperación en una rama aislada.
3. Validar Compose, Nginx, cache y ausencia de secretos.
4. Demostrar build desde un clon limpio.
5. Recién entonces marcar la Fase 0.6 como COMPLETADA y retomar la Fase 1 de interfaz.

## Decisiones vigentes

- TurnoGestor es el núcleo y catálogo general.
- TurnoSalón y TurnoConsulta son verticales comerciales, no forks.
- No se renombran identificadores técnicos legacy en esta fase.
- No hay cuentas activas; se prioriza velocidad sin versionar secretos ni depender del estado manual del servidor.
- Toda nueva vertical debe agregarse al registro compartido y cubrirse con pruebas.

## Regla de actualización

Todo cambio material debe dejar este archivo respondiendo: qué cambió, qué se verificó, qué falta y cuál es el próximo paso.
