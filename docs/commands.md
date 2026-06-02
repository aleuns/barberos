# Commands

Guia rapida de comandos alineada con los scripts actuales del monorepo.

## Requisitos

- Node.js 20+
- Docker y Docker Compose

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

### Baja manual de usuario en produccion por `docker compose` + `psql`

Usar solo para casos puntuales y sabiendo que borrar un `Usuario` owner puede arrastrar su `Cuenta` por cascada.

Antes de borrar, conviene verificar si el usuario es owner de alguna cuenta:

```bash
docker compose -f docker-compose.prod.yml \
  --env-file .env.production \
  exec -T postgres \
  psql -U barberia -d barberia_manager \
  -c "
SELECT
  u.id,
  u.email,
  u.activo,
  u.\"platformRole\",
  c.id AS cuenta_id,
  c.\"businessName\",
  c.\"isActive\" AS cuenta_activa
FROM \"Usuario\" u
LEFT JOIN \"Cuenta\" c ON c.\"ownerId\" = u.id
WHERE u.email = 'loreleybolo@gmail.com';
"
```

Si el usuario no es owner y la baja fisica es intencional, el comando usado fue:

```bash
docker compose -f docker-compose.prod.yml \
  --env-file .env.production \
  exec -T postgres \
  psql -U barberia -d barberia_manager \
  -c "
BEGIN;
DELETE FROM \"TrustedDevice\"
WHERE \"userId\" = (SELECT id FROM \"Usuario\" WHERE email = 'loreleybolo@gmail.com');
DELETE FROM \"AuthChallenge\"
WHERE \"userId\" = (SELECT id FROM \"Usuario\" WHERE email = 'loreleybolo@gmail.com');
DELETE FROM \"UsuarioBarberia\"
WHERE \"usuarioId\" = (SELECT id FROM \"Usuario\" WHERE email = 'loreleybolo@gmail.com');
DELETE FROM \"Usuario\"
WHERE email = 'loreleybolo@gmail.com';
COMMIT;
"
```

Resultado observado en ese caso:

```text
BEGIN
DELETE 0
DELETE 0
DELETE 0
DELETE 1
COMMIT
```

Si la intencion es solo bloquear acceso y no eliminar historial, preferir desactivar el usuario y sus memberships en lugar de `DELETE`.

## Base de datos

Levantar PostgreSQL:

```bash
docker compose up -d
```

Bajar contenedores sin borrar volumenes:

```bash
docker compose down
```

Bajar contenedores y borrar volumenes:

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

----------------------------------------------------------------------------
PRODUCCION
----------------------------------------------------------------------------

Flujo normal cuando tengas muchas cuentas activas - El proceso sano sería:


cd ~/apps/barber-manager

# 1. Backup
docker compose -f docker-compose.prod.yml --env-file .env.production exec -T postgres \
  pg_dump -U barberia barberia_manager \
  > ~/backups/barber-manager/backup-predeploy-$(date +%Y%m%d-%H%M).sql

# 2. Pull
git pull origin main

# 3. Build
docker compose -f docker-compose.prod.yml --env-file .env.production build

# 4. Migraciones
docker compose -f docker-compose.prod.yml --env-file .env.production run --rm api \
  npx prisma migrate deploy

# 5. Levantar
docker compose -f docker-compose.prod.yml --env-file .env.production up -d

# 6. Verificar
docker compose -f docker-compose.prod.yml --env-file .env.production ps

curl -i https://app.barberos.fashion/health
curl -I https://barberos.fashion
curl -I https://app.barberos.fashion
curl -I https://barberos.fashion/landing/barberiademo
curl -I https://barberiademo.barberos.fashion/

Para el detalle de DNS wildcard, TLS y Nginx de la landing pública por cuenta, ver:

- `docs/landing-publica-dominios.md`