# Línea 19 — Canal WhatsApp y provider

Estado: **COMPLETADA**

Última actualización: 2026-08-23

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
