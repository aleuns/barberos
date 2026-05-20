# Relevamiento de despliegue seguro con datos reales

## 1. Resumen ejecutivo

El riesgo principal para el primer despliegue con datos reales no es una caída aislada del servicio sino ejecutar comandos de desarrollo sobre la base productiva.

Hoy el repo expone scripts y documentación que en desarrollo son válidos, pero en producción deben quedar explícitamente prohibidos:

- `prisma db push`
- `npm run seed`
- `docker compose down -v`
- scripts SQL manuales de limpieza

El deploy seguro de producción debe hacer solo cuatro cosas sobre la base:

1. verificar backup previo;
2. actualizar código;
3. generar cliente Prisma;
4. aplicar migraciones seguras con `prisma migrate deploy`.

No debe reinicializar datos, no debe sembrar demo, no debe borrar volúmenes y no debe depender de `db push` como mecanismo normal de despliegue.

Nota operativa para dominios públicos:

- la landing pública por cuenta vive en el frontend `web`;
- el subdominio `{slug}.barberos.fashion` y el fallback `barberos.fashion/landing/{slug}` deben considerarse parte del chequeo post deploy;
- la guía específica de DNS, TLS y Nginx está en `docs/landing-publica-dominios.md`.

## 2. Archivos relevados

| Archivo | Existe | Hallazgos | Riesgo | Recomendación |
| --- | --- | --- | --- | --- |
| `package.json` | Sí | expone `prisma:push` y `seed` en raíz | Alto | marcar ambos como solo desarrollo y agregar scripts separados para producción |
| `apps/api/package.json` | Sí | usa `prisma db push` y `tsx prisma/seed.ts` | Alto | agregar `db:migrate:deploy` y dejar `prisma:push` solo para dev |
| `apps/web/package.json` | Sí | solo `dev`, `build`, `preview` | Bajo | mantener, no toca datos |
| `apps/landing/package.json` | Sí | solo `dev`, `build`, `preview` | Bajo | mantener |
| `apps/api/prisma/schema.prisma` | Sí | datasource único por `DATABASE_URL`; no hay directorio `migrations` versionado | Alto | pasar a migraciones versionadas y usar `migrate deploy` |
| `apps/api/prisma/seed.ts` | Sí | seed demo real, con limpieza previa y recreación de cuentas demo | Alto | bloquear en producción y separar seed estructural de seed demo |
| `apps/api/src/scripts/mercadopago-whoami.ts` | Sí | script diagnóstico, no destructivo | Bajo | mantener como seguro |
| `apps/api/src/scripts/promote-superadmin.ts` | Sí | promoción controlada por secreto bootstrap | Medio | mantener auditado y documentar uso restringido |
| `cleanup-test-users.sh` | Sí | ejecuta `DELETE FROM "Usuario"` contra la base apuntada por `DATABASE_URL` | Alto | excluir de runbooks productivos y proteger con confirmación/env |
| `docker-compose.yml` | Sí | volumen persistente local y puerto `5433`; válido para dev | Medio | no usar como mecanismo de producción real sin runbook y backup |
| `docker-compose.prod.yml` | No | no existe definición separada de producción | Medio | crear más adelante una estrategia declarativa de despliegue |
| `Dockerfile` | No | no hay imagen declarada para apps | Medio | definir imagen/release reproducible antes de operación madura |
| `README.md` | Sí | recomienda `npm run prisma:push` como sincronización normal | Alto | corregir para distinguir dev vs producción |
| `docs/commands.md` | Sí | documenta `npm run seed` y `docker compose down -v` | Alto | marcar esos comandos como no aptos para producción |
| `docs/usuarios-prueba.md` | Sí | documenta seed demo, usuarios y smoke login | Medio | mantener solo como doc de desarrollo/demo y no de producción |
| `.github/workflows` | No | no existe pipeline versionado | Medio | documentar deploy manual seguro o crear CI/CD controlado |
| `.env.example` | Sí | una sola plantilla general; ahora incorpora flags sugeridas, pero sigue mezclando dev/demo/prod conceptualmente | Medio | separar ejemplos por ambiente |
| `.gitignore` | Sí | ignora `.env`, uploads y datos locales, pero no explicita `/backups` | Medio | ignorar carpetas de dump/backup antes de operar producción |
| `docs/continuidad-operativa-backups-superadmin.md` | Sí | define política y runbooks previstos, pero no implementa scripts reales | Bajo | usar como base de operación y completar scripts fuera del deploy |

