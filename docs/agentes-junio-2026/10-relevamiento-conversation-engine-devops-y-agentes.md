# Relevamiento — Conversation Engine para DevOps y agentes de desarrollo

## 1. Resumen ejecutivo

- El `Conversation Engine` actual sí existe en código y no está sólo en documentación.
- La base real hoy está compuesta por `ConversationThread`, `ConversationMessage`, `CommunicationWebhookEvent` y `PhoneVerificationChallenge`.
- El núcleo actual ya persiste inbound y outbound, deduplica deliveries de webhook, resuelve participantes por teléfono y expone observabilidad y resolución manual vía Superadmin.
- La implementación actual no es todavía un motor conversacional completo multi-canal: está abstraída a nivel de provider, pero operativamente sólo soporta `WHATSAPP` + `META_CLOUD`.
- No existen todavía modelos separados para `CommunicationConversation`, `CommunicationParticipant`, `CommunicationDeliveryAttempt` ni `CommunicationTemplate` en Prisma. En la práctica esos roles hoy los cubren parcialmente `ConversationThread`, `ConversationMessage` y configuraciones/plantillas dispersas.
- No existen endpoints operativos tipo `/api/communications/conversations/:id/reply` ni `/api/communications/messages/send` para uso de negocio general. El envío real hoy entra por `sendConversationTextMessage()` y se usa desde phone verification y pruebas Superadmin.
- La validación móvil profesional está implementada y es una prueba importante de reutilización del núcleo: el OTP es interno, hasheado, con expiración, intentos máximos y cooldown; WhatsApp es canal de entrega, no fuente de verdad.
- Para un Bot DevOps interno, la base actual sirve como fundación de canal, trazabilidad y auditoría, pero no conviene mezclar ese uso directamente con conversaciones de clientes sin una capa o namespace separado y modelos adicionales de ejecución/aprobación.
- Para flujos de desarrollo asistido con Qwen/Copilot, no conviene arrancar guardando todo en este engine productivo. El primer slice seguro debería ser documental y local, con bitácoras en `docs/agent-runs/` y guardrails explícitos, antes de considerar tablas nuevas.
- Recomendación principal: reutilizar el núcleo conversacional existente como capa de transporte/auditoría de mensajes, pero construir la automatización DevOps y de agentes en una capa separada sobre ese núcleo, con aislamiento de permisos, storage y aprobación humana.

## 2. Mapa de archivos revisados

