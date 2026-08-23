# Piloto WAHA — Runbook de puesta en marcha y validación

Estado: **LISTO PARA PILOTO** (epic WAHA, WAHA-001..006)

## Objetivo

Dejar operativa la integración con una instancia [WAHA](https://waha.devlike.pro/) (WhatsApp HTTP API) para el piloto: registrar un canal WAHA desde el panel superadmin, emparejar el QR desde la UI, registrar el webhook de mensajes entrantes y validar el flujo end-to-end (mensaje entrante persistido y envío saliente real).

Este runbook asume que el API ya tiene desplegados los cambios de WAHA-001..006 (provider registry, envío, webhook, sesiones, UI de QR y registro de canal WAHA).

## Alcance y limitaciones del piloto

- El canal WAHA se registra con un `wahaSessionId` libre (identifica la sesión dentro de la instancia WAHA).
- Los canales WAHA **no** usan `phoneNumberId`, `wabaId`, ni access token de Meta; esos campos quedan `null` y el canal arranca `status='NO_CONECTADO'`.
- No hay polling automático de QR ni reconexión en background en esta etapa: el QR se obtiene a demanda desde la UI y la reconexión se hace iniciando la sesión de nuevo.
- El webhook usa `X-Api-Key` = `WAHA_API_KEY` (ver [Divergencias](#divergencias-y-notas-registradas)).

## Prerrequisitos

1. Superadmin habilitado (para las rutas `/api/system/...`).
2. Instancia WAHA alcanzable desde el API.
3. Variables de entorno del API configuradas:
   - `WAHA_API_URL`: base URL de la instancia WAHA (ej. `http://localhost:3000` en local, o la URL interna del contenedor en producción).
   - `WAHA_API_KEY`: API key que acepta la instancia WAHA (se usa tanto para hablar con WAHA como para autenticar el webhook).

## Paso 1 — Levantar y configurar la instancia WAHA

Levantar una instancia de WAHA Core (o WAHA Plus si el piloto lo requiere) y exponerla donde el API la alcance.

- Verificar que el health check responda, por ejemplo `GET {WAHA_API_URL}/api/health`.
- Configurar el API key de la instancia para que coincida con `WAHA_API_KEY`.
- Anotar la URL base: es el valor de `WAHA_API_URL`.

Con la instancia disponible, verificar desde el API que la configuración está presente:

```bash
# Debe existir WAHA_API_URL. Si falta, las rutas de sesión responden 503 WAHA_MISSING_CONFIGURATION.
curl http://localhost:3000/api/system/communications/whatsapp/status
```

> Nota: WAHA_API_KEY se reutiliza como clave del webhook entrante (divergencia WAHA-003, ver abajo). Si no está configurada, el webhook responde 503.

## Paso 2 — Registrar el canal WAHA desde superadmin

Alta de canal WAHA vía API (WAHA-006). Endpoint superadmin:

```bash
curl -X POST http://localhost:3000/api/system/communications/whatsapp/channels/waha \
  -H "Authorization: Bearer <token-superadmin>" \
  -H "Content-Type: application/json" \
  -d '{
    "wahaSessionId": "salon-piloto",
    "ownerType": "ACCOUNT",
    "useCase": "TENANT_BOOKING",
    "displayPhoneNumber": "+54 9 291 4444509"
  }'
```

Respuesta esperada: `201` con `{ ok: true, channel }`, donde `channel` es el canal enmascarado:

```json
{
  "ok": true,
  "channel": {
    "id": "…",
    "provider": "WAHA",
    "status": "NO_CONECTADO",
    "ownerType": "ACCOUNT",
    "useCase": "TENANT_BOOKING",
    "phoneNumberIdMasked": null,
    "hasStoredAccessToken": false,
    "displayPhoneNumber": "+54 9 291 4444509"
  }
}
```

Errores esperados:

- `400` con `code: WAHA_CHANNEL_SESSION_ID_REQUIRED` si falta o va vacío `wahaSessionId`.
- `400` con `code: WAHA_CHANNEL_DUPLICATE_SESSION_ID` si ese `wahaSessionId` ya está registrado.
- `401`/`403` si el llamador no es un superadmin autenticado.

Para un piloto institucional (canal PLATFORM, sin tenant), usar `"ownerType": "PLATFORM"` y `"useCase": "PLATFORM_COMMERCIAL"`.

Verificar que el canal aparece en el listado:

```bash
curl http://localhost:3000/api/system/communications/whatsapp/channels \
  -H "Authorization: Bearer <token-superadmin>"
```

## Paso 3 — Emparejar el QR desde la UI (WAHA-005)

Con el canal registrado, ir a la UI superadmin:

- Ruta: `/app/sistema/configuraciones/sesiones-whatsapp` (`SystemWhatsAppSessionsPage`).
- La página lista los canales con `provider === 'WAHA'`.

Para cada canal:

1. **Iniciar sesión**: botón *Iniciar* → `POST /api/system/communications/whatsapp/channels/:channelId/waha/start`. Devuelve el estado de la sesión (`SCAN_QR_CODE`, `STARTING`, …).
2. **Obtener QR**: botón *QR* → `GET /api/system/communications/whatsapp/channels/:channelId/waha/qr`. Devuelve `qrDataUrl` (data URL de imagen). Escanear con el WhatsApp del teléfono piloto.
3. **Estado**: botón *Estado* → `GET /api/system/communications/whatsapp/channels/:channelId/waha/status`. Cuando la sesión queda `WORKING`, el canal se actualiza a `CONECTADO` y queda listo para operar.
4. **Detener**: botón *Detener* → `POST /api/system/communications/whatsapp/channels/:channelId/waha/stop`. Deja la sesión `STOPPED` y el canal en `DESCONECTADO`.

Errores de sesión mapeados en la UI:

- `404` `WHATSAPP_CHANNEL_NOT_FOUND`: el canal no existe.
- `400` `WHATSAPP_CHANNEL_WRONG_PROVIDER`: el canal no es del provider WAHA.
- `503` `WAHA_MISSING_CONFIGURATION` / `WAHA_SESSION_*_FAILED`: falta `WAHA_API_URL`/`WAHA_API_KEY` o la instancia falló.

> El QR no se persiste en la base de datos (WAHA-004): se muestra en pantalla y se regenera a demanda.

## Paso 4 — Registrar el webhook en la instancia WAHA

El API expone el webhook entrante de WAHA en:

- `POST /api/communications/waha/webhook`
- Header: `X-Api-Key: <WAHA_API_KEY>` (misma key de la instancia; divergencia WAHA-003).

En la instancia WAHA, configurar el webhook HTTP hacia esa URL con el header `X-Api-Key`. WAHA enviará eventos de mensajes (`message`) y cambios de estado de sesión (`session.status`).

Verificación manual del contrato:

```bash
# 401 si falta o no coincide el header
curl -X POST http://localhost:3000/api/communications/waha/webhook \
  -H "Content-Type: application/json" \
  -d '{}'
# → 401 { received: false, error: "WAHA_WEBHOOK_UNAUTHORIZED" }

# 200 con key correcta
curl -X POST http://localhost:3000/api/communications/waha/webhook \
  -H "Content-Type: application/json" \
  -H "X-Api-Key: <WAHA_API_KEY>" \
  -d '{}'
# → 200 { received: true, deduplicated: false, eventCount: 0 }
```

Respuesta normal de eventos:

- `200` con `{ received: true, deduplicated: false, eventCount: N }`.
- `202` si el evento ya se procesó (`deduplicated: true`).
- `401` si la key no coincide.
- `503` si `WAHA_API_KEY` no está configurado.

El `sessionId` dentro del payload del webhook debe coincidir con el `wahaSessionId` registrado en el Paso 2; si no, el evento se rechaza con `WHATSAPP_CHANNEL_NOT_FOUND`.

## Paso 5 — Validación end-to-end

### 5.1 Mensaje entrante

1. Con el teléfono piloto, enviar un mensaje de WhatsApp al número emparejado.
2. Verificar que el webhook lo recibe y lo persiste:
   - `GET /api/system/communications/whatsapp/events?provider=WAHA` (superadmin) debe listar un `CommunicationWebhookEvent` con `provider='WAHA'`.
   - Se crea/actualiza el `ConversationThread` y el `ConversationMessage` con `provider='WAHA'`.
   - El canal asociado se resuelve por `wahaSessionId`.
3. En la bandeja de conversaciones del sistema, el mensaje debe aparecer como inbound del canal WAHA.

### 5.2 Envío saliente real

1. Desde la bandeja de conversaciones, responder el mensaje entrante (o enviar un mensaje nuevo al contacto).
2. El envío se despacha por provider: para canales WAHA se invoca `POST {WAHA_API_URL}/api/sendText` con el `chatId` derivado (`<número>@c.us`) y el header `X-Api-Key`.
3. Verificar que el teléfono piloto recibe el mensaje y que queda registrado un `ConversationMessage` outbound con `provider='WAHA'` y `externalMessageId`.

### 5.3 Checklist de cierre del piloto

- [ ] Canal WAHA registrado y visible en `/system/communications/whatsapp/channels`.
- [ ] Sesión `WORKING` (canal `CONECTADO`) desde la UI de sesiones.
- [ ] Webhook configurado en la instancia WAHA apuntando a `/api/communications/waha/webhook` con `X-Api-Key`.
- [ ] Mensaje entrante persistido con `provider='WAHA'`.
- [ ] Envío saliente real recibido en el teléfono piloto.

## Divergencias y notas registradas

1. **Webhook key reutiliza `WAHA_API_KEY` (WAHA-003).** El webhook entrante de WAHA no tiene una clave propia separada: usa la misma `WAHA_API_KEY` del entorno para validar el header `X-Api-Key`. Si mañana se quiere una credencial dedicada por webhook, es un cambio deliberado de contrato (fuera del alcance del piloto).
2. **`DELETE /api/sessions/{session}` es la alternativa más destructiva a stop (WAHA-004).** Nuestro *stop* llama a `POST {WAHA_API_URL}/api/sessions/{session}/stop`, que es reversible (se puede volver a iniciar y re-escanear). El `DELETE` de WAHA elimina la sesión y sus datos de la instancia; usarlo manualmente durante el piloto significa volver a emparejar desde cero. Preferir siempre *stop* salvo que se quiera limpiar la sesión por completo.
3. **Canal PLATFORM institucional.** El registro soporta `ownerType: PLATFORM` para un canal institucional de piloto, pero la decisión de negocio de migrar el canal PLATFORM (Meta legacy) a WAHA queda pendiente y no es parte de este runbook.
4. **Dependencias de entorno.** `WAHA_API_URL` es obligatoria para operar sesiones y envíos; `WAHA_API_KEY` es obligatoria para sesiones con autenticación y para el webhook. Sin ellas, las rutas responden `503 WAHA_MISSING_CONFIGURATION`.
