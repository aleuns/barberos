# Línea 19 — Canal WhatsApp y provider

Estado: **PROPUESTA**

Última actualización: 2026-08-22

## Objetivo

Documentar el estado confirmado del canal WhatsApp y dejar como decisión pendiente la evaluación de un proveedor alternativo (WAHA) sin cambiar la estrategia actual (Meta WhatsApp Business Platform). Esta línea no autoriza implementación hasta una decisión explícita.

## Estado actual confirmado (Meta WhatsApp Business Platform)

Todo lo siguiente está verificado en `main`:

### Arquitectura

- `WhatsAppChannel` (`apps/api/prisma/schema.prisma`) es dual: `ownerType PLATFORM | ACCOUNT` y `provider String @default("META_CLOUD")`.
- Regla madre: `PLATFORM` es el número institucional de la plataforma; `ACCOUNT` es el número del salón/owner. No se usa `PLATFORM` como fallback para clientes finales.
- Envío saliente: único punto de salida a Graph en `apps/api/src/services/communication-providers.service.ts` (`whatsAppCloudProvider.sendTextMessage`), detrás de la interfaz `CommunicationChannelProvider`.
- Ingesta entrante: `apps/api/src/modules/communications.ts` (webhook GET verify / POST), normalizada a `IncomingWhatsAppEvent` en `apps/api/src/services/conversation-engine.service.ts`.

### Módulos

- `services/whatsapp-config.service.ts`: configuración global (DB + env), test message, verificación de firma.
- `services/whatsapp-channel.service.ts`: resolución de canal por tenant y secretos por canal.
- `services/whatsapp-embedded-signup.service.ts`: Embedded Signup de Meta.
- `services/conversation-engine.service.ts`: threads, mensajes, dedupe por `rawBody`, bandeja.
- `services/whatsapp-booking-assistant.service.ts`: asistente determinístico de reservas (sin LLM).
- `services/institutional-whatsapp-bot.service.ts`: bot institucional por keywords.
- `services/appointment-whatsapp-notifications.service.ts`: confirmado / recordatorio 24h / cancelado / reprogramado.

### Persistencia

`ConversationThread`, `ConversationMessage`, `CommunicationWebhookEvent`, `WhatsAppBookingSession`, `TechnicalAuditLog` (todos en `apps/api/prisma/schema.prisma`).

### Limitaciones confirmadas

- **No hay Template API**: todo envío es texto libre. Fuera de la ventana de 24 horas de Meta los mensajes no se entregan. El recordatorio de 24h depende de esta ventana.
- Sin retries ni rate limiting en el envío saliente.
- Ingesta lee sólo `message.text.body`; no se procesan media ni mensajes interactivos.
- `.env.example` no documenta las variables `WHATSAPP_*`.

## Decisión pendiente: Meta vs WAHA

No se ha tomado decisión. Puntos a evaluar:

- WAHA (self-hosted, HTTP API sobre motores no oficiales) elimina la ventana de 24h y el costo por conversación, pero introduce riesgo de bloqueo de número y requiere gestionar el ciclo de vida de sesión (QR/reconexión).
- El desacople ya cuenta con dos costuras: el registry de providers en `communication-providers.service.ts` y la normalización entrante en `conversation-engine.service.ts`. `WhatsAppChannel.provider` es `String`, por lo que agregar `"WAHA"` no requiere migración de esquema.

## No hacer en esta línea

- No implementar WAHA ni modificar `communication-providers.service.ts`.
- No cambiar el modelo de canales `PLATFORM`/`ACCOUNT`.
- No tocar la máquina de estados de reservas, el bot institucional ni las notificaciones de turnos.

## Validación requerida para decidir

- Medir estabilidad de sesión de un provider alternativo en un spike aislado.
- Confirmar con negocio la tolerancia al riesgo de bloqueo sobre números de clientes.
- Definir si el canal `PLATFORM` migra o permanece en Meta.

## Fuentes

- [10-estado-y-proximo-paso.md](../10-estado-y-proximo-paso.md)
- [02-estado-actual-confirmado.md](../02-estado-actual-confirmado.md)
- [canales-comunicacion-whatsapp-business-platform.md](../../canales-comunicacion-whatsapp-business-platform.md) (plan original, parcialmente reemplazado por el estado confirmado)
