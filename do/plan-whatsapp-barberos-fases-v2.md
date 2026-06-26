# Gran Plan WhatsApp Automation — BarberOS Fashion

**Estado:** Plan / no implementado
**Fecha:** 2026-06-26
**Versión:** v2 — arquitectura dual complementaria
**Prioridad:** primero implementar el canal institucional BarberOS; luego conectar el canal del owner/salón para reservas.

## 0. Corrección conceptual importante

Este plan no plantea elegir entre `BARBEROS_NUMBER` y `OWNER_NUMBER`. No son alternativas comerciales ni técnicas excluyentes.

La decisión correcta es una **arquitectura dual complementaria**:

1. **Canal institucional BarberOS Fashion**: BarberOS habla con prospectos, owners y cuentas SaaS.
2. **Canal operativo del salón**: cada salón habla con sus propios clientes finales desde su número conectado.

Necesitamos las dos cosas. La diferencia no es cuál elegir, sino **qué tipo de conversación corresponde a cada canal**.

Principio rector:

```text
BarberOS habla con sus clientes SaaS.
Cada salón habla con sus clientes finales.
```

---

## 1. Dos canales obligatorios, dos utilidades distintas

| Canal | Remitente | Utilidad principal | Usuarios destinatarios | Quién asume consumo Meta |
|---|---|---|---|---|
| **Canal institucional BarberOS** | `+54 9 291 4444509` · BarberOS Fashion | Comercial, soporte SaaS, demos, onboarding, trial y avisos de cuenta BarberOS | Prospectos, owners, administradores de cuentas SaaS | BarberOS |
| **Canal operativo del owner/salón** | Número propio del salón conectado por Cloud API | Reservas y comunicaciones transaccionales con clientes finales | Clientes finales del salón | Owner / negocio en Meta |

No se debe presentar como `BARBEROS_NUMBER vs OWNER_NUMBER`. La formulación correcta es:

```text
BARBEROS_CHANNEL + OWNER_CHANNEL
```

O, a nivel técnico:

```text
PLATFORM_CHANNEL + ACCOUNT_CHANNEL
```

---

## 2. Canal institucional BarberOS Fashion

### 2.1 Objetivo

Usar el número institucional `+54 9 291 4444509` como canal comercial y de soporte inicial de BarberOS Fashion.

### 2.2 Usos incluidos

- bot de consultas;
- árbol de respuestas;
- demos;
- soporte comercial;
- onboarding de owners;
- seguimiento de prueba gratuita;
- avisos de cuenta BarberOS;
- ayuda comercial vinculada a LANDING30 y trial/beneficios;
- contacto desde Instagram, Facebook y landing principal.

### 2.3 Usos excluidos

Este canal no debe operar reservas de terceros:

- no confirmar turnos de salones;
- no enviar recordatorios de turnos de salones;
- no cancelar o reprogramar citas de clientes finales;
- no usarlo como fallback del owner;
- no mezclarlo con DevOps ni comandos técnicos.

### 2.4 Árbol inicial de chat institucional

#### Mensaje de bienvenida

```text
Hola 👋 Soy BarberOS Fashion.

Ayudamos a peluquerías, barberías y centros de estética a ordenar agenda, reservas online, clientes, ventas, caja, stock, profesionales y reportes.

¿En qué te puedo ayudar?

1. Quiero conocer BarberOS
2. Quiero ver una demo
3. Quiero probar gratis
4. Ya me registré y necesito ayuda
5. Quiero saber precios
6. Soy cliente de un salón y tengo una consulta sobre mi turno
7. Hablar con una persona
```

#### Flujo por opción

| Opción | Intención | Respuesta / acción | Datos a capturar | Siguiente paso |
|---|---|---|---|---|
| 1 | Conocer BarberOS | Explicar propuesta de valor en 3 líneas | Tipo de negocio, ciudad, cantidad de profesionales | Ofrecer demo o prueba |
| 2 | Ver demo | Pedir datos mínimos para coordinar | Nombre, negocio, ciudad, horario preferido | Derivar a humano / agenda |
| 3 | Probar gratis | Enviar link con LANDING30 o beneficio vigente | Nombre, negocio, email opcional | Crear seguimiento trial |
| 4 | Ayuda onboarding | Identificar bloqueo | Email/cuenta, etapa: registro, profesionales, agenda, landing, pagos | Guiar o derivar |
| 5 | Precios | Pedir dimensión del negocio | Profesionales, sucursales, país | Recomendar plan |
| 6 | Cliente final de salón | Aclarar que BarberOS no gestiona turnos desde este canal | Nombre del salón si lo informa | Derivar al WhatsApp/landing del salón si existe |
| 7 | Humano | Confirmar derivación | Motivo breve | Asignar a Alejandro / soporte |

#### Fallbacks

| Situación | Respuesta esperada |
|---|---|
| Mensaje no entendido | Volver al menú principal |
| Consulta de reserva de un salón | “Este es el WhatsApp de BarberOS Fashion. Para modificar o consultar tu turno, contactá al salón donde reservaste.” |
| Reclamo de cliente final | Pedir nombre del salón y derivar, sin intervenir en la reserva |
| Comando técnico / DevOps | No ejecutar nada; derivar a soporte interno autorizado |
| Intención comercial alta | Pedir datos mínimos y pasar a humano |

---

## 3. Canal operativo del owner/salón

### 3.1 Objetivo

Permitir que cada owner conecte su propio WhatsApp Business por Cloud API para que las comunicaciones con clientes finales salgan desde el número del salón.

### 3.2 Usos incluidos

- reservas;
- confirmaciones;
- recordatorios;
- cancelaciones;
- reprogramaciones;
- mensajes a clientes finales;
- solicitudes públicas de turno;
- links seguros al portal del cliente;
- avisos derivados de la landing pública.

### 3.3 Regla de producto

Si el mensaje es para un cliente final de un salón, debe salir desde el número del salón.

```text
Cliente final del salón → número del salón.
Owner/prospecto de BarberOS → número institucional BarberOS.
```

### 3.4 Regla de no fallback

Si el owner no conectó su número, el sistema no debe enviar automáticamente reservas desde el número institucional BarberOS.

Debe mostrar un aviso interno:

```text
WhatsApp automático no disponible: conectá el WhatsApp Business de tu salón para enviar confirmaciones y recordatorios automáticos.
```

---

## 4. Roadmap maestro por fases

Las fases están ordenadas por prioridad de implementación, no por importancia de producto. Las dos líneas son necesarias.

| Fase | Línea | Objetivo | Resultado esperado |
|---|---|---|---|
| 0 | Común | Alinear arquitectura dual complementaria | Documento y naming claros: `PLATFORM_CHANNEL` + `ACCOUNT_CHANNEL` |
| 1 | Institucional | Configurar Meta/Cloud API para `+54 9 291 4444509` | Canal institucional técnico validado |
| 2 | Institucional | Clasificar conversaciones institucionales y agregar guardrails | Threads comerciales separados de reservas/DevOps |
| 3 | Institucional | Implementar árbol básico de chat | Bot simple para consultas, demo, prueba, precios y humano |
| 4 | Institucional | Seguimiento trial/onboarding | Mensajes y estados de activación de owners |
| 5 | Owner/salón | Diseñar UI y flujo Embedded Signup | Configuración → WhatsApp → Conectar mi WhatsApp Business |
| 6 | Owner/salón | Guardar conexión tenant-aware | WABA ID, phoneNumberId, estado y token cifrado |
| 7 | Owner/salón | Enviar mensaje de prueba desde el número del salón | Owner valida que el canal funciona |
| 8 | Owner/salón | Primer evento transaccional de reservas | `booking_request_received` o `appointment_confirmed` |
| 9 | Owner/salón | Recordatorios, cancelaciones y reprogramaciones | Automatización básica completa de reservas |
| 10 | Común | Métricas y observabilidad | Dashboard de uso institucional y operativo separado |

---

## 5. Modelo técnico mínimo recomendado

No crear dos plataformas de mensajería separadas. Crear una base común de canal con propiedad/uso diferenciado.

### 5.1 Entidad conceptual

```text
WhatsAppChannel
```

Campos mínimos sugeridos:

| Campo | Uso |
|---|---|
| `ownerType` | `PLATFORM` o `ACCOUNT` |
| `useCase` | `PLATFORM_COMMERCIAL` o `TENANT_BOOKING` |
| `accountId` | Solo para canales de owner/salón |
| `barberiaId` | Solo para canales de owner/salón |
| `wabaId` | Identificador WABA |
| `phoneNumberId` | Clave crítica para routing inbound/outbound |
| `displayPhoneNumber` | Número visible |
| `status` | Estado operativo |
| `tokenCiphertext` | Token cifrado si aplica |
| `lastError` | Diagnóstico |
| `connectedAt` | Auditoría |

### 5.2 Estados simples

```text
NO_CONECTADO
CONECTANDO
CONECTADO
PENDIENTE_VERIFICACION
FALTA_METODO_PAGO
ERROR_PERMISOS
DESCONECTADO
```

### 5.3 Routing

```text
Webhook entrante
↓
Leer phone_number_id
↓
Buscar WhatsAppChannel por phoneNumberId
↓
Si ownerType = PLATFORM:
    tratar como conversación institucional BarberOS
Si ownerType = ACCOUNT:
    tratar como conversación tenant/salón
```

---

## 6. Costos y comercialización

### 6.1 BarberOS institucional

BarberOS paga el consumo Meta del número institucional porque el canal trabaja para adquisición, soporte comercial y onboarding de la SaaS.

### 6.2 Owner/salón

La automatización está incluida en la mensualidad de BarberOS, pero el consumo Meta del número propio del salón corre por cuenta del owner en Meta.

Mensaje comercial recomendado:

```text
WhatsApp automático incluido en tu plan.
Los cargos de mensajería de WhatsApp/Meta se facturan según uso desde la cuenta del negocio.
```

### 6.3 Fórmula simple para owner

```text
mensajes/mes ≈ turnos_mes × mensajes_promedio_por_turno
```

Primera estimación:

```text
2 a 3 mensajes por turno
```

---

## 7. Criterios de aceptación globales

- Existen dos canales complementarios, no alternativos.
- El canal institucional responde consultas, demos, trial, onboarding y soporte comercial.
- El canal institucional no procesa reservas de clientes finales.
- El canal owner/salón permite conectar WhatsApp Business propio.
- Las reservas y mensajes a clientes finales salen desde el número del salón.
- Si el owner no conecta su número, no se usa automáticamente el número BarberOS.
- El routing se resuelve por `phone_number_id`.
- No se mezclan DevOps, comercial institucional y reservas.
- Los costos quedan claramente separados: BarberOS paga su canal; el owner paga su consumo Meta.

---

## 8. Prompt actualizado para Copilot

