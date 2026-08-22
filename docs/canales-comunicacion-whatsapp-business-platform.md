# Canales y Comunicación con WhatsApp Business Platform

> **HISTÓRICO — PARCIALMENTE REEMPLAZADO.** Este es el plan de implementación original. El estado **confirmado** del canal WhatsApp (módulos, persistencia, limitaciones y la decisión pendiente Meta/WAHA) vive en [docs/evolucion-turnogestor/lineas-de-trabajo/19-canal-whatsapp-y-provider.md](evolucion-turnogestor/lineas-de-trabajo/19-canal-whatsapp-y-provider.md). Además, este plan describe `PublicBookingRequest` en la sección 2.4; esa entidad fue eliminada en `main` (`1e77476`, 2026-08-03). Conservar como referencia histórica.

## 1. Resumen ejecutivo

Barberos.Fashion necesita una base de comunicación reutilizable y multi-canal, no una integración puntual para validar teléfonos. La decisión recomendada es construir un módulo transversal de `Canales y Comunicación` donde WhatsApp Business Platform oficial de Meta sea el primer `ChannelProvider` real, sin acoplar el dominio a Meta de forma irreversible.

Decisión operativa actual para este roadmap:

- usar un único número oficial de Barberos.Fashion como número inicial de la plataforma
- no habilitar por ahora números propios por barbería

El repo ya tiene piezas valiosas para reutilizar:

- notificaciones in-app persistidas por usuario en [apps/api/src/modules/notifications.ts](../apps/api/src/modules/notifications.ts) y [apps/api/src/services/notifications.ts](../apps/api/src/services/notifications.ts)
- envío transaccional por email a través de [apps/api/src/lib/mail.ts](../apps/api/src/lib/mail.ts) y [apps/api/src/services/smtp-config.service.ts](../apps/api/src/services/smtp-config.service.ts)
- configuración segura y auditada vía [apps/api/src/services/secret.service.ts](../apps/api/src/services/secret.service.ts), [apps/api/src/services/system-settings.service.ts](../apps/api/src/services/system-settings.service.ts) y rutas Superadmin en [apps/api/src/modules/system.ts](../apps/api/src/modules/system.ts)
- invitaciones profesionales ya modeladas en [apps/api/src/services/barber-invitations.ts](../apps/api/src/services/barber-invitations.ts) y Prisma en [apps/api/prisma/schema.prisma](../apps/api/prisma/schema.prisma)
- reservas públicas, portal seguro de cliente y leads ya presentes en [apps/api/src/modules/public.ts](../apps/api/src/modules/public.ts), [apps/web/src/pages/PublicBookingPage.tsx](../apps/web/src/pages/PublicBookingPage.tsx) y [apps/web/src/pages/PublicBookingCustomerPortalPage.tsx](../apps/web/src/pages/PublicBookingCustomerPortalPage.tsx)
- `Mi Perfil` profesional con móvil pendiente de validación en [apps/web/src/pages/ProfessionalProfilePage.tsx](../apps/web/src/pages/ProfessionalProfilePage.tsx) y [apps/api/src/modules/auth.ts](../apps/api/src/modules/auth.ts)

La recomendación es avanzar por fases, primero con infraestructura oficial de Meta y una capa interna de abstracción, luego con configuración Superadmin, validación móvil real, invitaciones profesionales por WhatsApp, mensajería transaccional de turnos, bandeja conversacional, IA recepcionista y asistentes internos.

## 2. Decisión de arquitectura

### 2.1 Decisión principal

Usar exclusivamente la vía oficial de Meta:

- Meta Developer App
- WhatsApp Business Account
- número oficial conectado a Meta
- WhatsApp Cloud API
- webhook público HTTPS en `api.barberos.fashion`
- plantillas aprobadas por Meta para conversaciones iniciadas por la empresa

No usar:

- WhatsApp Web
- QR persistido en servidor
- navegador automatizado
- teléfono físico conectado al backend
- sesiones ad hoc difíciles de operar

### 2.2 Principios de diseño

- El dominio no debe llamar directo a Meta.
- WhatsApp debe ser un `provider`, no el sistema completo.
- Debe existir un `Conversation Engine` explícito como núcleo reusable de mensajería, conversaciones, eventos, plantillas y delivery.
- La persistencia de mensajes y eventos debe ser interna, con IDs y estados propios, además de referencias al provider.
- Debe existir separación entre configuración, mensajes, conversaciones, plantillas, delivery attempts, webhook events, auditoría y casos de uso.
- Las integraciones futuras `EMAIL`, `IN_APP`, `SMS` e `INSTAGRAM` deben poder usar el mismo núcleo.
- Los módulos operativos deben mantener tenant y permisos actuales definidos por [apps/api/src/middlewares/auth.ts](../apps/api/src/middlewares/auth.ts) y [apps/api/src/middlewares/tenant.ts](../apps/api/src/middlewares/tenant.ts).

### 2.3 Decisión sobre numeración

Decisión tomada para la primera implementación:

- usar un único número oficial de Barberos.Fashion conectado a Meta
- centralizar la operación inicial en un único `phone_number_id`
- no permitir en esta etapa números propios por barbería

Motivos:

- simplifica onboarding, soporte y compliance inicial
- reduce complejidad de configuración multi-tenant en Fases 1 a 6
- permite validar primero el engine, los webhooks, las plantillas y la auditoría con una sola operación centralizada

Implicancias:

- las conversaciones seguirán siendo multi-tenant en persistencia interna, aunque el número sea único
- la separación por barbería deberá resolverse en el `Conversation Engine` y no en la numeración del provider
- el soporte para número propio por barbería queda explícitamente diferido como evolución futura, no como alcance actual

### 2.4 Relación con lo ya existente

- `AppNotification` no debe transformarse en store de conversaciones; sirve como canal interno resumido o derivado.
- `sendMail()` y el stack SMTP actual son reutilizables como un segundo `ChannelProvider` futuro.
- `BarberInvitation` y `BarberAccess` ya resuelven el dominio de invitaciones; WhatsApp debe colgarse de ese flujo, no reemplazarlo.
- `PublicBookingRequest`, `PublicBookingAccessToken` y el portal de cliente ya resuelven autenticación liviana y seguimiento de solicitudes públicas; el módulo nuevo debe enviar mensajes alrededor de ese flujo, no rediseñarlo.

## 3. Estado actual encontrado en el repo

### 3.1 Notificaciones in-app

Existe una primera implementación transversal basada en `AppNotification`:

- modelo Prisma `AppNotification` en [apps/api/prisma/schema.prisma](../apps/api/prisma/schema.prisma)
- endpoints en [apps/api/src/modules/notifications.ts](../apps/api/src/modules/notifications.ts)
- lógica de emisión/listado/marcado en [apps/api/src/services/notifications.ts](../apps/api/src/services/notifications.ts)
- contratos compartidos en [packages/shared/src/notifications.ts](../packages/shared/src/notifications.ts)
- documentación previa en [docs/notificaciones-in-app.md](./notificaciones-in-app.md)

Reutilizable:

- conteos por área
- marcación por entidad
- patrón de eventos del dominio que terminan en una persistencia interna

No conviene reutilizar para conversaciones:

- `AppNotification` es una proyección por usuario, no un historial de mensajes inbound/outbound ni un buzón conversacional

### 3.2 Email transaccional y SMTP

El repo ya usa email transaccional real:

- wrapper de envío en [apps/api/src/lib/mail.ts](../apps/api/src/lib/mail.ts)
- resolución/configuración SMTP en [apps/api/src/services/smtp-config.service.ts](../apps/api/src/services/smtp-config.service.ts)
- configuración segura en [apps/api/src/services/secret.service.ts](../apps/api/src/services/secret.service.ts)
- settings auditados en [apps/api/src/services/system-settings.service.ts](../apps/api/src/services/system-settings.service.ts)
- UI y endpoints Superadmin en [apps/api/src/modules/system.ts](../apps/api/src/modules/system.ts) y [apps/web/src/pages/SystemMercadoPagoPage.tsx](../apps/web/src/pages/SystemMercadoPagoPage.tsx)

