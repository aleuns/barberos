# Barbería Manager SaaS

Aplicación SaaS multi barbería en monorepo con frontend React y backend Fastify, usando PostgreSQL como única base persistente.

## Stack

- Frontend: React, TypeScript, Vite, Tailwind CSS, React Router, Recharts
- Backend: Node.js, TypeScript, Fastify, Prisma, Zod
- Base de datos: PostgreSQL
- Monorepo: npm workspaces

## Estructura

- `apps/web`: panel administrativo web
- `apps/api`: API REST multi-tenant
- `packages/shared`: contratos y validaciones compartidas

## Estado actual

Implementado en esta etapa:

- Monorepo base funcional
- API REST con autenticación JWT
- Contexto de barbería activa
- Aislamiento multi-tenant por `barberiaId`
- CRUD base de clientes, barberos, servicios y productos
- Gestión de turnos y generación de movimientos desde turnos atendidos
- Ventas de productos con descuento de stock
- Movimientos de caja
- Caja diaria y mensual
- Reportes básicos
- Frontend administrativo conectado a la API real

Pendiente para próximas iteraciones:

- Seed de datos reales
- Exportación Excel segura
- Importación desde Excel
- Pantallas con edición avanzada y filtros más finos
- Roles y permisos más detallados
- Más métricas y reportes
- Múltiples sucursales activas por barbería

## Requisitos previos

- Node.js 20+
- Docker y Docker Compose

## Variables de entorno

1. Copiar `.env.example` a `.env`
2. Ajustar valores si hace falta

Variables incluidas:

- `DATABASE_URL`
- `JWT_SECRET`
- `PORT`
- `WEB_ORIGIN`
- `VITE_API_URL`

## Levantar PostgreSQL

```bash
docker compose up -d
```

## Instalar dependencias

```bash
npm install
```

## Sincronizar esquema con la base

```bash
npm run prisma:push
npm run prisma:generate
```

## Ejecutar en desarrollo

En una terminal:

```bash
npm run dev:api
```

En otra terminal:

```bash
npm run dev:web
```

O en una sola:

```bash
npm run dev
```

- API: `http://localhost:4000`
- Frontend: `http://localhost:5173`

## Flujo básico de uso

1. Registrar un usuario en `/registro`
2. Iniciar sesión en `/login`
3. Crear una barbería desde `Configuración`
4. Seleccionar la barbería activa en la barra superior
5. Cargar clientes, barberos, servicios y productos
6. Crear turnos
7. Marcar turnos como atendidos
8. Generar movimientos de caja desde turnos
9. Registrar ventas de productos
10. Consultar dashboard, caja diaria, caja mensual y reportes

## Build de producción

```bash
npm run build
```

## Notas técnicas

- El frontend consume la API real vía `axios`
- La autenticación usa JWT
- El backend valida la barbería activa contra las barberías permitidas del usuario
- Las consultas operativas filtran por `barberiaId`
- No hay datos demo obligatorios en esta etapa
- Se eliminó temporalmente `xlsx` para evitar vulnerabilidades reportadas por `npm audit`. La exportación Excel se reimplementará más adelante con una alternativa segura.
