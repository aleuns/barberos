# 11 — WhatsApp ACCOUNT: notificaciones, portal seguro y reservas conversacionales

> **HISTÓRICO — PARCIALMENTE REEMPLAZADO.** Describe `PublicBookingRequest` como entidad vigente; fue eliminada en `main` (`1e77476`, 2026-08-03) y las reservas conversacionales ahora crean `Turno`. Estado confirmado del canal en [docs/evolucion-turnogestor/lineas-de-trabajo/19-canal-whatsapp-y-provider.md](../../evolucion-turnogestor/lineas-de-trabajo/19-canal-whatsapp-y-provider.md).

## Objetivo

Dejar explícito qué parte del stream WhatsApp ya quedó implementada, qué cierre tuvo la capa conversacional hasta `PublicBookingRequest`, y cuál es el siguiente slice correcto.

Estado consolidado:

- ya existe la capa `ACCOUNT` para comunicaciones transaccionales de turnos;
- ya existe el portal seguro del cliente;
- ya existe reserva conversacional guiada con `PublicBookingRequest` y auto-confirmación opcional;
- ya existe gestión conversacional de reserva futura existente;
- ya no corresponde reconstruir esa base.

## Regla madre de canales

```text
PLATFORM = BarberOS institucional.
ACCOUNT = número propio del salón / owner.
```

`PLATFORM` se usa para:

- consultas comerciales;
- demos;
- soporte comercial;
- onboarding;
- trial;
- avisos de cuenta BarberOS.

`ACCOUNT` se usa para:

- mensajes a clientes finales;
- confirmaciones;
- recordatorios;
- cancelaciones;
- reprogramaciones;
- portal seguro del cliente;
- flujo conversacional guiado de reservas;
- gestión de reserva futura ya existente.

Regla estricta:

```text
Nunca usar PLATFORM como fallback para clientes finales.
Si no hay ACCOUNT activo, no se envía WhatsApp automático.
```

## Capa ya hecha

```text
ACCOUNT conectado
test send
eventos transaccionales
appointment_confirmed
appointment_reminder_24h
appointment_cancelled
appointment_rescheduled
portal seguro
reserva conversacional guiada
auto-confirm opcional
gestión conversacional de reserva existente
no fallback a PLATFORM
```

## Qué ya quedó resuelto

### Arquitectura y canal

- `WhatsAppChannel` con `ownerType PLATFORM/ACCOUNT`.
- routing inbound por `phone_number_id`.
- outbound channel-aware con guardrails.
- Embedded Signup owner.
- UI owner en Configuración -> WhatsApp.
- mensaje de prueba desde `ACCOUNT`.

### Embedded Signup ACCOUNT — hallazgo de producción junio 2026

Estado validado en producción:

- la pantalla owner de `Configuración -> WhatsApp` conecta correctamente el canal `ACCOUNT`;
- el popup de Meta ya no cae en `La aplicación no está activa`;
- el callback owner ya crea o actualiza `WhatsAppChannel ACCOUNT` y deja visible el estado conectado;
- validado en UI con número test y `verifiedName` visibles en la pantalla owner.

Hallazgo técnico exacto:

- el frontend sí pasa `redirect_uri` a `FB.login`;
- pero el popup OAuth real de Meta no emite el `code` con `redirect_uri=https://app.barberos.fashion/app/configuracion/whatsapp`;
- el popup usa un `redirect_uri` interno de Meta bajo `staticxx.facebook.com/x/connect/xd_arbiter/...`;
- la URL owner de BarberOS aparece como `fallback_redirect_uri`, no como `redirect_uri` efectivo del `code`.

Conclusión operativa:

```text
En Embedded Signup ACCOUNT vía JS SDK no asumir que Meta usará la URL owner de BarberOS
como redirect_uri efectivo del OAuth dialog.

Puede usar redirect_uri interno de Meta y dejar la URL de BarberOS sólo como
fallback_redirect_uri.
```

Corrección aplicada:

- se dejó de inventar `redirect_uri` en el exchange server-to-server cuando el flujo JS SDK no entrega uno real;
- el frontend captura la URL real del popup OAuth cuando es observable;
- si el popup expone `redirect_uri` real, ese valor se envía al backend;
- si no hay `redirect_uri` real observable, el backend hace el exchange sin `redirect_uri`;
- se agregó diagnóstico seguro temporal en start, popup, callback y exchange;
- no se loguean `code`, access token, app secret, `client_secret` ni secretos.