Reutilizable:

- patrón `runtime config -> masked config -> import-env -> test-send`
- almacenamiento cifrado de secretos
- auditoría técnica al guardar o borrar configuración

### 3.3 Invitaciones profesionales y vínculo usuario-profesional

El dominio profesional ya está bastante maduro:

- modelos `BarberAccess` y `BarberInvitation` en [apps/api/prisma/schema.prisma](../apps/api/prisma/schema.prisma)
- servicio de invitaciones en [apps/api/src/services/barber-invitations.ts](../apps/api/src/services/barber-invitations.ts)
- rutas operativas en [apps/api/src/modules/barberos.ts](../apps/api/src/modules/barberos.ts)
- aceptación y seguridad relacionada en [apps/api/src/modules/auth.ts](../apps/api/src/modules/auth.ts)

Reutilizable:

- token de invitación
- expiración
- reenvío
- revocación
- auditoría técnica
- tolerancia a fallo de entrega por email sin perder la invitación

### 3.4 Mi Perfil profesional y validación móvil

Estado actual:

- pantalla `Mi Perfil` en [apps/web/src/pages/ProfessionalProfilePage.tsx](../apps/web/src/pages/ProfessionalProfilePage.tsx)
- endpoints `/api/me/professional-profile` y `/api/auth/password/change` en [apps/api/src/modules/barberos.ts](../apps/api/src/modules/barberos.ts) y [apps/api/src/modules/auth.ts](../apps/api/src/modules/auth.ts)
- endpoint `/api/auth/phone-verification/start` ya deja la validación en pendiente en [apps/api/src/modules/auth.ts](../apps/api/src/modules/auth.ts)
- persistencia básica en `Usuario.phone`, `phoneVerifiedAt` y `phoneVerificationRequestedAt` dentro de [apps/api/prisma/schema.prisma](../apps/api/prisma/schema.prisma)

Reutilizable:

- estado de validación pendiente
- UI móvil ya separada entre perfil y seguridad
- auditoría `USER_PHONE_VERIFICATION_REQUESTED`

Faltante:

- OTP real
- confirmación de código
- cooldown
- bloqueo por abuso
- provider real

### 3.5 Reservas públicas, leads y portal de cliente

Ya existe un flujo público sólido:

- endpoints públicos en [apps/api/src/modules/public.ts](../apps/api/src/modules/public.ts)
- modelos `PublicBookingRequest`, `PublicBookingAccessToken`, `PublicBookingHold` y `PublicBookingLead` en [apps/api/prisma/schema.prisma](../apps/api/prisma/schema.prisma)
- tests de negocio relevantes en [apps/api/src/modules/public.booking.test.ts](../apps/api/src/modules/public.booking.test.ts)
- UI pública en [apps/web/src/pages/PublicBookingPage.tsx](../apps/web/src/pages/PublicBookingPage.tsx)
- portal seguro del cliente en [apps/web/src/pages/PublicBookingCustomerPortalPage.tsx](../apps/web/src/pages/PublicBookingCustomerPortalPage.tsx)
- documentación complementaria de landing en [docs/landing-publica-dominios.md](./landing-publica-dominios.md)

Reutilizable:

- estados públicos de solicitud
- token seguro de portal
- rate limits públicos
- customer actions controladas
- leads por WhatsApp ya representados en `PublicBookingLead.whatsappPhoneUsed`

### 3.6 Superadmin, riesgos y auditoría

Existen patrones de operación del sistema que conviene imitar:

- auditoría técnica en `TechnicalAuditLog` dentro de [apps/api/prisma/schema.prisma](../apps/api/prisma/schema.prisma)
- endpoint `/api/system/audit-log` en [apps/api/src/modules/system.ts](../apps/api/src/modules/system.ts)
- UI en [apps/web/src/pages/SystemAuditPage.tsx](../apps/web/src/pages/SystemAuditPage.tsx)
- tablero de riesgos en [apps/api/src/modules/system.ts](../apps/api/src/modules/system.ts) y [apps/web/src/pages/SystemRisksPage.tsx](../apps/web/src/pages/SystemRisksPage.tsx)

Reutilizable:

- riesgo técnico agregado para credenciales faltantes, webhook roto o mensajes fallidos
- navegación desde riesgos hacia configuración o auditoría

### 3.7 Seguridad y multi-tenant

El plan futuro debe respetar:

- autenticación JWT en [apps/api/src/middlewares/auth.ts](../apps/api/src/middlewares/auth.ts)
- contexto tenant en [apps/api/src/middlewares/tenant.ts](../apps/api/src/middlewares/tenant.ts)
- separación de módulos en [apps/api/src/routes/index.ts](../apps/api/src/routes/index.ts)

Impacto directo:

- conversaciones, mensajes y webhooks deben terminar asociados al `tenant` correcto
- los flujos para profesionales deben seguir respetando `tenant.barberoId`
- las rutas públicas deben mantenerse fuera del contexto autenticado, pero con tokens, rate limits e idempotencia

## 4. Modelo conceptual propuesto

### 4.1 Núcleo del módulo

Nombre conceptual sugerido:

- `Canales y Comunicación`
- o alternativamente `Communication Engine`

Para este plan se considera explícitamente que la Fase 2 es la fase de construcción del `Conversation Engine`.

Capas internas sugeridas:

1. `providers`
2. `templates`
3. `messages`
4. `conversations`
5. `events`
6. `delivery`
7. `auditing`
8. `configuration`
9. `use-cases`

### 4.2 Interfaces internas sugeridas

- `ChannelProvider`
- `CommunicationService`
- `TemplateRenderer`
- `MessageDispatcher`
- `ConversationResolver`
- `ProviderWebhookHandler`
- `PhoneVerificationProvider`

Reglas para `PhoneVerificationProvider`:

- la validación móvil profesional debe depender de una interfaz interna, no del SDK o payload nativo de Meta
- la implementación inicial puede ser `MetaCloudPhoneVerificationProvider`, pero el dominio no debe quedar atado a Meta
- debe poder ser reemplazada luego por un provider tipo Verify externo sin cambiar el flujo de negocio de `Mi Perfil`

### 4.3 Tipos de canal previstos

- `WHATSAPP`
- `EMAIL`
- `IN_APP`
- `SMS`
- `INSTAGRAM`

### 4.4 Regla de desacople

Los módulos de negocio como `barberos`, `turnos`, `public booking` o `auth` no deben conocer Meta. Deben llamar a un servicio interno, por ejemplo:

- `requestPhoneVerification()`
- `sendProfessionalInvitation()`
- `sendTransactionalAppointmentMessage()`
- `replyToConversation()`

### 4.5 Reutilización transversal del Conversation Engine

El `Conversation Engine` no debe diseñarse sólo para cliente ↔ barbería. Debe reutilizar el mismo núcleo para:

- conversaciones con clientes
- conversaciones con profesionales
- conversaciones de operación interna para Owner/Admin
- automatizaciones o bots internos futuros, incluido DevOps

Lo que cambia entre esos casos no es el núcleo, sino:

- el tipo de participante
- el caso de uso que dispara mensajes
- el nivel de permisos
- las políticas de automatización
- el canal visible para cada actor

## 5. Fases de implementación

1. Fase 0 — Relevamiento y decisiones base
2. Fase 1 — Infraestructura WhatsApp Business Platform
3. Fase 2 — Conversation Engine: abstracción de canales y mensajes
4. Fase 3 — Configuración Superadmin
5. Fase 4 — Validación móvil de profesionales
6. Fase 5 — Invitaciones profesionales por WhatsApp
7. Fase 6 — Mensajes transaccionales de turnos
8. Fase 7 — Bandeja conversacional barbería ↔ cliente
9. Fase 8 — Recepcionista IA
10. Fase 9 — Asistente interno para Owner/Admin/Profesional
11. Fase 10 — Bot interno DevOps para Alejandro

