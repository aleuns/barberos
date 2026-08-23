# WAHA-006 — Reviewer report

Fecha: 2026-08-23
Veredicto: **APPROVED**

## Revisado

- `createWahaChannel` (`whatsapp-channel.service.ts`): provider `WAHA`, `wahaSessionId` obligatorio/no vacío (`trim` + `WAHA_CHANNEL_SESSION_ID_REQUIRED`), dedupe por `findFirst` (`WAHA_CHANNEL_DUPLICATE_SESSION_ID`), `status='NO_CONECTADO'`, `phoneNumberId`/`wabaId` en `null` (no colisiona con `@unique`), `ownerType`/`useCase` por defecto (`ACCOUNT`→`TENANT_BOOKING`, `PLATFORM`→`PLATFORM_COMMERCIAL`), audit `WAHA_CHANNEL_CREATED` con `entityType='WhatsAppChannel'`, retorno `MaskedWhatsAppChannel`. No reutiliza `upsertAccountWhatsAppChannel` (correcto: dedupe por `phoneNumberId`/`wabaId` no aplica a WAHA).
- Ruta `POST /system/communications/whatsapp/channels/waha` (`system.ts`): bajo `systemAccess` (`requireAuth` + `requireSuperadmin`), zod con `wahaSessionId` obligatorio, `400` sin/vacío/duplicado con `error.name`, `401`/`403`, `201` + `{ ok:true, channel }`. Patrón de errores consistente con WAHA-004/import-legacy. Sin conflicto de rutas con `:channelId/waha/*`.
- Runbook `docs/runbooks/piloto-waha.md`: instancia+`WAHA_API_URL`/`WAHA_API_KEY`, registro, QR desde `SystemWhatsAppSessionsPage`, webhook `X-Api-Key`, validación E2E y divergencias WAHA-003/WAHA-004.
- Sin cambios en `prisma/` (sin migración), sin tocar `upsertAccountWhatsAppChannel` ni import-legacy.

## Verificado por el Reviewer

- `npm run build -w @barberos/api` → **exit 0**.
- Focales **11/11** verdes: unit `whatsapp-channel.waha-pilot.test.ts` 4/4 y ruta `system.waha-pilot.test.ts` 7/7 (401/403/400/201/persistencia/audit/PLATFORM).
- Regresión de superficie: 60/62, con 2 fallos pre-existentes **KI-002** (no bloquean).

## Bloqueantes

Ninguno.

## Siguiente paso

Épica WAHA completa (WAHA-001..006). Supervisor decide próxima tarea/épica o cierre; commit de WAHA-006 a cargo del Orchestrator.