Diagnóstico observado en producción:

```text
FB.login options.redirect_uri = https://app.barberos.fashion/app/configuracion/whatsapp

Popup OAuth real:
redirect_uri = https://staticxx.facebook.com/x/connect/xd_arbiter/...
fallback_redirect_uri = https://app.barberos.fashion/app/configuracion/whatsapp

Callback payload:
redirectUri = https://staticxx.facebook.com/x/connect/xd_arbiter/...
```

Resultado final validado:

- `ACCOUNT` quedó conectado en producción;
- la pantalla owner mostró `WhatsApp del salón conectado correctamente`;
- quedó disponible el botón `Desconectar`;
- quedaron visibles `displayPhoneNumber` y `verifiedName` del canal conectado.

Regla de mantenimiento:

- no volver a asumir que `WEB_ORIGIN + /app/configuracion/whatsapp` debe usarse siempre en el exchange;
- antes de tocar Embedded Signup, verificar primero qué `redirect_uri` usó realmente el popup OAuth;
- si se cambia el mecanismo y se abandona JS SDK, recién ahí evaluar un OAuth dialog manual totalmente controlado.

### Eventos transaccionales de turnos

- `appointment_confirmed`.
- `appointment_reminder_24h`.
- `appointment_cancelled`.
- `appointment_rescheduled`.
- deduplicación por auditoría técnica / firma de evento.
- envío `ACCOUNT only`.
- sin fallback a `PLATFORM`.

### Portal seguro del cliente

- confirmación del turno.
- cancelación real del turno aprobado.
- cambio entendido como `cancelar + reservar otro`.
- CTA para nueva reserva por la landing pública existente.

Frase operativa:

```text
Cliente cambia turno = cancelar + nueva reserva.
Barbería reprograma turno desde agenda = appointment_rescheduled.
```

### Gestión conversacional de reserva futura existente

Implementada y validada.

Alcance implementado:

- si el mismo WhatsApp ya tiene una reserva futura real o una `PublicBookingRequest` activa, el asistente la detecta antes de abrir otra por defecto;
- la detección matchea por `whatsappContactId`, `waId`, teléfono normalizado del contacto, teléfono del cliente y teléfono del `Cliente` o `Turno` vinculado;
- si la reserva ya fue aprobada y existe `Turno`, el asistente prioriza el turno real como fuente de verdad;
- la detección corre también si la sesión previa ya quedó en `REQUEST_CREATED` o `BOOKING_CREATED`, no sólo en `STARTED`;
- texto genérico como `hola` también debe disparar el menú de gestión si hay una reserva futura asociada;
- no depender de `LandingConfig` para mostrar ese menú cuando ya existe una reserva futura matcheada;
- la notificación interna nunca puede ser el único efecto: ante inbound `ACCOUNT` siempre debe haber respuesta outbound al cliente si corresponde gestión.

Menú de gestión vigente:

```text
1. Ver / gestionar online
2. Cambiar turno
3. Cancelar turno
4. Sacar otro turno
5. Hablar con el salón
```

Semántica vigente por opción:

- `1`: entrega el link seguro del portal para ver o gestionar online;
- `2`: inicia reprogramación real del turno actual;
- `3`: pide confirmación y cancela en forma directa la reserva actual;
- `4`: inicia una reserva nueva sin modificar la actual;
- `5`: deriva a atención humana del salón.

Reglas obligatorias:

```text
"Cambiar turno" no significa dejar una nota interna.
Reprogramar = elegir nuevo slot + confirmar + crear reemplazo + cancelar reserva anterior.

Sólo usar fallback manual cuando no haya datos suficientes para automatizar.
```

## Lo ya construido en reservas conversacionales

```text
inbound conversacional ACCOUNT
sesión de reserva
menú guiado
handoff humano
selección guiada de sucursal, servicio y profesional
consulta de disponibilidad real
selección de slot
confirmación conversacional
creación de PublicBookingRequest desde el chat
hardening de confirmar/cambiar/cancelar/inválido
```

## Conclusión de relevamiento

La memoria base era correcta: la capa implementada no era “reservas por WhatsApp”, sino “comunicación transaccional y portal seguro”.

Lo que falta ahora es más específico:

```text
hacer que los mensajes inbound del WhatsApp ACCOUNT del salón se conviertan en una reserva guiada.
```

