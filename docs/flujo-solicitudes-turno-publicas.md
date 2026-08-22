# Flujo de solicitudes públicas de turno

> **HISTÓRICO — REEMPLAZADO.** Este documento describe `PublicBookingRequest` como entidad vigente. Fue eliminada en `main` (`1e77476` y `19524be`, 2026-08-03): la reserva pública crea directamente un `Turno` con `source: PUBLIC_LANDING`. Estado vigente en [docs/evolucion-turnogestor/02-estado-actual-confirmado.md](evolucion-turnogestor/02-estado-actual-confirmado.md).

## Objetivo

Documentar el flujo operativo actual de solicitudes públicas de turno generado desde la landing pública, incluyendo:

- creación de la solicitud desde el canal público
- gestión interna desde el panel
- reenvío por email con `Reply-To` del salón
- portal seguro para acciones del cliente sin login
- aprobación, rechazo y registro de auditoría
- notificaciones internas asociadas

Este documento describe el comportamiento implementado hoy. No intenta definir una versión futura ni una propuesta funcional alternativa.

## Alcance

Aplica al flujo de solicitudes públicas cuando la landing usa:

- `bookingMode = CALENDAR_REQUEST`

No aplica como flujo principal a:

- `bookingMode = WHATSAPP`, porque no crea solicitud operativa automática
- `bookingMode = CALENDAR_AUTO`, porque crea reservas confirmadas desde un `hold` y no una solicitud pendiente para aprobación manual

## Resumen ejecutivo

El flujo queda así:

1. El cliente entra a la landing pública.
2. Elige Sucursal, servicio, profesional y horario propuesto.
3. El backend valida la disponibilidad pública y crea una `PublicBookingRequest`.
4. El sistema emite notificaciones in-app para usuarios con permiso operativo sobre turnos.
5. Un Owner, Admin o Barbero autorizado gestiona la solicitud desde `Solicitudes públicas`.
6. Puede editarla, reenviar WhatsApp, reenviar email, aprobarla o rechazarla.
7. Si reenvía email, el mensaje sale desde la casilla transaccional y usa `Reply-To` del salón si la landing tiene `publicEmail`.
8. Ese email incluye un enlace seguro al portal del cliente.
9. Desde el portal el cliente puede confirmar, pedir cambio o cancelar sin iniciar sesión.
10. Esas acciones generan notificaciones internas y auditoría técnica.
11. Si operación aprueba la solicitud, se crea el `Turno` y la solicitud guarda la referencia `approvedTurnoId`.

## Componentes involucrados

### Backend

- `apps/api/src/modules/public.ts`
- `apps/api/src/modules/landing.ts`
- `apps/api/src/services/public-booking.ts`
- `apps/api/src/services/public-booking-access.ts`
- `apps/api/src/services/notifications.ts`
- `apps/api/src/lib/public-rate-limit.ts`
- `apps/api/src/lib/mail.ts`
- `apps/api/src/services/smtp-config.service.ts`
- `apps/api/prisma/schema.prisma`

### Frontend

- `apps/web/src/pages/PublicLandingPage.tsx`
- `apps/web/src/pages/PublicBookingRequestsPage.tsx`
- `apps/web/src/pages/PublicBookingCustomerPortalPage.tsx`
- `apps/web/src/App.tsx`

## Modelos y persistencia

### PublicBookingRequest

Sigue siendo la entidad principal del flujo.

Campos relevantes del flujo actual:

- `status`
- `requestedStartsAt`
- `requestedEndsAt`
- `approvedAt`
- `approvedByUserId`
- `approvedTurnoId`
- `rejectedAt`
- `rejectionReason`
- `customerConfirmedAt`
- `customerCancelledAt`
- `customerChangeRequestedAt`
- `customerChangeRequestMessage`
- `customerChangeRequestedDatePreference`
- `customerChangeRequestedTimePreference`
- `publicLastEmailSentAt`

### PublicBookingAccessToken

Es la persistencia nueva para el portal seguro del cliente.

Reglas principales:

- guarda `tokenHash`, no el token plano
- pertenece a una `barberiaId`
- pertenece a una `publicBookingRequestId`
- hoy usa el propósito `CUSTOMER_PORTAL`
- permite expiración y revocación
- registra `lastUsedAt`

### Turno

Cuando una solicitud pública se aprueba, el `Turno` creado queda vinculado hacia atrás mediante:

- `PublicBookingRequest.approvedTurnoId`

