# WAHA-001 — Reviewer report

Fecha: 2026-08-23
Veredicto: APPROVED

## Verificación por punto
- **Migración aditiva y segura** — OK. `migration.sql` = 3 `ADD COLUMN` nullable + 1 `CREATE INDEX`. Sin DROP ni alter de columnas existentes. `prisma validate` OK.
- **Compatibilidad Meta Cloud** — OK. Rama `META_CLOUD` de `resolveCommunicationProvider` y `whatsAppCloudProvider` intactas. Default (provider null) sigue resolviendo a META_CLOUD. `integrations.meta.test.ts` 8/8 verdes.
- **Registry/provider WAHA** — OK. `wahaProvider` (WHATSAPP/WAHA), `sendTextMessage` lanza `Error` con `name='WAHA_NOT_IMPLEMENTED'`. Expuesto en `resolveCommunicationProvider` y `listCommunicationProviders`.
- **supportedProviders** — OK. `getConversationEngineStatus()` incluye `'WAHA'`.
- **Tests focales** — OK. 5/5 verdes (resolve WAHA, default META_CLOUD, provider desconocido lanza, WAHA_NOT_IMPLEMENTED, list incluye WAHA+META_CLOUD).
- **Build** — `npm run build -w @barberos/api` exit 0.

## Fallos DB-backed: confirmados pre-existentes
Los 3 fallos de `communications.whatsapp-owner.test.ts` (`appointment_cancelled`/`appointment_rescheduled`/`runAppointmentReminder24hSweep`) son ajenos a WAHA-001:
- Causa raíz: `Unique constraint failed on the fields: (phoneNumberId)` — constraint `@unique` pre-existente que WAHA-001 no toca.
- Son dependientes del estado de la DB de tests (polución de datos entre runs), no deterministas: reproducen y varían en cantidad según el estado previo.
- Ningún archivo modificado por WAHA-001 participa en esa ruta (recordatorios/dedup de turnos); el único cambio en `conversation-engine.service.ts` es agregar `'WAHA'` al array de `supportedProviders`.

## Conclusión
Todo aditivo, sin regresión en Meta Cloud. Recomiendo tratar los 3 fallos DB-backed en una tarea separada de aislamiento de tests.

Siguiente: Supervisor define WAHA-002 (envío de texto real).
