# Plan WhatsApp ACCOUNT — reservas conversacionales por capas

**Estado:** siguiente slice recomendado
**Fecha:** 2026-06-29
**Prioridad:** alta
**Dependencia:** mantener intacta la capa transaccional ya implementada

## 1. Capa ya hecha

```text
ACCOUNT conectado
test send
eventos transaccionales
recordatorios
cancelaciones
reprogramaciones
portal seguro
no fallback
```

Esto ya existe y no debe reconstruirse.

Base consolidada:

- `WhatsAppChannel` con `ownerType PLATFORM/ACCOUNT`.
- inbound resuelto por `phone_number_id`.
- outbound channel-aware con guardrails.
- Embedded Signup owner.
- UI Owner -> Configuración -> WhatsApp.
- test send desde `ACCOUNT`.
- `appointment_confirmed` desde `ACCOUNT`.
- `appointment_reminder_24h` desde `ACCOUNT`.
- `appointment_cancelled` desde `ACCOUNT`.
- `appointment_rescheduled` desde `ACCOUNT`.
- portal seguro del cliente.
- no fallback a `PLATFORM`.

## 2. Capa nueva a construir

```text
inbound conversacional ACCOUNT
sesión de reserva
menú guiado
selección servicio/profesional/horario
creación de solicitud o turno
handoff humano
atribución LANDING_WHATSAPP / CTWA_AD
```

## 3. Prompt corregido para Copilot

```text
Relevar e implementar el siguiente slice: motor conversacional de reservas por WhatsApp ACCOUNT.

Contexto:
Ya existe una arquitectura dual WhatsApp:
- PLATFORM: BarberOS institucional.
- ACCOUNT: WhatsApp propio del salón/owner.

Ya existe base implementada:
- WhatsAppChannel con ownerType PLATFORM/ACCOUNT.
- Routing inbound por phone_number_id.
- Outbound channel-aware con guardrails.
- Embedded Signup owner.
- UI Owner -> Configuración -> WhatsApp.
- Test send desde ACCOUNT.
- appointment_confirmed desde ACCOUNT.
- appointment_reminder_24h desde ACCOUNT.
- appointment_cancelled desde ACCOUNT.
- appointment_rescheduled desde ACCOUNT.
- Portal seguro del cliente.
- No fallback a PLATFORM.

Regla crítica:
No reconstruir Embedded Signup ni eventos transaccionales ya implementados.
No usar PLATFORM para clientes finales.
No duplicar PublicBookingRequest, Turno ni portal seguro.

Objetivo del nuevo slice:
Cuando un cliente final escriba al WhatsApp ACCOUNT del salón, BarberOS debe iniciar o continuar una sesión conversacional guiada para reservar turno.

Antes de editar:
1. Mostrar git status y diff.
2. Relevar:
   - WhatsAppChannel
   - conversation-engine.service.ts
   - appointment-whatsapp-notifications.service.ts
   - public-booking.ts
   - public-booking-access.ts
   - turnos.ts
   - landing/public booking modules
   - notifications service
   - PublicLandingPage
   - PublicLandingSettings
   - OwnerWhatsAppSettings
3. Confirmar si los modelos existentes alcanzan o si hace falta migración mínima.

Funcionalidad esperada fase 1:
- Si entra mensaje por PLATFORM, mantener bot institucional actual.
- Si entra mensaje por ACCOUNT, no usar bot institucional.
- Resolver accountId/barberiaId desde WhatsAppChannel.
- Crear o continuar sesión de reserva.
- Dedupe por messageId Meta.
- Responder menú inicial:
  1. Reservar turno
  2. Ver o gestionar mi turno
  3. Hablar con una persona
- Soportar comandos:
  - reservar
  - turno
  - humano
  - ayuda
  - cancelar
- Si el cliente pide humano:
  - marcar sesión HANDED_TO_HUMAN
  - notificar internamente al salón
  - dejar de automatizar esa sesión.

Funcionalidad esperada fase 2:
- Elegir sucursal si hay más de una.
- Elegir servicio público/reservable.
- Elegir profesional o “cualquier profesional disponible”.
- Mostrar próximos horarios disponibles reutilizando disponibilidad pública.
- Confirmar resumen.

Funcionalidad esperada fase 3:
- Crear PublicBookingRequest PENDING desde WhatsApp.
- Asociar sesión WhatsApp con la request.
- Crear/reutilizar cliente por teléfono.
- Emitir notificación interna APPOINTMENT_REQUEST_CREATED o equivalente.
- Enviar mensaje de confirmación de solicitud recibida desde ACCOUNT.
- Incluir link seguro si corresponde.

No hacer todavía:
- no crear anuncios CTWA;
- no usar IA generativa;
- no implementar inbox completa;
- no tocar pagos/caja/ventas;
- no crear templates avanzados por owner;
- no enviar desde PLATFORM;
- no crear turno automático hasta que el flujo de solicitud esté estable.

Estados sugeridos de sesión:
STARTED
ASKING_BRANCH
ASKING_SERVICE
ASKING_PROFESSIONAL
ASKING_SLOT
ASKING_CUSTOMER_NAME
ASKING_CONFIRMATION
REQUEST_CREATED
BOOKING_CREATED
HANDED_TO_HUMAN
CANCELLED
EXPIRED

Modelo sugerido si hace falta:
WhatsAppBookingSession:
- accountId
- barberiaId
- sucursalId
- whatsappChannelId
- customerWaId
- customerPhone
- customerName
- source
- sourceCode
- referralMetadataJson
- state
- status
- selectedSucursalId
- selectedServiceId
- selectedProfessionalId
- selectedSlotStart
- selectedSlotEnd
- createdPublicBookingRequestId
- createdTurnoId
- lastInboundAt
- lastOutboundAt
- expiresAt
- metadataJson

Fuentes:
LANDING_WHATSAPP
CTWA_AD
ORGANIC_WHATSAPP
UNKNOWN

Criterios de aceptación:
- Inbound ACCOUNT inicia sesión y responde menú.
- Inbound PLATFORM no entra al flujo de reservas.
- Handoff humano corta automatización.
- No hay fallback a PLATFORM.
- Se valida tenant/barberia en todo momento.
- No se crean solicitudes duplicadas por retry webhook.
- Los datos del cliente se guardan/reutilizan por teléfono.
- Las notificaciones internas del salón se mantienen.
- Los tests existentes de appointment_confirmed/reminder/cancelled/rescheduled siguen verdes.

Validaciones:
- test focal communications.whatsapp
- test focal communications.whatsapp-owner
- tests public booking si se toca solicitud pública
- build API
- tests web si se toca landing/configuración
- build web
```

