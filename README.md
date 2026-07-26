# Barbería Manager SaaS

Aplicación SaaS multi barbería en monorepo con frontend React y backend Fastify, usando PostgreSQL como única base persistente.

La identidad comercial vigente ya está confirmada:

- `TurnoGestor.com` es el dominio madre y la base de la app SaaS.
- `TurnoSalon.com` es la vertical comercial para salón, peluquería, barbería, estética y belleza.
- `TurnoConsulta.com` es la vertical comercial para consultas profesionales, salud, rehabilitación y servicios con agenda consultiva.
- `Barberos.Fashion` queda como dominio legado, entrada histórica y redirect o vertical secundaria.

La evolución estratégica y documental de estas marcas se mantiene en `docs/evolucion-turnogestor/`.

## Terminología

- `Owner`: titular de la cuenta o suscripción.
- `Barbero`: usuario operativo asociado a un profesional.
- `Administrator`: operador global del SaaS, previsto para una etapa posterior.
- `Sucursal`: local físico de una cuenta.

Reglas de nomenclatura:

- No usar `Admin` para el titular de cuenta. Usar `Owner`.
- No usar `Super Admin` para el operador global del SaaS. Usar `Administrator`.
- Cuando el sistema se refiera al local físico, tender a usar `Sucursal`.
- Mantener compatibilidad técnica con `barberiaId`, rutas y contratos actuales hasta una migración planificada.

## Stack

- Frontend: React, TypeScript, Vite, Tailwind CSS, React Router, Recharts
- Backend: Node.js, TypeScript, Fastify, Prisma, Zod
- Base de datos: PostgreSQL
- Monorepo: npm workspaces

## Estructura

- `apps/web`: panel administrativo web
- `apps/landing`: landing comercial para promocionar el sistema
- `apps/api`: API REST multi-tenant
- `packages/shared`: contratos y validaciones compartidas

## Estado actual

Implementado en esta etapa:

- Monorepo base funcional
- API REST con autenticación JWT
- Contexto de sucursal activa
- Aislamiento multi-tenant por `barberiaId`
- CRUD de clientes, barberos, servicios, productos y proveedores
- Módulo de inventario con productos retail, consumo interno, herramientas y suministros
- Movimientos de inventario con trazabilidad completa por compra, venta y ajuste manual
- Compras a proveedores con estado borrador/confirmada/anulada
- Pagos a proveedores con integración a caja y cuenta corriente proveedor
- Gestión de turnos con agenda visual diaria por barbero
- Creación de turnos por click o selección de rango sobre grilla de 15 minutos
- Fotos de barberos con recorte optimizado y uploads locales para desarrollo
- Facturador de ventas con servicios, productos, borradores y cobros mixtos
- Apertura de facturador desde turno atendido en lugar de generar caja directa
- Ventas de productos con descuento de stock y servicios sin impacto en inventario
- Cobros de ventas y cuenta corriente cliente
- Movimientos de caja
- Caja diaria y mensual
- Reportes básicos de inventario, stock y ventas
- Frontend administrativo conectado a la API real
- Servicio de suscripciones por cuenta con estados persistidos, cambios de plan programados y acceso controlado por estado efectivo
- Integracion recurrente con Mercado Pago via `preapproval`, webhooks y auditoria tecnica/funcional
- Pantallas de pago pendiente, exito, falla, suspension y cancelacion integradas al flujo de acceso

Pendiente para próximas iteraciones:

- Seed de datos reales
- Exportación Excel segura
- Importación desde Excel
- Pantallas con edición avanzada y filtros más finos
- Roles y permisos más detallados
- Más métricas y reportes
- Múltiples sucursales activas por cuenta

## Documentacion clave

- `docs/servicio-suscripciones.md`: servicio de suscripciones, cambios de plan, webhooks, acceso y trazabilidad.
- `docs/payments-mercado-pago-testing.md`: sandbox, configuracion y pruebas locales de Mercado Pago.
- `docs/argentina-only-launch.md`: alcance comercial actual Argentina-only, defaults AR/ARS/Mercado Pago y checklist previo a produccion.
- `docs/superadmin-dashboard-estadisticas.md`: separacion Dashboard vs modulos operativos, menu Superadmin, metricas y endpoints analiticos.
- `docs/notificaciones-in-app.md`: arquitectura inicial de notificaciones in-app, polling, badge, toast y sonido.
- `docs/usuarios-prueba.md`: usuarios seed y cuentas de prueba para validaciones operativas.

## Requisitos previos

- Node.js 20+
- Docker y Docker Compose

## Variables de entorno