```text
Actuá como agente técnico senior de BarberOS / Barberos.Fashion.

Necesito corregir el enfoque del plan WhatsApp: no es BARBEROS_NUMBER vs OWNER_NUMBER. No es una elección entre alternativas.

La arquitectura correcta es dual y complementaria:

1. PLATFORM_CHANNEL / BARBEROS_CHANNEL:
   Número institucional BarberOS Fashion +54 9 291 4444509.
   Usos: bot de consultas, árbol de respuestas, demos, soporte comercial, onboarding de owners, seguimiento de prueba gratuita, avisos de cuenta BarberOS, ayuda comercial vinculada a LANDING30/trial/beneficios y contacto desde Instagram, Facebook y landing principal.

2. ACCOUNT_CHANNEL / OWNER_CHANNEL:
   Número propio del owner/salón conectado por Cloud API.
   Usos: reservas, confirmaciones, recordatorios, cancelaciones, reprogramaciones, mensajes a clientes finales, solicitudes públicas de turno, links seguros al portal del cliente y avisos derivados de la landing pública.

Reglas obligatorias:
- Necesitamos las dos líneas.
- No presentar una como alternativa de la otra.
- BarberOS habla con sus clientes SaaS desde el canal institucional.
- Cada salón habla con sus clientes finales desde su número conectado.
- No usar el número institucional BarberOS como fallback automático para reservas de salones.
- No mezclar DevOps con WhatsApp comercial ni con reservas.

Primero actualizá/creá el documento unificado en /do para que refleje esta arquitectura dual complementaria.
Después, si el documento queda consistente, empezá sólo el primer slice institucional:
1. clasificación explícita de conversaciones institucionales BarberOS;
2. guardrails para impedir uso del número institucional en reservas de terceros;
3. guardrails para impedir DevOps o acciones sensibles desde WhatsApp institucional;
4. preparación de configuración conceptual del canal +54 9 291 4444509 sin secretos reales;
5. tests focales de clasificación, no mezcla con booking, no DevOps y webhook existente.

Fuera de alcance del primer slice:
- no implementar todavía Embedded Signup owner;
- no implementar reservas por API;
- no implementar bot IA;
- no tocar pagos, Mercado Pago, Rebill ni provider selection;
- no modificar .env.production;
- no usar prisma db push;
- no ejecutar deploy.

Antes de tocar código, mostrame:
- archivos que vas a tocar;
- si necesitás o no migración Prisma;
- tests que vas a correr.
```

---

## 9. Checkpoint implementación 2026-06-26

### 9.1 Qué se implementó

- base estructural `WhatsAppChannel` para distinguir `PLATFORM` y `ACCOUNT`;
- scoping conversacional para nuevos inbound WhatsApp por canal o por `phone_number_id` receptor;
- compatibilidad legacy para threads existentes sin reescribir `externalContactKey` histórico;
- asociación opcional de `ConversationThread` y `CommunicationWebhookEvent` con `whatsappChannelId`.

### 9.2 Archivos tocados

- `apps/api/prisma/schema.prisma`
- `apps/api/prisma/migrations/.../migration.sql`
- `apps/api/src/services/whatsapp-channel.service.ts`
- `apps/api/src/services/conversation-engine.service.ts`
- `apps/api/src/modules/communications.whatsapp.test.ts`

### 9.3 Estrategia de compatibilidad legacy

- no se modifica `externalContactKey` de threads existentes;
- los threads existentes quedan con `whatsappChannelId = null`;
- no hay migración histórica de datos en este slice;
- sólo los nuevos inbound WhatsApp usan claves scopeadas:
    - `whatsapp:META_CLOUD:channel:{whatsappChannelId}:contact:{waId}`
    - `whatsapp:META_CLOUD:phone:{phoneNumberId}:contact:{waId}`
    - `whatsapp:META_CLOUD:legacy:contact:{waId}`

### 9.4 Tests corridos

- `npm run prisma:generate` -> OK
- `npm run build -w @barberos/api` -> OK
- `npm run test:file -w @barberos/api -- src/modules/communications.whatsapp.test.ts` -> bloqueado por infraestructura local

Detalle del bloqueo:

- `pretest:file` ejecuta `test:db:push`;
- `test:db:push` intenta conectarse a PostgreSQL en `localhost:5433`;
- en este entorno no hay PostgreSQL local disponible y tampoco Docker operativo en WSL, por lo que el test no pudo correr.

### 9.5 Riesgos pendientes

- outbound todavía no resuelve `whatsappChannelId` por canal/tenant;
- UI y endpoints de administración de canales todavía no existen;
- no hay backfill histórico ni herramientas de reconciliación entre threads legacy y nuevos threads scopeados.
- la migración quedó versionada en SQL manual porque Prisma Migrate no pudo ejecutarse contra una base local ausente en este entorno.

### 9.6 Próximo slice recomendado

- cerrar el routing outbound por canal;
- exponer lectura técnica de `WhatsAppChannel` para diagnóstico;
- recién después avanzar con UI owner/superadmin o Embedded Signup.

---

## 10. Checkpoint implementación outbound 2026-06-26

### 10.1 Qué se implementó

- outbound WhatsApp channel-aware cuando el thread ya tiene `whatsappChannelId`;
- fallback legacy intacto para calls y threads sin `whatsappChannelId`;
- canal `PLATFORM` con envío por configuración institucional o fallback global legacy controlado;
- canal `ACCOUNT` con exigencia de canal existente, activo y con secretos suficientes;
- guardrail explícito por contexto (`requiredOwnerType=ACCOUNT`) para impedir fallback institucional cuando el caller exige canal de salón.

### 10.2 Archivos tocados

- `apps/api/src/services/communication-providers.service.ts`
- `apps/api/src/services/whatsapp-channel.service.ts`
- `apps/api/src/services/conversation-engine.service.ts`
- `apps/api/src/modules/communications.whatsapp.test.ts`
- `do/plan-whatsapp-barberos-fases-v2.md`

### 10.3 Validaciones corridas

- `npm run prisma:generate` -> OK
- `npm run build -w @barberos/api` -> OK
- `npm run test:file -w @barberos/api -- src/modules/communications.whatsapp.test.ts` -> no pudo ejecutarse completamente por infraestructura local

### 10.4 Bloqueos de infraestructura

- `pretest:file` ejecuta `test:db:push` antes del archivo focal;
- `test:db:push` intenta conectarse a PostgreSQL en `localhost:5433`;
- en este entorno no hay PostgreSQL local disponible y Docker tampoco está operativo en WSL;
- por eso el test focal quedó bloqueado por infraestructura, no por un fallo confirmado del slice outbound.

### 10.5 Riesgos pendientes

- todavía no existe UI ni endpoints para administrar secretos por `WhatsAppChannel`;
- el guardrail para cliente final depende de contexto explícito del caller, no de inferencia automática;
- falta cerrar observabilidad/diagnóstico de outbound por canal persistido.
- el canal `ACCOUNT` todavía depende de que existan secretos guardados por `whatsapp-channel:{id}`; en este slice sólo quedó preparada la resolución técnica y cubierta con tests/mocks.

### 10.6 Próximo slice recomendado

- exponer lectura técnica de canales y estado outbound por thread/canal;
- recién después avanzar con endpoints owner/superadmin o UI;
- luego atacar Embedded Signup y conexión self-service del owner.

---

## 11. Fase 0 — Preflight 2026-06-26

### 11.1 Objetivo ejecutado

- validar que la base estructural previa de `WhatsAppChannel`, scoping inbound y outbound channel-aware quedó sana antes de agregar funcionalidad nueva.

### 11.2 Verificación de consistencia schema / migración

- la migración manual `apps/api/prisma/migrations/20260626143000_add_whatsapp_channel_scoping/migration.sql` coincide con `apps/api/prisma/schema.prisma` en:
    - enums `WhatsAppChannelOwnerType`, `WhatsAppChannelUseCase`, `WhatsAppChannelStatus`;
    - tabla `WhatsAppChannel` y sus índices principales;
    - columna opcional `whatsappChannelId` en `ConversationThread`;
    - columna opcional `whatsappChannelId` en `CommunicationWebhookEvent`;
    - foreign keys `ON DELETE SET NULL` para threads y webhook events.
- no apareció ningún error de schema o typecheck en los archivos estructurales revisados.

### 11.3 Archivos revisados en preflight

- `apps/api/src/services/whatsapp-channel.service.ts`
- `apps/api/src/services/conversation-engine.service.ts`
- `apps/api/src/services/communication-providers.service.ts`
- `apps/api/src/modules/communications.ts`
- `apps/api/src/modules/system.ts`
- `apps/api/prisma/schema.prisma`
- `apps/api/prisma/migrations/20260626143000_add_whatsapp_channel_scoping/migration.sql`
- `do/plan-whatsapp-barberos-fases-v2.md`

### 11.4 Estado git antes de seguir

- `git status --short` mostró cambios pendientes sólo en el slice estructural ya trabajado:
    - `M apps/api/prisma/schema.prisma`
    - `M apps/api/src/modules/communications.whatsapp.test.ts`
    - `M apps/api/src/services/communication-providers.service.ts`
    - `M apps/api/src/services/conversation-engine.service.ts`
    - `?? apps/api/prisma/migrations/20260626143000_add_whatsapp_channel_scoping/`
    - `?? apps/api/src/services/whatsapp-channel.service.ts`
    - `?? do/plan-whatsapp-barberos-fases-v2.md`
- `git diff --stat` mostró cambios tracked en schema, tests y servicios;
- para archivos untracked se verificó explícitamente la existencia de:
    - `apps/api/prisma/migrations/20260626143000_add_whatsapp_channel_scoping/migration.sql`
    - `apps/api/src/services/whatsapp-channel.service.ts`

### 11.5 Validaciones corridas

- `npm run prisma:generate` -> OK
- `npm run build -w @barberos/api` -> OK
- `npm run test:file -w @barberos/api -- src/modules/communications.whatsapp.test.ts` -> no ejecutable en este entorno por infraestructura local

### 11.6 Bloqueo real de infraestructura

- los tests de `communications.whatsapp.test.ts` no pudieron correr con PostgreSQL real;
- `pretest:file` ejecuta `test:db:push` antes del archivo focal;
- `test:db:push` falla por `psql: connection refused` contra `localhost:5433`;
- en este entorno no hay PostgreSQL local operativo en ese puerto;
- por lo tanto este test no debe presentarse como validación exitosa.

### 11.7 Riesgos pendientes antes de Fase 1

- `system.ts` todavía expone sólo config global legacy de WhatsApp y no gestión técnica de `WhatsAppChannel` persistidos;
- todavía no existe diagnóstico Superadmin por canal `PLATFORM` o `ACCOUNT`;
- el canal institucional persistido todavía no puede importarse desde la config global legacy;
- el test focal queda sin ejecución end-to-end hasta recuperar PostgreSQL local.

### 11.8 Próximo slice recomendado

- avanzar con Fase 1: registrar e inspeccionar el canal institucional `PLATFORM` desde la configuración global legacy existente, con endpoints Superadmin mínimos y respuestas enmascaradas.

---

## 12. Fase 1 — Canal PLATFORM institucional 2026-06-26

### 12.1 Objetivo ejecutado

- se agregó una capa Superadmin mínima para registrar, listar e inspeccionar el canal institucional `PLATFORM` usando la configuración global legacy existente como fuente controlada de importación.

### 12.2 Qué se implementó

- listado técnico de canales WhatsApp del sistema con datos sensibles enmascarados;
- detalle técnico de canal por id, incluyendo alias `platform` para el canal institucional efectivo;
- diagnóstico de canal por id, incluyendo readiness, fallback legacy y señales de configuración;
- import idempotente del canal `PLATFORM` desde la config global legacy existente;
- preservación de fallback legacy cuando todavía no existe un `WhatsAppChannel` persistido para `PLATFORM`;
- uso explícito de `ownerType=PLATFORM`, `useCase=PLATFORM_COMMERCIAL`, `accountId=null`, `barberiaId=null`.

### 12.3 Archivos tocados

- `apps/api/src/services/whatsapp-channel.service.ts`
- `apps/api/src/modules/system.ts`
- `apps/api/src/modules/system.whatsapp.test.ts`
- `do/plan-whatsapp-barberos-fases-v2.md`

### 12.4 Endpoints Superadmin agregados

- `GET /api/system/communications/whatsapp/channels`
- `GET /api/system/communications/whatsapp/channels/:channelId`
- `GET /api/system/communications/whatsapp/channels/:channelId/diagnostic`
- `POST /api/system/communications/whatsapp/channels/platform/import-legacy`

### 12.5 Cobertura funcional lograda

