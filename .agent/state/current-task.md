# Current Task

ID: WAHA-004

Estado: BUILD (definido por Supervisor, listo para Builder)

Objetivo:
Gestión del ciclo de vida de sesiones WAHA en backend: iniciar sesión, obtener QR de vinculación, consultar estado y detener sesión, persistiendo el resultado en `WhatsAppChannel` (`wahaSessionState`, `wahaInstanceId`, `status`, timestamps). Además, consumir los eventos `session.status` del webhook WAHA (ya persistidos como evento raw en WAHA-003) para actualizar el estado del canal **sin crear threads**.

Alcance (mínimo):
1. Servicio nuevo `apps/api/src/services/waha-session.service.ts` con un cliente HTTP WAHA mínimo (usa `env.WAHA_API_URL` + `env.WAHA_API_KEY`, header `X-Api-Key`):
   - `startWahaSession({ channelId, requestedByUserId })`: resuelve el canal por id (debe ser `provider === 'WAHA'` y tener `wahaSessionId`); llama `POST {WAHA_API_URL}/api/sessions/start` con `{ name: wahaSessionId, config }`; persiste `wahaInstanceId` (si WAHA lo devuelve), `wahaSessionState` con el estado reportado, y transiciona `status`/`connectedAt` sólo cuando WAHA reporte `WORKING`. Registra audit log (`WAHA_SESSION_STARTED`).
   - `getWahaSessionQr({ channelId })`: llama `GET {WAHA_API_URL}/api/sessions/{session}/qr`; devuelve el QR como data URL (`image/png` base64) sin persistirlo en DB.
   - `getWahaSessionState({ channelId })`: llama `GET {WAHA_API_URL}/api/sessions/{session}`; devuelve estado normalizado (`status`, `instanceId`, `me`/phone si está disponible).
   - `stopWahaSession({ channelId, requestedByUserId })`: llama `POST {WAHA_API_URL}/api/sessions/{session}/stop` (o `DELETE /api/sessions/{session}` si el Builder lo documenta); actualiza el canal a `DESCONECTADO`, `wahaSessionState='STOPPED'`, `disconnectedAt`, y registra audit log (`WAHA_SESSION_STOPPED`).
   - Errores con `name` consistente y reutilizando los ya existentes: `WAHA_MISSING_CONFIGURATION` (falta `WAHA_API_URL`/`WAHA_API_KEY`), `WHATSAPP_CHANNEL_NOT_FOUND`, `WHATSAPP_CHANNEL_WRONG_PROVIDER`, `WAHA_SESSION_START_FAILED` / `WAHA_SESSION_STOP_FAILED` / `WAHA_SESSION_STATE_FAILED`.
2. Consumo de `session.status` en el webhook: en `ingestWahaWebhook` (`conversation-engine.service.ts`), para los eventos de estado (`WAHA_SESSION.STATUS` y similares de `extractIncomingWahaEvents`), además de persistir el evento raw (comportamiento WAHA-003), actualizar `wahaSessionState` del canal resuelto por `wahaSessionId`:
   - `WORKING` → canal `CONECTADO` (con `connectedAt` si no existía) y `wahaSessionState='WORKING'`.
   - `STOPPED`/`FAILED` → canal `DESCONECTADO` (con `disconnectedAt`) y `wahaSessionState` correspondiente.
   - Otros estados (`STARTING`, `SCAN_QR_CODE`) → sólo `wahaSessionState`.
   - Si el canal no existe, persistir sólo el evento raw y NO fallar el webhook (mismo comportamiento tolerante que WAHA-003).
   - No crear thread en ningún caso de evento de estado.
3. Rutas nuevas (auth `systemAccess` = requireAuth + requireSuperadmin, coherente con el resto de `/system/communications/whatsapp/channels`), en `apps/api/src/modules/system.ts`:
   - `POST /system/communications/whatsapp/channels/:channelId/waha/start`
   - `GET  /system/communications/whatsapp/channels/:channelId/waha/qr`
   - `GET  /system/communications/whatsapp/channels/:channelId/waha/status`
   - `POST /system/communications/whatsapp/channels/:channelId/waha/stop`
   - (validar `:channelId` con zod; devolver el canal enmascarado `toMaskedWhatsAppChannel` o el estado/QR según corresponda; mapear errores con `name` a códigos HTTP correctos: 404 / 400 / 503).