1. Copiar `.env.example` a `.env`
2. Ajustar valores si hace falta
3. Mantener `.env.example` como fuente de verdad y agregar allí primero cualquier variable nueva

El archivo `.env.example` está ordenado por secciones:

- core
- URLs y frontend
- flags operativas locales
- seeds y bootstrap seguro
- backups
- planes comerciales
- Mercado Pago
- email transaccional

Variables importantes:

- `DATABASE_URL`, `JWT_SECRET`, `PORT`, `APP_ENV`
- `WEB_ORIGIN`, `WEB_ORIGINS`, `VITE_API_URL`, `VITE_APP_ENV`, `VITE_META_PIXEL_ID`
- `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `DEMO_PASSWORD`, `DEV_PASSWORD`
- `BACKUP_*`
- `PLAN_*`
- `MERCADOPAGO_*`
- `SYSTEM_SECRET_ENCRYPTION_KEY`, `MP_STRICT_CREDENTIAL_VALIDATION`
- `SMTP_*`, `EMAIL_VERIFICATION_URL`

### Meta Pixel

- `VITE_META_PIXEL_ID` expone el Pixel browser-side para `apps/landing` y `apps/web`.
- Si queda vacío, no se carga el pixel ni se envían eventos.
- Esta fase sólo usa browser pixel y deja `event_id` listo para una deduplicación futura con Conversions API.
- No enviar datos sensibles o personales: email plano, teléfono, nombre completo, dirección, DNI o CUIT.

### Mercado Pago: DB cifrada y fallback

La configuracion operativa de Mercado Pago sigue esta prioridad:

- fuente principal: configuracion cifrada en DB administrada desde `Sistema > Mercado Pago`
- fallback operativo: variables `MERCADOPAGO_*` del entorno solo si todavia no existe una configuracion activa en DB

Comportamiento esperado:

- si existe configuracion activa en DB, la app usa siempre DB
- si no existe configuracion en DB y `.env` esta completo, la app sigue operando con fallback y la UI superadmin muestra una advertencia visible
- si no existe DB y `.env` esta incompleto o tiene placeholders, Mercado Pago queda no operativo hasta corregirlo

Para guardar secretos en DB se requiere `SYSTEM_SECRET_ENCRYPTION_KEY`.

Importacion desde `.env` a DB cifrada:

```bash
npm run mercadopago:import-env
```

Para reemplazar una configuracion DB existente explicitamente:

```bash
npm run mercadopago:import-env -- --replace-existing
```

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
npm run prisma:generate
npx prisma migrate status --schema apps/api/prisma/schema.prisma
npx prisma migrate deploy --schema apps/api/prisma/schema.prisma
```

En producción usar siempre `prisma migrate deploy`. `prisma:push` puede servir sólo para entornos locales de desarrollo cuando haga falta iterar rápido, pero no es la vía operativa para aplicar cambios versionados.

## Seeds seguros

El seed genérico está deshabilitado para evitar cargas accidentales de datos demo o de desarrollo:

```bash
npm run seed -w @barberos/api
```

Usar siempre scripts explícitos:

- `seed:superadmin`
- `seed:demo`
- `seed:dev`

### Superadmin

Script idempotente y no destructivo. Usa `upsert`, no crea datos demo y no borra datos.

Local:

```bash
ADMIN_EMAIL=admin@barberos.fashion \
ADMIN_PASSWORD='Cambiar1234!Segura' \
npm run seed:superadmin -w @barberos/api
```

Producción:

```bash
NODE_ENV=production \
ADMIN_EMAIL=admin@barberos.fashion \
ADMIN_PASSWORD='Cambiar1234!Segura' \
ALLOW_PRODUCTION_SUPERADMIN_SEED=true \
npm run seed:superadmin -w @barberos/api
```

Alias admitidos:

- email: `ADMIN_EMAIL` o `SUPERADMIN_EMAIL`
- password: `ADMIN_PASSWORD` o `SUPERADMIN_PASSWORD`

### Demo

Script idempotente para barberías demo con usuarios, servicios, productos, turnos, ventas, caja y stock. Todo queda trazado por `SeedBatch` y `SeedBatchEntity`.

Local:

```bash
DEMO_PASSWORD='DemoSegura123!Aa' \
npm run seed:demo -w @barberos/api
```

Recuperación local del dataset demo:

```bash
DEMO_PASSWORD='DemoSegura123!Aa' npm run seed:demo -w @barberos/api
```

Usar este comando cuando en desarrollo necesites reconstruir los usuarios, barberías y datos operativos demo después de una limpieza o una prueba destructiva.

Producción, solo excepcional:

