# WAHA-004 — Reviewer report

Fecha: 2026-08-23
Review: **APPROVED**
Estado: DONE · currentAgent: Supervisor
(El commit lo ejecuta el Orchestrator, no el Reviewer.)

## Alcance revisado

Diff completo de WAHA-004: `waha-session.service.ts` (nuevo), `whatsapp-channel.service.ts`,
`conversation-engine.service.ts`, `system.ts` y los tres archivos de test focales.

## Verificación propia (no sólo reporte del Builder)

| Check | Resultado |
| --- | --- |
| `npm run build -w @barberos/api` | exit 0 (tsc sin errores) |
| Focales WAHA-004 (`waha-session.service`, `system.waha-session`, `communications.waha-webhook`) | **29/29** |
| Regresión (`communication-providers`, `conversation-engine.waha`, `integrations.meta`, `system.whatsapp`) | **41/41** |
| `git diff -- apps/api/prisma/` | vacío → sin migración, coherente con el DoD |

## Puntos validados

- **Contrato WAHA**: `POST /api/sessions/start` con `{ name, config }`, `GET /api/sessions/{session}`,
  `GET /api/sessions/{session}/qr`, `POST /api/sessions/{session}/stop`. `session` va con
  `encodeURIComponent`. Documentado en el reporte del Builder, incluida la alternativa `DELETE`.
- **Mapeo de estados** en `updateWhatsAppChannelSessionState`: `WORKING`→`CONECTADO` +
  `connectedAt` sólo si no existía + `disconnectedAt=null`; `STOPPED`/`FAILED`→`DESCONECTADO` +
  `disconnectedAt`; el resto sólo toca `wahaSessionState`. Coincide con lo pedido.
- **Webhook**: en `ingestWahaWebhook` la actualización ocurre después de persistir el evento raw,
  sólo para `WAHA_SESSION*` con estado conocido y canal resuelto. No crea thread (test lo asserta
  con `conversationThread.findFirst` en null) y sin canal no falla el webhook (comportamiento
  WAHA-003 intacto). La rama Meta Cloud no fue tocada.
- **Auth**: las cuatro rutas usan `systemAccess` = `[requireAuth, requireSuperadmin]`, igual que el
  resto de `/system/communications/whatsapp/channels`. Cubierto con 401 sin token y 403 para owner.
- **Errores**: `WHATSAPP_CHANNEL_NOT_FOUND`→404, `WHATSAPP_CHANNEL_WRONG_PROVIDER`→400,
  `WAHA_MISSING_CONFIGURATION` y `WAHA_SESSION_*_FAILED`→503. Un `name` no mapeado se re-lanza
  en vez de devolver un 503 genérico.
- **Seguridad del QR**: se devuelve como data URL al superadmin, no se persiste (test asserta
  `wahaSessionState` en null tras pedir el QR) ni se escribe en audit log. `X-Api-Key` se toma de
  `env` y no aparece en respuestas.
- **Multi-tenant**: `getWhatsAppChannelById` sólo lee de DB (sin fallback legacy), así que el `id`
  usado en el `update` siempre es un canal real; no hay superficie de cruce entre barberías.
- **Coherencia con WAHA-002**: mismo criterio de `WAHA_API_URL` obligatorio y `WAHA_API_KEY`
  opcional, y mismo `WAHA_MISSING_CONFIGURATION` cuando falta `wahaSessionId`.
- **Sin scope creep**: no hay UI (WAHA-005), ni polling, ni multi-instancia, ni cambios de schema.

## Observaciones no bloqueantes (no requieren acción en WAHA-004)

1. `toMaskedWhatsAppChannel` no expone `wahaSessionState`/`wahaInstanceId`; las rutas los devuelven
   aparte en `session`. Si WAHA-005 los necesita en el canal enmascarado, es trabajo de esa tarea.
2. La comparación contra `WAHA_SESSION_STATES` es case-sensitive; WAHA reporta en mayúsculas, así
   que hoy no afecta.
3. `sendWahaSessionError(reply: any, …)` usa `any` por conveniencia; nit de estilo.

## Known issues

- KI-001 y KI-002 siguen abiertos y no bloquean (fallos de polución de la DB de tests, ajenos).
- **KI-003 registrado (NON_BLOCKING)**: el guard anti-AI de Prisma Migrate bloquea
  `npm run test:agent` (`migrate reset`) y `npm run test` (`pretest` → `db push`). No ejecuté
  ninguna operación destructiva; validé con
  `npx tsx src/scripts/run-api-tests.ts <archivos>` desde `apps/api`, que aplica los overrides de
  test-env (`barberia_manager_test`) sin resetear ni pushear schema. Sirve mientras no haya cambios
  de schema; destrabar el reset determinista requiere consentimiento explícito del usuario.

## Siguiente paso sugerido al Supervisor

WAHA-005 — UI de QR y estado de sesión en el panel system, consumiendo
`POST /waha/start`, `GET /waha/qr`, `GET /waha/status` y `POST /waha/stop`.
Aplicar la política UI (`docs/evolucion-turnogestor/12-politica-ui-no-paginas-chorizo.md`) y
declarar patrón de composición antes de implementar.