| Archivo | Qué contiene | Relevancia | Estado |
|---|---|---|---|
| `apps/api/prisma/schema.prisma` | Enums y modelos reales del engine y phone verification | Fuente de verdad de persistencia | implementado |
| `apps/api/prisma/migrations/20260605193000_add_conversation_engine_foundation/migration.sql` | Fundación Prisma para `ConversationThread` y `ConversationMessage` | Confirma alcance real de fase 2 | implementado |
| `apps/api/prisma/migrations/20260605233000_add_communication_webhook_events/migration.sql` | Persistencia e índices de `CommunicationWebhookEvent` | Confirma deduplicación e ingestión | implementado |
| `apps/api/prisma/migrations/20260606110000_add_phone_verification_challenges/migration.sql` | Persistencia de OTP móvil | Confirma slice Fase 4 | implementado |
| `apps/api/src/modules/communications.ts` | Webhook GET/POST de WhatsApp y validación de firma | Entrada pública real del engine | implementado |
| `apps/api/src/services/conversation-engine.service.ts` | Ingesta, routing, persistencia, listados, resolución manual y envío saliente | Núcleo real del engine | implementado |
| `apps/api/src/services/communication-providers.service.ts` | Abstracción de provider y envío por WhatsApp | Prueba de desacople parcial | parcial |
| `apps/api/src/services/whatsapp-config.service.ts` | Runtime config, masking, import desde env, validación y test | Base operativa y de seguridad | implementado |
| `apps/api/src/modules/system.ts` | Endpoints Superadmin para estado, eventos, threads, config y tests | Superficie de operación técnica | implementado |
| `apps/api/src/modules/auth.ts` | OTP móvil real y uso de `sendConversationTextMessage()` | Caso de uso ya montado sobre el engine | implementado |
| `apps/api/src/routes/index.ts` | Registro de rutas `/communications` y `/system` | Confirma exposición real | implementado |
| `apps/api/src/modules/communications.whatsapp.test.ts` | Tests de handshake, firma, payloads, deduplicación y asociación con booking | Evidencia de robustez del webhook | implementado |
| `apps/api/src/modules/auth.profile.test.ts` | Tests de OTP start/confirm/resend/block/cancel | Evidencia del slice de phone verification | implementado |
| `apps/web/src/pages/SystemMercadoPagoPage.tsx` | UI técnica de WhatsApp: tabs de estado, eventos, configuración y pruebas | Configuración operativa real | implementado |
| `apps/web/src/pages/SystemMessageEnginePage.tsx` | Resumen funcional del motor de mensajería y políticas de uso | Vista funcional, no inbox | parcial |
| `apps/web/src/pages/SystemMessageEnginePage.test.tsx` | Tests de la sección “Motor de Mensajería” | Cobertura de UX funcional | implementado |
| `apps/web/src/pages/ProfessionalProfilePage.tsx` | UI de verificación móvil por WhatsApp | Caso de uso reutilizando el engine | implementado |
| `apps/web/src/pages/ProfessionalProfilePage.test.tsx` | Test UI mínimo del flujo de start | Cobertura frontend parcial | parcial |
| `packages/shared/src/notifications.ts` | Contratos de notificaciones in-app; no define contratos del engine | Confirma que no hay shared contracts de conversaciones aún | no aplica |
| `docs/canales-comunicacion-whatsapp-business-platform.md` | Roadmap extenso y estado declarado de comunicaciones | Base documental previa | parcial |
| `docs/Implementaciones Futuras en cartera/plan-automatizacion-whatsapp-gpt-copilot-deploy.md` | Propuesta previa para bot interno con WhatsApp, GPT, Copilot y deploy seguro | Antecedente directo para este relevamiento | parcial |

## 3. Modelos Prisma encontrados

| Modelo | Propósito | Campos relevantes | Relaciones | Brechas |
|---|---|---|---|---|
| `ConversationThread` | Hilo conversacional persistido | `channel`, `provider`, `externalContactKey`, `participantKind`, `resolutionStatus`, `participantUserId`, `clienteId`, `barberoId`, `cuentaId`, `barberiaId`, `sucursalId`, `lastInboundAt`, `lastOutboundAt` | `messages: ConversationMessage[]` | No tiene `assignedUserId`, estado abierto/cerrado, namespace, tipo de caso de uso, branch/PR/issue ni aprobaciones |
| `ConversationMessage` | Mensaje inbound/outbound persistido | `direction`, `kind`, `externalMessageId`, `textBody`, `externalStatus`, `payloadJson`, `actorKind`, referencias tenant/actor | `thread -> ConversationThread` | No soporta delivery attempts, adjuntos, audio, transcript, command runs, exit codes ni aprobaciones |
| `CommunicationWebhookEvent` | Persistencia de ingreso y procesamiento de eventos de provider | `eventType`, `providerEventId`, `phoneNumberId`, `externalContactId`, `payloadJson`, `processingStatus`, `dedupeKey`, `rawBodyFingerprint` | Sin relación directa a thread/message | No guarda `signatureValid` explícito, normalized payload separado, ni relación directa a `ConversationMessage` |
| `PhoneVerificationChallenge` | OTP interno para validación móvil | `phoneE164`, `codeHash`, `status`, `attempts`, `maxAttempts`, `cooldownUntil`, `expiresAt`, `verifiedAt`, `lastSentMessageId` | `user -> Usuario` | No es genérico para otros desafíos; sirve para OTP, no para aprobación DevOps |
| `TechnicalAuditLog` | Auditoría técnica y de seguridad | `action`, `entityType`, `entityId`, `metadataJson`, `actorUserId`, `ip`, `userAgent` | `actorUser -> Usuario?` | No reemplaza storage estructurado de ejecuciones de agentes |

### Enums encontrados

