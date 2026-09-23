# Relevamiento: arquitectura conversacional multicanal

> Revisión posterior 2026-09-22: las garantías y validaciones de los cortes se contrastaron en la [auditoría final](./2026-09-11-auditoria-final-conversacional.md). El veredicto multicanal completo es NO-GO por los límites allí enumerados. Los resúmenes históricos siguientes no constituyen habilitación del piloto ni evidencia de templates implementados.


Fecha: 2026-09-08
Base analizada: `b5143953ccc168201fb78324b87f02bdab251e1e`
Estado: **IMPLEMENTACIÓN INCREMENTAL EN CURSO; PR 1–5 IMPLEMENTADOS EN COMMITS LOCALES**

## Alcance y método

Se revisaron los recorridos de landing pública, WhatsApp por WAHA y Meta Cloud, el inbox autenticado y los casos de reserva, handoff, envío y persistencia relacionados. El corte fue de código y contratos locales: no hubo cambios de datos, migraciones, mensajes externos ni validación contra producción. Los hechos son comportamientos comprobados en código; los riesgos son consecuencias posibles; las inferencias y el diseño objetivo requieren comprobación o decisión posterior.

## Arquitectura comprobada

| Superficie | Entrada y estado dominante | Persistencia y salida |
|---|---|---|
| Landing assistant | Widget/HTTP público; JSON y `ConversationThread.mode` | `ConversationThread`, `ConversationMessage`, respuesta HTTP y polling |
| Reservas WhatsApp de cuenta | Webhook WAHA o Meta; `WhatsAppBookingSession` | engine conversacional, thread y proveedor seleccionado |
| Bot institucional | Meta `PLATFORM` | clasificación/engine y respuesta Meta |
| Atención humana | Inbox autenticado; `ConversationThread.mode`, asignación y fechas | mensaje, auditoría y transporte correspondiente |

`ConversationThread.channel` es el **canal conversacional** (`LANDING_ASSISTANT`, `WHATSAPP`). El **proveedor** es el adaptador de transporte (`INTERNAL`, `WAHA`, `META_CLOUD`). `WhatsAppChannel` es una **conexión** configurada: número, ownership (`PLATFORM` o `ACCOUNT`), uso, proveedor y credenciales. Una sesión WAHA y una `WhatsAppBookingSession` son estados distintos: la primera pertenece al transporte y la segunda al diálogo de reservas.

Componentes principales: `landing-assistant.service.ts`, `whatsapp-booking-assistant.service.ts`, `conversation-engine.service.ts`, `communication-providers.service.ts`, `whatsapp-channel.service.ts`, `waha-session.service.ts`, `public-booking.ts`, `turno-management.service.ts`, `notifications.ts`, `appointment-whatsapp-notifications.service.ts`, los módulos `public.ts`, `communications.ts`, `system.ts` e `integrations.meta.ts`, y las pantallas de landing e inbox.

```mermaid
flowchart LR
  Landing[Landing pública] --> LA[Landing assistant]
  WAHA[Webhook WAHA] --> Engine[Conversation engine]
  Meta[Webhook Meta] --> Engine
  Engine --> WA[Booking assistant ACCOUNT]
  Engine --> Bot[Bot PLATFORM]
  LA --> Threads[(Threads y mensajes)]
  WA --> Threads
  Inbox[Inbox autenticado] --> Threads
  Engine --> Provider[Selector de proveedor]
  Provider --> WAHAOut[WAHA]
  Provider --> MetaOut[Meta Cloud]
```

`ConversationThread.mode` es la autoridad operativa de atención humana para el asistente WhatsApp `ACCOUNT` de reservas: `HANDOFF_REQUESTED`, `HUMAN_ACTIVE` y `RESOLVED` lo silencian; `BOT_ACTIVE` y `WAITING_USER` permiten procesamiento. `WhatsAppBookingSession` conserva el paso de reserva y `HANDED_TO_HUMAN` se mantiene como compatibilidad legacy, pero no contradice el modo del thread. La conexión conserva su estado de canal/sesión WAHA independiente del diálogo.

## Hallazgos