Ese es el siguiente producto fuerte: WhatsApp como canal ordenado de reservas, no sólo como canal de avisos.

## Estado por capas

### Regla crítica

No reconstruir lo que ya existe:

- no rehacer Embedded Signup;
- no rehacer `WhatsAppChannel` dual;
- no rehacer eventos transaccionales ya implementados;
- no rehacer `PublicBookingRequest`, `Turno` ni portal seguro;
- no usar `PLATFORM` para clientes finales.

### Capa 1

- configuración Owner para activar o desactivar el asistente WhatsApp;
- CTA `Reservar por WhatsApp` en la landing pública;
- link `wa.me` con código de origen para distinguir:
  - `LANDING_WHATSAPP`;
  - `CTWA_AD`;
  - `ORGANIC_WHATSAPP`.
- si Meta envía referral metadata de `CTWA_AD`, persistirla sin procesarla todavía.

Implementada.

### Capa 2

- si entra mensaje por `PLATFORM`, mantener bot institucional actual;
- si entra mensaje por `ACCOUNT`, no usar bot institucional;
- resolver `accountId` y `barberiaId` desde `WhatsAppChannel`;
- crear o continuar sesión de reserva;
- deduplicar por `messageId` de Meta;
- responder menú inicial:
  - `1. Reservar turno`
  - `2. Ver o gestionar mi turno`
  - `3. Hablar con una persona`
- soportar comandos:
  - `reservar`
  - `turno`
  - `humano`
  - `ayuda`
  - `cancelar`
- si el cliente pide humano:
  - marcar sesión `HANDED_TO_HUMAN`;
  - notificar internamente al salón;
  - cortar automatización de esa sesión.

Implementada.

### Capa 3A — selección guiada

- elegir sucursal;
- elegir servicio;
- elegir profesional;
- opción “cualquier profesional disponible”;
- guardar selección en `WhatsAppBookingSession`;
- no crear `PublicBookingRequest` todavía.

Implementada.

### Capa 3B — horarios disponibles

- consultar disponibilidad real;
- respetar solapamientos;
- mostrar próximos slots;
- guardar `selectedSlotStart` y `selectedSlotEnd`;
- no crear turno todavía.

Implementada y validada.

### Capa 3C — solicitud pública

- confirmar resumen;
- crear `PublicBookingRequest` `PENDING` desde WhatsApp;
- vincular cliente por teléfono;
- asociar sesión WhatsApp con la request;
- emitir notificación interna `APPOINTMENT_REQUEST_CREATED` o equivalente;
- responder por WhatsApp `ACCOUNT`.

Comportamiento cerrado:

- después de seleccionar sucursal, servicio, profesional y horario, el asistente muestra resumen;
- en `ASKING_CONFIRMATION`, si el cliente confirma, crea `PublicBookingRequest`;
- la solicitud nace directamente en estado `PENDING`;
- no se usa `WAITING_WHATSAPP_CONFIRMATION` dentro del chat `ACCOUNT`;
- la solicitud queda asociada a `whatsappThreadId` y `whatsappWaId`;
- la sesión queda en `REQUEST_CREATED`;
- se guarda `createdPublicBookingRequestId`;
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
- si el cliente pide cambiar, vuelve a `ASKING_SLOT`, limpia `selectedSlotStart` y `selectedSlotEnd`, y reofrece horarios si hay disponibilidad para la misma fecha;
- si ya no hay horarios para esa fecha, vuelve a pedir fecha;
- texto inválido repite resumen y opciones `1 confirmar`, `2 cambiar`, `3 cancelar`;
- si el slot cae entre selección y confirmación, revalida disponibilidad, no crea request y devuelve al cliente a elegir horario;
- si la sesión ya está en `REQUEST_CREATED` con `createdPublicBookingRequestId`, no crea otra solicitud;
- si el cliente cancela, marca sesión `CANCELLED` y corta automatización hasta que vuelva a iniciar con `reservar`.

Protecciones cerradas:

- protección contra duplicados de `PublicBookingRequest`;
- revalidación de slot caído antes de crear la solicitud;
- retorno seguro a selección de horario sin crear `Turno`;
- sin fallback a `PLATFORM`.

Validaciones ejecutadas:

```text
npm run prisma:generate -w @barberos/api
npm run test:file -w @barberos/api -- src/modules/communications.whatsapp.test.ts
npm run test:file -w @barberos/api -- src/modules/landing.config.test.ts
npm run build -w @barberos/api
```

### Capa 3C.2 — compatibilidad BSUID / identidad WhatsApp sin teléfono

Implementada y validada.

Alcance implementado:

- se separó la identidad canónica de WhatsApp del teléfono real;
- `whatsappContactId` representa el identificador operativo de conversación;
- `ConversationThread.externalContactId` guarda el identificador canónico disponible;
- `customerPhone` sólo se persiste si existe un teléfono real normalizable;
- para identidades opacas tipo `BSUID`, `participantPhone` y `participantNormalizedPhone` quedan en `null`;
- `WhatsAppBookingSession` mantiene `customerWaId` por compatibilidad y guarda en metadata:
  - `whatsappContactId`;
  - `whatsappIdentityType`;
- `PublicBookingRequest.customerPhone` es nullable;
- `PublicBookingRequest` incorpora `whatsappContactId`;
- la confirmación conversacional de 3C puede crear `PublicBookingRequest` sin teléfono cuando sólo existe identidad opaca;
- sin teléfono, no se hace `upsert` de cliente por teléfono y `customerId` queda en `null`;
- la respuesta outbound usa el identificador canónico disponible;
- `PLATFORM` sigue fuera del flujo;
- no se crea `Turno`.

Nota de producto:

```text
BarberOS no debe asumir que un contacto de WhatsApp siempre expone teléfono.
Para WhatsApp usernames / BSUID, la conversación debe seguir funcionando aunque el teléfono no esté disponible.
El teléfono es un dato opcional del cliente; la identidad operativa de WhatsApp es `whatsappContactId`.
```

Validaciones ejecutadas:

```text
npm run test:file -w @barberos/api -- src/modules/communications.whatsapp.test.ts
npm run test:file -w @barberos/api -- src/modules/landing.config.test.ts
npm run build -w @barberos/api
```

### Capa 3D — Turno automático opcional

Implementada y validada en modo conservador.

Configuración efectiva:

- se reutiliza `bookingConfirmationMode`;
- `CALENDAR_REQUEST` mantiene `REQUEST_ONLY`;
- `CALENDAR_AUTO` habilita `AUTO_CONFIRM` de forma explícita.

Comportamiento implementado:

- `REQUEST_ONLY` sigue creando `PublicBookingRequest PENDING` y no crea `Turno`;
- `AUTO_CONFIRM` revalida disponibilidad final y reusa la lógica de aprobación existente de `PublicBookingRequest` para crear `Turno` confirmado;
- al confirmar bien:
  - se crea request;
  - se aprueba inmediatamente;
  - se crea `Turno`;
  - la sesión guarda `createdPublicBookingRequestId` y `createdTurnoId`;
  - la sesión pasa a `BOOKING_CREATED`;
  - el asistente responde una sola confirmación por chat con link seguro;
- segunda confirmación no duplica turno y devuelve el detalle confirmado.

Guardrails cerrados:

- `BLOCK` no auto-confirma y devuelve a elegir horario;
- `WARN` no auto-confirma y cae a request `PENDING`;
- `ALLOW` sólo auto-confirma si no falla ninguna otra validación;
- slot caído vuelve a `ASKING_SLOT` sin crear `Turno`;
- sin fallback a `PLATFORM`.

Regla obligatoria BSUID-only:

- el modelo actual no permite crear `Turno` sin `Cliente` persistido;
- `Turno.clienteId` es obligatorio;
- `Cliente.telefono` es obligatorio;
- por lo tanto, `AUTO_CONFIRM` sólo crea `Turno` si hay teléfono real normalizable y se puede crear o reutilizar `Cliente`;
- si la sesión llega sólo con `whatsappContactId` / `BSUID`:
  - no crear `Turno`;
  - no inventar teléfono;
  - no guardar BSUID en campos phone;
  - no crear cliente falso;
  - crear o mantener `PublicBookingRequest PENDING` con `whatsappContactId`.

Validaciones ejecutadas:

```text
npm run test:file -w @barberos/api -- src/modules/communications.whatsapp.test.ts
npm run test:file -w @barberos/api -- src/modules/public.booking.test.ts
npm run test:file -w @barberos/api -- src/modules/landing.config.test.ts
npm run build -w @barberos/api
```

### Capa 3E — reserva futura existente y gestión conversacional