| Enum | Valores relevantes | Observación |
|---|---|---|
| `ConversationChannelType` | `WHATSAPP` | Sólo un canal real hoy |
| `ConversationParticipantKind` | `CLIENTE`, `PROFESIONAL`, `OWNER`, `ADMINISTRATOR`, `DEVOPS`, `UNKNOWN` | `DEVOPS` ya existe en el modelo, buen indicio para extensión futura |
| `ConversationDirection` | `INBOUND`, `OUTBOUND`, `SYSTEM` | Hay soporte de dirección, pero no flujos complejos de comandos |
| `ConversationMessageKind` | `TEXT`, `STATUS`, `EVENT` | No hay `AUDIO`, `FILE`, `COMMAND`, `TRANSCRIPT` |
| `ConversationResolutionStatus` | `RESOLVED`, `AMBIGUOUS`, `UNRESOLVED` | Resuelve identidad, no ownership operativo del thread |
| `CommunicationWebhookProcessingStatus` | `RECEIVED`, `PROCESSED`, `FAILED` | Útil para observabilidad técnica |
| `PhoneVerificationChallengeStatus` | `PENDING`, `VERIFIED`, `EXPIRED`, `BLOCKED`, `CANCELLED` | Slice OTP ya maduro |

### Modelos sugeridos en documentación que todavía no existen como tales

- No existe `CommunicationConversation`; el nombre real es `ConversationThread`.
- No existe `CommunicationMessage`; el nombre real es `ConversationMessage`.
- No existe `CommunicationParticipant`.
- No existe `CommunicationDeliveryAttempt`.
- No existe `CommunicationTemplate` como modelo Prisma del engine.
- No existe `DevOpsConversation`.
- No existe `DevOpsMessage`.
- No existe `DevOpsCommandRun`.
- No existe `DevOpsApproval`.

## 4. Servicios backend encontrados

| Servicio/módulo | Responsabilidades | Dependencias | Riesgos |
|---|---|---|---|
| `conversation-engine.service.ts` | Resolver contexto por teléfono, persistir threads/messages, listar threads, listar mensajes, candidatos, resolución manual, ingesta webhook, envío saliente, status del engine | Prisma, `normalizePhone`, provider resolver, public booking, `systemSettingsService` | Mezcla ya lógica de ingesta, routing, persistencia y parte de casos de uso; si crece DevOps conviene no cargar este archivo con runners/comandos |
| `communication-providers.service.ts` | Resolver provider por canal y enviar texto | `sendWhatsAppTestMessage()` | La abstracción existe, pero hoy es un registro hardcoded de un solo provider y sólo soporta texto |
| `whatsapp-config.service.ts` | Leer config desde DB/env, masking, import, validación, test connection, warnings/errors | `secretService`, `systemSettingsService`, `env`, Prisma | Muy útil y reusable; no debe contaminarse con lógica de negocio de bots/agentes |
| `communications.ts` | Handshake GET, parser JSON raw, firma HMAC, entrada del webhook | `ingestWhatsAppWebhook`, `resolveWhatsAppRuntimeConfig`, `verifyWhatsAppWebhookSignature` | Bien acotado; no debe empezar a ejecutar automatizaciones sensibles en línea |
| `auth.ts` | OTP: generar challenge, enviar código, confirmar, reenviar, auditar | `resolveWhatsAppRuntimeConfig`, `resolveCommunicationProvider`, Prisma, hashing | Prueba que WhatsApp hoy es canal de entrega; no conviene convertir este patrón en “cualquier comando por WhatsApp” sin otra capa |
| `system.ts` | Configuración técnica, eventos, engine status, threads, mensajes, resolución manual, tests | Prisma, servicios de WhatsApp y engine, control de acceso de sistema | Ya es superficie poderosa de observabilidad; mezclarle runners DevOps sin diseño separado elevaría riesgo |

## 5. Endpoints encontrados