## 3. Comandos peligrosos encontrados

| Comando | Archivo | Línea aproximada | Riesgo | Acción recomendada |
| --- | --- | --- | --- | --- |
| `prisma db push` | `apps/api/package.json` | 17 | cambia esquema sin migraciones versionadas | dejarlo solo para desarrollo |
| `npm run prisma:push -w @barberia/api` | `package.json` | 21 | expone `db push` desde raíz y facilita uso accidental | renombrar a `db:push:dev` |
| `tsx prisma/seed.ts` | `apps/api/package.json` | 18 | puede cargar demo en base equivocada | bloquear por `APP_ENV` y `ALLOW_SEED=true` |
| `npm run seed -w @barberia/api` | `package.json` | 22 | ejecuta seed demo desde raíz | renombrar a `db:seed:dev` |
| `npm run seed` | `docs/commands.md` | 24 | normaliza la seed como comando rutinario | documentar que es solo desarrollo |
| `docker compose down -v` | `docs/commands.md` | 114 | borra volúmenes y datos persistentes | prohibir en producción |
| `DELETE FROM "Usuario"` | `cleanup-test-users.sh` | 15-21 | borra usuarios en cualquier base apuntada por `DATABASE_URL` | restringir a entorno local/test |
| limpieza por `startsWith('seed.')`, `startsWith('Seed ')`, `startsWith('seed-')` | `apps/api/prisma/seed.ts` | 146-169 | borra datos demo existentes por patrón amplio | separar demo con marca explícita o bloqueo por ambiente |

## 4. Scripts npm

### `package.json` raíz

| Script | Clasificación | Observación |
| --- | --- | --- |
| `build` | Seguro para producción | compila workspaces |
| `dev`, `dev:all`, `dev:api`, `dev:web`, `dev:landing` | Solo desarrollo | no usar en producción |
| `mercadopago:whoami` | Revisar | diagnóstico seguro, pero no es parte del deploy |
| `superadmin:promote` | Revisar | operativo sensible; usar solo con runbook |
| `prisma:generate` | Seguro para producción | válido antes/después de migraciones |
| `prisma:push` | Peligroso | solo desarrollo |
| `seed` | Peligroso | solo desarrollo/demo |

### `apps/api/package.json`

| Script | Clasificación | Observación |
| --- | --- | --- |
| `predev` | Solo desarrollo | build shared + generate |
| `pretest` | Solo desarrollo | no productivo |
| `prebuild` | Revisar | seguro, pero no migra base |
| `prestart` | Seguro para producción | solo `prisma generate` |
| `dev` | Solo desarrollo | watcher |
| `build` | Seguro para producción | compilación |
| `test` | Solo desarrollo | no toca datos |
| `mercadopago:whoami` | Revisar | diagnóstico |
| `superadmin:promote` | Revisar | sensible pero controlado |
| `start` | Seguro para producción | no hace seed ni reset |
| `prisma:generate` | Seguro para producción | válido |
| `prisma:push` | Peligroso | no usar en producción |
| `seed` | Peligroso | demo/desarrollo |

### `apps/web/package.json`

| Script | Clasificación | Observación |
| --- | --- | --- |
| `dev` | Solo desarrollo | vite dev server |
| `build` | Seguro para producción | compila frontend |
| `preview` | Revisar | útil para staging/local, no runtime productivo |

