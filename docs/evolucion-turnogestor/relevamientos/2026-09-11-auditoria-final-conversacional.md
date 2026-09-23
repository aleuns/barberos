# Auditoría final de arquitectura conversacional

Estado: revisión y correcciones locales; sin push ni deploy. Documento iniciado el 2026-09-11; validación ejecutada entre el 2026-09-21 y el 2026-09-22.

## Veredicto

**NO-GO para presentar los diez cortes como una arquitectura multicanal completa y habilitarla sin restricciones.** No se encontraron P0. Se confirmaron P1 de concurrencia, duplicación, pérdida de notificaciones y aislamiento. Las correcciones mínimas de esta auditoría reducen esos riesgos, pero permanecen fronteras de consistencia y recorridos sin integrar que requieren otro alcance explícito; no se encubren con un build verde.

El usuario confirmó que todavía no hay cuentas reales. No se consultó producción ni se asumieron datos productivos. Esto permite cerrar las brechas antes del alta de clientes; no demuestra por sí mismo seguridad frente a concurrencia. Las filas históricas de las pruebas son fixtures locales.

## Base y alcance revisado

Base real: `b514395`, padre de `edbabf0`. Los diez commits forman una cadena lineal, en este orden: `edbabf0`, `3326c3b`, `38e6c8a`, `4cf4397`, `8331067`, `dc6ca99`, `2f68647`, `61fcbd0`, `867bb59`, `6591b53`. Se contrastó el diff acumulado y consumidores no modificados: agenda, reprogramación operativa, notificador anterior, recordatorios, contratos web, modelos Prisma, Dockerfile y Compose.

Se preservaron sin editar ni agregar al stage `docs/e2e-release-pipeline.md` y `docs/evolucion-turnogestor/relevamiento GPT6 Astra.md`. Ninguna validación llama a WAHA o Meta reales. Los transportes de las regresiones están simulados; la suite completa se ejecuta con un guard de red que rechaza destinos externos (`fetch` y conexiones TCP), manteniendo los transportes simulados de los tests.

## P1 confirmados y correcciones mínimas

Las referencias anteriores corresponden a `6591b53`; los nombres de pruebas permiten reproducir el defecto sobre ese commit. R1 queda corregido en `0f96ebe`, R2 en `61d9bbe`, R3 en `5c6b18d`, R4 en `5705d27` y R5 se cierra en un commit local exclusivo; el GO global requiere todavía un piloto y revisión final de los límites registrados.