| Método | Ruta | Auth requerida | Tenant requerido | Uso actual | Brechas |
|---|---|---|---|---|---|
| `GET` | `/api/communications/whatsapp/webhook` | No | No | Handshake de Meta | Sólo webhook, no inbox funcional |
| `POST` | `/api/communications/whatsapp/webhook` | No | No | Ingesta de mensajes/statuses con firma y dedupe | No dispara bots/agentes ni comandos |
| `GET` | `/api/system/communications/whatsapp/status` | Sí, `systemAccess` | No | Estado masked de WhatsApp | Técnica, no operativa por tenant |
| `GET` | `/api/system/communications/whatsapp/events` | Sí, `systemAccess` | No | Listado paginado de `CommunicationWebhookEvent` | No hay drilldown a delivery attempts porque no existen |
| `GET` | `/api/system/communications/engine/status` | Sí, `systemAccess` | No | Capacidades declaradas del engine | Declarativo, no expone backlog/outbox |
| `GET` | `/api/system/communications/threads` | Sí, `systemAccess` | No | Listado técnico de threads | No existe equivalente tenant para operación diaria |
| `GET` | `/api/system/communications/threads/:threadId/messages` | Sí, `systemAccess` | No | Mensajes de un thread | Lectura técnica, no reply |
| `GET` | `/api/system/communications/threads/:threadId/candidates` | Sí, `systemAccess` | No | Candidatos de resolución por identidad | No asigna ownership ni SLA |
| `PATCH` | `/api/system/communications/threads/:threadId/resolve` | Sí, `systemAccess` | No | Resolución manual de thread | No hay asignación/cierre/reapertura |
| `PUT` | `/api/system/communications/whatsapp/config` | Sí, `systemAccess` | No | Guardado de config segura | Técnica |
| `POST` | `/api/system/communications/whatsapp/import-env` | Sí, `systemAccess` | No | Import desde `.env` | Técnica |
| `POST` | `/api/system/communications/whatsapp/test` | Sí, `systemAccess` | No | Test de conexión o envío de mensaje | Sirve como prueba manual, no como API pública del engine |
| `POST` | `/api/auth/phone-verification/start` | Sí | No | Alias legado para iniciar OTP | Reusa engine indirectamente |
| `POST` | `/api/me/phone-verification/start` | Sí | No | Iniciar OTP móvil | Caso de uso real del engine |
| `POST` | `/api/me/phone-verification/confirm` | Sí | No | Confirmar OTP | Estado de verdad interno |
| `POST` | `/api/me/phone-verification/resend` | Sí | No | Reenviar OTP | Cooldown y abuso controlados |

### Endpoints documentados pero no encontrados como rutas reales

- No existe `POST /api/communications/messages/send`.
- No existe `GET /api/communications/messages/:id`.
- No existe `GET /api/communications/conversations`.
- No existe `GET /api/communications/conversations/:id`.
- No existe `POST /api/communications/conversations/:id/reply`.
- No existe `POST /api/communications/conversations/:id/assign`.
- No existe `POST /api/communications/conversations/:id/close`.
- No existe `POST /api/communications/internal-assistant/query`.
- No existe `GET /api/communications/internal-assistant/history`.

## 6. UI Superadmin / Web encontrada

- Existe una UI técnica fuerte en `apps/web/src/pages/SystemMercadoPagoPage.tsx` para WhatsApp con tabs `status`, `events`, `configuration` y `tests`.
- Esa pantalla permite ver estado operativo, warnings, config masked, importar desde env y ejecutar test controlado.
- Existe una segunda UI más funcional en `apps/web/src/pages/SystemMessageEnginePage.tsx` con tabs `summary`, `channels`, `use-cases`, `templates`, `deliveries` y `events`.
- `SystemMessageEnginePage` hoy funciona más como panel de política funcional y overview que como bandeja real: no lista envíos reales, no lista templates persistidos y no tiene reply/assign/close.
- La UI de `ProfessionalProfilePage.tsx` ya muestra OTP pendiente, expiración, intentos restantes y cooldown, lo que confirma un caso de uso productivo sobre el engine.

### Estado de configuración

- Estado técnico de WhatsApp: implementado.
- Observabilidad de webhooks: implementada.
- Resumen funcional del motor: implementado pero parcial.
- Inbox operativa barbería ↔ cliente: no implementada.
- UI específica para DevOps Bot: no implementada.
- UI específica para runs de agentes Qwen/Copilot: no implementada.

