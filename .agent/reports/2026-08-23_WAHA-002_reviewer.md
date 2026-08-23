# WAHA-002 — Reviewer report

Fecha: 2026-08-23
Veredicto: APPROVED

## Verificación por punto
- **env + .env.example** — OK. `WAHA_API_URL` (`z.string().url().optional()`) y `WAHA_API_KEY` (`z.string().min(1).optional()`) en schema y export de `env`; documentadas en `.env.example` bajo sección `WhatsApp / WAHA`.
- **wahaProvider.sendTextMessage real** — OK. Sin `wahaRuntimeOverride` → `WAHA_MISSING_CONFIGURATION`; `toWahaChatId` deriva `@c.us`/conserva `@c.us`/`@g.us`; `POST {apiUrl}/api/sendText` con `X-Api-Key` sólo si hay `apiKey`; no-OK → `WAHA_SEND_FAILED`; OK → `{accepted, externalMessageId: body.id ?? body.message?.id ?? null, externalRecipientId: body.key?.remoteJid ?? chatId}`.
- **resolveOutgoingWahaRuntimeByChannelId** — OK. Valida canal existente (`WHATSAPP_CHANNEL_NOT_FOUND`), `status === 'CONECTADO'` (`WHATSAPP_CHANNEL_INACTIVE`), `wahaSessionId` presente y `WAHA_API_URL` en env (`WAHA_MISSING_CONFIGURATION`). Devuelve `{channel, provider:'WAHA', sessionId, instanceId, apiUrl, apiKey}`.
- **Dispatch por provider en sendConversationTextMessage** — OK. `channel.provider === 'WAHA'` (campo `provider` ya existente en el modelo, default `META_CLOUD`) → runtime WAHA + `wahaRuntimeOverride`; rama `else` reproduce exactamente la ruta Meta anterior. Se conservan validación de `requiredOwnerType`, guardado de thread/mensaje y audit log.
- **Sin regresión Meta Cloud** — OK. Rama `META_CLOUD` y shape del override Meta intactos; default (`provider` null) sigue resolviendo a META_CLOUD.

## Validaciones ejecutadas por Reviewer
- Tests focales `communication-providers.service.test.ts`: **10/10 pass**.
- Build `npm run build -w @barberos/api`: **exit 0**.
- Regresión `integrations.meta.test.ts` + `system.whatsapp.test.ts`: **22/22 pass**.

## Fallos DB-backed: confirmados pre-existentes
Los fallos de `communications.whatsapp-owner.test.ts` (`Unique constraint failed on the fields: (phoneNumberId)`) son ajenos a WAHA-002: misma causa raíz pre-existente confirmada en WAHA-001 (polución de la DB de tests), y ninguna ruta modificada por WAHA-002 participa de esos tests. Recomiendo tratarlos en una tarea separada de aislamiento de tests.

## Conclusión
DoD cumplido: envío de texto WAHA de punta a punta, rama Meta Cloud sin cambio de comportamiento, tests focales verdes + build OK, `WAHA_*` documentado.

Siguiente: Supervisor define WAHA-003 (webhook entrante).
