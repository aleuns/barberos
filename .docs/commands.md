# Commands


# Matar procesos por puerto
sudo fuser -k 4000/tcp
sudo fuser -k 5173/tcp
sudo fuser -k 5432/tcp
sudo fuser -k 3000/tcp
sudo fuser -k 8080/tcp
sudo fuser -k 4173/tcp


Guia rapida de comandos para levantar y mantener este monorepo.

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

Si necesitas datos iniciales:

```bash
npm run seed
```

## Desarrollo

Levantar API y web juntas:

```bash
npm run dev
```

Levantar cada app por separado:

```bash
npm run dev:api
npm run dev:web
```

Levantar la landing comercial:

```bash
npm run dev:landing
```

## Build

Build completo del monorepo:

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

## URLs locales

- API: http://localhost:4000
- Web: http://localhost:5173
- Landing: http://localhost:5175

## Nota importante

Este proyecto no usa Python para arrancar servicios. No hace falta crear `.venv` ni correr `pip install` o `uvicorn` dentro de este repo.