Eso permite mostrar en el portal del cliente el turno ya aprobado y evita perder la referencia entre solicitud pública y agenda operativa.

## Flujo detallado

### 1. Creación pública de la solicitud

Ruta principal:

- `POST /api/public/landing/by-slug/:slug/booking-requests`

Comportamiento:

- valida que la landing exista y esté publicada
- valida que la cuenta tenga la feature `PUBLIC_BOOKING`
- valida la Sucursal efectiva según configuración pública
- valida servicio, profesional y horario propuesto
- crea o reutiliza el cliente interno cuando corresponde
- crea la `PublicBookingRequest` con estado `PENDING`
- emite notificaciones in-app para perfiles con permiso `appointments`

Resultado operativo:

- la solicitud queda visible en la bandeja interna `Solicitudes públicas`
- todavía no se crea `Turno`
- todavía no se toca caja, ventas ni cobros

### 2. Bandeja interna de solicitudes

Rutas operativas:

- `GET /api/public-booking-requests`
- `GET /api/public-booking-requests/:id`
- `PATCH /api/public-booking-requests/:id`
- `POST /api/public-booking-requests/:id/notify`
- `POST /api/public-booking-requests/:id/approve`
- `POST /api/public-booking-requests/:id/reject`

Pantalla principal:

- `apps/web/src/pages/PublicBookingRequestsPage.tsx`

Capacidades:

- ver listado filtrable por estado y fecha
- abrir detalle de una solicitud
- editar datos del cliente y del horario mientras siga pendiente
- reenviar WhatsApp
- reenviar email
- aprobar y crear turno
- rechazar

### 3. Reenvío por email

El reenvío email lo resuelve:

- `POST /api/public-booking-requests/:id/notify` con `channel = email`

Reglas de envío:

- `From`: casilla transaccional fija del sistema
- `Reply-To`: email público del salón configurado en `LandingConfig.publicEmail`, si existe
- si no existe `LandingConfig.publicEmail`, el email se envía sin `Reply-To` específico del salón

Esto evita enviar desde una casilla operativa no confiable pero permite que la respuesta del cliente llegue al salón cuando ese dato está configurado.

### 4. Contenido del email reenviado

El mensaje incluye:

- nombre de la barbería o cuenta
- nombre del cliente
- Sucursal
- servicio
- profesional o texto `A confirmar`
- fecha y horario propuestos
- indicación de respuesta por email
- enlace seguro al portal del cliente

Además:

- se actualiza `publicLastEmailSentAt` cuando el envío resulta exitoso
- se registra auditoría técnica del reenvío

### 5. Portal seguro del cliente

Ruta pública web:

- `/booking/:token`

Rutas públicas API:

- `GET /api/public/booking-access/:token`
- `POST /api/public/booking-access/:token/confirm`
- `POST /api/public/booking-access/:token/request-change`
- `POST /api/public/booking-access/:token/cancel`

Objetivo del portal:

- permitir acciones limitadas al cliente sin login
- no exponer navegación interna
- no exigir cuenta ni autenticación tradicional

Datos visibles al cliente:

- estado actual de la solicitud
- resumen del cliente
- Sucursal
- servicio
- profesional, si ya está asignado
- horario solicitado
- turno aprobado, si ya existe
- acciones ya registradas por el cliente
- canales de contacto público del salón

### 6. Seguridad del portal

El portal no usa acceso directo por ID de solicitud.

Usa un token con estas propiedades:

- se emite de forma aleatoria
- se persiste hasheado
- puede ser revocado
- puede expirar
- registra último uso
- responde `404` cuando el acceso no está disponible

También aplica rate limiting propio para:

- lectura del portal
- confirmación
- pedido de cambio
- cancelación

### 7. Acciones del cliente desde el portal

#### Confirmar

Ruta:

- `POST /api/public/booking-access/:token/confirm`

Efecto:

- completa `customerConfirmedAt`
- genera notificación interna `APPOINTMENT_REQUEST_UPDATED`
- registra auditoría técnica

No crea ventas, no cobra y no modifica caja.

#### Pedir cambio

Ruta:

- `POST /api/public/booking-access/:token/request-change`

Efecto:

- completa `customerChangeRequestedAt`
- guarda mensaje del cliente
- puede guardar preferencia de fecha y hora
- genera notificación interna
- registra auditoría técnica

No mueve el turno automáticamente.

#### Cancelar

Ruta:

- `POST /api/public/booking-access/:token/cancel`

Efecto según estado:

- si la solicitud sigue `PENDING`, pasa a `CANCELLED`
- si la solicitud ya está `APPROVED`, no cancela destructivamente el turno; registra intención de cancelación del cliente y notifica a operación para resolución manual

Esto es deliberado: evita que una acción pública sin login genere bajas directas sobre agenda, caja o ventas ya asociadas.

## Aprobación interna de la solicitud

Ruta:

- `POST /api/public-booking-requests/:id/approve`

Condiciones mínimas:

- la solicitud debe seguir `PENDING`
- debe tener `barberId`
- debe tener `customerId`

Al aprobar:

- se valida conflicto contra la agenda interna
- se respeta `appointmentOverlapPolicy`
- se crea el `Turno`
- opcionalmente se crea una venta borrador si la configuración pública lo pide
- la solicitud pasa a `APPROVED`
- se completa `approvedAt`
- se completa `approvedByUserId`
- se completa `approvedTurnoId`
- se registra auditoría técnica

### Política de conflictos al aprobar

La aprobación usa la misma política operativa de agenda:

- `BLOCK`: no aprueba si hay conflicto
- `WARN`: devuelve conflicto y permite `forceOverlap=true`
- `ALLOW`: aprueba directo

Para el detalle completo de esa matriz, ver:

- `docs/solapamiento-turnos.md`

## Rechazo interno

Ruta:

- `POST /api/public-booking-requests/:id/reject`

Efecto:

- cambia la solicitud a `REJECTED`
- guarda `rejectedAt`
- guarda `rejectionReason` si existe

No crea turno y no abre flujo comercial.

## Notificaciones internas

Tipos usados en este flujo:

- `APPOINTMENT_REQUEST_CREATED`
- `APPOINTMENT_REQUEST_UPDATED`

Eventos principales:

- creación de solicitud pública
- confirmación del cliente desde el portal
- pedido de cambio desde el portal
- cancelación o pedido de cancelación desde el portal

Área funcional:

- `APPOINTMENT_REQUESTS`

Referencia general:

- `docs/notificaciones-in-app.md`

## Auditoría técnica

El flujo deja trazabilidad en `TechnicalAuditLog` para eventos como:

- preparación de WhatsApp
- reenvío email exitoso o fallido
- aprobación y creación de turno
- confirmación del cliente
- pedido de cambio del cliente
- cancelación del cliente

La auditoría no reemplaza la lógica operativa, pero permite soporte, investigación y debugging sin depender sólo del estado actual de la solicitud.

## Restricciones explícitas del flujo

Este flujo no debe:

- requerir login del cliente
- permitir pago público desde este portal
- tocar caja en acciones del cliente
- modificar cobros o ventas directamente desde el portal
- reconfigurar provider selection, Rebill o Mercado Pago
- cancelar destructivamente un turno aprobado desde una acción pública sin intervención operativa

## Dependencias de configuración

Para que el flujo quede operativo de punta a punta, conviene verificar:

### Landing pública

- `enabled = true`
- `bookingEnabled = true`
- `bookingMode = CALENDAR_REQUEST`
- `publicEmail` configurado si se quiere `Reply-To` del salón

### SMTP

- configuración SMTP operativa para el envío transaccional

### Agenda pública

- Sucursales públicas visibles
- profesionales habilitados para reservas públicas
- servicios visibles y reservables
- disponibilidad pública configurada cuando aplique

## Validación manual sugerida

Checklist mínima:

1. Crear una solicitud desde la landing pública.
2. Verificar que aparece en `Solicitudes públicas`.
3. Reenviar email y confirmar que el mensaje incluye el enlace seguro.
4. Confirmar que la respuesta del panel informa si el `Reply-To` del salón quedó activo.
5. Abrir el portal del cliente desde el link recibido.
6. Ejecutar confirmar, pedir cambio y cancelar en escenarios controlados.
7. Verificar notificaciones internas y auditoría técnica.
8. Aprobar una solicitud y confirmar que `approvedTurnoId` queda persistido.

## Archivos de referencia rápida

- `apps/api/src/modules/public.ts`
- `apps/api/src/modules/landing.ts`
- `apps/api/src/services/public-booking.ts`
- `apps/api/src/services/public-booking-access.ts`
- `apps/api/src/services/notifications.ts`
- `apps/api/src/lib/public-rate-limit.ts`
- `apps/api/prisma/schema.prisma`
- `apps/web/src/pages/PublicBookingRequestsPage.tsx`
- `apps/web/src/pages/PublicBookingCustomerPortalPage.tsx`
- `apps/web/src/App.tsx`