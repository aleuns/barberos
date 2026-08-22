# Mapa de eventos, notificaciones, alertas y toasts app y Superadmin

> **HISTÓRICO — PARCIALMENTE REEMPLAZADO.** Menciona eventos sobre `PublicBookingRequest`, entidad eliminada en `main` (`1e77476`, 2026-08-03). La acción requerida por reserva pública ahora se emite sobre `Turno`. Estado vigente en [docs/evolucion-turnogestor/02-estado-actual-confirmado.md](../../evolucion-turnogestor/02-estado-actual-confirmado.md).

## Fecha

4 de junio de 2026.

## Objetivo

Relevar y ordenar los eventos ya implementados y los candidatos previsibles para la capa de notificaciones in-app de Barber Manager, separando con claridad:

1. App barbería / operativo.
2. App Superadmin / plataforma.

Este documento describe el estado implementado y también explicita eventos candidatos. No debe inferirse implementación donde el código todavía no la tenga.

## Modelo conceptual

Flujo base reutilizable:

`Domain event -> AppNotification persistida -> unread count / badge / panel / toast / navegación -> usuario interviene o marca como leída`

Regla principal:

- no crear sistemas paralelos si `AppNotification` ya cubre el caso.

## Planos de notificación

## Operativo / barbería

Características:

- `barberiaId` requerido.
- destinatarios ligados a membership operativa de la barbería.
- el backend resuelve usuarios con permisos funcionales sobre la operación.
- el badge y las vistas viven dentro de la app tenant.

Ejemplo actual:

- solicitudes públicas de turno (`APPOINTMENT_REQUEST_CREATED`, `APPOINTMENT_REQUEST_UPDATED`).

Destino típico:

- usuarios con permiso `appointments`.

## Plataforma / Superadmin

Características:

- `barberiaId = null`.
- destinatarios globales con `platformRole = SUPERADMIN`.
- no depende de `UsuarioBarberia` ni de una barbería activa.
- no debe mostrarse a usuarios operativos normales.

Ejemplo actual:

- conversión de cuenta por referido (`REFERRAL_ACCOUNT_CONVERTED`).

Destino típico:

- Superadmins activos.

## Eventos implementados

| Evento | Plano | Disparador | Emisión backend | Destinatarios | entityType / entityId | Metadata esperada | Toast | Badge / superficie | targetUrl | Deduplicación | Tests focales |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `APPOINTMENT_REQUEST_CREATED` | Operativo / barbería | Creación de `PublicBookingRequest` desde landing pública | `apps/api/src/services/notifications.ts` desde flujo de `public-booking` | usuarios operativos con permiso `appointments` dentro de la barbería | `PUBLIC_BOOKING_REQUEST` / `requestId` | `source`, `requestId` y datos de contexto del pedido | Sí | badge en Sidebar Solicitudes, panel de notificaciones operativo, toast in-app | `/app/solicitudes-publicas?requestId=...` | una fila por usuario destinatario y solicitud | backend de public booking y provider web de notifications |
| `APPOINTMENT_REQUEST_UPDATED` | Operativo / barbería | acción del cliente desde portal seguro: confirmar, pedir cambio, cancelar o intención de cancelación | `apps/api/src/services/notifications.ts` desde flujo de `public-booking-access` | usuarios operativos con permiso `appointments` dentro de la barbería | `PUBLIC_BOOKING_REQUEST` / `requestId` | acción del cliente, timestamps y contexto del request | Sí | badge en Sidebar Solicitudes, panel de notificaciones operativo, toast in-app | `/app/solicitudes-publicas?requestId=...` | una fila por usuario destinatario y request; lectura por entidad cuando operación abre la solicitud | backend de public booking/customer portal y provider web de notifications |
| `REFERRAL_ACCOUNT_CONVERTED` | Plataforma / Superadmin | acreditación real de `FIRST_PAYMENT_APPROVED` o activación manual equivalente que confirma conversión | `apps/api/src/services/referral.service.ts` y `apps/api/src/services/notifications.ts` | usuarios activos con `platformRole = SUPERADMIN` | `Referral` / `referralId` | referente, código, cuenta referida, plan, provider, `rewardEvent`, puntos, `convertedAt`, datos enmascarados del owner | Sí | panel de notificaciones de Superadmin, badge general de notificaciones, navegación hacia operación de referidos | `/app/sistema/referidos?tab=referrals&referralId=...` | por combinación `type + entityType = Referral + entityId = referralId + userId` | `src/modules/payments.manual-activation.test.ts` y `src/lib/notifications.test.tsx` |

