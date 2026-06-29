# Plan WhatsApp ACCOUNT — reservas conversacionales por capas

**Estado:** 3C, 3C.1, 3C.2 y 3D cerradas en MVP conservador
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

Implementada y validada.

- después de seleccionar sucursal, servicio, profesional y horario, el asistente muestra resumen;
- en `ASKING_CONFIRMATION`, si el cliente confirma, crea `PublicBookingRequest`;
- la solicitud nace directamente en estado `PENDING`;
- no se usa `WAITING_WHATSAPP_CONFIRMATION` dentro del chat `ACCOUNT`;
- la solicitud queda asociada a `whatsappThreadId` y `whatsappWaId`;
- la sesión pasa a `REQUEST_CREATED`;
- se guarda `createdPublicBookingRequestId`;
- se evita duplicar solicitudes ante una segunda confirmación;
- no se crea `Turno`.

Nota de producto:

```text
En chat WhatsApp ACCOUNT la confirmación ocurre dentro de la conversación.
Por eso la solicitud nace PENDING y no WAITING_WHATSAPP_CONFIRMATION.
```

### Capa 3C.1 — hardening de confirmación

Implementada y validada.

Alcance implementado:

- confirmación positiva acepta `sí`, `si`, `s`, `1`, `confirmo`, `confirmar`;
- cambio o negativa acepta `no`, `n`, `2`, `cambiar`, `modificar`;
- cancelación acepta `cancelar`, `3`, `salir`;
- si el cliente pide cambiar, vuelve a `ASKING_SLOT`, limpia `selectedSlotStart` y `selectedSlotEnd`, y reofrece horarios si todavía hay disponibilidad en esa fecha;
- si ya no hay horarios para esa fecha, vuelve a pedir fecha;
- si el texto no se entiende, repite resumen y opciones:
  - `1. Confirmar`
  - `2. Cambiar horario`
  - `3. Cancelar`
- si el slot cae entre selección y confirmación, revalida disponibilidad con la lógica existente, no crea request y devuelve al cliente a elegir horario;
- si la sesión ya está en `REQUEST_CREATED` con `createdPublicBookingRequestId`, no crea otra solicitud;
- si el cliente cancela, marca sesión `CANCELLED` y corta automatización hasta que vuelva a iniciar con `reservar`.

Protecciones cerradas en 3C.1:

- revalidación de slot antes de crear `PublicBookingRequest`;
- no duplicación de request ante segunda confirmación;
- retorno seguro a selección de horario sin crear `Turno`;
- sin fallback a `PLATFORM`.

Validaciones ejecutadas:

- `npm run prisma:generate -w @barberos/api`
- `npm run test:file -w @barberos/api -- src/modules/communications.whatsapp.test.ts`
- `npm run test:file -w @barberos/api -- src/modules/landing.config.test.ts`
- `npm run build -w @barberos/api`

### Capa 3C.2 — compatibilidad BSUID / identidad WhatsApp sin teléfono

Implementada y validada.

Alcance implementado:

- se separó la identidad canónica de WhatsApp del teléfono real;
- `whatsappContactId` pasa a representar el identificador de conversación;
- `ConversationThread.externalContactId` guarda el identificador canónico disponible;
- `customerPhone` sólo se guarda si existe un teléfono real normalizable;
- para identidades opacas tipo `BSUID`, `participantPhone` y `participantNormalizedPhone` quedan en `null`;
- `WhatsAppBookingSession` conserva `customerWaId` como identificador WhatsApp compatible;
- `WhatsAppBookingSession.metadataJson` guarda:
  - `whatsappContactId`;
  - `whatsappIdentityType`;
- `PublicBookingRequest.customerPhone` pasa a ser nullable;
- `PublicBookingRequest` incorpora `whatsappContactId`;
- la creación de `PublicBookingRequest` desde 3C ya no fuerza teléfono cuando sólo existe identidad WhatsApp opaca;
- si no hay teléfono real, no se hace `upsert` de cliente por teléfono y `customerId` queda en `null`;
- el outbound responde usando el identificador canónico disponible;
- no se toca `PLATFORM`;
- no se crea `Turno`.