| ID | Severidad | Tipo | Hallazgo |
|---|---|---|---|
| H1 | Alta, seguridad | Hecho | `take`, `resolve` y `return-to-bot` cargaban el thread sólo por ID. |
| H2 | Alta, seguridad | Hecho | Landing consulta/cancela por teléfono declarado sin prueba de posesión. |
| H3 | Alta, seguridad | Condicional | Meta acepta POST sin firma si falta `appSecret`. |
| H4 | Alta | Corregido localmente | Thread y sesión WhatsApp tenían autoridades de pausa distintas; el modo del thread gobierna la pausa ACCOUNT. |
| H5 | Alta | Hecho/riesgo | La deduplicación previa puede impedir recuperar eventos incompletos. |
| H6 | Alta | Hecho/riesgo | Se envía antes de persistir; no hay outbox recuperable. |
| H7 | Alta | Riesgo | Reserva concurrente sin clave de efecto ni exclusión atómica demostrada. |
| H8 | Alta | Hecho/riesgo | Reemplazo/cancelación WhatsApp son operaciones separadas y no usan el camino común. |
| H9 | Alta | Hecho | Una rama WhatsApp comunica confirmado para un Turno pendiente. |
| H10 | Media-alta | Hecho | Un estado Meta puede reemplazar texto/payload sin orden monotónico. |
| H11 | Media-alta | Hecho | Acciones globales interceptan cambios, cancelación y handoff de landing. |
| H12 | Media-alta | Hecho | En `AWAITING_PHONE`, keepalive/handoff puede completar una derivación. |
| H13 | Media-alta | Hecho | Notificaciones transaccionales seleccionan Meta directamente. |
| H14 | Media | Hecho/riesgo | Sesión WAHA no única y resolución sin `instanceId`. |
| H15 | Media | Hecho | WAHA sin ID externo puede sobrescribir mensajes de la misma sesión. |
| H16 | Media | Hecho | Fechas con `/` no se interpretan y cancelar/reprogramar cae en `BOOK`. |
| H17 | Media | Hecho/riesgo | Expiración humana y relojes de web/servidor no están coordinados. |
| H18 | Media | Hecho/riesgo | Filtro de Sucursal amplio no verifica la Sucursal efectiva del Turno. |
| H19 | Media | Hecho | Lookup/cancelación landing normaliza horas locales como UTC. |
| H20 | Baja | Hecho | Prompts, ramas y contratos de diagnóstico están duplicados o desactualizados. |

## Invariantes evaluadas

Las garantías de entrada única, retransmisión sin efectos, transición única, reserva única, handoff único, silencio del bot, sincronía estado-respuesta, acciones por ID, aislamiento, interpretación histórica y validación consistente son parciales o no están garantizadas. La independencia de dominio frente a WAHA/Meta es mayormente efectiva, aunque orquestación y transporte siguen mezclados. La entrega durable ante fallo de proveedor no está garantizada. Estas conclusiones describen el código revisado, no incidentes productivos.

## Arquitectura objetivo incremental

```mermaid
flowchart LR
  Input[Landing, WhatsApp o inbox] --> Event[Evento semántico con scope]
  Event --> Access[Autorización y control humano]
  Access --> Router[Resolver flujo]
  Router --> Domain[Reservas y soporte]
  Domain --> Persist[Estado, efecto y respuesta durable]
  Persist --> Delivery[Entrega pendiente]
  Delivery --> Select[Conexión y proveedor]
  Select --> WAHA[WAHA]
  Select --> Meta[Meta]
```

La meta es introducir, por cortes, límites de acceso conversacional, control humano, eventos semánticos, estado de landing, ingesta WhatsApp, entrega recuperable y renderizadores por canal. No implica reescribir ahora los motores ni crear todos esos módulos.

## Decisiones abiertas y límites de evidencia

- Definir verificación de posesión para lookup/cancelación de landing.
- Decidir si Meta sin secreto debe rechazar siempre y cómo operar la configuración.
- La autoridad de pausa ya está implementada localmente para WhatsApp `ACCOUNT` de reservas; falta validar la política en producción antes de extenderla a otros canales.
- Diseñar idempotencia de reservas, recuperación de webhook y outbox de entregas.
- Definir capacidades por proveedor para notificaciones transaccionales.
- Validar contra producción: configuración efectiva de firmas, datos de metadata, sesiones y colisiones WAHA, comportamiento de proveedores, métricas y efectos históricos. Nada de ello se comprobó en este relevamiento.

## Plan incremental