- el canal institucional conceptual `+54 9 291 4444509` queda reflejado como `displayPhoneNumber` por defecto del canal `PLATFORM`;
- `phoneNumberId`, `wabaId` y secretos no se exponen en claro en respuestas Superadmin;
- la importación desde legacy crea o actualiza el canal institucional sin duplicarlo;
- el canal `PLATFORM` no queda asociado a ninguna `Cuenta` ni `Barberia` tenant;
- si no existe canal `PLATFORM` persistido, el diagnóstico puede seguir mostrando el canal efectivo legacy.

### 12.6 Validaciones corridas

- `npm run build -w @barberos/api` -> OK
- `npm run test:file -w @barberos/api -- src/modules/system.whatsapp.test.ts` -> no ejecutable en este entorno por infraestructura local

### 12.7 Bloqueo real de infraestructura

- el test focal de Fase 1 no pudo correr con PostgreSQL real;
- `pretest:file` ejecuta `test:db:push`;
- `test:db:push` falla por `psql: connection refused` contra `localhost:5433`;
- por lo tanto este test no debe presentarse como validación exitosa.

### 12.8 Riesgos pendientes

- todavía no existe endpoint separado para health operacional histórico de `PLATFORM` con último inbound/outbound/error basado en threads y webhook events;
- el import `PLATFORM` reutiliza la configuración legacy actual, pero no migra secretos a un entorno `whatsapp-channel:{id}` propio en esta fase;
- la verificación operacional real contra Meta sigue dependiendo de usar mocks o de un entorno con credenciales válidas fuera de esta fase.

### 12.9 Próximo slice recomendado

- avanzar con Fase 2: diagnóstico Superadmin orientado a Meta Cloud API real, checklist operativo de webhook y señales de último inbound/outbound/error del canal institucional.

---

## 13. Fase 2 — Diagnóstico Meta Cloud API PLATFORM 2026-06-26

### 13.1 Objetivo ejecutado

- se agregó diagnóstico Superadmin orientado a operación real de Meta Cloud API para el canal institucional `PLATFORM` de BarberOS Fashion, sin cargar secretos reales y sin mezclar flujos `ACCOUNT`/reservas.

### 13.2 Qué se implementó

- diagnóstico técnico específico de `PLATFORM` con modo explícito:
    - `PERSISTED_PLATFORM`
    - `LEGACY_GLOBAL`
- exposición enmascarada de:
    - `ownerType`
    - `useCase`
    - `status`
    - `displayPhoneNumber`
    - `phoneNumberId`
    - `wabaId`
    - `provider`
    - flags de configuración de `access token`, `app secret` y `verify token`
    - webhook URL esperada y configurada
    - último inbound asociado
    - último outbound asociado
    - último error conocido
- checklist operativo Meta Cloud API con estados simples:
    - `OK`
    - `MISSING`
    - `PENDING`
    - `ERROR`
    - `UNKNOWN`
- soporte para diagnóstico incluso si la configuración legacy está incompleta, devolviendo estados `MISSING` en vez de `404`;
- mantenimiento de fallback legacy si todavía no existe un canal `PLATFORM` persistido.

### 13.3 Endpoints Superadmin agregados

- `GET /api/system/communications/whatsapp/platform/diagnostic`
- `GET /api/system/communications/whatsapp/platform/checklist`

### 13.4 Archivos tocados

- `apps/api/src/services/whatsapp-channel.service.ts`
- `apps/api/src/modules/system.ts`
- `apps/api/src/modules/system.whatsapp.test.ts`
- `do/plan-whatsapp-barberos-fases-v2.md`

### 13.5 Checklist operativo cubierto

- App de Meta con WhatsApp agregado;
- WABA ID;
- número `+54 9 291 4444509` asociado al WABA;
- `phone_number_id` obtenido desde Meta;
- número registrado para Cloud API;
- webhook callback URL esperada:
    - `https://api.barberos.fashion/api/communications/whatsapp/webhook`
- verify token configurado;
- app secret configurado;
- access token configurado;
- suscripción efectiva al campo `messages` inferida por inbound persistido;
- prueba inbound;
- prueba outbound controlada/allowlist;
- confirmación de que el canal `PLATFORM` no pertenece a ninguna `Cuenta` ni `Barberia`.

### 13.6 Validaciones corridas

- `npm run build -w @barberos/api` -> OK
- `npm run test:file -w @barberos/api -- src/modules/system.whatsapp.test.ts` -> no ejecutable en este entorno por infraestructura local

### 13.7 Bloqueo real de infraestructura

- el test focal de Fase 2 no pudo correr con PostgreSQL real;
- `pretest:file` ejecuta `test:db:push`;
- `test:db:push` falla por `psql: connection refused` contra `localhost:5433`;
- por lo tanto este test no debe presentarse como validación exitosa.

### 13.8 Riesgos pendientes

- la validación de `firma HMAC` y de `webhook POST recibido` se apoya en evidencia auditada/persistida, no en una consulta en vivo a Meta;
- el `último error conocido` todavía puede caer en un audit log global si no existe error persistido directamente en el canal o en webhook events;
- todavía no existe bot institucional ni clasificación rule-based de mensajes de `PLATFORM`;
- el canal `PLATFORM` sigue dependiendo del fallback legacy para secretos si no se migra más adelante a secretos por `whatsapp-channel:{id}`.

### 13.9 Próximo slice recomendado

- avanzar con Fase 3: bot institucional básico rule-based para `PLATFORM`, con menú inicial, handoff humano y guardrails para no responder reservas ni mensajes operativos de clientes finales.

---

## 14. Fase 3 — Bot institucional básico PLATFORM 2026-06-26

### 14.1 Objetivo ejecutado

- se implementó un bot institucional básico, rule-based y acotado al canal `PLATFORM` de BarberOS Fashion, sin IA, sin tocar Prisma y sin afectar canales `ACCOUNT`.

### 14.2 Punto de enganche elegido

- el hook quedó en `ingestWhatsAppWebhook()` después de persistir el inbound y resolver el thread;
- sólo corre si:
    - `event.kind === 'message'`
    - el mensaje entra por un canal `PLATFORM` persistido
    - o por el fallback legacy global identificado como `PLATFORM`
- no corre sobre `ACCOUNT`;
- además, el matcher de booking asistido se saltea para `PLATFORM`, evitando que el número institucional vuelva a intervenir sobre reservas.

### 14.3 Qué se implementó

- nuevo servicio rule-based:
    - `apps/api/src/services/institutional-whatsapp-bot.service.ts`
- menú inicial para:
    - saludo
    - menú / texto no reconocido
- árbol de opciones obligatorio:
    - `1` / conocer
    - `2` / demo
    - `3` / probar gratis
    - `4` / onboarding
    - `5` / LANDING30 / beneficios
    - `6` / humano
- guardrail explícito para reservas, cancelaciones, reprogramaciones y recordatorios;
- reutilización de `sendConversationTextMessage()` para responder por el mismo thread/canal `PLATFORM`;
- actor de respuestas del bot: `ADMINISTRATOR`;
- auditoría mínima cuando:
    - el bot responde
    - el bot aplica guardrail
    - el bot se saltea por `WHATSAPP_ENABLED=false`
    - el envío del bot falla.

### 14.4 Regla comercial / link de prueba

- se reutilizó `buildMarketingLandingPath()` para generar un link institucional con `LANDING30`;
- esto evita hardcodear un flujo de registro paralelo;
- deuda conocida: el bot hoy asume `LANDING30` como código comercial institucional útil para el acceso inicial, pero no resuelve dinámicamente campañas o beneficios alternativos desde un catálogo específico del bot.

### 14.5 Guardrails logrados

- el bot institucional no actúa sobre `ACCOUNT`;
- no crea ni modifica turnos;
- no lee barberías ni datos operativos de salones;
- no atiende reservas, cancelaciones ni reprogramaciones;
- no usa actor `DEVOPS`;
- respeta `WHATSAPP_ENABLED=false` y evita envío real en ese estado.

### 14.6 Archivos tocados

- `apps/api/src/services/institutional-whatsapp-bot.service.ts`
- `apps/api/src/services/conversation-engine.service.ts`
- `apps/api/src/modules/communications.whatsapp.test.ts`
- `do/plan-whatsapp-barberos-fases-v2.md`

### 14.7 Tests focales agregados

- saludo `hola` en `PLATFORM` devuelve menú;
- opción `1` devuelve propuesta de valor;
- opción `2` pide datos para demo;
- opción `3` devuelve link/prueba gratis;
- opción `4` pide datos de onboarding;
- opción `5` explica LANDING30 / beneficios;
- opción `6` deriva a humano;
- mensaje de reserva/cancelación activa guardrail;
- mensaje en `ACCOUNT` no dispara bot institucional;
- el bot no usa actor `DEVOPS`;
- el bot respeta `WHATSAPP_ENABLED=false`.

### 14.8 Validaciones corridas

- `npm run build -w @barberos/api` -> OK
- `npm run test:file -w @barberos/api -- src/modules/communications.whatsapp.test.ts` -> no ejecutable en este entorno por infraestructura local

### 14.9 Bloqueo real de infraestructura

- el test focal de Fase 3 no pudo correr con PostgreSQL real;
- `pretest:file` ejecuta `test:db:push`;
- `test:db:push` falla por `psql: connection refused` contra `localhost:5433`;
- por lo tanto este test no debe presentarse como validación exitosa.

### 14.10 Riesgos pendientes

- el handoff a humano queda hoy registrado vía auditoría y mensaje, pero no existe todavía un estado conversacional persistido específico;
- el link de prueba institucional usa hoy una convención útil (`LANDING30`) y no una resolución dinámica de beneficios comerciales del bot;
- todavía no existe clasificación más rica para contextos comerciales vs onboarding avanzado más allá de reglas por palabras clave;
- el canal `PLATFORM` aún no tiene inbox ni tooling operativo de seguimiento humano.

### 14.11 Próximo slice recomendado

- avanzar con Fase 4: preparación del flujo Embedded Signup / `ACCOUNT` owner para conexión de WhatsApp Business propio, manteniendo totalmente separado el bot institucional `PLATFORM`.

---

## 15. Fase 4 — Embedded Signup owner / canal ACCOUNT 2026-06-26

### 15.1 Objetivo ejecutado

- se preparó la base backend para que un Owner conecte su propio WhatsApp Business como `WhatsAppChannel` de tipo `ACCOUNT`;
- la asociación queda aislada por tenant (`accountId` + `barberiaId`), sin mezclarla con `PLATFORM` ni con reservas automáticas;
- no se implementó todavía envío de mensaje de prueba real, que queda para Fase 5.

### 15.2 Superficie elegida

- no se expuso en `system.ts`, porque eso es superficie Superadmin;
- no se mezcló con el webhook público de `communications.ts`;
- se expuso como rutas owner autenticadas bajo `me`:
    - `POST /api/me/communications/whatsapp/embedded-signup/start`
    - `POST /api/me/communications/whatsapp/embedded-signup/callback`
    - `GET /api/me/communications/whatsapp/channel`
    - `POST /api/me/communications/whatsapp/channel/disconnect`

### 15.3 Seguridad y tenant

- el contexto owner se resuelve por `ownerId` o por impersonación de Owner;
- no depende de `requireTenant`, para no atar el flujo al tenant operativo diario más de lo necesario;
- un Owner sólo puede consultar/conectar/desconectar el canal de su cuenta y barbería activas;
- si el usuario no es Owner ni impersonación válida, se rechaza;
- `ACCOUNT` no puede crearse sin `accountId` y `barberiaId`;
- si un número/canal ya aparece asociado a otro tenant, el servicio corta con conflicto operativo;
- no existe fallback a `PLATFORM` para `ACCOUNT`.

### 15.4 Diseño técnico implementado

- nuevo servicio/adaptador:
    - `apps/api/src/services/whatsapp-embedded-signup.service.ts`
