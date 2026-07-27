# Barberia Manager SaaS

## Overview

- Monorepo npm workspaces.
- Frontend: React + TypeScript + Vite + Tailwind.
- Backend: Fastify + TypeScript + Prisma + Zod.
- Database: PostgreSQL.
- Shared contracts and validation live in `packages/shared`.
- This is a multi-tenant SaaS. Operational data is isolated by `barberiaId`.

## Terminology

- `Owner`: titular de la cuenta o suscripción.
- `Barbero`: usuario operativo asociado a un profesional.
- `Administrator`: operador global del SaaS, previsto para una etapa posterior.
- `Sucursal`: local físico de una cuenta.

Terminology rules:

- Do not call the account holder `Admin`; call them `Owner`.
- Do not call the global SaaS operator `Super Admin`; call them `Administrator`.
- When referring to the physical location, prefer `Sucursal` in visible labels and documentation.
- Do not do a destructive migration from `barberia` to `sucursal` yet; keep compatibility with `barberiaId`, current routes and contracts.

## Workspace Layout

- `apps/api`: REST API, Prisma schema, tenant-aware modules.
- `apps/web`: admin UI, routing, agenda, inventory, sales, purchases.
- `packages/shared`: Zod schemas, enums and shared app module metadata.

## Core Business Areas

### Tenant Model

- Auth uses JWT.
- Tenant context is enforced by `requireTenant` in `apps/api/src/middlewares/tenant.ts`.
- `request.tenant` always resolves:
  - `barberiaId`
  - `sucursalId`
  - `userId`
  - `role`
- Do not relax tenant checks on operational routes.
- Do not allow cross-barberia references for clientes, barberos, productos, proveedores, compras, ventas or turnos.

### Inventory

- `Producto` is inventory master data, not a simple catalog.
- Product types:
  - `RETAIL`
  - `CONSUMO_INTERNO`
  - `HERRAMIENTA_EQUIPO`
  - `SUMINISTRO`
- Stock rules:
  - `permiteVenta=true` is required for selling products.
  - `controlaStock=true` means the product participates in stock moves.
  - Stock must not be edited directly in normal updates.
  - Stock changes must go through inventory movements.
  - Negative stock is blocked by default.
- Central stock mutation helper: `apps/api/src/services/commerce.ts` -> `changeProductStock()`.

### Purchases and Suppliers

- Suppliers are barberia-scoped.
- Purchases support:
  - `BORRADOR`
  - `CONFIRMADA`
  - `ANULADA`
- Confirming a purchase:
  - increases stock for stock-controlled products
  - writes `MovimientoInventario`
  - updates supplier current account
- Supplier payments can generate cash outflows unless payment method is `CUENTA_CORRIENTE`.

### Sales, Collections and Cash

- `Venta` is now a real sales document.
- Sale states:
  - `BORRADOR`
  - `CONFIRMADA`
  - `COBRADA`
  - `COBRADA_PARCIAL`
  - `ANULADA`
- Sale items support:
  - `SERVICIO`
  - `PRODUCTO`
  - `AJUSTE`
  - `DESCUENTO`
- Services do not move stock.
- Products do move stock when the sale is collected.
- Collections can be mixed across payment methods.
- `CUENTA_CORRIENTE` does not create immediate cash movement.
- Cash movement helper: `apps/api/src/services/commerce.ts` -> `createCashMovement()`.

### Customer and Supplier Current Accounts

- Customer current account is backed by `MovimientoCuentaCliente`.
- Supplier current account is backed by `MovimientoCuentaProveedor`.
- Helpers:
  - `createClienteCuentaMovimiento()`
  - `createProveedorCuentaMovimiento()`
- Keep all current account movements with reference type and reference id.

### Appointments and Invoicing

- Agenda is day-based and barber-column based.
- Time grid uses 15-minute blocks.
- Turnos support operational states and payment/attention states.
- Old direct "generar caja desde turno" was replaced.
- Current flow:
  - mark turno as attended
  - open invoice flow from turno
  - create or reuse sale draft from turno
  - collect sale
  - mark turno as paid when fully collected
- Facturador from turno endpoint:
  - `POST /api/ventas/desde-turno/:turnoId`

## Important Backend Files

- `apps/api/prisma/schema.prisma`: source of truth for data model.
- `apps/api/src/routes/index.ts`: module registration.
- `apps/api/src/services/commerce.ts`: stock, cash and current-account helpers.
- `apps/api/src/modules/productos.ts`: inventory-aware product CRUD.
- `apps/api/src/modules/inventario.ts`: adjustments, stock-low, inventory reports.
- `apps/api/src/modules/proveedores.ts`: suppliers and supplier current account.
- `apps/api/src/modules/compras.ts`: purchases, confirm, pay, cancel.
- `apps/api/src/modules/ventas.ts`: draft sales, turn-based invoices, collections, cancellation.
- `apps/api/src/modules/turnos.ts`: agenda and turn operations.
- `apps/api/src/modules/clientes.ts`: customer CRUD and current account collections.

## Important Frontend Files

- `apps/web/src/App.tsx`: route map and operational gate.
- `apps/web/src/layouts/AppLayout.tsx`: sidebar navigation.
- `apps/web/src/pages/ProductosPage.tsx`: inventory UI.
- `apps/web/src/pages/ProveedoresPage.tsx`: suppliers UI.
- `apps/web/src/pages/ComprasPage.tsx`: purchases UI.
- `apps/web/src/pages/VentasPage.tsx`: invoice UI.
- `apps/web/src/pages/TurnosPage.tsx`: agenda page.
- `apps/web/src/features/appointments/components/AppointmentDialog.tsx`: turn modal, now opens invoice flow.