| ID | Archivo / frontera anterior | Invariante roto y reproducción | Corrección y evidencia |
| --- | --- | --- | --- |
| F1 | `public-booking.ts:1343,1397` y `booking-lifecycle.service.ts:46-55,70-82` | El caller completaba con el propietario leído de la fila; podía usar el lease de otro worker. | `booking-operation.service.ts`: claim bajo lock de operación, UUID por caller, CAS de expiración/fingerprint y finalización con owner y lease vigente dentro de la transacción de efectos. Pruebas con trigger que cambia owner o vence lease revierten Turno, token e intenciones. |
| F2 | `public-booking.ts:1404,1514`, `booking-lifecycle.service.ts:58,85`, `appointment-notification-orchestrator.service.ts:22-31` | `void enqueue...` después del commit podía perder una notificación o dejar un rechazo sin observar. | Creación local de intención usa el mismo `tx` del Turno. Fallo inyectado en intención revierte reserva, token, notificación in-app y consumo del hold. |
| F3 | `appointment-notification-orchestrator.service.ts:40-58` | Retry de intención creaba otro mensaje/delivery; el scheduler de delivery también podía enviar. | Enlace único intención→mensaje→delivery. Sólo el delivery WAHA reintenta transporte. Timeout conserva `UNKNOWN`. Clave lógica no cambia al cambiar teléfono/conexión; consentimiento se respeta. Pruebas de dos workers y de ambos schedulers; el upsert de identidad usa actualización explícita para resolver la carrera de creación en PostgreSQL. |
| F4 | `waha-outbound-delivery.service.ts:27` | `SENDING` vencido volvía a enviar aunque WAHA pudiera haber aceptado. Dos entregas al mismo chat reclamaban en paralelo. | Vencimiento pasa a `UNKNOWN`; lock persistente por conexión/destino coordina claims. Máximo seis intentos de fallos anteriores al transporte. Pruebas concurrentes y timeout. |
| F5 | `waha-outbound-delivery.service.ts:75-105` | Un ID externo impedía buscar `UNKNOWN`; ack sin scope, actualización incondicional y auditoría separada competían con resolución humana. | Asociación por conexión, sesión, destino, contenido y ventana acotada; dos candidatos conservan `UNKNOWN`. Ack sólo anota el mensaje asociado. Resolución humana, CAS y auditoría en una transacción con el mismo lock de destino. |
| F6 | `conversation-engine.service.ts:3221,2909` | Mensaje y delivery se creaban por separado; errores de respuesta se capturaban y el webhook podía terminar `PROCESSED`. | Enqueue atómico de mensaje+delivery, antes de HTTP; el handler devuelve aceptación durable. Fallo de persistencia se propaga a `FAILED`. No implica atomicidad de todo el dominio inbound (R1). |
| F7 | `conversation-engine.service.ts:2234` | Un status Meta con canal desconocido eliminaba el filtro de conexión; un status sin mensaje podía caer al upsert y reemplazar contenido. | Sólo actualiza OUTBOUND existente de la conexión resuelta, mediante CAS; nunca crea mensajes desde status. Prueba de canal ajeno y conservación de texto/payload. |
| F8 | `communications.ts`, verificación HMAC | `Buffer.from(hex)` toleraba sufijos no hexadecimales tras una firma válida. | Se exige exactamente SHA-256 hexadecimal antes de comparación constante. HMAC configurado nunca admite fallback. Prueba con firma válida seguida de basura. |
| F9 | `whatsapp-booking-assistant.service.ts:3110`, `appointment-notification-orchestrator.service.ts:13` | Reprogramar guardaba hora UTC como local; notificar interpretaba fecha civil como instante argentino y anunciaba el día anterior. | Conversión de slot a zona de la cuenta; formato de fecha civil sin desplazamiento. Reserva de 15:00Z en Argentina se guarda a las 12:00. |
| F10 | `booking-lifecycle.service.ts:72-80` | Reprogramación permitía tocar una reserva con venta cobrada; el borrador quedaba con datos previos. | Bloqueo de venta no BORRADOR; fecha/Sucursal/profesional y línea de servicio del borrador se mantienen coherentes. Sin mutar caja, cobros ni stock. |
| F11 | `landing-assistant.service.ts`, `finalizeHandoff` | Repetir `/handoff` válido duplicaba confirmación y notificaciones. | Guard CAS del modo actual dentro de la transición; el helper de mensajes bloquea y relee metadata del thread antes de actualizar actividad, evitando restaurar un estado anterior con un inbound concurrente. Prueba de replay y concurrencia. |
| F12 | `server.ts:127-134` | Cerrar Fastify desconectaba Prisma con batches activos; cada test abría timers y los batches podían solaparse. | Scheduler controlable, sin solapamiento local, inicio en `onReady`, stop que drena trabajo antes de desconectar Prisma, errores de tareas aislados. Tests con timer inyectado sin esperas. |
| F13 | `landing-assistant.service.ts`, finalización de reserva | Dos confirmaciones concurrentes podían generar claves distintas y dos Turnos cuando el profesional admite capacidad dos. | La identidad de intento y el hold ganador se conservan bajo lock persistente de thread; confirmación y metadata se persisten una vez. Prueba HTTP concurrente en automático y pendiente. |
| F14 | `whatsapp-booking-assistant.service.ts:2752` | Una cancelación rechazada por dominio se comunicaba como exitosa. | Se renderiza el resultado funcional real y se conserva la reserva; regresión con Turno que entró en atención. |

## P1 pendientes que bloquean el GO completo

**R1 — Cerrado localmente: el lease inbound cerca ahora su transición de dominio WAHA ACCOUNT.** `ConversationInboundApplication` mantiene una relación única con `CommunicationWebhookEvent`, estado de aplicación y las referencias del resultado local. `applyWebhookDomainTransition` bloquea y comprueba por CAS `PROCESSING + leaseOwner + lease vigente` antes de aplicar y de confirmar el resultado, dentro de la misma transacción Prisma que crea/actualiza thread, sesión, mensajes, delivery durable y efectos de reserva invocados por el asistente. `processPersistedWahaWebhookEvent` deriva el inbound ACCOUNT únicamente por esa frontera; endpoint y scheduler llegan a la misma primitiva. Si el proceso muere tras el commit local y antes de `PROCESSED`, el próximo propietario encuentra `APPLIED`, no reinterpreta el texto y sólo completa el webhook. Si pierde ownership, la actualización condicionada afecta cero filas y toda la transacción revierte. El transporte externo sigue fuera de esa transacción y conserva `FAILED`/`UNKNOWN`; R1 no promete exactly-once frente a WAHA.

**R2 — Cerrado localmente: la exclusión de agenda es común a todos los escritores relevantes.** `appointment-slot-authority.service.ts` centraliza el advisory lock transaccional `booking-slot:${barberiaId}:${barberoId}:${fecha}`. La creación interna, el update/reprogramación interna, public booking (incluido el recorrido de conversación/WhatsApp), booking lifecycle de reprogramación y las cancelaciones que liberan agenda adquieren esa misma autoridad antes de releer disponibilidad y persistir. Una reprogramación toma origen y destino en orden léxico de clave, por lo que no introduce espera circular. `BLOCK`, `WARN` y `ALLOW` siguen evaluándose por la política existente después de tomar la autoridad; el lock no convierte `WARN` en `BLOCK` ni prohíbe los solapamientos autorizados por `ALLOW`. La regresión R2 cubre creación interna/pública, dos creaciones internas, creación/reprogramación y dos reprogramaciones concurrentes; las regresiones públicas incluyen el recorrido de WhatsApp y el rollback de reserva después del lock. Esta garantía sigue siendo aplicación + PostgreSQL advisory lock, no una constraint declarativa de exclusión.