- el intercambio Embedded Signup quedó aislado detrás de un adapter mockeable;
- no se asumieron detalles finos de Meta más allá de un contrato explícito y testeable;
- el callback crea o actualiza un `WhatsAppChannel` con:
    - `ownerType = ACCOUNT`
    - `useCase = TENANT_BOOKING`
    - `accountId`
    - `barberiaId`
    - `wabaId`
    - `phoneNumberId`
    - `displayPhoneNumber`
    - `verifiedName`
    - `status`
    - `connectedAt`
    - `webhookSubscribedAt`
    - `lastError`
- el access token, cuando existe, se guarda cifrado en `systemSecret` usando el mismo esquema seguro por `environment = whatsapp-channel:{channelId}`;
- no se guardan secretos en texto plano ni datos sensibles de Business Manager.

### 15.5 Estados cubiertos sin migración

- no hizo falta tocar Prisma;
- los enums existentes alcanzaron para este slice:
    - `CONECTADO`
    - `CONECTANDO`
    - `PENDIENTE_VERIFICACION`
    - `FALTA_METODO_PAGO`
    - `ERROR_PERMISOS`
    - `DESCONECTADO`
    - `NO_CONECTADO`

### 15.6 Endpoints owner agregados

- `POST /api/me/communications/whatsapp/embedded-signup/start`
    - devuelve payload de inicio y metadatos mínimos para lanzar Embedded Signup sin exponer secretos;
- `POST /api/me/communications/whatsapp/embedded-signup/callback`
    - consume `code` y `redirectUri`;
    - llama al adapter mockeable;
    - crea o actualiza el `WhatsAppChannel ACCOUNT` del tenant correcto;
- `GET /api/me/communications/whatsapp/channel`
    - devuelve estado enmascarado del canal owner;
    - no expone token ni ids sensibles sin masking;
- `POST /api/me/communications/whatsapp/channel/disconnect`
    - marca el canal como `DESCONECTADO`;
    - borra el access token cifrado del storage seguro;
    - persiste un `lastError`/motivo legible.

### 15.7 Archivos tocados

- `apps/api/src/services/whatsapp-embedded-signup.service.ts`
- `apps/api/src/services/whatsapp-channel.service.ts`
- `apps/api/src/modules/communications.whatsapp-owner.ts`
- `apps/api/src/modules/communications.whatsapp-owner.test.ts`
- `apps/api/src/routes/index.ts`
- `do/plan-whatsapp-barberos-fases-v2.md`

### 15.8 Tests focales agregados

- iniciar Embedded Signup devuelve payload owner sin exponer secretos;
- callback mockeado crea `WhatsAppChannel ACCOUNT`;
- callback repetido es idempotente y actualiza el mismo canal;
- el canal queda asociado al tenant correcto (`accountId` + `barberiaId`);
- el canal no queda asociado como `PLATFORM`;
- otro owner no puede ver el canal del tenant ajeno;
- el estado owner no expone token ni secretos;
- errores de permisos, billing y verificación quedan reflejados como `status` + `lastError` legibles;
- superadmin impersonando owner puede operar el canal correcto sin usar superficie `system`.

### 15.9 Validaciones corridas

- `npm run build -w @barberos/api` -> OK
- `npm run test:file -w @barberos/api -- src/modules/communications.whatsapp-owner.test.ts` -> no ejecutable en este entorno por infraestructura local

### 15.10 Bloqueo real de infraestructura

- el test focal de Fase 4 vuelve a caer en `pretest:file`;
- `test:db:push` falla por `psql: connection refused` contra `localhost:5433`;
- por lo tanto el suite owner de Fase 4 no puede contarse como ejecutado en este entorno.

### 15.11 Riesgos pendientes

- el adapter Embedded Signup está desacoplado y mockeable, pero la integración exacta con Meta todavía necesita verificación fina contra documentación/credenciales reales fuera de tests;
- todavía no se ejecuta mensaje de prueba real desde el número del salón;
- todavía no se verifica suscripción real de webhook ni permisos efectivos del número owner con llamadas reales;
- no existe todavía UI owner para lanzar el flujo;
- no existe todavía diagnóstico owner más rico equivalente al checklist técnico de `PLATFORM`.

### 15.12 Próximo slice recomendado

- avanzar con Fase 5: mensaje de prueba desde el número del salón (`ACCOUNT`) usando el canal recién conectado, sin fallback a `PLATFORM` y sin activar todavía automatizaciones de reservas.

---

## 16. Fase 5 — Mensaje de prueba desde ACCOUNT 2026-06-26

### 16.1 Objetivo ejecutado

- se agregó un endpoint owner para enviar un mensaje de prueba desde el `WhatsAppChannel ACCOUNT` del salón;
- el envío usa exclusivamente `phoneNumberId` + access token cifrado del canal `ACCOUNT`;
- se bloqueó cualquier fallback al canal institucional `PLATFORM` o a configuración legacy global.

### 16.2 Endpoint agregado

- `POST /api/me/communications/whatsapp/test`

Entrada:

- `to` obligatorio en formato internacional;
- `message` opcional;
- si no se envía `message`, se usa el texto default seguro:
    - `Mensaje de prueba de BarberOS.Fashion enviado desde el WhatsApp conectado de tu salón.`

### 16.3 Reglas de seguridad implementadas

- el endpoint resuelve cuenta/barbería del owner con el mismo patrón de Fase 4;
- el owner sólo puede enviar desde su propio `ACCOUNT`;
- otro tenant no puede reutilizar ese canal;
- el endpoint nunca usa `PLATFORM`;
- el endpoint nunca usa fallback legacy global;
- la respuesta no expone access token, verify token, app secret ni secretos cifrados.

### 16.4 Validaciones de canal antes de enviar

- si no existe canal `ACCOUNT` para el tenant:
    - `WHATSAPP_ACCOUNT_CHANNEL_NOT_CONNECTED`
- si el canal está inactivo o desconectado:
    - `WHATSAPP_ACCOUNT_CHANNEL_INACTIVE`
- si falta `phoneNumberId`:
    - `WHATSAPP_ACCOUNT_CHANNEL_MISSING_PHONE_NUMBER_ID`
- si falta access token recuperable desde storage seguro:
    - `WHATSAPP_ACCOUNT_CHANNEL_MISSING_CREDENTIALS`
- si falla el provider/Meta:
    - `WHATSAPP_ACCOUNT_TEST_SEND_FAILED`

### 16.5 Diseño técnico implementado

- el envío se encapsuló en `apps/api/src/services/whatsapp-embedded-signup.service.ts` para mantener juntas las capacidades owner `ACCOUNT`;
- el canal se resuelve por tenant con `getTenantAccountWhatsAppChannel()`;
- el token se recupera desde `systemSecret` usando `whatsapp-channel:{channelId}`;
- el envío sale por `resolveCommunicationProvider()` con `whatsappRuntimeOverride` explícito;
- no pasa por `sendConversationTextMessage()` ni por threads, porque en esta fase el objetivo es sólo test send controlado del número del salón.

### 16.6 Auditoría y diagnóstico

- si el envío sale bien:
    - se limpia `lastError` del canal `ACCOUNT`;
    - se registra `WHATSAPP_ACCOUNT_TEST_MESSAGE_SENT`;
- si el envío falla:
    - se actualiza `lastError` con un mensaje legible;
    - se registra `WHATSAPP_ACCOUNT_TEST_MESSAGE_FAILED`;
- la respuesta devuelve `providerMessageId` si existe, sin payload sensible;
- se devuelve `usedPlatformFallback: false` para dejar explícita la regla del slice.

### 16.7 Allowlist

- no se detectó una allowlist previa reutilizable en este codebase para test sends owner;
- no se hardcodearon números;
- se deja deuda explícita: incorporar allowlist configurable si más adelante producto/operaciones la requieren para entornos sensibles.

### 16.8 Archivos tocados

- `apps/api/src/services/whatsapp-embedded-signup.service.ts`
- `apps/api/src/services/whatsapp-channel.service.ts`
- `apps/api/src/modules/communications.whatsapp-owner.ts`
- `apps/api/src/modules/communications.whatsapp-owner.test.ts`
- `do/plan-whatsapp-barberos-fases-v2.md`

### 16.9 Tests focales agregados

- `ACCOUNT` activo envía usando su `phoneNumberId`;
- `ACCOUNT` inactivo falla controladamente;
- `ACCOUNT` sin token/config falla controladamente;
- otro owner no puede usar el canal del tenant ajeno;
- no se usa `PLATFORM` como fallback;
- la respuesta no expone secretos;
- error del provider actualiza `lastError` del canal;
- el bot institucional `PLATFORM` no se ve afectado por este flujo.

### 16.10 Validaciones corridas

- `npm run build -w @barberos/api` -> OK
- `npm run test:file -w @barberos/api -- src/modules/communications.whatsapp-owner.test.ts` -> no ejecutable en este entorno por infraestructura local

### 16.11 Bloqueo real de infraestructura

- el test focal de Fase 5 vuelve a caer en `pretest:file`;
- `test:db:push` falla por `psql: connection refused` contra `localhost:5433`;
- por lo tanto el suite de Fase 5 no puede presentarse como validación exitosa en este entorno.

### 16.12 Riesgos pendientes

- todavía no existe allowlist configurable para test sends;
- todavía no hay UI owner para ejecutar este flujo desde frontend;
- todavía no se persiste el test send como thread/mensaje conversacional, sólo como auditoría técnica;
- todavía no hay verificación operativa real de Meta en este entorno local;
- todavía no existe primer evento automatizado de reservas sobre `ACCOUNT`.

### 16.13 Próximo slice recomendado

- avanzar con Fase 6: primer evento automatizado de reserva sobre `ACCOUNT`, probablemente una confirmación o recordatorio mínimo, reutilizando el canal del salón ya conectado y manteniendo la separación total respecto de `PLATFORM`.

## 17. Checkpoint Fase 6 - `appointment_confirmed` sobre `ACCOUNT`

### 17.1 Objetivo del slice

- automatizar el primer evento de reserva `appointment_confirmed`;
- usar exclusivamente el canal `ACCOUNT` del salón/owner;
- no permitir fallback a `PLATFORM` ni al runtime global legado;
- no romper la operación principal de creación/aprobación/confirmación del turno si WhatsApp no está disponible.

### 17.2 Punto de enganche elegido

- confirmación manual en `apps/api/src/modules/turnos.ts`:
    - `POST /turnos` si el turno nace en `CONFIRMADO`;
    - `PUT/PATCH /turnos/:id` si la actualización deja al turno en `CONFIRMADO` y antes no lo estaba;
    - `PATCH /turnos/:id/estado` si la transición lo lleva a `CONFIRMADO`.
- aprobación pública en `apps/api/src/modules/landing.ts`:
    - `POST /public-booking-requests/:id/approve` luego de persistir el `Turno` y registrar la auditoría técnica.

### 17.3 Diseño técnico implementado

- se agregó `apps/api/src/services/appointment-whatsapp-notifications.service.ts`;
- el servicio:
    - vuelve a cargar el `Turno` con `cliente`, `barbero`, `servicio`, `barberia` y vínculo opcional a `approvedPublicBookingRequest`;
    - resuelve el canal con `getTenantAccountWhatsAppChannel({ accountId, barberiaId })`;
    - recupera el token sólo desde `systemSecret` bajo `whatsapp-channel:{channelId}`;
    - envía con `resolveCommunicationProvider()` y `whatsappRuntimeOverride` explícito;
    - marca `usedPlatformFallback: false` en todos los resultados/auditorías del slice.

### 17.4 Reglas de negocio respetadas

