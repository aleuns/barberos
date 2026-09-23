# Línea 19 — Canal WhatsApp y provider

## Revisión vigente — 2026-09-23

La [auditoría final](../relevamientos/2026-09-11-auditoria-final-conversacional.md) reemplaza las garantías amplias de los resúmenes anteriores. R1–R5 están cerrados localmente. WAHA tiene una frontera durable: toma/respuesta humana cancela el bot que todavía no tiene `transportStartedAt`; el worker vuelve a validar bajo la misma autoridad justo antes de persistir ese marker. Después del marker no se simula una cancelación: se observa `SENT` o `UNKNOWN`. El GO de cuentas reales sigue pendiente de piloto y revisión final.

La única autoridad de notificación es `Turno → AppointmentNotificationIntent → mensaje/delivery durable → provider`. Los escritores de agenda, public booking y lifecycle no llaman providers ni el notificador legacy; la versión semántica no incluye teléfono, canal ni provider. Reprogramación/cancelación bloquean recordatorios pendientes y el sweep persistente deduplica por intención. WAHA conserva UNKNOWN hasta reconciliación inequívoca o decisión humana auditada. Inbox muestra datos seguros de la entrega y permite MARK_SENT, RETRY —con advertencia de duplicado— o DISCARD; Meta fuera de ventana queda `META_TEMPLATE_REQUIRED_NOT_CONFIGURED`, sin templates inventados.

HMAC configurado es obligatorio sin fallback; la API key es saliente y la compatibilidad entrante queda aislada. Recovery es controlable con `CONVERSATION_RECOVERY_ENABLED`, desactivado por defecto en tests. R5 agrega la migración `20260923120000_fence_human_takeover_from_bot_delivery`; `RETRY` de UNKNOWN reinicia el marker y cruza nuevamente la autorización. Validación R5: focal de fence 6/6, WAHA delivery 11/11 y conversaciones/inbox 10/10, además de build API y `git diff --check`. Meta sigue fuera de esta frontera porque su transporte directo no usa la delivery durable WAHA.

Los apartados siguientes son registro de etapas previas; para estado comprobado, límites y resultados ejecutados usar el informe vigente.


Estado: **EN_CURSO — PR 7 de idempotencia de reservas implementado localmente**

Última actualización: 2026-09-08

## Checkpoint conversacional 2026-09-08

El diagnóstico de landing, WAHA, Meta e inbox quedó registrado en el [relevamiento de arquitectura conversacional](../relevamientos/2026-09-08-arquitectura-conversacional-multicanal.md). Distingue canal conversacional, proveedor de transporte y conexión WhatsApp, y no valida configuración ni comportamiento de producción.

El hallazgo **H1** quedó corregido en `edbabf0`: autorización previa con `cuentaId` y `barberiaId`, 404 genérico ante ausencia o denegación, y cero efectos antes de la validación. No introduce permisos por Sucursal; un thread de la misma barbería sin Sucursal o de otra Sucursal sigue siendo operable según los permisos vigentes. La prueba focal aprobó 7/7 sobre `barberia_manager_test`.

El siguiente corte seguro, validado localmente y pendiente de commit, corrige **H3**: Meta no acepta POST sin `appSecret`; devuelve 503 y registra un diagnóstico sin ingerir el evento. La corrección de identidad pública asociada a **H2** deja de usar el teléfono declarado como autorización de consulta o cancelación en landing y deriva a atención humana. El portal con token sigue siendo la vía pública autorizada.

Los PR 4–10 están autorizados para implementación incremental; incluyen coordinación humana, idempotencia y entrega recuperable. Se mantienen separados por corte y sin despliegue.

Actualización 2026-09-08: el PR 2 quedó completado en `3326c3b` y el PR 3 está validado localmente, pendiente de commit. La landing acepta `actionId` opcional para acciones rápidas y conserva texto como compatibilidad temporal; la selección vigente de Sucursal, servicio, profesional, fecha y horario prefiere el ID estable.

El PR 4 quedó completado en `4cf4397`: elimina la recursión de acciones, centraliza el teléfono de handoff y evita llamadas del widget a `/handoff` durante la captura de datos.

