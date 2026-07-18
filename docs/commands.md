# Commands

Guia rapida de comandos alineada con los scripts actuales del monorepo.

## Requisitos

- Node.js 20+
- Docker y Docker Compose

> Los comandos generales de este archivo son para desarrollo local. Para producción, la única fuente operativa vigente es [docs/runbooks/deploy-produccion.md](./runbooks/deploy-produccion.md).

## Preparacion inicial

Desde la raiz del repo:

```bash
npm install
docker compose up -d
npm run prisma:generate
npm run prisma:push
```

Si necesitás datos iniciales:

```bash
npm run seed
```

## Desarrollo

Levantar API y web:

```bash
npm run dev
```

Levantar API, web y landing juntas:

```bash
npm run dev:all
```

Levantar cada app por separado:

```bash
npm run dev:api
npm run dev:web
npm run dev:landing
```

## Build

Build completo:

```bash
npm run build
```

Builds puntuales:

```bash
npm run build -w @barberos/shared
npm run build -w @barberos/api
npm run build -w @barberos/web
npm run build -w @barberos/landing
```

## Tests API

Runner oficial de API:

```bash
npm run test -w @barberos/api
```

Ejecutar una suite puntual:

```bash
npm run test -w @barberos/api -- src/modules/payments.recurring.test.ts
npm run test -w @barberos/api -- src/modules/payments.rebill-subscriptions.test.ts
```

El runner oficial usa ejecucion serial por defecto porque la DB de test es compartida y algunas suites mutan configuracion global como `rebill.plan.*`.

Override de concurrencia solo para casos controlados:

```bash
API_TEST_CONCURRENCY=2 npm run test -w @barberos/api -- src/modules/payments.rebill-subscriptions.test.ts
```

No usar este override como workaround general mientras la aislacion de DB y settings compartidos siga siendo global.

## Mercado Pago

Validar el owner real del access token activo:

```bash
npm run mercadopago:whoami
```

## Superadmin

Promover un usuario existente a `SUPERADMIN` sin exponer una ruta HTTP publica. Requiere tener definido en el entorno del API el secreto `SUPERADMIN_BOOTSTRAP_SECRET`.

Cargar el secreto que vas a comparar sin dejarlo en el historial del shell:

```bash
read -s SUPERADMIN_BOOTSTRAP_INPUT && export SUPERADMIN_BOOTSTRAP_INPUT
```

Ejecutar la promocion con confirmacion explicita:

```bash
npm run superadmin:promote -- usuario@dominio.com --confirm "PROMOTE usuario@dominio.com TO SUPERADMIN"
```

El comando:

- valida el secreto de bootstrap contra `SUPERADMIN_BOOTSTRAP_SECRET`
- exige una frase de confirmacion exacta
- promociona solo usuarios existentes y activos
- registra la accion en `TechnicalAuditLog`

### Operaciones de usuarios en producción

No ejecutar `DELETE` manuales ni comandos SQL tomados de esta guía. Preferir desactivar usuarios y memberships desde flujos auditados. Una baja física requiere un runbook específico, backup confirmado, revisión de relaciones y aprobación explícita.

## Base de datos

Levantar PostgreSQL:

```bash
docker compose up -d
```

Bajar contenedores sin borrar volumenes:

```bash
docker compose down
```

Eliminar contenedores y volúmenes — **sólo desarrollo local; prohibido en producción**:

```bash
docker compose down -v
```

## URLs locales actuales

- API: http://localhost:4000
- Web: http://localhost:5174
- Landing: http://localhost:5175

## Utilidades rapidas

Matar procesos por puerto:

```bash
sudo fuser -k 4000/tcp
sudo fuser -k 5174/tcp
sudo fuser -k 5175/tcp
sudo fuser -k 5432/tcp
sudo fuser -k 4173/tcp
```

## Nota

Este repo no usa Python para arrancar servicios. No hace falta crear `.venv` ni correr `pip install` o `uvicorn`.

## Documentacion relacionada

- `docs/chrome-devtools-mcp-wsl-windows.md`: uso de Chrome DevTools MCP con repo en WSL y Chrome en Windows

## Producción

La fuente operativa única es [docs/runbooks/deploy-produccion.md](./runbooks/deploy-produccion.md).

No ejecutar en producción secuencias copiadas de versiones anteriores de este archivo. En particular, no usar `git pull` sin `--ff-only`, dumps directos sin validación, `docker compose down -v`, seeds, `prisma db push` ni SQL destructivo.
