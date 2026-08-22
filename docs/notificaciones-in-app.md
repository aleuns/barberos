# Notificaciones in-app

> **HISTÓRICO — PARCIALMENTE REEMPLAZADO.** Documenta la versión inicial sobre `PublicBookingRequest`, entidad eliminada en `main` (`1e77476`, 2026-08-03). Las notificaciones de reserva pública ahora operan sobre `Turno`. Estado vigente en [docs/evolucion-turnogestor/02-estado-actual-confirmado.md](evolucion-turnogestor/02-estado-actual-confirmado.md).

## Objetivo

Documentar la primera implementación transversal de notificaciones in-app en Barber Manager, iniciada con solicitudes públicas de turno que requieren intervención operativa.

## Alcance de esta primera versión

Incluye:

- persistencia de notificaciones in-app por usuario
- badge de no leídas en `Solicitudes`
- polling liviano desde web
- toast visual dentro de la app
- chime corto generado con Web Audio API
- marcado manual o implícito como leída al intervenir la entidad

No incluye todavía:

- Web Push
- WebSocket
- SSE
- envío real por email, SMS o WhatsApp desde este módulo

## Modelo conceptual

El flujo base queda diseñado así:

`Domain event -> AppNotification persistida -> badge / toast / sonido / navegación -> usuario interviene o marca como leída`

En esta etapa el primer evento implementado es:

- `APPOINTMENT_REQUEST_CREATED`

## Contratos compartidos

Los contratos y enums viven en:

- `packages/shared/src/notifications.ts`

Allí se definen:

- tipos de notificación
- severidad
- estado
- canal primario
- DTO de notificación
- DTO de conteo no leído

La idea es reutilizar este módulo luego para pagos, sistema, email, WhatsApp y web push sin romper contratos públicos.

## Persistencia backend

La persistencia usa el modelo Prisma:

- `AppNotification`

Campos relevantes:

- `barberiaId`: frontera operativa real de tenancy
- `cuentaId`: preparado para cruces comerciales futuros
- `userId`: destinatario final de la notificación
- `type`
- `severity`
- `status`
- `primaryChannel`
- `area`
- `targetUrl`
- `entityType`
- `entityId`
- `metadata`

En esta versión se genera una fila por usuario de la barbería con permiso `appointments`.

## Emisión actual

La emisión inicial ocurre cuando se crea una `PublicBookingRequest` desde la landing pública.

Implementación relevante:

- `apps/api/src/services/public-booking.ts`
- `apps/api/src/services/notifications.ts`

La solicitud y las notificaciones se crean dentro de la misma transacción para evitar inconsistencias.

## Endpoints backend

Endpoints operativos actuales:

- `GET /api/notifications/unread-count`
- `GET /api/notifications`
- `POST /api/notifications/:id/read`
- `POST /api/notifications/read-entity`

Uso principal:

- `unread-count`: badge y resumen por área
- `notifications`: últimas no leídas para toast o centro de notificaciones futuro
- `read`: marcar una notificación puntual
- `read-entity`: marcar como leídas las notificaciones asociadas a una entidad, por ejemplo una solicitud pública abierta en detalle

## UI web

La capa web vive en:

- `apps/web/src/lib/notifications.tsx`

Responsabilidades:

- polling cada 30 segundos
- primer fetch silencioso sin sonido ni toast
- detección de nuevas no leídas posteriores al bootstrap
- render de toast visual
- reproducción de chime si el navegador ya recibió interacción del usuario

Integración actual:

- `apps/web/src/main.tsx`: `NotificationsProvider`
- `apps/web/src/layouts/AppSidebar.tsx`: badge rojo en `Solicitudes`
- `apps/web/src/pages/PublicBookingRequestsPage.tsx`: apertura por `requestId` y marcado como leída por entidad

## Sonido

La implementación actual:

- no usa archivos de audio externos
- no usa audio de terceros
- genera un chime corto con osciladores Web Audio API
- respeta políticas de autoplay

Reglas activas:

- no sonar hasta que el usuario interactúe con la página
- no sonar para notificaciones ya existentes al cargar la app
- sólo sonar para nuevas detectadas después del primer fetch

La bandera inicial está en código y puede evolucionar luego a configuración por usuario o preferencia global.

## Validación local

Si aparece un error del tipo `The table public.AppNotification does not exist`, sincronizar la base usada por el backend:

```bash
cd apps/api
npx prisma db push --accept-data-loss
```

Luego regenerar y recompilar si hace falta:

```bash
npm run prisma:generate
./node_modules/.bin/tsc -p apps/api/tsconfig.json --pretty false
./node_modules/.bin/tsc -p apps/web/tsconfig.json --pretty false
```

## Próximos pasos naturales

- centro de notificaciones visible en header o lateral
- preferencias por usuario para sonido y categorías
- eventos para `APPOINTMENT_REQUEST_UPDATED`, pagos y alertas de sistema
- migración de polling a SSE o WebSocket sin romper DTOs actuales