## 5. Prisma

Hallazgos:

- no existe directorio `apps/api/prisma/migrations/` en el repo relevado;
- el flujo operativo actual del proyecto sigue apoyándose en `prisma db push`;
- la seed demo existe y hoy crea cuentas, sucursales, usuarios, clientes y servicios demo;
- no hay protección visible para impedir seed en `production`;
- no aparece `prisma migrate reset` ni `prisma db push --force-reset` versionado, lo cual es positivo.

Recomendación operativa esperada para producción:

- usar `npx prisma generate`;
- usar `npx prisma migrate deploy`;
- no usar `prisma db push` en producción;
- no usar `migrate reset` en producción;
- no usar seed demo en producción.

Riesgo estructural abierto:

Mientras no haya migraciones versionadas, el primer deploy productivo depende de un patrón más propio de desarrollo que de una disciplina de release reproducible.

## 6. Seeds

### Estado actual

`apps/api/prisma/seed.ts` mezcla dos responsabilidades:

- bootstrap demo/desarrollo;
- recreación idempotente de escenarios de prueba mediante borrado por prefijo.

No existe separación entre:

- seed estructural requerida;
- seed demo/desarrollo.

### Riesgos actuales

- la seed usa patrones amplios (`seed.`, `Seed `, `seed-`);
- si se corre contra una base equivocada, puede borrar datos demo ya existentes o contaminar producción;
- la clave demo es compartida y conocida;
- no hay guardas por `NODE_ENV`, `APP_ENV` ni confirmación explícita.

### Recomendación

- bloquear seed si `NODE_ENV=production` o `APP_ENV=production`;
- exigir `ALLOW_SEED=true` para correr cualquier seed;
- separar `seed:dev` de `seed:prod`;
- separar seed estructural de seed demo;
- evitar upserts o limpiezas por prefijo sobre datos reales;
- preferir marca explícita futura `isDemo`, `demoKey`, `demoScenario`.

## 7. Docker

Hallazgos:

- `docker-compose.yml` usa volumen persistente `barberia_postgres_data`;
- el stack actual sirve para desarrollo/local;
- no existe `docker-compose.prod.yml`;
- la documentación incluye `docker compose down -v`.

Recomendación:

- no usar `docker compose down -v` en producción;
- no borrar volúmenes de PostgreSQL;
- identificar y documentar el volumen real antes del primer deploy;
- ejecutar backup antes de tocar contenedores;
- si se usa Docker en producción, operar con runbook explícito y no con comandos ad hoc.

## 8. Variables de entorno

Variables críticas relevadas o sugeridas:

- `DATABASE_URL`
- `NODE_ENV`
- `APP_ENV`
- `WEB_ORIGIN`
- `WEB_ORIGINS`
- `JWT_SECRET`
- `MERCADOPAGO_*`
- `SMTP_*`
- `BACKUP_CONFIRMED`
- `ALLOW_PRODUCTION_DEMO_SEED`
- `VITE_APP_ENV`
- `VITE_ENABLE_SMOKE_LOGIN`
- `VITE_ENABLE_PUBLIC_DEMO_LOGIN`
- `ADMIN_EMAIL`
- `ADMIN_PASSWORD`
- `DEMO_PASSWORD`
- `DEV_PASSWORD`

Nota de vigencia:

- `ENABLE_DEMO_LOGIN` queda como referencia historica y no debe recomendarse como variable activa.
- Para bootstrap seguro, priorizar `ADMIN_EMAIL` y `ADMIN_PASSWORD`; `SUPERADMIN_EMAIL` y `SUPERADMIN_PASSWORD` quedan solo como alias legacy compatibles.

Recomendación:

- separar `.env.development`, `.env.staging` y `.env.production`;
- no versionar `.env` reales;
- mantener `.env.example` sin secretos;
- no reutilizar la misma `DATABASE_URL` entre ambientes;
- validar `APP_ENV=production` antes de cualquier tarea de despliegue.