**R3 — Cerrado localmente: las notificaciones de Turno usan una única autoridad durable.** Los escritores de agenda interna, reserva pública, asistentes WAHA/Meta a través de public booking y lifecycle autoritativo persisten `AppointmentNotificationIntent` dentro de la misma transacción del cambio de Turno. La identidad semántica contiene cuenta, barbería, Turno, evento y versión relevante del Turno; teléfono, provider, canal y clave de operación son snapshots y no crean otra intención. La entrega crea mensaje y delivery durable antes de transportar; ningún caller de dominio llama WAHA, Meta, email ni el notificador anterior. El sweep de recordatorio crea sólo intenciones y puede competir entre instancias mediante el unique durable. Reprogramar o cancelar bloquea recordatorios pendientes y crea su único evento actual. El notificador anterior queda aislado para compatibilidad de pruebas, sin callers de producción. Meta fuera de la ventana continúa `BLOCKED / META_TEMPLATE_REQUIRED_NOT_CONFIGURED`: no hay templates en este alcance.

**R4 — Cerrado localmente: UNKNOWN es operable desde Inbox.** El historial de conversación expone únicamente datos seguros de cada delivery: estado, provider, destino enmascarado, intentos, error sanitizado y fechas; no entrega claves, firmas, headers ni payloads de transporte. Una alerta y el detalle responsive permiten `MARK_SENT`, `RETRY` y `DISCARD` sobre el endpoint existente. Las tres decisiones exigen motivo y confirmación; `RETRY` advierte literalmente que puede producir un duplicado. Tras éxito, conflicto o 404 la UI refresca thread y deliveries, sin afirmar éxito si otro operador o el reconciliador ganó la carrera. El backend conserva permiso `appointments`, tenant, thread, conexión, lock/CAS y auditoría. Intenciones BLOCKED no tienen panel nuevo: sólo se mostrarán si se vinculan a una delivery visible en un alcance posterior.

**R5 — Cerrado localmente: la toma humana cerca el bot antes de autorizar transporte.** WAHA usa una autoridad persistente por thread y locks de destino ordenados. `take` y una respuesta humana invalidan, en la misma transacción, toda delivery automática `PENDING`, `FAILED` o `SENDING` que todavía no tenga `transportStartedAt`; el scheduler no puede volver a reclamarla. Justo antes de llamar a WAHA, el worker vuelve a obtener esa autoridad, revalida el modo y persiste `transportStartedAt`. Si la toma gana antes de ese commit, no sale el bot. Si el marker ya existe, la toma conserva `SENDING` y audita que el transporte ya fue autorizado: no afirma cancelarlo; éxito posterior queda `SENT` y un error queda `UNKNOWN`. No existe cancelación remota de una petición WAHA ya autorizada. Meta no usa esta pipeline durable de delivery en este corte; por eso no se amplía esta garantía a su transporte directo.

### Cierre R3 — autoridad de notificaciones de Turno

R3 queda cerrado localmente en `fix: unify appointment notifications`. La transición `Turno` más `AppointmentNotificationIntent` es atómica para creación/confirmación interna, PATCH/reprogramación/cancelación interna, reserva pública y lifecycle de WhatsApp/Meta. No hay transporte dentro de esas transacciones. El provider sólo se resuelve desde la intención y persiste mensaje/delivery antes de WAHA o Meta. Las intenciones de recordatorio se invalidan con `APPOINTMENT_RESCHEDULED` o `APPOINTMENT_CANCELLED`; deliveries WAHA aún PENDING/FAILED quedan fuera de retry. Una entrega ya SENDING/UNKNOWN no puede des-enviarse y conserva la incertidumbre para R4/R5.

Validación R3 sobre una base local descartable creada sólo con `migrate deploy`: `appointment-notification-authority` 3/3, `appointment-notification-orchestrator` 10/10, `turnos.overlap` 17/17 y `public.turno-only` 18/18. También se ejecutaron conversaciones/inbox, build API y `git diff --check`. No hubo conexiones a WAHA ni Meta reales.

### Cierre R5 — fence entre toma humana y entrega automática

R5 queda cerrado localmente en `fix: fence human takeover from bot delivery`. La migración `20260923120000_fence_human_takeover_from_bot_delivery` agrega `ConversationOutboundDelivery.transportStartedAt`, el marcador durable de autorización local. La toma humana y la respuesta manual toman `conversation-automation:<threadId>` antes de locks WAHA de destino, pasan el thread a `HUMAN_ACTIVE`, cancelan sólo deliveries automáticas que no cruzaron el marcador y escriben auditoría con los conteos de canceladas y ya autorizadas. El worker repite el mismo orden al reclamar y antes de transporte. La garantía no equivale a retirar HTTP de WAHA: después del marker se registra el resultado real (`SENT` o `UNKNOWN`) sin atribuir una cancelación inexistente. Las rutas manuales no se clasifican como bot; compatibilidad histórica reconoce las fuentes previas del asistente. `RETRY` de UNKNOWN borra el marker para que su nuevo intento vuelva a pasar por la misma frontera.