## 6. Detalle de cada fase

### Fase 0 — Relevamiento y decisiones base

**Objetivo**

Documentar el estado actual, decidir la arquitectura oficial con Meta y establecer checklist de implementación incremental.

**Alcance**

- inventario de piezas reutilizables
- límites de reutilización
- definición del módulo base
- decisión formal de usar API oficial de Meta
- separación de transaccional, soporte e IA

**Reutilizaciones confirmadas**

- `AppNotification` para señalización interna, no como buzón de conversación
- SMTP como provider secundario futuro
- secretos y settings encriptados
- `BarberInvitation` para flujo profesional
- `PublicBookingRequest` y portal del cliente para agenda pública
- `Mi Perfil` y `phoneVerificationRequestedAt` para iniciar validación real

**Qué no conviene reutilizar como base principal**

- `AppNotification` como historial completo de mensajes
- `AuthChallenge` como OTP de WhatsApp en forma permanente, porque hoy está demasiado orientado a 2FA y setup de seguridad
- `SystemMercadoPagoPage` como módulo final, aunque sí su patrón de UI

**Entidades involucradas**

- existentes: `AppNotification`, `TechnicalAuditLog`, `SystemSecret`, `SystemSetting`, `BarberInvitation`, `BarberAccess`, `PublicBookingRequest`, `PublicBookingLead`
- nuevas sólo conceptuales: `CommunicationMessage`, `CommunicationConversation`, `CommunicationWebhookEvent`, `PhoneVerificationChallenge`

**Endpoints sugeridos**

- sin implementación nueva en esta fase
- producir diseño de rutas futuras y naming definitivo

**UI sugerida**

- no hay UI nueva
- sí wireframes de Superadmin y bandeja conversacional

**Seguridad**

- checklist de secretos
- verificación de firma Meta futura
- definición de normalización E.164

**Testing**

- no ejecutar cambios funcionales
- sólo validación documental y revisión cruzada de archivos

**Criterios de aceptación**

- documento base publicado
- alcance y restricciones claros
- decisiones abiertas listadas

### Fase 1 — Infraestructura WhatsApp Business Platform

**Objetivo**

Preparar la integración oficial con Meta sin habilitar aún casos complejos del negocio.

**Alcance**

- Meta Developer App
- WABA
- número oficial conectado
- webhook HTTPS
- token de acceso
- `phone_number_id`
- `business_account_id`
- `verify token`
- `app secret`
- verificación inicial del webhook
- recepción controlada de eventos
- mensaje de prueba controlado

**Configuración necesaria**

```env
WHATSAPP_PROVIDER=META_CLOUD
WHATSAPP_ENABLED=false
WHATSAPP_PHONE_NUMBER_ID=
WHATSAPP_BUSINESS_ACCOUNT_ID=
WHATSAPP_ACCESS_TOKEN=
WHATSAPP_VERIFY_TOKEN=
WHATSAPP_APP_SECRET=
WHATSAPP_WEBHOOK_URL=
```

Reglas:

- puede estar configurado y deshabilitado
- credenciales cifradas siguiendo el patrón actual de [apps/api/src/services/secret.service.ts](../apps/api/src/services/secret.service.ts)
- settings no secretos en `SystemSetting`
- secretos en `SystemSecret`

**Estado de cierre confirmado en Junio 2026**

- `GET /api/communications/whatsapp/webhook` responde correctamente el handshake de Meta
- `hub.verify_token` quedó validado en backend
- `POST /api/communications/whatsapp/webhook` valida firma `X-Hub-Signature-256` sobre el `rawBody` exacto
- el bug donde `request.rawBody` llegaba vacío quedó corregido con parser JSON propio dentro del plugin de comunicaciones
- `POST` sin firma responde `401 INVALID_SIGNATURE` cuando `WHATSAPP_APP_SECRET` está configurado
- `POST` con firma inválida responde `401 INVALID_SIGNATURE`
- `POST` con firma válida responde `200` o `202` según deduplicación
- `WHATSAPP_ENABLED` debe mantenerse en `false` hasta prueba controlada de envío real
- en Meta debe quedar verificada la suscripción del campo `messages`

**Pruebas operativas de referencia**

Handshake GET:

```bash
curl -i "https://api.barberos.fashion/api/communications/whatsapp/webhook?hub.mode=subscribe&hub.verify_token=$WHATSAPP_VERIFY_TOKEN&hub.challenge=12345"
```

Resultado esperado:

- HTTP `200`
- body `12345`

POST firmado con `rawBody` exacto:

```bash
body='{"object":"whatsapp_business_account","entry":[]}'
signature="sha256=$(printf '%s' "$body" | openssl dgst -sha256 -hmac "$WHATSAPP_APP_SECRET" -binary | xxd -p -c 256)"

curl -i \
	-X POST "https://api.barberos.fashion/api/communications/whatsapp/webhook" \
	-H "Content-Type: application/json" \
	-H "X-Hub-Signature-256: $signature" \
	--data-binary "$body"
```

Resultado esperado:

- HTTP `200` si es la primera entrega de ese payload
- HTTP `202` si el delivery ya fue deduplicado
- body similar a:

```json
{
	"received": true,
	"signatureValidated": true,
	"deduplicated": false,
	"eventCount": 0
}
```

**Configuración requerida en Meta**

- webhook público: `https://api.barberos.fashion/api/communications/whatsapp/webhook`
- verify token: el mismo valor que `WHATSAPP_VERIFY_TOKEN`
- app secret: el mismo valor que `WHATSAPP_APP_SECRET`
- suscripción obligatoria del campo `messages`
- no habilitar flujos de producción que despachen mensajes reales mientras `WHATSAPP_ENABLED=false`

**Nota abierta — Probador de Meta**

- el botón `Enviar al servidor` del panel de Meta llega correctamente a `POST /api/communications/whatsapp/webhook`
- en las pruebas realizadas la API respondió `202`
- los payloads manuales firmados en formato completo `object.entry[].changes[]` sí persistieron `CommunicationWebhookEvent` con `MESSAGE_TEXT`
- los payloads manuales firmados en formato parcial `{ field, value }` también persistieron `CommunicationWebhookEvent` con `MESSAGE_TEXT`
- en algunas pruebas del probador de Meta no quedó una fila nueva en `CommunicationWebhookEvent`
- esto queda como nota abierta y no bloquea Fase 2 porque el flujo productivo principal ya quedó validado en producción

Pendiente:

- probar con mensaje real enviado al número de WhatsApp de prueba
- revisar si el tester de Meta envía payload distinto, duplicado o vacío en esos casos
- mantener el fallback `RAW_WEBHOOK` para trazabilidad cuando no haya `messages` o `statuses` reconocibles

**Entidades sugeridas**

- `CommunicationChannelConfig`
- `CommunicationWebhookEvent`

**Endpoints sugeridos**

- `GET /api/communications/whatsapp/webhook`
- `POST /api/communications/whatsapp/webhook`
- `POST /api/system/communications/whatsapp/test`

**UI Superadmin sugerida**

- nueva sección junto al patrón de [apps/web/src/pages/SystemMercadoPagoPage.tsx](../apps/web/src/pages/SystemMercadoPagoPage.tsx)
- estado operativo
- entorno
- webhook URL
- `phone_number_id` parcialmente visible
- `business_account_id` parcialmente visible
- `verify token` y `access token` nunca visibles completos
- test de conexión

**Seguridad**

- validar `hub.verify_token`
- validar firma de Meta cuando aplique
- no loguear headers sensibles completos
- idempotencia inicial de webhooks

**Testing**

- unit tests de verificación del webhook
- tests de firma inválida
- tests de feature flag `WHATSAPP_ENABLED=false`