## API Surface Added Recently

### Inventory

- `GET /api/productos`
- `POST /api/productos`
- `GET /api/productos/:id`
- `PATCH /api/productos/:id`
- `DELETE /api/productos/:id`
- `GET /api/productos/:id/movimientos`
- `POST /api/inventario/ajustes`
- `GET /api/inventario/movimientos`
- `GET /api/inventario/stock-bajo`
- `GET /api/inventario/reportes`

### Suppliers and Purchases

- `GET /api/proveedores`
- `POST /api/proveedores`
- `GET /api/proveedores/:id`
- `PATCH /api/proveedores/:id`
- `DELETE /api/proveedores/:id`
- `GET /api/proveedores/:id/cuenta-corriente`
- `GET /api/compras`
- `POST /api/compras`
- `GET /api/compras/:id`
- `PATCH /api/compras/:id`
- `POST /api/compras/:id/confirmar`
- `POST /api/compras/:id/pagos`
- `POST /api/compras/:id/anular`

### Sales and Customer Collections

- `GET /api/ventas`
- `POST /api/ventas`
- `GET /api/ventas/:id`
- `PATCH /api/ventas/:id`
- `POST /api/ventas/:id/confirmar`
- `POST /api/ventas/:id/cobros`
- `POST /api/ventas/:id/anular`
- `POST /api/ventas/desde-turno/:turnoId`
- `GET /api/clientes/:id/cuenta-corriente`
- `POST /api/clientes/:id/cobros`

## Commands

- Install deps: `npm install`
- Start db: `docker compose up -d`
- Generate Prisma client: `npm run prisma:generate`
- Push schema: `npm run prisma:push`
- Full build: `npm run build`
- API dev: `npm run dev:api`
- Web dev: `npm run dev:web`
- Full dev: `npm run dev`

## Validation Workflow

When touching schema or business logic, prefer this order:

1. `npm run prisma:generate`
2. `npm run prisma:push`
3. `npm run build -w @barberos/shared`
4. `npm run build -w @barberos/api`
5. `npm run build -w @barberos/web`
6. `npm run build`

## Non-Negotiable Rules

- Do not bypass `requireTenant` on operational modules.
- Do not mutate stock outside `MovimientoInventario` flows.
- Do not make services consume stock in this stage.
- Do not reintroduce direct cash generation from turnos.
- Turnos must flow to `Ventas` facturador for charging.
- Keep `CUENTA_CORRIENTE` out of immediate cash creation.
- Preserve barber photo upload flow and local static serving under `apps/api/uploads/`.

## Current Limitations

- No AFIP or fiscal invoicing.
- No automatic service-to-product consumption.
- No advanced role matrix yet.
- No Excel import/export.
- UI is functional but not fully polished as an ERP.

## Practical Guidance for Future Changes

- If adding a new operational entity, include `barberiaId` or derive it safely.
- If a workflow affects money, decide separately:
  - cash movement
  - customer or supplier current account movement
  - inventory movement
- If editing sales or purchases after creation, be careful with already confirmed stock or account side effects.
- Before changing turnos, confirm whether the desired action belongs in agenda state management or in the sales flow.

## TurnoGestor Evolution Documentation

The repository is evolving from BarberOS/Barberos.Fashion toward a configurable platform with TurnoGestor as the shared core and TurnoSalón and TurnoConsulta as commercial verticals.

For any change related to product evolution, areas, specialties, UI, mobile, shared components, branding or configurable records:

1. Read `docs/evolucion-turnogestor/00-README.md`.
2. Read the confirmed state and current checkpoint.
3. Read the applicable workstream.
4. Verify the current code before trusting historical documentation.
5. Follow `docs/evolucion-turnogestor/11-mantenimiento-documental-para-agentes.md`.
6. Update the workstream and checkpoint when the change is material.
7. Create or update an ADR when changing a durable product or architecture decision.

Non-negotiable documentation rules:

- Do not mark designed work as implemented.
- Do not present unpushed local changes as confirmed repository state.
- Do not finish a material task without recording validation, remaining work and the next step.
- Do not create a fork per vertical or specialty without an explicit accepted ADR.
- Preserve compatibility with `barberiaId` and legacy contracts until a planned migration is accepted.
- When UI work introduces a reusable pattern, update the design-system contract and reuse the shared implementation or explain the platform-specific exception.

## UI Policy — No Long, Wide Pages

For every TurnoGestor web or mobile screen, read and apply `docs/evolucion-turnogestor/12-politica-ui-no-paginas-chorizo.md`.

Before implementation, declare:

- the composition pattern: master-detail, cards, drawer, wizard, tabs or dedicated route;
- what remains visible initially;
- what stays behind progressive disclosure;
- how the screen behaves on mobile;
- how primary actions remain visible.

Non-negotiable UI rules:

- Do not stack list, detail, editing, SEO, FAQ, JSON-LD and long forms into one endless page.
- Do not allow horizontal overflow on `body` or the main layout.
- Keep Edit, Save, Cancel, Create and primary actions inside the viewport.
- Separate list, detail and editing.
- Keep SEO and advanced configuration out of primary lists and collapsed by default.
- Prefer compact master-detail on desktop and cards or compact lists on mobile.
- Split long forms into controlled sections; never open every advanced section by default.
- Validate desktop, 430 px and 390 px before closing responsive UI work.
- If a table does not fit, reduce columns or replace it on narrow screens; do not force it with a large fixed width.
- A successful build does not replace visual validation. Any body overflow or clipped action must be fixed before completion.