```bash
NODE_ENV=production \
ALLOW_PRODUCTION_DEMO_SEED=true \
BACKUP_CONFIRMED=true \
DEMO_PASSWORD='DemoSegura123!Aa' \
npm run seed:demo -w @barberos/api
```

### Desarrollo

Script flexible para desarrollo local o staging controlado, bloqueado en producción y sin comandos destructivos.

```bash
DEV_PASSWORD='DevSegura123!Aa' \
npm run seed:dev -w @barberos/api
```

## Prohibiciones explícitas en producción

No ejecutar en producción sin un procedimiento controlado:

- `npx prisma migrate reset`
- `npx prisma db push --force-reset`
- `docker compose down -v`
- `DROP`, `TRUNCATE` o `DELETE` amplios sobre datos operativos
- `npm run seed` genérico sin saber qué ejecuta

## Ejecutar en desarrollo

En una terminal:

## Limpieza de corrida en testing
fuser -k 4000/tcp 5173/tcp 5174/tcp 5175/tcp

## Limpieza usuarios aleuns y test
 ./cleanup-test-users.sh

```bash
env -u NODE_OPTIONS npm run dev:api
```

En otra terminal:

```bash
env -u NODE_OPTIONS npm run dev:web
```

En otra terminal, si quieres levantar la landing comercial:

```bash
env -u NODE_OPTIONS npm run dev:landing
```

O en una sola:

```bash
npm run dev:all
```

- API: `http://localhost:4000`
- Frontend: `http://localhost:5174`
- Landing: `http://localhost:5175`

## Landing comercial

La landing comercial vive en `apps/landing` como una app Vite + React + TypeScript + Tailwind independiente dentro del monorepo.

Comandos:

```bash
npm run dev:landing
npm run build:landing
npm run preview:landing
```

URLs locales:

- Landing: `http://localhost:5175`
- Sistema: `http://localhost:5174`

La landing esta orientada a duenos y gerentes de barberias, con copy comercial, planes, testimonios de ejemplo, formulario de contacto local y botones para compartir en redes.

## Agenda visual y fotos

- La agenda diaria muestra una columna fija de horarios y una columna por barbero.
- Cada celda usa bloques de 15 minutos entre `08:00` y `20:00`.
- Los turnos se crean haciendo click en una celda vacía o arrastrando un rango en la grilla.
- Cada barbero puede tener foto de perfil con recorte circular tipo avatar.
- En desarrollo, las imágenes se guardan en `apps/api/uploads/` y se sirven desde `/uploads/...`.
- La carpeta de uploads está ignorada por git.

## Inventario y compras

- `Productos` dejó de ser solo un catálogo y ahora funciona como maestro de inventario.
- Cada producto puede clasificarse como `RETAIL`, `CONSUMO_INTERNO`, `HERRAMIENTA_EQUIPO` o `SUMINISTRO`.
- Los productos tienen proveedor principal opcional, unidad de medida, precio de compra, precio de venta, stock mínimo y control de stock.
- El stock no se edita libremente: se mueve por compras, ventas o ajustes manuales desde inventario.
- `Compras` permite cargar borradores, confirmar compras y registrar pagos parciales o totales a proveedores.
- Al confirmar una compra, el sistema aumenta stock, registra movimientos de inventario y actualiza cuenta corriente proveedor.
- `Proveedores` muestra historial comercial, pagos y saldo actual de cuenta corriente.

## Ventas, cobros y caja

- `Ventas` funciona como facturador para servicios y productos en una misma operación.
- Los servicios agregados a una venta no descuentan stock.
- Los productos agregados a una venta sí descuentan stock al momento de cobrar.
- Las ventas pueden quedar en `BORRADOR`, `CONFIRMADA`, `COBRADA`, `COBRADA_PARCIAL` o `ANULADA`.
- El cobro admite varios medios de pago y permite dejar saldo pendiente en cuenta corriente cliente.
- Los medios `EFECTIVO`, `POSTNET`, `TARJETA_DEBITO`, `TARJETA_CREDITO`, `TRANSFERENCIA` y `MERCADO_PAGO` pueden generar movimientos de caja.
- El medio `CUENTA_CORRIENTE` no genera caja inmediata y deja deuda asociada al cliente.

## Flujo desde turnos

- Desde la agenda, un turno atendido puede abrir el facturador en `Ventas`.
- El facturador se precarga con cliente, barbero, servicio, precio sugerido y referencia al turno.
- A partir de ahí se pueden agregar productos retail y servicios adicionales antes de confirmar o cobrar.
- Cuando la venta se cobra por completo, el turno queda marcado como cobrado.

## Flujo básico de uso

