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
handoff humano
source/sourceCode mínimos
persistencia pasiva de referral metadata si Meta la envía
CTA Reservar por WhatsApp
link wa.me con código de origen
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
- Configuración Owner para activar/desactivar asistente WhatsApp.
- CTA `Reservar por WhatsApp` en landing pública.
- Link `wa.me` armado con código de origen.
- Persistir o propagar `source` y `sourceCode` mínimos para distinguir:
  - `LANDING_WHATSAPP`
  - `CTWA_AD`
  - `ORGANIC_WHATSAPP`
- Si Meta envía referral metadata de `CTWA_AD`, persistirla sin procesarla todavía.

Funcionalidad esperada fase 2:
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

Fuera de este MVP inicial:
- selección guiada de sucursal, servicio y profesional;
- horarios disponibles;
- creación de `PublicBookingRequest`;
- creación automática de `Turno`;
- confirmaciones avanzadas de solicitud desde la conversación.

No hacer todavía:
- no crear anuncios CTWA;
- no crear anuncios ni integrar Marketing API;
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
- Owner puede activar el asistente WhatsApp.
- Landing pública muestra CTA `Reservar por WhatsApp`.
- El CTA abre `wa.me` con código de origen.
- Inbound ACCOUNT inicia sesión y responde menú.
- Inbound PLATFORM no entra al flujo de reservas.
- Handoff humano corta automatización.
- No hay fallback a PLATFORM.
- Se valida tenant/barberia en todo momento.
- No se crean sesiones duplicadas por retry webhook.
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

- configuración Owner para activar asistente WhatsApp;
- CTA `Reservar por WhatsApp` en landing;
- link `wa.me` con código de origen.

### Capa 2

- distinguir inbound `PLATFORM` vs `ACCOUNT`;
- iniciar sesión de reserva sólo en `ACCOUNT`;
- menú inicial y comandos base;
- handoff humano;
- dedupe por `messageId`.

### Capa 3A

- elegir sucursal;
- elegir servicio;
- elegir profesional;
- opción `cualquier profesional disponible`;
- guardar selección en `WhatsAppBookingSession`;
- no crear `PublicBookingRequest` todavía.

### Capa 3B

- consultar disponibilidad real;
- respetar solapamientos;
- mostrar próximos slots;
- guardar `selectedSlotStart` y `selectedSlotEnd`;
- no crear `Turno` todavía.

### Capa 3C

- confirmar resumen;
- crear `PublicBookingRequest` `PENDING`;
- vincular cliente por teléfono;
- asociar la sesión conversacional;
- emitir notificación interna;
- responder por WhatsApp `ACCOUNT`.

### Capa 3D

- sólo más adelante;
- sólo si el salón lo configura;
- respetando `appointmentOverlapPolicy`;
- sin conflictos bloqueantes.

## 6. Restricciones duras

- no usar `PLATFORM` para clientes finales;
- no reescribir Embedded Signup;
- no duplicar portal seguro ni lógica de disponibilidad;
- no tocar pagos, caja, ventas ni campañas avanzadas;
- no procesar todavía campañas o atribución avanzada de marketing;
- no convertir esto en inbox humana completa;
- no crear turno automático antes de estabilizar la request pública.