Implementada y validada.

Objetivo:

```text
Si el cliente ya tiene una reserva futura asociada a ese WhatsApp,
primero ofrecer gestionarla antes de abrir otra por defecto.
```

Comportamiento implementado:

- al entrar un inbound `ACCOUNT`, el asistente busca una reserva futura existente asociada a esa identidad WhatsApp;
- si la encuentra, presenta menú de gestión existente;
- esto aplica aunque el inbound sea `hola`, `reserva`, `turno` o texto genérico;
- si la reserva previa fue aprobada por owner y ahora existe `Turno`, el menú sigue apareciendo correctamente al reingresar;
- si el cliente elige `4. Sacar otro turno`, se bypassa el menú existente y arranca una reserva nueva sin tocar la actual.

#### Opción 2 — cambiar turno

Implementada y validada con semántica final.

Flujo:

1. El asistente identifica la reserva actual que se va a reemplazar.
2. Reusa `sucursal`, `servicio` y `profesional` del turno o request actual cuando están disponibles.
3. Pide nueva fecha.
4. Muestra horarios disponibles.
5. El cliente elige slot.
6. El asistente muestra confirmación explícita: si confirma, se cancela el turno anterior y se crea este nuevo.
7. Antes de persistir el reemplazo, revalida disponibilidad del slot.
8. Si el modo permite auto-confirmación, valida elegibilidad final y crea `Turno` nuevo.
9. Si la nueva reserva o turno se creó bien, recién ahí cancela la reserva anterior.
10. Si no puede automatizar por falta de datos estructurales del turno anterior, hace fallback manual registrando el pedido para el salón.

Guardrails:

- si el nuevo slot ya no está disponible al confirmar, no cancela el turno original;
- si el cliente cancela la operación de cambio, el turno original queda intacto;
- no crear duplicados si el slot cae o si la auto-confirmación se bloquea;
- no usar `PLATFORM` como fallback;
- no depender de `LandingConfig` cuando el caso es gestión de una reserva ya existente.

Semántica de resultado:

- si hubo auto-confirmación: se crea nuevo `Turno`, se cancela el anterior y el cliente recibe confirmación final por WhatsApp;
- si sólo pudo crearse una `PublicBookingRequest`: se cancela la reserva anterior sólo después de crear esa nueva request, y el cliente queda informado de que el nuevo horario está pendiente de confirmación del salón;
- si ni siquiera puede automatizarse el reemplazo por falta de datos del turno original: se registra pedido manual de cambio y el turno actual no se toca.

#### Opción 3 — cancelar turno

Implementada y validada con semántica final.

Flujo:

1. El asistente pide confirmación.
2. Si el cliente confirma, cancela directamente la reserva actual.
3. Si existe `Turno`, lo pasa a `CANCELADO`.
4. Si existe `PublicBookingRequest`, la pasa a `CANCELLED` y marca `customerCancelledAt`.
5. El cliente recibe confirmación final por WhatsApp.

Regla vigente:

```text
La opción 3 ya no deriva al portal seguro como efecto principal.
El portal sigue existiendo para gestión online, pero cancelar desde el menú de WhatsApp debe cancelar de verdad.
```

#### Opción 4 — sacar otro turno

Implementada y validada.

- inicia flujo nuevo de reserva;
- no cancela ni modifica la reserva actual;
- el asistente lo aclara explícitamente en la respuesta.

#### Handoff humano

Implementado y validado.

- crea notificación interna al salón;
- corta la automatización de esa sesión;
- responde al cliente: `Listo, avisamos al salón. Te van a responder por este WhatsApp.`

Validaciones ejecutadas sobre esta capa:

```text
npm run test:file -w @barberos/api -- src/modules/communications.whatsapp.test.ts
npm run build -w @barberos/api
```

## Estados sugeridos de sesión

```text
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
```

## Modelo sugerido si hace falta migración mínima

```text
WhatsAppBookingSession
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
```

Fuentes sugeridas:

```text
LANDING_WHATSAPP
CTWA_AD
ORGANIC_WHATSAPP
UNKNOWN
```

## Criterios de aceptación ya cubiertos