Validación R5 sobre base descartable creada desde cero con `migrate deploy`: nueva focal `human-takeover-delivery-fence` 6/6, delivery WAHA 11/11 y conversaciones/inbox 10/10; build API y `git diff --check` aprobados. No hubo transporte real ni cuentas reales.

### Cierre R4 — resolución operable de UNKNOWN

R4 queda cerrado localmente en `fix: make unknown deliveries operable`. El operador puede revisar el mensaje, provider, conexión ACCOUNT, destino enmascarado, intentos, fecha y causa antes de registrar una decisión. `MARK_SENT` no acredita una confirmación retrospectiva del provider; `RETRY` vuelve a habilitar la entrega y puede duplicarla; `DISCARD` conserva historial y la deja fuera del scheduler. Usuario, fecha, decisión, motivo, delivery y thread siguen en `TechnicalAuditLog`. La limitación restante es epistemológica: ninguna decisión humana prueba qué ocurrió en WAHA.

## P2 y límites funcionales

- `landing-assistant.service.ts`, `resolveStaticActionText` y selección legacy por texto: IDs estáticos no se validan contra la última oferta; `.find` no rechaza nombres duplicados de profesionales/servicios. Hay IDs estables, pero falta garantía contra acciones ambiguas/vencidas.
- La captura de nombre en handoff aún puede pedir teléfono conocido; el fallback `normalizePhone` acepta secuencias de seis dígitos. Son límites de validación/flujo; no se describe la cobertura del cuarto corte como completa.
- El replay de reserva reconstruye configuración/hold antes de obtener resultado final y no recupera el mismo portal URL (token almacenado como hash). La unicidad de Turno no implica idéntico contrato HTTP después de eliminar un hold o cambiar configuración.
- `BookingOperation.resultCode` conserva resultados de ciclo, pero su `status` se completa como `CONFIRMED` también para `NOT_FOUND` y `NOT_ALLOWED`. No usar ese estado aislado para métricas de reservas confirmadas.
- El portal `request-change` sigue siendo cancelación explícita con `confirmCancellation=true` seguida de nueva reserva; su UI lo informa. No es la reprogramación sobre el mismo Turno de WhatsApp. Se conserva por compatibilidad, sin afirmar unificación completa.
- La reconciliación WAHA por texto/tiempo es heurística conservadora, no prueba de exactamente un envío. La ventana se refiere a la creación del delivery: colas largas pueden requerir intervención manual. La consulta de mensajes no está implementada por este cliente; disponibilidad depende de engine/configuración.
- Los estados/errores de `AppointmentNotificationIntent` son strings y `cuentaId` no tiene FK propia. El código comprueba cuenta a través de la Sucursal/barbería, pero no hay una constraint compuesta que lo haga por todos los escritores futuros.

## Archivos del cierre

R3 agrega una prueba propia de autoridad de notificaciones y actualiza los escritores, el sweep y estos checkpoints. Los dos documentos ajenos quedan excluidos.

- `.env.example`
- `apps/api/prisma/migrations/20260911130000_harden_notification_delivery_link/migration.sql`
- `apps/api/prisma/schema.prisma`
- `apps/api/src/modules/communications.meta-webhook.test.ts`
- `apps/api/src/modules/communications.ts`
- `apps/api/src/modules/communications.waha-webhook.test.ts`
- `apps/api/src/modules/public.turno-only.test.ts`
- `apps/api/src/scripts/audit-conversation-migrations.ts`
- `apps/api/src/server.ts`
- `apps/api/src/services/appointment-notification-orchestrator.service.ts`
- `apps/api/src/services/appointment-notification-orchestrator.test.ts`
- `apps/api/src/services/booking-lifecycle.service.ts`
- `apps/api/src/services/booking-operation.service.ts`
- `apps/api/src/services/communication-providers.service.ts`
- `apps/api/src/services/communication-webhook-recovery.service.ts`
- `apps/api/src/services/communication-webhook-recovery.test.ts`
- `apps/api/src/services/conversation-engine.service.ts`
- `apps/api/src/services/conversation-engine.waha.service.test.ts`
- `apps/api/src/services/conversation-recovery-scheduler.test.ts`
- `apps/api/src/services/conversation-recovery-scheduler.ts`
- `apps/api/src/services/landing-assistant.service.ts`
- `apps/api/src/services/public-booking.ts`
- `apps/api/src/services/waha-outbound-delivery.service.ts`
- `apps/api/src/services/waha-outbound-delivery.test.ts`
- `apps/api/src/services/whatsapp-booking-assistant.service.ts`
- `apps/api/src/services/whatsapp-channel.service.ts`
- `docs/evolucion-turnogestor/10-estado-y-proximo-paso.md`
- `docs/evolucion-turnogestor/lineas-de-trabajo/19-canal-whatsapp-y-provider.md`
- `docs/evolucion-turnogestor/relevamientos/2026-09-08-arquitectura-conversacional-multicanal.md`
- `docs/evolucion-turnogestor/relevamientos/2026-09-11-auditoria-final-conversacional.md`