Nota de producto:

```text
BarberOS no debe asumir que un contacto de WhatsApp siempre expone teléfono.
Para WhatsApp usernames / BSUID, la conversación debe seguir funcionando aunque el teléfono no esté disponible.
El teléfono es un dato opcional del cliente; la identidad operativa de WhatsApp es `whatsappContactId`.
```

Validaciones ejecutadas:

- `npm run test:file -w @barberos/api -- src/modules/communications.whatsapp.test.ts`
- `npm run test:file -w @barberos/api -- src/modules/landing.config.test.ts`
- `npm run build -w @barberos/api`

### Capa 3D — Turno automático opcional

Implementada y validada en modo conservador.

Configuración utilizada:

- se reutiliza `bookingConfirmationMode` como switch explícito del owner;
- `CALENDAR_REQUEST` equivale a `REQUEST_ONLY`;
- `CALENDAR_AUTO` equivale a `AUTO_CONFIRM`;
- default seguro: mantener creación de `PublicBookingRequest PENDING`.

Comportamiento cerrado:

- `REQUEST_ONLY` mantiene el comportamiento de 3C y 3C.1;
- `AUTO_CONFIRM` sólo intenta crear `Turno` si el slot sigue disponible, el profesional sigue siendo válido y la policy permite auto-confirmar;
- la auto-confirmación reutiliza la lógica existente de aprobación de `PublicBookingRequest` para no duplicar reglas de negocio;
- si la auto-confirmación sale bien:
  - se crea `PublicBookingRequest`;
  - se aprueba inmediatamente;
  - se crea `Turno` confirmado;
  - la sesión guarda `createdPublicBookingRequestId` y `createdTurnoId`;
  - la sesión pasa a `BOOKING_CREATED`;
  - el asistente responde una única confirmación en el chat con link seguro;
- si el cliente confirma otra vez después de creado el turno, no se crea otro y el asistente responde que ya quedó confirmado.

Guardrails cerrados:

- sin fallback a `PLATFORM`;
- `appointmentOverlapPolicy=BLOCK` no auto-confirma y devuelve a elegir horario;
- `appointmentOverlapPolicy=WARN` no auto-confirma; cae a `PublicBookingRequest PENDING`;
- `appointmentOverlapPolicy=ALLOW` permite auto-confirmar sólo si el resto de los controles también pasa;
- si el slot cae entre selección y confirmación, no crea `Turno`, limpia selección y vuelve a `ASKING_SLOT`;
- si falta teléfono real o no se puede resolver `Cliente`, no crea `Turno`.

Regla obligatoria para BSUID-only:

- `AUTO_CONFIRM` sólo puede crear `Turno` si existe teléfono real normalizable y se puede crear o reutilizar `Cliente`;
- para sesiones con `whatsappContactId` opaco o `BSUID` sin teléfono:
  - no crear `Turno`;
  - no inventar teléfono;
  - no guardar BSUID en campos de phone;
  - no crear cliente falso;
  - crear o mantener `PublicBookingRequest PENDING`;
  - asociar la request con `whatsappContactId`, `whatsappThreadId` y contexto de sesión;
  - responder al cliente que la solicitud quedó enviada para confirmación del salón.

Validaciones ejecutadas:

- `npm run test:file -w @barberos/api -- src/modules/communications.whatsapp.test.ts`
- `npm run test:file -w @barberos/api -- src/modules/public.booking.test.ts`
- `npm run test:file -w @barberos/api -- src/modules/landing.config.test.ts`
- `npm run build -w @barberos/api`

## 6. Restricciones duras

- no usar `PLATFORM` para clientes finales;
- no reescribir Embedded Signup;
- no duplicar portal seguro ni lógica de disponibilidad;
- no tocar pagos, caja, ventas ni campañas avanzadas;
- no procesar todavía campañas o atribución avanzada de marketing;
- no convertir esto en inbox humana completa;
- no crear turno automático antes de estabilizar la request pública.