## 4. Conclusión de relevamiento

La conclusión correcta no es “falta WhatsApp”.

La conclusión correcta es:

```text
ya desarrollamos el canal ACCOUNT y toda la capa transaccional;
ahora falta que el inbound ACCOUNT se convierta en una reserva guiada.
```

Producto objetivo:

```text
WhatsApp como canal ordenado de reservas,
no sólo como canal de avisos.
```

## 5. Alcance recomendado por capas

### Capa 1

- distinguir inbound `PLATFORM` vs `ACCOUNT`;
- iniciar sesión de reserva sólo en `ACCOUNT`;
- menú inicial y comandos base;
- handoff humano;
- dedupe por `messageId`.

### Capa 2

- selección de sucursal;
- selección de servicio;
- selección de profesional;
- sugerencia de horarios desde disponibilidad pública;
- resumen y confirmación.

### Capa 3

- creación de `PublicBookingRequest`;
- asociación con la sesión conversacional;
- vinculación o creación de cliente por teléfono;
- notificación interna;
- confirmación por WhatsApp `ACCOUNT`.

## 6. Restricciones duras

- no usar `PLATFORM` para clientes finales;
- no reescribir Embedded Signup;
- no duplicar portal seguro ni lógica de disponibilidad;
- no tocar pagos, caja, ventas ni campañas avanzadas;
- no convertir esto en inbox humana completa;
- no crear turno automático antes de estabilizar la request pública.