## Validación reproducible

### Migraciones, datos y constraints

| Validación ejecutada | Resultado | Exit code |
| --- | --- | --- |
| `npx prisma validate --schema apps/api/prisma/schema.prisma` | OK | 0 |
| `npm run prisma:generate -w @barberos/api` | OK | 0 |
| `npx tsx apps/api/src/scripts/audit-conversation-migrations.ts` | OK | 0 |
| Fresh install, cadena completa con `migrate deploy` | OK, sin drift | 0 |
| Upgrade `b514395` → `6591b53` → hardening | OK, datos preservados y sin drift | 0 |
| Control negativo de drift del script | OK: detecta diferencia deliberada | 2 esperado |

Bases locales descartables utilizadas por la auditoría: `barberia_manager_conversation_empty_mu6yuayw_13381_test` y `barberia_manager_conversation_upgrade_mu6yuayw_13381_test`. Se comprobaron cuenta, Turno, conversación, sesión, mensaje entrante y webhook previamente procesado, junto con enlace, cuarentena y ausencia de reencolado de la intención histórica incierta. Los asserts de unique, FK, nullability y `SET NULL` pasaron. Evidencia local: `/tmp/conversation-migrations-final.log`.

### Regresiones focales

Los archivos API se ejecutaron serialmente, compartiendo la base nueva preparada para el lote, mediante `npm run --ignore-scripts test -w @barberos/api -- src/<archivo>` sobre bases locales `*_test` creadas con `migrate deploy`; no se creó una base por archivo. Se omitió exclusivamente el lifecycle `pretest` porque invoca `db push`, prohibido en esta auditoría; shared y Prisma se prepararon explícitamente. Se mantuvo el runner oficial, con `API_TEST_CONCURRENCY=1`, `NODE_ENV=test` y `CONVERSATION_RECOVERY_ENABLED=false`. No se cambiaron exclusiones del runner ni se omitieron tests.

Rutas de la tabla relativas a `apps/api/src`. Resultados por archivo disponibles en `/tmp/conversation-audit-tests/*.json` y sus logs completos asociados.

| Archivo | Total | Passed | Failed | Skipped | Exit |
| --- | ---: | ---: | ---: | ---: | ---: |
| `services/appointment-notification-orchestrator.test.ts` | 10 | 10 | 0 | 0 | 0 |
| `services/waha-outbound-delivery.test.ts` | 11 | 11 | 0 | 0 | 0 |
| `services/communication-webhook-recovery.test.ts` | 3 | 3 | 0 | 0 | 0 |
| `services/conversation-recovery-scheduler.test.ts` | 3 | 3 | 0 | 0 | 0 |
| `modules/communications.waha-webhook.test.ts` | 9 | 9 | 0 | 0 | 0 |
| `modules/communications.meta-webhook.test.ts` | 3 | 3 | 0 | 0 | 0 |
| `modules/communications.conversations-scope.test.ts` | 10 | 10 | 0 | 0 | 0 |
| `services/conversation-engine.waha.service.test.ts` | 9 | 9 | 0 | 0 | 0 |
| `services/communication-providers.service.test.ts` | 10 | 10 | 0 | 0 | 0 |
| `services/whatsapp-channel.waha-pilot.test.ts` | 4 | 4 | 0 | 0 | 0 |
| `modules/public.turno-only.test.ts` | 18 | 18 | 0 | 0 | 0 |
| `modules/turnos.overlap.test.ts` | 9 | 9 | 0 | 0 | 0 |
| `modules/communications.whatsapp-owner.test.ts` | 48 | 44 | 4 | 0 | 1 |

Las doce suites directamente afectadas aprobaron 99/99. La suite relacionada del notificador anterior tuvo 44/48 y no se oculta dentro del total verde. Tres de sus cuatro fallos se reprodujeron con aplicación en `b514395` y base nueva migrada: cancelación por PATCH, reprogramación por PATCH y razón de email en recordatorio. La cuarta aserción de cancelación depende de un hook desacoplado con espera fija y no falló en esa repetición limpia; no se declara demostrada su preexistencia sólo por semejanza. Log de comparación: `/tmp/conversation-audit-tests/baseline-communications.whatsapp-owner.test.log` (45/48, exit 1).

Web: `npm run test -w @barberos/web -- src/pages/PublicLandingPage.test.tsx src/pages/WhatsAppInboxPage.test.tsx`, **49 total / 47 passed / 2 failed / 0 skipped, exit 1**. Landing aprobó 38/38; inbox 9/11. Los dos fallos del inbox se reprodujeron en `b514395` (9/11, exit 1): expectativas de etiquetas anteriores de solicitud/Turno asociado. Página y tests son idénticos en base, HEAD y working tree; no se modificaron estos tests ajenos para obtener un verde artificial. Logs: `/tmp/conversation-web-tests.log` y `/tmp/conversation-web-baseline-tests.log`.