## Detalle de eventos implementados

## `APPOINTMENT_REQUEST_CREATED`

Estado:

- implementado.

Se dispara cuando:

- se crea `PublicBookingRequest` desde la landing pública.

Reglas funcionales:

- crea una notificación por usuario operativo destinatario;
- usa plano tenant, por lo tanto `barberiaId` debe existir;
- aparece en el badge de `Solicitudes`;
- navega a `Solicitudes públicas`;
- el primer fetch del provider no debe sonar ni toastear histórico previo.

Destinatarios:

- usuarios de la barbería con permiso `appointments`.

Superficies:

- Sidebar Solicitudes;
- panel de notificaciones operativo;
- toast in-app;
- página de solicitudes públicas.

No implica:

- caja;
- ventas;
- pagos.

## `APPOINTMENT_REQUEST_UPDATED`

Estado:

- implementado.

Se dispara cuando el cliente actúa desde el portal seguro:

- confirmar;
- solicitar cambio;
- cancelar o expresar intención de cancelación.

Reglas funcionales:

- el destinatario sigue siendo la operación de la barbería con permiso `appointments`;
- sigue en plano tenant con `barberiaId` requerido;
- se asocia a la misma entidad funcional del request;
- no toca caja, ventas ni pagos.

Superficies:

- Sidebar Solicitudes;
- panel de notificaciones operativo;
- toast in-app;
- navegación a `Solicitudes públicas` para intervenir el request.

## `REFERRAL_ACCOUNT_CONVERTED`

Estado:

- implementado.

Plano:

- plataforma / Superadmin.

Características de implementación:

- reutiliza `AppNotification`;
- `barberiaId = null`;
- no usa un modelo `PlatformNotification` separado;
- no debe emitirse para `ACCOUNT_CREATED`;
- sólo aplica cuando la cuenta referida realmente convierte.

Disparador exacto:

- `FIRST_PAYMENT_APPROVED`;
- o activación manual equivalente que confirma conversión dentro del flujo actual.

Destinatarios:

- Superadmins activos.

Deduplicación:

- por `type + entityType = Referral + entityId = referralId + userId`.

Metadata esperada:

- referente;
- código;
- cuenta referida;
- plan;
- provider;
- `rewardEvent`;
- puntos;
- `convertedAt`;
- datos del owner referenciado sólo enmascarados cuando corresponda, como email o teléfono.

Target:

- `/app/sistema/referidos?tab=referrals&referralId=...`

Toast:

- título: `Nueva cuenta convertida por referido`
- mensaje: `{referredAccountName} convirtió a {planName}. Referente: {referrerName}.`

No dispara cuando:

- sólo se crea la cuenta referida;
- existe relación de referido pero aún no hubo conversión paga o activación manual equivalente;
- el mismo referral ya notificó a ese Superadmin.

## Eventos candidatos o próximos

La siguiente tabla enumera eventos probables o deseables. Son candidatos o previsiones. No deben asumirse como implementados salvo verificación explícita en código.

