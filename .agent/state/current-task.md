# Current Task

ID: WAHA-003

Estado: BUILD (definido por Supervisor, listo para Builder)

Objetivo:
Ingesta de webhook entrante WAHA: recibir mensajes de WhatsApp vía WAHA, normalizarlos a la máquina de conversación existente y persistirlos con `provider = 'WAHA'`, sin degradar la rama Meta Cloud (webhook `/whatsapp/webhook` y firma HMAC).

Alcance (mínimo):
1. Ruta nueva `POST /api/communications/waha/webhook` (en el mismo bloque de registro de `communications.ts` que ya captura `rawBody`/JSON), con autenticación por header `X-Api-Key`:
   - Compara `X-Api-Key` contra `env.WAHA_API_KEY`.
   - Sin `WAHA_API_KEY` configurado → 503 `WAHA_MISSING_CONFIGURATION`.
   - Header ausente o distinto → 401 `WAHA_WEBHOOK_UNAUTHORIZED` (audit log `WAHA_WEBHOOK_REJECTED`).
   - WAHA no tiene handshake GET (sin verify token); no agregar GET.
2. `whatsapp-channel.service.ts`: agregar `resolveIncomingWhatsAppChannelByWahaSessionId(sessionId)`:
   - `findUnique` por `wahaSessionId` (campo ya agregado en WAHA-001); valida que el canal sea `provider === 'WAHA'`.
   - Errores con `name`: `WHATSAPP_CHANNEL_NOT_FOUND` (sin canal), `WHATSAPP_CHANNEL_WRONG_PROVIDER` (canal no-WAHA con esa session), `WAHA_MISSING_CONFIGURATION` (falta `WAHA_API_URL`).
   - Devuelve `ResolvedWhatsAppChannel`.
3. `conversation-engine.service.ts`: función de normalización WAHA (ej. `extractIncomingWahaEvents(payload)`) y flujo de ingesta dedicado (ej. `ingestWahaWebhook`) que reusa los helpers compartidos `resolveConversationContext`, `upsertConversationThread`, `persistConversationMessage` pasando `provider: 'WAHA'`:
   - Evento `message` con `payload.fromMe === false` y `payload.body` string → `IncomingWhatsAppEvent { kind:'message', eventType:'MESSAGE_TEXT', externalId: payload.id, whatsappContactId: payload.from, phoneNumber: derive(payload.from), text: payload.body, occurredAt: parse(payload.timestamp), actorKind:'CLIENTE' }`.
   - `payload.fromMe === true` → descartar (eco de envío propio), sin crear thread.
   - `session.status` y otros eventos (`message.ack`, `message.revoked`, …) → registrar como evento raw/status, **sin** crear thread (el ciclo de vida de sesión es WAHA-004).
   - Dedupe: top-level por fingerprint `rawBody` con namespace propio (`communications.whatsapp.waha.webhook.delivery.<sha256>`); dedupe por evento incluyendo `wahaSessionId` para evitar colisión de `payload.id` entre sesiones.
   - Resolución de canal por `wahaSessionId` (campo `session` del payload), no por `phoneNumberId`.
4. Parametrizar `provider` en los helpers de persistencia que hoy lo hardcodean a `META_CLOUD` (mínimo `recordRawWhatsAppWebhookEvent` y `recordIncomingWhatsAppWebhookEvent`), sin cambiar el default de la ruta Meta.
5. Respuesta del asistente de reservas: en el flujo de ingesta de un canal ACCOUNT WAHA, la réplica ya despacha por `channel.provider` vía `existingThread.whatsappChannelId` (WAHA-002). Verificar que no quede `provider: 'META_CLOUD'` hardcodeado en esa réplica y que el `to` (`payload.from`, con `@c.us`) sea preservado por `toWahaChatId`.

Fuera de alcance:
- Ciclo de vida de sesión/QR (WAHA-004), UI (WAHA-005), piloto (WAHA-006).
- Refactor del modelo PLATFORM/ACCOUNT ni de la rama `META_CLOUD`.
- Media, mensajes interactivos, Template API.
- Persistir `WAHA_*` en DB cifrada.

Archivos probables:
- apps/api/src/modules/communications.ts
- apps/api/src/services/conversation-engine.service.ts
- apps/api/src/services/whatsapp-channel.service.ts
- apps/api/src/services/communication-providers.service.test.ts (o test focal nuevo)
- apps/api/src/modules/*.test.ts (test focal del webhook WAHA, sin DB)

Decisiones técnicas a documentar por Builder en el reporte:
- Contrato de webhook WAHA: eventos planos `{ event, session, payload }` (no `entry[].changes[]` de Meta). Campo de texto en `payload.body`, remitente en `payload.from` (`<digits>@c.us`), id en `payload.id`, timestamp unix en `payload.timestamp`.
- Auth de webhook reutiliza `WAHA_API_KEY` (header `X-Api-Key`). Si el piloto requiere un webhook key distinto al API key de salida, registrarlo como divergencia para la etapa de configuración; no inventar una variable nueva en esta tarea.

Tests focales (unitarios, sin DB):
- `extractIncomingWahaEvents`: evento `message` fromMe=false → 1 evento MESSAGE_TEXT con `text`, `externalId`, `phoneNumber` derivado; fromMe=true → 0 eventos; `session.status` → evento status sin thread.
- `resolveIncomingWhatsAppChannelByWahaSessionId` (mock prisma): sin canal → `WHATSAPP_CHANNEL_NOT_FOUND`; canal no-WAHA → `WHATSAPP_CHANNEL_WRONG_PROVIDER`; sin `WAHA_API_URL` → `WAHA_MISSING_CONFIGURATION`.
- Webhook route: `X-Api-Key` válido → 200; ausente/incorrecto → 401; sin `WAHA_API_KEY` → 503.
- `recordIncomingWhatsAppWebhookEvent` con `provider:'WAHA'` persiste `provider` correcto.
- Sin regresión: `integrations.meta` (8/8), `system.whatsapp` (14/14) y focales de WAHA-001/002 (10/10).

Criterios de aceptación (DoD):
- Mensaje entrante WAHA normalizado y persistido de punta a punta con `provider:'WAHA'`, thread reutilizado por contacto y réplica del asistente despachando por WAHA.
- Rama Meta Cloud (GET/POST `/whatsapp/webhook`, firma HMAC) sin cambio de comportamiento.
- Tests focales verdes + `npm run build -w @barberos/api` exit 0.
- Sin migración de esquema (se reusa `wahaSessionId` de WAHA-001).

Siguiente agente:
Builder → Reviewer → Supervisor.

Permitido:
- editar communications.ts, conversation-engine.service.ts, whatsapp-channel.service.ts y tests focales.
- `npm run build -w @barberos/api` y correr tests focales.

Prohibido:
- deploy; push; commit (salvo autorización expresa); migraciones productivas.
- tocar la rama `META_CLOUD` ni el webhook Meta existente.
- implementar sesiones, QR/UI o piloto (WAHA-004..006).
- relajar autenticación del webhook (debe exigir `X-Api-Key`).