1. **PR 1, completado:** aislamiento de `take`, `resolve` y `return-to-bot` del inbox (`edbabf0`).
2. **PR 2, completado y validado localmente:** la landing no revela ni cancela reservas por teléfono declarado; Meta rechaza POST sin secreto de firma.
3. **PR 3, completado y validado localmente:** `actionId` opcional para acciones rápidas de landing, con fallback de texto legacy.
4. **PR 4, completado:** transiciones de landing, reintentos de handoff y keepalive (`4cf4397`).
5. **PR 5, implementado en commit local:** autoridad única de pausa/reanudación para WhatsApp `ACCOUNT` de reservas.
6. **PR 6, implementado en commit local:** transición atómica del handoff de landing.
7. **PR 7, completado:** `BookingOperation`, replay idempotente y coordinación concurrente de reservas.
8. **PR 8, implementado localmente:** recuperación WAHA de webhooks y entrega durable; piloto Meta pendiente.
9. PR 9, no aprobado: cancelación/reprogramación autoritativas y resultados semánticos.
10. PR 10, no aprobado: capacidades WAHA/Meta para notificaciones.

### PR 1: regla acordada

El alcance funcional se limita a las tres mutaciones. Antes de toda escritura, se autoriza el thread con el predicado `thread.id = :threadId AND thread.cuentaId = :cuentaId AND thread.barberiaId = :barberiaId`, usando el tenant ya autenticado y autorizado por `appointments`. La frontera primaria es `barberiaId` dentro de la cuenta. `sucursalId` no se usa para negar un thread de la misma barbería: los threads sin Sucursal o de otra Sucursal siguen operables por el usuario autorizado. Un fallo de scope responde como el 404 genérico vigente y no crea mensajes, auditorías, notificaciones ni cambios de estado.

Fuera del PR 1 quedan landing assistant, WhatsApp booking assistant, máquinas de estado, frontend, contratos de éxito, selección de proveedor, Prisma, WAHA y Meta. No hay migración ni cambio de datos; el rollback es una corrección del predicado, no una reversión del aislamiento.

Validación local del PR 1: `communications.conversations-scope.test.ts` aprobó 7/7 sobre `barberia_manager_test`, y el build de `@barberos/api` junto con `git diff --check` finalizaron correctamente.

Validación local del PR 2: `public.turno-only.test.ts` y `communications.meta-webhook.test.ts` aprobaron 6/6 sobre `barberia_manager_test`. Se conserva el portal público por token como mecanismo autorizado para cancelar; el chat deriva la gestión humana sin revelar una reserva. Los cambios locales ajenos no forman parte de estas evidencias.

Validación local del PR 3: la suite pública aprobó 6/6 sobre `barberia_manager_test`; builds de API y web junto con `git diff --check` finalizaron correctamente. El widget envía `actionId` y `text`; el backend prefiere el ID para opciones vigentes y conserva el texto para clientes o sesiones legacy.

Validación local del PR 5: `communications.conversations-scope.test.ts` aprobó 10/10 sobre `barberia_manager_test`. Cubre WAHA y Meta `ACCOUNT` con `HANDOFF_REQUESTED` y `HUMAN_ACTIVE`, persistencia del inbound sin respuesta saliente, `take`, respuesta humana, `resolve`, `return-to-bot`, handoff y la sesión legacy `HANDED_TO_HUMAN`. El handoff del asistente guarda la pausa y el motivo en thread, conserva el paso previo en metadata, actualiza la sesión, y notifica una vez. `return-to-bot` recupera sólo ese paso guardado si sigue siendo reanudable; de otro modo inicia `STARTED` de forma determinista. Meta y WAHA consultan el modo otra vez antes de enviar. Queda una ventana residual entre esa lectura y el envío al proveedor; su cierre pertenece al corte de atomicidad/outbox y no se implementó aquí.

Validación local del PR 6: el handoff de landing persiste dentro de una transacción el estado `HANDOFF_REQUESTED`, `HANDED_OFF`, los campos de pausa/motivo, mensaje OUTBOUND y notificaciones in-app. `createThreadMessage` y `createWhatsAppAssistantHandoffNotifications` usan el mismo `Prisma.TransactionClient`; no hay transporte ni otro efecto externo dentro de esa frontera. `public.turno-only.test.ts` aprobó 8/8 sobre `barberia_manager_test`, incluyendo inyección de fallos de mensaje y notificación: ambos retornan 500 y revierten thread, mensaje y notificación. No se agrega idempotencia, claves ni migraciones.