El PR 5 queda implementado en el commit local `fix: coordinate WhatsApp bot handoff with inbox mode`. Para WhatsApp `ACCOUNT` con `TENANT_BOOKING`, `ConversationThread.mode` es la autoridad de pausa: `HANDOFF_REQUESTED`, `HUMAN_ACTIVE` y `RESOLVED` silencian el asistente para Meta y WAHA; `resolve` no lo reactiva. Sólo `return-to-bot` reabre `WAITING_USER`; recupera el paso de reserva guardado si es reanudable o inicia `STARTED` si no lo es. `HANDED_TO_HUMAN` continúa como compatibilidad legacy. El bot `PLATFORM`, el provider elegido y los contratos HTTP no cambiaron.

El handoff iniciado por WhatsApp actualiza thread y sesión, registra razón/pausa y notifica una vez. Meta y WAHA vuelven a comprobar el modo justo antes de enviar. Persiste una ventana entre esa lectura y la llamada al proveedor, documentada para el corte posterior de atomicidad/outbox. La focal `communications.conversations-scope.test.ts` aprobó 10/10 sobre `barberia_manager_test`, sin mensajes reales a proveedores.

El PR 6 queda implementado en el commit local `fix: make landing handoff transition atomic`: el handoff de landing agrupa thread, mensaje OUTBOUND de confirmación y notificación in-app en una transacción Prisma. El helper de mensajes y el de notificaciones reciben el mismo `tx`; no ejecutan transporte WAHA/Meta ni efectos externos. La inyección de fallo sobre cada persistencia demuestra rollback y respuesta HTTP 500. No incorpora idempotencia.

El PR 7 queda implementado localmente y pendiente de commit: `BookingOperation` usa la identidad `(barberiaId, origin, operationKey)`, guarda fingerprint, estado y `turnoId` nullable. El asistente de landing conserva un `requestId`; el asistente ACCOUNT toma el identificador durable del inbound y lo acota por `whatsappChannelId`, por lo que Meta y WAHA no comparten operaciones aunque coincida su identificador externo. La reserva y sus efectos persistidos se completan junto a la operación en una transacción; el bloqueo por clave devuelve el replay y el bloqueo profesional/día revalida la agenda frente a operaciones distintas. No hay transporte de proveedores en este corte.

## Resultado

La épica WAHA está completa: WAHA-001..006 en DONE y committeados. Meta WhatsApp
Business Platform y WAHA (self-hosted) coexisten como providers de WhatsApp, sin
degradar Meta Cloud. El canal `PLATFORM` (institucional) permanece en Meta; el
canal `ACCOUNT` (salón) puede usar Meta o WAHA.

## Arquitectura final implementada

- `WhatsAppChannel.provider` (`META_CLOUD` | `WAHA`) selecciona el provider por canal.
- Registry de providers en `communication-providers.service.ts`: `sendTextMessage`
  con conexión resuelta por canal.
- Envío saliente: `META_CLOUD` vía Graph API; `WAHA` vía `POST /api/sendText` (WAHA-002).
- Webhook entrante: Meta `/whatsapp/webhook` (HMAC) y WAHA `/communications/waha/webhook`
  (header `X-Api-Key`) (WAHA-003).
- Gestión de sesiones WAHA: start / QR / status / stop (WAHA-004), consumida por la UI
  superadmin (WAHA-005).
- Piloto: registro de canal WAHA + runbook (WAHA-006).

Commits: `ca2f874` (WAHA-001), `dedc095` (WAHA-002), `3522c89` (WAHA-003),
`909efa3` (WAHA-004), `3ca87d0` (WAHA-005), `77a1325` (WAHA-006).

## Qué quedó listo para el piloto

- Registrar un canal WAHA por cuenta (superadmin).
- Iniciar sesión, mostrar QR de vinculación, consultar estado y detener sesión.
- Runbook de piloto entregado en WAHA-006.

## Qué requiere configuración operativa real antes de usar WAHA

- `WAHA_API_URL` y `WAHA_API_KEY` (instancia WAHA self-hosted, versión pineada).
- Motor de WAHA elegido; integración no oficial (riesgo de bloqueo de número documentado).
- Número real del salón vinculado vía QR (no el institucional).
- `WAHA_WEBHOOK_URL` apuntando al endpoint WAHA del API.

## Known issues (deuda no bloqueante)