**Criterios de aceptación**

- webhook verificable
- test de conexión manual funcionando
- configuración segura guardada sin exponer secretos

Estado actual:

- completada
- handshake y firma validados con tests automáticos y prueba real de producción
- logs sanitizados sin payload completo, sin firma completa y sin secretos

### Fase 2 — Conversation Engine: abstracción de canales y mensajes

**Objetivo**

Construir explícitamente el `Conversation Engine` reusable para mensajes, conversaciones, eventos y delivery, desacoplado del provider.

**Alcance**

- abstracción de providers
- outbox interno
- inbound/outbound/status updates
- render de templates
- trazabilidad por delivery attempt
- referencias de provider
- núcleo reutilizable para clientes, profesionales, owners/admins y futuros bots internos

**Entidades sugeridas**

- `CommunicationMessage`
- `CommunicationTemplate`
- `CommunicationConversation`
- `CommunicationEvent`
- `CommunicationDeliveryAttempt`

**Regla estructural de la fase**

- esta fase debe dejar listo el núcleo único que después usarán Fase 4, Fase 5, Fase 6, Fase 7, Fase 9 y Fase 10
- no construir engines separados para clientes, profesionales o uso interno

**Endpoints sugeridos**

- `POST /api/communications/messages/send`
- `GET /api/communications/messages/:id`
- `GET /api/communications/conversations`
- `GET /api/communications/conversations/:id`

**UI sugerida**

- no full inbox todavía
- sí panel técnico mínimo en Superadmin con últimos envíos y últimos eventos fallidos

**Seguridad**

- logs sanitizados
- separación entre mensaje y payload del provider
- correlación por IDs internos

**Testing**

- unit tests del `ChannelProvider`
- tests de status mapping
- tests de retries e idempotencia
- tests de fallos del provider sin romper el caso de uso de dominio

**Criterios de aceptación**

- un caso de uso puede enviar por una interfaz interna sin conocer Meta
- los eventos inbound y outbound quedan persistidos internamente
- el mismo núcleo soporta hilos de cliente, profesional, owner/admin y automatización interna sin duplicar arquitectura

Estado actual mínimo:

- existe un `ChannelProvider` interno para WhatsApp Meta Cloud
- existen `ConversationThread` y `ConversationMessage`
- existe webhook inbound con deduplicación por fingerprint de delivery y por evento estable
- existe persistencia mínima de eventos entrantes en `CommunicationWebhookEvent`
- existen rutas system para status y test controlado
- todavía no hay automatizaciones, IA, campañas ni recordatorios transaccionales en WhatsApp

### Fase 3 — Configuración Superadmin

**Objetivo**

Administrar la integración WhatsApp con el patrón de seguridad ya usado para SMTP.

**Alcance**

- on/off del provider
- sandbox/production si corresponde
- webhook URL
- estado de última verificación
- test de conexión
- advertencias si faltan credenciales

**Archivos a tomar como referencia**

- backend: [apps/api/src/modules/system.ts](../apps/api/src/modules/system.ts)
- frontend: [apps/web/src/pages/SystemMercadoPagoPage.tsx](../apps/web/src/pages/SystemMercadoPagoPage.tsx)
- auditoría: [apps/web/src/pages/SystemAuditPage.tsx](../apps/web/src/pages/SystemAuditPage.tsx)
- riesgos: [apps/web/src/pages/SystemRisksPage.tsx](../apps/web/src/pages/SystemRisksPage.tsx)

**Entidades sugeridas**

- reutilizar `SystemSetting` y `SystemSecret`
- no crear Prisma nuevo todavía si el config entra bien en el patrón actual

**Endpoints sugeridos**

- `GET /api/system/communications/whatsapp/status`
- `PUT /api/system/communications/whatsapp/config`
- `POST /api/system/communications/whatsapp/import-env`
- `POST /api/system/communications/whatsapp/test`

**UI sugerida**

- sección `WhatsApp` dentro de `Variables de Entorno` o nueva pantalla hermana
- tabla de variables sanitizadas
- editor con controles de guardar/importar/probar
- historial resumido del último test y último error sanitizado

**Seguridad**

- tokens siempre masked
- no revelar secretos completos ni por hover ni por API
- registrar `SYSTEM_SETTING_UPDATED` y cambios de secretos

**Testing**

- tests UI tipo `SystemMercadoPagoPage`
- tests backend de guardado en `SystemSetting` y `SystemSecret`
- tests de permisos `SUPERADMIN`

**Criterios de aceptación**

- Superadmin puede configurar, probar y deshabilitar WhatsApp sin tocar código ni `.env`

**Estado actual en Junio 2026**

- existe `GET /api/system/communications/whatsapp/status`
- existe guardado seguro de configuración y secretos con el patrón actual de sistema
- existe importación desde `.env`
- existe `POST /api/system/communications/whatsapp/test` con guardas para no enviar mensajes reales si `WHATSAPP_ENABLED=false`
- existe observabilidad técnica de `CommunicationWebhookEvent` desde Superadmin
- la UI de `WhatsApp` en [apps/web/src/pages/SystemMercadoPagoPage.tsx](../apps/web/src/pages/SystemMercadoPagoPage.tsx) ya quedó reorganizada en tabs `Estado / Eventos / Configuración / Pruebas`
- la edición de variables dejó de ocupar la vista principal y pasó a una subvista específica

Estado consolidado:

- Fase 3 está funcionalmente muy avanzada y puede considerarse prácticamente cerrada para esta etapa
- el pendiente principal ya no es de configuración sino de casos de uso de negocio sobre la base conversacional

### Fase 4 — Validación móvil de profesionales

**Objetivo**

Completar la validación real del móvil desde `Mi Perfil`.

**Relación con estado actual**

Hoy existe:

- UI de seguridad profesional en [apps/web/src/pages/ProfessionalProfilePage.tsx](../apps/web/src/pages/ProfessionalProfilePage.tsx)
- endpoint `/api/auth/phone-verification/start` en [apps/api/src/modules/auth.ts](../apps/api/src/modules/auth.ts)
- persistencia de `phoneVerifiedAt` y pendiente en [apps/api/prisma/schema.prisma](../apps/api/prisma/schema.prisma)

**Alcance**

- iniciar desafío
- generar OTP interno
- enviar OTP por WhatsApp
- confirmar OTP
- expirar OTP
- reintentos y cooldown
- bloqueo por abuso
- auditoría

**Entidades sugeridas**

- `PhoneVerificationChallenge`
- opcionalmente reutilizar infraestructura de `CommunicationMessage` para outbound del OTP

**Desacople obligatorio del provider**

- el dominio de validación móvil debe depender de `PhoneVerificationProvider`
- la generación, expiración, intentos, cooldown y verificación del OTP deben ser responsabilidad interna de Barberos.Fashion
- Meta Cloud sólo debe actuar como primer canal de entrega del código
- si en el futuro se usa un provider Verify dedicado, el caso de uso y la UI de `Mi Perfil` no deberían cambiar

**Endpoints sugeridos**

- `POST /api/me/phone-verification/start`
- `POST /api/me/phone-verification/confirm`
- `POST /api/me/phone-verification/resend`

**UI sugerida**

- ampliar [apps/web/src/pages/ProfessionalProfilePage.tsx](../apps/web/src/pages/ProfessionalProfilePage.tsx)
- estado `pendiente / verificado / bloqueado / cooldown`
- ingreso del código OTP
- feedback de expiración y reenvío

**Seguridad**

- no marcar verificado sólo por envío
- OTP hash en DB, no en texto plano
- rate limit por usuario y teléfono
- cooldown por IP cuando aplique
- normalización E.164 antes de enviar

**Testing**

- OTP expirado
- máximo de intentos
- cambio de número invalida desafío previo
- `phoneVerifiedAt` sólo se setea al confirmar
- tests UI en `Mi Perfil`

