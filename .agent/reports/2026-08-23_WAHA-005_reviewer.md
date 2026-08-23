# WAHA-005 — Reviewer report

Fecha: 2026-08-23
Estado: **APPROVED**

## Decisión

Cumple el alcance y los criterios de aceptación (DoD). Sin bloqueantes. Commit a cargo del Orchestrator.

## Verificado

- **Alcance**: sólo frontend. Sin cambios en `apps/api`, `prisma/` ni contrato (endpoints existentes de WAHA-004).
- **Contrato consumido** (contrastado con `apps/api/src/modules/system.ts` y `whatsapp-channel.service.ts`):
  - `GET /system/communications/whatsapp/channels` → `{ items: MaskedWhatsAppChannel[] }`; filtro cliente `provider === 'WAHA'` correcto (legacy platform es `META_CLOUD`, queda fuera). Shape del tipo `MaskedWhatsAppChannel` del front coincide con el real.
  - Acciones contra rutas correctas: `POST .../waha/start`, `GET .../waha/qr`, `GET .../waha/status`, `POST .../waha/stop`.
  - Mapeo de errores coherente con `sendWahaSessionError`: `WHATSAPP_CHANNEL_NOT_FOUND`→404, `WHATSAPP_CHANNEL_WRONG_PROVIDER`→400, `WAHA_MISSING_CONFIGURATION`/`WAHA_SESSION_*_FAILED`→503; 401 mapeado a "sesión expirada" (interceptor/auth).
- **QR no persistido**: `qrDataUrl` sólo en `useState`; no se escribe en storage ni se loguea.
- **Seguridad/aislamiento**: panel superadmin (`SuperadminGate` front, `systemAccess` back). Sin relajación de tenant en rutas operativas (no aplica: es plataforma).
- **Política UI (no páginas chorizo)**: ruta dedicada + cards compactas; grid `md:grid-cols-2 xl:grid-cols-3`, acciones `flex-wrap`, `min-w-0`/`break-words`. Sin anchos fijos ni overflow horizontal evidente.

## Validaciones ejecutadas por Reviewer

- `npm run build -w @barberos/web` → **exit 0**.
- Focales + nav/regresión: `SystemWhatsAppSessionsPage.test.tsx`, `SystemMessageEnginePage.test.tsx`, `SystemLandingAssistantPage.test.tsx` → **17/17 verdes** (7 focales WAHA-005 + 10 nav).

## Notas

- Tests de nav (`SystemMessageEnginePage`/`SystemLandingAssistantPage`) pre-fallidos por lista desactualizada; corregidos a la lista real de Configuraciones (superficie afectada). Correcto.
- KI-001/KI-002/KI-003 pre-existentes y ajenos: no bloquean.

## Siguiente sugerida al Supervisor

WAHA-006 (Piloto).