## 9. Política de deploy seguro

Flujo propuesto:

1. Confirmar `APP_ENV=production`.
2. Ejecutar backup previo.
3. Confirmar backup exitoso.
4. `git pull origin main` o checkout de release tag.
5. `npm ci`.
6. `npm run build`.
7. `npx prisma migrate deploy`.
8. `npx prisma generate`.
9. `pm2 reload` o restart controlado.
10. Healthcheck.
11. Verificación manual mínima.
12. Registrar deploy.

El deploy NO debe hacer:

- seed demo;
- `migrate reset`;
- `db push`;
- `down -v`;
- `DROP` o `TRUNCATE`;
- borrar volúmenes;
- pisar `.env.production`.

## 10. Propuesta de scripts seguros

Scripts shell sugeridos:

- `deploy-production.sh`
- `backup-db.sh`
- `restore-db.sh`
- `predeploy-check.sh`
- `db-migrate-production.sh`

Scripts npm sugeridos:

```json
{
  "db:generate": "prisma generate",
  "db:migrate:deploy": "prisma migrate deploy",
  "db:push:dev": "prisma db push",
  "db:seed:dev": "tsx prisma/seed.ts",
  "db:reset:dev": "prisma migrate reset"
}
```

Aclaraciones:

- `db:push:dev` es solo desarrollo.
- `db:reset:dev` es solo desarrollo.
- `db:seed:dev` es solo desarrollo.
- `start` no debe ejecutar seed ni reset.

## 11. Checklist antes de datos reales

### Base de datos

- `DATABASE_URL` de producción confirmada.
- Backup probado.
- Restore probado.
- Migraciones listas.
- Sin `db push` en producción.
- Sin seed demo en producción.

### Código

- build OK.
- `prisma generate` OK.
- `migrate deploy` probado en staging.
- `start` no toca datos.
- scripts peligrosos marcados como dev.

### Docker

- no `down -v`.
- volumen identificado.
- backup antes de cambios.
- logs revisados.

### Seguridad

- `.env.production` fuera de Git.
- secrets protegidos.
- superadmin creado de forma controlada.
- endpoint health no expone secretos.

### Multi-tenant

- no hay seeds que pisen barberías reales.
- no hay demos mezcladas con producción.
- `barberiaId` y cuenta consistentes.
- operaciones de superadmin auditadas.

## 12. Riesgos abiertos

- no se pudo verificar un pipeline de CI/CD porque `.github/workflows` no existe en el repo actual;
- no hay definición versionada de producción (`docker-compose.prod.yml` o `Dockerfile`);
- no existe un esquema de migraciones Prisma versionadas en el repo relevado;
- la seed demo no está protegida contra ejecución accidental en producción;
- `cleanup-test-users.sh` puede apuntar a cualquier base si `DATABASE_URL` es incorrecta;
- la documentación principal aún mezcla prácticas de desarrollo con posibles pasos de despliegue.

## 13. Acciones recomendadas

### Obligatorias antes del primer deploy

- introducir migraciones Prisma versionadas y usar `migrate deploy`;
- reetiquetar `prisma:push` y `seed` como scripts solo desarrollo;
- bloquear seed demo en `production`;
- prohibir en docs `docker compose down -v` para producción;
- agregar `/backups` y dumps al `.gitignore`;
- separar runbook de producción de README de desarrollo.

### Recomendadas antes de clientes pagos

- crear `backup-db.sh`, `restore-db.sh` y `predeploy-check.sh`;
- formalizar `APP_ENV` y validaciones previas al deploy;
- definir staging con migraciones y restore probado;
- documentar operación de secretos y rotación.

### Recomendadas para SaaS maduro

- pipeline CI/CD con gates de backup y migraciones;
- imágenes/versionado de release reproducible;
- separación formal dev/staging/demo/prod;
- backup pre-deploy automatizado y restore drills periódicos.