**Criterios de aceptación**

- profesional puede verificar un móvil real por WhatsApp
- no hay bypass por repetición o reenvío
- el caso de uso sigue funcionando sobre una interfaz interna, no sobre código acoplado a Meta

**Próximo paso recomendado para ejecutar Fase 4**

Orden sugerido:

1. definir persistencia de `PhoneVerificationChallenge` con hash del OTP, expiración, intentos máximos, cooldown y estado
2. introducir la interfaz `PhoneVerificationProvider` y una implementación inicial sobre WhatsApp Meta Cloud usando el núcleo ya disponible
3. separar el caso de uso en backend en tres operaciones explícitas: `start`, `confirm` y `resend`
4. invalidar desafíos previos al cambiar el número o al iniciar un nuevo flujo válido
5. actualizar [apps/web/src/pages/ProfessionalProfilePage.tsx](../apps/web/src/pages/ProfessionalProfilePage.tsx) para mostrar estado, ingreso de código, reenvío y feedback de cooldown
6. cubrir con tests focales expiración, intentos máximos, confirmación exitosa, cambio de número e idempotencia de reenvío

Primer entregable recomendado:

- cerrar backend y persistencia del challenge antes de diseñar refinamientos visuales de la UI
- usar WhatsApp sólo como canal de entrega del código, no como fuente de verdad del estado de verificación

**Estado actual en Junio 2026**

- existe persistencia de `PhoneVerificationChallenge`
- existen endpoints `POST /api/me/phone-verification/start`, `POST /api/me/phone-verification/confirm` y `POST /api/me/phone-verification/resend`
- el challenge usa OTP hasheado, expiración, intentos máximos, cooldown y bloqueo por abuso
- `Mi Perfil` ya permite iniciar validación, ingresar código y pedir reenvío
- la verificación efectiva sigue respetando `WHATSAPP_ENABLED` y el estado operativo del provider

Estado consolidado:

- Fase 4 quedó implementada a nivel de backend, persistencia y UI base
- la habilitación operativa real depende de que WhatsApp esté configurado y habilitado en el entorno correspondiente

### Fase 5 — Invitaciones profesionales por WhatsApp

**Objetivo**

Agregar WhatsApp como canal adicional de entrega para invitaciones profesionales.

**Relación con estado actual**

- flujo base existente en [apps/api/src/services/barber-invitations.ts](../apps/api/src/services/barber-invitations.ts)
- rutas operativas existentes en [apps/api/src/modules/barberos.ts](../apps/api/src/modules/barberos.ts)

**Alcance**

- email
- WhatsApp
- ambos
- copiar enlace
- persistencia aunque falle la entrega

**Entidades sugeridas**

- reutilizar `BarberInvitation`
- `CommunicationMessage` para delivery separado del dominio

**Endpoints sugeridos**

- `POST /api/barberos/:id/invitations/send`
- `POST /api/barberos/:id/invitations/resend`
- payload con `channels: ['EMAIL', 'WHATSAPP']`

**UI sugerida**

- selector de canal en la gestión de profesionales
- estado visual por canal enviado/fallido

**Seguridad**

- link firmado igual que hoy
- sin exponer token crudo fuera del momento de generación
- idempotencia de reenvíos

**Testing**

- envío fallido por WhatsApp no invalida invitación
- envío combinado email + WhatsApp
- revocación y reenvío siguen consistentes

**Criterios de aceptación**

- la invitación se persiste aunque falle un canal
- auditoría registra canal y resultado

### Fase 6 — Mensajes transaccionales de turnos

**Objetivo**

Usar WhatsApp para acompañar el flujo de agenda y reservas públicas.

**Casos iniciales**

- solicitud pública creada
- solicitud aprobada
- solicitud rechazada
- pedido de cambio
- recordatorio de turno
- cancelación
- confirmación del cliente

**Relación con estado actual**

- dominio de solicitudes públicas en [apps/api/src/modules/public.ts](../apps/api/src/modules/public.ts)
- notificaciones in-app en [apps/api/src/services/notifications.ts](../apps/api/src/services/notifications.ts)
- UI pública en [apps/web/src/pages/PublicBookingCustomerPortalPage.tsx](../apps/web/src/pages/PublicBookingCustomerPortalPage.tsx)

**Entidades sugeridas**

- `CommunicationTemplate`
- `CommunicationMessage`
- `CommunicationConversation` opcional sólo si ya se decide thread por cliente

**Endpoints sugeridos**

- internos de dominio, no necesariamente públicos
- administrativos: `POST /api/communications/messages/send`
- públicos existentes no deberían mutar destructivamente más allá de sus límites actuales

**UI sugerida**

- badges o timeline de mensajes en solicitudes públicas
- no reemplazar aún el portal del cliente

**Seguridad**

- separar link seguro y mensaje
- no ejecutar cambios destructivos desde un simple webhook o reply sin token/control
- respetar rate limits públicos y customer portal token

**Testing**

- envío al aprobar/rechazar
- reprogramación solicitada por cliente
- mensajes duplicados por webhook repetido
- no romper el flujo si el provider falla

**Criterios de aceptación**

- los eventos de agenda pueden disparar comunicación transaccional sin acoplarse a Meta

### Fase 6.1 — Slice preparado: reservas públicas acompañadas por WhatsApp

Objetivo de este slice de diseño:

- permitir que la landing pública separe dos decisiones de UX:
- cómo se confirma la reserva
- si se abre WhatsApp al finalizar

Flujo buscado:

1. el cliente entra a la landing pública de la barbería
2. puede completar una solicitud de turno o iniciar el contacto desde el botón de WhatsApp
3. Barberos.Fashion genera o acompaña la solicitud con un resumen simple y un código público de referencia
4. el cliente abre WhatsApp y envía el mensaje desde su propio teléfono
5. como el primer mensaje lo envía el cliente final, la conversación queda iniciada por el cliente
6. si el WhatsApp usado es el asistido por BarberOS, el sistema recibe el mensaje, busca el código de referencia y asocia la conversación con la reserva correspondiente
7. si no encuentra una reserva asociada, el mensaje se trata como consulta general y se muestra como aviso para el negocio
8. BarberOS puede responder dentro de esa conversación sin iniciar un mensaje frío desde la plataforma

Ejemplos esperados:

- Solicitud con código:
	`Hola, quiero confirmar esta solicitud de turno. Barbería: Moreno's. Servicio: Corte. Día: viernes. Hora: 16:00. Código: BF-8H3K2.`
- WhatsApp directo desde landing:
	`Hola, quiero sacar un turno en Moreno's.`
- Cliente consulta cambios:
	`Hola, quiero cambiar el turno de mañana.`

Comportamiento esperado por etapa:

- si llega un código público válido, el mensaje se vincula con la solicitud o reserva correspondiente
- si no llega código y no hay una coincidencia clara por teléfono, el mensaje queda como consulta general para revisión humana
- si hay varias reservas futuras posibles para el mismo número, el caso queda preparado para pedir aclaración en una etapa posterior

Fuera de alcance en este slice:

- no implementar todavía un árbol guiado de preguntas dentro del chat
- no implementar IA, campañas ni respuestas automáticas complejas
- no romper ni reemplazar las reservas públicas actuales

Preparación UX y compatibilidad:

- la configuración de Landing debe presentar WhatsApp como una decisión posterior a la confirmación de la reserva, no como una tercera forma principal que compite con el calendario
- `CALENDAR_AUTO` sigue representando confirmación automática sin WhatsApp al finalizar
- `CALENDAR_REQUEST` sigue representando solicitud para aprobar sin WhatsApp al finalizar
- `WHATSAPP` se mantiene como compatibilidad del flujo actual donde la continuidad ocurre por WhatsApp
- el modo `WhatsApp asistido por BarberOS` puede quedar visible como preparación de producto, pero deshabilitado con `Próximamente` hasta que exista soporte completo de asociación por código y manejo conversacional