Además, la primera ejecución completa expuso contaminación en la aserción del webhook WAHA: `findFirst` global devolvía un evento de otra suite cuyo canal ya se había eliminado (`SET NULL`). Se corrigió el test afectado para consultar el canal y `providerEventId` de esa petición, comprobar unicidad y exigir `PROCESSED`. La regresión combinada, `communications.conversations-scope.test.ts` seguida de `communications.waha-webhook.test.ts` en el mismo runner y base, aprobó **19/19, 0 fallos, 0 omitidos, exit 0**. No se alteró el procesamiento para satisfacer una consulta global del test.

### Suite completa API

Comando oficial: `npm run --ignore-scripts test -w @barberos/api`, ejecución serial con `API_TEST_CONCURRENCY=1` sobre `barberia_manager_audit_mublm8hd_test`, creada vacía con las 67 migraciones. El lifecycle omitido y la preparación explícita están descritos arriba; no hubo `db push`, reset, edición de historial ni acceso a producción.

**Resultado final: 709 tests, 645 passed, 64 failed, 0 skipped, 0 cancelled; duración del runner 417.770 ms (6 min 57,77 s); exit 1.** El proceso terminó y se recuperó su salida completa. Evidencia: `/tmp/conversation-audit-tests/full.log` y `/tmp/conversation-audit-tests/full.json`.

La ejecución anterior tuvo 644 passed/65 failed (338.779 ms, exit 1). La diferencia es exclusivamente la aserción WAHA corregida y revalidada: no aparecieron fallos nuevos. Se conservó esa evidencia en `full-before-waha-isolation.log` y `.json`.

Distribución de fallos en la ejecución final:

| Archivo (relativo a `apps/api/src`) | Failed |
| --- | ---: |


| `modules/auth.register.test.ts` | 24 |
| `modules/barber-invitations.test.ts` | 6 |
| `modules/barberos.test.ts` | 6 |
| `modules/communications.whatsapp-owner.test.ts` | 4 |
| `modules/public.sitemap.test.ts` | 1 |
| `modules/public.specialties.test.ts` | 1 |
| `modules/referrals.test.ts` | 3 |
| `modules/system.backups.test.ts` | 2 |
| `modules/system.landing-assistant-assets.test.ts` | 4 |
| `modules/system.rebill.test.ts` | 1 |
| `modules/system.subscription-provider-selection.test.ts` | 9 |
| `services/marketing-outreach-render.test.ts` | 1 |
| `services/payment-gateways.test.ts` | 2 |

#### Atribución de los fallos ajenos

La comparación de código y fixtures con `b514395` mostró estas discrepancias anteriores a la línea conversacional. No se cambiaron permisos, teléfonos, contratos ni expectativas ajenas para hacer pasar la auditoría.

| Grupo | Evidencia de causa/preexistencia |
| --- | --- |
| Registro, referrals y profesionales | Fixtures con `29044843`, `333333` o `123456789`; el validador compartido de teléfono ya los rechaza. `auth.ts` devuelve 422 antes de ejecutar registro, beneficio o referral. Validación anterior en `07ff7206`; fixtures y validador sin cambios de esta línea. |
| Invitaciones | Cinco expectativas leen `delivery.testToken`, pero el contrato anterior devuelve `delivery.channels[].testToken` (`c3fa1ad9`). Otro caso intenta actualizar un teléfono inválido. |
| Endpoints globales de backups, assets, Rebill y selección de proveedor | Fixtures crean Administrator sin `twoFactorEnabled`; `middlewares/auth.ts:24` exige 2FA y devuelve 403 antes del endpoint. Fixtures, middleware y rutas idénticos a la base. No se deshabilitó esa protección. |
| Sitemap y marketing | Expectativas anteriores de `barberos.fashion` frente a los dominios actuales, y comparación literal de `charset=UTF-8` frente a `charset=utf-8`. No son salidas del dominio conversacional. |
| Payment gateways | Mapping de estado Rebill y texto de diagnóstico Mercado Pago divergen de sus expectativas antiguas. Servicio, test y helper de pagos no cambiaron desde `b514395`. |
| Notificador de turnos anterior | Fallos de disparos desacoplados de cancelación/reprogramación y razón de email. Comparación ejecutada por separado y resultado exacto descritos arriba. |

La comparación ejecutada sobre aplicación `b514395`, archivada fuera del working tree, incluyó los trece archivos con fallos restantes. Usó otra base local nueva con el esquema aditivo actual (no se pretende que sea una ejecución sobre el esquema antiguo) y el mismo runner serial/guard de red. Resultado: **147 tests, 85 passed, 62 failed, 0 skipped, 0 cancelled, 92.372 ms, exit 1**. Los 62 títulos fallidos coinciden exactamente con títulos fallidos de la API actual; no hubo fallos exclusivos de la comparación. Comando completo y salida: `/tmp/conversation-audit-tests/baseline-existing-failures.json` y `.log`.

