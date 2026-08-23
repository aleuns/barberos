# Current Task

ID: WAHA-005

Estado: BUILD (definido por Supervisor, listo para Builder)

Objetivo:
Panel de gestión de sesiones WAHA en el panel system (superadmin): listar canales WAHA, iniciar sesión, mostrar QR de vinculación, consultar estado y detener sesión, consumiendo los endpoints ya construidos en WAHA-004. Sin cambios de backend.

Alcance (mínimo):
1. UI nueva en el panel system (superadmin, bajo `SuperadminGate`) para el ciclo de vida de sesiones WAHA:
   - Lista canales con `provider === 'WAHA'` desde `GET /system/communications/whatsapp/channels` (filtrar por `provider`), mostrando `status` persistido (`CONECTADO`/`DESCONECTADO`), `connectedAt`/`disconnectedAt` y estado de sesión live cuando esté disponible.
   - Por canal, acciones: **Iniciar** (`POST /system/communications/whatsapp/channels/:channelId/waha/start`), **Ver QR** (`GET .../waha/qr`), **Consultar estado** (`GET .../waha/status`), **Detener** (`POST .../waha/stop`).
   - QR: renderizar `qrDataUrl` (data URL `image/png` base64) como `<img>` sin persistirlo en ningún estado/lógica del cliente; botón para recargar QR/estado manualmente (sin polling automático).
   - Estado: mostrar `status`, `instanceId`, `me`/`phone` devueltos por `/waha/status`.
   - Errores mapeados a mensajes amigables: 401 (sesión expirada), 404 (canal inexistente / no-WAHA), 400 (`WHATSAPP_CHANNEL_WRONG_PROVIDER`), 503 (sin `WAHA_API_URL`/`WAHA_API_KEY` o WAHA no disponible).
   - Refrescar el listado tras cada mutación (start/stop) para reflejar el `status` persistido actualizado.
2. Registro de ruta en `apps/web/src/App.tsx` bajo `SuperadminGate` y entrada de navegación en `apps/web/src/layouts/AppSidebar.tsx` coherente con el resto de la sección system.
3. Sin cambios de backend: los 4 endpoints existen desde WAHA-004.

Fuera de alcance:
- Piloto (WAHA-006), creación/importación de canales WAHA, polling automático de QR/reconexión en background, configuración avanzada de instancia WAHA, persistir el QR.

Decisiones técnicas a documentar por Builder en el reporte:
- Patrón de composición elegido (ruta dedicada vs tab/sección dentro del Motor de Mensajería) según `docs/evolucion-turnogestor/12-politica-ui-no-paginas-chorizo.md`.
- Dónde se resuelve el listado de canales WAHA (filtro `provider === 'WAHA'` sobre `/channels`) y cómo se expone el estado de sesión live sin duplicar estado del backend.
- Confirmar que el QR no se persiste ni se loguea en el cliente.

Archivos probables:
- apps/web/src/pages/SystemWhatsAppSessionsPage.tsx (nuevo)
- apps/web/src/pages/SystemWhatsAppSessionsPage.test.tsx (nuevo)
- apps/web/src/App.tsx (ruta)
- apps/web/src/layouts/AppSidebar.tsx (nav)
- apps/web/src/pages/SystemMessageEnginePage.tsx (link cruzado opcional desde "Canales")

Tests focales (component, mock de `api`):
- Renderiza el listado de canales WAHA y omite los no-WAHA (META_CLOUD/legacy).
- Acciones start/stop llaman a los endpoints correctos y refrescan el listado.
- QR se renderiza como imagen desde `qrDataUrl` (sin persistir).
- Estado muestra `status`/`instanceId`/`phone`.
- Errores: 404, 503, 401 → mensajes amigables, sin crash.

Criterios de aceptación (DoD):
- Un superadmin puede ver los canales WAHA y su estado, e iniciar/detener sesión y ver el QR desde el panel system, consumiendo los endpoints de WAHA-004.
- El QR se muestra como imagen y no se persiste.
- Errores 401/404/400/503 se muestran como mensajes claros.
- Sin overflow horizontal; responsive verificado en desktop, 430px y 390px; acciones primarias visibles (política UI).
- `npm run build -w @barberos/web` exit 0 + tests focales verdes (y build completo si no lo bloquea KI-003).

Siguiente agente:
Builder → Reviewer → Supervisor.

Permitido:
- crear/editar `SystemWhatsAppSessionsPage.tsx` (+ test), `App.tsx`, `AppSidebar.tsx` y, si aplica, un link en `SystemMessageEnginePage.tsx`.
- `npm run build -w @barberos/web` y correr tests focales del frontend.

Prohibido:
- deploy; push; commit (salvo autorización expresa); migraciones productivas.
- cambios de backend (los endpoints ya existen).
- persistir el QR o credenciales WAHA en el cliente.
- implementar piloto (WAHA-006) ni polling automático de QR.