| Evento candidato | Plano probable | Estado documental | Observación |
| --- | --- | --- | --- |
| `SUBSCRIPTION_PAYMENT_APPROVED` | Plataforma o mixto, según destinatario | Candidato | útil para cobros SaaS y seguimiento financiero; no afirmar implementación como notificación in-app actual |
| `SUBSCRIPTION_PAYMENT_FAILED` | Plataforma o mixto, según destinatario | Candidato | posible alerta de riesgo, deuda o churn; no afirmar implementación actual |
| `ACCOUNT_CREATED` | Plataforma / growth / referrals | Candidato | existe como evento de reward/referral, pero no debe confundirse con conversión notificada |
| `ACCOUNT_SOFT_DELETED` | Plataforma / Superadmin | Candidato | consistente con acciones ya implementadas de cuentas; no afirmar notificación actual |
| `ACCOUNT_RESTORED` | Plataforma / Superadmin | Candidato | útil para auditoría operativa; no afirmar notificación actual |
| `SYSTEM_BACKUP_FAILED` | Plataforma / Superadmin | Candidato | encaja como alerta sistémica o de continuidad operativa |
| `SYSTEM_SECRET_MISSING` | Plataforma / Superadmin | Candidato | útil para hardening y despliegue; no afirmar panel o toast actual |
| `WEBHOOK_PROCESSING_FAILED` | Plataforma / Superadmin | Candidato | candidato natural para alertas críticas de pagos e integraciones |

## Superficies

Superficies ya implementadas o previstas en el diseño cercano:

### Sidebar Solicitudes

Uso:

- badge tenant para eventos operativos de solicitudes públicas.

No usar para:

- eventos plataforma.

### Panel Notificaciones operativo

Uso:

- listado y lectura de notificaciones tenant;
- toasts y navegación dentro de la barbería.

### Superadmin > Notificaciones

Uso:

- bandeja global de eventos plataforma;
- lectura de notificaciones con `barberiaId = null`;
- incluye el caso `REFERRAL_ACCOUNT_CONVERTED`.

### Dashboard > Referidos

Uso:

- superficie funcional de seguimiento de referidos y conversiones;
- destino lógico del `targetUrl` de conversión por referido.

### Dashboard > Riesgos

Estado:

- superficie razonable para alertas candidatas de pagos, backups, secretos o webhooks;
- mencionarla como destino previsto, no afirmar implementación de eventos concretos si el código no lo respalda.

## Alertas y toasts

Reglas observadas:

- un toast no reemplaza la persistencia de `AppNotification`;
- el primer bootstrap del provider debe ser silencioso;
- los toasts son para novedades persistidas o acciones globales relevantes, no para validaciones inline de formularios;
- el badge se alimenta de unread count por área;
- la navegación debe usar `targetUrl`, no reglas ad hoc por frontend cuando ya existe un destino persistido.

## Reglas para agentes

- No crear menús nuevos para un evento si ya existe bandeja o panel compatible.
- No crear sistemas paralelos de notificaciones si `AppNotification` resuelve el caso.
- No mezclar eventos tenant con eventos plataforma.
- No mostrar notificaciones `barberiaId = null` a usuarios normales.
- No usar toast para validaciones inline.
- Mantener privacidad: emails y teléfonos deben viajar enmascarados en metadata o UI cuando no sean estrictamente necesarios en claro.
- Si hay drift Prisma, no usar `reset` ni `db push` como salida rápida.
- Si el evento depende de navegación, persistir `targetUrl` coherente con la superficie real.
- Si el evento requiere deduplicación, resolverla en backend antes del create, no sólo en UI.

## Checklist de diseño para nuevos eventos

Antes de agregar un evento nuevo, un agente debería responder:

1. ¿Es tenant o plataforma?
2. ¿Quiénes son los destinatarios exactos?
3. ¿La entidad ya tiene `entityType` y `entityId` claros?
4. ¿Hace falta deduplicación? ¿Con qué clave?
5. ¿Debe tener toast o sólo badge/panel?
6. ¿Cuál es el `targetUrl` correcto?
7. ¿Qué metadata mínima necesita y qué datos deben ir enmascarados?
8. ¿Qué test focal backend y qué test focal web prueban el caso?

## Tests focales recomendados para este mapa

```bash
npm run test:file -w @barberos/api -- src/modules/payments.manual-activation.test.ts
npm run test -w @barberos/web -- src/lib/notifications.test.tsx
```

## Builds recomendados cuando se toquen contratos o provider

```bash
npm run build -w @barberos/shared
npm run build -w @barberos/api
npm run build -w @barberos/web
```