### Fase 7 — Bandeja conversacional barbería ↔ cliente

**Objetivo**

Crear una bandeja conversacional operativa dentro del panel.

La bandeja debe reutilizar el mismo `Conversation Engine` definido en Fase 2 y no un modelo paralelo.

**Alcance**

- conversaciones por barbería
- cliente asociado cuando exista
- inbound y outbound
- asignación a humano
- estado abierto/cerrado
- filtros y búsqueda
- historial por cliente

Debe poder evolucionar luego para soportar con el mismo núcleo:

- conversaciones con profesionales
- conversaciones internas para Owner/Admin
- automatizaciones internas futuras

**Entidades sugeridas**

- `CommunicationConversation`
- `CommunicationParticipant`
- `CommunicationMessage`
- `CommunicationEvent`

**Endpoints sugeridos**

- `GET /api/communications/conversations`
- `GET /api/communications/conversations/:id`
- `POST /api/communications/conversations/:id/reply`
- `POST /api/communications/conversations/:id/assign`
- `POST /api/communications/conversations/:id/close`

**UI sugerida**

- mobile-first
- lista de conversaciones + panel de detalle
- filtros por estado, asignación y canal

**Seguridad**

- tenant estricto
- profesional sólo ve lo que corresponda por permisos y eventualmente por `tenant.barberoId`
- sanitización de adjuntos y payloads

**Testing**

- permisos por rol
- búsqueda y filtros
- reply saliente
- inbound deduplicado por provider reference

**Criterios de aceptación**

- existe una bandeja operativa reutilizable para atención humana
- la bandeja usa el mismo núcleo conversacional que luego podrán consumir profesionales, owners y DevOps

### Fase 8 — Recepcionista IA

**Objetivo**

Agregar IA como capa opcional sobre el engine conversacional.

**Casos**

- responder horarios
- responder servicios
- sugerir turnos
- pedir datos faltantes
- derivar a humano
- generar solicitud pública

**Entidades sugeridas**

- `CommunicationConversation` y `CommunicationEvent`
- metadata de asistente y escalamiento

**Endpoints sugeridos**

- internos al engine o servicios de IA; no públicos directos en esta fase

**UI sugerida**

- marcas de mensajes sugeridos por IA
- botón de tomar control humano

**Seguridad**

- IA no confirma turnos ni cobra
- respetar `bookingMode` y políticas públicas
- logs de prompts sanitizados

**Testing**

- fallback a humano
- respuestas fuera de policy
- no crear turnos definitivos sin reglas explícitas

**Criterios de aceptación**

- IA sólo asiste y deriva, no ejecuta operaciones sensibles por sí sola

### Fase 9 — Asistente interno para Owner/Admin/Profesional

**Objetivo**

Reutilizar el motor conversacional dentro del panel administrativo.

Esta fase no crea un núcleo nuevo: consume el `Conversation Engine` de Fase 2.

**Casos Owner/Admin**

- resumen de ventas
- agenda del día
- clientes inactivos
- mensajes sugeridos

**Casos Profesional**

- mis turnos
- mis ventas
- mi perfil
- disponibilidad

**Entidades sugeridas**

- `CommunicationConversation` o `AssistantSession`
- referencias a `tenant` y `actor`

**Endpoints sugeridos**

- `POST /api/communications/internal-assistant/query`
- `GET /api/communications/internal-assistant/history`

**UI sugerida**

- panel tipo chat en dashboard o lateral

**Seguridad**

- respetar permisos existentes
- el profesional no debe salir de su `tenant.barberoId`

**Testing**

- autorización por rol
- aislamiento tenant
- respuestas con datos filtrados por perfil

**Criterios de aceptación**

- el asistente no expone datos fuera del alcance del usuario autenticado

### Fase 10 — Bot interno DevOps para Alejandro

**Objetivo**

Reutilizar el mismo engine para automatización interna del proyecto.

Esta fase también debe consumir el mismo `Conversation Engine`, con aislamiento de permisos y otro caso de uso.

**Casos**

- recibir audio por WhatsApp
- transcribir requerimientos
- crear issues
- pedir normalización funcional
- disparar validaciones
- informar resultados
- pedir aprobación de deploy

**Entidades sugeridas**

- namespace o provider interno separado
- auditoría reforzada

**Endpoints sugeridos**

- internos/privados, fuera del panel multi-tenant

**UI sugerida**

- no prioritaria en esta fase

**Seguridad**

- doble confirmación para producción
- prohibir comandos peligrosos directos
- workflows aprobatorios y auditoría completa

**Testing**

- approval workflow
- bloqueo de acciones peligrosas
- idempotencia de comandos y callbacks

**Criterios de aceptación**

- no existe ejecución directa de operaciones críticas desde WhatsApp sin control humano y auditoría

## 7. Configuración necesaria

### 7.1 Variables nuevas sugeridas

```env
WHATSAPP_PROVIDER=META_CLOUD
WHATSAPP_ENABLED=false
WHATSAPP_PHONE_NUMBER_ID=
WHATSAPP_BUSINESS_ACCOUNT_ID=
WHATSAPP_ACCESS_TOKEN=
WHATSAPP_VERIFY_TOKEN=
WHATSAPP_APP_SECRET=
WHATSAPP_WEBHOOK_URL=
```

### 7.2 Dónde guardar cada cosa

- `WHATSAPP_ENABLED`, `WHATSAPP_PROVIDER`, `WHATSAPP_WEBHOOK_URL`, `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_BUSINESS_ACCOUNT_ID`: `SystemSetting`
- `WHATSAPP_ACCESS_TOKEN`, `WHATSAPP_VERIFY_TOKEN`, `WHATSAPP_APP_SECRET`: `SystemSecret`

### 7.3 Patrón sugerido

Repetir el patrón SMTP ya implementado:

- `GET /system/...` devuelve configuración masked y origen
- `PUT /system/...` actualiza DB segura
- `POST /system/.../import-env` importa desde `.env`
- `POST /system/.../test` ejecuta verificación o mensaje controlado

## 8. Modelos y entidades sugeridas

### 8.1 CommunicationChannelConfig

**Propósito**

Configurar un provider/canal por entorno y potencialmente por cuenta en el futuro.

**Campos principales**

- `id`
- `channel`
- `provider`
- `scopeType` (`GLOBAL`, `ACCOUNT`, `BARBERIA`)
- `scopeId`
- `enabled`
- `environment`
- `status`
- `lastVerifiedAt`
- `lastError`
- `metadataJson`

**Relaciones**

- inicialmente global
- futuro por cuenta o barbería si se admite número propio por tenant

**Índices útiles**

- `[channel, provider, environment]`
- `[scopeType, scopeId, enabled]`

**Retención**

- persistente mientras exista configuración

### 8.2 CommunicationMessage

**Propósito**

Representar cada mensaje inbound/outbound con estado interno.

**Campos principales**

- `id`
- `channel`
- `direction`
- `status`
- `providerMessageId`
- `providerConversationId`
- `templateId`
- `conversationId`
- `tenantScope`
- `customerId`
- `userId`
- `barberoId`
- `publicBookingRequestId`
- `payloadJson`
- `renderedText`
- `sentAt`
- `deliveredAt`
- `readAt`
- `failedAt`

**Relaciones**

- cuenta/barbería/cliente/usuario según caso

**Índices útiles**

- `[conversationId, createdAt]`
- `[providerMessageId]`
- `[barberiaId, status, createdAt]`
- `[customerId, createdAt]`

**Retención**

- definir política por tipo y privacidad; sugerido mínimo 12 meses para trazabilidad operativa

### 8.3 CommunicationConversation

**Propósito**

Agrupar mensajes por hilo de atención.

**Campos principales**

- `id`
- `channel`
- `status`
- `barberiaId`
- `customerId`
- `assignedUserId`
- `lastMessageAt`
- `lastInboundAt`
- `lastOutboundAt`
- `sourceType`
- `sourceId`
- `metadataJson`