### Brechas UX

- No existe separación visual entre conversaciones de cliente y futuras conversaciones internas DevOps.
- No existe panel de aprobaciones sensibles.
- No existe vista de ejecuciones, logs, exit codes, branch, commit o PR.
- No existe timeline de prompts/respuestas de agentes.
- No existe política explícita en UI para bloquear producción, `.env.production`, pagos o migraciones.

## 7. Tests existentes

### Tests encontrados

- `apps/api/src/modules/communications.whatsapp.test.ts`
  - cubre handshake GET;
  - firma `X-Hub-Signature-256` con raw body exacto;
  - rechazo por firma faltante/inválida;
  - persistencia de `CommunicationWebhookEvent` y `ConversationMessage`;
  - payload completo y payload parcial `{ field, value }`;
  - asociación de mensaje inbound con `PublicBookingRequest` asistido;
  - deduplicación por fingerprint/delivery.

- `apps/api/src/modules/auth.profile.test.ts`
  - `start` persiste estado pendiente;
  - degradación segura si `PhoneVerificationChallenge` no está disponible;
  - `confirm` valida código y marca `phoneVerifiedAt`;
  - `resend` aplica cooldown;
  - bloqueo por intentos inválidos;
  - cambiar número cancela challenge anterior.

- `apps/web/src/pages/SystemMessageEnginePage.test.tsx`
  - sección propia de “Motor de Mensajería”;
  - visibilidad de WhatsApp/SMTP/In-App sin exponer secrets;
  - navegación a configuración técnica.

- `apps/web/src/pages/ProfessionalProfilePage.test.tsx`
  - usa el teléfono profesional actualizado para iniciar validación;
  - mantiene disponible la vista de seguridad.

### Qué falta cubrir

- Envío outbound del engine fuera de test técnico.
- Respuesta a conversaciones desde UI o endpoint real.
- Permisos tenant por conversación operativa.
- Casos con actor `DEVOPS` reales.
- Adjuntos, audio y transcripción.
- Guardrails de aprobación antes de acciones sensibles.
- Registro estructurado de comandos, exit codes, artifacts y ramas.

## 8. Evaluación para Bot DevOps

### Factibilidad

Sí, el engine actual puede servir como base parcial para un Bot DevOps, pero no como solución completa.

### Piezas reutilizables

- Webhook oficial de WhatsApp con handshake y firma.
- Parser con `rawBody` exacto.
- Deduplicación de deliveries.
- Persistencia de hilos y mensajes.
- `ConversationParticipantKind.DEVOPS` ya existe.
- `TechnicalAuditLog` para trazabilidad técnica.
- Configuración segura de WhatsApp y test controlado.
- Envío outbound reutilizable con `sendConversationTextMessage()`.

### Piezas faltantes

- Namespace o separación de dominio entre conversaciones de cliente y DevOps.
- Modelos de aprobación explícita.
- Modelos de ejecución de comandos.
- Registro de artifacts, logs, exit code, duración y entorno.
- Policies de comandos permitidos/prohibidos.
- Doble confirmación para producción o migraciones.
- Aislamiento por runner local/remoto.
- Manejo de audio, transcripción y resumen si ese caso entra en alcance.

### Riesgos si se mezcla con conversaciones de clientes

- Contaminación de threads por número/phone match.
- Exposición de datos operativos o comerciales en un hilo técnico.
- Posibilidad de que una automatización de DevOps use rutas o storage pensado para atención al cliente.
- Auditoría insuficiente para comandos peligrosos si sólo se persiste `ConversationMessage`.
- Difícil separación de permisos, retención y observabilidad.

### Arquitectura recomendada

- Reutilizar el mismo transporte/base conversacional.
- Crear un namespace separado dentro del dominio lógico, por ejemplo `useCase=DEVOPS_AUTOMATION` o `threadDomain=DEVOPS`.
- No crear todavía otro webhook ni otro provider si el canal de entrada es el mismo número oficial.
- Sí crear storage separado para ejecución y aprobación.

### Modelos futuros recomendados

