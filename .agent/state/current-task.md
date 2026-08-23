# Current Task

ID: WAHA-006

Estado: BUILD (definido por Supervisor, listo para Builder)

Objetivo:
Dejar la integración WAHA lista para piloto: registrar canales WAHA (provider WAHA + `wahaSessionId`) desde el panel system y documentar el runbook del piloto (instancia WAHA, env, webhook, emparejamiento QR, validación end-to-end). Es la última tarea operativa de la épica WAHA; sin expansión de producto más allá del piloto.

Alcance (mínimo):
1. Backend — alta/registro de canal WAHA desde superadmin:
   - Nueva función `createWahaChannel` en `apps/api/src/services/whatsapp-channel.service.ts` que crea un `WhatsAppChannel` con `provider='WAHA'`, `wahaSessionId` (obligatorio, del input), `ownerType` ACCOUNT (o PLATFORM para un piloto institucional), `useCase`, opcionales `accountId`/`barberiaId`/`displayPhoneNumber`, `status='NO_CONECTADO'`. Sin `phoneNumberId` ni access token (WAHA no los usa; `phoneNumberId` es `@unique` pero nullable). Audit log (`WHATSAPP_ACCOUNT_CHANNEL_CREATED` o acción WAHA análoga).
   - Nueva ruta `POST /system/communications/whatsapp/channels/waha` bajo `systemAccess` (misma sección y patrón que las rutas waha/start de WAHA-004), validación zod (`wahaSessionId` obligatorio y no vacío), devuelve `{ ok: true, channel: MaskedWhatsAppChannel }`. Errores: 400 sin/duplicado `wahaSessionId`, 401/403 por `systemAccess`.
   - No tocar `upsertAccountWhatsAppChannel` (rama Meta embedded signup) ni el import-legacy PLATFORM.
2. Runbook `docs/runbooks/piloto-waha.md` (nuevo) que documente:
   - Levantar/configurar instancia WAHA y variables `WAHA_API_URL`/`WAHA_API_KEY`.
   - Registrar el canal WAHA con el nuevo endpoint y verlo en el listado `/system/communications/whatsapp/channels`.
   - Iniciar sesión y emparejar QR desde la UI de WAHA-005 (`SystemWhatsAppSessionsPage`).
   - Registrar el webhook en la instancia WAHA: `POST /api/communications/waha/webhook` con header `X-Api-Key = WAHA_API_KEY`.
   - Validación end-to-end: mensaje entrante → thread/mensaje persistido con `provider='WAHA'`; envío saliente real.
   - Divergencias/notas registradas: webhook key reutiliza `WAHA_API_KEY` (WAHA-003); `DELETE /api/sessions/{session}` es la alternativa más destructiva a stop (WAHA-004).

Fuera de alcance:
- Polling automático de QR/reconexión en background, persistencia de QR, configuración avanzada de instancia WAHA, matriz de roles, y la decisión de negocio de migrar el canal PLATFORM a WAHA (queda documentada en Línea 19 como pendiente de negocio, no es código).

Decisiones técnicas a documentar por Builder en el reporte:
- Dónde vive `createWahaChannel` y por qué no se reutiliza `upsertAccountWhatsAppChannel` (dedupe por phoneNumberId/wabaId no aplica a WAHA).
- Cómo se evita colisión con `phoneNumberId @unique` (los canales WAHA lo dejan `null`).
- Ubicación y estructura del runbook según convención de `docs/runbooks/`.

Archivos probables:
- apps/api/src/services/whatsapp-channel.service.ts (nueva `createWahaChannel`)
- apps/api/src/modules/system.ts (nueva ruta POST .../channels/waha)
- apps/api/src/modules/system.waha-pilot.test.ts (nuevo, tests de ruta)
- apps/api/src/services/whatsapp-channel.waha-pilot.test.ts (nuevo, unitarios de `createWahaChannel`)
- docs/runbooks/piloto-waha.md (nuevo)

Tests focales (unit + ruta, mock de prisma donde aplique):
- `createWahaChannel`: crea canal `provider='WAHA'` con `wahaSessionId`, `status='NO_CONECTADO'`, sin `phoneNumberId`; rechaza `wahaSessionId` vacío; rechaza `wahaSessionId` duplicado (findFirst existente).
- Ruta: 401 sin auth, 403 owner, 201/200 creación válida + `channel` enmascarado, 400 sin `wahaSessionId` o duplicado.
- Build `npm run build -w @barberos/api` exit 0.

Criterios de aceptación (DoD):
- Un superadmin puede registrar un canal WAHA (con `wahaSessionId`) y verlo en el listado de canales, para luego vincularlo por QR con la UI de WAHA-005.
- El canal WAHA creado no usa `phoneNumberId`/access token ni altera canales Meta existentes.
- Runbook del piloto documenta configuración, webhook, emparejamiento QR y validación end-to-end, incluyendo las divergencias registradas (WAHA-003/WAHA-004).
- `npm run build -w @barberos/api` exit 0 + tests focales verdes (regresión de superficie `system.whatsapp` y WAHA-001..004 si la DB lo permite; KI-001/KI-002/KI-003 pre-existentes no bloquean).

Siguiente agente:
Builder → Reviewer → Supervisor.

Permitido:
- crear/editar `whatsapp-channel.service.ts`, `system.ts`, tests focales nuevos y `docs/runbooks/piloto-waha.md`.
- `npm run build -w @barberos/api` y correr tests focales del backend (workaround KI-003 si aplica: `npx tsx src/scripts/run-api-tests.ts <archivos>` desde apps/api).

Prohibido:
- deploy; push; commit (salvo autorización expresa); migraciones productivas.
- tocar la rama Meta Cloud / embedded signup / import-legacy.
- implementar polling automático de QR, persistencia de QR o migrar el canal PLATFORM a WAHA.