4. Sin migración de esquema: `wahaSessionId`, `wahaInstanceId`, `wahaSessionState` ya existen en `WhatsAppChannel`.

Fuera de alcance:
- UI de QR/estado (WAHA-005), piloto (WAHA-006).
- Polling automático de QR o reconnect en background.
- Configuración avanzada de instancia WAHA ni multi-instancia.
- Persistir `WAHA_*` en DB cifrada.

Archivos probables:
- apps/api/src/services/waha-session.service.ts (nuevo)
- apps/api/src/services/whatsapp-channel.service.ts (agregar helper `updateWahaChannelSessionState`/`updateWhatsAppChannelSession` si aplica)
- apps/api/src/services/conversation-engine.service.ts (consumir `session.status` para actualizar estado)
- apps/api/src/modules/system.ts (rutas)
- apps/api/src/services/waha-session.service.test.ts (nuevo, fetch mockeado, sin DB)

Decisiones técnicas a documentar por Builder en el reporte:
- Contrato exacto de los endpoints WAHA usados (start/status/qr/stop) y mapeo de estados (`WORKING`→CONECTADO, `STOPPED`/`FAILED`→DESCONECTADO, `STARTING`/`SCAN_QR_CODE`→sólo `wahaSessionState`).
- Forma de exponer el QR al cliente (data URL base64) sin persistirlo en DB ni en logs.
- Confirmar si `stop` usa `POST /api/sessions/{session}/stop` o `DELETE /api/sessions/{session}` en la versión de WAHA integrada.

Tests focales (unitarios, mock fetch, sin DB):
- `startWahaSession`: canal WAHA con sesión → llama WAHA y persiste estado; sin `WAHA_API_URL` → `WAHA_MISSING_CONFIGURATION`; canal no-WAHA → `WHATSAPP_CHANNEL_WRONG_PROVIDER`; canal inexistente → `WHATSAPP_CHANNEL_NOT_FOUND`.
- `getWahaSessionQr` / `getWahaSessionState`: normalizan respuesta de WAHA.
- `stopWahaSession`: actualiza canal a `DESCONECTADO` con `wahaSessionState='STOPPED'`.
- `session.status` en `ingestWahaWebhook`: actualiza `wahaSessionState` y NO crea thread; sin canal → persiste sólo evento raw sin error.
- Rutas: start/status/qr/stop con auth superadmin (401 sin auth, 404 canal inexistente, 503 sin configuración WAHA).
- Sin regresión: focales WAHA-001/002/003, `integrations.meta` (8/8), `system.whatsapp` (14/14, salvo KI-001/KI-002 pre-existentes ya registrados).

Criterios de aceptación (DoD):
- Start/stop/status/QR de sesión WAHA funcionan contra WAHA y persisten `wahaSessionState`/`status`/timestamps en `WhatsAppChannel`.
- Eventos `session.status` del webhook actualizan el estado del canal sin crear threads y sin degradar la ingesta de mensajes.
- Sin migración de esquema; rama Meta Cloud sin cambio de comportamiento.
- `npm run build -w @barberos/api` exit 0 + tests focales verdes.

Siguiente agente:
Builder → Reviewer → Supervisor.

Permitido:
- crear/editar `waha-session.service.ts`, `whatsapp-channel.service.ts`, `conversation-engine.service.ts`, `system.ts` y tests focales.
- `npm run build -w @barberos/api` y correr tests focales.

Prohibido:
- deploy; push; commit (salvo autorización expresa); migraciones productivas.
- implementar UI QR/estado (WAHA-005) ni piloto (WAHA-006).
- relajar la auth de las rutas (debe ser superadmin).
- persistir el QR o credenciales WAHA en DB en texto plano.