- KI-001: `communications.whatsapp-owner` unique `phoneNumberId` por polución de la DB de tests.
- KI-002: `system.whatsapp` `externalMessageId` fijo colisiona entre runs.
- KI-003: `test:agent` / `npm test` bloqueados por el guard anti-AI de Prisma Migrate.

## Backlog estratégico (separado, pendiente de decisión humana)

5 oportunidades `PROPOSED` en `.agent/strategic/opportunities.md`
(STRATEGIC-001/003/004/006/007). No forman parte de la épica WAHA; requieren
priorización/promoción humana para abrir una nueva épica.

## Fuentes

- [03-arquitectura-objetivo.md](../03-arquitectura-objetivo.md)
- [02-estado-actual-confirmado.md](../02-estado-actual-confirmado.md)


## PR 8 — Piloto WAHA de recuperación implementado localmente

La migración `20260909130000_add_waha_webhook_recovery_and_outbound_delivery` agrega leases de 60 segundos, backoff acotado y estados persistentes para webhooks (`RECEIVED`, `PROCESSING`, `PROCESSED`, `FAILED`), entregas (`PENDING`, `SENDING`, `SENT`, `FAILED`, `UNKNOWN`) y `BookingOperation`. El endpoint WAHA sólo autentica, persiste y entrega el evento a `claimAndProcessWebhookEvent`; el scheduler selecciona candidatos y usa la misma reclamación CAS. El dueño del lease es el único que puede finalizar, y un fallo queda recuperable. El dominio procesa desde el payload durable; `PROCESSED` requiere que los efectos y la entrega durable existan.

`UNKNOWN` no se reintenta automáticamente. Los eventos `message.any` y `message.ack` sólo van al reconciliador: un `fromMe=true` nunca entra al asistente. La reconciliación requiere una única coincidencia por sesión, destinatario, contenido y ventana temporal; las acciones tenant-scoped `mark-sent`, `retry` y `discard` registran auditoría y compiten mediante transición condicionada. La entrega WAHA se persiste antes del transporte.

`WAHA_API_KEY` autentica sólo las llamadas salientes de TurnoGestor a WAHA. Si se configura `WHATSAPP_HOOK_HMAC_KEY`, `X-Webhook-Hmac` válido sobre el cuerpo raw es obligatorio; no existe fallback. Sin HMAC, `X-Api-Key` conserva temporalmente compatibilidad. `POST /api/sendText` no admite una idempotency key controlada por TurnoGestor. El cliente actual no implementa consulta de mensajes; su disponibilidad depende del engine y configuración.

Validación local sobre `barberia_manager_test`: `communications.waha-webhook.test.ts` y `communication-webhook-recovery.test.ts` aprobaron 10/10, incluida firma HMAC, no fallback, `fromMe`, CAS concurrente y retry de `FAILED`; `public.turno-only.test.ts` aprobó 10/10, incluido replay, carrera y rollback de reservas. Pendiente de piloto: configurar `WHATSAPP_HOOK_HMAC_KEY` antes de exigir HMAC en producción y observar reconciliaciones reales; Meta queda fuera de este corte.

## PR 9 — Gestión de reservas ACCOUNT

WAHA y Meta `ACCOUNT` comparten el asistente y ahora delegan cancelación y reprogramación a `booking-lifecycle.service`. La operación usa el identificador durable del inbound como clave, conserva el mismo `Turno` al reprogramar y devuelve texto de confirmación sólo para `CONFIRMADO`; una solicitud `PENDIENTE` comunica que espera aprobación. Meta `PLATFORM` sigue fuera del alcance.

## PR 10 — Notificaciones de Turno por conexión ACCOUNT

Las notificaciones transaccionales persisten una intención antes de transporte y usan sólo el canal `ACCOUNT` de la barbería. WAHA conserva `UNKNOWN`, leases y reconciliación del piloto; Meta queda bloqueado fuera de la ventana de texto libre con `META_TEMPLATE_REQUIRED_NOT_CONFIGURED`: este servicio no implementa envío de templates, y cargar metadata no lo habilita. No se usa el número institucional `PLATFORM` como fallback. La receta anterior de configurar un template en la conexión queda retirada por la auditoría del 2026-09-22; ese transporte requiere implementación y validación en otro alcance.
