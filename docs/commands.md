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
npm run build -w @barberia/shared
npm run build -w @barberia/api
npm run build -w @barberia/web
npm run build -w @barberos/landing
```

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