Validación local del PR 7: la migración aditiva `20260909120000_add_booking_operations` incorpora la operación sin modificar Turnos históricos. Las rutas de reserva pendiente y automática reclaman una clave scoped por barbería y origen, comparan fingerprint, conservan `PROCESSING` ante rollback y completan `CONFIRMED`, `PENDING_APPROVAL` o `SLOT_UNAVAILABLE` junto con los efectos del Turno. Un advisory lock por operación evita duplicados de replay y otro por profesional/día revalida los solapamientos dentro de la transacción. `public.turno-only.test.ts` aprobó 10/10 sobre `barberia_manager_test`: replay secuencial y concurrente, payload conflictivo, tenants, slot competido, automático, pendiente, Meta, WAHA, notificaciones únicas y fallo inyectado.


## PR 8 — Piloto WAHA de recuperación implementado localmente

La migración `20260909130000_add_waha_webhook_recovery_and_outbound_delivery` agrega leases de 60 segundos, backoff acotado y estados persistentes para webhooks (`RECEIVED`, `PROCESSING`, `PROCESSED`, `FAILED`), entregas (`PENDING`, `SENDING`, `SENT`, `FAILED`, `UNKNOWN`) y `BookingOperation`. El endpoint WAHA sólo autentica, persiste y entrega el evento a `claimAndProcessWebhookEvent`; el scheduler selecciona candidatos y usa la misma reclamación CAS. El dueño del lease es el único que puede finalizar, y un fallo queda recuperable. El dominio procesa desde el payload durable; `PROCESSED` requiere que los efectos y la entrega durable existan.

`UNKNOWN` no se reintenta automáticamente. Los eventos `message.any` y `message.ack` sólo van al reconciliador: un `fromMe=true` nunca entra al asistente. La reconciliación requiere una única coincidencia por sesión, destinatario, contenido y ventana temporal; las acciones tenant-scoped `mark-sent`, `retry` y `discard` registran auditoría y compiten mediante transición condicionada. La entrega WAHA se persiste antes del transporte.

`WAHA_API_KEY` autentica sólo las llamadas salientes de TurnoGestor a WAHA. Si se configura `WHATSAPP_HOOK_HMAC_KEY`, `X-Webhook-Hmac` válido sobre el cuerpo raw es obligatorio; no existe fallback. Sin HMAC, `X-Api-Key` conserva temporalmente compatibilidad. `POST /api/sendText` no admite una idempotency key controlada por TurnoGestor. El cliente actual no implementa consulta de mensajes; su disponibilidad depende del engine y configuración.

Validación local sobre `barberia_manager_test`: `communications.waha-webhook.test.ts` y `communication-webhook-recovery.test.ts` aprobaron 10/10, incluida firma HMAC, no fallback, `fromMe`, CAS concurrente y retry de `FAILED`; `public.turno-only.test.ts` aprobó 10/10, incluido replay, carrera y rollback de reservas. Pendiente de piloto: configurar `WHATSAPP_HOOK_HMAC_KEY` antes de exigir HMAC en producción y observar reconciliaciones reales; Meta queda fuera de este corte.

### PR 9 — ciclo de reserva autoritativo (implementado localmente)

`BookingOperation.resultCode` persiste el resultado semántico de cancelación y reprogramación. El caso de uso bloquea la operación, el Turno y el nuevo slot, conserva referencias y actualiza el mismo ID de Turno dentro de la transacción. Portal y WhatsApp `ACCOUNT` delegan allí; se eliminó la ruta WhatsApp que creaba un reemplazo y cancelaba el original. Validación local: migración desde cero, suite pública (11/11), webhooks WAHA/Meta (10/10), inbox (10/10), build API y `git diff --check` aprobados sobre bases `_test`.

### PR 10 — notificación transaccional durable (implementado localmente)

`AppointmentNotificationIntent` separa el evento semántico de Turno de una respuesta del bot. La intención es idempotente por transición y conexión, conserva estado operacional (`PENDING`, `PROCESSING`, `SENT`, `FAILED`, `BLOCKED`) y puede recuperarse con lease. Los adaptadores no reciben secretos desde el dominio. Meta conserva texto y payload ante status repetidos y no permite retroceso de estado. El piloto requiere que cada conexión Meta fuera de ventana tenga un template aprobado configurado externamente; de lo contrario el resultado queda bloqueado y visible para operación.