- si no existe `ACCOUNT`, se saltea el envío;
- si el canal `ACCOUNT` está inactivo, se saltea el envío;
- si falta `phoneNumberId`, se saltea el envío;
- si falta access token usable desde storage seguro, se saltea el envío;
- en ninguno de esos casos se usa `PLATFORM` como reemplazo;
- el hook se ejecuta fuera de la transacción principal usando `void ...catch(() => undefined)` para no romper persistencia del turno.

### 17.5 Mensaje y portal seguro

- el mensaje confirmado incluye:
    - nombre del cliente;
    - salón;
    - fecha;
    - horario;
    - profesional;
    - servicio.
- si el turno proviene de una solicitud pública aprobada:
    - se emite un token seguro con `issuePublicBookingCustomerPortalToken()`;
    - se agrega el link del portal del cliente al mensaje.
- si no proviene de solicitud pública:
    - el mensaje no inventa link;
    - sugiere contactar al salón para cambios.

### 17.6 Auditoría y diagnóstico

- auditorías técnicas nuevas:
    - `WHATSAPP_APPOINTMENT_CONFIRMATION_SENT`
    - `WHATSAPP_APPOINTMENT_CONFIRMATION_SKIPPED`
    - `WHATSAPP_APPOINTMENT_CONFIRMATION_FAILED`
- en éxito:
    - se limpia `lastError` del canal `ACCOUNT`.
- en error de provider:
    - se actualiza `lastError` del canal `ACCOUNT`;
    - se persiste auditoría de fallo;
    - el servicio relanza el error, pero los hooks de ruta lo consumen para no romper la operación principal.

### 17.7 Archivos tocados

- `apps/api/src/services/appointment-whatsapp-notifications.service.ts`
- `apps/api/src/modules/turnos.ts`
- `apps/api/src/modules/landing.ts`
- `apps/api/src/modules/communications.whatsapp-owner.test.ts`
- `do/plan-whatsapp-barberos-fases-v2.md`

### 17.8 Cobertura focal agregada

- `appointment_confirmed` envía desde `ACCOUNT` activo usando su `phoneNumberId`;
- sin canal `ACCOUNT`, no envía y no usa `PLATFORM`;
- con `ACCOUNT` inactivo o sin credenciales, no altera el turno persistido;
- para turnos aprobados desde solicitud pública, incluye portal seguro;
- ante error del provider, actualiza `lastError` del canal `ACCOUNT`.

### 17.9 Validaciones corridas

- `npm run build -w @barberos/api` -> OK

### 17.10 Bloqueo de infraestructura vigente

- no fue posible validar con test focal ejecutable en este entorno por el mismo bloqueo previo;
- `test:db:push` sigue dependiendo de PostgreSQL local en `localhost:5433`;
- mientras ese servicio no esté disponible, los tests que pasan por `pretest:file` no pueden cerrarse como exitosos aquí.

### 17.11 Próximo slice recomendado

- extender el mismo servicio a recordatorios o cancelaciones usando el mismo contrato `ACCOUNT only`;
- decidir si conviene deduplicar reenvíos de `appointment_confirmed` cuando múltiples updates dejan al turno repetidamente en `CONFIRMADO`.

## 18. Checkpoint Fase 6.1 - deduplicación y control de reenvíos para `appointment_confirmed`

### 18.1 Objetivo del slice

- evitar reenvíos automáticos duplicados del mismo `Turno` para `appointment_confirmed`;
- mantener `ACCOUNT only` sin fallback a `PLATFORM`;
- conservar el comportamiento `best effort` sin romper la operación principal del turno.

### 18.2 Relevamiento de persistencia existente

- `ConversationMessage` no es fuente confiable para este caso:
    - `appointment_confirmed` no pasa por `conversation-engine`;
    - no crea thread ni mensaje outbound persistido ahí.
- `CommunicationWebhookEvent` tampoco aplica:
    - modela inbound/status webhook y dedupe de webhook;
    - no representa el envío outbound de esta automatización.
- `TechnicalAuditLog` sí es usable sin tocar Prisma:
    - ya persiste `entityType='Turno'`;
    - ya registra `WHATSAPP_APPOINTMENT_CONFIRMATION_SENT`;
    - ya guarda `providerMessageId` en `metadataJson`.

### 18.3 Decisión implementada

- se usa `TechnicalAuditLog` como fuente de verdad de éxito previo;
- una confirmación se considera enviada exitosamente sólo si existe:
    - `action = WHATSAPP_APPOINTMENT_CONFIRMATION_SENT`
    - `entityType = Turno`
    - `entityId = turno.id`
    - `metadataJson.providerMessageId` no vacío.
- si existe ese éxito previo:
    - no se reenvía automáticamente;
    - se registra `WHATSAPP_APPOINTMENT_CONFIRMATION_SKIPPED` con razón `APPOINTMENT_CONFIRMATION_ALREADY_SENT`.

### 18.4 Política de reintentos

- si ya hubo éxito con `providerMessageId`, no se vuelve a intentar automáticamente;
- si sólo hubo `FAILED` o `SKIPPED` previos y nunca hubo `providerMessageId` exitoso, sí se permite un reintento automático cuando el flujo vuelva a disparar la confirmación;
- no se implementó todavía una acción manual de “reenviar confirmación”;
- esa deuda queda documentada para una fase posterior.

### 18.5 Cobertura funcional alcanzada

- creación manual de turno ya `CONFIRMADO`:
    - envía una sola vez;
    - nuevos intentos automáticos quedan deduplicados.
- edición manual de un turno ya confirmado:
    - no reenvía si el turno ya seguía en `CONFIRMADO`.
- `PATCH /turnos/:id/estado` hacia `CONFIRMADO`:
    - si es la primera confirmación efectiva, envía;
    - si vuelve a `CONFIRMADO` tras otro estado y ya había éxito previo, no duplica.
- aprobación de solicitud pública:
    - el turno aprobado puede disparar la primera confirmación;
    - si el mismo evento se reintenta después, no duplica ni reemite portal seguro.

### 18.6 Detalles técnicos implementados

- se agregó lectura de auditorías exitosas recientes en `apps/api/src/services/appointment-whatsapp-notifications.service.ts`;
- la deduplicación ocurre antes de resolver canal, token, portal o provider;
- si detecta éxito previo:
    - devuelve `reason: APPOINTMENT_CONFIRMATION_ALREADY_SENT`;
    - no llama a Meta;
    - no vuelve a emitir token de portal público.

### 18.7 Archivos tocados

- `apps/api/src/services/appointment-whatsapp-notifications.service.ts`
- `apps/api/src/modules/communications.whatsapp-owner.test.ts`
- `do/plan-whatsapp-barberos-fases-v2.md`

### 18.8 Tests focales agregados o endurecidos

- un turno confirmado envía una sola confirmación y luego deduplica;
- editar un turno ya confirmado no reenvía;
- cambiar estado a `CONFIRMADO` una segunda vez no duplica;
- la confirmación pública no duplica ni reemite portal seguro al reintentarse;
- sin canal `ACCOUNT`, no envía y no marca éxito;
- ante error del provider, queda `lastError` y no se marca éxito;
- no usa `PLATFORM`.

### 18.9 Validaciones corridas

- `npm run build -w @barberos/api` -> OK
- `npm run test:file -w @barberos/api -- src/modules/communications.whatsapp-owner.test.ts` -> bloqueado por infraestructura local

### 18.10 Bloqueo de infraestructura vigente

- el test focal sigue cayendo en `pretest:file`;
- `npm run test:db:push` falla por `psql: connection refused` en `localhost:5433`;
- no aparecieron fallos nuevos de código en esta fase antes de ese punto.

### 18.11 Riesgo residual

- esta deduplicación evita reenvíos automáticos repetidos en base a auditoría persistida;
- no agrega garantía fuerte contra carreras concurrentes extremas entre dos requests simultáneos porque no se incorporó un constraint transaccional nuevo;
- si ese caso pasa a ser relevante, la siguiente evolución probable sería un marcador persistido más fuerte o una dedupe key transaccional específica.

### 18.12 Próximo slice recomendado

- si se quiere elevar la robustez más allá de esta fase, evaluar una estrategia de concurrencia fuerte antes de abrir recordatorios/cancelaciones/reprogramaciones;
- luego sí avanzar a eventos adyacentes reutilizando la misma regla `ACCOUNT only`.

## 19. Checkpoint Fase 6.2 - evaluación de idempotencia concurrente

### 19.1 Objetivo del slice

- relevar si existe una forma mínima de endurecer la idempotencia concurrente de `appointment_confirmed`;
- implementar sólo si la solución era simple, segura y sin sobrediseño.

### 19.2 Hallazgos del relevamiento

- `TechnicalAuditLog` no tiene clave de idempotencia dedicada;
- `TechnicalAuditLog` no tiene restricción única reutilizable por `action + entityType + entityId`;
- `metadataJson` sirve para diagnóstico, pero no aporta unicidad fuerte ni locking;
- en el repo no apareció patrón existente de:
    - advisory lock PostgreSQL;
    - `FOR UPDATE SKIP LOCKED`;
    - claim transaccional reutilizable para jobs/envíos;
    - dedupe key persistida para auditoría técnica.

### 19.3 Respuestas a las preguntas de la fase

- `TechnicalAuditLog` usable como clave de idempotencia:
    - no de forma fuerte;
    - hoy sólo tiene `id` único y campos indexados para búsqueda;
    - no existe un `dedupeKey` ni constraint comparable al de `CommunicationWebhookEvent`.
- restricción única o patrón de lock existente en el repo:
    - no se encontró uno reutilizable para este caso.
- escritura previa `IN_PROGRESS` / `SENDING` sin migración:
    - posible sólo como heurística;
    - no resuelve la carrera concurrente dura porque dos requests simultáneos podrían insertar su propio `SENDING` sin colisionar.
- restricción única mínima sin romper Prisma:
    - no de forma limpia con el modelo actual;
    - requeriría al menos un campo/índice nuevo o un mecanismo fuera de Prisma.
- tabla nueva tipo outbox/delivery:
    - no es obligatoria para mejorar trazabilidad;
    - sí pasa a ser la opción seria si se quiere garantía fuerte junto con claim transaccional robusto.

### 19.4 Decisión tomada

- no se implementa endurecimiento concurrente en Fase 6.2;
- se mantiene la deduplicación de Fase 6.1 basada en éxito previo persistido;
- se documenta que una garantía fuerte contra doble envío simultáneo requiere una pieza persistida de claim más robusta que el modelo actual.

### 19.5 Por qué no se implementó un `SENDING` ahora

- un `WHATSAPP_APPOINTMENT_CONFIRMATION_SENDING` sin constraint única no evita el caso concurrente duro;
- sólo reduciría algunos duplicados, pero dejaría una falsa sensación de garantía;
- usar un lock transaccional manteniendo la transacción abierta durante la llamada a Meta sería más intrusivo y no existe ese patrón hoy en el repo;
- no se consideró aceptable introducir esa complejidad en esta fase acotada.

### 19.6 Evolución mínima recomendada si más adelante se quiere garantía fuerte

- opción preferida:
    - agregar un claim persistido con unicidad real;
    - puede ser un `dedupeKey`/índice único en una entidad existente o una tabla chica de deliveries/outbox.
- alternativa técnica posible:
    - advisory lock PostgreSQL bien encapsulado y validado para este flujo.
- ninguna de esas opciones se implementa en esta fase.

### 19.7 Archivos tocados

- `do/plan-whatsapp-barberos-fases-v2.md`

### 19.8 Validaciones corridas

- se mantiene como válida la última validación de Fase 6.1:
    - `npm run build -w @barberos/api` -> OK
- el test focal sigue bloqueado por infraestructura local:
    - `npm run test:file -w @barberos/api -- src/modules/communications.whatsapp-owner.test.ts`
    - falla en `test:db:push` por `localhost:5433` no disponible.

### 19.9 Cierre de fase