- `DevOpsCommandRun`
  - `id`, `threadId`, `requestedBy`, `sourceMessageId`, `intent`, `normalizedInstruction`, `riskLevel`, `status`, `runnerKind`, `startedAt`, `finishedAt`, `exitCode`, `stdoutSnippet`, `stderrSnippet`, `artifactsJson`.
- `DevOpsApproval`
  - `id`, `commandRunId`, `approvalType`, `requiredPhrase`, `status`, `requestedAt`, `approvedAt`, `approvedByUserId`, `expiresAt`.
- `DevOpsWorkItem`
  - `id`, `commandRunId`, `provider`, `issueUrl`, `prUrl`, `branchName`, `commitSha`, `resultSummary`.

No recomiendo crear `DevOpsConversation` y `DevOpsMessage` duplicando todo desde el día 1. Sería mejor reutilizar `ConversationThread`/`ConversationMessage` y agregar tablas laterales específicas para automatización.

### MVP recomendado

1. Inbound de WhatsApp autorizado sólo para números permitidos.
2. Clasificación como thread `DEVOPS` separado del tráfico de clientes.
3. Comandos sólo observacionales o documentales.
4. Ejecuciones locales en modo controlado sin deploy.
5. Registro de run + aprobación antes de cualquier acción sensible.

## 9. Evaluación para desarrollo asistido con Qwen

### Factibilidad

Sí, pero no conviene empezar dentro del engine productivo ni en DB como primer paso.

### Qué registrar

- prompt original;
- prompt normalizado;
- plan propuesto por el agente;
- archivos tocados;
- comandos ejecutados;
- stdout/stderr resumidos;
- exit code;
- build/test status;
- branch, commit y PR;
- aprobaciones o rechazos humanos;
- guardrails aplicados.

### Cómo aislar de producción

- comenzar fuera del runtime productivo;
- no leer ni escribir `.env.production`;
- no ejecutar deploy;
- no ejecutar `prisma db push`;
- no usar credenciales reales de pagos;
- marcar cada run con `executionScope=LOCAL_WSL`, `REMOTE_RUNNER` o `PRODUCTION_FORBIDDEN`.

### ¿Conviene meterlo dentro del Conversation Engine actual?

No como primer paso.

El engine actual sirve para recibir y notificar, pero no es todavía el storage correcto para bitácoras técnicas complejas. `ConversationMessage.payloadJson` es útil para metadata chica, no para reemplazar un sistema de runs reproducibles.

### ¿Conviene hacerlo primero como documentación en `docs/agent-runs/`?

Sí. Es el primer slice más seguro.

### ¿Conviene crear tablas nuevas en el futuro?

Sí, si el flujo demuestra valor y frecuencia. Recién ahí conviene pasar de bitácora documental a storage estructurado.

### Arquitectura mínima segura

1. `docs/agent-runs/` para bitácora por slice.
2. `docs/agent-prompts/` para prompts y plantillas reutilizables.
3. Guardrail documental centralizado con comandos prohibidos.
4. Ejecución local controlada en WSL o runner aislado.
5. Si entra WhatsApp luego, usarlo sólo como entrada/notificación, no como shell remota.

### Modelo futuro opcional

- `AgentRun`
  - `id`, `source`, `agentName`, `model`, `scope`, `status`, `summary`, `branchName`, `commitSha`, `prUrl`, `startedAt`, `finishedAt`.
- `AgentRunStep`
  - `agentRunId`, `stepType`, `promptText`, `responseSummary`, `filesChangedJson`, `commandsJson`, `exitCode`, `artifactsJson`.
- `AgentGuardrailDecision`
  - `agentRunId`, `ruleCode`, `decision`, `detailsJson`, `createdAt`.

### MVP recomendado

1. Docs primero.
2. Logs estructurados en archivos Markdown/YAML por run.
3. Nada de DB hasta que haya patrón estable.
4. Nada de integración directa con producción.

## 10. Riesgos y guardrails