- 3C, 3C.1 y 3C.2 siguen verdes sin regresiones;
- la creación automática de turno queda detrás de configuración explícita del salón;
- se respeta `appointmentOverlapPolicy` en la decisión final;
- se revalida disponibilidad justo antes de crear el turno;
- no hay duplicación de turno;
- si existe reserva futura previa, se ofrece gestión antes de abrir otra por defecto;
- post-aprobación owner, el mismo WhatsApp vuelve a recibir menú de gestión existente;
- `hola` también dispara menú de gestión cuando corresponde;
- `Cambiar turno` ya ejecuta reprogramación real y no sólo pedido manual, salvo fallback estructural;
- `Cancelar turno` desde WhatsApp ACCOUNT ya cancela de verdad tras confirmación;
- si el nuevo slot cae al confirmar, el turno original no se cancela;
- si el cliente cancela la operación de cambio, el turno original queda intacto;
- `PLATFORM` sigue fuera del flujo de reservas final del cliente;
- BSUID-only no auto-confirma `Turno` y cae a request `PENDING`.

## Archivos principales para la próxima fase más riesgosa

- `apps/api/src/services/whatsapp-channel.service.ts`
- `apps/api/src/services/conversation-engine.service.ts`
- `apps/api/src/services/appointment-whatsapp-notifications.service.ts`
- `apps/api/src/services/public-booking-access.ts`
- `apps/api/src/modules/public-booking.ts`
- `apps/api/src/modules/turnos.ts`
- `apps/api/src/modules/public.ts`
- `apps/api/src/services/notifications.service.ts`
- `apps/web/src/pages/PublicLandingPage.tsx`
- `apps/web/src/pages/OwnerWhatsAppSettings.tsx`

## Validaciones base para la siguiente fase

```text
npm run test:file -w @barberos/api -- src/modules/communications.whatsapp.test.ts
npm run test:file -w @barberos/api -- src/modules/communications.whatsapp-owner.test.ts
npm run test:file -w @barberos/api -- src/modules/public.booking.test.ts
npm run build -w @barberos/api
npm run test -w @barberos/web
npm run build -w @barberos/web
```

## 12. CONFIGURACIÓN GLOBAL Y CONFIGURACIÓN POR BARBERÍA

La configuración del asistente debe dividirse en dos niveles:

- A. Configuración global de plataforma, administrada por Superadmin.
- B. Habilitación operativa por barbería/cuenta, administrada por el Owner.

### Nivel Superadmin

- Define el nombre comercial del asistente.
- Define los GIFs/assets por estado visual.
- Define textos base del bot.
- Define comportamiento base del asistente.
- Define estados visuales disponibles.
- Define fallback visual si falta algún GIF.
- Define si el asistente está disponible como feature global.

Los GIFs serán provistos externamente por el equipo de BarberOS.

Reglas:

- no hardcodear assets en componentes de landing;
- persistir o leer la configuración desde una configuración global del sistema.

Campos globales sugeridos:

- `assistantName`
- `assistantEnabledGlobally`
- `neutralGifUrl`
- `restingGifUrl`
- `waitingGifUrl`
- `alertGifUrl`
- `respondingGifUrl`
- `scaredGifUrl`
- `problemGifUrl`
- `successGifUrl`
- `welcomeMessage`
- `collapsedTooltip`
- `defaultPrimaryOptions`
- `handoffEnabledByDefault`

### Nivel Owner / configuración de landing

La barbería no configura la mascota ni los GIFs.
La barbería sólo decide si habilita o no el canal en su landing.

Agregar en la sección pública de reservas / canal de gestión:

- `Asistente de landing`
  - Usa el asistente automático configurado por BarberOS para guiar reservas y consultas desde la landing.
  - No usa WhatsApp API.
  - Sin costo Meta por mensaje.
  - Puede derivar a humano en `Conversaciones` si el cliente lo pide.
  - Toggle: `Habilitar / Deshabilitar`.

Mantener separado de:

- `WhatsApp del salón`
- `Correo electrónico`

Regla:

- Superadmin define la experiencia base del asistente.
- Owner sólo activa o desactiva el canal en su landing.
- No duplicar configuración visual por cuenta.

## No hacer en este slice

- no crear anuncios `CTWA` todavía;
- no usar IA generativa;
- no implementar inbox completa;
- no tocar pagos, caja, ventas ni Mercado Pago;
- no crear templates avanzados por owner;
- no enviar desde `PLATFORM` a clientes finales;
- no inventar teléfono ni cliente falso para BSUID-only;
- no cancelar la reserva original antes de confirmar que la nueva quedó creada.