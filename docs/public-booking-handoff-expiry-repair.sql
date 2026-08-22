-- OBSOLETO — NO EJECUTAR.
-- Este script consulta y actualiza la tabla "PublicBookingRequest", que fue ELIMINADA
-- en main (migración 20260803130000_remove_public_booking_request, commit 1e77476).
-- Si se ejecuta hoy contra cualquier base alineada con main fallará con un error de tabla inexistente.
-- Conservado sólo como referencia histórica. Estado vigente: docs/evolucion-turnogestor/02-estado-actual-confirmado.md

BEGIN;

-- Preview rows that were likely expired by handoff/code expiry even though the appointment is still in the future.
SELECT
  id,
  "customerName",
  status,
  "requestedStartsAt",
  "requestedEndsAt",
  "publicRef",
  "publicRefExpiresAt",
  "whatsappHandoffStatus",
  "receivedViaWhatsAppAt",
  "approvedTurnoId",
  "rejectedAt"
FROM "PublicBookingRequest"
WHERE status = 'EXPIRED'
  AND "whatsappHandoffStatus" = 'EXPIRED'
  AND "requestedEndsAt" >= NOW()
  AND "publicRefExpiresAt" IS NOT NULL
  AND "publicRefExpiresAt" < NOW()
  AND "approvedTurnoId" IS NULL
  AND "rejectedAt" IS NULL
ORDER BY "requestedStartsAt" ASC;

-- Repair only future requests that were closed by the old handoff-expiry logic.
UPDATE "PublicBookingRequest"
SET
  status = 'WAITING_WHATSAPP_CONFIRMATION',
  "updatedAt" = NOW()
WHERE status = 'EXPIRED'
  AND "whatsappHandoffStatus" = 'EXPIRED'
  AND "requestedEndsAt" >= NOW()
  AND "publicRefExpiresAt" IS NOT NULL
  AND "publicRefExpiresAt" < NOW()
  AND "approvedTurnoId" IS NULL
  AND "rejectedAt" IS NULL;

-- Review the repaired rows before committing.
SELECT
  id,
  "customerName",
  status,
  "requestedStartsAt",
  "requestedEndsAt",
  "publicRef",
  "publicRefExpiresAt",
  "whatsappHandoffStatus"
FROM "PublicBookingRequest"
WHERE "requestedEndsAt" >= NOW()
  AND "whatsappHandoffStatus" = 'EXPIRED'
  AND status = 'WAITING_WHATSAPP_CONFIRMATION'
ORDER BY "requestedStartsAt" ASC;

COMMIT;