- salida elegida: `B)`;
- la garantía fuerte de idempotencia concurrente queda diferida a una fase posterior con soporte persistido adecuado.

## 20. Checkpoint validación real con PostgreSQL local

### 20.1 Objetivo del checkpoint

- validar con base local real las suites críticas de WhatsApp antes de abrir un nuevo evento automático;
- corregir sólo desvíos mínimos detectados por tests o build, preservando la separación `PLATFORM` vs `ACCOUNT`.

### 20.2 Validaciones ejecutadas

- `npm run test:file -w @barberos/api -- src/modules/communications.whatsapp-owner.test.ts`
- `npm run test:file -w @barberos/api -- src/modules/communications.whatsapp.test.ts`
- `npm run test:file -w @barberos/api -- src/modules/system.whatsapp.test.ts`
- `npm run build -w @barberos/api`

### 20.3 Resultado inicial del checkpoint

- `communications.whatsapp-owner.test.ts` quedó verde con PostgreSQL local real;
- `communications.whatsapp.test.ts` expuso 3 fallos reales/de fixture;
- `system.whatsapp.test.ts` expuso 1 fallo de fixture/checklist;
- el build API seguía pasando, pero no alcanzaba como validación suficiente mientras esas suites siguieran rojas.

### 20.4 Ajustes mínimos aplicados

- `apps/api/src/modules/communications.whatsapp.test.ts`
    - se agregó `env.SYSTEM_SECRET_ENCRYPTION_KEY` para los casos que persisten secretos con `secretService`;
    - se actualizó el fixture de assisted booking para que `publicRefExpiresAt` no quede vencido por deriva temporal del calendario de test.
- `apps/api/src/services/conversation-engine.service.ts`
    - se corrigió la persistencia de mensajes outbound para que el `ConversationMessage.actorKind` refleje el emisor real del mensaje cuando se reutiliza un thread existente;
    - esto evita que una respuesta institucional `PLATFORM` quede registrada erróneamente como `CLIENTE` por heredar el `participantKind` del thread.
- `apps/api/src/modules/system.whatsapp.test.ts`
    - se alineó la fixture `setWhatsAppEnvOperational()` con la URL de webhook esperada por el checklist institucional.

### 20.5 Resultado final

- `npm run test:file -w @barberos/api -- src/modules/communications.whatsapp-owner.test.ts` -> OK (`17/17`)
- `npm run test:file -w @barberos/api -- src/modules/communications.whatsapp.test.ts` -> OK (`26/26`)
- `npm run test:file -w @barberos/api -- src/modules/system.whatsapp.test.ts` -> OK (`12/12`)
- `npm run build -w @barberos/api` -> OK

### 20.6 Conclusiones del checkpoint

- el slice `appointment_confirmed` sobre `ACCOUNT` queda validado nuevamente con PostgreSQL local real;
- no se introdujo fallback de `ACCOUNT` hacia `PLATFORM`;
- el bot institucional `PLATFORM` sigue aislado de los mensajes tenant/finales;
- había una regresión real de trazabilidad de actor outbound en conversaciones reutilizadas y quedó corregida antes de abrir nuevos eventos.

### 20.7 Próximo slice recomendado

- recién a partir de este checkpoint conviene abrir el siguiente evento WhatsApp (`appointment_reminder`, cancelación o reprogramación);
- reutilizar la misma regla operativa: `ACCOUNT only`, sin fallback institucional y con tests focales por evento.

## 21. Checkpoint Fase 7 - `appointment_reminder_24h`

### 21.1 Objetivo del slice

- implementar el primer recordatorio automático `appointment_reminder_24h` para turnos confirmados;
- enviarlo exclusivamente desde el canal `ACCOUNT` del salón;
- mantener deduplicación por `TechnicalAuditLog`, sin fallback a `PLATFORM`.

### 21.2 Mecanismo elegido de ejecución

- no se agregó scheduler interno ni worker nuevo;
- se reutilizó el patrón ya presente en el repo de servicio puro ejecutable bajo demanda;
- se implementó un barrido backend `runAppointmentReminder24hSweep()` con ventana `now + 23h` a `now + 25h`;
- se agregó un trigger protegido para superadmin en:
    - `POST /api/system/communications/whatsapp/account/appointment-reminder-24h/run`
- este endpoint permite ejecución manual o integración posterior con cron externo, sin inventar arquitectura grande en esta fase.

### 21.3 Reglas implementadas

- sólo considera turnos `CONFIRMADO` dentro de la ventana 24h;
- no envía si el turno queda fuera de ventana;
- no envía si falta teléfono usable del cliente;
- no envía si no existe canal `ACCOUNT` activo para la barbería/cuenta del turno;
- no usa `PLATFORM` como fallback;
- no usa runtime legacy global;
- si el provider responde OK:
    - registra `WHATSAPP_APPOINTMENT_REMINDER_24H_SENT`;
    - guarda `providerMessageId`;
    - limpia `lastError` del canal `ACCOUNT`.
- si el provider falla:
    - registra `WHATSAPP_APPOINTMENT_REMINDER_24H_FAILED`;
    - actualiza `lastError` del canal `ACCOUNT`;
    - no marca éxito.
- si ya existe `WHATSAPP_APPOINTMENT_REMINDER_24H_SENT` con `providerMessageId` para el `Turno`:
    - no reenvía;
    - registra `WHATSAPP_APPOINTMENT_REMINDER_24H_SKIPPED` con razón `APPOINTMENT_REMINDER_24H_ALREADY_SENT`.
- si sólo hubo `FAILED`:
    - permite reintento.

### 21.4 Archivos tocados

- `apps/api/src/services/appointment-whatsapp-notifications.service.ts`
- `apps/api/src/modules/system.ts`
- `apps/api/src/modules/communications.whatsapp-owner.test.ts`
- `do/plan-whatsapp-barberos-fases-v2.md`

### 21.5 Validaciones corridas

- `npm run test:file -w @barberos/api -- src/modules/communications.whatsapp-owner.test.ts` -> OK (`24/24`)
- `npm run build -w @barberos/api` -> OK

### 21.6 Riesgos pendientes

- la ejecución del reminder 24h todavía depende de un disparador externo/manual; el repo no tenía scheduler general reutilizable en esta fase;
- la deduplicación sigue siendo post-éxito persistido vía `TechnicalAuditLog`, no una garantía fuerte de concurrencia simultánea;
- el barrido usa un `limit` defensivo para evitar corridas descontroladas, pero si el volumen creciera habría que paginar o moverlo a un runner más explícito.

### 21.7 Próximo slice recomendado

- abrir cancelación o reprogramación reutilizando el mismo patrón `ACCOUNT only`;
- si se prioriza operación, conectar este endpoint a cron externo antes de sumar más eventos;
- si más adelante se necesita garantía fuerte contra doble corrida concurrente, retomar la mejora de claim persistido evaluada en Fase 6.2.

## 22. Checkpoint Fase 7.1 - ejecución programada del reminder 24h

### 22.1 Decisión tomada

- se eligió la opción `B)`;
- no se usa el endpoint HTTP como mecanismo principal de cron;
- se agrega un script interno Node/TS que llama directamente al servicio `runAppointmentReminder24hSweep()`.

### 22.2 Por qué se descartó cron HTTP como opción principal

- el endpoint `/api/system/communications/whatsapp/account/appointment-reminder-24h/run` exige `requireAuth + requireSuperadmin`;
- hoy eso implica JWT de sesión de Superadmin, no autenticación machine-to-machine;
- el repo no tiene todavía un patrón operativo resuelto para emitir/rotar JWT de máquina para cron externo;
- en esta fase no se considera aceptable inventar una autenticación insegura ni hardcodear tokens.

### 22.3 Forma de ejecución elegida

- script agregado:
    - `apps/api/src/scripts/run-appointment-reminder-24h.ts`
- comando npm:
    - `npm run whatsapp:appointment-reminder-24h -w @barberos/api`
- argumentos soportados:
    - `--now <ISO>` para corrida controlada/manual;
    - `--limit <1..500>` para acotar volumen.

Ejemplo manual:

```text
npm run whatsapp:appointment-reminder-24h -w @barberos/api
```

Ejemplo con hora forzada:

```text
npm run whatsapp:appointment-reminder-24h -w @barberos/api -- --now 2026-08-20T14:30:00.000Z --limit 200
```

Ejemplo de cron externo del servidor, una vez por hora:

```text
0 * * * * cd /ruta/al/repo && npm run whatsapp:appointment-reminder-24h -w @barberos/api >> /var/log/barberos/appointment-reminder-24h.log 2>&1
```

### 22.4 Logs operativos que deja el script

- `appointment_reminder_24h.started`
- `appointment_reminder_24h.completed`
- `appointment_reminder_24h.failed_items` si hubo fallos parciales

El resumen informa:

- `examined`
- `candidates`
- `processed`
- `sent`
- `skipped`
- `failed`

### 22.5 Seguridad e idempotencia

- el cron no necesita exponer ni transportar JWT de Superadmin;
- la ejecución sigue siendo segura para correr cada hora porque la deduplicación permanece en `TechnicalAuditLog`;
- el script hereda la misma regla de producto:
    - sólo `ACCOUNT`;
    - sin fallback a `PLATFORM`.

### 22.6 Archivos tocados

- `apps/api/src/scripts/run-appointment-reminder-24h.ts`
- `apps/api/package.json`
- `do/plan-whatsapp-barberos-fases-v2.md`

### 22.7 Validaciones

- `npm run build -w @barberos/api` -> OK
- se mantiene válido el checkpoint funcional anterior:
    - `npm run test:file -w @barberos/api -- src/modules/communications.whatsapp-owner.test.ts` -> OK (`24/24`)
- no fue necesario volver a correr esa suite porque en Fase 7.1 no se modificó la lógica del servicio ni el endpoint.

### 22.8 Riesgos pendientes

- el cron horario queda a cargo de la operación del servidor; todavía no existe un scheduler interno del producto;
- si más adelante se requiere observabilidad centralizada, convendría persistir el resultado de cada corrida en una entidad o auditoría operativa dedicada;
- si se quisiera ejecutar por HTTP desde infraestructura externa, antes hay que resolver autenticación machine-to-machine explícita.

### 22.9 Próximo slice recomendado

- `appointment_cancelled` reutilizando el mismo patrón `ACCOUNT only`, scriptable y sin fallback institucional.

## 23. Checkpoint Fase 8 - appointment_cancelled

- Se implementó `appointment_cancelled` con el mismo patrón de las fases 6 y 7: `ACCOUNT only`, sin fallback a `PLATFORM`, con envío directo vía runtime override del canal del tenant, auditoría técnica y deduplicación por `WHATSAPP_APPOINTMENT_CANCELLED_SENT`.
- Puntos reales de cancelación relevados en backend:
    - `PATCH /api/turnos/:id` cuando el merge final deja `estado='CANCELADO'`.
    - `PATCH /api/turnos/:id/estado` cuando el nuevo estado pasa a `CANCELADO`.
    - `DELETE /api/turnos/:id` elimina físicamente y no participa de este evento.
    - `POST /api/public/booking-access/:token/cancel` hoy no cancela el `Turno`; sólo cancela la `PublicBookingRequest` si seguía pendiente, o agrega observación/auditoría si el turno ya estaba aprobado.
- Se agregaron auditorías:
    - `WHATSAPP_APPOINTMENT_CANCELLED_SENT`
    - `WHATSAPP_APPOINTMENT_CANCELLED_SKIPPED`
    - `WHATSAPP_APPOINTMENT_CANCELLED_FAILED`
- Cobertura agregada en tests:
    - envío exitoso y deduplicación;
    - ausencia de canal `ACCOUNT` sin fallback institucional;
    - hook real desde `PATCH /turnos/:id/estado`;
    - hook real desde `PATCH /turnos/:id` con fallo del provider sin romper la cancelación operativa.