1. Registrar un usuario en `/registro`
2. Iniciar sesión en `/login`
3. Crear una sucursal desde `Configuración`
4. Seleccionar la sucursal activa en la barra superior
5. Cargar clientes, barberos, servicios, proveedores y productos
6. Cargar foto opcional a cada barbero
7. Crear productos de inventario y definir stock mínimo
8. Registrar compras a proveedores para aumentar stock
9. Crear turnos desde la agenda visual
10. Marcar turnos como atendidos
11. Abrir el facturador desde el turno o registrar una venta manual
12. Cobrar la venta y generar caja si corresponde
13. Consultar cuenta corriente de clientes y proveedores
14. Consultar dashboard, caja diaria, caja mensual y reportes

## Flujos principales

### Compra de inventario

1. Crear o seleccionar proveedor en `Proveedores`.
2. Dar de alta productos en `Inventario`.
3. Ir a `Compras` y cargar productos, cantidades y costo unitario.
4. Guardar como borrador o confirmar directamente.
5. Al confirmar, el sistema incrementa stock y registra movimientos de inventario.
6. Si la compra queda pendiente, se refleja en la cuenta corriente del proveedor.
7. Los pagos posteriores pueden generar egresos de caja y bajar la deuda del proveedor.

### Venta manual o desde turno

1. Ir a `Ventas` o abrir el facturador desde un turno atendido.
2. Confirmar cliente, barbero y fecha.
3. Agregar servicios y productos retail.
4. Guardar la venta como borrador o confirmarla.
5. Registrar uno o varios cobros.
6. Al cobrar productos, el sistema descuenta stock.
7. Si queda saldo pendiente, se registra en la cuenta corriente del cliente.

### Ajuste manual de stock

1. Abrir `Inventario`.
2. Seleccionar un producto existente.
3. Registrar ajuste positivo o negativo con observación obligatoria.
4. El sistema guarda trazabilidad con stock anterior y stock nuevo.

## Build de producción

```bash
npm run build
```

Tambien puedes compilar solo la landing:

```bash
npm run build:landing
```

## Mercado Pago sandbox

El flujo actual usa Checkout Pro con preferencia creada en backend. La credencial privada siempre vive en `.env`, nunca en frontend.

Configuracion minima local:

```env
MERCADOPAGO_ENV=sandbox
MERCADOPAGO_ACCESS_TOKEN=APP_USR-... o TEST-...
MERCADOPAGO_PUBLIC_KEY=APP_USR-... o TEST-...
MERCADOPAGO_SELLER_USER_ID=TU_USER_ID_VENDEDOR_TEST
MERCADOPAGO_SUCCESS_URL=http://localhost:5174/payment/success
MERCADOPAGO_PENDING_URL=http://localhost:5174/payment/pending
MERCADOPAGO_FAILURE_URL=http://localhost:5174/payment/failure
MERCADOPAGO_WEBHOOK_URL=https://TU-URL-PUBLICA/api/payments/mercado-pago/webhook
```

Chequeo rapido de la credencial configurada:

```bash
npm run mercadopago:whoami
```

El resultado debe mostrar `matchesConfiguredSeller: true`. Si devuelve `false`, la preferencia se esta creando con otra cuenta y el checkout sandbox puede rechazar el pago por mezclar comprador y vendedor.

Nota: cuando la app pertenece a una cuenta TEST creada en Developers, Mercado Pago puede mostrar credenciales con prefijo `APP_USR`. Siguen siendo válidas para sandbox siempre que el owner coincida con `MERCADOPAGO_SELLER_USER_ID`.

Para webhook local, exponer la API con `ngrok` u otra URL publica y apuntar `MERCADOPAGO_WEBHOOK_URL` a `/api/payments/mercado-pago/webhook`.

La guia operativa completa esta en `docs/payments-mercado-pago-testing.md`.

## Notas técnicas

- El frontend consume la API real vía `axios`
- La autenticación usa JWT
- El backend valida la barbería activa contra las barberías permitidas del usuario
- Las consultas operativas filtran por `barberiaId`
- Las compras, ventas, cobros, pagos, movimientos de inventario y cuentas corrientes respetan aislamiento por `barberiaId`
- El facturador desde turno usa el endpoint `POST /api/ventas/desde-turno/:turnoId`
- Los ajustes manuales de stock usan `POST /api/inventario/ajustes`
- Las fotos de barberos se publican con storage local simple para desarrollo
- No hay datos demo obligatorios en esta etapa
- Se eliminó temporalmente `xlsx` para evitar vulnerabilidades reportadas por `npm audit`. La exportación Excel se reimplementará más adelante con una alternativa segura.