- No ejecutar comandos peligrosos sin aprobación humana explícita.
- No tocar producción.
- No tocar `.env.production`.
- No exponer secretos ni tokens completos.
- No mezclar mensajes de clientes con DevOps en el mismo dominio operativo.
- No permitir deploy directo desde WhatsApp o desde un agente sin workflow aprobatorio.
- No permitir `prisma db push`.
- No ejecutar migraciones sin revisión humana.
- No tocar pagos, Mercado Pago, Rebill ni provider selection.
- No permitir lectura/escritura libre de credenciales del sistema.
- No permitir shell arbitraria desde un mensaje conversacional.
- No usar `ConversationMessage` como sustituto único de auditoría de ejecución.
- No dejar que un número mal resuelto por phone match acceda a flujos internos DevOps.
- Separar explícitamente `tenant`/`platform`/`devops`/`agent-run`.

## 11. Recomendación de roadmap

### Fase A — Bitácora documental de agentes en `docs/agent-runs/`

- Estandarizar un formato por run.
- Guardar objetivo, prompt, plan, comandos, resultados, riesgos y aprobaciones.

### Fase B — Templates de prompts en `docs/agent-prompts/`

- Prompts base para relevamiento, implementación, review, validación y rollback.

### Fase C — Integración local con Qwen en WSL

- Runner local controlado, sin producción.
- Guardrails por comandos permitidos.

### Fase D — Registro estructurado opcional en DB

- Sólo si el uso se vuelve repetido y necesita consultas, filtros o auditoría más fuerte.

### Fase E — DevOps Bot controlado

- Entrada por WhatsApp sólo para números permitidos.
- Aprobación explícita y sin deploy automático.

### Fase F — Runner remoto aislado

- Ambiente separado del runtime productivo.
- Política de permisos mínimos y artifacts controlados.

### Fase G — Integración con GitHub PR/issues

- Sincronización de issue, branch, PR, checks y estado de validación.

## 12. Checklist de próximos pasos

1. Confirmar si el primer slice será sólo documental o también incluirá runner local controlado.
2. Crear `docs/agent-runs/` con plantilla base por ejecución.
3. Crear `docs/agent-prompts/` con prompts para relevamiento, implementación, review y validación.
4. Definir lista explícita de comandos prohibidos y comandos permitidos.
5. Definir separación de dominios: `CUSTOMER`, `PROFESSIONAL`, `PLATFORM`, `DEVOPS`, `AGENT_RUN`.
6. Diseñar tabla futura `DevOpsCommandRun` antes de cualquier integración con WhatsApp interno.
7. Diseñar tabla futura `DevOpsApproval` para doble confirmación.
8. Decidir si `ConversationThread` llevará metadata de namespace o si la separación irá a una tabla lateral.
9. No exponer el flujo en UI operativa multi-tenant hasta tener aislamiento fuerte.
10. Mantener fuera del MVP: deploy, producción, pagos, migraciones reales y edición de secretos.

## Conclusión final

1. ¿El Conversation Engine actual está suficientemente avanzado para servir de base?

Sí, como base de transporte, persistencia mínima, auditoría y operación técnica sobre WhatsApp. No, si se lo interpreta como engine completo para automatización DevOps o coordinación integral de agentes.

2. ¿Qué faltaría para usarlo como DevOps Bot?

Namespace o dominio separado, autorización por números permitidos, tablas de `command run` y `approval`, runner aislado, guardrails duros, storage de logs/exit codes/artifacts y prohibición técnica de acciones sensibles por defecto.

3. ¿Qué faltaría para usarlo como soporte de desarrollo con Qwen?

Bitácora estructurada, plantillas de prompts, registro de archivos/comandos/resultados, asociación a branch/PR, guardrails de entorno y eventualmente tablas nuevas si el patrón se consolida.

4. ¿Conviene reutilizar el mismo núcleo o crear una capa separada?

Conviene reutilizar el mismo núcleo sólo como capa base de conversación/canal y crear una capa separada para DevOps y agentes. No conviene mezclar ambos problemas en las tablas actuales sin aislamiento adicional.

5. ¿Cuál sería el primer slice seguro para implementar?

`docs/agent-runs/` + `docs/agent-prompts/` + guardrails explícitos de comandos y alcance. Ese slice deja trazabilidad y disciplina sin tocar producción, sin abrir riesgos conversacionales y sin forzar todavía cambios de Prisma.