- Archivos tocados:
    - `apps/api/src/services/appointment-whatsapp-notifications.service.ts`
    - `apps/api/src/modules/turnos.ts`
    - `apps/api/src/modules/communications.whatsapp-owner.test.ts`
- Validaciones ejecutadas:
    - `npm run test:file -w @barberos/api -- src/modules/communications.whatsapp-owner.test.ts` -> `28/28` OK
    - `npm run build -w @barberos/api` -> OK
- Riesgo pendiente:
    - el portal público todavía expresa “pedido de cancelación” sobre turnos aprobados; si más adelante se quiere que ese flujo cancele realmente el turno, habrá que decidir si también dispara este evento o uno diferenciado de cancelación solicitada.

### 23.1 Próximo slice recomendado

- `appointment_rescheduled` reutilizando el mismo patrón `ACCOUNT only` y apoyándose en la misma cartografía de puntos reales de mutación en `turnos.ts`.

## 24. Checkpoint Fase 9 - appointment_rescheduled

- Se implementó `appointment_rescheduled` con el mismo patrón de las fases transaccionales anteriores: `ACCOUNT only`, sin fallback a `PLATFORM`, usando `phoneNumberId` y credenciales del canal conectado del tenant por runtime override.
- Relevamiento funcional previo confirmado:
    - la reprogramación real de un turno existente hoy ocurre en `PATCH/PUT /api/turnos/:id` dentro de `updateTurno()`;
    - `PATCH /api/turnos/:id/estado` cambia estado, pero no fecha/horario/profesional/servicio;
    - `POST /api/public/booking-access/:token/request-change` no reprograma el turno aprobado: sólo deja pedido y devuelve la request a `PENDING`;
    - `POST /api/public/booking-access/:token/cancel` sobre un caso ya aprobado no cancela el turno: deja pedido/observación.
- Definición operativa usada para disparar el evento:
    - sólo cuando un turno que ya estaba `CONFIRMADO` sigue `CONFIRMADO` y cambia alguno de estos campos reales del turno: `fecha`, `horaInicio`, `barberoId`, `servicioId`, `sucursalId`;
    - no dispara por cambios de `observaciones`, notas internas, importes u otros datos no operativos;
    - aunque `sucursalId` forma parte de la firma técnica, hoy no existe un cambio explícito desde el payload del turno en la UI actual; queda cubierto por si la mutación real lo altera desde backend/contexto.
- Se agregó deduplicación específica por firma del nuevo estado (`fecha|horaInicio|barberoId|servicioId|sucursalId`):
    - si ya existe `WHATSAPP_APPOINTMENT_RESCHEDULED_SENT` con `providerMessageId` para la misma firma, no reenvía;
    - si la firma cambia nuevamente, permite un nuevo envío legítimo;
    - si sólo hubo `FAILED` para esa firma, permite retry.
- Se agregaron auditorías:
    - `WHATSAPP_APPOINTMENT_RESCHEDULED_SENT`
    - `WHATSAPP_APPOINTMENT_RESCHEDULED_SKIPPED`
    - `WHATSAPP_APPOINTMENT_RESCHEDULED_FAILED`
- Cobertura agregada en tests:
    - envío exitoso y deduplicación por firma;
    - no envío cuando no cambian datos operativos reales;
    - ausencia de canal `ACCOUNT` sin fallback institucional;
    - hook real desde `PATCH /turnos/:id` con cambio operativo confirmado;
    - no hook desde `PATCH /turnos/:id` con cambio no operativo;
    - retry tras `FAILED` y nuevo envío cuando cambia otra vez la firma.
- Archivos tocados:
    - `apps/api/src/services/appointment-whatsapp-notifications.service.ts`
    - `apps/api/src/modules/turnos.ts`
    - `apps/api/src/modules/communications.whatsapp-owner.test.ts`
- Validaciones ejecutadas:
    - `npm run test:file -w @barberos/api -- src/modules/communications.whatsapp-owner.test.ts` -> `34/34` OK
    - `npm run build -w @barberos/api` -> OK
## 25. Corrección de criterio - portal seguro sobre turnos aprobados

- Se corrigió el criterio funcional del portal seguro:
    - `PublicBookingRequest` sigue siendo la superficie para solicitudes nuevas que requieren aprobación.
    - cuando ya existe `approvedTurnoId`, el portal deja de tratar cancelación o cambio como una “nueva solicitud de turno”.
- Cancelación desde portal seguro sobre turno aprobado:
    - `POST /api/public/booking-access/:token/cancel` ahora cancela realmente el `Turno` asociado si existe `approvedTurnoId`;
    - no usa `DELETE /turnos/:id`;
    - deja `Turno.estado = CANCELADO`, deriva `estadoAtencion`/`estadoCobro` con la misma lógica operativa y registra observación/auditoría;
    - genera notificación interna para la barbería;
    - dispara el evento existente `appointment_cancelled` por el mismo helper compartido, sólo en canal `ACCOUNT`, sin fallback a `PLATFORM`;
    - el mensaje WhatsApp final de cancelación se simplificó a una única confirmación: `Hola {cliente}, tu turno fue cancelado.`
- Cancelación desde portal cuando no existe turno real:
    - si la request seguía `PENDING`, se mantiene el comportamiento de cancelar la request sin disparar `appointment_cancelled`.
- Replanificación desde portal sobre turno aprobado:
    - para este slice se eligió explícitamente la Opción A conservadora;
    - el cliente puede dejar mensaje y preferencia desde portal seguro;
    - se registra la intención y se genera notificación interna;
    - no se transforma el caso en una request nueva ni se devuelve el registro a `PENDING` cuando ya existe turno aprobado;
    - no se envía WhatsApp adicional al cliente en ese paso intermedio;
    - cuando la barbería reprograme realmente el turno desde agenda, ahí sí dispara el `appointment_rescheduled` ya implementado.
- Reutilización de lógica operativa:
    - se extrajo un helper compartido para cancelación real de turnos y se reutilizó tanto desde agenda como desde portal, evitando duplicar reglas de derivación de estados y hook transaccional WhatsApp.
- Ajustes mínimos de UI:
    - el portal público dejó de mostrar copy de “pedido de cancelación” para el caso en que el turno ya queda cancelado;
    - el copy de “pedir cambio” ahora explicita que el salón revisará la reprogramación desde agenda.
- Archivos tocados en esta corrección:
    - `apps/api/src/services/turno-management.service.ts`
    - `apps/api/src/services/public-booking-access.ts`
    - `apps/api/src/modules/turnos.ts`
    - `apps/api/src/services/appointment-whatsapp-notifications.service.ts`
    - `apps/api/src/modules/public.booking.test.ts`
    - `apps/web/src/pages/PublicBookingCustomerPortalPage.tsx`
- Validaciones ejecutadas:
    - `npm run test:file -w @barberos/api -- src/modules/communications.whatsapp-owner.test.ts` -> OK
    - `npm run build -w @barberos/api` -> OK
    - en `src/modules/public.booking.test.ts`, los tres casos tocados (`confirm`, `cancel`, `request-change` del portal seguro) pasaron dentro de la corrida completa del archivo; la suite grande sigue teniendo ruido preexistente fuera de este slice y además el filtrado directo por nombre no es confiable porque no reproduce el bootstrap/env completo del runner del repo.

### 25.1 Próximo slice recomendado

- Si se quiere avanzar más allá de la Opción A, relevar primero cuánto del motor de disponibilidad pública puede reutilizarse para una replanificación autoservicio real desde portal sin duplicar agenda ni abrir una conversación larga por WhatsApp.

## 26. Checkpoint Fase 10.1 - estabilización suite portal público / booking access

- Se cerró una fase de estabilización acotada sobre la suite pública sin tocar lógica productiva de backend, Prisma, UI ni servicios WhatsApp.
- Objetivo del slice:
    - robustecer fixtures temporales y datos de disponibilidad de `apps/api/src/modules/public.booking.test.ts`;
    - eliminar falsos negativos por fechas fijas vencidas y por offsets dinámicos que caían en domingo sin disponibilidad operativa.
- Causas principales de inestabilidad identificadas:
    - fixtures con fechas ya vencidas;
    - uso de `futureBase + 2 days` que en algunos casos caía en domingo;
    - tests de expiración que intentaban crear requests inválidas por endpoint en lugar de crear una válida y mutarla luego en DB;
    - un helper de test con una unión manual desalineada del enum Prisma real de `whatsappHandoffStatus`.
- Ajustes realizados:
    - se agregaron helpers test-only para calcular fechas operativas futuras y pasadas de forma robusta;
    - se movieron varios casos a horarios explícitamente válidos según la disponibilidad pública por defecto;
    - los tests de expiración pasaron a crear primero requests válidas y luego mutar `requestedStartsAt` / `requestedEndsAt` / estado en base de datos;
    - se alineó el helper `moveRequestToRequestedSlot(...)` al enum Prisma real `NONE | WAITING | RECEIVED | EXPIRED` mediante el tipo de `@prisma/client`, evitando mantener una unión manual incompleta.
- Resultado final:
    - `npm run test:file -w @barberos/api -- src/modules/public.booking.test.ts` -> `44/44` OK
    - `npm run test:file -w @barberos/api -- src/modules/communications.whatsapp-owner.test.ts` -> `34/34` OK
    - `npm run build -w @barberos/api` -> OK
- Garantías del slice:
    - no se modificó comportamiento productivo para hacer pasar fixtures;
    - los tres casos portal-safe introducidos en la corrección previa quedaron verdes dentro de la suite completa:
        - confirmación del cliente;
        - cancelación real del turno aprobado desde portal;
        - pedido conservador de cambio sobre turno aprobado sin crear request nueva.
- Archivo productivo no tocado en esta fase de estabilización:
    - sólo se modificó `apps/api/src/modules/public.booking.test.ts` para la parte técnica de la suite;
    - este roadmap se actualiza como checkpoint documental.

### 26.1 Próximo slice recomendado

- Avanzar con la Opción B sólo después de este checkpoint: relevar replanificación autoservicio real desde portal sobre turnos aprobados, reutilizando disponibilidad pública sin abrir una conversación larga ni multiplicar mensajes WhatsApp cobrados.

## 27. Relevamiento Fase 11 - Opción B de replanificación autoservicio desde portal seguro

- Se realizó relevamiento técnico/funcional sin implementar todavía la Opción B.
- Decisión del slice: **no implementar en esta fase**. La base existente permite un MVP razonable, pero no conviene editar en caliente sin primero extraer una helper común de reprogramación real y endurecer guardas del portal seguro.

### 27.1 Hallazgos principales

- Ya existe endpoint público para consultar disponibilidad real:
    - `GET /api/public/landing/by-slug/:slug/availability`
    - usa `getPublicAvailability(...)` en `apps/api/src/services/public-booking.ts`.
- Ese motor público ya contempla:
    - sucursal;
    - profesional;
    - uno o varios servicios;
    - duración total;
    - disponibilidad del profesional o fallback a horarios públicos de sucursal/default;
    - turnos existentes;
    - `PublicBookingHold` activos;
    - `PublicBookingRequest` pendientes que ya ocupan horario.
- El portal seguro hoy **no** expone ningún endpoint para slots ni para reprogramación real del `Turno` aprobado.
- La mutación real del turno confirmado hoy vive en `PATCH /api/turnos/:id` y dispara `appointment_rescheduled` sólo si cambian datos operativos reales del turno.
- La lógica de update de agenda ya valida:
    - bloques de 15 minutos;
    - relación servicio/barbero;
    - agenda habilitada del barbero;
    - política de solapamiento `BLOCK/WARN/ALLOW`;
    - dedupe del evento WhatsApp final por firma del nuevo estado.

### 27.2 Respuestas del relevamiento