**Índices útiles**

- `[barberiaId, status, lastMessageAt]`
- `[customerId, lastMessageAt]`
- `[assignedUserId, status, lastMessageAt]`

**Retención**

- más larga que mensajes si se requiere historial comercial

### 8.4 CommunicationParticipant

**Propósito**

Resolver participantes de una conversación.

**Campos principales**

- `id`
- `conversationId`
- `participantType` (`CUSTOMER`, `USER`, `BARBERO`, `SYSTEM`, `BOT`)
- `participantId`
- `displayName`
- `phoneE164`
- `email`

### 8.5 CommunicationTemplate

**Propósito**

Registrar plantillas internas y su mapeo a template real del provider.

**Campos principales**

- `id`
- `key`
- `channel`
- `provider`
- `providerTemplateName`
- `locale`
- `category`
- `version`
- `status`
- `bodySchemaJson`
- `metadataJson`

### 8.6 CommunicationDeliveryAttempt

**Propósito**

Guardar cada intento real de entrega.

**Campos principales**

- `id`
- `messageId`
- `attemptNumber`
- `providerRequestId`
- `providerResponseCode`
- `providerErrorCode`
- `providerErrorMessage`
- `startedAt`
- `finishedAt`
- `status`

### 8.7 CommunicationWebhookEvent

**Propósito**

Persistir el ingreso bruto y normalizado de eventos del provider.

**Campos principales**

- `id`
- `channel`
- `provider`
- `providerEventId`
- `eventType`
- `signatureValid`
- `payloadJson`
- `normalizedJson`
- `processedAt`
- `processingStatus`

**Índices útiles**

- `[provider, providerEventId]`
- `[processingStatus, createdAt]`

### 8.8 PhoneVerificationChallenge

**Propósito**

OTP y control operativo de validación móvil.

**Campos principales**

- `id`
- `userId`
- `phoneE164`
- `codeHash`
- `status`
- `attempts`
- `maxAttempts`
- `cooldownUntil`
- `expiresAt`
- `verifiedAt`
- `lastSentMessageId`

**Índices útiles**

- `[userId, status, createdAt]`
- `[phoneE164, status, createdAt]`

**Retención**

- corta, por ejemplo 30 a 90 días por auditoría y abuso

## 9. Endpoints sugeridos

### 9.1 Webhook WhatsApp

- `GET /api/communications/whatsapp/webhook`
- `POST /api/communications/whatsapp/webhook`

### 9.2 Configuración Superadmin

- `GET /api/system/communications/whatsapp/status`
- `PUT /api/system/communications/whatsapp/config`
- `POST /api/system/communications/whatsapp/import-env`
- `POST /api/system/communications/whatsapp/test`

### 9.3 Validación móvil

- `POST /api/me/phone-verification/start`
- `POST /api/me/phone-verification/confirm`
- `POST /api/me/phone-verification/resend`

### 9.4 Mensajes y conversaciones

- `POST /api/communications/messages/send`
- `GET /api/communications/conversations`
- `GET /api/communications/conversations/:id`
- `POST /api/communications/conversations/:id/reply`
- `POST /api/communications/conversations/:id/assign`
- `POST /api/communications/conversations/:id/close`

### 9.5 Operación técnica

- `GET /api/system/communications/events`
- `GET /api/system/communications/messages`
- `GET /api/system/communications/failures`

## 10. UI Superadmin sugerida

### 10.1 Patrón base

Tomar como referencia el patrón ya implementado para SMTP y pagos en [apps/web/src/pages/SystemMercadoPagoPage.tsx](../apps/web/src/pages/SystemMercadoPagoPage.tsx):

- tarjetas por categoría
- tabla de variables con origen
- estado operativo visible
- edición separada del resumen
- prueba controlada
- importación desde entorno

### 10.2 Pantalla sugerida

Sección nueva: `Superadmin > Sistema > Comunicaciones`

Tabs sugeridas:

- `WhatsApp`
- `Email`
- `Eventos`
- `Plantillas`
- `Riesgos`

Contenido `WhatsApp`:

- enabled/disabled
- provider activo
- webhook URL
- `phone_number_id` masked parcial
- `business_account_id` masked parcial
- último test
- último error sanitizado
- resumen de plantillas

Contenido `Eventos`:

- últimos webhooks
- reintentos
- duplicados detectados
- últimas fallas

## 11. Seguridad

El plan debe incluir desde la fase 1:

- validación de firma de Meta
- no loguear tokens
- no loguear payloads completos con PII sin sanitización
- normalización E.164 para teléfonos
- rate limits de OTP y endpoints públicos
- idempotencia de webhooks
- deduplicación por `providerEventId` y/o `providerMessageId`
- tenant isolation
- auditoría técnica de configuración y acciones críticas
- separación entre mensajes transaccionales y marketing
- opt-out o baja de mensajes donde corresponda

Controles específicos:

- si `WHATSAPP_ENABLED=false`, ningún caso de uso debe despachar mensajes reales
- si falla el provider, el dominio no debe perder el estado principal del negocio
- cualquier reply que implique acción sobre turnos debe estar atado a token o flujo explícito, no sólo al mensaje recibido

## 12. Auditoría

Reutilizar `TechnicalAuditLog` en [apps/api/prisma/schema.prisma](../apps/api/prisma/schema.prisma) y el endpoint [apps/api/src/modules/system.ts](../apps/api/src/modules/system.ts).

Eventos a auditar:

- configuración WhatsApp guardada, rotada o deshabilitada
- webhook verificado
- test manual ejecutado
- OTP enviado
- OTP verificado
- OTP bloqueado por abuso
- invitación profesional enviada por WhatsApp
- mensaje transaccional fallido
- conversación asignada o cerrada
- IA escalada a humano

UI ya disponible como referencia:

- [apps/web/src/pages/SystemAuditPage.tsx](../apps/web/src/pages/SystemAuditPage.tsx)

## 13. Testing

### 13.1 Validaciones recomendadas por alcance

Usar validaciones focales primero:

```bash
npm run build -w @barberos/shared
npm run build -w @barberos/api
npm run build -w @barberos/web
```

Evitar build completo del monorepo salvo necesidad real.

### 13.2 Tests por fase

**Fase 1**

- unit tests de handshake del webhook
- tests de firma inválida
- tests de provider deshabilitado

**Fase 2**

- unit tests del provider y dispatcher
- idempotencia de `CommunicationWebhookEvent`
- mapping de status

**Fase 3**

- tests de permisos Superadmin
- tests UI de configuración masked
- tests de import/test/save

**Fase 4**

- OTP expirado
- OTP con intentos máximos
- resend con cooldown
- confirmación exitosa marca `phoneVerifiedAt`
- UI de `Mi Perfil`

**Fase 5**

- envío por email
- envío por WhatsApp
- envío dual
- fallo de delivery no rompe `BarberInvitation`

**Fase 6**

- mensajes al crear/aprobar/rechazar solicitud pública
- deduplicación por webhook repetido
- action pública sigue protegida

**Fase 7**

- permisos por tenant
- filtros y reply
- asignación y cierre de conversación

**Fase 8-10**

- guardrails de IA
- no automatizar confirmaciones sensibles
- aprobación humana donde corresponda

## 14. Riesgos

1. Dependencia externa de Meta y cambios de política.
2. Aprobación de plantillas más lenta que el cronograma funcional.
3. Costos por conversación o mensaje sin modelo de chargeback definido.
4. Números bloqueados, no entregados o con calidad degradada.
5. Mezclar comunicación transaccional y marketing sin consentimiento claro.
6. Duplicados por webhooks reintentados.
7. Abuso del OTP por bots o flooding.
8. Riesgo de privacidad por almacenar payloads completos.
9. Riesgo de automatizar IA sin límites sobre agenda, caja o ventas.
10. Multi-cuenta y multi-barbería si se usa número central de plataforma.
11. Complejidad futura si luego se quiere permitir número propio por barbería.

