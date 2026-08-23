# WAHA-003 — Reviewer report

Fecha: 2026-08-23
Veredicto: APPROVED

## Qué validé
- **Ruta `POST /api/communications/waha/webhook`**: auth `X-Api-Key` contra `env.WAHA_API_KEY` (sin key → 503 `WAHA_MISSING_CONFIGURATION`; ausente/incorrecto → 401 `WAHA_WEBHOOK_UNAUTHORIZED` + audit `WAHA_WEBHOOK_REJECTED`). Sin GET (correcto, WAHA no tiene handshake). Reusa el parser de `rawBody`/JSON del bloque `whatsappApp`.
- **`resolveIncomingWhatsAppChannelByWahaSessionId`**: `findFirst` por `wahaSessionId` (correcto: campo es `@@index` no-unique en WAHA-001), valida `provider === 'WAHA'` y exige `WAHA_API_URL`. Errores con `name`: `WHATSAPP_CHANNEL_NOT_FOUND`, `WHATSAPP_CHANNEL_WRONG_PROVIDER`, `WAHA_MISSING_CONFIGURATION`.
- **Normalización/ingesta WAHA**: `extractIncomingWahaEvents` (message fromMe=false → MESSAGE_TEXT con text/externalId/phoneNumber derivado; fromMe=true → 0; sin body → 0; `session.status` y otros → evento status sin thread). `ingestWahaWebhook` reusa `resolveConversationContext`/`upsertConversationThread`/`persistConversationMessage` con `provider: 'WAHA'`; dedupe top-level por `rawBody` (namespace propio) y por evento con `wahaSessionId`; `externalMessageId = sessionId:payload.id` para no colisionar el `@unique` cross-sesión.
- **Provider parametrizado**: `recordRawWhatsAppWebhookEvent` y `recordIncomingWhatsAppWebhookEvent` con default `META_CLOUD` intacto; `buildIncomingWhatsAppEventDedupeKey` mantiene prefijo idéntico sin namespace → rama Meta sin cambio.
- **Réplica ACCOUNT WAHA**: despacha por `sendConversationTextMessage` con `provider: 'WAHA'` (el dispatch por `channel.provider` de WAHA-002 se confirma) y `to = thread.externalContactId` (= `payload.from` con `@c.us`), preservado por `toWahaChatId` (verificado en `communication-providers.service.ts:137`). Sin `META_CLOUD` hardcodeado en la réplica.
- **Aislamiento multi-tenant**: contexto por canal resuelto (ownerType ACCOUNT → `accountId`/`barberiaId` del canal); `externalContactKey` incluye provider+canal, sin cruce entre tenants ni con Meta.

## Validaciones corridas por mí
- `npm run build -w @barberos/api`: **exit 0**.
- Focales unitarios `conversation-engine.waha.service.test.ts`: **9/9**.
- Ruta `communications.waha-webhook.test.ts`: **5/5** (503/401/401/status-200/mensaje-200 end-to-end).
- Regresión `communication-providers.service.test.ts` + `integrations.meta.test.ts`: **18/18**.
- `system.whatsapp.test.ts`: **12/14** con 2 fallos **pre-existentes** (`platform/diagnostic` y `platform/checklist`), diagnosticados como KI-002: `externalMessageId` fijo `'wamid-outbound-1'` colisiona entre runs (P2002) porque `cleanupFixture` no borra `conversationMessage`/`conversationThread`, dejando canal PLATFORM huérfano. Mismo root cause que KI-001 (sin reset determinista de DB de tests). No toca archivos de WAHA-003 ni los endpoints `system.ts`/checklist.

## Bloqueantes
Ninguno. No hay regresión de la rama Meta Cloud (GET/POST `/whatsapp/webhook` + firma HMAC) ni cambio de alcance.

## Siguiente paso sugerido al Supervisor
Definir WAHA-004 (gestión de sesiones/QR/estado), que consume los eventos `session.status` ya registrados como raw/status.