- 1. Sí, ya existe endpoint público para horarios disponibles por fecha/servicio/profesional/sucursal.
- 2. Sí, comparte el motor público real de disponibilidad usado por holds y por la creación pública de turnos/solicitudes.
- 3. Sí contempla profesional, servicio, duración, sucursal, disponibilidad, holds y reservas existentes; además contempla requests pendientes. La validación final de agenda interna agrega la política de solapamiento del turno real.
- 4. No existe todavía una forma segura ya armada para aplicar el cambio de horario desde el token; habría que crear un endpoint nuevo en `public-booking-access.ts`.
- 5. Sí, la lógica de `turnos.ts` es reutilizable, pero hoy está demasiado embebida en el handler autenticado. Conviene extraer una helper común para reprogramar el `Turno` real sin duplicar validaciones ni hooks.
- 6. En un MVP razonable el cliente podría cambiar:
    - fecha;
    - hora;
    - profesional, sólo si el flujo de slots ya lo devuelve con soporte claro.
- 7. En esta fase no debería poder cambiar:
    - precio;
    - cliente;
    - estado de cobro;
    - notas internas;
    - sucursal, salvo que se decida explícitamente soportarla y el token se vuelva a validar contra disponibilidad multi-sucursal del mismo tenant.
- 8. Sí, hoy hay riesgo potencial si no se agregan guardas explícitas para turnos cancelados, no asistidos, atendidos o requests cerradas antes de reprogramar.
- 9. Hoy el token seguro puede emitirse sin `expiresAt`; para reprogramación real eso es débil. El endpoint nuevo debería exigir token activo y además una ventana de validez operacional o reglas de cierre por estado.
- 10. Faltan validaciones de seguridad y estado para dejarlo sólido: turno vigente, token no vencido, request/turno no cancelado, no atendido, no cobrado/cerrado si ese fuera el criterio, y revalidación final del slot justo antes de grabar.

### 27.3 Riesgos detectados

- Riesgo de duplicar reglas si se implementa `POST /public/booking-access/:token/reschedule` copiando lógica de `turnos.ts` en vez de extraer una helper común.
- Riesgo de inconsistencia si el portal usa sólo disponibilidad pública pero la mutación final no vuelve a pasar por validaciones reales de agenda.
- Riesgo de seguridad/producto si se permite reprogramar con token viejo indefinidamente.
- Riesgo de UX si se intenta meter Opción B dentro del textarea actual de `request-change` en lugar de agregar una UI explícita de slots disponibles.
- Riesgo moderado de alcance web: el portal seguro hoy no tiene componente reusable para elegir slots; la pieza más cercana vive en `PublicLandingPage.tsx` y requeriría extracción o duplicación controlada.

### 27.4 Decisión técnica

- La Opción B es **viable**.
- No es un cambio de una sola función: para hacerlo bien requiere una extracción chica a mediana en backend y una UI web específica en portal.
- Por eso se decide cerrar esta fase como **relevamiento documentado + propuesta de MVP lista**, sin implementación todavía.

### 27.5 MVP propuesto para el próximo slice

- Backend:
    - `GET /api/public/booking-access/:token/reschedule-options`
    - `POST /api/public/booking-access/:token/reschedule`
    - extraer helper común de reprogramación real desde `turnos.ts` para reutilizar:
        - validación de referencias;
        - validación de agenda habilitada del barbero;
        - política de solapamiento;
        - `applyTurnoUpdate(...)`;
        - disparo natural de `appointment_rescheduled` una sola vez.
    - usar `getPublicAvailability(...)` para opciones visibles y revalidar el slot elegido justo antes de persistir.
- Web:
    - reemplazar el flujo conservador actual de textarea para turnos aprobados por un subflujo de selección de horario disponible dentro de `PublicBookingCustomerPortalPage.tsx`;
    - reutilizar conceptos/UI del `PublicLandingPage.tsx` para fecha + slots, evitando WhatsApp intermedio.

### 27.6 Archivos propuestos para tocar en el MVP

- Backend:
    - `apps/api/src/services/public-booking-access.ts`
    - `apps/api/src/modules/public.ts`
    - `apps/api/src/modules/turnos.ts`
    - helper nuevo sugerido: `apps/api/src/services/turno-reschedule.service.ts` o extracción equivalente si se prefiere ampliar `turno-management.service.ts`
    - `apps/api/src/modules/public.booking.test.ts`
    - `apps/api/src/modules/communications.whatsapp-owner.test.ts`
- Web:
    - `apps/web/src/pages/PublicBookingCustomerPortalPage.tsx`
    - opcionalmente extraer pieza reusable desde `apps/web/src/pages/PublicLandingPage.tsx` si se quiere evitar duplicación de UI de slots.

### 27.7 Validaciones verificadas antes del relevamiento

- `npm run test:file -w @barberos/api -- src/modules/public.booking.test.ts` -> `44/44` OK
- `npm run test:file -w @barberos/api -- src/modules/communications.whatsapp-owner.test.ts` -> `34/34` OK
- `npm run build -w @barberos/api` -> OK

### 27.8 Próximo slice recomendado

- Implementar un MVP backend-first de Opción B sólo después de extraer la helper común de reprogramación real y definir una política explícita de vencimiento/validez del token para evitar reprogramaciones indefinidas.

## 28. Checkpoint Fase 11.1 - backend-first helper común de reprogramación real

- Se completó la extracción backend-first sin abrir todavía endpoint público de reprogramación ni UI de slots.
- El objetivo de este slice fue dejar una base común para que agenda interna y portal seguro futuro llamen a la misma lógica de reprogramación real del `Turno`.

### 28.1 Qué se implementó

- Nuevo servicio compartido:
    - `apps/api/src/services/turno-reschedule.service.ts`
- La helper nueva centraliza:
    - `didOperationalRescheduleOccur(...)`;
    - armado de `buildTurnoUpdateData(...)`;
    - `applyTurnoUpdate(...)` con include consistente del turno;
    - validación de referencias `cliente/barbero/servicio`;
    - validación de rango horario en bloques de 15 minutos;
    - compatibilidad servicio/profesional;
    - validación de agenda habilitada del barbero;
    - política de solapamiento `BLOCK/WARN/ALLOW`.
- `PATCH /api/turnos/:id` en `apps/api/src/modules/turnos.ts` quedó refactorizado para usar esa helper compartida.
- Se preservó el comportamiento existente de hooks transaccionales:
    - `appointment_confirmed`;
    - `appointment_rescheduled`;
    - `appointment_cancelled`.
- No se implementó todavía:
    - `GET /api/public/booking-access/:token/reschedule-options`;
    - `POST /api/public/booking-access/:token/reschedule`;
    - UI web de selección de slots en portal.

### 28.2 Archivos tocados en este slice

- `apps/api/src/services/turno-reschedule.service.ts`
- `apps/api/src/modules/turnos.ts`
- `do/plan-whatsapp-barberos-fases-v2.md`

### 28.3 Validaciones ejecutadas

- `npm run test:file -w @barberos/api -- src/modules/turnos.overlap.test.ts` -> `9/9` OK
- `npm run test:file -w @barberos/api -- src/modules/communications.whatsapp-owner.test.ts` -> `34/34` OK
- `npm run build -w @barberos/api` -> OK

### 28.4 Riesgos y límites que quedan abiertos

- El portal seguro todavía no consume la helper nueva porque en esta fase no se abrió superficie pública nueva.
- La helper ya encapsula la reprogramación real de agenda, pero la política de elegibilidad operacional fina para autoservicio portal sigue pendiente de integrarse en el endpoint futuro.
- Sigue pendiente definir la política explícita de vencimiento/validez operacional del `PublicBookingAccessToken` para evitar reprogramaciones indefinidas.

### 28.5 Próximo slice recomendado

- Abrir el MVP backend del portal seguro sobre esta base compartida:
    - `GET /api/public/booking-access/:token/reschedule-options` reutilizando disponibilidad pública real.
    - `POST /api/public/booking-access/:token/reschedule` revalidando el slot final con la helper común antes de persistir.

## 29. Checkpoint Fase 11.2 - decisión corregida: cliente cambia turno = cancelar + nueva reserva

- Se corrigió la decisión de producto antes de implementar autoservicio real de replanificación.
- Para este MVP, el flujo queda así:

```text
Cliente cambia turno = cancelar + nueva reserva
Barbería reprograma turno = appointment_rescheduled
```

### 29.1 Decisión de producto

- No avanzar por ahora con endpoints de replanificación autoservicio real:
    - no `GET /api/public/booking-access/:token/reschedule-options`;
    - no `POST /api/public/booking-access/:token/reschedule`;
    - no UI de slots dentro del portal seguro.
- Cuando el cliente final toca “Necesito cambiar el turno” sobre un turno aprobado:
    - se cancela el turno actual;
    - se cierra la request actual;
    - se devuelve CTA para reservar un nuevo turno desde la landing pública.
- `appointment_rescheduled` queda reservado para cambios hechos por la barbería desde la agenda interna.

### 29.2 Motivo de la decisión

- Reduce complejidad de producto y backend.
- Evita duplicar reglas de disponibilidad y agenda entre portal y agenda interna.
- Evita abrir una replanificación parcial con más riesgo operativo.
- Controla mejor la cantidad de mensajes WhatsApp: un solo mensaje final de cancelación si corresponde, sin mensajes intermedios de “pedido de cambio recibido”.

### 29.3 Alcance implementado

- Backend:
    - `POST /api/public/booking-access/:token/request-change` sobre turno aprobado ya no conserva el turno para futura reprogramación.
    - ahora exige confirmación explícita del cliente y resuelve el flujo como cancelación real del `Turno` + cierre de la request.
    - el turno real se cancela usando el helper compartido existente `cancelTurnoWithSideEffects(...)`.
    - no se crea una `PublicBookingRequest` nueva.
    - no se vuelve la request anterior a `PENDING`.
    - no se dispara `appointment_rescheduled`.
- Portal seguro:
    - el copy deja de prometer reprogramación interna para turnos aprobados;
    - explica que primero se cancelará el turno y luego se podrá reservar uno nuevo;
    - pide confirmación explícita;
    - luego de cancelar, muestra CTA “Reservar nuevo turno” hacia la landing pública (`/turnos/:accountSlug`).

### 29.4 Reglas preservadas

- Si se envía WhatsApp por la cancelación, sigue siendo un único mensaje final de cancelación desde `ACCOUNT` y sin fallback a `PLATFORM`.
- No se generan mensajes WhatsApp intermedios.
- No se abre flujo conversacional por WhatsApp.
- No se modifican precio, caja, cobros, cliente, servicio ni sucursal.

### 29.5 Guardas agregadas en portal

- No permite repetir la acción si el turno ya quedó cancelado.
- Bloquea el flujo si el turno ya fue atendido.
- Bloquea el flujo si el turno ya pasó.

### 29.6 Archivos tocados

- `apps/api/src/services/public-booking-access.ts`
- `apps/api/src/modules/public.ts`
- `apps/api/src/modules/public.booking.test.ts`
- `apps/web/src/pages/PublicBookingCustomerPortalPage.tsx`
- `apps/web/src/pages/PublicBookingCustomerPortalPage.test.tsx`
- `do/plan-whatsapp-barberos-fases-v2.md`

### 29.7 Validaciones ejecutadas

- `npm run test:file -w @barberos/api -- src/modules/public.booking.test.ts` -> `48/48` OK
- `npm run test -w @barberos/web -- src/pages/PublicBookingCustomerPortalPage.test.tsx` -> `2/2` OK

### 29.8 Próximos pasos

- Mantener este MVP sin autoservicio real de slots.
- Si más adelante el producto madura y justifica el costo, reevaluar una replanificación autoservicio real dentro del portal usando la helper compartida de agenda y la disponibilidad pública ya existente.