La cancelación por PATCH con error de proveedor pasó en esa comparación, pero había fallado en la ejecución limpia anterior de `b514395` (45/48). En conjunto hay reproducción previa de **63 de los 64 fallos**. La cancelación por `/estado` pasó en ambas comparaciones limpias: en la API actual el transporte simulado ocurrió una sola vez, pero la aserción siguiente leyó cero auditorías (`communications.whatsapp-owner.test.ts:2746`). El helper sólo cede cinco turnos de `setImmediate`, sin esperar la finalización del hook desacoplado. Código de endpoint, notificador y test no cambiaron desde la base; aun así, no se declara concluyente la atribución de esa última aserción ni se cuenta como validada. La variabilidad de los hooks no se oculta ni se corrige cambiando el dominio para ajustarlo al timing del test.


### Builds y Docker de producción

| Comando | Resultado | Exit |
| --- | --- | ---: |
| `npm run build -w @barberos/shared` | OK | 0 |
| `npm run build -w @barberos/api` | OK | 0 |
| `npm run build -w @barberos/web` | OK, advertencia de tamaño de bundle | 0 |
| `docker build --file apps/api/Dockerfile --tag barberos-api:conversation-audit-local --build-arg APP_SHA=conversation-audit-working-tree .` | OK, imagen API de producción construida localmente | 0 |
| `git diff --check` | OK | 0 |

La última imagen construida es `sha256:b343f1d9847f77031c5a6faf04b058e75b4ef694d2a594b3821dc13613021318`. No se arrancó en producción ni se publicó. Logs: `/tmp/conversation-shared-build.log`, `/tmp/conversation-api-build-final.log`, `/tmp/conversation-web-build.log`, `/tmp/conversation-docker-build-final.log`. Vite informa un chunk de aproximadamente 2,06 MB (497 KB gzip); ese límite no se corrigió mediante una refactorización ajena.

### Estado de cierre

**R1 validado localmente; veredicto global aún NO-GO.** La regresión específica `conversation-inbound-fence.test.ts` cubre claim concurrente, fencing de owner vencido, crash después del commit de dominio, rollback anterior al commit y replay finalizado. El lote R1/recovery/webhook aprobó 29/29 y el control scope+WAHA, 19/19. La suite completa API y las pruebas web históricas siguen en rojo por los fallos preexistentes ya atribuidos; no se modificaron fixtures, invitaciones, 2FA, pagos ni esas áreas para este corte.

El cierre local R1 conserva los documentos ajenos fuera del stage y no habilita tráfico ni cuentas reales. `git diff --check` terminó con exit 0. No se hizo push ni deploy.

Próximo paso exacto: ejecutar piloto aislado sin cuentas reales, revisar los límites P2 y repetir la revisión GO antes de habilitar cuentas reales.


`audit-conversation-migrations.ts` reconstruye el esquema en `b514395`, migra a `6591b53` y después al esquema auditado. Usa sólo `localhost/127.0.0.1` y bases `*_test`; no acepta una URL de destino arbitraria. Comprueba preservación de Turno, thread, sesión, inbound y webhook histórico, y pone una intención legacy de resultado incierto en cuarentena enlazando su mensaje único. La comparación final usa `migrate diff --exit-code`: cualquier drift impide resultado exitoso. Un control negativo contra el esquema anterior debe retornar 2. Cada ejecución crea bases nuevas, sin `db push`, `migrate reset`, DROP SCHEMA ni edición de `_prisma_migrations`.

## Migraciones y despliegue

Las migraciones auditadas son aditivas: `20260909120000_add_booking_operations`, `20260909130000_add_waha_webhook_recovery_and_outbound_delivery`, `20260910120000_add_booking_operation_result_code`, `20260911120000_add_appointment_notification_intents`, `20260911130000_harden_notification_delivery_link` y `20260922110000_fence_inbound_conversation_processing`. Esta última crea `ConversationInboundApplication`, con FK `ON DELETE CASCADE` y unique real de `webhookEventId`; el resultado local no puede asociarse a dos inbounds ni quedar separado de su webhook. El hardening previo mantiene la FK nullable y unique de intención a mensaje, índices de scheduler, ajuste del nombre truncado de un índice y cuarentena conservadora de intenciones anteriores inciertas. `NULL` permite muchas filas sin mensaje y la FK usa `SET NULL`; no borra Turnos ni conversaciones. Al borrar el mensaje no se reencola una intención terminal. El índice de leases de BookingOperation ya existía en SQL y ahora queda reflejado en Prisma.

La imagen API copia `apps/api/prisma` e incluye Prisma CLI. Su build verifica que cada directorio de migración contenga SQL; `.dockerignore` conserva esos SQL. Compose transmite `.env.production` completo mediante `env_file`; no es necesario enumerar allí cada variable nueva. El arranque no aplica migraciones automáticamente.

Orden para un despliegue futuro, **sólo después de cerrar R1–R5 y revisar el GO**:

1. No habilitar cuentas reales ni tráfico de webhooks durante la preparación. Preparar secretos y sesiones de prueba, validar Compose sin imprimir secretos, conservar imagen anterior y backup verificable aun si no hay clientes.
2. Detener/drainar todas las API/schedulers anteriores y suspender webhooks de prueba. No correr versiones con semánticas de retry diferentes sobre la misma cola.
3. Construir imagen nueva; ejecutar `prisma migrate deploy` una sola vez antes de arrancar workers. No usar `db push`, seeds ni reset en producción.
4. Arrancar API con `CONVERSATION_RECOVERY_ENABLED=false` y proveedores simulados o aislados de red; hacer smoke autenticado de tenant, health, webhooks firmados y persistencia. El flag detiene únicamente el scheduler: las peticiones inmediatas todavía pueden ejecutar transporte, por lo que no basta por sí solo para evitar envíos reales.
5. Configurar firma y suscripciones WAHA coordinadamente. Habilitar recovery en una réplica del piloto y luego en las demás; inspeccionar FAILED/UNKNOWN/BLOCKED y auditorías. Habilitar recepción de cuentas reales sólo tras el piloto operable y las garantías pendientes.

### Variables y configuración

- `WAHA_API_URL`, `WAHA_API_KEY`: URL y autenticación **saliente** TurnoGestor→WAHA. La API key no resuelve `UNKNOWN`. `POST /api/sendText` no acepta una idempotency key controlada por TurnoGestor.
- `WHATSAPP_HOOK_HMAC_KEY`: secreto independiente entrante. Al estar configurado exige `X-Webhook-Hmac` válido sobre raw body; firma ausente, incorrecta o malformada da rechazo, sin fallback. Configurar primero WAHA para emitir esa firma y coordinar la activación en API; no activar el requisito a ciegas sobre la configuración anterior.
- `WHATSAPP_HOOK_LEGACY_API_KEY`: alternativa temporal sólo si no hay HMAC. Si está ausente se mantiene compatibilidad con `WAHA_API_KEY`; esa reutilización anterior está deprecada y no es el diseño de seguridad recomendado. Para separación estricta, configurar HMAC o el secreto legacy independiente. No registrar valores ni firmas.
- Suscribir WAHA a `message`, `message.any`, `message.ack` y eventos de sesión usados para diagnóstico. `message.any` entrante se deduplica; `fromMe=true` sólo se reconcilia. Las sesiones deben resolver un único canal; coincidencia múltiple se rechaza. No hay polling universal de mensajes.
- `CONVERSATION_RECOVERY_ENABLED`: `true` habilita batches cada 30 s; `false` desactiva el scheduler; el cierre drena los batches ya iniciados. No deshabilita transporte desde peticiones inmediatas. Default: activado fuera de tests, desactivado con `NODE_ENV=test`. Los leases son de 60 s; heartbeat inbound cada 20 s; backoff inbound/delivery inicia en 10 s y llega a 15 min. Delivery admite hasta seis intentos seguros; `UNKNOWN` nunca vuelve por retry automático.
- Meta: conservar credenciales y verificación de firma vigentes de cada conexión ACCOUNT. El notificador nuevo sólo usa texto dentro de ventana acreditada por inbound. Fuera de ventana **no existe todavía configuración de template consumida por este servicio**: permanece `META_TEMPLATE_REQUIRED_NOT_CONFIGURED`. No inventar una variable que prometa habilitarlo.

### Resolución de UNKNOWN y rollback

La decisión interna requiere `appointments`/acceso de inbox, `cuentaId + barberiaId + threadId` y el delivery de esa conexión. `MARK_SENT` termina sin volver a enviar; `RETRY` autoriza un nuevo intento de la misma entrega y puede duplicar un envío real; `DISCARD` termina sin scheduler y desbloquea el destino. Usuario, fecha, decisión y motivo quedan en auditoría transaccional. Un recurso ajeno responde 404 genérico. R4 las expone dentro del detalle de Inbox; no se agrega un panel general de intenciones BLOCKED.

Ante rollback, detener y drenar workers, suspender recepción y transporte del piloto, conservar las cinco migraciones y datos nuevos. No intentar quitar valores enum/columnas ni revertir SQL con pérdida de datos. No volver a `6591b53` con recovery activo: reintroduce retry inseguro de SENDING y doble notificador. Restaurar una imagen conocida con conversaciones/transportes del piloto deshabilitados; si se restaura DB, debe restaurarse el conjunto completo y reconciliarse lo que pudo enviarse externamente. Un backup no desenvía mensajes de WhatsApp.

Comandos sugeridos, no ejecutados, sujetos al GO y al runbook de producción:

```bash
git push -u origin feat/conversation-architecture-hardening
# Después de revisión e integración, desde el checkout de producción:
docker compose -f docker-compose.prod.yml --env-file .env.production config --quiet
docker compose -f docker-compose.prod.yml --env-file .env.production build api web
# Tras detener/drainar workers y con backup comprobado:
docker compose -f docker-compose.prod.yml --env-file .env.production run --rm --no-deps api npm run db:migrate:deploy
docker compose -f docker-compose.prod.yml --env-file .env.production up -d --no-deps api web
```

La autorización de esta tarea comprende auditoría y commit local; no se ejecutó ninguno de esos comandos de push/deploy.
