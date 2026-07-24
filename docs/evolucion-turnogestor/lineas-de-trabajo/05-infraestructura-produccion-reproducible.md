# Línea 05 — Infraestructura de producción reproducible

Estado: **COMPLETADA**

Rama: `agent/infra-production-files`

Base: `main@4e0d8aa`

PR: #8

Integración: `main@d39c5f6`

Última actualización: 2026-07-24

## Objetivo

Recuperar del servidor únicamente la infraestructura productiva permitida, eliminar comportamientos inseguros heredados y demostrar que API, web y landing pueden construirse desde archivos versionados.

## Archivos recuperados

- `.dockerignore`;
- `docker-compose.prod.yml`;
- `apps/api/Dockerfile`;
- `apps/web/Dockerfile`;
- `apps/landing/Dockerfile`;
- `apps/web/nginx.conf`;
- `apps/landing/nginx.conf`.

`nginx.prod.conf` productivo coincidió byte a byte con el archivo ya versionado y no fue sobrescrito.

## Hallazgos corregidos

1. El `CMD` heredado de API ejecutaba `prisma db push` y seed. La imagen ahora inicia únicamente `node dist/server.js`.
2. Compose también fija el arranque seguro y conserva `prisma migrate deploy` como operación explícita.
3. Los Dockerfiles ahora declaran todos los workspaces actuales requeridos por `npm ci`.
4. Web y landing envían HTML con `no-cache, no-store, must-revalidate`.
5. Los assets versionados se sirven con cache inmutable por un año.
6. `.dockerignore` excluye entornos, backups, dumps, uploads, artefactos y logs.

## Validación ejecutada

- recuperación restringida a siete archivos;
- ningún symlink;
- escaneo de secretos: correcto;
- `nginx.prod.conf`: coincidencia exacta;
- `docker compose config --quiet`: correcto con entorno sintético;
- servicios `postgres`, `api`, `web`, `landing` y `gateway`: presentes;
- `nginx -t` web y landing: correcto;
- sintaxis de backup y smoke scripts: correcta;
- builds Docker desde cero de API, web y landing: correctos;
- CMD final de API: `node dist/server.js`;
- Prisma CLI disponible para `migrate deploy`;
- headers reales de HTML y assets comprobados en contenedores web y landing;
- repetición completa desde un clon limpio de `main@d39c5f6`: correcta;
- `git diff --check`: correcto.

## Hallazgo durante el despliegue

El 2026-07-24, `prisma migrate status` detuvo el despliegue con `P3015` antes de modificar la base. La regla `**/*.sql` de `.dockerignore` también excluía los 57 `migration.sql` versionados.

El hotfix:

- conserva la exclusión general de dumps SQL;
- incorpora únicamente `apps/api/prisma/migrations/**/migration.sql`;
- hace fallar el build API si cualquier directorio de migración queda sin su archivo.

Los contenedores anteriores continuaron activos; `migrate deploy` y el reinicio no se ejecutaron.

El hotfix fue fusionado mediante PR #10 como `main@b29504c`. La imagen productiva confirmó 57/57 migraciones, se aplicó `20260718180000_link_account_primary_specialty`, API quedó healthy y el smoke público pasó 14/14. El smoke autenticado validó registro, login y `/auth/me` con `productProfile.specialty.slug=psicologia`; el tenant temporal fue eliminado.

## Hallazgo TLS

`certbot renew --dry-run` confirmó que la renovación automática no era operativa:

- Barberos.Fashion usaba `manual` sin hook;
- TurnoGestor usaba `standalone`, incompatible con el puerto 80 ocupado por Nginx.

La corrección adopta ACME HTTP-01 por `webroot`, elimina la necesidad del wildcard legacy, monta el challenge en el gateway y agrega un deploy hook versionado que valida y recarga Nginx.

La primera emisión webroot fue rechazada antes de cambiar certificados: un `return 301` a nivel `server` tenía precedencia sobre el `location` ACME. El hotfix mueve la redirección a `location /` y endurece el preflight para exigir status `200` y cuerpo exacto sin seguir redirects.

## Cierre productivo

- backup PostgreSQL: 569474 bytes, gzip válido y checksum SHA-256 registrado;
- producción alineada con `main@39010a2`;
- migraciones Git/imagen: 57/57;
- `20260718180000_link_account_primary_specialty`: aplicada;
- API: healthy;
- Nginx gateway, web y landing: correcto;
- smoke público final: 14/14;
- smoke autenticado: registro 201, login 200 y `/auth/me` 200 con especialidad `psicologia`;
- tenant temporal: eliminado, 0 usuarios residuales;
- ACME preflight: 12/12 con HTTP 200 y 0 redirects;
- Barberos.Fashion: cuatro SAN exactos, vencimiento 2026-10-22;
- TurnoGestor y verticales: ocho SAN, vencimiento 2026-10-22;
- ambos certificados: `webroot`, deploy hook y dry-run correctos;
- checkout productivo: limpio y alineado.

## Deuda detectada

`npm ci` informa vulnerabilidades en el lockfile existente. No se ejecuta `npm audit fix --force` dentro de esta línea porque alteraría dependencias y alcance sin revisión.

## Próximo paso

Continuar B2/B3 —terminología, módulos y acciones por perfil— en una línea separada.

## Fuera de alcance

- copiar `.env.production`;
- copiar certificados;
- modificar volúmenes o datos;
- desplegar antes de fusionar;
- ejecutar `db push`, seeds o restores;
- actualizar dependencias por los hallazgos de auditoría.