Riesgos operativos a monitorear en tablero tipo [apps/web/src/pages/SystemRisksPage.tsx](../apps/web/src/pages/SystemRisksPage.tsx):

- webhook desverificado
- provider deshabilitado por credenciales inválidas
- cola de mensajes fallidos creciente
- plantillas rechazadas
- OTP abuse rate alto

## 15. Decisiones pendientes

1. ¿WhatsApp será sólo transaccional o también marketing?
2. ¿Quién absorbe el costo: plataforma o cuenta?
3. ¿Se permitirá conectar WhatsApp Business propio por Owner en una fase futura?
4. ¿Qué mensajes pueden salir automáticamente?
5. ¿Qué mensajes requieren aprobación humana?
6. ¿Cuándo se habilita IA y con qué límites?
7. ¿Qué datos se retienen y por cuánto tiempo?
8. ¿Cómo se maneja opt-out del cliente?
9. ¿Cómo se separa soporte interno de comunicaciones a clientes?
10. ¿OTP propio o proveedor verify dedicado en una fase posterior?
11. ¿Se persistirá conversación completa o sólo metadata/transcript resumido para ciertos casos?

### 15.1 Decisiones ya resueltas para este roadmap

- se adopta un único número oficial de Barberos.Fashion como estrategia inicial
- no se habilitan números propios por barbería en esta primera etapa
- la validación móvil profesional debe quedar desacoplada del provider mediante interfaz interna
- la bandeja conversacional debe reutilizar el mismo `Conversation Engine` para clientes, profesionales, owners/admins y futuro DevOps

## 16. Roadmap futuro

### Horizonte corto

- Fase 1 a Fase 4
- WhatsApp oficial operativo
- configuración segura en Superadmin
- validación móvil real de profesionales

Estado real a Junio 2026:

- Fase 1 cerrada
- Fase 2 con base mínima operativa ya implementada
- Fase 3 prácticamente cerrada a nivel funcional
- siguiente hito recomendado: Fase 4

### Horizonte medio

- Fase 5 a Fase 7
- invitaciones por WhatsApp
- mensajería transaccional de turnos
- bandeja conversacional barbería ↔ cliente

### Horizonte largo

- Fase 8 a Fase 10
- recepcionista IA
- asistente interno del panel
- bot DevOps interno para Alejandro
- extensión a `EMAIL`, `IN_APP`, `SMS`, `INSTAGRAM`

## 17. Plantillas WhatsApp iniciales sugeridas

### 17.1 OTP verificación móvil

- propósito: validar el móvil del profesional
- variables: nombre, código, vencimiento
- dispara: `Mi Perfil`
- aprobación Meta: sí, si se inicia fuera de ventana abierta
- riesgo de abuso: alto

### 17.2 Invitación profesional

- propósito: invitar a acceso profesional
- variables: nombre, barbería, enlace
- dispara: gestión de barberos
- aprobación Meta: sí
- riesgo de abuso: medio

### 17.3 Confirmación de solicitud de turno

- propósito: confirmar recepción de solicitud pública
- variables: cliente, servicio, fecha, sucursal
- dispara: `PublicBookingRequest` creada
- aprobación Meta: sí
- riesgo de abuso: medio

### 17.4 Aprobación de turno

- propósito: avisar horario aprobado
- variables: cliente, fecha, hora, profesional, enlace portal
- dispara: aprobación operativa
- aprobación Meta: sí
- riesgo de abuso: medio

### 17.5 Recordatorio de turno

- propósito: recordar cita próxima
- variables: fecha, hora, sucursal, profesional
- dispara: scheduler futuro
- aprobación Meta: sí
- riesgo de abuso: medio

### 17.6 Cancelación o reprogramación

- propósito: avisar cambio o cancelación
- variables: fecha original, nueva propuesta, motivo, enlace portal
- dispara: operación interna o respuesta del cliente
- aprobación Meta: sí
- riesgo de abuso: medio-alto

## 18. Checklist de implementación incremental

- [x] relevar repo y documentar piezas reutilizables
- [x] confirmar decisión de usar API oficial de Meta
- [x] definir modelo de número único vs número por barbería
- [x] crear configuración segura Superadmin para WhatsApp
- [x] implementar webhook oficial e idempotencia
- [ ] crear `Conversation Engine` y abstracción `ChannelProvider`
- [x] implementar `PhoneVerificationChallenge`
- [x] conectar validación móvil real en `Mi Perfil`
- [ ] integrar invitaciones profesionales por WhatsApp
- [ ] integrar mensajes transaccionales de turnos
- [ ] diseñar bandeja conversacional
- [ ] definir límites de IA y soporte interno

## 19. Archivos del repo relevados

- [apps/api/src/modules/notifications.ts](../apps/api/src/modules/notifications.ts)
- [apps/api/src/services/notifications.ts](../apps/api/src/services/notifications.ts)
- [packages/shared/src/notifications.ts](../packages/shared/src/notifications.ts)
- [apps/api/src/lib/mail.ts](../apps/api/src/lib/mail.ts)
- [apps/api/src/services/smtp-config.service.ts](../apps/api/src/services/smtp-config.service.ts)
- [apps/api/src/services/secret.service.ts](../apps/api/src/services/secret.service.ts)
- [apps/api/src/services/system-settings.service.ts](../apps/api/src/services/system-settings.service.ts)
- [apps/api/src/modules/system.ts](../apps/api/src/modules/system.ts)
- [apps/web/src/pages/SystemMercadoPagoPage.tsx](../apps/web/src/pages/SystemMercadoPagoPage.tsx)
- [apps/web/src/pages/SystemAuditPage.tsx](../apps/web/src/pages/SystemAuditPage.tsx)
- [apps/web/src/pages/SystemRisksPage.tsx](../apps/web/src/pages/SystemRisksPage.tsx)
- [apps/api/src/services/barber-invitations.ts](../apps/api/src/services/barber-invitations.ts)
- [apps/api/src/modules/barberos.ts](../apps/api/src/modules/barberos.ts)
- [apps/api/src/modules/auth.ts](../apps/api/src/modules/auth.ts)
- [apps/web/src/pages/ProfessionalProfilePage.tsx](../apps/web/src/pages/ProfessionalProfilePage.tsx)
- [apps/api/src/modules/public.ts](../apps/api/src/modules/public.ts)
- [apps/api/src/modules/public.booking.test.ts](../apps/api/src/modules/public.booking.test.ts)
- [apps/web/src/pages/PublicBookingPage.tsx](../apps/web/src/pages/PublicBookingPage.tsx)
- [apps/web/src/pages/PublicBookingCustomerPortalPage.tsx](../apps/web/src/pages/PublicBookingCustomerPortalPage.tsx)
- [apps/api/src/middlewares/auth.ts](../apps/api/src/middlewares/auth.ts)
- [apps/api/src/middlewares/tenant.ts](../apps/api/src/middlewares/tenant.ts)
- [apps/api/src/routes/index.ts](../apps/api/src/routes/index.ts)
- [apps/api/prisma/schema.prisma](../apps/api/prisma/schema.prisma)
- [docs/notificaciones-in-app.md](./notificaciones-in-app.md)
- [docs/landing-publica-dominios.md](./landing-publica-dominios.md)
- [docs/seguridad-2fa-despliegue.md](./seguridad-2fa-despliegue.md)

## 20. Alcance explícitamente excluido de este plan

Este plan no propone tocar en esta tarea:

- Mercado Pago
- Rebill
- selección de provider SaaS
- planes
- suscripciones
- migraciones Prisma en esta tarea
- deploy
- pagos SaaS
- referidos
- 2FA

Tampoco propone implementar código todavía. El objetivo de este documento es dejar un roadmap incremental, seguro y alineado al estado real del repo.